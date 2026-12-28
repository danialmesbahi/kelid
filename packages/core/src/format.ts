import { normalizeListingTitle, type DealType, type Listing, type PropertyKind } from './model';
import { areaLabel, propertyFacts } from './propertyDetails';
import { toFaDigits } from './persian';

const MILLION = 1_000_000;
const BILLION = 1_000_000_000;

function trimDecimal(n: number): string {
  const s = n.toFixed(1).replace(/\.0$/, '');
  return toFaDigits(s).replace('.', '٫');
}

/** مبلغ تومانی را به شکل «۲۸ میلیارد» یا «۸۰۰ میلیون» می‌نویسد. */
export function formatToman(amount: number, short = false): string {
  if (amount >= BILLION) return `${trimDecimal(amount / BILLION)} ${short ? 'م‌د' : 'میلیارد'}`;
  if (amount >= MILLION) return `${trimDecimal(amount / MILLION)} ${short ? 'م' : 'میلیون'}`;
  return formatGrouped(amount);
}

export const dealLabel: Record<DealType, string> = {
  sale: 'فروش',
  rent: 'رهن و اجاره',
  full: 'رهن کامل',
};

/** قیمت اصلی هر فایل، همان چیزی که درشت نشان داده می‌شود. */
export function headlinePrice(l: Listing, short = false): string {
  if (l.deal === 'sale') return formatToman(l.price.total ?? 0, short);
  if (l.deal === 'rent') return `ودیعه ${formatToman(l.price.deposit ?? 0, short)}`;
  return `رهن ${formatToman(l.price.deposit ?? 0, short)}`;
}

/** خط دوم قیمت: متری برای فروش، اجاره برای رهن و اجاره. */
export function secondaryPrice(l: Listing): string {
  if (l.deal === 'sale' && l.price.total && l.area) {
    return `متری ${formatToman(Math.round(l.price.total / l.area))}`;
  }
  if (l.deal === 'rent') return `اجاره ${formatToman(l.price.monthlyRent ?? 0)}`;
  return 'بدون اجاره';
}

/** متراژ با رقم فارسی و ممیز فارسی («۸۵٫۵»)؛ اعشار تا دو رقم، صفرِ اضافه نمی‌آید. */
export function formatArea(n: number): string {
  return toFaDigits(String(Math.round(n * 100) / 100)).replace('.', '٫');
}

export const kindLabel: Record<PropertyKind, string> = {
  apartment: 'آپارتمان',
  villa: 'خانه ویلایی',
  shop: 'مغازه',
  office: 'دفتر کار',
  land: 'زمین',
};

export function defaultListingTitle(l: Pick<Listing, 'kind' | 'area'>): string {
  return `${kindLabel[l.kind]} ${formatArea(l.area)} متری`;
}

export function listingTitle(l: Listing): string {
  return normalizeListingTitle(l.title) ?? defaultListingTitle(l);
}

/** «محله، خیابان»؛ خیابان اختیاری است و بدون آن ویرگول آویزان نمی‌ماند. */
export function listingPlace(l: Pick<Listing, 'neighborhood' | 'street'>): string {
  return [l.neighborhood, l.street].map((x) => x.trim()).filter(Boolean).join('، ');
}

export function floorLabel(l: Listing): string {
  if (l.floor === undefined) return '—';
  // طبقهٔ صفر را مشاور و مشتری «همکف» می‌گویند.
  const floor = l.floor === 0 ? 'همکف' : toFaDigits(l.floor);
  if (l.floorsTotal) return `${floor} از ${toFaDigits(l.floorsTotal)}`;
  return floor;
}

/** وقتی عنوان دلخواه است، مشخصات خود ملک هم روی کارت بماند. */
export function compactListingFacts(l: Listing): string {
  const parts: string[] = l.title ? [defaultListingTitle(l)] : [];
  if (hasBedrooms(l) && l.bedrooms > 0) parts.push(`${toFaDigits(l.bedrooms)} خواب`);
  if (hasSpec(l.kind, 'floor') && l.floor !== undefined) parts.push(l.floor === 0 ? 'همکف' : `طبقه ${toFaDigits(l.floor)}`);
  return parts.join(' · ');
}

/** مشخصاتی که فقط بعضی نوع‌های ملک دارند. */
export type KindSpec = 'bedrooms' | 'floor' | 'floorsTotal' | 'unit' | 'yearBuilt';

// زمین طبقه و سال ساخت ندارد، ویلا طبقه و واحد ندارد، مغازه و دفتر خواب ندارند.
const KIND_SPECS: Record<PropertyKind, readonly KindSpec[]> = {
  apartment: ['bedrooms', 'floor', 'floorsTotal', 'unit', 'yearBuilt'],
  villa: ['bedrooms', 'floorsTotal', 'yearBuilt'],
  shop: ['floor', 'unit', 'yearBuilt'],
  office: ['floor', 'floorsTotal', 'unit', 'yearBuilt'],
  land: [],
};

export function hasSpec(kind: PropertyKind, spec: KindSpec): boolean {
  return KIND_SPECS[kind].includes(spec);
}

/** امکاناتی که فرم برای هر نوع ملک تیک‌شان را نشان می‌دهد. */
export const KIND_FEATURES: Record<PropertyKind, readonly string[]> = {
  apartment: ['پارکینگ', 'آسانسور', 'انباری', 'بالکن', 'لابی و نگهبان', 'استخر و سونا', 'روف گاردن', 'مستر', 'بازسازی‌شده', 'آیفون تصویری'],
  villa: ['پارکینگ', 'انباری', 'حیاط', 'استخر و سونا', 'بالکن', 'زیرزمین', 'مستر', 'پایان کار', 'روف گاردن', 'آب', 'برق', 'گاز'],
  shop: ['بالکن', 'انباری', 'پارکینگ', 'نبش', 'کرکره برقی', 'سرویس بهداشتی', 'ویترین', 'برق سه‌فاز', 'بالابر', 'زیرزمین'],
  office: ['پارکینگ', 'آسانسور', 'انباری', 'لابی و نگهبان', 'آشپزخانه', 'سرویس بهداشتی', 'آبدارخانه', 'اتاق جلسه', 'سالن انتظار', 'فیبر نوری'],
  land: ['سند تک‌برگ', 'دیوارکشی', 'نبش', 'آب', 'برق', 'گاز', 'جواز ساخت', 'دوبر', 'فاضلاب'],
};
const ALL_FEATURES = new Set(Object.values(KIND_FEATURES).flat());

/**
 * امکاناتی که با این نوع ملک می‌مانند: امکانات خود این نوع و امکاناتی که کاربر خودش نوشته.
 * «آسانسور» آپارتمانی که زمین شد می‌رود؛ keep امکاناتی است که فایل از قبل با همین نوع داشت و نباید گم شود.
 */
export function featuresFor(kind: PropertyKind, features: readonly string[], keep: readonly string[] = []): string[] {
  return features.filter((x) => KIND_FEATURES[kind].includes(x) || !ALL_FEATURES.has(x) || keep.includes(x));
}

/** مغازه، دفتر کار و زمین اتاق خواب ندارند؛ «۰ خواب» برایشان غلط خوانده می‌شود. */
export function hasBedrooms(l: Pick<Listing, 'kind'>): boolean {
  return hasSpec(l.kind, 'bedrooms');
}

export function bedroomsLabel(l: Pick<Listing, 'kind' | 'bedrooms'>): string {
  // خالی ماندن خواب در فرم صفر ذخیره می‌شود؛ «۰» را مشاور «نامعلوم» می‌خواند نه «بی‌خواب».
  return hasBedrooms(l) && l.bedrooms > 0 ? toFaDigits(l.bedrooms) : '—';
}

/** ساعت به وقت تهران، مثل ۱۰:۳۰ */
// ساختن Intl.DateTimeFormat گران است (ده‌ها برابر خود format)؛ یک بار ساخته و بارها استفاده می‌شود.
const timeFmt = new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tehran' });
const longFmt = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Tehran' });
const groupFmt = new Intl.NumberFormat('en-US');

/** عدد با جداکنندهٔ هزارگان فارسی، مثل ۱۲٬۵۰۰٬۰۰۰ */
export function formatGrouped(n: number): string {
  return toFaDigits(groupFmt.format(n)).replace(/,/g, '٬');
}

export function formatTime(iso: string): string {
  return timeFmt.format(new Date(iso));
}

/** تاریخ جلالی، مثل «یکشنبه، ۱۲ مهر ۱۴۰۵» */
export function formatLongDate(date: Date): string {
  // ترتیب خروجی Intl بین مرورگرها فرق دارد؛ اجزا را جدا می‌گیریم و خودمان می‌چینیم.
  const parts = longFmt.formatToParts(date);
  const get = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('weekday')}، ${get('day')} ${get('month')} ${get('year')}`;
}

/** تاریخ جلالی بی روز هفته، مثل «۱۲ مهر ۱۴۰۵» */
export function formatDate(date: Date): string {
  const parts = longFmt.formatToParts(date);
  const get = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('day')} ${get('month')} ${get('year')}`;
}

const yearFmt = new Intl.DateTimeFormat('en-US-u-ca-persian', { year: 'numeric', timeZone: 'Asia/Tehran' });

/** سال شمسی امروز در تهران، مثل 1405 */
export function persianYear(date = new Date()): number {
  return Number(yearFmt.formatToParts(date).find((p) => p.type === 'year')?.value);
}

/**
 * سن بنا از سال ساخت؛ سال میلادی (مثل 2015) هم پذیرفته می‌شود.
 * سال ناقص یا آینده (وقتی کاربر هنوز در حال نوشتن است) undefined برمی‌گرداند.
 */
export function buildingAge(yearBuilt: number, now = new Date()): number | undefined {
  const fa = persianYear(now);
  const current = yearBuilt >= 1900 ? fa + 621 : fa;
  const age = current - yearBuilt;
  return yearBuilt >= 1200 && age >= 0 && age < 150 ? age : undefined;
}

/** «۲۷ سال» یا «نوساز» */
export function buildingAgeLabel(age: number): string {
  return age === 0 ? 'نوساز' : `${toFaDigits(age)} سال`;
}

/** قیمت هر متر، گرد شده به هزار تومان */
export function pricePerMeter(total: number, area: number): number | undefined {
  return total > 0 && area > 0 ? Math.round(total / area / 1000) * 1000 : undefined;
}

/**
 * مشخصات کوتاه فایل به ترتیب نمایش، فقط آن‌هایی که این نوع ملک دارد.
 * unit: شمارهٔ واحد هم بیاید (فقط برای دفتر؛ صفحهٔ مشتری نشانش نمی‌دهد).
 */
export function listingFacts(l: Listing, unit = false): Array<[string, string]> {
  const out: Array<[string, string]> = [[areaLabel(l.kind), `${formatArea(l.area)} متر`]];
  if (l.title) out.unshift(['نوع ملک', kindLabel[l.kind]]);
  if (hasBedrooms(l)) out.push(['اتاق خواب', bedroomsLabel(l)]);
  const withUnit = unit && hasSpec(l.kind, 'unit') && l.unit !== undefined;
  if (withUnit) out.push(['طبقه و واحد', `${l.floor !== undefined ? `${floorLabel(l)} · ` : ''}واحد ${toFaDigits(l.unit!)}`]);
  else if (hasSpec(l.kind, 'floor')) out.push(['طبقه', floorLabel(l)]);
  else if (hasSpec(l.kind, 'floorsTotal')) out.push(['تعداد طبقات', l.floorsTotal ? toFaDigits(l.floorsTotal) : '—']);
  if (hasSpec(l.kind, 'yearBuilt')) out.push(['سال ساخت', l.yearBuilt ? toFaDigits(l.yearBuilt) : '—']);
  return [...out, ...propertyFacts(l)];
}
