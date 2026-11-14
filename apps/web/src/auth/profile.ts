import { ApiError, type AuthApi, type ProfilePatch, type ProfileReply } from './api';

// نام شما و نام و شهر دفتر روی سرور هم هست تا دستگاه‌های دیگر دفتر ببینند. ویرایش بی‌اینترنت در صف می‌ماند و بعداً می‌رود.
const KEY = 'kelid.profile.pending';
export type { ProfilePatch };

export function pendingProfile(): ProfilePatch | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as ProfilePatch) : null;
  } catch {
    return null;
  }
}

export function queueProfile(p: ProfilePatch) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...pendingProfile(), ...p }));
  } catch {
    // حافظهٔ مرورگر بسته است؛ نام فقط روی همین دستگاه عوض می‌شود.
  }
}

let flushing: Promise<void> | null = null;

/** صف را می‌فرستد؛ نبود اینترنت یعنی دفعهٔ بعد. */
export function flushProfile(api: AuthApi, withToken: <T>(fn: (t: string) => Promise<T>) => Promise<T>, done: (r: ProfileReply) => void): Promise<void> {
  let again = false;
  flushing ??= (async () => {
    const p = pendingProfile();
    if (!p) return;
    try {
      const r = await withToken((t) => api.updateProfile(t, p));
      // اگر وسط ارسال دوباره ویرایش شد، همان ویرایش تازه در صف می‌ماند.
      if (JSON.stringify(pendingProfile()) === JSON.stringify(p)) localStorage.removeItem(KEY);
      done(r);
    } catch (e) {
      if (!(e instanceof ApiError && e.code === 'forbidden')) return; // دفعهٔ بعد
      // دیگر مدیر نیست: نام و شهر و نرخ دفتر هیچ‌وقت پذیرفته نمی‌شوند. از صفِ همین حالا می‌روند (ویرایش تازهٔ نام می‌ماند)
      const { officeName: _o, city: _c, rentRate: _r, ...own } = pendingProfile() ?? {};
      localStorage.removeItem(KEY);
      if (Object.keys(own).length) {
        queueProfile(own);
        again = true; // بقیه همین حالا می‌رود و مقدارهای سرور برمی‌گردند
      } else {
        // چیزی نماند؛ فقط مقدارهای سرور به جای آنچه رد شد برمی‌گردند
        await withToken((t) => api.updateProfile(t, {})).then(done, () => {});
      }
    }
  })().finally(() => {
    flushing = null;
    if (again) void flushProfile(api, withToken, done);
  });
  return flushing;
}

export function clearProfileQueue() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* چیزی نبود */
  }
}
