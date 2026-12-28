import { addDays, addJalaliMonths, tehranAt, tehranIso, tehranToday, type Client, type KelidStore, type Listing } from '@kelid/core';
import { peekQuery } from './data';

/**
 * کوئری صفحه‌های اصلی در یک جا، تا Shell بتواند آن‌ها را از قبل گرم کند (prefetchQuery)
 * و باز شدن هر صفحه با داده‌ی آماده و بدون مکث باشد.
 */
type Q<T> = { key: string; fn: (s: KelidStore) => Promise<T> };
const q = <T,>(key: string, fn: (s: KelidStore) => Promise<T>): Q<T> => ({ key, fn });

export const filesQuery = q('files', async (s) => {
  const [all, clients, folders] = await Promise.all([s.listListings(), s.listClients(), s.listFolders()]);
  return { all, clients, folders };
});

export const clientsQuery = q('clients', async (s) => {
  const [clients, listings] = await Promise.all([s.listClients(), s.listListings()]);
  return { clients, listings };
});

export const coverThumbsQuery = q('cover-thumbs', (s) => s.coverThumbs());

export const navCountsQuery = q('nav-counts', async (s) => {
  const [l, c] = await Promise.all([s.listListings(), s.listClients()]);
  return { files: l.length, clients: c.length };
});

export const paletteQuery = q('palette', async (s) => {
  const [listings, clients] = await Promise.all([s.listListings(), s.listClients()]);
  return { listings, clients };
});

/** برنامهٔ امروز؛ کلید با روز عوض می‌شود تا بعد از نیمه‌شب برنامهٔ تازه بیاید. */
export function todayQuery() {
  const dayStart = new Date(`${tehranToday()}T00:00:00+03:30`).toISOString();
  const dayEnd = new Date(new Date(dayStart).getTime() + 86_400_000).toISOString();
  return q(`today:${dayStart}`, async (s) => {
    const [visits, todos, listings, clients, folders] = await Promise.all([s.listVisits(dayStart, dayEnd), s.listTodos(), s.listListings(), s.listClients(), s.listFolders()]);
    return { visits, todos, listings, clients, folders };
  });
}

/** یک فایل و فهرست مشتری‌ها از دادهٔ صفحه‌های اصلی که در حافظه است، بی‌آنکه منتظر دیتابیس بمانیم. */
export function cachedListing(id: string): { l: Listing; clients: Client[] } | undefined {
  for (const key of [filesQuery.key, todayQuery().key]) {
    const d = peekQuery<{ listings?: Listing[]; all?: Listing[]; clients: Client[] }>(key);
    const l = (d?.all ?? d?.listings)?.find((x) => x.id === id);
    if (d && l) return { l, clients: d.clients };
  }
  return undefined;
}

/** قرارهای چند روز پشت سر هم برای تقویم، با فایل‌ها (رنگ پلاک) و مشتری‌ها (نام). */
export function calendarQuery(fromKey: string, days: number) {
  const from = tehranAt(fromKey, 0);
  const to = tehranAt(addDays(fromKey, days), 0);
  return q(`calendar:${fromKey}:${days}`, async (s) => {
    const [visits, listings, clients] = await Promise.all([s.listVisits(from, to), s.listListings(), s.listClients()]);
    return { visits, listings, clients };
  });
}

/** خط معامله: معامله‌ها با فایل‌ها (همهٔ وضعیت‌ها) و مشتری‌ها. */
export const dealsQuery = q('deals', async (s) => {
  const [deals, listings, clients] = await Promise.all([s.listDeals(), s.listListings(), s.listClients()]);
  return { deals, listings, clients };
});

/** گزارش دفتر: یک سال بازدید بس است؛ بازهٔ «امسال» و نمودار شش‌ماهه از آن بیرون نمی‌زنند. */
export const reportsQuery = q('reports', async (s) => {
  const today = tehranToday();
  const [listings, clients, deals, visits] = await Promise.all([
    s.listListings(),
    s.listClients(),
    s.listDeals(),
    s.listVisits(tehranIso(addJalaliMonths(today, -12), '00:00'), tehranIso(addDays(today, 1), '00:00')),
  ]);
  return { listings, clients, deals, visits };
});
