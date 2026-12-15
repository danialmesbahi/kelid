import type { Syncable } from '../sync';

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
