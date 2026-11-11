import { normalizeForSearch } from '@kelid/core';
import type { CityPlaces } from '../places/places';

// «این‌جا کجاست؟» بدون سرور و بدون سرویس نشانی‌یابی: از همان کاشی‌های نقشه که روی دستگاه است،
// نزدیک‌ترین نقطهٔ محله و نزدیک‌ترین خیابان به پین پیدا می‌شود و با فهرست محله‌های شهر دفتر یکی می‌شود.

type Pos = number[];
type Geometry =
  | { type: 'Point'; coordinates: Pos }
  | { type: 'MultiPoint'; coordinates: Pos[] }
  | { type: 'LineString'; coordinates: Pos[] }
  | { type: 'MultiLineString'; coordinates: Pos[][] }
  | { type: string; coordinates?: unknown };
export type GeoFeature = { properties: Record<string, unknown>; geometry: Geometry };
export type Spot = { hood?: string; street?: string };

/** محله دورتر از این، محلهٔ پین نیست. */
const HOOD_MAX_M = 1500;
/** خیابان دورتر از این، خیابان ملک نیست. */
const STREET_MAX_M = 120;

const nameOf = (f: GeoFeature) => {
  const v = f.properties['name:fa'] ?? f.properties.name;
  return typeof v === 'string' ? v.trim() : '';
};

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

function closest(fs: GeoFeature[], at: { lng: number; lat: number }, max: number, ok: (f: GeoFeature) => boolean = () => true): string | undefined {
  let best: { name: string; d: number } | undefined;
  for (const f of fs) {
    const name = nameOf(f);
    if (!name || !ok(f)) continue;
    const d = distance(f.geometry, at);
    if (d <= max && (!best || d < best.d)) best = { name, d };
  }
  return best?.name;
}

// «منطقه ۶ شهرداری تهران» و «ناحیه ۵» محله نیستند؛ تقسیم‌های شهرداری‌اند.
const DISTRICT = /^(منطقه|ناحیه)\s|شهرداری/;

/**
 * محله و خیابان جای پین. places: نقطه‌های لایهٔ place کاشی‌ها، roads: خط‌های transportation_name.
 * محلهٔ کوچک (neighbourhood/quarter) بر ناحیهٔ بزرگ (suburb) مقدم است.
 */
export function spotAt(at: { lng: number; lat: number }, places: GeoFeature[], roads: GeoFeature[]): Spot {
  const cls = (...xs: string[]) => (f: GeoFeature) => xs.includes(String(f.properties.class)) && !DISTRICT.test(nameOf(f));
  const hood = closest(places, at, HOOD_MAX_M, cls('neighbourhood', 'quarter')) ?? closest(places, at, HOOD_MAX_M * 2, cls('suburb'));
  const street = closest(roads, at, STREET_MAX_M);
  return { hood, street };
}

/** نام نقشه را به همان نوشتار فهرست محله‌ها و خیابان‌های شهر دفتر برمی‌گرداند تا با پیشنهادهای فرم یکی باشد. */
export function canonical(spot: Spot, city: CityPlaces | null | undefined): Spot {
  if (!city) return spot;
  const find = (index: CityPlaces['hoodIndex'], name?: string) => {
    if (!name) return -1;
    const n = normalizeForSearch(name);
    const bare = normalizeForSearch(name.replace(/^(خیابان|بلوار|بزرگراه|کوچه|میدان|کوی|اتوبان) /, ''));
    return index.findIndex((x) => x.norm === n || x.bare === bare);
  };
  const h = find(city.hoodIndex, spot.hood);
  const s = find(city.streetIndex, spot.street);
  return { hood: h >= 0 ? city.hoods[h] : spot.hood, street: s >= 0 ? city.streets[s]!.name : spot.street };
}

/** همان است که در فرم نوشته شده؟ (فاصله، نیم‌فاصله، ی و ک عربی فرق حساب نمی‌شوند) */
export const sameName = (a: string, b?: string) => !!b && normalizeForSearch(a) === normalizeForSearch(b);
