import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type UserConfig } from 'vite';
import { pageRoutes } from '../../scripts/pageRoutes.mts';
import { webPath } from './src/webRoutes.ts';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ command, mode }) => {
  // نسخه‌ای که به سرور واقعی وصل است بی کلید عمومی مجوز، همهٔ دفترها را فقط‌خواندنی می‌کند؛ ساختنش را همین‌جا می‌بندیم.
  const env = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), 'VITE_');
  const api = env.VITE_KELID_API_URL ?? '';
  if (command === 'build' && api === 'demo') throw new Error('نسخهٔ قابل انتشار به سرور واقعی ورود نیاز دارد.');
  const remote = api !== '' && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(api);
  if (command === 'build' && remote && !env.VITE_KELID_LICENSE_KEY) {
    throw new Error('VITE_KELID_LICENSE_KEY is required when VITE_KELID_API_URL points to a real server (see .env.example).');
  }
  return config;
});

const config = {
  appType: 'mpa',
  // نسخهٔ برنامه برای گزارش خطا و نظر کاربر
  define: { __KELID_VERSION__: JSON.stringify((JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8')) as { version: string }).version) },
  plugins: [
    react(),
    pageRoutes(webPath),
    // نصب روی گوشی و کار بدون اینترنت. Service Worker را خود برنامه فقط در وب ثبت می‌کند (main.tsx)، نه در ویندوز.
    VitePWA({
      injectRegister: false,
      // نسخهٔ تازه با تأیید کاربر فعال می‌شود (pwa.tsx)، نه با تازه شدن ناگهانی صفحه
      registerType: 'prompt',
      includeAssets: ['favicon.ico', 'icons/apple-touch-icon.png'],
      manifest: {
        id: './',
        name: 'بوملک — سامانه فایل املاک',
        short_name: 'بوملک',
        description: 'فایل‌ها، مشتری‌ها و بازدیدهای دفتر املاک؛ روی همین دستگاه و بدون اینترنت.',
        lang: 'fa',
        dir: 'rtl',
        start_url: './',
        scope: './',
        display: 'standalone',
        theme_color: '#0E4D3F',
        background_color: '#EFEEEA',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // پوستهٔ برنامه، SQLite (wasm) و فونت‌ها از قبل ذخیره می‌شوند تا بدون اینترنت هم باز شود.
        globPatterns: ['**/*.{js,css,html,wasm,woff2,png,ico,webmanifest}'],
        // محله و خیابان هزار شهر از قبل دانلود نمی‌شود؛ هر دفتر فقط شهر خودش را یک بار می‌گیرد و نگه می‌دارد.
        // موتور نقشه هم (۱.۶ مگابایت) بی اینترنت به کاری نمی‌آید؛ فقط وقتی فرم فایل باز شد گرفته می‌شود.
        globIgnores: ['**/assets/places/**', '**/assets/map/**'],
        runtimeCaching: [
          { urlPattern: /\/assets\/places\//, handler: 'CacheFirst', options: { cacheName: 'kelid-places', expiration: { maxEntries: 8 } } },
          { urlPattern: /\/assets\/map\//, handler: 'CacheFirst', options: { cacheName: 'kelid-map', expiration: { maxEntries: 4 } } },
        ],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: 'index.html',
        navigateFallbackAllowlist: [new RegExp(webPath.source.slice(0, -1) + '(?:\\?.*)?$')],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  // خروجی ویندوز جداگانه با --base ./ ساخته می‌شود.
  base: '/',
  server: { port: 5173, strictPort: true },
  // فایل wasm باید همان‌طور که هست سرو شود؛ پیش‌بسته‌بندی Vite آن را خراب می‌کند.
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  worker: { format: 'es' },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // فایل‌های شهرها پوشهٔ جدا دارند تا Service Worker از پیش‌دانلودشان بگذرد (globIgnores بالا).
    rollupOptions: { output: { chunkFileNames: (c) => (c.facadeModuleId?.includes('/places/data/') ? 'assets/places/[name]-[hash].js' : c.facadeModuleId?.endsWith('/map/engine.ts') ? 'assets/map/[name]-[hash].js' : 'assets/[name]-[hash].js') } },
  },
} satisfies UserConfig;
