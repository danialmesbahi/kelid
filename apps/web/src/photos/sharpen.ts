import { useEffect, useRef } from 'react';
import { useStore } from '../data';
import { useSyncStatus } from '../sync/state';
import { makeThumb } from './photos';

const BATCH = 6;
// بعد از هر تغییر داده (مثلاً رسیدن عکس کامل از همگام‌سازی) کمی صبر، تا وسط کار کاربر سنگین نشود.
const SETTLE_MS = 3000;

/**
 * بندانگشتی‌های قدیمی ۴۰۰ پیکسلی روی کارت‌ها تار بودند. در پس‌زمینه از روی عکس کامل همین دستگاه
 * دوباره ساخته می‌شوند (کاورها اول). هر دستگاه برای خودش؛ چیزی به سرور نمی‌رود.
 */
export function useSharperThumbs() {
  const store = useStore();
  const kick = useRef<() => void>(undefined);
  // عکس کامل که از همگام‌سازی می‌رسد خبری به صفحه‌ها نمی‌دهد؛ پایان هر دور همگام‌سازی دوباره سر می‌زند.
  const lastSync = useSyncStatus()?.lastSync;
  useEffect(() => kick.current?.(), [lastSync]);
  useEffect(() => {
    // بی OffscreenCanvas ساختن عکس روی رشتهٔ اصلی است و صفحه را کند می‌کند؛ آنجا همان قبلی می‌ماند.
    if (typeof OffscreenCanvas === 'undefined') return;
    let stopped = false;
    let running = false;
    let again = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const run = async () => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        while (!stopped) {
          const batch = await store.photosWithOldThumb(BATCH);
          if (!batch.length) break;
          const done: Array<{ id: string; thumb?: Uint8Array }> = [];
          for (const p of batch) {
            if (stopped) break;
            try {
              done.push({ id: p.id, thumb: await makeThumb(p.bytes, p.mime) });
            } catch {
              // عکسی که مرورگر نمی‌تواند باز کند همان بندانگشتی قبلی را نگه می‌دارد.
              done.push({ id: p.id });
            }
          }
          await store.replaceThumbs(done);
        }
      } catch {
        // دیتابیس در دسترس نبود؛ با تغییر بعدی دوباره امتحان می‌شود.
      } finally {
        running = false;
      }
      if (again && !stopped) {
        again = false;
        schedule();
      }
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void run(), SETTLE_MS);
    };

    schedule();
    kick.current = schedule;
    const off = store.subscribe(schedule);
    return () => {
      stopped = true;
      kick.current = undefined;
      clearTimeout(timer);
      off();
    };
  }, [store]);
}
