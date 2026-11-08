import { useSyncExternalStore } from 'react';

/** همان مرز CSS چیدمان گوشی در app.css؛ هر دو باید با هم عوض شوند. */
const PHONE = '(max-width: 767px)';
/** گوشی و آیپد عمودی: جا برای فهرست و جزئیات کنار هم نیست (همان مرز منوی باریک در app.css). */
const NARROW = '(max-width: 1024px)';

function useMedia(q: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = matchMedia(q);
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    },
    () => matchMedia(q).matches,
    () => false,
  );
}

/** آیا صفحه به اندازهٔ گوشی است؟ با چرخاندن گوشی یا تغییر اندازهٔ پنجره به‌روز می‌شود. */
export function usePhone(): boolean {
  return useMedia(PHONE);
}

/** آیا فهرست و جزئیات باید جدا (صفحه به صفحه) باشند، نه کنار هم؟ گوشی و آیپد عمودی. */
export function useNarrow(): boolean {
  return useMedia(NARROW);
}
