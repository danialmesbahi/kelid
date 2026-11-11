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

const same = (a: unknown, b: unknown) => Object.is(a, b) || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => Object.is(x, b[i])));

/** پیش‌نویسی که روی فرم نشسته: می‌شود برش گرداند یا با پیش‌نویس اصلاح‌شده جایش را عوض کرد. */
export interface DraftHandle<D> {
  undo(): void;
  replace(d: D): DraftHandle<D>;
}

/**
 * پیش‌نویس d را روی فرم می‌نشاند. replace برای «اصلاح فرم» است: پیش‌نویس قبلی برداشته و تازه نشانده می‌شود،
 * ولی فیلدی که کاربر دستی عوض کرده و متن اصلاح‌شده دربارهٔ آن همان حرف قبلی را می‌زند، دست نمی‌خورد.
 */
export function applyDraft<T extends object, D>(setF: (fn: (x: T) => T) => void, withDraft: (f: T, d: D) => T, d: D, notes: ReadonlyArray<keyof T> = []): DraftHandle<D> {
  return place(setF, withDraft, notes, (cur) => [cur, withDraft(cur, d)]);
}

function place<T extends object, D>(setF: (fn: (x: T) => T) => void, withDraft: (f: T, d: D) => T, notes: ReadonlyArray<keyof T>, step: (cur: T) => [T, T]): DraftHandle<D> {
  // updater فقط این دو را می‌نویسد و با دو بار اجرا در StrictMode هم همان نتیجه را می‌دهد.
  let before: T | null = null;
  let after: T | null = null;
  setF((cur) => {
    [before, after] = step(cur);
    return after;
  });
  return {
    undo: () => setF((cur) => (before && after ? revertDraft(cur, before, after, notes) : cur)),
    replace: (d2) =>
      place(setF, withDraft, notes, (cur) => {
        if (!before || !after) return [cur, withDraft(cur, d2)];
        const b: T = before;
        const a: T = after;
        const base = revertDraft(cur, b, a, notes);
        const out = { ...withDraft(base, d2) };
        const wouldBe = withDraft(b, d2);
        for (const k of Object.keys(out) as Array<keyof T>) {
          if (!same(cur[k], a[k]) && same(wouldBe[k], a[k])) out[k] = cur[k];
        }
        return [base, out];
      }),
  };
}
