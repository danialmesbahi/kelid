import { toFaDigits, type NewPhoto } from '@kelid/core';

/** ویدیوی ملک حداکثر دو دقیقه است (خواستهٔ مدیر). */
export const VIDEO_MAX_SEC = 120;
/** فایل ویدیوی سنگین‌تر از این پذیرفته نمی‌شود: خواندن و دوباره ضبط کردنش گوشی و کامپیوتر قدیمی را از کار می‌اندازد. ۲ دقیقه فیلم معمولی گوشی (۱۰۸۰p) زیر این است؛ فیلم 4K نه. */
export const VIDEO_MAX_MB = 300;
export const tooHeavy = (f: File) => f.size > VIDEO_MAX_MB * 1024 * 1024;
/** ویدیوی MP4 یا WebM تا این اندازه همان‌طور که هست می‌ماند؛ بزرگ‌ترش دوباره و سبک‌تر ضبط می‌شود. */
const KEEP_MAX = 20 * 1024 * 1024;
/** همان سقف سرور (VIDEO_MAX در apps/server/src/sync/routes.ts). */
const OUT_MAX = 40 * 1024 * 1024;
/** بلندترین ضلع ویدیوی دوباره‌ضبط‌شده؛ برای دیدن ملک روی گوشی و کامپیوتر کافی است و حجم را پایین نگه می‌دارد. */
const OUT_SIDE = 1280;
const THUMB_SIDE = 800;

export type VideoProblem = 'long' | 'heavy' | 'big' | 'read';
export class VideoError extends Error {
  constructor(readonly problem: VideoProblem) {
    super(problem);
  }
}

/** «۱:۰۵» */
export function clock(sec: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  return toFaDigits(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
}

export const isVideoFile = (f: File) => f.type.startsWith('video/') || /\.(mp4|m4v|mov|webm|3gp|mkv)$/i.test(f.name);
export const isVideoMime = (mime: string | undefined) => !!mime?.startsWith('video/');

const once = (el: HTMLElement, ok: string) =>
  new Promise<void>((resolve, reject) => {
    const done = () => {
      el.removeEventListener(ok, done);
      el.removeEventListener('error', fail);
      resolve();
    };
    const fail = () => {
      el.removeEventListener(ok, done);
      el.removeEventListener('error', fail);
      reject(new VideoError('read'));
    };
    el.addEventListener(ok, done);
    el.addEventListener('error', fail);
  });

async function open(url: string): Promise<HTMLVideoElement> {
  const v = document.createElement('video');
  v.preload = 'auto';
  v.playsInline = true;
  v.muted = true;
  const ready = once(v, 'loadedmetadata');
  v.src = url;
  await ready;
  return v;
}

/** ویدیو پیش از آزاد شدن آدرس موقتش رها می‌شود، وگرنه مرورگر هنوز از آن می‌خواند و خطا می‌دهد. */
function release(v: HTMLVideoElement | undefined, url: string) {
  if (v) {
    v.pause();
    v.removeAttribute('src');
    v.load();
  }
  URL.revokeObjectURL(url);
}

async function seek(v: HTMLVideoElement, t: number) {
  const done = once(v, 'seeked');
  v.currentTime = t;
  await done;
}

/** طول ویدیو به ثانیه، تا همان لحظهٔ انتخاب بگوییم بلند است؛ undefined یعنی خوانده نشد. */
export async function videoDuration(file: File): Promise<number | undefined> {
  const url = URL.createObjectURL(file);
  let v: HTMLVideoElement | undefined;
  try {
    v = await open(url);
    return Number.isFinite(v.duration) ? v.duration : undefined;
  } catch {
    return undefined;
  } finally {
    release(v, url);
  }
}

const sizeFor = (v: HTMLVideoElement, side: number) => {
  const scale = Math.min(1, side / Math.max(v.videoWidth, v.videoHeight));
  // رمزگذارهای ویدیو ابعاد زوج می‌خواهند
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return { w: even(v.videoWidth), h: even(v.videoHeight) };
};

/** بندانگشتی از نیم‌ثانیهٔ اول؛ مثل عکس‌ها زیر ۲۴۰ کیلوبایت تا از سقف سرور رد نشود. */
async function poster(v: HTMLVideoElement): Promise<Uint8Array> {
  await seek(v, Math.min(0.5, (Number.isFinite(v.duration) ? v.duration : 1) / 2));
  for (const [side, q] of [[THUMB_SIDE, 0.75], [THUMB_SIDE, 0.55], [560, 0.55], [400, 0.5]] as const) {
    const { w, h } = sizeFor(v, side);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')?.drawImage(v, 0, 0, w, h);
    let blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', q));
    if (!blob || blob.type !== 'image/webp') blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', q));
    if (!blob) throw new VideoError('read');
    if (blob.size <= 240_000 || side === 400) return new Uint8Array(await blob.arrayBuffer());
  }
  throw new VideoError('read');
}

function recorderType(): string | undefined {
  // MP4 همه‌جا (آیفون هم) پخش می‌شود؛ WebM فقط وقتی مرورگر MP4 نمی‌سازد.
  const types = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return typeof MediaRecorder === 'undefined' ? undefined : types.find((t) => MediaRecorder.isTypeSupported(t));
}

/**
 * دوباره ضبط کردن ویدیو با اندازه و حجم کمتر، با همان صدا. مرورگر ابزار فشرده‌سازی مستقیم ندارد؛ پس ویدیو بی‌صدا
 * (صدایش فقط به ضبط می‌رود) یک بار پخش و از روی بوم ضبط می‌شود. به اندازهٔ طول ویدیو طول می‌کشد.
 */
async function reencode(v: HTMLVideoElement, onProgress?: (f: number) => void): Promise<Blob> {
  const type = recorderType();
  if (!type) throw new VideoError('big');
  const { w, h } = sizeFor(v, OUT_SIDE);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new VideoError('read');
  const stream = canvas.captureStream(30);
  let audio: AudioContext | undefined;
  try {
    audio = new AudioContext();
    const dest = audio.createMediaStreamDestination();
    // به بلندگو وصل نمی‌شود: صدای ویدیو فقط به فایل تازه می‌رود و کاربر چیزی نمی‌شنود.
    audio.createMediaElementSource(v).connect(dest);
    for (const t of dest.stream.getAudioTracks()) stream.addTrack(t);
    v.muted = false;
    await audio.resume();
  } catch {
    audio = undefined;
  }
  await seek(v, 0);
  try {
    await v.play();
  } catch {
    // مرورگر پخش با صدا را بی اجازهٔ کاربر نگذاشت: ویدیو بی‌صدا ضبط می‌شود.
    v.muted = true;
    for (const t of stream.getAudioTracks()) {
      stream.removeTrack(t);
      t.stop();
    }
    await v.play();
  }

  const chunks: Blob[] = [];
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 2_000_000, audioBitsPerSecond: 96_000 });
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((r) => (rec.onstop = () => r()));
  let live = true;
  let shown = 0;
  const draw = () => {
    if (!live) return;
    ctx.drawImage(v, 0, 0, w, h);
    // پیشرفت ضبط همان جای پخش ویدیوست؛ هر یک درصد یک بار خبر داده می‌شود تا رابط کاربری شلوغ نشود.
    const f = Number.isFinite(v.duration) && v.duration > 0 ? Math.min(1, v.currentTime / v.duration) : 0;
    if (onProgress && f - shown >= 0.01) {
      shown = f;
      onProgress(f);
    }
    if ('requestVideoFrameCallback' in v) v.requestVideoFrameCallback(draw);
    else requestAnimationFrame(draw);
  };
  rec.start(1000);
  draw();
  const stop = () => {
    if (!live) return;
    live = false;
    v.pause();
    if (rec.state !== 'inactive') rec.stop();
  };
  v.addEventListener('ended', stop, { once: true });
  // ویدیویی که طولش معلوم نیست یا گیر کرد، بیشتر از سقف ضبط نمی‌شود.
  const cap = setTimeout(stop, (VIDEO_MAX_SEC + 2) * 1000);
  await stopped;
  clearTimeout(cap);
  for (const t of stream.getTracks()) t.stop();
  void audio?.close();
  return new Blob(chunks, { type: type.split(';')[0] });
}

/** فقط بایت‌هایی که امضایشان MP4 یا WebM است؛ همان آزمونی که سرور می‌کند. */
function sniff(b: Uint8Array): 'video/mp4' | 'video/webm' | null {
  if (b.length > 12 && String.fromCharCode(b[4]!, b[5]!, b[6]!, b[7]!) === 'ftyp') return 'video/mp4';
  if (b.length > 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'video/webm';
  return null;
}

/**
 * ویدیو برای ذخیره: بندانگشتی از یک فریم، و خود ویدیو سبک‌شده اگر لازم بود.
 * onProgress کسری از ۰ تا ۱ است؛ کار سنگین (دوباره ضبط کردن) به اندازهٔ طول ویدیو طول می‌کشد و کاربر باید جلو رفتنش را ببیند.
 */
export async function prepareVideo(file: File, onProgress?: (f: number) => void): Promise<NewPhoto> {
  if (tooHeavy(file)) throw new VideoError('heavy');
  const url = URL.createObjectURL(file);
  let v: HTMLVideoElement | undefined;
  try {
    v = await open(url);
    if (Number.isFinite(v.duration) && v.duration > VIDEO_MAX_SEC + 1) throw new VideoError('long');
    if (!v.videoWidth || !v.videoHeight) throw new VideoError('read');
    const thumb = await poster(v);
    onProgress?.(0.05);
    let bytes = file.size <= KEEP_MAX ? new Uint8Array(await file.arrayBuffer()) : null;
    let mime = bytes && sniff(bytes);
    let size = { w: v.videoWidth, h: v.videoHeight };
    // فایل آیفون (MOV) یا ویدیوی بزرگ دوباره ضبط می‌شود تا روی همهٔ دستگاه‌ها پخش شود و زود برسد.
    if (!bytes || !mime || file.type === 'video/quicktime' || /\.mov$/i.test(file.name)) {
      size = sizeFor(v, OUT_SIDE);
      bytes = new Uint8Array(await (await reencode(v, onProgress && ((f) => onProgress(0.05 + f * 0.93)))).arrayBuffer());
      mime = sniff(bytes);
    }
    if (!mime) throw new VideoError('read');
    if (bytes.length > OUT_MAX) throw new VideoError('big');
    return { mime, width: size.w, height: size.h, bytes, thumb };
  } finally {
    release(v, url);
  }
}
