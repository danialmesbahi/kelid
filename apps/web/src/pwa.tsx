import { useEffect, useSyncExternalStore } from 'react';
import { Icon } from '@kelid/ui';
import { withSessionLock } from './auth/storage';
import { useToast } from './layout/Toasts';

type Update = 'idle' | 'checking' | 'current' | 'error' | 'applying' | (() => void);
let state: Update = 'idle';
const listeners = new Set<() => void>();
function setUpdate(next: Update) {
  if (state === next) return;
  state = next;
  listeners.forEach((f) => f());
}
function subscribe(f: () => void) {
  listeners.add(f);
  return () => { listeners.delete(f); };
}
const useUpdate = () => useSyncExternalStore(subscribe, () => state);

export function notifyUpdateReady(run: () => void) {
  setUpdate(run);
}

let checkNow: (() => void) | undefined;

/** فقط پوسته وب عوض می‌شود. نصب و بارگذاری مجدد وسط کار کاربر ممنوع است. */
export function registerPwa() {
  if (!import.meta.env.PROD || window.kelid || !('serviceWorker' in navigator) || checkNow) return;
  const sw = navigator.serviceWorker;
  const original = sw.controller;
  let reg: ServiceWorkerRegistration | undefined;
  let checking = false;
  let lastCheck = 0;
  let installing: ServiceWorker | null = null;
  let requested: ServiceWorker | null = null;

  const reload = () => {
    // پاسخ تمدید ورود باید قبل از بسته شدن صفحه ذخیره شود.
    void withSessionLock(async () => window.location.reload()).catch(() => setUpdate('error'));
  };

  const install = () => {
    if (state === 'applying') return;
    setUpdate('applying');
    const worker = reg?.waiting;
    if (!worker) {
      if (original && original !== sw.controller) reload();
      else setUpdate('error');
      return;
    }
    requested = worker;
    try {
      worker.postMessage({ type: 'SKIP_WAITING' });
    } catch {
      requested = null;
      setUpdate('error');
      return;
    }
    window.setTimeout(() => {
      if (requested !== worker) return;
      requested = null;
      if (worker.state === 'activated') reload();
      else setUpdate('error');
    }, 12000);
  };

  const observe = () => {
    if (!reg || state === 'applying') return;
    const worker = reg.installing;
    if (worker && worker !== installing) {
      installing = worker;
      worker.addEventListener('statechange', () => {
        if (worker !== installing) return;
        if (worker.state === 'redundant' && !reg?.waiting) setUpdate('error');
        else observe();
      });
    }
    // نسخه قبلی ممکن است در پس‌زمینه مانده باشد یا تب دیگری نسخه جدید را فعال کرده باشد.
    if ((reg.waiting && reg.active) || (original && original !== sw.controller)) notifyUpdateReady(install);
    else if (worker) setUpdate('checking');
    else if (!checking && state === 'checking') setUpdate('current');
  };

  sw.addEventListener('controllerchange', () => {
    if (!requested) return observe();
    requested = null;
    reload();
  });

  const check = async (force = false) => {
    if (checking || state === 'applying') return;
    observe();
    if (typeof state === 'function' || reg?.installing) return;
    if (!force && Date.now() - lastCheck < 15000) return;
    checking = true;
    lastCheck = Date.now();
    setUpdate('checking');
    try {
      if (!reg) {
        reg = await sw.register('/sw.js', { scope: '/', updateViaCache: 'none' });
        reg.addEventListener('updatefound', observe);
      }
      observe();
      if (reg.active && !reg.waiting && !reg.installing) await reg.update();
    } catch {
      if (typeof state !== 'function') setUpdate('error');
    } finally {
      checking = false;
      observe();
    }
  };
  const resume = () => { if (document.visibilityState === 'visible') void check(); };
  checkNow = () => void check(true);
  window.addEventListener('online', checkNow);
  window.addEventListener('pageshow', resume);
  document.addEventListener('visibilitychange', resume);
  window.setInterval(resume, 15 * 60000);
  void check();
}

// فقط داخل حساب و بعد از خوش‌آمدگویی. سایر پیام‌ها موقتاً اولویت دارند.
export function UpdateNotice() {
  const toast = useToast();
  const update = useUpdate();
  useEffect(() => {
    if (typeof update === 'function') {
      return toast('نسخه تازه بوملک آماده است', { label: 'به‌روزرسانی', run: update }, 'persistent');
    }
  }, [toast, update]);
  return null;
}

const labels = {
  idle: 'نسخه برنامه',
  checking: 'در حال بررسی نسخه تازه',
  current: 'بوملک به‌روز است',
  error: 'بررسی یا نصب انجام نشد. دوباره تلاش کنید.',
  applying: 'در حال به‌روزرسانی بوملک',
};

export function PwaUpdateSection() {
  const update = useUpdate();
  if (!checkNow) return null;
  const ready = typeof update === 'function';
  return (
    <section id="app-version" aria-labelledby="pwa-version" className="card col" style={{ padding: 24, gap: 14 }}>
      <div className="rw" style={{ gap: 12, flexWrap: 'wrap' }}>
        <Icon name="spark" size="l" />
        <h2 id="pwa-version" className="t2 sp" aria-live="polite">{ready ? 'نسخه تازه آماده است' : labels[update]}</h2>
      </div>
      {ready && <span className="mute sm">ابتدا تغییراتتان را ذخیره کنید. بعد از نصب، برنامه دوباره باز می‌شود.</span>}
      <button type="button" className="btn btn-g" disabled={update === 'checking' || update === 'applying'} onClick={ready ? update : checkNow}>
        {ready ? 'نصب نسخه تازه' : 'بررسی به‌روزرسانی'}
      </button>
    </section>
  );
}
