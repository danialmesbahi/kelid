// در صفحهٔ باز، تغییرات پنل بوملک با هر بررسی فهرست روی کارت‌ها می‌نشینند.
// صفحه بی این اسکریپت هم کامل است (فهرست زمان ساخت)؛ این فقط اگر فهرست سرور فرق داشت بخش قیمت را عوض می‌کند.
import { toFaDigits } from '../../../packages/core/src/persian';
import { onDiscountEnd, watchCatalog } from '../../../packages/ui/src/watchCatalog';
import { catalogOffers, catalogStamp, pricingHtml } from '../build/pricing';
import { activePlan, type Catalog } from '../../../packages/core/src/plans';
import { linkSections, setupNavigation } from './sections';
import { setupFilm, setupHighlights } from './film';
import { setupAnalytics } from './analytics';

declare const __SITE_GA_ID__: string;
const valid = (c: unknown): c is Catalog & { trialDays: number } => {
  const x = c as Partial<Catalog & { trialDays: number }> | null;
  return !!x && Array.isArray(x.plans) && Array.isArray(x.terms) && typeof x.trialDays === 'number';
};

let initialized = false;
setupNavigation(() => {
  // The home DOM is reused, including its observers, video controls and selected plan.
  if (!initialized) {
    initialized = true;
    if (__SITE_GA_ID__) setupAnalytics(__SITE_GA_ID__, import.meta.env.VITE_SITE_URL);
    setupFilm();
    setupHighlights();
  }
  return watchPricing();
});

// فقط رفتارهای پیش‌فرض مرورگر در لندینگ. متن و تصویر در HTML اصلی می‌مانند.
for (const event of ['copy', 'cut', 'dragstart']) {
  document.addEventListener(event, (e) => e.preventDefault());
}

function watchPricing() {
  const box = document.getElementById('pricing-live');
  const api = box?.dataset.api;
  if (!box || !api) return;
  let cancelExpiry: (() => void) | undefined;
  const load = async (): Promise<unknown> => {
    const r = await fetch(api + '/plans', { credentials: 'omit', cache: 'no-cache', signal: AbortSignal.timeout(8000) });
    return r.ok ? r.json() : null;
  };
  const render = (c: unknown) => {
    if (!valid(c) || !c.plans.length || !c.terms.length) return;
    cancelExpiry?.();
    const until = Math.min(...c.plans.map((p) => p.discountUntil ? Date.parse(p.discountUntil) : Infinity));
    cancelExpiry = onDiscountEnd(until, () => render({ ...c, plans: c.plans.map((p) => activePlan(p)) }));
    const stamp = catalogStamp({ plans: c.plans, terms: c.terms }, c.trialDays);
    if (stamp === box.dataset.v) return;
    const picked = box.querySelector<HTMLInputElement>('input[name="period"]:checked')?.id.slice(2);
    const html = pricingHtml(c, c.trialDays, picked);
    if (!html) return;
    const days = toFaDigits(c.trialDays);
    document.querySelectorAll('[data-trial]').forEach((el) => { el.textContent = days; });
    const focused = box.contains(document.activeElement);
    box.innerHTML = html;
    linkSections(box);
    box.dataset.v = stamp;
    if (focused) box.querySelector<HTMLInputElement>('input:checked')?.focus({ preventScroll: true });
    const schema = document.querySelector('script[type="application/ld+json"]');
    if (!schema?.textContent) return;
    const data = JSON.parse(schema.textContent.replace(/هر دفتر تازه [۰-۹]+ روز/, 'هر دفتر تازه ' + days + ' روز'));
    const app = data['@graph']?.find((x: Record<string, unknown>) => x['@type'] === 'SoftwareApplication');
    if (app) {
      app.offers = catalogOffers(c);
      schema.textContent = JSON.stringify(data);
    }
  };
  const stop = watchCatalog(load, render, import.meta.env.DEV && api.endsWith('/__demo') ? 1500 : undefined);
  return () => {
    stop();
    cancelExpiry?.();
  };
}
