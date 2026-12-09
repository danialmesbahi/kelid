import { getRandomValues, randomUUID } from 'expo-crypto';

// هستهٔ مشترک (شناسه‌ها و ساعت همگام‌سازی) crypto مرورگر را می‌خواهد؛ Hermes آن را ندارد.
const g = globalThis as { crypto?: Partial<Crypto> };
g.crypto ??= {};
g.crypto.getRandomValues ??= getRandomValues as Crypto['getRandomValues'];
g.crypto.randomUUID ??= randomUUID as Crypto['randomUUID'];

// درخواست‌های سرور با AbortSignal.timeout مهلت می‌گیرند؛ Hermes شاید نداشته باشد.
if (typeof AbortSignal.timeout !== 'function') {
  AbortSignal.timeout = (ms: number) => {
    const c = new AbortController();
    setTimeout(() => c.abort(new Error('timeout')), ms);
    return c.signal;
  };
}
