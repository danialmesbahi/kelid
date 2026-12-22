// گزارش دفتر: همه از داده‌های خود دستگاه حساب می‌شود؛ نه جدول تازه‌ای لازم است نه سرور.
import { dealCommission } from './deals';
import { pricePerMeter } from './format';
import { addDays, addJalaliMonths, jalaliOf, JALALI_MONTHS, startOfJalaliMonth, tehranDayKey } from './jalali';
import { bestMatches, requestedNeighborhoods } from './match';
import type { Client, Deal, DealStage, DealType, Listing, PropertyKind, Visit } from './model';
import { normalizeForSearch } from './persian';

export type ReportPeriod = 'month' | 'quarter' | 'year';

/** شمارش‌های یک بازه؛ هم برای بازهٔ انتخابی، هم برای همان مدتِ دورهٔ قبل (برای مقایسه). */
export interface ReportTotals {
  newListings: number;
  newClients: number;
  /** بازدیدهایی که وقتشان گذشته؛ همه تیک «انجام شد» نمی‌زنند. */
  visits: number;
  closed: number;
  income: number;
}

export interface OfficeReport extends ReportTotals {
  /** اولین روز بازه (کلید روز) */
  from: string;
  /** همان تعداد روز از دورهٔ قبل: ماه قبل، سه ماه قبل یا پارسال */
  prev: ReportTotals;
  /** کمیسیون معامله‌های در جریان (هنوز تمام نشده) */
  pending: number;
  /** از معامله‌هایی که در این بازه به نتیجه رسیدند، چند درصد تمام شد (نه منصرف)؛ بی‌نتیجه = null */
  winRate: number | null;
  /** میانگین روز از شروع معامله تا «تمام شد» */
  avgDays: number | null;
  /** فایل‌های در جریان (نه بسته و نه بایگانی) به تفکیک نوع معامله */
  stock: Record<DealType, number>;
  /** فایل‌های در جریان به تفکیک نوع ملک، پرتعدادتر اول؛ نوع‌های خالی نمی‌آیند */
  kinds: Array<{ kind: PropertyKind; count: number }>;
  /** میانگین‌های فایل‌های در جریان؛ نبودِ داده = null */
  averages: { area: number | null; salePerMeter: number | null; rent: number | null };
  /** فایل‌های در جریانی که کار دارند */
  health: { noPhoto: number; stale: number };
  /** معامله‌های در جریان در هر مرحله؛ «تمام شد» و «منصرف شد» فقط در همین بازه */
  stages: Record<DealStage, number>;
  /** ماه‌ها، قدیمی به جدید: شش ماه آخر، یا برای «امسال» همهٔ ماه‌های سال تا حالا */
  months: Array<{ label: string; income: number; closed: number; newListings: number; visits: number }>;
  /** محله‌هایی که بیشترین فایل یا مشتری دارند */
  places: Array<{ name: string; listings: number; clients: number }>;
  clients: { hot: number; warm: number; cold: number; waiting: number; noMatch: number };
  /** فایل‌هایی که در این بازه بیشتر بازدید داشتند */
  topVisited: Array<{ listingId: string; visits: number }>;
  /** فایل‌های در جریانی که در این بازه هیچ بازدیدی نداشتند */
  unvisited: number;
  /** امضا یا محضرهای پیش رو (از امروز)، نزدیک‌ترین اول */
  upcoming: Array<{ dealId: string; listingId: string; day: string }>;
  /** کار هر همکار در این بازه (با شناسهٔ ثبت‌کننده)؛ رکوردهای بی‌ثبت‌کننده حساب نمی‌شوند */
  byMember: Array<{ id: string; listings: number; clients: number; closed: number }>;
}

const OPEN: ReadonlyArray<Listing['status']> = ['active', 'reserved', 'negotiating'];
const STEP: Record<ReportPeriod, number> = { month: 1, quarter: 3, year: 12 };
const STALE_DAYS = 30;

export function periodStart(period: ReportPeriod, today: string): string {
  if (period === 'month') return startOfJalaliMonth(today);
  if (period === 'quarter') return addJalaliMonths(today, -2);
  return addJalaliMonths(today, -(jalaliOf(today).m - 1));
}

/** میانگین عددهای مثبت؛ صفرها (قیمت یا متراژِ ننوشته) حساب نمی‌شوند. */
const avg = (ns: number[]): number | null => {
  const ok = ns.filter((n) => n > 0);
  return ok.length ? Math.round(ok.reduce((a, b) => a + b, 0) / ok.length) : null;
};
const dayOf = (iso: string) => tehranDayKey(new Date(iso));
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

type Data = { listings: Listing[]; clients: Client[]; deals: Deal[]; visits: Visit[] };

function totals(data: Data, from: string, to: string, now: Date): ReportTotals {
  const inRange = (iso: string | undefined) => !!iso && dayOf(iso) >= from && dayOf(iso) <= to;
  const closed = data.deals.filter((d) => d.stage === 'done' && inRange(d.closedAt));
  return {
    newListings: data.listings.filter((l) => inRange(l.createdAt)).length,
    newClients: data.clients.filter((c) => inRange(c.createdAt)).length,
    visits: data.visits.filter((v) => v.kind === 'visit' && inRange(v.startsAt) && new Date(v.startsAt) <= now).length,
    closed: closed.length,
    income: closed.reduce((s, d) => s + dealCommission(d), 0),
  };
}

export function officeReport(data: Data, period: ReportPeriod, now = new Date()): OfficeReport {
  const today = tehranDayKey(now);
  const from = periodStart(period, today);
  const inRange = (iso: string | undefined) => !!iso && dayOf(iso) >= from && dayOf(iso) <= today;
  // دورهٔ قبل همان‌قدر روز دارد که از این بازه گذشته، تا ماهِ نیمه با ماهِ کامل مقایسه نشود.
  const prevFrom = addJalaliMonths(from, -STEP[period]);
  const prevTo = addDays(prevFrom, daysBetween(from, today));
  const nextOfPrev = addJalaliMonths(prevFrom, STEP[period]);
  const prev = totals(data, prevFrom, prevTo < nextOfPrev ? prevTo : addDays(nextOfPrev, -1), now);

  const done = data.deals.filter((d) => d.stage === 'done' && d.closedAt);
  const closedIn = done.filter((d) => inRange(d.closedAt));
  const lostIn = data.deals.filter((d) => d.stage === 'lost' && inRange(d.updatedAt));
  const live = data.deals.filter((d) => d.stage === 'talking' || d.stage === 'deposit' || d.stage === 'signed');

  const open = data.listings.filter((l) => OPEN.includes(l.status));
  const stock: Record<DealType, number> = { sale: 0, rent: 0, full: 0 };
  const kindCount = new Map<PropertyKind, number>();
  for (const l of open) {
    stock[l.deal]++;
    kindCount.set(l.kind, (kindCount.get(l.kind) ?? 0) + 1);
  }

  const stages: Record<DealStage, number> = { talking: 0, deposit: 0, signed: 0, done: closedIn.length, lost: lostIn.length };
  for (const d of live) stages[d.stage]++;

  // برای «امسال» همهٔ ماه‌های سال؛ وگرنه شش ماه، تا نمودار هیچ‌وقت خالی و تک‌ستونه نباشد.
  const monthCount = period === 'year' ? Math.max(6, jalaliOf(today).m) : 6;
  const months: OfficeReport['months'] = [];
  for (let i = monthCount - 1; i >= 0; i--) {
    const start = addJalaliMonths(today, -i);
    const end = i ? addJalaliMonths(today, -i + 1) : '9999';
    const within = (iso: string | undefined) => !!iso && dayOf(iso) >= start && dayOf(iso) < end;
    const c = done.filter((d) => within(d.closedAt));
    months.push({
      label: JALALI_MONTHS[jalaliOf(start).m - 1]!,
      income: c.reduce((s, d) => s + dealCommission(d), 0),
      closed: c.length,
      newListings: data.listings.filter((l) => within(l.createdAt)).length,
      visits: data.visits.filter((v) => v.kind === 'visit' && within(v.startsAt) && new Date(v.startsAt) <= now).length,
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
  for (const l of open) {
    const p = place(l.neighborhood);
    if (p) p.listings++;
  }
  for (const c of data.clients) for (const n of new Set(requestedNeighborhoods(c.need).map(normalizeForSearch))) {
    const p = place(requestedNeighborhoods(c.need).find((x) => normalizeForSearch(x) === n) ?? n);
    if (p) p.clients++;
  }

  const temp = { hot: 0, warm: 0, cold: 0 };
  for (const c of data.clients) temp[c.temperature]++;

  const visitsOf = new Map<string, number>();
  for (const v of data.visits)
    if (v.kind === 'visit' && v.listingId && inRange(v.startsAt) && new Date(v.startsAt) <= now) visitsOf.set(v.listingId, (visitsOf.get(v.listingId) ?? 0) + 1);

  // معامله ثبت‌کننده ندارد؛ به حساب کسی گذاشته می‌شود که فایلش را ثبت کرده.
  const ownerOf = new Map(data.listings.map((l) => [l.id, l.createdBy]));
  const members = new Map<string, { id: string; listings: number; clients: number; closed: number }>();
  const member = (id: string | undefined) => {
    if (!id) return undefined;
    let m = members.get(id);
    if (!m) members.set(id, (m = { id, listings: 0, clients: 0, closed: 0 }));
    return m;
  };
  for (const l of data.listings) {
    const m = inRange(l.createdAt) ? member(l.createdBy) : undefined;
    if (m) m.listings++;
  }
  for (const c of data.clients) {
    const m = inRange(c.createdAt) ? member(c.createdBy) : undefined;
    if (m) m.clients++;
  }
  for (const d of closedIn) {
    const m = member(ownerOf.get(d.listingId));
    if (m) m.closed++;
  }

  const cur = totals(data, from, today, now);
  const ended = closedIn.length + lostIn.length;
  const durations = closedIn.map((d) => daysBetween(dayOf(d.createdAt), dayOf(d.closedAt!))).filter((n) => n >= 0);

  return {
    ...cur,
    from,
    prev,
    pending: live.reduce((s, d) => s + dealCommission(d), 0),
    winRate: ended ? Math.round((closedIn.length / ended) * 100) : null,
    avgDays: durations.length ? Math.round(durations.reduce((s, n) => s + n, 0) / durations.length) : null,
    stock,
    averages: {
      area: avg(open.map((l) => l.area)),
      salePerMeter: avg(open.filter((l) => l.deal === 'sale').map((l) => pricePerMeter(l.price.total ?? 0, l.area) ?? 0)),
      rent: avg(open.filter((l) => l.deal === 'rent').map((l) => l.price.monthlyRent ?? 0)),
    },
    kinds: [...kindCount].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count),
    health: {
      noPhoto: open.filter((l) => !l.photoCount).length,
      stale: open.filter((l) => daysBetween(dayOf(l.updatedAt), today) >= STALE_DAYS).length,
    },
    stages,
    months,
    places: [...places.values()].sort((a, b) => b.listings + b.clients - (a.listings + a.clients)).slice(0, 6),
    clients: {
      ...temp,
      waiting: data.clients.filter((c) => c.waitingForNews).length,
      noMatch: data.clients.filter((c) => c.temperature !== 'cold' && bestMatches(open, c.need).length === 0).length,
    },
    unvisited: open.filter((l) => !visitsOf.has(l.id)).length,
    upcoming: live
      .filter((d) => d.dueDay && d.dueDay >= today)
      .sort((a, b) => a.dueDay!.localeCompare(b.dueDay!))
      .slice(0, 3)
      .map((d) => ({ dealId: d.id, listingId: d.listingId, day: d.dueDay! })),
    topVisited: [...visitsOf].map(([listingId, visits]) => ({ listingId, visits })).sort((a, b) => b.visits - a.visits).slice(0, 5),
    byMember: [...members.values()].filter((m) => m.listings + m.clients + m.closed > 0).sort((a, b) => b.closed - a.closed || b.listings - a.listings),
  };
}
