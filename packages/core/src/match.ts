import type { ClientNeed, Listing } from './model';
import { normalizeForSearch } from './persian';

/** حذف پین فقط محله همان پین را حذف می‌کند و انتخاب دستی باقی می‌ماند. */
export function requestedNeighborhoods(need: ClientNeed): string[] {
  if (!need.locations?.length) return need.neighborhoods;
  return [...new Set([...need.neighborhoods, ...need.locations.flatMap(p => p.hood ? [p.hood] : [])])];
}

export interface MatchResult {
  score: number;
  reasons: string[];
  misses: string[];
}

function budgetOf(l: Listing): number {
  return l.deal === 'sale' ? l.price.total ?? 0 : l.price.deposit ?? 0;
}

/** نرخ رایج تبدیل: هر ۱۰۰ میلیون تومان ودیعه = ۳ میلیون تومان اجارهٔ ماهانه؛ پیشنهاد فرم فایل. */
export const DEFAULT_RENT_RATE = 3_000_000;
const PER = 100_000_000;
/** سقف معقول نرخ تبدیل (اجارهٔ هر ۱۰۰ میلیون). */
export const MAX_RENT_RATE = 100_000_000;

/** ودیعه و اجاره به یک عدد: همه را با نرخ تبدیل فایل به رهن کامل تبدیل می‌کند. */
export function fullDepositOf(deposit: number, monthlyRent: number, rentRate: number): number {
  return deposit + (rentRate > 0 ? (monthlyRent * PER) / rentRate : 0);
}

/**
 * نرخ تبدیل از دو حالت قیمت یک فایل؛ مثلاً «۲ میلیارد رهن کامل، یا ۱ میلیارد رهن و ۳۰ میلیون اجاره» = ۳ میلیون.
 * اگر دو حالت با هم نخوانند (رهن کمتر ولی اجاره کمتر یا برابر) undefined.
 */
export function rateFromOffer(deposit: number, rent: number, altDeposit: number, altRent: number): number | undefined {
  if (altDeposit === deposit) return undefined;
  const rate = Math.round(((altRent - rent) * PER) / (deposit - altDeposit));
  return rate > 0 ? rate : undefined;
}

/** اجارهٔ ماهانهٔ معادل این مقدار ودیعه با نرخ تبدیل. */
export function rentForDeposit(deposit: number, rentRate: number): number {
  return (deposit * rentRate) / PER;
}

const lease = (d: string) => d === 'rent' || d === 'full';

/**
 * هم‌خوانی یک فایل با نیاز یک مشتری، از ۰ تا ۱۰۰.
 * نوع معامله شرط لازم است؛ بقیه وزن دارند.
 */
export function matchListing(l: Listing, need: ClientNeed): MatchResult {
  // فقط فایل رهن کامل قابل تبدیل است (نرخ را صاحب‌خانه می‌گوید)؛ چنین فایلی به مشتری رهن و اجاره هم می‌خورد.
  const rate = l.convertRate ?? 0;
  const convert = rate > 0 && l.deal === 'full' && need.deal === 'rent';
  if (l.deal !== need.deal && !convert) return { score: 0, reasons: [], misses: ['نوع معامله'] };

  const reasons: string[] = [];
  const misses: string[] = [];
  let score = 0;

  // اجاره هم اگر سقف داشته باشد، جزو قیمت حساب می‌شود. مشتری رهن کامل یعنی اجارهٔ صفر.
  const rent = l.deal === 'rent' ? l.price.monthlyRent ?? 0 : 0;
  const rentMax = need.deal === 'full' ? 0 : need.rentMax;
  const priceUnder = (f: number) =>
    (need.budgetMax === undefined || budgetOf(l) <= need.budgetMax * f) && (!lease(l.deal) || rentMax === undefined || rent <= rentMax * f);
  // وقتی هر دو سقف معلوم است، کل پول مشتری با کل قیمت فایل (هر دو به رهن کامل) مقایسه می‌شود.
  // مشتری بی‌سقف ودیعه هم اجارهٔ بیشتر را با ودیعهٔ بیشتر جبران می‌کند. گرد به تومان تا خطای اعشار جور کامل را کم نکند.
  const canConvert = convert && rentMax !== undefined;
  const fullUnder = (f: number) =>
    canConvert &&
    // نرخ ذخیره‌شده گرد شده است (مثلاً ۳٫۳۳۳٫۳۳۳)؛ این خطای کوچک نباید حالت دوم خود صاحب‌خانه را «بالاتر» کند
    (need.budgetMax === undefined || fullDepositOf(budgetOf(l), rent, rate) <= fullDepositOf(need.budgetMax, rentMax!, rate) * f * (1 + 1 / rate));
  if (priceUnder(1)) {
    score += 35;
    reasons.push('قیمت');
  } else if (fullUnder(1)) {
    score += 35;
    reasons.push('قیمت با تبدیل');
  } else if (priceUnder(1.1) || fullUnder(1.1)) {
    score += 15;
    misses.push('قیمت کمی بالاتر');
  } else {
    misses.push('قیمت');
  }

  const hood = normalizeForSearch(l.neighborhood);
  const neighborhoods = requestedNeighborhoods(need);
  if (neighborhoods.length === 0 || neighborhoods.some((n) => normalizeForSearch(n) === hood)) {
    score += 30;
    reasons.push('محله');
  } else {
    misses.push('محله');
  }

  const areaOk = (need.areaMin === undefined || l.area >= need.areaMin) && (need.areaMax === undefined || l.area <= need.areaMax);
  if (areaOk) {
    score += 20;
    reasons.push('متراژ');
  } else {
    misses.push('متراژ');
  }

  if (need.bedroomsMin === undefined || l.bedrooms >= need.bedroomsMin) {
    score += 10;
    reasons.push('خواب');
  } else {
    misses.push('خواب');
  }

  if (need.kinds.length === 0 || need.kinds.includes(l.kind)) score += 5;

  return { score, reasons, misses };
}

/** بهترین فایل‌ها برای یک نیاز، از بیشترین هم‌خوانی. */
export function bestMatches(listings: Listing[], need: ClientNeed, min = 60): Array<{ listing: Listing } & MatchResult> {
  return listings
    .filter((l) => l.status !== 'archived' && l.status !== 'closed')
    .map((listing) => ({ listing, ...matchListing(listing, need) }))
    .filter((m) => m.score >= min)
    .sort((a, b) => b.score - a.score);
}

export function describeMatch(m: MatchResult): string {
  if (m.reasons.length === 0) return '';
  const ok = m.reasons.filter((r) => r !== 'خواب').join('، ');
  return m.misses.length ? `${ok} جور است · ${m.misses[0]}` : `${ok} جور است`;
}
