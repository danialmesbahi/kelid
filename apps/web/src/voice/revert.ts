/**
 * برگرداندن یک پر کردن خودکار بی پاک کردن ویرایش دستی کاربر:
 * - فیلدی که پیش‌نویس عوض کرده و از آن موقع دست نخورده، به مقدار پیش از پیش‌نویس برمی‌گردد.
 * - از فهرست‌ها (محله‌ها، امکانات) فقط موردهایی که پیش‌نویس افزوده بیرون می‌روند؛ موردهای دستی می‌مانند.
 * - در فیلدهای متنی آزاد (notes: توضیحات و یادداشت) اگر کاربر بعد از پیش‌نویس چیزی با فاصله به تهش افزوده،
 *   فقط بخش پیش‌نویس برداشته می‌شود. فیلدهای دیگر (مبلغ، نام) اگر دستی عوض شده باشند، دست نمی‌خورند.
 */
export function revertDraft<T extends object>(cur: T, before: T, after: T, notes: ReadonlyArray<keyof T> = []): T {
  const out = { ...cur };
  for (const k of Object.keys(after) as Array<keyof T>) {
    const b = before[k];
    const a = after[k];
    const c = cur[k];
    if (Object.is(a, b)) continue;
    if (Object.is(c, a)) out[k] = b;
    else if (Array.isArray(a) && Array.isArray(b) && Array.isArray(c)) {
      const added = new Set(a.filter((x) => !b.includes(x)));
      out[k] = c.filter((x) => !added.has(x)) as T[keyof T];
    } else if (notes.includes(k) && typeof a === 'string' && typeof b === 'string' && typeof c === 'string' && c.startsWith(a) && /^[\s،,.]/.test(c.slice(a.length))) {
      out[k] = (b ? `${b}${c.slice(a.length)}` : c.slice(a.length).replace(/^[\s،,.]+/, '')) as T[keyof T];
    }
  }
  return out;
}
