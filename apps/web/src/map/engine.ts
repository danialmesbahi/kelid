import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerSource from 'maplibre-gl/dist/maplibre-gl-worker.mjs?raw';
import fontUrl from 'vazirmatn/fonts/webfonts/Vazirmatn-Medium.woff2?inline';
import { mapStyle, readColors } from './style';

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

export function openMap(container: HTMLElement, center: [lng: number, lat: number], zoom: number): KelidMap {
  return new maplibregl.Map({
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
}

/** رنگ‌های نقشه با عوض شدن پوستهٔ روشن/تیره. */
export function restyle(map: KelidMap, container: HTMLElement) {
  map.setStyle(mapStyle(readColors(container), fontUrl));
}
