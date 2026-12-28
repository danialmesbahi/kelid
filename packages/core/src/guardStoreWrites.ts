import type { KelidStore } from './store';
import type { ListingFolder } from './model';
import { folderLimit, isFileOnly, type LicenseInfo } from './plans';

/** نوشتنی که به خاطر پایان اشتراک انجام نشد؛ صفحه‌ها لازم نیست کاری بکنند، پیامش را ReadOnlyToast می‌دهد. */
export class ReadOnlyError extends Error {
  constructor(readonly fileLimit?: number, readonly folders?: number, readonly proOnly = false) {
    super('read-only');
  }
}

// هر متد تازهٔ نوشتن در KelidStore باید این‌جا هم بیاید. پاک کردن دادهٔ نمونه و ساختن دوبارهٔ بندانگشتی‌ها نیستند: فقط روی همین دستگاه‌اند.
const WRITES: ReadonlySet<PropertyKey> = new Set<keyof KelidStore>([
  'addListing',
  'addListings',
  'updateListing',
  'archiveListing',
  'restoreListing',
  'addClient',
  'updateClient',
  'archiveClient',
  'restoreClient',
  'addVisit',
  'updateVisit',
  'saveFolder',
  'deleteFolder',
  'addTodo',
  'setTodoDone',
  'deleteTodo',
  'restoreTodo',
  'addPhotos',
  'reorderPhotos',
  'deletePhoto',
  'restorePhoto',
  'addDeal',
  'updateDeal',
  'archiveDeal',
  'restoreDeal',
]);

/**
 * لایهٔ داده بعد از پایان اشتراک فقط می‌خواند. خواندن‌ها دست نمی‌خورند و همگام‌سازی (که مستقیم با SqlStore کار می‌کند)
 * دادهٔ همکاران را همچنان می‌آورد.
 */
export function guardStoreWrites<T extends KelidStore>(
  store: T,
  currentLicense: () => LicenseInfo | null,
  blocked?: (fileLimit?: number, folders?: number) => void,
): T {
  // هر متد یک بار ساخته می‌شود تا شناسه‌اش ثابت بماند (وابستگی hookها).
  let queue = Promise.resolve();
  const made = new Map<PropertyKey, unknown>();
  return new Proxy(store, {
    get(target, key) {
      const v = Reflect.get(target, key, target) as unknown;
      if (typeof v !== 'function') return v;
      let out = made.get(key);
      if (!out) {
        const fn = v as (...a: unknown[]) => unknown;
        out = WRITES.has(key)
          ? (...args: unknown[]) => {
              const license = currentLicense();
              if (license?.readOnly || (isFileOnly(license) && /(?:Deal|Visit|Todo)$/.test(String(key)))) {
                blocked?.();
                return Promise.reject(new ReadOnlyError(undefined, undefined, !license?.readOnly));
              }
              const folders = folderLimit(license);
              if (key === 'saveFolder' && folders) {
                const folder = args[0] as ListingFolder;
                const job = queue.then(async () => {
                  const existing = (await target.listFolders()).filter(f => f.createdBy === folder.createdBy);
                  if (existing.length >= folders && !existing.some(f => f.id === folder.id)) {
                    blocked?.(undefined, folders);
                    throw new ReadOnlyError(undefined, folders);
                  }
                  return fn.apply(target, args);
                });
                queue = job.then(() => undefined, () => undefined);
                return job;
              }
              const limit = license?.fileLimit ?? license?.freeLimits?.files;
              if (!license || !limit || (key !== 'addListing' && key !== 'addListings')) return fn.apply(target, args);
              const count = key === 'addListings' && Array.isArray(args[0]) ? args[0].length : 1;
              // Keep the count and write together even for two quick saves in this tab.
              const job = queue.then(async () => {
                const registered = Math.max(await target.registeredFiles(), license.used?.files ?? 0);
                if (registered + count > limit) {
                  blocked?.(limit);
                  throw new ReadOnlyError(limit);
                }
                return fn.apply(target, args);
              });
              queue = job.then(() => undefined, () => undefined);
              return job;
            }
          : fn.bind(target);
        made.set(key, out);
      }
      return out;
    },
  });
}
