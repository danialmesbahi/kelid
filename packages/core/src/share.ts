import { areaLabel, propertyFacts } from './propertyDetails';
import type { Listing, PropertyKind } from './model';
import { dealLabel, floorLabel, formatArea, formatToman, hasSpec, listingTitle } from './format';
import { formatPlaque, toFaDigits } from './persian';

export const kindLabel: Record<PropertyKind, string> = {
  apartment: 'آپارتمان',
  villa: 'خانه ویلایی',
  shop: 'مغازه',
  office: 'دفتر کار',
  land: 'زمین',
};

/** یک دسته از مشخصات فایل برای فرستادن به مشتری. */
export type ShareSection = { title: string; icon: string; rows: Array<[string, string]> };

/**
 * مشخصات فایل که برای مشتری فرستاده می‌شود، دسته‌بندی‌شده.
 * بدون نشانی کامل، شمارهٔ واحد و جای روی نقشه: این‌ها فقط برای دفترند.
 * شمارهٔ مالک فقط در متن می‌آید (خواستهٔ مهدی)، و فقط اگر این کاربر آن را ببیند؛ برای مشاور بی‌اجازه خالی است.
 */
export function listingShareSections(l: Listing, officeCity = ''): ShareSection[] {
  const out: ShareSection[] = [];
  const city = (l.city ?? officeCity).trim();
  const place = [city, l.neighborhood, l.street].map((x) => x.trim()).filter(Boolean).join('، ');
  if (place) out.push({ title: 'موقعیت', icon: '📍', rows: [['', place]] });

  const money = (n: number | undefined) => `${formatToman(n ?? 0)} تومان`;
  const price: Array<[string, string]> = [];
  if (l.deal === 'sale') {
    price.push(['قیمت کل', money(l.price.total)]);
    if (l.price.total && l.area) price.push(['قیمت هر متر', money(Math.round(l.price.total / l.area))]);
  } else if (l.deal === 'rent') {
    price.push(['ودیعه', money(l.price.deposit)], ['اجاره ماهانه', money(l.price.monthlyRent)]);
  } else {
    price.push(['رهن کامل', money(l.price.deposit)]);
  }
  const notes = [l.negotiable ? 'قابل مذاکره' : '', l.convertRate && l.deal !== 'sale' ? 'قابل تبدیل رهن و اجاره' : ''].filter(Boolean);
  if (notes.length) price.push(['', notes.join(' · ')]);
  out.push({ title: 'قیمت', icon: '💰', rows: price });

  const specs: Array<[string, string]> = [['نوع ملک', kindLabel[l.kind]], [areaLabel(l.kind), `${formatArea(l.area)} متر`]];
  if (hasSpec(l.kind, 'bedrooms') && l.bedrooms > 0) specs.push(['اتاق خواب', toFaDigits(l.bedrooms)]);
  if (hasSpec(l.kind, 'floor') && l.floor !== undefined) specs.push(['طبقه', floorLabel(l)]);
  else if (hasSpec(l.kind, 'floorsTotal') && l.floorsTotal) specs.push(['تعداد طبقات', toFaDigits(l.floorsTotal)]);
  if (hasSpec(l.kind, 'yearBuilt') && l.yearBuilt) specs.push(['سال ساخت', toFaDigits(l.yearBuilt)]);
  specs.push(...propertyFacts(l));
  out.push({ title: 'مشخصات', icon: '📐', rows: specs });

  if (l.features.length) out.push({ title: 'امکانات', icon: '✨', rows: l.features.map((f) => ['', f]) });
  const about = l.description?.trim();
  if (about) out.push({ title: 'توضیحات', icon: '📝', rows: [['', about]] });
  // رقم انگلیسی تا پیام‌رسان‌ها شماره را لمس‌کردنی (تماس) نشان دهند
  const phone = l.owner.phone.trim();
  if (phone) out.push({ title: 'تماس', icon: '📞', rows: [['شماره مالک', phone]] });
  return out;
}

/** متن کامل فایل برای مشتری (پیام‌رسان و پیامک): سرتیتر، دسته‌ها با تیتر، و نام دفتر در پایان. */
export function listingShareText(l: Listing, office = '', officeCity = ''): string {
  const lines = [`🏠 ${listingTitle(l)} | ${dealLabel[l.deal]}`, `کد فایل: ${formatPlaque(l.plaque)}`];
  for (const s of listingShareSections(l, officeCity)) {
    lines.push('', `${s.icon} ${s.title}`);
    // امکانات فهرست است؛ بقیه «برچسب: مقدار»
    for (const [k, v] of s.rows) lines.push(k ? `▫️ ${k}: ${v}` : s.title === 'امکانات' ? `✔️ ${v}` : v);
  }
  if (office.trim()) lines.push('', '———', `🏢 ${office.trim()}`);
  return lines.join('\n');
}
