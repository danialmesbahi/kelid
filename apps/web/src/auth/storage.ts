import type { Session } from './api';

/** آنچه از ورود روی دستگاه می‌ماند؛ توکن کوتاه‌عمر دسترسی فقط در حافظه است. */
export type SavedSession = Pick<Session, 'refreshToken' | 'deviceId' | 'user' | 'office' | 'invite'>;

const KEY = 'kelid.session';

// گردش توکن در تب‌های هم‌زمان و بارگذاری نسخه تازه باید به ترتیب انجام شود.
let pending: Promise<void> = Promise.resolve();
export function withSessionLock<T>(run: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks && !window.kelid) {
    return navigator.locks.request(KEY, run);
  }
  const task = pending.then(run);
  pending = task.then(() => {}, () => {});
  return task;
}

function browserSession(): SavedSession | null {
  const raw = localStorage.getItem(KEY);
  return raw ? parse(JSON.parse(raw) as SavedSession) : null;
}

// هر تب فقط توکن تازه همان حساب، دفتر و دستگاه را می‌خواند.
export function latestFor(expected: SavedSession): SavedSession | null {
  if (window.kelid?.session) return expected;
  const s = browserSession();
  return s && s.deviceId === expected.deviceId && s.user.id === expected.user.id && s.office.id === expected.office.id ? s : null;
}

// توکن‌های تمدیدِ دستگاه‌هایی که خروجشان هنوز به سرور نرسیده؛ کنار خود نشست (روی ویندوز رمزشده) می‌مانند.
let current: SavedSession | null = null;
let out: string[] = [];

// ویندوز: فایل رمزشده با DPAPI در پروسهٔ اصلی (apps/desktop/src/session.ts). وب: حافظهٔ مرورگر، مثل خود داده‌ها.
export async function loadSession(): Promise<SavedSession | null> {
  try {
    const raw = window.kelid?.session ? await window.kelid.session.get() : localStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as Partial<SavedSession> & { out?: unknown }) : {};
    out = Array.isArray(v.out) ? v.out.filter((t): t is string => typeof t === 'string') : [];
    current = parse(v);
  } catch {
    current = null;
  }
  return current;
}

export async function saveSession(s: SavedSession): Promise<void> {
  current = { refreshToken: s.refreshToken, deviceId: s.deviceId, user: s.user, office: s.office, invite: s.invite ?? null };
  await write();
}

export async function clearSession(): Promise<void> {
  current = null;
  try {
    await write();
  } catch {
    /* چیزی برای پاک کردن نبود */
  }
}

/** خروجی که سرور نشنید؛ دفعهٔ بعد که اینترنت بود فرستاده می‌شود. */
export function pendingLogouts(): string[] {
  return out.slice();
}

export async function setPendingLogouts(tokens: string[]): Promise<void> {
  // سقف کوچک: بیشتر از این یعنی سرور مدت‌هاست در دسترس نیست و دستگاه‌های قدیمی خودشان کهنه می‌شوند.
  if (!window.kelid?.session) current = browserSession();
  out = tokens.slice(-5);
  await write();
}

async function write(): Promise<void> {
  const raw = current || out.length ? JSON.stringify({ ...current, ...(out.length ? { out } : {}) }) : null;
  if (window.kelid?.session) await (raw ? window.kelid.session.set(raw) : window.kelid.session.clear());
  else if (raw) localStorage.setItem(KEY, raw);
  else localStorage.removeItem(KEY);
}

function parse(v: Partial<SavedSession>): SavedSession | null {
  const ok = typeof v.refreshToken === 'string' && typeof v.deviceId === 'string' && typeof v.user?.id === 'string' && typeof v.office?.id === 'string';
  const s = v as SavedSession;
  return ok ? { refreshToken: s.refreshToken, deviceId: s.deviceId, user: s.user, office: s.office, invite: s.invite ?? null } : null;
}
