import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { validRoles } from '@kelid/core/vendorAccess';
import { api, ApiError, type Admin, type AdminApi, type AdminSession } from './api';

// برای دستگاه شخصی فقط شناسه در مرورگر می‌ماند. اعتبار ورود به کوکی HttpOnly هم وابسته است.
const KEY = 'kelid.admin.session';

interface Stored {
  token: string;
  admin: Admin;
  /** میلی‌ثانیه */
  exp: number;
}

interface AuthValue {
  admin: Admin | null;
  queries: Map<string, unknown>;
  seen: Set<string>;
  /** چرا بیرون آمد (زمان ورود تمام شد)، برای پیام صفحه ورود */
  reason: string | null;
  startSession: (r: AdminSession) => void;
  signIn: (phone: string, password: string, code: string, remember: boolean) => Promise<void>;
  signOut: (reason?: string) => void;
  /** تماس با سرور با توکن همین ورود؛ اگر سرور ورود را نپذیرفت، بیرون می‌آید. */
  call: <T>(fn: (api: AdminApi, token: string) => Promise<T>) => Promise<T>;
}

const Ctx = createContext<AuthValue | null>(null);

function read(): Stored | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Stored | null;
    return s && s.exp > Date.now() && validRoles(s.admin.roles) ? s : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Stored | null>(read);
  const current = useRef(session);
  current.current = session;
  const [reason, setReason] = useState<string | null>(null);

  const signOut = useCallback((why?: string) => {
    try {
      // انقضا یا پاسخ دیررس این تب نباید ورود تازه تب دیگری را پاک کند.
      const stored = read();
      if (!stored || stored.token === current.current?.token || (!why && stored.admin.id === current.current?.admin.id)) {
        localStorage.removeItem(KEY);
      }
    } catch {
      /* حافظه مرورگر در دسترس نیست */
    }
    const token = current.current?.token;
    if (!why && token?.startsWith('device.')) void api?.logout(token).catch(() => {});
    current.current = null;
    setSession(null);
    setReason(why ?? null);
  }, []);

  // پایان عمر توکن: بی‌صدا بیرون، با پیام روشن روی صفحه ورود.
  useEffect(() => {
    if (!session) return;
    // ۳۰ روز از حداکثر زمان یک تایمر مرورگر بیشتر است.
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      clearTimeout(timer);
      if (current.current !== session) return;
      const left = session.exp - Date.now();
      if (left <= 0) signOut('زمان ورود تمام شد. دوباره وارد شوید.');
      else timer = setTimeout(check, Math.min(left, 2_147_483_647));
    };
    const storage = (e: StorageEvent) => {
      if (e.key === KEY && e.newValue === null && current.current === session) {
        current.current = null;
        setSession(null);
      }
    };
    check();
    window.addEventListener('storage', storage);
    window.addEventListener('pageshow', check);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('storage', storage);
      window.removeEventListener('pageshow', check);
    };
  }, [session, signOut]);

  const startSession = useCallback((r: AdminSession) => {
    const s = { token: r.token, admin: r.admin, exp: Date.now() + r.expiresIn * 1000 - 30_000 };
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      /* بدون حافظه هم تا بستن صفحه کار می‌کند */
    }
    current.current = s;
    setReason(null);
    setSession(s);
  }, []);

  const signIn = useCallback(async (phone: string, password: string, code: string, remember: boolean) => {
    if (!api) throw new ApiError('server');
    startSession(await api.login(phone, password, code, remember));
  }, [startSession]);

  const call = useCallback(
    async <T,>(fn: (a: AdminApi, token: string) => Promise<T>): Promise<T> => {
      if (!api || !session) throw new ApiError('unauthorized');
      try {
        return await fn(api, session.token);
      } catch (e) {
        if (current.current === session && e instanceof ApiError && e.code === 'unauthorized') signOut('ورود شما دیگر معتبر نیست؛ دوباره وارد شوید.');
        throw e;
      }
    },
    [session, signOut],
  );

  // داده دفترها و نتیجه درخواست‌های دیررس بین دو ورود مشترک نیست.
  const value = useMemo<AuthValue>(
    () => ({ queries: new Map(), seen: new Set(), admin: session?.admin ?? null, reason, startSession, signIn, signOut, call }),
    [session, reason, startSession, signIn, signOut, call],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('AuthProvider missing');
  return v;
}
