import { getRandomValues, randomUUID } from 'expo-crypto';

// هستهٔ مشترک (شناسه‌ها و ساعت همگام‌سازی) crypto مرورگر را می‌خواهد؛ Hermes آن را ندارد.
const g = globalThis as { crypto?: Partial<Crypto> };
g.crypto ??= {};
g.crypto.getRandomValues ??= getRandomValues as Crypto['getRandomValues'];
g.crypto.randomUUID ??= randomUUID as Crypto['randomUUID'];
