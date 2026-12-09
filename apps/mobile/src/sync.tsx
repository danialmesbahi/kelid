import { useEffect, useRef, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { fetch as expoFetch } from 'expo/fetch';
import { SyncEngine, httpSyncApi, type SyncEnv, type SyncStatus } from '@kelid/core/client';
import { API_URL } from './auth/api';
import { useAuth } from './auth/AuthContext';
import { getSyncTarget, useStore } from './data';

export { syncText } from '@kelid/core/client';

// همان موتور وب و ویندوز. fetch خود Expo بدنهٔ جریانی دارد تا خبر زندهٔ سرور (تغییر روی دستگاه دیگر) برسد.
const api = API_URL ? httpSyncApi(API_URL, expoFetch as unknown as typeof fetch) : null;

/** گوشی: برنامه که دوباره جلو آمد یک دور همگام‌سازی؛ در پس‌زمینه هیچ کاری نمی‌شود. */
const appEnv: SyncEnv = {
  onWake(fn) {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && fn());
    return () => sub.remove();
  },
  active: () => AppState.currentState === 'active',
};

let engine: SyncEngine | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
let unwatch: (() => void) | null = null;

function setEngine(next: SyncEngine | null) {
  unwatch?.();
  engine?.stop();
  engine = next;
  unwatch = next ? next.onStatus(changed) : null;
  changed();
}

export function useSyncStatus(): SyncStatus | null {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    () => engine?.getStatus() ?? null,
  );
}

export function syncNow() {
  void engine?.run();
}

/** وقتی وارد حساب شده‌اید همگام‌سازی پشت صحنه کار می‌کند. چیزی نمایش نمی‌دهد. */
export function SyncRunner() {
  const { session, withToken } = useAuth();
  const store = useStore();
  const token = useRef(withToken);
  useEffect(() => {
    token.current = withToken;
  }, [withToken]);
  const office = session?.office.id;

  useEffect(() => {
    const target = getSyncTarget();
    if (!office || !target || !api) return;
    const e = new SyncEngine(target, api, (fn) => token.current(fn), office, appEnv);
    setEngine(e);
    e.start();
    return () => {
      if (engine === e) setEngine(null);
    };
  }, [office]);

  // دادهٔ نمونه مال حالت بی‌حساب است و هرگز فرستاده نمی‌شود.
  useEffect(() => {
    void store.hasSampleData().then((has) => {
      if (has) return store.clearSampleData();
    });
  }, [store]);
  return null;
}

/** عکس کاملی که روی این گوشی نیست، همین حالا از سرور؛ true = حالا هست. */
export function fetchFullPhoto(id: string): Promise<boolean> {
  return engine?.fetchFull(id) ?? Promise.resolve(false);
}
