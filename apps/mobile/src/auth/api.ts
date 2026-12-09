import { apiRequest } from '@kelid/core/client';
import { toEnDigits } from '@kelid/core';

/** نشانی سرور بوملک هنگام ساخت (EXPO_PUBLIC_KELID_API_URL)؛ بدون آن برنامه فقط روی همین گوشی کار می‌کند. */
export const API_URL = (process.env.EXPO_PUBLIC_KELID_API_URL ?? '').replace(/\/+$/, '') || null;

export type Role = 'manager' | 'agent';

// همان شکل نشست وب (apps/web/src/auth/api.ts).
export interface Session {
  accessToken: string;
  accessExpiresIn: number;
  refreshToken: string;
  deviceId: string;
  user: { id: string; name: string; phone: string; hasPassword?: boolean; role?: Role; seeOwnerPhones?: boolean };
  office: { id: string; name: string; city?: string; rentRate?: number | null };
  license?: string;
}

export type SavedSession = Pick<Session, 'refreshToken' | 'deviceId' | 'user' | 'office'>;

export const DEVICE_NAME = 'آیفون (برنامه iOS)';

const call = <T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: object, token?: string) => {
  if (!API_URL) throw new Error('no server');
  return apiRequest<T>(API_URL, method, path, body, token);
};

export const authApi = {
  login: (phone: string, password: string) => call<Session>('POST', '/auth/login', { phone, password, deviceName: DEVICE_NAME }),
  requestOtp: (phone: string) => call<{ retryAfter: number; devCode?: string }>('POST', '/auth/otp', { phone }),
  /** شماره‌ای که حساب ندارد signupToken می‌گیرد؛ ثبت‌نام فعلاً از وب است. */
  verify: (phone: string, code: string) => call<Session | { signupToken: string }>('POST', '/auth/verify', { phone, code, deviceName: DEVICE_NAME }),
  refresh: (refreshToken: string) => call<Session>('POST', '/auth/refresh', { refreshToken }),
  logout: (refreshToken: string) => call<void>('POST', '/auth/signout', { refreshToken }),
};

/** فقط رقم‌های انگلیسی؛ ‎+98‎ و ‎0098‎ و ۹۱۲… هم به ۰۹… برمی‌گردند (مثل وب). */
export function phoneDigits(input: string): string {
  let d = toEnDigits(input).replace(/\D/g, '');
  if (d.startsWith('0098')) d = '0' + d.slice(4);
  else if (d.startsWith('98') && d.length >= 12) d = '0' + d.slice(2);
  else if (d.startsWith('9')) d = '0' + d;
  return d.slice(0, 11);
}
