// گزارش دفتر: همه از داده‌های خود دستگاه حساب می‌شود؛ نه جدول تازه‌ای لازم است نه سرور.
import { dealCommission } from './deals';
import { addJalaliMonths, jalaliOf, JALALI_MONTHS, startOfJalaliMonth, tehranDayKey } from './jalali';
import { bestMatches } from './match';
import type { Client, Deal, DealStage, DealType, Listing, Visit } from './model';
import { normalizeForSearch } from './persian';

export type ReportPeriod = 'month' | 'quarter' | 'year';

export interface OfficeReport {
  /** اولین روز بازه (کلید روز) */
  from: string;
  newListings: number;
  newClients: number;
  /** بازدیدهایی که وقتشان گذشته؛ همه تیک «انجام شد» نمی‌زنند. */
  visits: number;
  closed: number;
  income: number;
  /** فایل‌های در جریان (نه بسته و نه بایگانی) به تفکیک نوع معامله */
  stock: Record<DealType, number>;
  /** معامله‌های در جریان در هر مرحله؛ «منصرف شد» فقط در همین بازه */
  stages: Record<DealStage, number>;
  /** شش ماه آخر، قدیمی به جدید */
  months: Array<{ label: string; income: number; closed: number; newListings: number }>;
  /** محله‌هایی که بیشترین فایل یا مشتری دارند */
  places: Array<{ name: string; listings: number; clients: number }>;
  clients: { hot: number; warm: number; cold: number; waiting: number; noMatch: number };
}

const OPEN: ReadonlyArray<Listing['status']> = ['active', 'reserved', 'negotiating'];

export function periodStart(period: ReportPeriod, today: string): string {
  if (period === 'month') return startOfJalaliMonth(today);
  if (period === 'quarter') return addJalaliMonths(today, -2);
  return addJalaliMonths(today, -(jalaliOf(today).m - 1));
}

const dayOf = (iso: string) => tehranDayKey(new Date(iso));

export function officeReport(
  data: { listings: Listing[]; clients: Client[]; deals: Deal[]; visits: Visit[] },
  period: ReportPeriod,
  now = new Date(),
): OfficeReport {
  const today = tehranDayKey(now);
  const from = periodStart(period, today);
  const inRange = (iso: string | undefined) => !!iso && dayOf(iso) >= from && dayOf(iso) <= today;
  const done = data.deals.filter((d) => d.stage === 'done' && d.closedAt);
  const closedIn = done.filter((d) => inRange(d.closedAt));

  const stock: Record<DealType, number> = { sale: 0, rent: 0, full: 0 };
  for (const l of data.listings) if (OPEN.includes(l.status)) stock[l.deal]++;

  const stages: Record<DealStage, number> = { talking: 0, deposit: 0, signed: 0, done: closedIn.length, lost: 0 };
  for (const d of data.deals) {
    if (d.stage === 'talking' || d.stage === 'deposit' || d.stage === 'signed') stages[d.stage]++;
    else if (d.stage === 'lost' && inRange(d.updatedAt)) stages.lost++;
  }

  const months: OfficeReport['months'] = [];
  for (let i = 5; i >= 0; i--) {
    const start = addJalaliMonths(today, -i);
    const end = i ? addJalaliMonths(today, -i + 1) : '9999';
    const within = (iso: string | undefined) => !!iso && dayOf(iso) >= start && dayOf(iso) < end;
    const c = done.filter((d) => within(d.closedAt));
    months.push({
      label: JALALI_MONTHS[jalaliOf(start).m - 1]!,
      income: c.reduce((s, d) => s + dealCommission(d), 0),
      closed: c.length,
      newListings: data.listings.filter((l) => within(l.createdAt)).length,
    });
  }

  // محله‌ها با نوشتار یکسان (ی/ك عربی، نیم‌فاصله) یکی حساب می‌شوند؛ نام اولین نوشتار نمایش داده می‌شود.
  const places = new Map<string, { name: string; listings: number; clients: number }>();
  const place = (name: string) => {
    const key = normalizeForSearch(name);
    if (!key) return undefined;
    let p = places.get(key);
    if (!p) places.set(key, (p = { name: name.trim(), listings: 0, clients: 0 }));
    return p;
  };
  const open = data.listings.filter((l) => OPEN.includes(l.status));
  for (const l of open) {
    const p = place(l.neighborhood);
    if (p) p.listings++;
  }
  for (const c of data.clients) for (const n of new Set(c.need.neighborhoods.map(normalizeForSearch))) {
    const p = place(c.need.neighborhoods.find((x) => normalizeForSearch(x) === n) ?? n);
    if (p) p.clients++;
  }

  const temp = { hot: 0, warm: 0, cold: 0 };
  for (const c of data.clients) temp[c.temperature]++;

  return {
    from,
    newListings: data.listings.filter((l) => inRange(l.createdAt)).length,
    newClients: data.clients.filter((c) => inRange(c.createdAt)).length,
    visits: data.visits.filter((v) => v.kind === 'visit' && inRange(v.startsAt) && new Date(v.startsAt) <= now).length,
    closed: closedIn.length,
    income: closedIn.reduce((s, d) => s + dealCommission(d), 0),
    stock,
    stages,
    months,
    places: [...places.values()].sort((a, b) => b.listings + b.clients - (a.listings + a.clients)).slice(0, 6),
    clients: {
      ...temp,
      waiting: data.clients.filter((c) => c.waitingForNews).length,
      noMatch: data.clients.filter((c) => c.temperature !== 'cold' && bestMatches(open, c.need).length === 0).length,
    },
  };
}
