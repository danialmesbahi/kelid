import type { DealType, Price } from './model';

function hasAmount(value?: number): boolean {
  return Number.isSafeInteger(value) && (value ?? 0) > 0;
}

/** مبلغ‌های لازم برای ثبت، ویرایش یا ورود فایل از جدول. */
export function listingPriceErrors(deal: DealType, price: Price): Partial<Record<keyof Price, string>> {
  const errors: Partial<Record<keyof Price, string>> = {};
  if (deal === 'sale') {
    if (!hasAmount(price.total)) errors.total = 'قیمت کل را بنویسید.';
  } else {
    if (!hasAmount(price.deposit)) errors.deposit = deal === 'full' ? 'مبلغ رهن کامل را بنویسید.' : 'مبلغ ودیعه را بنویسید.';
    if (deal === 'rent' && !hasAmount(price.monthlyRent)) errors.monthlyRent = 'اجاره ماهانه را بنویسید.';
  }
  return errors;
}
