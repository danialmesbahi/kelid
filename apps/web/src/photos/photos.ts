import { useCallback, useEffect, useState } from 'react';
import { toFaDigits, type CoverThumbs, type KelidStore, type NewPhoto } from '@kelid/core';
import { useQuery, useStore } from '../data';
import { coverThumbsQuery } from '../queries';
import { useToast } from '../layout/Toasts';
import { fetchFullPhoto } from '../sync/state';
import { isVideoFile, prepareVideo, VIDEO_MAX_MB, VideoError } from './video';

type WorkerReply =
  | { id: number; ok: true; thumbOnly?: false; mime: string; width: number; height: number; bytes: ArrayBuffer; thumb: ArrayBuffer }
  | { id: number; ok: true; thumbOnly: true; thumb: ArrayBuffer }
  | { id: number; ok: false; error: string };

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, (r: WorkerReply) => void>();

/** اگر Worker از کار بیفتد، همهٔ درخواست‌های منتظر رد می‌شوند تا بارگذاری گیر نکند؛ دفعهٔ بعد Worker تازه ساخته می‌شود. */
function failAll(error: string) {
  for (const [id, done] of pending) done({ id, ok: false, error });
  pending.clear();
  worker?.terminate();
  worker = null;
}

function resizeWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./resize.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<WorkerReply>) => {
      pending.get(e.data.id)?.(e.data);
      pending.delete(e.data.id);
    };
    worker.onerror = (e) => {
      e.preventDefault();
      failAll(e.message || 'resize worker failed');
    };
    worker.onmessageerror = () => failAll('resize worker message error');
  }
  return worker;
}

/** همان کار Worker روی رشتهٔ اصلی؛ فقط برای مرورگرهای قدیمی بدون OffscreenCanvas. */
async function resizeOnMainThread(file: Blob): Promise<NewPhoto> {
  const bitmap = await createImageBitmap(file);
  const encode = async (max: number, quality: number) => {
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', quality));
    if (!blob) throw new Error('encode failed');
    return { blob, w: canvas.width, h: canvas.height };
  };
  const full = await encode(1600, 0.8);
  // همان پله‌های Worker تا بندانگشتی از سقف ۲۵۶ کیلوبایتی سرور رد نشود.
  let thumb = await encode(800, 0.75);
  for (const [max, q] of [[800, 0.55], [560, 0.55], [400, 0.5]] as const) {
    if (thumb.blob.size <= 240_000) break;
    thumb = await encode(max, q);
  }
  bitmap.close();
  return { mime: full.blob.type, width: full.w, height: full.h, bytes: new Uint8Array(await full.blob.arrayBuffer()), thumb: new Uint8Array(await thumb.blob.arrayBuffer()) };
}

export function resizePhoto(file: Blob): Promise<NewPhoto> {
  if (typeof OffscreenCanvas === 'undefined') return resizeOnMainThread(file);
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, (r) => {
      if (r.ok && !r.thumbOnly) resolve({ mime: r.mime, width: r.width, height: r.height, bytes: new Uint8Array(r.bytes), thumb: new Uint8Array(r.thumb) });
      else reject(new Error(r.ok ? 'unexpected reply' : r.error));
    });
    resizeWorker().postMessage({ id, file });
  });
}

/** فقط بندانگشتی، از روی عکس کاملی که ذخیره شده؛ فقط در Worker (مرورگرهای قدیمی بندانگشتی قبلی را نگه می‌دارند). */
export function makeThumb(bytes: Uint8Array, mime: string): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, (r) => {
      if (r.ok && r.thumbOnly) resolve(new Uint8Array(r.thumb));
      else reject(new Error(r.ok ? 'unexpected reply' : r.error));
    });
    resizeWorker().postMessage({ id, file: new Blob([bytes as BlobPart], { type: mime }), thumbOnly: true });
  });
}

/**
 * آدرس موقت (blob:) برای نمایش عکس. بایت‌های هر عکس عوض نمی‌شوند، پس آدرس با شناسهٔ عکس
 * نگه داشته می‌شود تا با هر تغییر داده تصویرها دوباره بارگذاری نشوند و چشمک نزنند.
 * استثنا: بندانگشتی قدیمی یک بار با نسخهٔ واضح‌تر عوض می‌شود؛ برای همین یک اثر انگشت سبک از بایت‌ها هم سنجیده می‌شود.
 * عکس‌های کامل حجیم‌اند؛ فقط آخرین‌ها نگه داشته می‌شوند.
 */
type CachedUrl = { url: string; mark: string };

/** طول و چند بایت پراکنده؛ مقایسهٔ کامل صدها بندانگشتی در هر نقاشی سنگین است و دو بندانگشتی متفاوت با همهٔ این‌ها برابر نمی‌شوند. */
function mark(bytes: Uint8Array): string {
  const n = bytes.byteLength;
  let h = n;
  for (let i = 0; i < 64 && n; i++) h = (Math.imul(h, 31) + bytes[Math.floor(((i + 0.5) * n) / 64)]!) | 0;
  return `${n}:${h}`;
}
const thumbUrls = new Map<string, CachedUrl>();
const fullUrls = new Map<string, CachedUrl>();
const FULL_KEEP = 40;
// تصویرهای کوچک سبک‌اند ولی با صدها فایل باز هم حافظه را پر می‌کنند.
const THUMB_KEEP = 400;

export function photoUrl(photoId: string, kind: 'thumb' | 'full', bytes: Uint8Array, mime: string): string {
  const cache = kind === 'thumb' ? thumbUrls : fullUrls;
  const hit = cache.get(photoId);
  const m = mark(bytes);
  // جدیدترین استفاده به ته صف می‌رود
  cache.delete(photoId);
  let url: string;
  if (hit && hit.mark === m) {
    url = hit.url;
  } else {
    if (hit) URL.revokeObjectURL(hit.url);
    // بندانگشتی ویدیو تصویر است، نه ویدیو
    url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: kind === 'thumb' && mime.startsWith('video/') ? 'image/webp' : mime }));
  }
  cache.set(photoId, { url, mark: m });
  if (cache.size > (kind === 'thumb' ? THUMB_KEEP : FULL_KEEP)) {
    const [oldId, old] = cache.entries().next().value as [string, CachedUrl];
    cache.delete(oldId);
    URL.revokeObjectURL(old.url);
  }
  return url;
}

/** آدرس‌های موقت عکس حذف‌شده آزاد می‌شوند؛ اگر برگردانده شود، دوباره ساخته می‌شوند. */
export function forgetPhotoUrls(photoId: string) {
  for (const cache of [thumbUrls, fullUrls]) {
    const hit = cache.get(photoId);
    if (hit) URL.revokeObjectURL(hit.url);
    cache.delete(photoId);
  }
}

/**
 * آدرس عکس با کیفیت کامل. عمداً از useQuery استفاده نمی‌شود چون حافظهٔ آن هیچ‌وقت خالی نمی‌شود؛
 * اینجا فقط آدرس‌های اخیر نگه داشته می‌شوند.
 */
export function useFullPhotoUrl(photoId: string | undefined): string | undefined {
  const store = useStore();
  const [url, setUrl] = useState(() => (photoId ? fullUrls.get(photoId)?.url : undefined));
  useEffect(() => {
    if (!photoId) {
      setUrl(undefined);
      return;
    }
    const hit = fullUrls.get(photoId)?.url;
    setUrl(hit);
    if (hit) return;
    let alive = true;
    void loadFull(store, photoId).then((u) => {
      if (alive && u) setUrl(u);
    });
    return () => {
      alive = false;
    };
  }, [store, photoId]);
  return url;
}

/** عکس بعدی را از قبل آماده می‌کند تا ورق زدن مکث نداشته باشد. */
export function prefetchFullPhoto(store: KelidStore, photoId: string | undefined) {
  if (!photoId || fullUrls.has(photoId)) return;
  void loadFull(store, photoId);
}

/** از دیتابیس محلی؛ اگر فقط بندانگشتی از دستگاه دیگر رسیده، عکس کامل همان لحظه از سرور. */
async function loadFull(store: KelidStore, photoId: string): Promise<string | undefined> {
  try {
    const p = (await store.getPhoto(photoId)) ?? ((await fetchFullPhoto(photoId)) ? await store.getPhoto(photoId) : undefined);
    return p && photoUrl(photoId, 'full', p.bytes, p.mime);
  } catch {
    // اگر نسخهٔ کامل نرسید، بندانگشتی روی صفحه می‌ماند.
    return undefined;
  }
}

/** تصویر کوچک کاور همهٔ فایل‌ها؛ برای فهرست‌ها و کارت‌ها. */
export function useCoverThumbs(): CoverThumbs {
  return useQuery(coverThumbsQuery.key, coverThumbsQuery.fn) ?? {};
}

export function coverUrl(thumbs: CoverThumbs, listingId: string): string | undefined {
  const t = thumbs[listingId];
  return t ? photoUrl(t.photoId, 'thumb', t.thumb, t.mime) : undefined;
}

export const isImage = (f: File) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(f.name);
/** عکس یا ویدیوی ملک */
export const isMedia = (f: File) => isImage(f) || isVideoFile(f);

type SaveResult = { photos: number; videos: number; failed: number; long: number; heavy: number };

/**
 * ذخیرهٔ عکس و ویدیوهای یک فایل: عکس‌ها در Worker کوچک و چندتایی ذخیره می‌شوند، هر ویدیو جدا
 * (سنگین است و سبک کردنش به اندازهٔ طول خودش وقت می‌برد). onStep بعد از هر فایل و در میانهٔ آماده شدن هر ویدیو
 * صدا زده می‌شود؛ done کسری است (۱٫۴ یعنی فایل دوم ۴۰٪ آماده است) و video یعنی فایل در حال آماده شدن ویدیوست.
 */
async function saveMedia(store: KelidStore, listingId: string, files: File[], onStep?: (done: number, video: boolean) => void): Promise<SaveResult> {
  const r: SaveResult = { photos: 0, videos: 0, failed: 0, long: 0, heavy: 0 };
  let batch: NewPhoto[] = [];
  const flush = async () => {
    if (batch.length) await store.addPhotos(listingId, batch);
    batch = [];
  };
  for (const [i, file] of files.entries()) {
    try {
      if (isVideoFile(file)) {
        await flush();
        onStep?.(i, true);
        await store.addPhotos(listingId, [await prepareVideo(file, (f) => onStep?.(i + f, true))]);
        r.videos++;
      } else {
        batch.push(await resizePhoto(file));
        r.photos++;
      }
    } catch (e) {
      if (e instanceof VideoError && e.problem === 'long') r.long++;
      else if (e instanceof VideoError && e.problem === 'heavy') r.heavy++;
      else r.failed++;
    }
    if (batch.length === 4) await flush();
    onStep?.(i + 1, !!files[i + 1] && isVideoFile(files[i + 1]!));
  }
  await flush();
  return r;
}

/** «۳ عکس و ۱ ویدیو اضافه شد» و پیام فایل‌هایی که ذخیره نشدند. */
function saveToasts(r: SaveResult, again: string): string[] {
  const added = [r.photos && `${toFaDigits(r.photos)} عکس`, r.videos && `${toFaDigits(r.videos)} ویدیو`].filter(Boolean).join(' و ');
  return [
    added && `${added} اضافه شد`,
    r.long && `${toFaDigits(r.long)} ویدیو بیشتر از ۲ دقیقه بود و اضافه نشد`,
    r.heavy && `${toFaDigits(r.heavy)} ویدیو بیشتر از ${toFaDigits(VIDEO_MAX_MB)} مگابایت بود و اضافه نشد`,
    r.failed && `${toFaDigits(r.failed)} فایل خوانده نشد؛ ${again}`,
  ].filter((x): x is string => !!x);
}

/** عکس و ویدیوهای انتخاب‌شده در فرم فایل تازه، بعد از ثبت؛ پیام‌هایی که باید نشان داده شوند برمی‌گردد. */
export async function savePhotoFiles(store: KelidStore, listingId: string, files: File[]): Promise<string[]> {
  return saveToasts(await saveMedia(store, listingId, files), 'از صفحه فایل دوباره اضافه کنید');
}

/**
 * افزودن عکس و ویدیو به یک فایل: یکی‌یکی آماده و ذخیره می‌شوند،
 * تا با تعداد زیاد هم رابط کاربری روان بماند و پیشرفت دیده شود.
 */
export function usePhotoUpload(listingId: string) {
  const store = useStore();
  const toast = useToast();
  const [progress, setProgress] = useState<{ done: number; total: number; video: boolean } | null>(null);

  const add = useCallback(
    async (input: FileList | File[]) => {
      const files = Array.from(input).filter(isMedia);
      if (files.length === 0) {
        toast('فقط عکس یا ویدیو اضافه می‌شود');
        return;
      }
      setProgress({ done: 0, total: files.length, video: isVideoFile(files[0]!) });
      // هر خطایی (حتی در ذخیره) نباید نوار پیشرفت را برای همیشه روی صفحه نگه دارد.
      try {
        const r = await saveMedia(store, listingId, files, (done, video) => setProgress({ done, total: files.length, video }));
        for (const t of saveToasts(r, 'قالب JPG یا MP4 را امتحان کنید')) toast(t);
      } catch {
        toast('ذخیره انجام نشد؛ دوباره امتحان کنید');
      } finally {
        setProgress(null);
      }
    },
    [store, toast, listingId],
  );

  return { add, progress };
}
