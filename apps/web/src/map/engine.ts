import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerSource from 'maplibre-gl/dist/maplibre-gl-worker.mjs?raw';
import fontUrl from 'vazirmatn/fonts/webfonts/Vazirmatn-Medium.woff2?inline';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { spotAt, streetPoint, type GeoFeature, type Layers, type Spot } from './near';
import { drawIcon, mapStyle, readColors } from './style';

// موتور نقشه (حدود ۱.۶ مگابایت) فقط وقتی فرم فایل باز می‌شود بار می‌شود، نه با خود برنامه.
// worker و قلم داخل همین بسته‌اند (blob و data:)، چون برنامهٔ ویندوز از file:// باز می‌شود و آنجا
// کتابخانه نمی‌تواند فایل‌های کنار برنامه را با fetch بخواند.
maplibregl.setWorkerUrl(URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' })));

export type KelidMap = maplibregl.Map;

/** پیام‌های راهنمای حرکت با دو انگشت / Ctrl، به فارسی. */
const LOCALE = {
  'CooperativeGesturesHandler.WindowsHelpText': 'برای بزرگ و کوچک کردن نقشه، Ctrl را نگه دارید و چرخ موس را بچرخانید.',
  'CooperativeGesturesHandler.MacHelpText': 'برای بزرگ و کوچک کردن نقشه، ⌘ را نگه دارید و اسکرول کنید.',
  'CooperativeGesturesHandler.MobileHelpText': 'برای جابه‌جا کردن نقشه از دو انگشت استفاده کنید.',
};

/** مرکز نقشه (نوک پین) در ۳۸٪ ارتفاع، نه وسط؛ زیر پین جای برچسب نشانی است. با map.css (.lp-pin) یکی بماند. */
const PIN_AT = 0.38;
const padFor = (el: HTMLElement) => ({ top: 0, left: 0, right: 0, bottom: Math.round(el.clientHeight * (1 - 2 * PIN_AT)) });

export function openMap(container: HTMLElement, center: [lng: number, lat: number], zoom: number): KelidMap {
  const map = new maplibregl.Map({
    container,
    style: mapStyle(readColors(container), fontUrl),
    center,
    zoom,
    minZoom: 4,
    maxZoom: 19,
    // نقشهٔ وسط فرم نباید اسکرول صفحه را بگیرد؛ در حالت تمام‌صفحه آزاد می‌شود.
    cooperativeGestures: true,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    attributionControl: false,
    locale: LOCALE,
  });
  map.setPadding(padFor(container));
  // نشانه‌ها با رنگ پوستهٔ همان لحظه کشیده می‌شوند؛ بعد از عوض شدن پوسته (setStyle) دوباره خواسته می‌شوند
  map.setMissingStyleImageResolver((id) => {
    const img = drawIcon(id, readColors(container));
    if (img && !map.hasImage(id)) map.addImage(id, img, { pixelRatio: 2 });
  });
  map.on('resize', () => map.setPadding(padFor(container)));
  return map;
}

/** رنگ‌های نقشه با عوض شدن پوستهٔ روشن/تیره. */
export function restyle(map: KelidMap, container: HTMLElement) {
  map.setStyle(mapStyle(readColors(container), fontUrl));
}

// «این‌جا کجاست؟»: کاشی‌های زوم ۱۴ دور پین (همان‌ها که نقشه گرفته و در کش مرورگر است) خوانده می‌شوند،
// چون در زوم بالا فقط یک کاشی دیده می‌شود و نقطهٔ محله ممکن است در کاشی کناری باشد.
const Z = 14;
const decoded = new Map<string, Promise<Layers>>();

function readTile(url: string, x: number, y: number) {
  const key = `${url}|${x}|${y}`;
  let p = decoded.get(key);
  if (!p) {
    p = fetch(url.replace('{z}', String(Z)).replace('{x}', String(x)).replace('{y}', String(y)), { cache: 'force-cache' })
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((buf) => {
        const tile = new VectorTile(new PbfReader(buf));
        const all = (name: string) => {
          const layer = tile.layers[name];
          const out: GeoFeature[] = [];
          for (let i = 0; layer && i < layer.length; i++) out.push(layer.feature(i).toGeoJSON(x, y, Z) as unknown as GeoFeature);
          return out;
        };
        return { places: all('place'), roads: all('transportation_name'), numbers: all('housenumber'), pois: all('poi') };
      });
    p.catch(() => decoded.delete(key));
    decoded.set(key, p);
    // فقط چند محلهٔ اخیر در حافظه
    if (decoded.size > 36) decoded.delete(decoded.keys().next().value!);
  }
  return p;
}

/** کاشی‌های ۳×۳ دور یک نقطه؛ آن‌ها که نرسیدند کنار گذاشته می‌شوند. */
async function tilesAround(map: KelidMap, at: { lng: number; lat: number }): Promise<Layers[]> {
  const url = (map.getSource('omt') as maplibregl.VectorTileSource | undefined)?.tiles?.[0];
  if (!url) return [];
  const n = 2 ** Z;
  const tx = Math.floor(((at.lng + 180) / 360) * n);
  const r = (at.lat * Math.PI) / 180;
  const ty = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  const tiles = await Promise.allSettled([-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => readTile(url, tx + dx, ty + dy))));
  return tiles.flatMap((t) => (t.status === 'fulfilled' ? [t.value] : []));
}

/** جای خیابانی که در فرم نوشته شده، نزدیک محله‌اش؛ پیدا نشد: undefined. */
export async function streetNear(map: KelidMap, at: { lng: number; lat: number }, name: string) {
  return streetPoint((await tilesAround(map, at)).flatMap((t) => t.roads), at, name);
}

/** نشانی نزدیک یک نقطه؛ اگر کاشی‌ها نرسیدند، خالی. */
export async function spotNear(map: KelidMap, at: { lng: number; lat: number }): Promise<Spot> {
  const ok = await tilesAround(map, at);
  if (!ok.length) return {};
  return spotAt(at, {
    places: ok.flatMap((t) => t.places),
    roads: ok.flatMap((t) => t.roads),
    numbers: ok.flatMap((t) => t.numbers),
    pois: ok.flatMap((t) => t.pois),
  });
}
