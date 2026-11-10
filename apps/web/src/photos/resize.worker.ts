/// <reference lib="webworker" />

/**
 * کوچک کردن عکس در Worker تا رابط کاربری حتی با ۲۰ عکس هم روان بماند.
 * عکس اصلی: ضلع بلند ۱۶۰۰ پیکسل (حدود ۲۰۰ کیلوبایت)؛ تصویر کوچک برای فهرست‌ها و کارت‌ها.
 */
const FULL = 1600;
// کارت‌ها تا حدود ۳۶۰ پیکسل پهن‌اند؛ روی صفحه‌های ۲x و ۳x با ۴۰۰ تار می‌شد. زیر سقف ۲۵۶ کیلوبایتی سرور می‌ماند.
const THUMB = 800;
const THUMB_Q = 0.75;
// سرور بندانگشتی بالای ۲۵۶ کیلوبایت را نمی‌پذیرد و عکس پرجزئیات با ۸۰۰ پیکسل گاهی از آن رد می‌شود.
const THUMB_MAX_BYTES = 240_000;
const TARGET_BYTES = 320_000;
// سقف سخت؛ زیر سقف ۴ مگابایتی IPC ویندوز می‌ماند و دیتابیس را با یک عکس عجیب سنگین نمی‌کند.
const MAX_BYTES = 1_500_000;

async function encode(bitmap: ImageBitmap, max: number, quality: number) {
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, w, h);
  let blob = await canvas.convertToBlob({ type: 'image/webp', quality });
  // سافاری WebP نمی‌سازد و بی‌صدا PNG برمی‌گرداند؛ آنجا JPEG بهتر است.
  if (blob.type !== 'image/webp') blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
  return { blob, w, h };
}

async function encodeThumb(bitmap: ImageBitmap) {
  let thumb = await encode(bitmap, THUMB, THUMB_Q);
  for (const [max, q] of [[THUMB, 0.55], [560, 0.55], [400, 0.5]] as const) {
    if (thumb.blob.size <= THUMB_MAX_BYTES) break;
    thumb = await encode(bitmap, max, q);
  }
  return thumb;
}

self.onmessage = async (e: MessageEvent<{ id: number; file: Blob; thumbOnly?: boolean }>) => {
  const { id, file, thumbOnly } = e.data;
  try {
    // جهت عکس (EXIF) را خود مرورگر اعمال می‌کند.
    const bitmap = await createImageBitmap(file);
    if (thumbOnly) {
      // ساختن دوبارهٔ بندانگشتی قدیمی از روی عکس کاملی که قبلاً ذخیره شده
      const thumb = await encodeThumb(bitmap);
      bitmap.close();
      const thumbBytes = await thumb.blob.arrayBuffer();
      self.postMessage({ id, ok: true, thumbOnly: true, thumb: thumbBytes }, [thumbBytes]);
      return;
    }
    let full = await encode(bitmap, FULL, 0.82);
    if (full.blob.size > TARGET_BYTES) full = await encode(bitmap, FULL, 0.68);
    if (full.blob.size > MAX_BYTES) full = await encode(bitmap, 1200, 0.6);
    if (full.blob.size > MAX_BYTES) throw new Error('photo too large after resize');
    const thumb = await encodeThumb(bitmap);
    bitmap.close();
    const bytes = await full.blob.arrayBuffer();
    const thumbBytes = await thumb.blob.arrayBuffer();
    self.postMessage({ id, ok: true, mime: full.blob.type, width: full.w, height: full.h, bytes, thumb: thumbBytes }, [bytes, thumbBytes]);
  } catch (err) {
    self.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
