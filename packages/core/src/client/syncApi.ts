import type { IncomingEntity, OutgoingChange, PhotoBlob } from '../sync';
import { ApiError, apiRequest as request } from './http';

export interface PullPage {
  entities: IncomingEntity[];
  cursor: string;
  more: boolean;
  hlc: string | null;
  /** اجازهٔ دیدن شمارهٔ مالک‌ها؛ سرور قدیمی ندارد. */
  ownerPhones?: boolean;
}

export interface SyncApi {
  push(token: string, changes: OutgoingChange[]): Promise<{ hlc: string | null }>;
  pull(token: string, cursor: string, limit: number): Promise<PullPage>;
  uploadPhoto(token: string, photo: PhotoBlob): Promise<void>;
  /** بایت خام بندانگشتی یا عکس کامل؛ null = هنوز بالا نیامده (دستگاه صاحبش آفلاین است). */
  downloadPhoto(token: string, id: string, part: PhotoPart): Promise<{ mime: string; bytes: Uint8Array } | null>;
  /**
   * اتصال زنده: با هر «دستگاه دیگری چیزی فرستاد» change صدا زده می‌شود. تا بسته شدن اتصال باز می‌ماند؛
   * سرور قدیمی که آن را ندارد not_found می‌دهد و همگام‌سازی دوره‌ای کافی است.
   */
  listen?(token: string, on: LiveEvents, signal: AbortSignal): Promise<void>;
}

export type PhotoPart = 'thumb' | 'full';

export interface LiveEvents {
  open(): void;
  change(): void;
  /** اشتراک دفتر عوض شد (تمدید، تعلیق، پرداخت روی دستگاه دیگر): مجوز تازه بگیر. */
  billing?(): void;
}

// سرور هر ۲۵ ثانیه یک خط خالی می‌فرستد؛ سکوت طولانی‌تر یعنی اتصال بی‌صدا مرده (وای‌فای عوض شد، پراکسی بست).
const LIVE_SILENCE_MS = 70_000;

// بایت‌ها در JSON به‌صورت base64؛ تکه‌تکه تا آرایهٔ بزرگ پشتهٔ تابع را پر نکند.
function toB64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

const IMAGE_TYPES = ['image/webp', 'image/jpeg', 'image/png', 'video/mp4', 'video/webm'];

/** دریافت بایت خام (بی JSON و base64، یک‌سوم سبک‌تر). */
async function download(url: string, token: string): Promise<{ mime: string; bytes: Uint8Array } | null> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60_000), credentials: 'omit', cache: 'no-store' });
    if (res.status === 404) return null;
    if (res.status === 401) throw new ApiError('unauthorized');
    // فقط نوع تصویری که سرور هم می‌پذیرد؛ نوع دیگر (مثلاً صفحهٔ خطای یک پراکسی) هرگز به جای عکس ذخیره نمی‌شود.
    const mime = res.headers.get('content-type')?.split(';')[0]?.trim() ?? '';
    if (!res.ok || !IMAGE_TYPES.includes(mime)) throw new ApiError('server');
    return { mime, bytes: new Uint8Array(await res.arrayBuffer()) };
  } catch (e) {
    if (e instanceof ApiError) throw e;
    // قطع شدن وسط دریافت هم مثل نبودن اینترنت است: دور بعد دوباره.
    throw new ApiError('offline');
  }
}

/** ویدیو بایت خام می‌رود (base64 یک‌سوم سنگین‌ترش می‌کرد): اول بندانگشتی، بعد خود ویدیو. */
async function uploadVideo(url: string, token: string, p: PhotoBlob): Promise<void> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream', 'x-thumb-length': String(p.thumb.length), 'x-video-mime': p.mime },
      body: new Blob([p.thumb as BlobPart, p.bytes as BlobPart]),
      // ۲۰ مگ روی اینترنت کند وقت می‌برد
      signal: AbortSignal.timeout(10 * 60_000),
      credentials: 'omit',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('offline');
  }
  if (res.ok) return;
  if (res.status === 401) throw new ApiError('unauthorized');
  const { error } = (await res.json().catch(() => ({}))) as { error?: string };
  if (error === 'file_limit' || error === 'upgrade_required') throw new ApiError('subscription');
  throw new ApiError(error === 'bad_photo' || error === 'subscription' ? error : 'server');
}

/** `fetchStream`: fetchی که بدنهٔ جریانی (ReadableStream) دارد؛ گوشی fetch خود Expo را می‌دهد. */
export function httpSyncApi(base: string, fetchStream: typeof fetch = fetch): SyncApi {
  const root = base.replace(/\/+$/, '');
  return {
    // دسته‌های بزرگ روی اینترنت کند فرصت بیشتری می‌گیرند.
    push: (token, changes) => request(root, 'POST', '/sync/push', { changes }, token, 45_000),
    pull: (token, cursor, limit) => request(root, 'GET', `/sync/pull?cursor=${encodeURIComponent(cursor)}&limit=${limit}&folders=1`, undefined, token, 45_000),
    uploadPhoto: (token, p) =>
      p.mime.startsWith('video/') ? uploadVideo(`${root}/sync/videos/${encodeURIComponent(p.id)}`, token, p) : request(root, 'POST', `/sync/photos/${encodeURIComponent(p.id)}`, { mime: p.mime, bytes: toB64(p.bytes), thumb: toB64(p.thumb) }, token, 60_000),
    downloadPhoto: (token, id, part) => download(`${root}/sync/photos/${encodeURIComponent(id)}/${part}`, token),
    listen: async (token, on, signal) => {
      // fetch به‌جای EventSource: توکن در هدر می‌رود، نه در آدرس (که در لاگ‌ها می‌ماند).
      const ctl = new AbortController();
      const abort = () => ctl.abort();
      signal.addEventListener('abort', abort);
      let quiet: ReturnType<typeof setTimeout> | undefined;
      const alive = () => {
        clearTimeout(quiet);
        quiet = setTimeout(abort, LIVE_SILENCE_MS);
      };
      try {
        alive();
        let res: Response;
        try {
          res = await fetchStream(`${root}/sync/events`, { headers: { authorization: `Bearer ${token}`, accept: 'text/event-stream' }, signal: ctl.signal, credentials: 'omit', cache: 'no-store' });
        } catch {
          if (signal.aborted) return;
          throw new ApiError('offline');
        }
        if (res.status === 401) throw new ApiError('unauthorized');
        if (!res.ok || !res.body) throw new ApiError(res.status === 404 ? 'not_found' : 'server');
        on.open();
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buf = '';
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) return;
            alive();
            buf += value;
            for (let i = buf.indexOf('\n\n'); i >= 0; i = buf.indexOf('\n\n')) {
              const block = buf.slice(0, i);
              if (/^event: billing$/m.test(block)) on.billing?.();
              else if (/^data:/m.test(block)) on.change();
              buf = buf.slice(i + 2);
            }
            if (buf.length > 4096) buf = '';
          }
        } catch {
          if (!signal.aborted) throw new ApiError('offline');
        }
      } finally {
        clearTimeout(quiet);
        signal.removeEventListener('abort', abort);
      }
    },
  };
}
