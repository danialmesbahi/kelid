import { ApiError } from './api';
import { onLiveChange } from './live';

type Snapshot<T> = { data?: T; error?: unknown; pending: boolean };

// هر کلید، از جمله آمار مشترک منو و صفحه، فقط یک درخواست و یک شنوندهٔ زنده دارد.
export function createQuery<T>(fetchData: () => Promise<T>, watch?: string) {
  let state: Snapshot<T> = { pending: true };
  const listeners = new Set<() => void>();
  let unsubscribe: (() => void) | undefined;
  let version = 0;
  let busy = false;
  let again = false;

  function publish(next: Snapshot<T>) {
    state = next;
    listeners.forEach((notify) => notify());
  }

  async function load() {
    if (busy) return;
    busy = true;
    const request = version;
    if (!state.pending) publish({ data: state.data, pending: true });
    try {
      const data = await fetchData();
      if (version === request) publish({ data, pending: false });
    } catch (error) {
      // خطای موقتِ تازه‌سازی نباید محتوای حاضر را ناپدید کند.
      const missing = error instanceof ApiError && error.code === 'not_found';
      if (version === request) publish({ data: missing ? undefined : state.data, error, pending: false });
    } finally {
      busy = false;
      if (again) {
        again = false;
        if (listeners.size) void load();
      }
    }
  }

  function reload() {
    if (busy) again = true;
    else void load();
  }

  function subscribe(notify: () => void) {
    listeners.add(notify);
    if (listeners.size === 1) {
      unsubscribe = onLiveChange((ids) => {
        if (!watch || !ids.length || ids.includes(watch)) reload();
      });
      void load();
    }
    return () => {
      listeners.delete(notify);
      if (!listeners.size) unsubscribe?.();
    };
  }

  function set(data: T) {
    // پاسخ خواندنِ پیش از ویرایش نباید نتیجهٔ ذخیره را برگرداند.
    version++;
    publish({ data, pending: false });
  }
  return { subscribe, snapshot: () => state, set, reload };
}
