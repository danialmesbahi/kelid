/**
 * برگرداندن یک پر کردن خودکار بی پاک کردن ویرایش دستی کاربر:
 * فقط فیلدی که پیش‌نویس عوضش کرده و از آن موقع دست نخورده، به مقدار پیش از پیش‌نویس برمی‌گردد.
 */
export function revertDraft<T extends object>(cur: T, before: T, after: T): T {
  const out = { ...cur };
  for (const k of Object.keys(after) as Array<keyof T>) {
    if (!Object.is(after[k], before[k]) && Object.is(cur[k], after[k])) out[k] = before[k];
  }
  return out;
}
