import { toFaDigits } from '@kelid/core';

export { phoneDigits } from '@kelid/core';

/**
 * ۰۹۱۲ ۳۴۵ ۶۷۸۹ — همان گروه‌بندی که روی کارت ویزیت‌ها دیده می‌شود.
 * داخل متن راست‌به‌چپ، گروه‌های جدا با فاصله جابه‌جا می‌شوند (۶۷۸۹ ۳۴۵ ۰۹۱۲)؛
 * برای همین شماره در جداساز چپ‌به‌راست (LRI…PDI) پیچیده می‌شود تا همه‌جا، حتی در پیام‌ها، درست بماند.
 */
export function formatPhone(d: string): string {
  return d ? `\u2066${toFaDigits(phoneInputText(d))}\u2069` : '';
}

/** 0912 345 6789 — همان گروه‌بندی برای داخل فیلد، با رقم انگلیسی. */
export function phoneInputText(d: string): string {
  return [d.slice(0, 4), d.slice(4, 7), d.slice(7, 11)].filter(Boolean).join(' ');
}
