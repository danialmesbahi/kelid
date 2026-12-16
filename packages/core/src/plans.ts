import { normalizeForSearch, toEnDigits, toFaDigits, withoutHehHamza } from './persian';

/**
 * پلن‌های اشتراک و حساب مدت اعتبار؛ هم سرور (قیمت و مدت واقعی) و هم برنامه و سایت (نمایش و پیش‌نمایش تاریخ) همین حساب را می‌کنند.
 * خود فهرست پلن‌ها و قیمت‌ها روی سرور است و از پنل فروشنده عوض می‌شود؛ این‌جا فقط پیش‌فرض و حساب است.
 */

/** شناسهٔ پلن و مدت: چند حرف کوچک انگلیسی؛ پلن‌های تازه را پنل فروشنده با شناسهٔ تصادفی می‌سازد. */
export type PlanId = string;
export type Period = string;
export const MAX_VISIBLE_PLANS = 3;
export const CATALOG_ID = /^[a-z]{2,20}$/;

/** فقط کلید نقش به سرور می‌رود؛ تصویر از خود برنامه است. */
export const PLAN_ICONS = {
  solo: 'مشاور',
  office: 'تیم',
  large: 'دفتر بزرگ',
  home: 'خانه',
  key: 'کلید',
  crown: 'تاج',
  gem: 'الماس',
  towers: 'برج‌ها',
  pin: 'موقعیت',
  briefcase: 'کیف کار',
  star: 'ستاره',
  shield: 'سپر',
  rocket: 'موشک',
  shop: 'مغازه',
  garden: 'ویلا',
} as const;

export type PlanArtKind = keyof typeof PLAN_ICONS;
export type PlanIcon = 'auto' | PlanArtKind;
export type PlanAppearance = { name: string; seats: number; icon?: PlanIcon };

const suggestions: [PlanArtKind, RegExp][] = [
  ['gem', /الماس|زمرد|یاقوت|جواهر|نگین|diamond/],
  ['crown', /سلطنت|تاج|شاهانه|طلا[یئ]ی|ویژه|ممتاز|لوکس|ویایپی|vip|premium|gold/],
  ['star', /ستاره|برتر|نقره|درخشان|star/],
  ['rocket', /رشد|پرواز|شتاب|شروع|استارت|موشک|پیشرو|start|launch/],
  ['key', /کلید|مالک|سند|key/],
  ['shield', /امن|حفاظ|سپر|اعتماد|shield/],
  ['pin', /محله|نقشه|منطقه|موقعیت|نشانی|local/],
  ['garden', /ویلا|باغ|سبز|villa/],
  ['shop', /تجاری|مغازه|فروشگاه|بازار|shop/],
  ['towers', /برج|شعب|هلدینگ|زنجیره|شبکه|مجتمع|enterprise/],
  ['large', /بزرگ|سازمان|پیشرفته|large/],
  ['briefcase', /حرفهای|مدیر|کسبوکار|تخصصی|business|pro/],
  ['home', /خانه|مسکن|مسکونی|خانواد|home/],
  ['solo', /تکنفر|انفرادی|شخصی|مستقل|solo/],
  ['office', /دفتر|تیم|گروه|همکار|بنگاه|office|team/],
];

/** همهٔ نمایشگرها برای یک نام، حتی پیش از ذخیره، پیشنهاد یکسان می‌دهند. */
export function planArtKind({ name, seats, icon }: PlanAppearance): PlanArtKind {
  if (icon && icon !== 'auto' && Object.hasOwn(PLAN_ICONS, icon)) return icon;
  const text = normalizeForSearch(name).replace(/[-_.\s]/g, '');
  return suggestions.find(([, test]) => test.test(text))?.[0] ?? (seats <= 1 ? 'solo' : seats <= 5 ? 'office' : 'large');
}

export interface TimedDiscount {
  off: number;
  until: string;
}

export interface CodeDiscount extends TimedDiscount {
  /** تعداد خرید با این کد برای هر شماره. مقدار خالی یعنی نامحدود. */
  perPhone: number | null;
}

export interface Plan {
  icon?: PlanIcon;
  id: PlanId;
  name: string;
  /** چند نفر (عضو + دعوت باز) در قیمت پایه جا می‌شوند. */
  seats: number;
  /** قیمت یک ماه به تومان. */
  monthly: number;
  /** درصد عمومی پلن، مستقل از کد خصوصی. */
  discount?: number;
  discountUntil?: string;
  /** اگر تخفیف بزرگ‌تر زودتر تمام شود، حتی در حالت آفلاین قیمت بعدی را داریم. */
  nextDiscount?: TimedDiscount;
  blurb: string;
  /** پلنی که نفر اضافه می‌گیرد: قیمت ماهانهٔ هر نفر بیشتر از seats، و سقف کل نفرات. */
  extra?: { monthly: number; max: number };
  /** ویژگی‌های کارت پلن در برنامه و سایت. */
  features: string[];
  /** برچسب کارت برجسته (مثلاً «محبوب‌ترین»)؛ خالی یعنی کارت معمولی. */
  badge?: string;
  /** فروخته نمی‌شود و در سایت و برنامه نیست؛ دفترهایی که دارندش تا پایان اعتبار نگهش می‌دارند. */
  hidden?: boolean;
}

export interface Term {
  id: Period;
  name: string;
  /** ماه‌هایی که پولش داده می‌شود. */
  months: number;
  /** ماه‌های هدیه روی همان. */
  gift: number;
  /** روزهای اضافه دقیقاً به پایان اعتبار افزوده می‌شوند. */
  giftDays?: number;
  /** درصد تخفیف روی قیمت ماه‌های پولی. */
  off: number;
  hidden?: boolean;
}

/** فهرست پلن‌ها و مدت‌های خرید؛ منبع اصلی جدول‌های plans و terms سرور است که پنل فروشنده عوضشان می‌کند. */
export interface Catalog {
  trialDays?: number;
  plans: Plan[];
  terms: Term[];
}

const OFFLINE_FEATURE = 'دسترسی آفلاین به فایل‌های ذخیره‌شده';

/**
 * فهرست پیش‌فرض تا دریافت فهرست سرور در برنامه و سایت نمایش داده می‌شود.
 * مبلغ به تومان؛ درگاه ریال می‌گیرد.
 */
export const DEFAULT_CATALOG: Catalog = {
  plans: [
    {
      id: 'solo',
      icon: 'auto',
      name: 'تک‌نفره',
      seats: 1,
      monthly: 2_000_000,
      blurb: 'برای مشاوری که تنها کار می‌کند',
      features: ['فایل، مشتری، بازدید و قرارداد در یک‌جا', 'پیدا کردن خودکار فایل جور برای هر مشتری', OFFLINE_FEATURE, 'روی ویندوز، مک و گوشی با هم'],
    },
    {
      id: 'office',
      icon: 'auto',
      name: 'دفتر',
      seats: 5,
      monthly: 5_000_000,
      blurb: 'برای بیشتر دفترهای املاک',
      features: ['هر همکار روی دستگاه خودش، همه هماهنگ', 'نقش مدیر و مشاور برای همکاران', 'شماره مالک فقط برای کسی که مدیر بخواهد', 'همه امکانات پلن تک‌نفره'],
      badge: 'محبوب‌ترین',
    },
    {
      id: 'pro',
      icon: 'auto',
      name: 'دفتر بزرگ',
      seats: 10,
      monthly: 9_900_000,
      blurb: 'برای دفترهای پرهمکار',
      extra: { monthly: 500_000, max: 50 },
      features: ['دعوت همکار فقط با شماره موبایل', 'نقش‌ها و دسترسی‌های جدا', 'همه امکانات پلن دفتر'],
    },
  ],
  // ماه هدیه و تخفیف با هم: هرچه مدت بلندتر، هر ماه ارزان‌تر.
  terms: [
    { id: 'month', name: 'یک‌ماهه', months: 1, gift: 0, off: 0 },
    { id: 'half', name: 'شش‌ماهه', months: 6, gift: 1, off: 10 },
    { id: 'year', name: 'یک‌ساله', months: 12, gift: 2, off: 15 },
  ],
};

/** متن پنل فروشنده فقط برای نمایش تغییر می‌کند. */
export function formatPlanText(text: string): string {
  return toFaDigits(withoutHehHamza(text));
}

/** فهرست‌های قدیمی هنوز این دو متن پیش‌فرض را دارند. قیمت نفر اضافه جداگانه و متناسب با دوره نمایش داده می‌شود. */
export function planFeatures(plan: Plan): string[] {
  return plan.features
    .filter((f) => toFaDigits(f) !== 'تا ۱۰ همکار؛ هر نفر بیشتر ماهی ۵۰۰ هزار تومان')
    .map((f) => (f === 'کار کامل بدون اینترنت' ? OFFLINE_FEATURE : withoutHehHamza(f)));
}

/** تخفیف تاریخ‌گذشته حتی وقتی فهرست در حافظه مانده از قیمت کنار می‌رود. */
export function activePlan(plan: Plan, now = Date.now()): Plan {
  if (!plan.discountUntil || Date.parse(plan.discountUntil) > now) return plan;
  const copy = { ...plan };
  delete copy.discount;
  delete copy.discountUntil;
  delete copy.nextDiscount;
  const next = plan.nextDiscount;
  if (next && Date.parse(next.until) > now) return { ...copy, discount: next.off, discountUntil: next.until };
  return copy;
}

/** تخفیف مستقل هر پلن را برای ویرایش نگه می‌داریم و فقط در خروجی مشتری با تخفیف سراسری مقایسه می‌کنیم. */
export function withGlobalDiscount(plan: Plan, global?: TimedDiscount, now = Date.now()): Plan {
  const p = activePlan(plan, now);
  if (!global || Date.parse(global.until) <= now) return p;
  if (!p.discount || !p.discountUntil) return { ...p, discount: global.off, discountUntil: global.until };
  const local = { off: p.discount, until: p.discountUntil };
  const [first, second] = global.off > local.off ? [global, local] : [local, global];
  const later = Date.parse(second.until) > Date.parse(first.until);
  if (first.off === second.off && later) return { ...p, discountUntil: second.until };
  return { ...p, discount: first.off, discountUntil: first.until, ...(later ? { nextDiscount: second } : {}) };
}

/** آنچه برای خرید پیشنهاد می‌شود (پلن‌ها و مدت‌های پنهان‌نشده). */
export function forSale(c: Catalog): Catalog {
  return { plans: c.plans.filter((p) => !p.hidden).map((p) => activePlan(p)), terms: c.terms.filter((t) => !t.hidden) };
}

/** مدتی که هر ماهش ارزان‌ترین است؛ پیش‌فرض انتخاب و «بیشترین تخفیف». */
export function bestTerm(terms: readonly Term[]): Term | undefined {
  const rate = (t: Term) => (t.months * (100 - t.off)) / (t.months + t.gift + (t.giftDays ?? 0) / MONTH_DAYS);
  return terms.reduce<Term | undefined>((b, t) => (!b || rate(t) < rate(b) ? t : b), undefined);
}

/** پلن دورهٔ آزمایشی دفتر تازه؛ همان جای پیش‌فرض دفترها (offices.seats). */
export const TRIAL_PLAN: PlanId = 'office';
export const TRIAL_DAYS = 14;
const DAY = 86_400_000;
/** میانگین روزهای یک ماه؛ مدت هر خرید = (ماه‌های پولی + هدیه) × این. */
const MONTH_DAYS = 30.44;
export function termDays(t: Term): number {
  return Math.round((t.months + t.gift) * MONTH_DAYS) + (t.giftDays ?? 0);
}

export function giftText(t: Term): string {
  const parts = [t.gift ? toFaDigits(t.gift) + ' ماه' : '', t.giftDays ? toFaDigits(t.giftDays) + ' روز' : ''].filter(Boolean);
  return parts.length ? parts.join(' و ') + ' هدیه' : '';
}

export function maxDiscount(kind: 'public' | 'code') {
  return kind === 'code' ? 100 : 90;
}

export function normalizeDiscountCode(code: string) {
  return toEnDigits(code.normalize('NFKC').trim()).toUpperCase();
}

/** فقط درصد برنده اعمال می‌شود؛ تخفیف‌ها با هم جمع نمی‌شوند. */
export function withDiscount(plan: Plan, verifiedPercent: number): Plan {
  return verifiedPercent > (plan.discount ?? 0) ? { ...plan, discount: verifiedPercent } : plan;
}

export function discountOf(plan: Plan, t: Term) {
  return Math.max(t.off, plan.discount ?? 0);
}

/** معادل تخفیف با احتساب تمام روزهای رایگان و گرد کردن قیمت. */
export function effectiveSaving(plan: Plan, t: Term, seats?: number) {
  const regular = monthlyOf(plan, seats) * (t.months + t.gift + (t.giftDays ?? 0) / MONTH_DAYS);
  if (regular <= 0) return 0;
  const price = priceOf(plan, t, seats);
  return price === 0 ? 100 : Math.min(99, Math.round((1 - price / regular) * 100));
}
/** از چند روز مانده به پایان، برنامه یادآوری می‌کند. */
export const WARN_DAYS = 7;
export const TRIAL_WARN_DAYS = 3;
/** مهلت سر زدن به سرور که در مجوز (chk) نوشته می‌شود؛ برنامه به خاطرش بسته نمی‌شود چون بوملک باید بی اینترنت کار کند. */
export const OFFLINE_GRACE_DAYS = 14;

/** تعداد نفرات معتبر برای پلن: پلن بی‌نفر اضافه همیشه seats خودش، بقیه بین seats و سقف. */
export function seatsFor(plan: Plan, seats?: number): number {
  if (!plan.extra || seats === undefined || !Number.isInteger(seats)) return plan.seats;
  return Math.min(plan.extra.max, Math.max(plan.seats, seats));
}

/** قیمت یک ماهِ پلن با همین تعداد نفر، بی‌تخفیف. */
export function monthlyOf(plan: Plan, seats?: number): number {
  return plan.monthly + (plan.extra ? (seatsFor(plan, seats) - plan.seats) * plan.extra.monthly : 0);
}

/** قیمت‌ها گرد به این مقدار تا هر عددی که کاربر می‌بیند رند باشد. */
const ROUND = 50_000;

/** هزینهٔ هر ماهِ اعتبار در این مدت (با تخفیف و ماه‌های هدیه)، رند. */
function monthlyCharge(plan: Plan, t: Term, seats?: number): number {
  if (!t.gift && !t.off) return monthlyOf(plan, seats);
  const f = (t.months * (100 - t.off)) / 100 / (t.months + t.gift);
  const each = (m: number) => {
    const rounded = Math.round((m * f) / ROUND) * ROUND;
    // گرد کردن نباید مبلغ کوچک را صفر یا از قیمت پایه گران‌تر کند.
    return rounded > 0 && rounded <= m ? rounded : Math.round(m * f);
  };
  return each(plan.monthly) + (plan.extra ? (seatsFor(plan, seats) - plan.seats) * each(plan.extra.monthly) : 0);
}

/** اختلاف با یک نفر بیشتر تا تخفیف، هدیه و گرد کردن دقیقاً مثل مبلغ خرید باشد. */
export function extraPerMonthOf(plan: Plan, t: Term): number {
  return perMonthOf(plan, t, plan.seats + 1) - perMonthOf(plan, t);
}

/** مبلغ یک خرید به تومان. */
export function priceOf(plan: Plan, t: Term, seats?: number): number {
  // هدیه و گرد کردن مدت‌های قدیمی محفوظ است؛ تخفیف پلن و کد روی مبلغ پایه حساب می‌شوند.
  const regular = monthlyCharge(plan, t, seats) * (t.months + t.gift);
  if (!plan.discount || plan.discount <= t.off) return regular;
  return Math.min(regular, Math.round(monthlyOf(plan, seats) * t.months * (100 - plan.discount) / 100));
}

export function perMonthOf(plan: Plan, t: Term, seats?: number): number {
  return Math.round(priceOf(plan, t, seats) / (t.months + t.gift + (t.giftDays ?? 0) / MONTH_DAYS));
}

export interface SubscriptionState {
  plan: PlanId;
  trial: boolean;
  /** پایان اعتبار، ISO. */
  expiresAt: string;
  /** نفرات خریده‌شده؛ برای پلن با نفر اضافه. */
  seats?: number;
}

/** اعتبار مانده گرد به پایین تا این مقدار (تومان)؛ مبلغ پرداختی هم رند می‌ماند. */
const CREDIT_ROUND = 1_000;

/** حساب یک خرید: قیمت پلن، اعتبار کم‌شده از اشتراک فعلی، مبلغ پرداختی، روزهای این خرید و پایان اعتبار تازه. */
export interface Quote {
  /** قیمت کامل پلن و مدت (تومان). */
  price: number;
  /** ارزش روزهای استفاده‌نشدهٔ پلن فعلی که از قیمت کم می‌شود (تومان). */
  credit: number;
  /** آنچه به درگاه می‌رود (تومان)؛ صفر یعنی با کد یا اعتبار، پرداختی لازم نیست. */
  amount: number;
  /** روزهای این خرید (مدت پلن، به‌اضافهٔ مازاد اعتبار وقتی از قیمت بیشتر است). */
  days: number;
  /** کل روزهای کامل مانده از اشتراک فعلی. */
  daysLeft: number;
  until: number;
}

/** عوض کردن پلن یا تعداد نفرات اشتراک پولی؛ تمدید همان پلن و خرید بعد از آزمایشی عوض کردن نیست. */
export function isChange(cur: SubscriptionState, plan: Plan, seats?: number): boolean {
  return !cur.trial && (cur.plan !== plan.id || (cur.seats ?? plan.seats) !== seatsFor(plan, seats));
}

/**
 * پلن ارزان‌تر (یا نفر کمتر) وسط اشتراک پولیِ هنوز فعال خریدنی نیست (خواست مهدی): کاهش فقط بعد از پایان دوره.
 * old پلن فعلی دفتر؛ اگر در فهرست نباشد مقایسه‌ای نیست.
 */
export function isDowngrade(cur: SubscriptionState, old: Plan | undefined, plan: Plan, now: number, seats?: number): boolean {
  if (!old || !isChange(cur, plan, seats) || Date.parse(cur.expiresAt) <= now) return false;
  return monthlyOf(plan, seats) < monthlyOf(old, cur.seats);
}

/** تمدید همان پلن و نفرات فقط بعد از پایان اشتراک پولی است (خواست مهدی)؛ ارتقا و خرید بعد از آزمایشی هر وقت باز است. */
export function isEarlyRenewal(cur: SubscriptionState, plan: Plan, now: number, seats?: number): boolean {
  return !cur.trial && !isChange(cur, plan, seats) && Date.parse(cur.expiresAt) > now;
}

/** پایان اعتبار بعد از خرید: بی اعتبار کم‌شده، روزهای مانده (آزمایشی یا همان پلن) به آخر اضافه می‌شوند؛ با اعتبار، از امروز. */
export function expiryAfter(expiresAt: string, credit: number, days: number, now: number): number {
  const left = Math.max(0, Date.parse(expiresAt) - now);
  return now + (credit > 0 ? 0 : left) + days * DAY;
}

/**
 * قیمت خرید. تمدید همان پلن: قیمت کامل و روزهای مانده به آخر اضافه می‌شود.
 * ارتقا یا تغییر پلن: ارزش روزهای کامل مانده با نرخ روزانهٔ اشتراک فعلی (dayValue، تومان) از قیمت کم می‌شود و دورهٔ تازه از امروز است؛
 * اگر اعتبار از قیمت بیشتر باشد پرداختی نیست و مازادش به نرخ همین پلن تازه روز اضافه می‌شود (پولی برنمی‌گردد).
 * dayValue صفر (نرخ نامعلوم): مثل قبل روزهای مانده سر جایش می‌ماند.
 */
export function quoteOf(cur: SubscriptionState, plan: Plan, t: Term, now: number, dayValue: number, seats?: number, codePercent = 0): Quote {
  const price = priceOf(withDiscount(plan, codePercent), t, seats);
  const base = termDays(t);
  const daysLeft = Math.max(0, Math.floor((Date.parse(cur.expiresAt) - now) / DAY));
  // با کد صددرصدی روزهای قبلی را نگه می‌داریم چون قیمتی برای کسر اعتبار نداریم.
  const credit = price > 0 && isChange(cur, plan, seats) && dayValue > 0 ? Math.floor((daysLeft * dayValue) / CREDIT_ROUND) * CREDIT_ROUND : 0;
  // کد فقط برای همان دوره است. تخفیف دوباره روی مازاد اعتبار، با کد ۹۹٪ تا صد برابر روز می‌داد.
  const extraDays = credit > price ? Math.floor(((credit - price) * base) / priceOf(plan, t, seats)) : 0;
  const days = base + extraDays;
  return { price, credit, amount: Math.max(0, price - credit), days, daysLeft, until: expiryAfter(cur.expiresAt, credit, days, now) };
}

/** نرخ روزانهٔ یک خرید (تومان)؛ اعتبار کم‌شده هم جزو ارزش همان خرید است. */
export function dayValueOf(paid: number, credit: number, days: number): number {
  return days > 0 ? (paid + credit) / days : 0;
}

/** آنچه سرور امضا می‌کند و دستگاه بی‌اینترنت هم با کلید عمومی می‌سنجد. زمان‌ها ثانیهٔ یونیکس. */
export interface LicensePayload {
  v: 1;
  off: string;
  plan: PlanId;
  seats: number;
  trial: boolean;
  /** پایان اشتراک. */
  exp: number;
  /** زمان سرور هنگام صدور. */
  iat: number;
  /** مهلت پیشنهادی سر زدن به سرور؛ فقط برای سازگاری می‌ماند و چیزی را نمی‌بندد. */
  chk: number;
  /** فروشنده دفتر را معلق کرده (پنل فروشنده). */
  sus?: boolean;
}

export type LicensePhase = 'active' | 'trial' | 'ending' | 'expired' | 'suspended';

export interface LicenseInfo {
  phase: LicensePhase;
  /** فقط خواندن: ثبت و ویرایش بسته است. */
  readOnly: boolean;
  plan: PlanId;
  seats: number;
  trial: boolean;
  expiresAt: number;
  /** روزهای کامل باقی‌مانده (گرد به بالا)؛ بعد از پایان صفر. */
  daysLeft: number;
}

/** وضعیت اشتراک در زمان now (میلی‌ثانیه). */
export function licenseInfo(p: LicensePayload, now: number): LicenseInfo {
  const expiresAt = p.exp * 1000;
  const left = expiresAt - now;
  const daysLeft = left > 0 ? Math.ceil(left / DAY) : 0;
  const phase: LicensePhase = p.sus
    ? 'suspended'
    : left <= 0
      ? 'expired'
      : daysLeft <= (p.trial ? TRIAL_WARN_DAYS : WARN_DAYS)
          ? 'ending'
          : p.trial
            ? 'trial'
            : 'active';
  return {
    phase,
    readOnly: phase === 'expired' || phase === 'suspended',
    plan: p.plan,
    seats: p.seats,
    trial: p.trial,
    expiresAt,
    daysLeft,
  };
}

/** متن ساده و یکدست بایت‌ها برای امضا؛ ترتیب کلیدها ثابت است تا سرور و برنامه یک چیز را بسنجند. */
export function encodeLicense(p: LicensePayload): string {
  const fixed: LicensePayload = {
    v: 1,
    off: p.off,
    plan: p.plan,
    seats: p.seats,
    trial: p.trial,
    exp: p.exp,
    iat: p.iat,
    chk: p.chk,
    ...(p.sus ? { sus: true } : {}),
  };
  return b64url(new TextEncoder().encode(JSON.stringify(fixed)));
}

/** بخش دادهٔ توکن مجوز («داده.امضا»)؛ امضا را بررسی نمی‌کند. */
export function decodeLicense(token: string): { payload: LicensePayload; body: string; sig: Uint8Array<ArrayBuffer> } | null {
  const [body, sig, extra] = token.split('.');
  if (!body || !sig || extra !== undefined || token.length > 1024) return null;
  try {
    const p = JSON.parse(new TextDecoder().decode(fromB64url(body))) as Partial<LicensePayload>;
    const ok =
      p.v === 1 &&
      typeof p.off === 'string' &&
      typeof p.plan === 'string' &&
      typeof p.seats === 'number' &&
      typeof p.trial === 'boolean' &&
      typeof p.exp === 'number' &&
      typeof p.iat === 'number' &&
      typeof p.chk === 'number';
    return ok ? { payload: p as LicensePayload, body, sig: fromB64url(sig) } : null;
  } catch {
    return null;
  }
}

export function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
