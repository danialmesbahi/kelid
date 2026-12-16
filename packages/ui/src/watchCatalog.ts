// سایت و ثبت‌نام اتصال زندهٔ دفتر را ندارند. در پس‌زمینه درخواستی نمی‌فرستیم.
export function watchCatalog<T>(read: () => Promise<T>, apply: (data: T) => void, intervalMs = 15_000) {
  let active = true;
  let busy = false;
  const refresh = async () => {
    if (document.hidden || busy) return;
    busy = true;
    try {
      const data = await read();
      if (active) apply(data);
    } catch {
      // اگر شبکه قطع شد آخرین نسخهٔ معتبر روی صفحه بماند.
    } finally {
      busy = false;
    }
  };
  void refresh();
  const timer = setInterval(refresh, intervalMs);
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('online', refresh);
  window.addEventListener('focus', refresh);
  return () => {
    active = false;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', refresh);
    window.removeEventListener('online', refresh);
    window.removeEventListener('focus', refresh);
  };
}

// مهلت یک تخفیف ممکن است از سقف زمانی یک تایمر مرورگر بیشتر باشد.
export function onDiscountEnd(until: number, expire: () => void) {
  if (!Number.isFinite(until)) return;
  let timer: ReturnType<typeof setTimeout>;
  const schedule = () => {
    timer = setTimeout(() => {
      if (Date.now() < until) schedule();
      else expire();
    }, Math.min(2_000_000_000, Math.max(0, until - Date.now())));
  };
  schedule();
  return () => clearTimeout(timer);
}
