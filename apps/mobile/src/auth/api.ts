import { apiRequest } from '@kelid/core/client';
import { cleanVoiceDraft, type VoiceDraft, type VoiceForm } from '@kelid/core/voice';
import { toEnDigits, type Period, type Plan, type PlanId, type Term } from '@kelid/core';

/** نشانی سرور بوملک هنگام ساخت (EXPO_PUBLIC_KELID_API_URL)؛ حالت محلی فقط برای توسعه است. */
export type ProfilePatch = { name?: string; officeName?: string; city?: string; rentRate?: number };
export type ProfileReply = { name: string; officeName: string; city?: string; rentRate?: number | null };

export const API_URL = (process.env.EXPO_PUBLIC_KELID_API_URL ?? '').replace(/\/+$/, '') || null;
if (typeof __DEV__ !== 'undefined' && !__DEV__ && !API_URL?.startsWith('https://')) throw new Error('نشانی سرور بوملک معتبر نیست.');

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

// همان شکل‌های پاسخ سرور در وب (apps/web/src/auth/api.ts).
export interface Device {
  id: string;
  name: string;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

/** دفتر به سقف دستگاه رسیده؛ با ticket یکی از دستگاه‌ها بیرون می‌رود (replaceDevice). */
export interface DeviceLimit {
  ticket: string;
  seats: number;
  devices: Array<Omit<Device, 'current'> & { owner: string; mine: boolean; locked: boolean }>;
}

export interface Member {
  id: string;
  name: string;
  phone: string;
  role: Role;
  seeOwnerPhones: boolean;
  lastSeenAt: string | null;
}

export interface Invite {
  phone: string;
  name: string;
  role: Role;
  seeOwnerPhones: boolean;
  invitedBy: string;
  createdAt: string;
}

export interface Team {
  seats: number;
  members: Member[];
  invites: Invite[];
}

export type NewInvite = Pick<Invite, 'phone' | 'name' | 'role' | 'seeOwnerPhones'>;

export interface Receipt {
  id: string;
  plan: PlanId;
  period: Period;
  planName?: string;
  termName?: string;
  seats?: number;
  amount: number;
  status: 'pending' | 'paid' | 'failed' | 'canceled';
  refId: string | null;
  createdAt: string;
  paidAt: string | null;
  expiresAt: string | null;
}

export interface Billing {
  plan: PlanId;
  trial: boolean;
  suspended?: boolean;
  period?: Period | null;
  dayValue?: number;
  expiresAt: string;
  seats: number;
  used: number;
  devices?: number;
  plans: Plan[];
  terms?: Term[];
  canPay: boolean;
  manual?: boolean;
  payments: Receipt[];
  license: string;
}

export const DEVICE_NAME = 'آیفون (برنامه iOS)';

const call = <T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: object, token?: string, timeoutMs?: number) => {
  if (!API_URL) throw new Error('no server');
  return apiRequest<T>(API_URL, method, path, body, token, timeoutMs);
};

/** پاسخ دستیار پر کردن فرم: متن خوانده‌شده و فیلدهایی که از آن فهمیده شد. */
export interface FillResult<F extends VoiceForm> {
  transcript: string;
  fields: VoiceDraft<F>;
}

export const authApi = {
  voiceFill: async <F extends VoiceForm>(token: string, v: { form: F; audio: string; hints: string[] }): Promise<FillResult<F>> => {
    const r = await call<FillResult<F>>('POST', '/ai/voice', { ...v, mime: 'audio/wav', stt: 'avanegar' }, token, 90_000);
    return { transcript: r.transcript, fields: cleanVoiceDraft(v.form, r.fields) };
  },
  // متن یا لینک آگهی به فیلدهای فرم؛ پاسخ دوباره پاک‌سازی می‌شود تا فرم مقدار عجیب نگیرد (مثل وب).
  textFill: async <F extends VoiceForm>(token: string, v: { form: F; text: string; hints: string[] }): Promise<FillResult<F>> => {
    const r = await call<FillResult<F>>('POST', '/ai/text', v, token, 60_000);
    return { transcript: r.transcript, fields: cleanVoiceDraft(v.form, r.fields) };
  },
  linkFill: async (token: string, v: { url: string; hints: string[] }): Promise<FillResult<'listing'> & { description: string }> => {
    const r = await call<FillResult<'listing'> & { description?: string }>('POST', '/ai/link', v, token, 60_000);
    return {
      transcript: r.transcript,
      fields: cleanVoiceDraft('listing', r.fields),
      description: typeof r.description === 'string' ? r.description.slice(0, 2000) : '',
    };
  },
  login: (phone: string, password: string) => call<Session>('POST', '/auth/login', { phone, password, deviceName: DEVICE_NAME }),
  requestOtp: (phone: string) => call<{ retryAfter: number }>('POST', '/auth/otp', { phone }),
  /** شماره‌ای که حساب ندارد signupToken می‌گیرد؛ ثبت‌نام فعلاً از وب است. */
  verify: (phone: string, code: string) => call<Session | { signupToken: string }>('POST', '/auth/verify', { phone, code, deviceName: DEVICE_NAME }),
  replaceDevice: (ticket: string, deviceId: string) => call<Session>('POST', '/auth/devices/replace', { ticket, deviceId }),
  refresh: (refreshToken: string) => call<Session>('POST', '/auth/refresh', { refreshToken }),
  logout: (refreshToken: string) => call<void>('POST', '/auth/signout', { refreshToken }),
  setPassword: (token: string, password: string, current?: string) =>
    call<void>('POST', '/auth/password', { password, ...(current ? { current } : {}) }, token),
  devices: (token: string) => call<Device[]>('GET', '/auth/devices', undefined, token),
  removeDevice: (token: string, id: string) => call<void>('DELETE', `/auth/devices/${encodeURIComponent(id)}`, undefined, token),
  team: (token: string) => call<Team>('GET', '/team', undefined, token),
  /** نام خود کاربر، و برای مدیر نام و شهر دفتر و نرخ تبدیل رهن */
  updateProfile: (token: string, p: ProfilePatch) => call<ProfileReply>('POST', '/auth/profile', p, token),
  invite: (token: string, i: NewInvite) => call<void>('POST', '/team/invites', i, token),
  cancelInvite: (token: string, phone: string) => call<void>('DELETE', `/team/invites/${encodeURIComponent(phone)}`, undefined, token),
  updateMember: (token: string, id: string, p: { role?: Role; seeOwnerPhones?: boolean }) =>
    call<void>('POST', `/team/members/${encodeURIComponent(id)}`, p, token),
  removeMember: (token: string, id: string) => call<void>('DELETE', `/team/members/${encodeURIComponent(id)}`, undefined, token),
  billing: (token: string) => call<Billing>('GET', '/billing', undefined, token),
  checkout: (token: string, plan: PlanId, period: Period, amount: number, seats?: number) =>
    call<{ id: string; payUrl: string }>('POST', '/billing/checkout', { plan, period, amount, seats }, token),
};

/** متن خطاهای سرور برای کاربر (همان متن‌های وب). */
export function errorText(e: unknown): string {
  const code = (e as { code?: string })?.code;
  const map: Record<string, string> = {
    offline: 'به سرور بوملک وصل نشد. اینترنت را بررسی کنید.',
    bad_password: 'رمز باید دست‌کم ۸ نویسه باشد.',
    wrong: 'رمز فعلی درست نیست.',
    bad_phone: 'شماره موبایل درست نیست.',
    bad_name: 'نام را بنویسید.',
    forbidden: 'این کار فقط از دست مدیر دفتر برمی‌آید.',
    no_seat: 'جای خالی در اشتراک نمانده. اول اشتراک را بزرگ‌تر کنید.',
    member: 'این شماره همین حالا عضو دفتر است.',
    last_manager: 'دفتر دست‌کم یک مدیر لازم دارد.',
    self: 'این کار روی حساب خودتان نمی‌شود.',
    no_gateway: 'درگاه پرداخت هنوز روشن نیست.',
    price_changed: 'مبلغ تغییر کرده است. مبلغ تازه را بررسی کنید و دوباره ادامه دهید.',
    not_for_sale: 'این پلن یا مدت دیگر برای فروش نیست.',
    too_small: 'ظرفیت این پلن برای تعداد همکاران دفتر کافی نیست.',
    downgrade: 'تا پایان اشتراک فقط می‌توانید پلن را ارتقا دهید.',
    renew_early: 'تمدید پس از پایان اشتراک امکان‌پذیر است.',
    term_locked: 'برای ارتقا باید مدت اشتراک فعلی را انتخاب کنید.',
    suspended: 'اشتراک دفتر معلق است. با پشتیبانی بوملک تماس بگیرید.',
    gateway: 'درگاه پرداخت جواب نداد. کمی بعد دوباره امتحان کنید.',
    too_many: 'چند بار پشت سر هم امتحان شد. کمی صبر کنید.',
  };
  return (code && map[code]) || 'کار انجام نشد. دوباره امتحان کنید.';
}

/** فقط رقم‌های انگلیسی؛ ‎+98‎ و ‎0098‎ و ۹۱۲… هم به ۰۹… برمی‌گردند (مثل وب). */
export function phoneDigits(input: string): string {
  let d = toEnDigits(input).replace(/\D/g, '');
  if (d.startsWith('0098')) d = '0' + d.slice(4);
  else if (d.startsWith('98') && d.length >= 12) d = '0' + d.slice(2);
  else if (d.startsWith('9')) d = '0' + d;
  return d.slice(0, 11);
}
