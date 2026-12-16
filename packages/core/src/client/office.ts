import type { Syncable } from '../sync';
import type { SyncTarget } from './syncEngine';

export type OfficeState = { state: 'ok' } | { state: 'other'; previous: string; pending: number; photos: boolean };

// پیش از نمایش داده حتی در حالت آفلاین دفتر را ثبت می‌کنیم. bindOffice دفتر قبلی را عوض نمی‌کند.
export async function prepareOffice(store: Syncable, office: string): Promise<OfficeState> {
  if (!office) throw new Error('دفتر مشخص نیست');
  await store.bindOffice(office);
  const info = await store.syncInfo();
  if (!info.office) throw new Error('دفتر مشخص نیست');
  if (info.office === office) return { state: 'ok' };
  // ممکن است مشخصات عکس رفته باشد و خود فایل هنوز منتظر ارسال باشد.
  return { state: 'other', previous: info.office, pending: info.pending, photos: await store.hasPendingUploads() };
}

/** پیش از باز کردن پنل، فقط نسخه محلی دفتری را که کامل فرستاده شده کنار می‌گذاریم. */
export async function openOffice(
  target: SyncTarget,
  office: string,
  active: () => boolean,
  clearQueries: () => void,
): Promise<OfficeState | null> {
  const { store } = target;
  const initial = await prepareOffice(store, office);
  if (!active()) return null;
  if (initial.state === 'ok' || initial.pending !== 0 || initial.photos) return initial;

  try {
    // شناسه دفتر و هر دو صف هنگام اجرا در صف نوشتن هم بررسی می‌شوند.
    await store.resetLocalData(initial.previous);
  } catch (error) {
    // ممکن است بین بررسی اول و اجرای درخواست، تغییر تازه‌ای ثبت شده باشد.
    if (!active()) return null;
    const current = await store.syncInfo();
    if (current.office === initial.previous) {
      const photos = await store.hasPendingUploads();
      if (current.pending || photos) return { state: 'other', previous: initial.previous, pending: current.pending, photos };
    }
    throw error;
  }
  clearQueries();
  target.refresh();
  if (!active()) return null;
  const result = await prepareOffice(store, office);
  if (result.state !== 'ok') throw new Error('تعویض دفتر انجام نشد');
  return result;
}
