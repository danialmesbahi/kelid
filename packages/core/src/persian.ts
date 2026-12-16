const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** ارقام لاتین را فارسی می‌کند. */
export function toFaDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => FA_DIGITS[Number(d)] ?? d);
}

/** متن نمایشی پلن‌ها و نشانی‌ها گاهی از منبع قدیمی با همزه روی «ه» می‌رسد. */
export function withoutHehHamza(text: string): string {
  return text.replace(/[هەہ]\u200c?\u0654|[\u06c0\u06c2]/g, 'ه');
}

/** ارقام فارسی و عربی را لاتین می‌کند (برای ذخیره و مقایسه). */
export function toEnDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
}

// هنگام تایپ، صفر از اولین رقم اضافه می‌شود. کد کشور را پیش از محدودیت طول بردار.
export function phoneDigits(input: string, landline = false): string {
  let digits = toEnDigits(input).replace(/\D/g, '');
  if (digits.startsWith('0098') || (digits.startsWith('98') && digits.length >= 12)) {
    digits = digits.slice(digits.startsWith('0098') ? 4 : 2);
    if (!digits.startsWith('0')) digits = '0' + digits;
  } else if (digits.startsWith('9') || (landline && digits && !digits.startsWith('0'))) {
    digits = '0' + digits;
  }
  return digits.slice(0, 11);
}

// در مرز ذخیره فقط موبایل کامل را یکسان کن. دادهٔ قدیمی، ثابت یا ناقص نباید بریده شود.
export function completeMobile(input: string): string {
  const digits = toEnDigits(input).replace(/[\s\-()‌]/g, '');
  const match = /^(?:\+98|0098|98)?0?(9\d{9})$/.exec(digits);
  return match ? '0' + match[1] : input;
}

/**
 * متن را برای جستجو یکسان می‌کند تا «سعادت آباد»، «سعادت‌آباد» و «سعادتاباد»
 * و «ي/ی» یا «ك/ک» با هم جور شوند.
 */
export function normalizeForSearch(input: string): string {
  return toEnDigits(input)
    .replace(/ي/g, 'ی')
    .replace(/ى/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[ۀة]/g, 'ه')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[‌‍\s]+/g, '')
    .toLowerCase();
}

/** شمارهٔ پلاک سه‌رقمی، مثل ۰۲۷. پلاک موقت (آفلاین) با «؟» نشان داده می‌شود. */
export function formatPlaque(plaque: number | null): string {
  if (plaque === null) return '؟';
  return toFaDigits(String(plaque).padStart(3, '0'));
}
