export const SYNC_KINDS = ['listing', 'client', 'visit', 'todo', 'deal', 'photo', 'folder'] as const;
export type SyncKind = (typeof SYNC_KINDS)[number];

/** یک تغییر محلی برای فرستادن؛ fields فقط فیلدهای عوض‌شده‌اند (حذف = { deleted: true }). */
export interface OutgoingChange {
  seq: number;
  kind: SyncKind;
  id: string;
  fields: Record<string, unknown>;
  hlc: string;
}

/** وضعیت کامل ادغام‌شدهٔ یک رکورد که از سرور آمده. */
export interface IncomingEntity {
  kind: SyncKind;
  id: string;
  fields: Record<string, unknown>;
}

/** آنچه موتور همگام‌سازی از دیتابیس محلی لازم دارد (SqlStore). */
export interface Syncable {
  syncInfo(): Promise<{ office: string | null; cursor: string; pending: number }>;
  /** تغییرهای صف به ترتیب؛ lastSeq شامل ردیف‌های ردشده (دادهٔ نمونه) هم هست تا بعد از تأیید پاک شوند. */
  pendingChanges(limit: number): Promise<{ changes: OutgoingChange[]; lastSeq: number }>;
  ackChanges(upToSeq: number): Promise<void>;
  /** وضعیت سرور را در یک تراکنش اعمال می‌کند؛ فیلدهایی که هنوز در صف ارسال‌اند دست نمی‌خورند. نشانگر هم در همان تراکنش جلو می‌رود. */
  applyRemote(entities: IncomingEntity[], cursor: string, hlc: string | null, opts?: { quiet?: boolean }): Promise<void>;
  /** این دیتابیس از این به بعد مال همین دفتر است؛ دادهٔ یک دفتر هرگز به دفتر دیگری فرستاده نمی‌شود. */
  bindOffice(officeId: string): Promise<void>;
  /** خبر دادن به صفحه‌ها بعد از چند applyRemote آرام. */
  notifyChanged(): void;
  /** عکس‌هایی که بایتشان هنوز به سرور نرفته (عکس‌های دادهٔ نمونه هرگز). */
  hasPendingUploads(): Promise<boolean>;
  photosToUpload(limit: number): Promise<PhotoBlob[]>;
  markPhotosUploaded(ids: string[]): Promise<void>;
  /** عکس‌هایی که مشخصاتشان از سرور آمده و هنوز بندانگشتی هم ندارند. */
  photosToDownload(limit: number): Promise<string[]>;
  /** بندانگشتی رسید: عکس از این لحظه در فهرست‌ها دیده و شمرده می‌شود. */
  savePhotoThumb(id: string, thumb: Uint8Array): Promise<void>;
  /** عکس‌هایی که بندانگشتی‌شان هست و عکس کاملشان هنوز نه. */
  fullPhotosToDownload(limit: number): Promise<string[]>;
  savePhotoFull(id: string, mime: string, bytes: Uint8Array): Promise<void>;
  /** همهٔ دادهٔ دفتر از این دستگاه پاک می‌شود (ورود دفتر دیگر، یا خروج روی کامپیوتر مشترک). */
  resetLocalData(onlyIfSyncedOffice?: string): Promise<void>;
  /**
   * اجازهٔ دیدن شمارهٔ مالک‌ها که سرور با هر pull می‌گوید. گرفته شد ⇒ شماره‌های روی این دستگاه پاک می‌شوند.
   * داده شد ⇒ نشانگر دریافت صفر می‌شود و true برمی‌گردد تا همه چیز، این بار با شماره‌ها، دوباره گرفته شود.
   */
  setOwnerPhoneAccess(visible: boolean): Promise<boolean>;
}

/** بایت‌های یک عکس، جدا از مشخصاتش که با بقیهٔ تغییرها می‌رود. */
export interface PhotoBlob {
  id: string;
  mime: string;
  bytes: Uint8Array;
  thumb: Uint8Array;
}
