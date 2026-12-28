import { normalizeForSearch, toEnDigits, toFaDigits, withoutHehHamza } from './persian';

/**
 * پلن‌های اشتراک و حساب مدت اعتبار؛ هم سرور (قیمت و مدت واقعی) و هم برنامه و سایت (نمایش و پیش‌نمایش تاریخ) همین حساب را می‌کنند.
 * فهرست پلن‌ها ثابت است. قیمت‌ها و مشخصات هر پلن از پنل فروشنده ویرایش می‌شوند.
 */

/** شناسهٔ پلن و مدت از حروف کوچک انگلیسی تشکیل می‌شود. */
export type PlanId = string;
export type Period = string;
export const FREE_PLAN = 'free';
export const OFFICE_SEATS = 5;
export const ORG_MIN_SEATS = 8;
export const PLUS_FILES = 200;

export const AUDIENCES = [
  { id: 'personal', label: 'شخصی', hint: 'یک نفر' },
  { id: 'office', label: 'دفتری', hint: 'تا ۵ نفر' },
  { id: 'org', label: 'سازمانی', hint: 'بیش از ۵ نفر' },
] as const;
export type Audience = typeof AUDIENCES[number]['id'];

export function audienceFor(seats: number): Audience {
  return seats <= 1 ? 'personal' : seats <= OFFICE_SEATS ? 'office' : 'org';
}

// IDs are stable even after the vendor renames a plan. Existing paid IDs keep full access.
export function isPlus(id: string) {
  return id === 'personalplus' || id === 'officeplus' || id === 'orgplus';
}

export function isFileOnly(sub?: { plan: string; trial: boolean } | null) {
  return !!sub && !sub.trial && (sub.plan === FREE_PLAN || isPlus(sub.plan));
}

/** Folders are personal. Only live folders occupy a slot. */
export function folderLimit(sub?: { plan: string; trial: boolean } | null) {
  return isFileOnly(sub) ? (sub?.plan === FREE_PLAN ? 4 : 15) : undefined;
}

export function folderLimitMessage(limit: number) {
  return `سقف این اشتراک ${toFaDigits(limit)} پوشه است. یک پوشه را حذف کنید یا اشتراک را ارتقا دهید.`;
}

export function planCapacityError(id: string | undefined, seats: number, max?: number): string {
  if ((id === 'personalplus' || id === 'personalpro') && (seats !== 1 || max !== undefined)) return 'اشتراک شخصی فقط یک نفر است.';
  if ((id === 'office' || id === 'officeplus') && (seats !== OFFICE_SEATS || max !== undefined)) return 'اشتراک دفتری یک بسته ثابت پنج‌نفره است.';
  if ((id === 'orgplus' || id === 'pro') && seats < ORG_MIN_SEATS) return `حداقل خرید سازمانی ${toFaDigits(ORG_MIN_SEATS)} نفر است.`;
  return '';
}

export interface FreeLimits {
  files: number;
  voice: number;
  links: number;
}
export const DEFAULT_FREE_LIMITS: FreeLimits = { files: 15, voice: 0, links: 0 };
export const NO_USAGE: FreeLimits = { files: 0, voice: 0, links: 0 };

export function freeFeatures(limits: FreeLimits): string[] {
  return [
    `تا ${toFaDigits(limits.files)} ثبت فایل`,
    `تا ${toFaDigits(folderLimit({ plan: FREE_PLAN, trial: false })!)} پوشه شخصی`,
  ];
}

export function remainingFree(limits: FreeLimits, used = NO_USAGE): FreeLimits {
  return {
    files: Math.max(0, limits.files - used.files),
    voice: Math.max(0, limits.voice - used.voice),
    links: Math.max(0, limits.links - used.links),
  };
}

export function freeExhausted(limits: FreeLimits, used?: FreeLimits): boolean {
  const left = remainingFree(limits, used);
  return !left.files;
}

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
  /** نام قدیمی فیلد API حفظ شده است. سقف خرید موفق کد خصوصی برای هر حساب و کد مشترک برای هر شماره است. null یعنی نامحدود. */
  perPhone: number | null;
}

export interface Plan {
  icon?: PlanIcon;
  id: PlanId;
  name: string;
  freeLimits?: FreeLimits;
  /** مبلغ پایه برای دوازده ماه، پیش از کد تخفیف و بدون نفر اضافه. */
  annual?: number;
  fileLimit?: number;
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
const PLUS_FEATURES = ['مدیریت مشتری‌ها و پوشه‌بندی فایل‌ها', OFFLINE_FEATURE];
const PRO_FEATURES = ['مدیریت فایل نامحدود و مشتری‌ها', 'ثبت با هوش مصنوعی و خواندن لینک آگهی', 'تطبیق مشتری و ملک', 'تقویم، بازدید، قرارداد و گزارش‌ها', OFFLINE_FEATURE];

/**
 * فهرست پیش‌فرض تا دریافت فهرست سرور در برنامه و سایت نمایش داده می‌شود.
 * مبلغ به تومان؛ درگاه ریال می‌گیرد.
 */
export const DEFAULT_CATALOG: Catalog = {
  plans: [
    {
      id: FREE_PLAN,
      icon: 'solo',
      name: 'رایگان',
      seats: 1,
      monthly: 0,
      blurb: 'برای استفاده شخصی، بدون محدودیت زمانی',
      freeLimits: DEFAULT_FREE_LIMITS,
      features: ['مدیریت مشتری‌ها و پوشه‌بندی فایل‌ها', OFFLINE_FEATURE],
    },
    {
      id: 'solo',
      hidden: true,
      icon: 'auto',
      name: 'تک‌نفره',
      seats: 1,
      monthly: 2_000_000,
      blurb: 'برای مشاوری که تنها کار می‌کند',
      features: ['فایل، مشتری، بازدید و قرارداد در یک‌جا', 'پیدا کردن خودکار فایل جور برای هر مشتری', OFFLINE_FEATURE, 'روی ویندوز، مک و گوشی با هم'],
    },
    {
      id: 'personalplus', name: 'پلاس شخصی', icon: 'gem', seats: 1, monthly: 250_000, annual: 2_000_000,
      blurb: 'برای مدیریت فایل‌های یک مشاور', fileLimit: PLUS_FILES, features: [...PLUS_FEATURES],
    },
    {
      id: 'personalpro', name: 'پرو شخصی', icon: 'crown', seats: 1, monthly: 1_250_000, annual: 12_500_000,
      blurb: 'همه ابزارهای یک مشاور مستقل', features: [...PRO_FEATURES],
    },
    {
      id: 'officeplus', name: 'پلاس دفتری', icon: 'office', seats: OFFICE_SEATS, monthly: 1_000_000, annual: 10_000_000,
      blurb: 'یک مبلغ ثابت برای کل دفتر', fileLimit: PLUS_FILES, features: ['اشتراک فایل بین همکاران', ...PLUS_FEATURES],
    },
    {
      id: 'office', name: 'پرو دفتری', icon: 'briefcase', seats: OFFICE_SEATS, monthly: 5_000_000, annual: 50_000_000,
      blurb: 'همه امکانات برای تیم دو تا پنج نفره', features: ['اشتراک فایل و تعیین دسترسی همکاران', ...PRO_FEATURES],
    },
    {
      id: 'orgplus', name: 'پلاس سازمانی', icon: 'large', seats: ORG_MIN_SEATS, monthly: 1_400_000, annual: 14_000_000,
      blurb: 'مدیریت فایل برای دفترهای بزرگ', fileLimit: PLUS_FILES,
      extra: { monthly: 175_000, max: 50 }, features: ['اشتراک فایل بین همکاران', ...PLUS_FEATURES],
    },
    {
      id: 'pro', name: 'پرو سازمانی', icon: 'towers', seats: ORG_MIN_SEATS, monthly: 6_000_000, annual: 60_000_000,
      blurb: 'همه امکانات برای دفترهای بزرگ', extra: { monthly: 750_000, max: 50 },
      features: ['اشتراک فایل و تعیین دسترسی همکاران', ...PRO_FEATURES],
    },
  ],
  // تخفیف مدت فقط روی مبلغ پایه اعمال می‌شود.
  terms: [
    { id: 'month', name: 'یک‌ماهه', months: 1, gift: 0, off: 0 },
    { id: 'half', name: 'شش‌ماهه', months: 6, gift: 0, off: 10 },
    { id: 'year', name: 'یک‌ساله', months: 12, gift: 0, off: 15 },
  ],
};

/** متن پنل فروشنده فقط برای نمایش تغییر می‌کند. */
export function formatPlanText(text: string): string {
  return toFaDigits(withoutHehHamza(text));
}

/** فهرست‌های قدیمی هنوز این دو متن پیش‌فرض را دارند. قیمت هر نفر اضافه جداگانه نمایش داده می‌شود. */
export function planFeatures(plan: Plan): string[] {
  return plan.features
    .filter((f) => toFaDigits(f) !== 'تا ۱۰ همکار؛ هر نفر بیشتر ماهی ۵۰۰ هزار تومان')
    .map((f) => (f === 'کار کامل بدون اینترنت' ? OFFLINE_FEATURE : withoutHehHamza(f)));
}

export function includedFeatures(plan: Plan): string[] {
  const limit = isPlus(plan.id) ? `تا ${toFaDigits(plan.fileLimit ?? PLUS_FILES)} ثبت فایل برای کل حساب` : null;
  const folders = folderLimit({ plan: plan.id, trial: false });
  if (limit && folders) return [limit, `تا ${toFaDigits(folders)} پوشه برای هر نفر`, ...planFeatures(plan)];
  return plan.id === FREE_PLAN ? planFeatures(plan) : ['پوشه نامحدود', ...planFeatures(plan)];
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
  if (p.id === FREE_PLAN || !global || Date.parse(global.until) <= now) return p;
  if (!p.discount || !p.discountUntil) return { ...p, discount: global.off, discountUntil: global.until };
  const local = { off: p.discount, until: p.discountUntil };
  const [first, second] = global.off > local.off ? [global, local] : [local, global];
  const later = Date.parse(second.until) > Date.parse(first.until);
  if (first.off === second.off && later) return { ...p, discountUntil: second.until };
  return { ...p, discount: first.off, discountUntil: first.until, ...(later ? { nextDiscount: second } : {}) };
}

export function availableAudiences(plans: readonly Plan[]) {
  return AUDIENCES.filter(group => plans.some(p => p.id !== FREE_PLAN && audienceFor(p.seats) === group.id));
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

/** نرخ هر نفر اضافه از تنظیمات پلن می‌آید و با مدت یا کد تخفیف تغییر نمی‌کند. */
export function extraPerMonthOf(plan: Plan, _term?: Term): number {
  return plan.extra?.monthly ?? 0;
}

function extraMonthlyTotal(plan: Plan, seats?: number): number {
  return (seatsFor(plan, seats) - plan.seats) * extraPerMonthOf(plan);
}

/** نفرات اضافه با نرخ کامل برای ماه‌های خریداری‌شده حساب می‌شوند. زمان هدیه هزینه ندارد. */
export function extraSeatTotal(plan: Plan, t: Term, seats?: number): number {
  return extraMonthlyTotal(plan, seats) * t.months;
}

/** قیمت یک ماهِ پلن با همین تعداد نفر، بی‌تخفیف. */
export function monthlyOf(plan: Plan, seats?: number): number {
  return plan.monthly + extraMonthlyTotal(plan, seats);
}

const ROUND = 50_000;
const TOMAN_STEP = 1_000;

/** گرد کردن مبلغ پایه برای مدت‌های قدیمی با ماه هدیه حفظ می‌شود. */
function basePriceOf(plan: Plan, t: Term): number {
  const months = t.months + t.gift;
  const monthly = t.gift
    ? plan.monthly * ((t.months * (100 - t.off)) / 100 / months)
    : plan.monthly * (100 - t.off) / 100;
  const rounded = t.gift ? Math.round(monthly / ROUND) * ROUND : 0;
  const regular = t.gift
    ? (rounded > 0 && rounded <= plan.monthly ? rounded : Math.round(monthly)) * months
    : plan.monthly * t.months * (100 - t.off) / 100;
  const offer = plan.discount && plan.discount > t.off
    ? Math.min(regular, plan.monthly * t.months * (100 - plan.discount) / 100)
    : regular;
  // تخفیف را یک‌بار روی جمع پایه گرد می‌کنیم. مبلغ کوچک با گرد کردن رایگان نمی‌شود.
  const base = offer >= TOMAN_STEP && offer < plan.monthly * t.months
    ? Math.floor(offer / TOMAN_STEP) * TOMAN_STEP
    : Math.round(offer);
  return t.months === 12 && plan.annual ? Math.min(base, plan.annual) : base;
}

/** مبلغ یک خرید به تومان. */
export function priceOf(plan: Plan, t: Term, seats?: number): number {
  return basePriceOf(plan, t) + extraSeatTotal(plan, t, seats);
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

function hasPaidPlan(cur: SubscriptionState, now: number): boolean {
  return !cur.trial && cur.plan !== FREE_PLAN && Date.parse(cur.expiresAt) > now;
}

/** وسط اشتراک پولی، امکانات و ظرفیت خریداری‌شده نباید کاهش پیدا کنند. */
export function isDowngrade(cur: SubscriptionState, old: Plan | undefined, plan: Plan, now: number, seats?: number): boolean {
  if (!hasPaidPlan(cur, now) || !isChange(cur, plan, seats)) return false;
  if (plan.id === FREE_PLAN || (!isPlus(cur.plan) && isPlus(plan.id))) return true;
  if (seatsFor(plan, seats) < (cur.seats ?? old?.seats ?? 1)) return true;
  return !!old && monthlyOf(plan, seats) < monthlyOf(old, cur.seats);
}

/** فهرست خرید وب و موبایل. افزایش ظرفیت همان پلن اقدام جداگانه‌ای است. */
export function purchaseOptions(visible: readonly Plan[], cur: SubscriptionState | null, old: Plan | undefined, now: number) {
  const paid = visible.filter(p => p.id !== FREE_PLAN);
  if (!cur || !hasPaidPlan(cur, now)) return { plans: paid, seatPlan: undefined, paidSeats: 0 };

  const paidSeats = cur.seats ?? old?.seats ?? 1;
  const seatPlan = paid.find(p => p.id === cur.plan && p.extra && p.extra.max > paidSeats);
  const plans = paid.filter(p => {
    if (p.id === cur.plan) return false;
    const seats = seatsFor(p, paidSeats);
    if (isDowngrade(cur, old, p, now, seats)) return false;
    return seats > paidSeats || (isPlus(cur.plan) && !isPlus(p.id));
  });
  return { plans, seatPlan, paidSeats };
}

/** تمدید همان پلن و نفرات فقط بعد از پایان اشتراک پولی است (خواست مهدی)؛ ارتقا و خرید بعد از آزمایشی هر وقت باز است. */
export function isEarlyRenewal(cur: SubscriptionState, plan: Plan, now: number, seats?: number): boolean {
  return !cur.trial && !isChange(cur, plan, seats) && Date.parse(cur.expiresAt) > now;
}

export const TRIAL_PURCHASE_NOTE = 'با فعال شدن اشتراک، دوره آزمایشی تمام می‌شود و روزهای باقی‌مانده به اشتراک اضافه نمی‌شود.';

type CurrentTerm = Pick<SubscriptionState, 'trial' | 'expiresAt'>;

/** تبدیل آزمایشی به پولی از زمان فعال‌سازی است. تمدید خود دورهٔ آزمایشی می‌تواند به پایان فعلی اضافه شود. */
export function extensionStart(cur: CurrentTerm, nextTrial: boolean, now: number): number {
  return cur.trial && !nextTrial ? now : Math.max(now, Date.parse(cur.expiresAt));
}

export function expiryAfter(cur: CurrentTerm, credit: number, days: number, now: number): number {
  const start = credit > 0 ? now : extensionStart(cur, false, now);
  return start + days * DAY;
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
  // خرید در دورهٔ آزمایشی اعتبار پولی ندارد. اعتبار قبلی می‌تواند هزینهٔ نفر اضافه را بپردازد.
  const credit = price > 0 && isChange(cur, plan, seats) && dayValue > 0 ? Math.floor((daysLeft * dayValue) / TOMAN_STEP) * TOMAN_STEP : 0;
  // کد فقط برای همان دوره است. تخفیف دوباره روی مازاد اعتبار، با کد ۹۹٪ تا صد برابر روز می‌داد.
  const extraDays = credit > price ? Math.floor(((credit - price) * base) / priceOf(plan, t, seats)) : 0;
  const days = base + extraDays;
  return { price, credit, amount: Math.max(0, price - credit), days, daysLeft, until: expiryAfter(cur, credit, days, now) };
}

/** نرخ روزانهٔ یک خرید (تومان)؛ اعتبار کم‌شده هم جزو ارزش همان خرید است. */
export function dayValueOf(paid: number, credit: number, days: number): number {
  return days > 0 ? (paid + credit) / days : 0;
}

/** آنچه سرور امضا می‌کند و دستگاه بی‌اینترنت هم با کلید عمومی می‌سنجد. زمان‌ها ثانیهٔ یونیکس. */
export interface LicensePayload {
  fileLimit?: number;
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
  /** Free tier at expiry, included only by servers supporting it. */
  fallback?: FreeLimits;
  used?: FreeLimits;
}

export type LicensePhase = 'active' | 'trial' | 'ending' | 'expired' | 'suspended';

export interface LicenseInfo {
  fileLimit?: number;
  phase: LicensePhase;
  used?: FreeLimits;
  freeLimits?: FreeLimits;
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
  if (!p.sus && (p.plan === FREE_PLAN || (left <= 0 && p.fallback))) {
    const freeLimits = { ...DEFAULT_FREE_LIMITS, files: p.fallback?.files ?? DEFAULT_FREE_LIMITS.files };
    return {
      phase: 'active', readOnly: freeExhausted(freeLimits, p.used), plan: FREE_PLAN, seats: 1,
      trial: false, expiresAt, daysLeft: 0, freeLimits, used: p.used ?? NO_USAGE,
    };
  }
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
    ...(isFileOnly(p) ? { fileLimit: p.fileLimit ?? PLUS_FILES, used: p.used ?? NO_USAGE } : {}),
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
    ...(p.fileLimit ? { fileLimit: p.fileLimit } : {}),
    ...(p.used ? { used: p.used } : {}),
    ...(p.fallback ? { fallback: p.fallback } : {}),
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
