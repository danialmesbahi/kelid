import { setupNavigation } from './sections';
import { setupFilm, setupHighlights } from './film';
import { setupAnalytics } from './analytics';

declare const __SITE_GA_ID__: string;
setupNavigation(() => {
  if (__SITE_GA_ID__) setupAnalytics(__SITE_GA_ID__, import.meta.env.VITE_SITE_URL);
  setupFilm();
  setupHighlights();
});

// فقط رفتارهای پیش‌فرض مرورگر در لندینگ. متن و تصویر در HTML اصلی می‌مانند.
for (const event of ['copy', 'cut', 'dragstart']) {
  document.addEventListener(event, (e) => e.preventDefault());
}
