import { useEffect } from 'react';

const MODAL = '[aria-modal="true"]';

/** نزدیک‌ترین قابی که واقعاً اسکرول می‌خورد، از جایی که انگشت گذاشته شده تا خود پنجره */
function scrollerFrom(el: Element | null): HTMLElement | null {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (!(n instanceof HTMLElement)) continue;
    const s = getComputedStyle(n);
    const y = /(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1;
    const x = /(auto|scroll)/.test(s.overflowX) && n.scrollWidth > n.clientWidth + 1;
    if (x || y) return n;
  }
  return null;
}

/**
 * iOS (به‌خصوص برنامهٔ نصب‌شده روی صفحهٔ اصلی) overflow: hidden را نادیده می‌گیرد و صفحهٔ پشت با انگشت تکان می‌خورد.
 * پس کشیدن انگشت فقط داخل قاب‌های اسکرول‌خورِ خود پنجره آزاد است؛ بقیه جاها اسکرول نمی‌کند.
 */
function onTouchMove(e: TouchEvent) {
  if (e.touches.length > 1 || !e.cancelable) return; // بزرگ‌نمایی با دو انگشت آزاد بماند
  const t = e.target instanceof Element ? e.target : null;
  if (t?.closest('input, textarea, select, [contenteditable="true"]')) return;
  const box = scrollerFrom(t);
  if (box && box.closest(MODAL)) {
    // به ته فهرست که رسید، اسکرول به صفحهٔ پشت سرریز نکند
    box.style.overscrollBehavior = 'contain';
    return;
  }
  e.preventDefault();
}

let locked = false;

function setLocked(on: boolean) {
  if (on === locked) return;
  locked = on;
  const html = document.documentElement;
  if (on) {
    // جای نوار اسکرول ویندوز خالی بماند تا صفحهٔ پشت جابه‌جا نشود
    html.classList.toggle('kl-gutter', window.innerWidth - html.clientWidth > 0);
    html.classList.add('kl-locked');
    document.addEventListener('touchmove', onTouchMove, { passive: false });
  } else {
    html.classList.remove('kl-locked', 'kl-gutter');
    document.removeEventListener('touchmove', onTouchMove);
  }
}

/**
 * تا هر پنجره، برگه یا پاپ‌آپی (aria-modal) باز است، صفحهٔ پشتش اسکرول نمی‌خورد.
 * یک جا برای همه: پنجره‌های تازه هم بی‌هیچ کاری قفل می‌شوند.
 */
export function useModalScrollLock() {
  useEffect(() => {
    const check = () => setLocked(!!document.querySelector(MODAL));
    const mo = new MutationObserver(check);
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-modal'] });
    check();
    return () => {
      mo.disconnect();
      setLocked(false);
    };
  }, []);
}
