import { normalizeForSearch } from '@kelid/core';
import type { CityPlaces } from '../places/places';

// «این‌جا کجاست؟» بدون سرور و بدون سرویس نشانی‌یابی: از همان کاشی‌های نقشه که روی دستگاه است،
// محله، خیابان اصلی، خیابان یا کوچهٔ خود ملک، پلاک و یک نشانهٔ معروف نزدیک پین پیدا می‌شود
// و یک نشانی کامل به شکل معمول ایران (از بزرگ به کوچک) ساخته می‌شود.

type Pos = number[];
type Geometry =
  | { type: 'Point'; coordinates: Pos }
  | { type: 'MultiPoint'; coordinates: Pos[] }
  | { type: 'LineString'; coordinates: Pos[] }
  | { type: 'MultiLineString'; coordinates: Pos[][] }
  | { type: string; coordinates?: unknown };
export type GeoFeature = { properties: Record<string, unknown>; geometry: Geometry };
export type Spot = {
  hood?: string;
  /** خیابان اصلی نزدیک (اگر با خیابان خود ملک فرق دارد) */
  main?: string;
  /** خیابان، کوچه یا بن‌بستی که ملک رویش است؛ با نوعش، مثل «خیابان هجدهم» */
  street?: string;
  number?: string;
  /** نشانهٔ معروف نزدیک، مثل «بیمارستان جم» */
  landmark?: string;
};
export type Layers = { places: GeoFeature[]; roads: GeoFeature[]; numbers: GeoFeature[]; pois: GeoFeature[] };

/** محله دورتر از این، محلهٔ پین نیست. */
const HOOD_MAX_M = 1500;
/** خیابان دورتر از این، خیابان ملک نیست. */
const STREET_MAX_M = 120;
const MAIN_MAX_M = 600;
/** پلاک فقط وقتی که پین تقریباً روی همان ساختمان است. */
const NUMBER_MAX_M = 25;
const LANDMARK_MAX_M = 300;

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const nameOf = (f: GeoFeature) => str(f.properties['name:fa']) || str(f.properties.name);
const cls = (f: GeoFeature) => String(f.properties.class ?? '');

/** فاصله به متر روی صفحهٔ محلی؛ برای چند کیلومتر دقتش کافی است. */
function project(lng: number, lat: number, at: { lng: number; lat: number }): [number, number] {
  const k = (Math.PI / 180) * 6_371_000;
  return [(lng - at.lng) * k * Math.cos((at.lat * Math.PI) / 180), (lat - at.lat) * k];
}

function toSegment(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

function distance(g: Geometry, at: { lng: number; lat: number }): number {
  const pt = (c: Pos) => project(c[0] ?? 0, c[1] ?? 0, at);
  const line = (cs: Pos[]) => {
    let best = Infinity;
    for (let i = 1; i < cs.length; i++) best = Math.min(best, toSegment([0, 0], pt(cs[i - 1]!), pt(cs[i]!)));
    return cs.length === 1 ? Math.hypot(...pt(cs[0]!)) : best;
  };
  switch (g.type) {
    case 'Point': return Math.hypot(...pt(g.coordinates as Pos));
    case 'MultiPoint': return Math.min(...(g.coordinates as Pos[]).map((c) => Math.hypot(...pt(c))));
    case 'LineString': return line(g.coordinates as Pos[]);
    case 'MultiLineString': return Math.min(...(g.coordinates as Pos[][]).map(line));
    default: return Infinity;
  }
}

function closest(fs: GeoFeature[], at: { lng: number; lat: number }, max: number, ok: (f: GeoFeature) => boolean = () => true, cost: (f: GeoFeature, d: number) => number = (_f, d) => d): GeoFeature | undefined {
  let best: { f: GeoFeature; c: number } | undefined;
  for (const f of fs) {
    if (!ok(f)) continue;
    const d = distance(f.geometry, at);
    if (d > max) continue;
    const c = cost(f, d);
    if (!best || c < best.c) best = { f, c };
  }
  return best?.f;
}

// «منطقه ۶ شهرداری تهران» و «ناحیه ۵» محله نیستند؛ تقسیم‌های شهرداری‌اند.
const DISTRICT = /^(منطقه|ناحیه)\s|شهرداری/;
const KIND = /^(خیابان|بلوار|بزرگراه|اتوبان|آزادراه|کوچه|بن‌بست|بن بست|میدان|کوی|جاده|کنارگذر|فرعی|پل)\s/;
const MAIN = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'];

/**
 * نوع راه برای نشانی: اگر نام فارسی نوعش را ندارد، از نام انگلیسی OSM («Deadend»، «Alley»…) یا ردهٔ راه.
 * «هجدهم» → «خیابان هجدهم»، «راماتیا» (Ramatia Deadend) → «بن‌بست راماتیا».
 */
export function withKind(f: GeoFeature): string {
  const name = nameOf(f);
  if (!name || KIND.test(name)) return name;
  const en = (str(f.properties['name:en']) || str(f.properties.name_en) || str(f.properties['name:latin'])).toLowerCase();
  const kind = /dead ?end|cul-de-sac/.test(en) ? 'بن‌بست'
    : /\balley\b|\blane\b/.test(en) ? 'کوچه'
    : /boulevard|\bblvd\b/.test(en) ? 'بلوار'
    : /square/.test(en) ? 'میدان'
    : /highway|expressway|freeway/.test(en) || ['motorway', 'trunk'].includes(cls(f)) ? 'بزرگراه'
    : cls(f) === 'service' ? 'کوچه'
    : 'خیابان';
  return `${kind} ${name}`;
}

// نشانه‌هایی که مشتری و همکار می‌شناسند؛ مغازه‌ها و ایستگاه اتوبوس نه.
const LANDMARK: Record<string, string> = {
  hospital: 'بیمارستان', school: 'مدرسه', college: 'دانشگاه', place_of_worship: 'مسجد', park: 'پارک', railway: 'ایستگاه',
  library: '', town_hall: '', attraction: '', stadium: 'ورزشگاه', cinema: 'سینما', theatre: 'تئاتر', museum: 'موزه', police: 'کلانتری', post: 'پست', fuel: 'پمپ بنزین', bank: 'بانک',
};

/** نشانی جای پین از لایه‌های کاشی: place، transportation_name، housenumber و poi. */
export function spotAt(at: { lng: number; lat: number }, l: Layers): Spot {
  const named = (f: GeoFeature) => !!nameOf(f);
  const hoodOf = (...xs: string[]) => (f: GeoFeature) => named(f) && xs.includes(cls(f)) && !DISTRICT.test(nameOf(f));
  const hoodF = closest(l.places, at, HOOD_MAX_M, hoodOf('neighbourhood', 'quarter')) ?? closest(l.places, at, HOOD_MAX_M * 2, hoodOf('suburb'));
  // پله و پیاده‌رو نشانی نیستند
  const road = (f: GeoFeature) => named(f) && cls(f) !== 'path';
  const streetF = closest(l.roads, at, STREET_MAX_M, road);
  const street = streetF && withKind(streetF);
  const mainF = streetF && MAIN.includes(cls(streetF)) ? undefined : closest(l.roads, at, MAIN_MAX_M, (f) => road(f) && MAIN.includes(cls(f)) && nameOf(f) !== nameOf(streetF ?? f));
  const numberF = closest(l.numbers, at, NUMBER_MAX_M, (f) => !!str(f.properties.housenumber));
  // نشانهٔ مهم‌تر کمی دورتر هم بر نشانهٔ کم‌اهمیت نزدیک‌تر مقدم است
  const markF = closest(l.pois, at, LANDMARK_MAX_M, (f) => named(f) && cls(f) in LANDMARK, (f, d) => d + Number(f.properties.rank ?? 10) * 15);
  const mark = markF && nameOf(markF);
  const type = markF ? LANDMARK[cls(markF)] : '';
  return {
    hood: hoodF && nameOf(hoodF),
    main: mainF && withKind(mainF),
    street,
    number: numberF && str(numberF.properties.housenumber).replace(/^پلاک\s*/, ''),
    landmark: mark && type && !mark.includes(type) ? `${type} ${mark}` : mark,
  };
}

const bareName = (s: string) => normalizeForSearch(s.trim().replace(KIND, ''));

/**
 * خیابانی که در فرم نوشته شده، روی کاشی‌ها: نزدیک‌ترین نقطه‌اش به `at` (وسط محله‌اش).
 * «خیابان معلم» با «معلم» یکی است؛ دورتر از `max` متر خیابان هم‌نام محلهٔ دیگری است.
 */
export function streetPoint(roads: GeoFeature[], at: { lng: number; lat: number }, name: string, max = 3000): { lng: number; lat: number } | undefined {
  const want = bareName(name);
  if (!want) return undefined;
  const k = (Math.PI / 180) * 6_371_000;
  const cos = Math.cos((at.lat * Math.PI) / 180);
  let best: { d: number; x: number; y: number } | undefined;
  const line = (cs: Pos[]) => {
    const ps = cs.map((c) => project(c[0] ?? 0, c[1] ?? 0, at));
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i]!;
      const b = ps[i + 1] ?? a;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / len)) : 0;
      const x = a[0] + t * dx;
      const y = a[1] + t * dy;
      const d = Math.hypot(x, y);
      if (d <= max && (!best || d < best.d)) best = { d, x, y };
    }
  };
  for (const f of roads) {
    const n = nameOf(f);
    if (!n || bareName(n) !== want) continue;
    if (f.geometry.type === 'LineString') line(f.geometry.coordinates as Pos[]);
    else if (f.geometry.type === 'MultiLineString') (f.geometry.coordinates as Pos[][]).forEach(line);
  }
  return best && { lng: at.lng + best.x / (k * cos), lat: at.lat + best.y / k };
}

/** نشانی کامل برای فیلد «نشانی کامل»: محله، خیابان اصلی، خیابان یا کوچه، پلاک، و نشانه. */
export function fullAddress(s: Spot): string {
  const parts = [s.hood, s.main, s.street, s.number && `پلاک ${s.number}`].filter((x): x is string => !!x);
  const seen = new Set<string>();
  const out = parts.filter((x) => { const k = normalizeForSearch(x); return seen.has(k) ? false : (seen.add(k), true); });
  if (s.landmark) out.push(`نزدیک ${s.landmark}`);
  return out.join('، ');
}

/** نام نقشه را به همان نوشتار فهرست محله‌ها و خیابان‌های شهر دفتر برمی‌گرداند تا با پیشنهادهای فرم یکی باشد. */
export function canonical(spot: Spot, city: CityPlaces | null | undefined): Spot {
  if (!city) return spot;
  const find = (index: CityPlaces['hoodIndex'], name?: string) => {
    if (!name) return -1;
    const n = normalizeForSearch(name);
    const bare = normalizeForSearch(name.replace(KIND, ''));
    return index.findIndex((x) => x.norm === n || x.bare === bare);
  };
  const h = find(city.hoodIndex, spot.hood);
  const s = find(city.streetIndex, spot.street);
  return { ...spot, hood: h >= 0 ? city.hoods[h] : spot.hood, street: s >= 0 ? city.streets[s]!.name : spot.street };
}

/** همان است که در فرم نوشته شده؟ (فاصله، نیم‌فاصله، ی و ک عربی و رقم فارسی/انگلیسی فرق حساب نمی‌شوند) */
export const sameName = (a: string, b?: string) => !!b && normalizeForSearch(a) === normalizeForSearch(b);
