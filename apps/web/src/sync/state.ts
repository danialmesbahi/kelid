import { useSyncExternalStore } from 'react';
import { getSyncTarget, type SyncTarget } from '../data';
import { syncApiFromEnv } from './api';
import { SyncEngine, type SyncStatus } from './engine';

// موتور جاری؛ بیرون از React تا نوار کناری و تنظیمات بی‌واسطه وضعیت را بخوانند.
let engine: SyncEngine | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
let unwatch: (() => void) | null = null;
const billingSubs = new Set<() => void>();

function setEngine(next: SyncEngine | null) {
  unwatch?.();
  engine?.stop();
  engine = next;
  if (next) {
    const a = next.onStatus(changed);
    const b = next.onBilling(() => billingSubs.forEach((f) => f()));
    unwatch = () => (a(), b());
  } else unwatch = null;
  changed();
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
const read = () => engine?.getStatus() ?? null;

/** موتور تازه برای این دفتر؛ تابع برگشتی آن را خاموش می‌کند. */
export function startSync(target: SyncTarget, withToken: <T>(fn: (token: string) => Promise<T>) => Promise<T>, office: string): (() => void) | undefined {
  const api = syncApiFromEnv(office);
  if (!api) return;
  const e = new SyncEngine(target, api, withToken, office);
  setEngine(e);
  e.start();
  return () => {
    if (engine === e) setEngine(null);
  };
}

/** خبر زندهٔ سرور که اشتراک این دفتر عوض شد. */
export function onLiveBilling(fn: () => void): () => void {
  billingSubs.add(fn);
  return () => void billingSubs.delete(fn);
}

/** null یعنی همگام‌سازی روشن نیست (بدون سرور، بدون ورود، یا حافظهٔ موقت). */
export function useSyncStatus(): SyncStatus | null {
  return useSyncExternalStore(subscribe, read, read);
}

// A memory-only tab has no durable outbox. Wait for acknowledgement before
// reporting success, but leave the engine running if the connection is slow.
export async function flushTemporaryWrites(): Promise<boolean> {
  const active = engine;
  const target = getSyncTarget();
  if (!active || !target) return false;
  const flush = async () => {
    await active.run();
    // A cycle already in progress can have passed the upload step.
    if (active === engine && active.getStatus().phase === 'idle' && (await target.store.syncInfo()).pending) {
      await active.run();
    }
  };
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([flush(), new Promise<void>(resolve => { timeout = setTimeout(resolve, 5000); })]);
    return active === engine && (await target.store.syncInfo()).pending === 0;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

export function syncNow() {
  void engine?.run();
}

/** عکس کاملی که روی این دستگاه نیست، همین حالا از سرور؛ true = حالا هست. بی همگام‌سازی همیشه false. */
export function fetchFullPhoto(id: string): Promise<boolean> {
  return engine?.fetchFull(id) ?? Promise.resolve(false);
}

// متن وضعیت در هستهٔ مشترک است تا اپ گوشی هم همین را بگوید.
export { syncText } from '@kelid/core/client';

export const toneColor = { ok: 'var(--ok)', busy: 'var(--pri)', warn: 'var(--warn)', bad: 'var(--bad)' } as const;
