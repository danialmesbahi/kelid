import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { CachedStore, SqlStore, seed, type KelidStore } from '@kelid/core';
import type { SyncTarget } from '@kelid/core/client';
import { API_URL } from './auth/api';
import { openDriver } from './db';

// همان لایهٔ دادهٔ وب (apps/web/src/data.tsx).
let opening: Promise<KelidStore> | null = null;
let syncTarget: SyncTarget | null = null;

/** دیتابیس گوشی برای موتور همگام‌سازی. */
export function getSyncTarget(): SyncTarget | null {
  return syncTarget;
}

export function openStore(): Promise<KelidStore> {
  opening ??= (async () => {
    const driver = await openDriver();
    // بدون سرور، مثل وب، بار اول دادهٔ نمونه ریخته می‌شود تا برنامه خالی نباشد؛ با حساب بوملک فقط دادهٔ واقعی دفتر.
    const sql = await SqlStore.open(driver, API_URL ? undefined : seed);
    const cached = new CachedStore(sql);
    syncTarget = {
      store: sql,
      subscribe: (fn) => sql.subscribe(fn),
      refresh: () => {
        cached.dropAll();
        sql.notifyChanged();
      },
    };
    return cached;
  })();
  return opening;
}

const StoreContext = createContext<KelidStore | null>(null);

export function StoreProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const [store, setStore] = useState<KelidStore>();
  useEffect(() => {
    let cancelled = false;
    openStore().then(
      (s) => !cancelled && setStore(s),
      (err) => console.error(err),
    );
    return () => {
      cancelled = true;
    };
  }, []);
  if (!store) return fallback;
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): KelidStore {
  const s = useContext(StoreContext);
  if (!s) throw new Error('StoreProvider missing');
  return s;
}

/**
 * حافظهٔ نتیجهٔ کوئری‌ها: برگشتن به صفحه آخرین داده را فوراً نشان می‌دهد و در پس‌زمینه تازه می‌کند.
 */
type Entry = { data: unknown; has: boolean; fn: (s: KelidStore) => Promise<unknown>; seq: number; stale: boolean; listeners: Set<() => void> };
const entries = new Map<string, Entry>();
const watched = new WeakSet<KelidStore>();

function refresh(store: KelidStore, key: string, e: Entry) {
  const my = ++e.seq;
  e.stale = false;
  e.fn(store).then(
    (d) => {
      if (my !== e.seq) return;
      e.data = d;
      e.has = true;
      for (const l of e.listeners) l();
    },
    (err) => console.error(key, err),
  );
}

function watch(store: KelidStore) {
  if (watched.has(store)) return;
  watched.add(store);
  store.subscribe(() => {
    for (const [key, e] of entries) {
      if (e.listeners.size) refresh(store, key, e);
      else e.stale = true;
    }
  });
}

export function useQuery<T>(key: string, fn: (s: KelidStore) => Promise<T>): T | undefined {
  const store = useStore();
  let e = entries.get(key);
  if (!e) {
    e = { data: undefined, has: false, fn, seq: 0, stale: true, listeners: new Set() };
    entries.set(key, e);
  }
  e.fn = fn;
  const subscribe = useCallback(
    (cb: () => void) => {
      watch(store);
      const cur = entries.get(key)!;
      cur.listeners.add(cb);
      if (cur.stale) refresh(store, key, cur);
      return () => {
        cur.listeners.delete(cb);
      };
    },
    [store, key],
  );
  const get = () => entries.get(key)?.data as T | undefined;
  return useSyncExternalStore(subscribe, get, get);
}
