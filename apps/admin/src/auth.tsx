import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { validRoles } from '@kelid/core/vendorAccess';
import { api, ApiError, type Admin, type AdminApi, type AdminSession } from './api';

// ورود روی همین دستگاه می‌ماند (localStorage) تا بستن و باز کردن برنامه گوشی دوباره رمز نخواهد (خواست مهدی)؛
// عمر توکن را سرور می‌دهد (هشت ساعت) و بعدش، یا با «خروج»، دوباره رمز و کد لازم است.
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
  signIn: (phone: string, password: string, code: string) => Promise<void>;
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
    current.current = null;
    setSession(null);
    setReason(why ?? null);
  }, []);

  // پایان عمر توکن: بی‌صدا بیرون، با پیام روشن روی صفحه ورود.
  useEffect(() => {
    if (!session) return;
    const t = setTimeout(() => {
      if (current.current === session) signOut('زمان ورود تمام شد؛ دوباره وارد شوید.');
    }, Math.max(0, session.exp - Date.now()));
    return () => clearTimeout(t);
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

  const signIn = useCallback(async (phone: string, password: string, code: string) => {
    if (!api) throw new ApiError('server');
    startSession(await api.login(phone, password, code));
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
