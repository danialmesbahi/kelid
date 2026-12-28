import { isFileOnly } from '@kelid/core';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { deleteItemAsync, getItemAsync, setItemAsync } from 'expo-secure-store';
import { decodeLicense, licenseInfo } from '@kelid/core';
import { ApiError } from '@kelid/core/client';
import { API_URL, authApi, type ProfilePatch, type SavedSession, type Session } from './api';

export type AuthStatus = 'off' | 'loading' | 'signedOut' | 'signedIn';

export function mobileLicense(session: SavedSession | null) {
  const p = session?.license && decodeLicense(session.license)?.payload;
  return p && p.off === session?.office.id ? licenseInfo(p, Date.now()) : null;
}

interface AuthValue {
  updateLicense(token: string): void;
  status: AuthStatus;
  session: SavedSession | null;
  signIn(s: Session): Promise<void>;
  signOut(): Promise<void>;
  /** کاری که توکن دسترسی می‌خواهد؛ توکن کهنه خودکار تمدید می‌شود. */
  withToken<T>(fn: (token: string) => Promise<T>): Promise<T>;
  /** ذخیرهٔ نام و شهر و نرخ روی سرور و در نشست همین گوشی */
  saveProfile(p: ProfilePatch): Promise<void>;
}

// نشست در Keychain آیفون؛ هرگز در فایل یا دیتابیس ساده.
const KEY = 'kelid.session';

async function loadSession(): Promise<SavedSession | null> {
  try {
    const raw = await getItemAsync(KEY);
    return raw ? (JSON.parse(raw) as SavedSession) : null;
  } catch {
    return null;
  }
}

export function canSeeOwnerPhone(session: SavedSession | null) {
  return !session || session.user.role === 'manager' || session.user.seeOwnerPhones !== false;
}

const AuthContext = createContext<AuthValue | null>(null);

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error('AuthProvider missing');
  return v;
}

/**
 * مثل وب، ورود آفلاین‌محور است: اگر قبلاً وارد شده باشد برنامه همان لحظه باز می‌شود و تمدید توکن پشت صحنه است.
 * فقط وقتی سرور بگوید این دستگاه بیرون شده (۴۰۱) صفحهٔ ورود برمی‌گردد؛ نبودِ اینترنت هرگز.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(API_URL ? 'loading' : 'off');
  const [session, setSession] = useState<SavedSession | null>(null);
  const saved = useRef<SavedSession | null>(null);
  const access = useRef<{ token: string; exp: number } | null>(null);
  const inflight = useRef<Promise<string> | null>(null);

  const adopt = useCallback(async (s: Session) => {
    const keep: SavedSession = { refreshToken: s.refreshToken, deviceId: s.deviceId, user: s.user, office: s.office, license: s.license };
    await setItemAsync(KEY, JSON.stringify(keep));
    saved.current = keep;
    access.current = { token: s.accessToken, exp: Date.now() + s.accessExpiresIn * 1000 };
    setSession(keep);
  }, []);

  const drop = useCallback(async () => {
    saved.current = null;
    access.current = null;
    await deleteItemAsync(KEY).catch(() => {});
    setSession(null);
    setStatus('signedOut');
  }, []);

  const refresh = useCallback((): Promise<string> => {
    inflight.current ??= (async () => {
      const cur = saved.current;
      if (!cur) throw new ApiError('unauthorized');
      try {
        const s = await authApi.refresh(cur.refreshToken);
        await adopt(s);
        return s.accessToken;
      } catch (e) {
        if (e instanceof ApiError && e.code === 'unauthorized') await drop();
        throw e;
      }
    })().finally(() => (inflight.current = null));
    return inflight.current;
  }, [adopt, drop]);

  useEffect(() => {
    if (!API_URL) return;
    let live = true;
    void loadSession().then((s) => {
      if (!live) return;
      saved.current = s;
      setSession(s);
      setStatus(s ? 'signedIn' : 'signedOut');
      if (s) refresh().catch(() => {});
    });
    return () => {
      live = false;
    };
  }, [refresh]);

  const updateLicense = useCallback((token: string) => {
    const cur = saved.current;
    const p = decodeLicense(token)?.payload;
    if (!cur || !p || p.off !== cur.office.id || token === cur.license) return;
    const old = cur.license && decodeLicense(cur.license)?.payload;
    if (old && old.iat > p.iat) return;
    const keep = { ...cur, license: token };
    saved.current = keep;
    setSession(keep);
    void setItemAsync(KEY, JSON.stringify(keep)).catch(() => {});
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      session,
      updateLicense,
      signIn: async (s) => {
        await adopt(s);
        setStatus('signedIn');
      },
      signOut: async () => {
        await inflight.current?.catch(() => {});
        const token = saved.current?.refreshToken;
        // خروج بی‌اینترنت هم انجام می‌شود؛ دستگاه از فهرست دفتر بعداً با «خارج کردن دستگاه» پاک می‌شود.
        if (token) await authApi.logout(token).catch(() => {});
        await drop();
      },
      saveProfile: async (p) => {
        const run = async (token: string) => authApi.updateProfile(token, p);
        const a = access.current;
        const r = await run(a && a.exp - 30_000 > Date.now() ? a.token : await refresh());
        const cur = saved.current;
        if (!cur) return;
        const keep: SavedSession = { ...cur, user: { ...cur.user, name: r.name }, office: { ...cur.office, name: r.officeName, city: r.city, rentRate: r.rentRate } };
        await setItemAsync(KEY, JSON.stringify(keep));
        saved.current = keep;
        setSession(keep);
      },
      withToken: async (fn) => {
        const a = access.current;
        const token = a && a.exp - 30_000 > Date.now() ? a.token : await refresh();
        try {
          return await fn(token);
        } catch (e) {
          if (!(e instanceof ApiError) || e.code !== 'unauthorized') throw e;
          access.current = null;
          return fn(await refresh());
        }
      },
    }),
    [status, session, adopt, drop, refresh, updateLicense],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useFileOnly() {
  return isFileOnly(mobileLicense(useAuth().session));
}
