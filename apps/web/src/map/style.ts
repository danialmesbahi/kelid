import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';

// سبک نقشهٔ بوملک روی کاشی‌های برداری با طرح OpenMapTiles؛ رنگ‌ها از توکن‌های --map-* در kelid.css خوانده می‌شوند
// تا نقشه با پوستهٔ روشن و تیره هم‌خانواده باشد و پین ملک تنها رنگ پررنگ صفحه بماند.

/** نشانی TileJSON کاشی‌ها. پیش‌فرض: OpenFreeMap (رایگان، بی‌کلید). برای سرور خودمان: VITE_MAP_TILES. */
export const TILES_URL = (import.meta.env.VITE_MAP_TILES as string | undefined) || 'https://tiles.openfreemap.org/planet';

const TOKENS = ['land', 'park', 'water', 'road', 'road-line', 'major', 'major-line', 'build', 'label', 'halo', 'build-line', 'civic', 'poi', 'poi-ink', 'park-ink', 'num'] as const;
export type MapColors = Record<(typeof TOKENS)[number], string>;

export function readColors(el: Element): MapColors {
  const cs = getComputedStyle(el);
  return Object.fromEntries(TOKENS.map((t) => [t, cs.getPropertyValue(`--map-${t}`).trim() || '#888'])) as MapColors;
}

const FONT = 'Vazirmatn';
// نام فارسی اگر هست، وگرنه همان نام محلی (که در ایران فارسی است)
const NAME: ExpressionSpecification = ['coalesce', ['get', 'name:fa'], ['get', 'name']];
const isLine: ExpressionSpecification = ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false];
const notTunnel: ExpressionSpecification = ['!=', ['get', 'brunnel'], 'tunnel'];
const cls = (...xs: string[]): ExpressionSpecification => ['match', ['get', 'class'], xs, true, false];
/** پهنای خط بر حسب زوم؛ نمایی تا خیابان‌ها در زوم بالا پهن و خوانا شوند. */
const width = (...stops: number[]): ExpressionSpecification => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops];

const POI = ['hospital', 'school', 'college', 'park', 'place_of_worship', 'library', 'stadium', 'town_hall', 'police', 'post', 'fire_station', 'museum'];
const poiIcon: ExpressionSpecification = ['match', ['get', 'class'], 'hospital', 'poi-health', 'park', 'poi-park', 'poi-dot'];

/** نشانه‌های کوچک نقشه، بی فایل sprite: روی بوم کشیده می‌شوند (با رنگ پوستهٔ فعلی) و نقشه هر وقت خواست می‌گیرد. */
export function drawIcon(id: string, c: MapColors): ImageData | undefined {
  const S = 32; // دو برابر، برای صفحه‌های رتینا
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  if (!g) return;
  const mid = S / 2;
  if (id === 'poi-metro') {
    g.fillStyle = c['poi-ink'];
    g.beginPath(); g.roundRect(2, 2, S - 4, S - 4, 9); g.fill();
    g.fillStyle = c.label;
    g.beginPath(); g.roundRect(5, 5, S - 10, S - 10, 7); g.fill();
    g.strokeStyle = c['poi-ink']; g.lineWidth = 3; g.lineJoin = 'round'; g.lineCap = 'round';
    g.beginPath(); g.moveTo(10.5, 21.5); g.lineTo(10.5, 10.5); g.lineTo(16, 17); g.lineTo(21.5, 10.5); g.lineTo(21.5, 21.5); g.stroke();
  } else if (id.startsWith('poi-')) {
    g.fillStyle = c['poi-ink'];
    g.beginPath(); g.arc(mid, mid, 11, 0, Math.PI * 2); g.fill();
    g.fillStyle = id === 'poi-park' ? c['park-ink'] : c.poi;
    g.beginPath(); g.arc(mid, mid, 8.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = c['poi-ink'];
    if (id === 'poi-health') { g.fillRect(mid - 1.5, mid - 5, 3, 10); g.fillRect(mid - 5, mid - 1.5, 10, 3); }
    else { g.beginPath(); g.arc(mid, mid, 3, 0, Math.PI * 2); g.fill(); }
  } else return;
  return g.getImageData(0, 0, S, S);
}

export function mapStyle(c: MapColors, fontUrl: string): StyleSpecification {
  const road = (id: string, classes: string[], fill: string, line: string, minzoom: number, w: number[], cw: number[]): LayerSpecification[] => [
    { id: `${id}-case`, type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom, filter: ['all', isLine, notTunnel, cls(...classes)], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': line, 'line-width': width(...cw) } },
    { id, type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom, filter: ['all', isLine, notTunnel, cls(...classes)], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': fill, 'line-width': width(...w) } },
  ];
  return {
    version: 8,
    sources: { omt: { type: 'vector', url: TILES_URL, attribution: '© OpenStreetMap' } },
    'font-faces': { [FONT]: [{ url: fontUrl }] },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': c.land } },
      // بیمارستان، مدرسه و دانشگاه کمی رنگ می‌گیرند تا بافت محله خوانا شود
      { id: 'civic', type: 'fill', source: 'omt', 'source-layer': 'landuse', filter: cls('hospital', 'school', 'university', 'college'), paint: { 'fill-color': c.civic } },
      { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': c.park } },
      { id: 'green', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: cls('grass', 'wood'), paint: { 'fill-color': c.park, 'fill-opacity': 0.7 } },
      { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', filter: notTunnel, paint: { 'fill-color': c.water } },
      { id: 'river', type: 'line', source: 'omt', 'source-layer': 'waterway', filter: notTunnel, paint: { 'line-color': c.water, 'line-width': width(10, 0.5, 18, 6) } },
      // سایهٔ کوتاه زیر ساختمان‌ها حس برجستگی می‌دهد، بی آنکه نقشه را کج (سه‌بعدی) کنیم
      { id: 'building-shade', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 15, paint: { 'fill-color': c['build-line'], 'fill-translate': [1.5, 1.5], 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 15, 0, 16, 1] } },
      { id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': c.build, 'fill-outline-color': c['build-line'], 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, 1] } },
      ...road('minor', ['minor', 'service', 'track'], c.road, c['road-line'], 12, [12, 0.5, 14, 2, 18, 14], [12, 0.75, 14, 3.5, 18, 16.5]),
      ...road('mid', ['secondary', 'tertiary'], c.road, c['road-line'], 9, [9, 0.6, 13, 3, 18, 20], [9, 1, 13, 4.5, 18, 23]),
      ...road('major', ['primary', 'trunk', 'motorway'], c.major, c['major-line'], 5, [5, 0.6, 12, 3.5, 18, 26], [5, 1, 12, 5, 18, 29]),
      {
        // پلاک ساختمان‌ها در زوم نزدیک؛ مشاور با آن خانه را روی نقشه پیدا می‌کند
        id: 'house-num', type: 'symbol', source: 'omt', 'source-layer': 'housenumber', minzoom: 17.5,
        layout: { 'text-field': ['get', 'housenumber'], 'text-font': [FONT], 'text-size': 10.5, 'text-padding': 2 },
        paint: { 'text-color': c.num, 'text-halo-color': c.build, 'text-halo-width': 1.2 },
      },
      {
        // نشانه‌های محله (بیمارستان، مدرسه، پارک، مسجد…)؛ کم و آرام، فقط در زوم نزدیک
        id: 'poi', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 15.5,
        filter: ['all', ['<=', ['get', 'rank'], 24], ['any', cls(...POI), ['match', ['get', 'subclass'], ['mall', 'supermarket', 'department_store', 'marketplace'], true, false]]],
        layout: {
          'icon-image': poiIcon, 'text-field': NAME, 'text-font': [FONT], 'text-size': 11.5, 'text-max-width': 8,
          'text-anchor': 'top', 'text-offset': [0, 0.75], 'text-optional': true, 'symbol-sort-key': ['get', 'rank'],
        },
        paint: { 'text-color': c.label, 'text-halo-color': c.halo, 'text-halo-width': 1.6, 'text-opacity': 0.9 },
      },
      {
        id: 'road-name', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 13,
        filter: cls('minor', 'secondary', 'tertiary', 'primary', 'trunk'),
        layout: { 'symbol-placement': 'line', 'text-field': NAME, 'text-font': [FONT], 'text-size': ['interpolate', ['linear'], ['zoom'], 13, 11, 18, 14], 'text-max-angle': 30 },
        paint: { 'text-color': c.label, 'text-halo-color': c.road, 'text-halo-width': 1.6 },
      },
      {
        // ایستگاه مترو برای خرید و اجاره مهم است؛ زودتر و پررنگ‌تر از بقیهٔ نشانه‌ها
        id: 'metro', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 13,
        filter: ['all', cls('railway'), ['match', ['get', 'subclass'], ['subway', 'station', 'halt'], true, false]],
        layout: {
          'icon-image': 'poi-metro', 'text-field': NAME, 'text-font': [FONT], 'text-size': ['interpolate', ['linear'], ['zoom'], 13, 11, 17, 13],
          'text-max-width': 8, 'text-anchor': 'top', 'text-offset': [0, 0.85], 'text-optional': true,
        },
        paint: { 'text-color': c.label, 'text-halo-color': c.halo, 'text-halo-width': 1.8 },
      },
      {
        id: 'water-name', type: 'symbol', source: 'omt', 'source-layer': 'water_name', minzoom: 11,
        layout: { 'text-field': NAME, 'text-font': [FONT], 'text-size': 12 },
        paint: { 'text-color': c.label, 'text-halo-color': c.water, 'text-halo-width': 1.2, 'text-opacity': 0.8 },
      },
      {
        id: 'hood', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 12,
        filter: cls('suburb', 'neighbourhood', 'quarter'),
        layout: { 'text-field': NAME, 'text-font': [FONT], 'text-size': ['interpolate', ['linear'], ['zoom'], 11, 12, 16, 15], 'text-max-width': 8, 'text-padding': 6 },
        paint: { 'text-color': c.label, 'text-halo-color': c.halo, 'text-halo-width': 2 },
      },
      {
        id: 'town', type: 'symbol', source: 'omt', 'source-layer': 'place', maxzoom: 14,
        filter: cls('city', 'town', 'village'),
        layout: { 'text-field': NAME, 'text-font': [FONT], 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 12, 12, 17] },
        paint: { 'text-color': c.label, 'text-halo-color': c.halo, 'text-halo-width': 2 },
      },
    ],
  };
}
