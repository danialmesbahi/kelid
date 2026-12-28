import { guardStoreWrites, ReadOnlyError, type KelidStore } from '@kelid/core';
import { currentLicense } from './license';

export { ReadOnlyError };

let blocked: ((fileLimit?: number, folders?: number) => void) | null = null;

/** کسی که به کاربر می‌گوید چرا ذخیره نشد (یک اعلان با «تمدید»). */
export function onBlockedWrite(fn: ((fileLimit?: number, folders?: number) => void) | null): void {
  blocked = fn;
}

if (typeof addEventListener === 'function') {
  // نوشتنِ بسته‌شده خطای برنامه نیست؛ در کنسول هم خطا حساب نمی‌شود.
  addEventListener('unhandledrejection', (e: PromiseRejectionEvent) => {
    if (e.reason instanceof ReadOnlyError) e.preventDefault();
  });
}

export function guardWrites<T extends KelidStore>(store: T): T {
  return guardStoreWrites(store, currentLicense, (limit, folders) => blocked?.(limit, folders));
}
