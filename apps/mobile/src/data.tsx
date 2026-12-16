import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { View } from 'react-native';
import { showMessage } from './messages';
import { CachedStore, SqlStore, seed, type KelidStore } from '@kelid/core';
import { prepareOffice, type OfficeState, type SyncTarget } from '@kelid/core/client';
import { useAuth } from './auth/AuthContext';
import { API_URL } from './auth/api';
import { openDriver } from './db';
import { Button, T } from './ui';
import { useColors } from './theme';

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
    // داده نمونه فقط برای توسعه یا نسخه آزمایشی آفلاین است.
    const demo = !API_URL && (__DEV__ || process.env.EXPO_PUBLIC_KELID_OFFLINE_PREVIEW === '1');
    const sql = await SqlStore.open(driver, demo ? seed : undefined);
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
  })().catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

const StoreContext = createContext<KelidStore | null>(null);

export function StoreProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const c = useColors();
  const { session, signOut } = useAuth();
  const office = session?.office.id;
  const [other, setOther] = useState<Extract<OfficeState, { state: 'other' }>>();
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [store, setStore] = useState<KelidStore>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (failed) return;
    let cancelled = false;
    const load = async () => {
      const opened = await openStore();
      if (cancelled) return;
      if (API_URL) {
        if (!office || !syncTarget) throw new Error('دفتر مشخص نیست');
        const result = await prepareOffice(syncTarget.store, office);
        if (cancelled) return;
        if (result.state === 'other') return setOther(result);
      }
      setStore(opened);
    };
    void load().catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
    };
  }, [failed, office, round]);

  if (other) {
    const pending = !!other.pending || other.photos;
    const clear = () => showMessage('تعویض دفتر', 'نسخه محلی اطلاعات دفتر قبلی از این دستگاه پاک می‌شود. ادامه می‌دهید؟', [
      { text: 'انصراف', style: 'cancel' },
      { text: 'پاک کردن و ادامه', style: 'destructive', onPress: async () => {
        if (!syncTarget || busy) return;
        setBusy(true);
        try {
          await syncTarget.store.resetLocalData(other.previous);
          entries.clear();
          syncTarget.refresh();
          setOther(undefined);
          setRound((n) => n + 1);
        } finally {
          setBusy(false);
        }
      } },
    ]);
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center', gap: 16, padding: 24 }}>
        <T w="bold">این دستگاه اطلاعات دفتر دیگری را دارد.</T>
        <T>{pending ? 'تغییرات یا عکس‌هایی هنوز ارسال نشده‌اند. برای همگام‌سازی، ابتدا به حساب دفتر قبلی برگردید.' : 'برای ادامه در دفتر جدید باید نسخه محلی دفتر قبلی از این دستگاه پاک شود.'}</T>
        <Button title="خروج از حساب" disabled={busy} onPress={() => void signOut()} />
        {!pending && <Button title="تعویض دفتر" disabled={busy} kind="ghost" onPress={clear} />}
      </View>
    );
  }
  if (failed) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center', alignItems: 'center', gap: 16, padding: 24 }}>
        <T w="bold">اطلاعات روی این دستگاه باز نشد.</T>
        <Button title="تلاش دوباره" onPress={() => setFailed(false)} />
      </View>
    );
  }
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

let retryVisible = false;

function refresh(store: KelidStore, e: Entry) {
  const my = ++e.seq;
  e.stale = false;
  Promise.resolve().then(() => e.fn(store)).then(
    (d) => {
      if (my !== e.seq) return;
      e.data = d;
      e.has = true;
      for (const l of e.listeners) l();
    },
    () => {
      if (my !== e.seq) return;
      e.stale = true;
      if (!e.listeners.size || retryVisible) return;
      // چند خواندن هم‌زمان فقط یک پیام دارند و آخرین نتیجهٔ سالم روی صفحه می‌ماند.
      retryVisible = true;
      showMessage('اطلاعات به‌روز نشد', 'دریافت اطلاعات از حافظه دستگاه انجام نشد.', [
        { text: 'فعلاً نه', style: 'cancel', onPress: () => { retryVisible = false; } },
        { text: 'تلاش دوباره', onPress: () => {
          retryVisible = false;
          for (const entry of entries.values()) if (entry.stale && entry.listeners.size) refresh(store, entry);
        } },
      ]);
    },
  );
}

function watch(store: KelidStore) {
  if (watched.has(store)) return;
  watched.add(store);
  store.subscribe(() => {
    for (const e of entries.values()) {
      if (e.listeners.size) refresh(store, e);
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
      if (cur.stale) refresh(store, cur);
      return () => {
        cur.listeners.delete(cb);
      };
    },
    [store, key],
  );
  const get = () => entries.get(key)?.data as T | undefined;
  return useSyncExternalStore(subscribe, get, get);
}
