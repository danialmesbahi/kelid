import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';

// سبک نقشهٔ کلید روی کاشی‌های برداری با طرح OpenMapTiles؛ رنگ‌ها از توکن‌های --map-* در kelid.css خوانده می‌شوند
// تا نقشه با پوستهٔ روشن و تیره هم‌خانواده باشد و پین ملک تنها رنگ پررنگ صفحه بماند.

/** نشانی TileJSON کاشی‌ها. پیش‌فرض: OpenFreeMap (رایگان، بی‌کلید). برای سرور خودمان: VITE_MAP_TILES. */
export const TILES_URL = (import.meta.env.VITE_MAP_TILES as string | undefined) || 'https://tiles.openfreemap.org/planet';

const TOKENS = ['land', 'park', 'water', 'road', 'road-line', 'major', 'major-line', 'build', 'label', 'halo'] as const;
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
      { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': c.park } },
      { id: 'green', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: cls('grass', 'wood'), paint: { 'fill-color': c.park, 'fill-opacity': 0.7 } },
      { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', filter: notTunnel, paint: { 'fill-color': c.water } },
      { id: 'river', type: 'line', source: 'omt', 'source-layer': 'waterway', filter: notTunnel, paint: { 'line-color': c.water, 'line-width': width(10, 0.5, 18, 6) } },
      { id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': c.build, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0, 15, 1] } },
      ...road('minor', ['minor', 'service', 'track'], c.road, c['road-line'], 12, [12, 0.5, 14, 2, 18, 14], [12, 0.75, 14, 3.5, 18, 16.5]),
      ...road('mid', ['secondary', 'tertiary'], c.road, c['road-line'], 9, [9, 0.6, 13, 3, 18, 20], [9, 1, 13, 4.5, 18, 23]),
      ...road('major', ['primary', 'trunk', 'motorway'], c.major, c['major-line'], 5, [5, 0.6, 12, 3.5, 18, 26], [5, 1, 12, 5, 18, 29]),
      {
        id: 'road-name', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 13,
        filter: cls('minor', 'secondary', 'tertiary', 'primary', 'trunk'),
        layout: { 'symbol-placement': 'line', 'text-field': NAME, 'text-font': [FONT], 'text-size': ['interpolate', ['linear'], ['zoom'], 13, 11, 18, 14], 'text-max-angle': 30 },
        paint: { 'text-color': c.label, 'text-halo-color': c.road, 'text-halo-width': 1.6 },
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
