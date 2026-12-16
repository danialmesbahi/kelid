import { DEFAULT_CATALOG, TRIAL_DAYS, normalizeDiscountCode, forSale, planFeatures, withGlobalDiscount } from '../../../packages/core/src/plans';
import type { AdminCatalog } from './api';

export type DemoCodes = Record<string, { hash: string; off: number; until: string; perPhone?: number | null; campaign?: string }>;
// ستاره نمی‌تواند شناسه پلن باشد.
export const SHARED_CODE = '*';
type DemoCatalog = Pick<AdminCatalog, 'plans' | 'terms' | 'globalDiscount'> & { codes: DemoCodes };

export async function demoCodeHash(plan: string, code: string) {
  const data = new TextEncoder().encode(plan + ':' + normalizeDiscountCode(code));
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
}

function publish(catalog: DemoCatalog) {
  import.meta.hot?.send('boomelk:plans', { ...publicDemoCatalog(catalog), codes: catalog.codes });
}
const key = 'kelid.admin.demo.catalog.v1';

// شناسه مدت در کلاس‌های CSS سایت هم به کار می‌رود و مثل سرور باید فقط حروف کوچک باشد.
export function demoCatalogId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(10)), (n) => String.fromCharCode(97 + (n % 26))).join('');
}

export function publicDemoCatalog({ plans, terms, globalDiscount }: Pick<DemoCatalog, 'plans' | 'terms' | 'globalDiscount'>) {
  const visible = forSale({ plans: plans.filter((p) => !p.deleted), terms: terms.filter((t) => !t.deleted) });
  return { ...visible, plans: visible.plans.map((p) => ({ ...withGlobalDiscount(p, globalDiscount), features: planFeatures(p) })), trialDays: TRIAL_DAYS };
}

export function readDemoCatalog(): DemoCatalog {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as DemoCatalog | null;
    if (saved?.plans.length && saved.terms.length) {
      saved.codes ??= {};
      publish(saved);
      return saved;
    }
  } catch {
    // بدون دسترسی به حافظه، پیش‌نمایش همچنان کار می‌کند.
  }
  return { ...structuredClone(DEFAULT_CATALOG), codes: {} };
}

export function saveDemoCatalog(catalog: DemoCatalog) {
  try {
    localStorage.setItem(key, JSON.stringify(catalog));
  } catch {
    // در مرورگر خصوصی تغییرات تا پایان نشست می‌مانند.
  }
  publish(catalog);
}
