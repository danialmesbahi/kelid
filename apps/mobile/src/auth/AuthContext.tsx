import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { deleteItemAsync, getItemAsync, setItemAsync } from 'expo-secure-store';
import { ApiError } from '@kelid/core/client';
import { API_URL, authApi, type SavedSession, type Session } from './api';

export type AuthStatus = 'off' | 'loading' | 'signedOut' | 'signedIn';

interface AuthValue {
  status: AuthStatus;
  session: SavedSession | null;
  signIn(s: Session): Promise<void>;
  signOut(): Promise<void>;
  /** کاری که توکن دسترسی می‌خواهد؛ توکن کهنه خودکار تمدید می‌شود. */
  withToken<T>(fn: (token: string) => Promise<T>): Promise<T>;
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
    const keep: SavedSession = { refreshToken: s.refreshToken, deviceId: s.deviceId, user: s.user, office: s.office };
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

  const value = useMemo<AuthValue>(
    () => ({
      status,
      session,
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
    [status, session, adopt, drop, refresh],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
