import { useEffect, useRef } from 'react';

type Layer = { close: () => void; popped: boolean; leaving?: boolean };

// لایه‌های باز (برگه، پنجره، جستجو) به ترتیب باز شدن؛ دکمهٔ برگشت گوشی فقط بالاترین را می‌بندد.
const stack: Layer[] = [];
// برگشت‌هایی که خود ما زده‌ایم (بستن با دکمه) و نباید لایهٔ دیگری را ببندند
let skip = 0;
let listening = false;

function onPop() {
  if (skip > 0) {
    skip--;
    return;
  }
  const top = stack.pop();
  if (!top) return;
  top.popped = true;
  top.close();
}

/**
 * از داخل لایهٔ بالایی به صفحهٔ دیگری می‌رویم (با `replace`): ورودی تاریخچهٔ لایه جای صفحهٔ تازه را می‌گیرد،
 * پس بستن لایه نباید یک قدم برگردد. پیش از بستن لایه و رفتن صدا زده شود.
 */
export function leaveLayer() {
  const top = stack.at(-1);
  if (top) top.leaving = true;
}

/**
 * دکمهٔ برگشت گوشی (و کشیدن از لبه) اول لایهٔ باز را می‌بندد، نه اینکه صفحهٔ زیرش عوض شود و لایه باز بماند.
 * با باز شدن یک ورودی هم‌نشانی به تاریخچه اضافه می‌شود و با بستن عادی برداشته می‌شود.
 * رفتن به صفحهٔ دیگر از داخل لایه باید با `leaveLayer()` و `replace` باشد تا همین ورودی جایگزین شود و برگشت مرده نماند.
 */
export function useBackClose(onClose: () => void) {
  const ref = useRef(onClose);
  useEffect(() => {
    ref.current = onClose;
  });
  useEffect(() => {
    if (!listening) {
      window.addEventListener('popstate', onPop);
      listening = true;
    }
    const layer: Layer = { close: () => ref.current(), popped: false };
    const href = window.location.href;
    // همان state روتر (شماره و کلید) تا روتر این ورودی را همان صفحه بداند
    window.history.pushState(window.history.state, '');
    stack.push(layer);
    return () => {
      const i = stack.indexOf(layer);
      if (i >= 0) stack.splice(i, 1);
      if (layer.popped || layer.leaving) return;
      // کمی صبر تا اگر از داخل لایه به صفحهٔ دیگری رفته‌ایم، نشانی عوض شده باشد؛ آن‌وقت ورودی را دست نمی‌زنیم
      setTimeout(() => {
        if (window.location.href !== href) return;
        skip++;
        window.history.back();
      }, 0);
    };
  }, []);
}
