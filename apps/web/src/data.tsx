import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { SyncTarget } from '@kelid/core/client';
import { CachedStore, SqlStore, seed, type KelidStore } from '@kelid/core';
import { API_URL } from './auth/api';
import { guardWrites } from './billing/readOnly';
import { openDriver } from './db/drivers';
import { Splash } from './layout/Splash';

export type StorageInfo = { persistent: boolean; where: 'desktop' | 'browser' | 'memory' | 'locked' };

export type { SyncTarget };

// SqlStore هم مثل درایور فقط یک بار ساخته می‌شود.
let opening: Promise<{ store: KelidStore; storage: StorageInfo }> | null = null;
let syncTarget: SyncTarget | null = null;

/** دیتابیس دستگاه برای همگام‌سازی، پس از باز شدن موفق. */
export function getSyncTarget(): SyncTarget | null {
  return syncTarget;
}

/**
 * دیتابیس را باز می‌کند. main.tsx آن را پیش از اولین رندر صدا می‌زند تا Worker و wasm
 * هم‌زمان با بالا آمدن React آماده شوند، نه بعد از آن.
 */
export function openStore(): Promise<{ store: KelidStore; storage: StorageInfo }> {
  // حتی اگر نشانی سرور هنگام ساخت تنظیم نشده باشد، نسخهٔ انتشار از دفتر خالی شروع می‌کند.
  const sample = import.meta.env.DEV && !API_URL ? seed : undefined;
  opening ??= (async () => {
    try {
      const { driver, persistent, where } = await openDriver();
      const sql = await SqlStore.open(driver, sample);
      const cached = new CachedStore(sql);
      // حافظهٔ موقت (مرورگر بی‌OPFS، یا تب دوم) هم همگام می‌شود: داده از سرور دفتر می‌آید و تغییرها همان لحظه می‌روند.
      // وگرنه کاربرِ واردشده دفتری خالی می‌دید و هر چه ثبت می‌کرد با بستن صفحه گم می‌شد.
      syncTarget = {
        store: sql,
        subscribe: (fn) => sql.subscribe(fn),
        refresh: () => {
          cached.dropAll();
          sql.notifyChanged();
        },
      };
      return { store: cached, storage: { persistent, where } };
    } catch (error) {
      opening = null;
      throw error;
    }
  })();
  return opening;
}

const StoreContext = createContext<{ store: KelidStore; storage: StorageInfo } | null>(null);

/**
 * دیتابیس را یک بار باز می‌کند؛ تا آماده شود صفحهٔ شروع بوملک نمایش داده می‌شود.
 * ویندوز: SQLite رمزگذاری‌شده. وب: SQLite روی حافظهٔ ماندگار مرورگر.
 */
export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ store: KelidStore; storage: StorageInfo } | { error: string }>();

  const failed = !!state && 'error' in state;
  useEffect(() => {
    if (failed) return;
    let cancelled = false;
    void openStore().then((s) => {
      // با حساب بوملک، بعد از پایان اشتراک فقط خواندن؛ بی سرور اشتراکی در کار نیست.
      if (!cancelled) setState(API_URL ? { ...s, store: guardWrites(s.store) } : s);
    }, () => {
      if (!cancelled) setState({ error: 'اطلاعات این دستگاه باز نشد. دوباره امتحان کنید.' });
    });
    return () => {
      cancelled = true;
    };
  }, [failed]);

  const slow = useSlow(!state);
  if (!state) return slow ? <Splash /> : null;
  if ('error' in state) return <Splash error={state.error} retry={() => setState(undefined)} />;
  return <StoreContext.Provider value={state}>{children}<ReadFailure /></StoreContext.Provider>;
}

export function useStore(): KelidStore {
  const s = useContext(StoreContext);
  if (!s) throw new Error('StoreProvider missing');
  return s.store;
}

export function useStorageInfo(): StorageInfo {
  const s = useContext(StoreContext);
  if (!s) throw new Error('StoreProvider missing');
  return s.storage;
}

/**
 * حافظهٔ نتیجهٔ کوئری‌ها: وقتی به صفحه‌ای برمی‌گردید، آخرین داده فوراً نمایش داده می‌شود
 * و در پس‌زمینه تازه می‌شود. پس برگشتن هیچ‌وقت لودینگ ندارد.
 * صفحه‌های اصلی از قبل «گرم» می‌شوند (prefetchQuery) تا اولین باز شدنشان هم بی‌مکث باشد.
 */
type Entry = { data: unknown; has: boolean; fn: (s: KelidStore) => Promise<unknown>; seq: number; warm: boolean; stale: boolean; listeners: Set<() => void> };
const entries = new Map<string, Entry>();
const watched = new WeakSet<KelidStore>();
const failedReads = new Set<Entry>();
const notices = new Set<() => void>();
function notify() {
  for (const fn of notices) fn();
}

export function clearQueries() {
  for (const e of entries.values()) e.seq++;
  entries.clear();
  failedReads.clear();
  notify();
}

function subscribeFailures(fn: () => void) {
  notices.add(fn);
  return () => { notices.delete(fn); };
}

function ReadFailure() {
  const store = useStore();
  const failed = useSyncExternalStore(subscribeFailures, () => failedReads.size > 0);
  if (!failed) return null;
  const retry = () => {
    for (const e of failedReads) if (e.listeners.size) refresh(store, e);
    failedReads.clear();
    notify();
  };
  return (
    <div className="toasts" role="alert">
      <div className="toast">
        <span className="sp sm">اطلاعات به‌روز نشد.</span>
        <button type="button" onClick={retry}>تلاش دوباره</button>
      </div>
    </div>
  );
}

/** اگر همهٔ بخش‌های نتیجه همان قبلی باشند، صفحه دوباره رندر نمی‌شود. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) || Array.isArray(b)) return false;
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => (a as Record<string, unknown>)[k] === (b as Record<string, unknown>)[k]);
}

function entryFor(key: string, fn: Entry['fn']): Entry {
  let e = entries.get(key);
  if (!e) {
    e = { data: undefined, has: false, fn, seq: 0, warm: false, stale: true, listeners: new Set() };
    entries.set(key, e);
  }
  return e;
}

function refresh(store: KelidStore, e: Entry) {
  const my = ++e.seq;
  e.stale = false;
  Promise.resolve().then(() => e.fn(store)).then(
    (d) => {
      // جواب کهنه‌تر از درخواست بعدی دور ریخته می‌شود
      if (my !== e.seq) return;
      if (failedReads.delete(e)) notify();
      if (e.has && same(e.data, d)) return;
      e.data = d;
      e.has = true;
      for (const l of e.listeners) l();
    },
    () => {
      if (my !== e.seq) return;
      e.stale = true;
      if (!e.listeners.size) return;
      failedReads.add(e);
      notify();
    },
  );
}

/** با هر تغییر داده، کوئری‌های روی صفحه و صفحه‌های گرم تازه می‌شوند؛ بقیه فقط کهنه علامت می‌خورند. */
function watch(store: KelidStore) {
  if (watched.has(store)) return;
  watched.add(store);
  store.subscribe(() => {
    for (const e of entries.values()) {
      if (e.listeners.size || e.warm) refresh(store, e);
      else e.stale = true;
    }
  });
}

/** دادهٔ یک صفحه را از قبل می‌خواند و همیشه تازه نگه می‌دارد. */
export function prefetchQuery(store: KelidStore, q: { key: string; fn: Entry['fn'] }) {
  watch(store);
  const e = entryFor(q.key, q.fn);
  e.warm = true;
  if (!e.has && e.seq === 0) refresh(store, e);
}

/** نتیجهٔ ذخیره‌شدهٔ یک کوئری، بدون خواندن دیتابیس؛ برای ساختن جانشین فوری (placeholder). */
export function peekQuery<T>(key: string): T | undefined {
  return entries.get(key)?.data as T | undefined;
}

/**
 * `placeholder` اگر باشد و هنوز نتیجه‌ای نیامده، همان لحظه از دادهٔ موجود ساخته می‌شود؛ مثلاً پرونده از
 * فهرست فایل‌ها. اولین رندر صفحه کامل است و انتقال عکس (view transition) مقصدش را پیدا می‌کند.
 */
export function useQuery<T>(key: string, fn: (s: KelidStore) => Promise<T>, placeholder?: () => T | undefined): T | undefined {
  const store = useStore();
  const e = entryFor(key, fn);
  e.fn = fn;
  // has دست نمی‌خورد تا جواب واقعی دیتابیس حتماً جایگزینش شود
  if (e.data === undefined && placeholder) e.data = placeholder();
  const subscribe = useCallback(
    (cb: () => void) => {
      watch(store);
      // ورودی در همین رندر ساخته شده است
      const cur = entries.get(key)!;
      cur.listeners.add(cb);
      if (cur.stale) refresh(store, cur);
      return () => {
        cur.listeners.delete(cb);
        if (!cur.listeners.size && failedReads.delete(cur)) notify();
      };
    },
    [store, key],
  );
  const get = () => entries.get(key)?.data as T | undefined;
  return useSyncExternalStore(subscribe, get, get);
}

/** true فقط اگر `pending` بیشتر از `ms` طول بکشد؛ تا اسکلت لودینگ برای کارهای سریع چشمک نزند. */
export function useSlow(pending: boolean, ms = 120): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!pending) {
      setSlow(false);
      return;
    }
    const t = setTimeout(() => setSlow(true), ms);
    return () => clearTimeout(t);
  }, [pending, ms]);
  return slow;
}
