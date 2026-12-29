import { bestTerm, cleanVoiceDraft, DEFAULT_CATALOG, encodeLicense, expiryAfter, isDowngrade, isEarlyRenewal, priceOf, quoteOf, seatsFor, termDays, TRIAL_DAYS, TRIAL_PLAN, forSale, type Catalog, type Period, type Plan, type PlanId, type Term, type VoiceDraft, type VoiceForm } from '@kelid/core';
import { ruleDraft } from '@kelid/core/voiceRules';
import { jalaliOf, tehranDayKey } from '@kelid/core/jalali';
import { ApiError as BaseApiError } from '@kelid/core/client';
import { phoneDigits } from './phone';

// ارتباط با سرور ورود (apps/server/src/auth/routes.ts). نشانی سرور در زمان ساخت: VITE_KELID_API_URL.
// بدون آن، برنامه مثل قبل فقط روی همین دستگاه کار می‌کند و صفحهٔ ورود نمی‌آید.

export type Role = 'manager' | 'agent';

/** دفتری که این شماره را دعوت کرده؛ فقط بعد از کد درست یا ورود دیده می‌شود. */
export interface InviteInfo {
  officeName: string;
  invitedBy: string;
  name: string;
  role: Role;
}

export interface Session {
  accessToken: string;
  accessExpiresIn: number;
  refreshToken: string;
  deviceId: string;
  // نشست‌های ذخیره‌شده از پیش از رمز عبور و همکاران این‌ها را ندارند؛ آن موقع هر حساب مدیر دفتر خودش بود.
  user: { id: string; name: string; phone: string; hasPassword?: boolean; role?: Role; seeOwnerPhones?: boolean };
  /** شهر دفتر برای پیشنهاد محله و خیابان؛ سرور قدیمی و دفترهای قدیمی ندارند. */
  office: { id: string; name: string; city?: string; rentRate?: number | null };
  invite?: InviteInfo | null;
  /** مجوز امضاشدهٔ اشتراک دفتر؛ سرور قدیمی ندارد. */
  license?: string;
}

/** rentRate: اجارهٔ ماهانهٔ هر ۱۰۰ میلیون ودیعه برای تبدیل رهن و اجاره در تطبیق. */
export type ProfilePatch = { name?: string; officeName?: string; city?: string; rentRate?: number };
export type ProfileReply = { name: string; officeName: string; city?: string; rentRate?: number | null };

export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'canceled';

export interface Receipt {
  id: string;
  plan: PlanId;
  period: Period;
  /** نام پلن و مدت همان خرید؛ سرور قدیمی ندارد. */
  planName?: string;
  termName?: string;
  /** نفرات خریده‌شده؛ سرور قدیمی ندارد. */
  seats?: number;
  /** تومان؛ صفر یعنی خرید با کد کامل یا اعتبار پلن قبلی انجام شد. */
  amount: number;
  /** ارزش روزهای استفاده‌نشدهٔ پلن قبلی که از قیمت کم شد (تومان)؛ سرور قدیمی ندارد. */
  credit?: number;
  status: PaymentStatus;
  refId: string | null;
  card: string | null;
  createdAt: string;
  paidAt: string | null;
  /** پایان اشتراک بعد از همین پرداخت. */
  expiresAt: string | null;
}

export interface Billing {
  plan: PlanId;
  trial: boolean;
  expiresAt: string;
  seats: number;
  /** همکاران + دعوت‌های باز */
  used: number;
  /** دستگاه‌های وارد دفتر؛ سرور قدیمی ندارد. */
  devices?: number;
  /** پلن‌های فروشی (و پلن خود دفتر با hidden اگر دیگر فروخته نمی‌شود)؛ از پنل بوملک عوض می‌شوند. */
  plans: Plan[];
  /** مدت‌های خرید؛ سرور قدیمی ندارد. */
  terms?: Term[];
  /** درگاه پرداخت روی سرور روشن است. */
  canPay: boolean;
  /** ارزش هر روز مانده از اشتراک فعلی (تومان) برای حساب ارتقا با quoteOf؛ سرور قدیمی ندارد. */
  dayValue?: number;
  /** مدت خرید فعلی؛ تا پایان اشتراک ارتقا فقط با همین مدت است. null یعنی هر مدتی؛ سرور قدیمی ندارد. */
  period?: Period | null;
  payments: Receipt[];
  license: string;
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

export interface NewInvite {
  phone: string;
  name: string;
  role: Role;
  seeOwnerPhones: boolean;
}

export interface Device {
  id: string;
  name: string;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

export type ApiErrorCode =
  | 'account_exists' | 'bad_phone' | 'bad_code' | 'bad_name' | 'bad_password' | 'wrong' | 'expired' | 'too_many' | 'sms_failed' | 'unauthorized' | 'not_found' | 'bad_photo'
  | 'forbidden' | 'no_seat' | 'member' | 'last_manager' | 'self' | 'not_alone'
  | 'upgrade_required' | 'subscription' | 'too_small' | 'no_gateway' | 'gateway'
  // پلن ارزان‌تر وسط دوره؛ مبلغ از وقتی کاربر دید عوض شده (برنامه دوباره می‌خواند).
  | 'code_limit' | 'code_pending' | 'not_for_sale' | 'downgrade' | 'price_changed' | 'renew_early' | 'term_locked'
  // پر کردن فرم با صدا: سرور سرویس هوش مصنوعی ندارد، سرویس جواب نداد، یا صدا خراب بود.
  | 'no_ai' | 'ai_failed' | 'bad_audio' | 'bad_text'
  // لینک آگهی دیوار یا شیپور: لینک درست نیست، یا سایت آگهی جواب نداد.
  | 'bad_link' | 'link_failed' | 'not_property'
  // دستگاه‌های دفتر به سقف نفرات اشتراک رسیده؛ ApiError.limit فهرست و بلیت ادامه را دارد.
  | 'device_limit'
  // تیکتی که بسته شده پیام تازه نمی‌گیرد؛ پیوستی که نوعش پذیرفته نیست یا از سقف حجم بزرگ‌تر است.
  | 'closed' | 'bad_file' | 'too_big' | 'quota'
  // فقط سمت برنامه: توکن مال دفتر دیگری است (کاربر دفترش را عوض کرد)؛ همگام‌سازی دفتر قبلی همان‌جا می‌ایستد.
  | 'office_changed'
  | 'offline' | 'server';

/** دستگاه وارد شدهٔ دفتر وقتی دفتر به سقف رسیده. mine: مال خود این حساب. locked: دستگاه مدیر که مشاور نمی‌تواند خارجش کند. */
export interface OfficeDevice extends Omit<Device, 'current'> {
  owner: string;
  mine: boolean;
  locked: boolean;
}

/** دفتر به سقف دستگاه (نفرات اشتراک) رسیده؛ با ticket یکی از دستگاه‌ها بیرون می‌رود (replaceDevice). */
export interface DeviceLimit {
  ticket: string;
  seats: number;
  devices: OfficeDevice[];
}

// همان کلاس هستهٔ مشترک (همگام‌سازی و اپ گوشی هم می‌سازندش)، با کدها و سقف دستگاهِ این برنامه.
export type ApiError = BaseApiError<ApiErrorCode, DeviceLimit>;
export const ApiError = BaseApiError as new (code: ApiErrorCode, retryAfter?: number, attemptsLeft?: number, limit?: DeviceLimit) => ApiError;

export type TicketTopic = 'problem' | 'question' | 'billing' | 'idea';
export type TicketStatus = 'open' | 'answered' | 'closed';

/** تیکت پشتیبانی؛ unread = پاسخی از تیم بوملک که هنوز دیده نشده. */
export interface Ticket {
  id: string;
  topic: TicketTopic;
  subject: string;
  status: TicketStatus;
  unread: boolean;
  createdAt: string;
  updatedAt: string;
  last: { body: string; from: 'user' | 'support' };
}

/** پیوست یک پیام؛ بایت‌ها جدا و فقط وقتی کسی بازش کرد می‌آیند. */
export interface TicketFile {
  id: string;
  name: string;
  mime: string;
  size: number;
}

/** پیوستی که دستگاه می‌فرستد؛ data = بایت‌ها به base64. نوع را خود سرور از بایت‌ها می‌فهمد. */
export interface NewTicketFile {
  name: string;
  data: string;
}

export interface TicketMessage {
  id: string;
  body: string;
  from: 'user' | 'support';
  createdAt: string;
  files: TicketFile[];
}

export interface TicketThread {
  ticket: Ticket;
  messages: TicketMessage[];
}

export interface NewTicket {
  id: string;
  topic: TicketTopic;
  subject: string;
  body: string;
  page: string;
  appVersion: string;
  platform: string;
  files?: NewTicketFile[];
}

export type Registration = { step: 'details' | 'join' | 'trial'; name: string; officeName: string; city: string };
export type SignupProof = { signupToken: string; invite: InviteInfo | null; registration?: Registration };
export type VerifyResult = { existing: true } | { session: Session } | SignupProof;

export interface AuthApi {
  requestOtp(phone: string, intent?: 'signup'): Promise<{ retryAfter: number }>;
  /** ورود اصلی: شماره و رمز عبور. شمارهٔ بی‌حساب و رمز اشتباه هر دو `wrong` می‌دهند. */
  login(phone: string, password: string, deviceName: string): Promise<Session | SignupProof>;
  verify(phone: string, code: string, deviceName: string, intent?: 'signup', password?: string): Promise<VerifyResult>;
  saveRegistration(signupToken: string, progress: Registration, password?: string): Promise<void>;
  /** ورودی که به سقف دستگاه خورد: دستگاه انتخاب‌شده بیرون می‌رود و همین دستگاه وارد می‌شود. */
  replaceDevice(ticket: string, deviceId: string): Promise<Session>;
  /** دفتر تازه با دوره رایگان پیش‌فرض سرور شروع می‌کند. */
  signup(signupToken: string, name: string, officeName: string, city: string, password: string, deviceName: string): Promise<Session>;
  /** پلن‌ها و مدت‌های فروشی؛ عمومی، پیش از ورود هم (برای نمایش اختیاری قیمت‌ها). */
  plans(): Promise<Catalog>;
  /** رمز تازه؛ `current` لازم نیست اگر این دستگاه همین چند دقیقه پیش با کد پیامکی وارد شده باشد. */
  setPassword(accessToken: string, password: string, current?: string): Promise<void>;
  refresh(refreshToken: string): Promise<Session>;
  /** این دستگاه از حساب بیرون می‌رود؛ با توکن تمدید، تا بعد از قطعی هم بشود دوباره فرستادش. */
  logout(refreshToken: string): Promise<void>;
  devices(accessToken: string): Promise<Device[]>;
  removeDevice(accessToken: string, id: string): Promise<void>;
  /** نام شما و نام و شهر دفتر روی سرور، تا دستگاه‌های دیگر دفتر هم ببینند. */
  updateProfile(accessToken: string, p: ProfilePatch): Promise<ProfileReply>;
  /** نظر کاربر برای تیم بوملک (ابزار بتا). */
  sendFeedback(accessToken: string, f: { id: string; kind: string; body: string; page: string; appVersion: string; platform: string }): Promise<void>;
  /** تیکت‌های پشتیبانی همین کاربر، تازه‌ترین اول. */
  tickets(accessToken: string): Promise<Ticket[]>;
  /** پیام‌های یک تیکت؛ باز کردنش پاسخ تازه را «دیده‌شده» می‌کند. */
  ticket(accessToken: string, id: string): Promise<TicketThread>;
  /** تعداد تیکت‌هایی که پاسخ دیده‌نشده دارند (نشانِ کنار «پشتیبانی»). */
  unreadTickets(accessToken: string): Promise<number>;
  /** شناسه را دستگاه می‌سازد تا دوباره فرستادن تیکت تکراری نسازد. */
  openTicket(accessToken: string, t: NewTicket): Promise<TicketThread>;
  replyTicket(accessToken: string, id: string, m: { id: string; body: string; files?: NewTicketFile[] }): Promise<TicketThread>;
  closeTicket(accessToken: string, id: string): Promise<TicketThread>;
  /** بایت‌های یک پیوست، برای ذخیره روی دستگاه. */
  ticketFile(accessToken: string, ticketId: string, fileId: string): Promise<Blob>;
  /** خطاهای برنامه روی این دستگاه (تا ۱۰ تا در هر درخواست). */
  reportErrors(accessToken: string, errors: Array<{ message: string; stack: string; page: string; count: number; appVersion: string; platform: string }>): Promise<void>;
  /** شمارهٔ دعوت‌شده بعد از کد درست: نام و رمز، و عضو دفتر می‌شود. */
  join(signupToken: string, name: string, password: string, deviceName: string): Promise<Session>;
  /** کسی که دفتر خودش را دارد به دفتر دعوت‌کننده می‌رود (فقط اگر در دفتر فعلی‌اش تنهاست). */
  acceptInvite(accessToken: string): Promise<Session>;
  declineInvite(accessToken: string): Promise<void>;
  team(accessToken: string): Promise<Team>;
  invite(accessToken: string, i: NewInvite): Promise<void>;
  cancelInvite(accessToken: string, phone: string): Promise<void>;
  updateMember(accessToken: string, id: string, p: { role?: Role; seeOwnerPhones?: boolean }): Promise<void>;
  removeMember(accessToken: string, id: string): Promise<void>;
  /** اشتراک دفتر، پلن‌ها و رسیدها، با مجوز تازه. */
  billing(accessToken: string): Promise<Billing>;
  /**
   * شروع پرداخت (فقط مدیر)؛ مبلغ را سرور از پلن حساب می‌کند. payUrl خالی = پیش‌نمایش بی‌درگاه.
   * back = مبدأ همین برنامهٔ وب تا بانک کاربر را به آن برگرداند؛ نسخهٔ ویندوز نمی‌فرستد.
   */
  /** theme: پوستهٔ فعلی برنامه تا صفحهٔ برگشت از درگاه هم همان باشد. */
  /** amount: مبلغی که کاربر دیده؛ سرور اگر حساب خودش فرق کند price_changed می‌دهد. payUrl خالی: اعتبار کافی بود و پرداخت همان لحظه انجام شد. */
  discount(accessToken: string, plan: PlanId, code: string): Promise<{ discount: number; until: string; shared?: boolean }>;
  checkout(accessToken: string, plan: PlanId, period: Period, seats?: number, back?: string, theme?: 'light' | 'dark', amount?: number, code?: string): Promise<{ id: string; payUrl: string }>;
  /** وضعیت یک پرداخت؛ بعد از پرداخت مجوز تازه هم دارد. */
  payment(accessToken: string, id: string): Promise<Receipt & { license: string | null }>;
  /** صحبت ضبط‌شده → متن و فیلدهای فرم (صدا base64؛ hints نام محله‌های دفتر برای املای درست). */
  voiceFill<F extends VoiceForm>(accessToken: string, v: { form: F; audio: string; mime: string; hints: string[]; places?: string[] }): Promise<VoiceFill<F>>;
  /** متن نوشته یا چسبانده‌شده (مثلاً آگهی دیوار) → فیلدهای فرم. */
  textFill<F extends VoiceForm>(accessToken: string, v: { form: F; text: string; hints: string[]; places?: string[] }): Promise<VoiceFill<F>>;
  /** لینک آگهی دیوار یا شیپور → متن آگهی (برای دیدن و درست کردن) و فیلدهای فایل. */
  linkFill(accessToken: string, v: { url: string; hints: string[]; places?: string[] }): Promise<VoiceFill<'listing'> & { description: string }>;
}

export interface VoiceFill<F extends VoiceForm = VoiceForm> {
  ticket?: string;
  transcript: string;
  fields: VoiceDraft<F>;
}

const CODES: readonly string[] = [
  'account_exists', 'bad_phone', 'bad_code', 'bad_name', 'bad_password', 'wrong', 'expired', 'too_many', 'sms_failed', 'unauthorized', 'not_found', 'bad_photo',
  'forbidden', 'no_seat', 'member', 'last_manager', 'self', 'not_alone',
  'upgrade_required', 'subscription', 'too_small', 'no_gateway', 'gateway', 'code_limit', 'code_pending', 'not_for_sale', 'downgrade', 'price_changed', 'renew_early', 'term_locked', 'device_limit', 'no_ai', 'ai_failed', 'bad_audio', 'bad_text', 'bad_link', 'link_failed', 'not_property', 'closed', 'bad_file', 'too_big', 'quota',
];

/** یک درخواست به سرور بوملک؛ قطع اینترنت ApiError('offline') و 401 ApiError('unauthorized') می‌شود. */
export async function request<T>(root: string, method: 'GET' | 'POST' | 'DELETE', path: string, body?: object, token?: string, timeoutMs = 12_000): Promise<T> {
  let res: Response;
  try {
    res = await fetch(root + path, {
      method,
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      keepalive: path === '/auth/signup/progress',
      // درخواست آویزان روی اینترنت ضعیف نباید صفحه را منتظر نگه دارد.
      signal: AbortSignal.timeout(timeoutMs),
      credentials: 'omit',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('offline');
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as { error?: string; retryAfter?: number; attemptsLeft?: number } & Partial<DeviceLimit>;
  if (res.ok) return data as T;
  if (res.status === 401) throw new ApiError('unauthorized');
  const code = (CODES.includes(data.error ?? '') ? data.error : 'server') as ApiErrorCode;
  const limit = code === 'device_limit' && data.ticket && Array.isArray(data.devices) ? { ticket: data.ticket, seats: data.seats ?? data.devices.length, devices: data.devices } : undefined;
  throw new ApiError(code, data.retryAfter, data.attemptsLeft, limit);
}

export function httpApi(base: string): AuthApi {
  const root = base.replace(/\/+$/, '');
  const call = <T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: object, token?: string) => request<T>(root, method, path, body, token);

  return {
    login: (phone, password, deviceName) => call('POST', '/auth/login', { phone, password, deviceName, resumeSignup: true }),
    requestOtp: (phone, intent) => call('POST', '/auth/otp', { phone, intent }),
    verify: async (phone, code, deviceName, intent, password) => {
      const r = await call<Session | { existing: true } | SignupProof>('POST', '/auth/verify', { phone, code, deviceName, intent, password });
      if ('existing' in r) return r;
      return 'signupToken' in r ? { ...r, invite: r.invite ?? null } : { session: r };
    },
    saveRegistration: (signupToken, progress, password) => call('POST', '/auth/signup/progress', { signupToken, ...progress, password }),
    replaceDevice: (ticket, deviceId) => call('POST', '/auth/devices/replace', { ticket, deviceId }),
    signup: (signupToken, name, officeName, city, password, deviceName) =>
      call('POST', '/auth/signup', { signupToken, name, officeName, ...(city ? { city } : {}), password: password || undefined, deviceName }),
    plans: () => call('GET', '/plans'),
    setPassword: (token, password, current) => call('POST', '/auth/password', { password, ...(current ? { current } : {}) }, token),
    refresh: (refreshToken) => call('POST', '/auth/refresh', { refreshToken }),
    logout: (refreshToken) => call('POST', '/auth/signout', { refreshToken }),
    devices: (token) => call('GET', '/auth/devices', undefined, token),
    removeDevice: (token, id) => call('DELETE', `/auth/devices/${encodeURIComponent(id)}`, undefined, token),
    updateProfile: (token, p) => call('POST', '/auth/profile', p, token),
    sendFeedback: (token, f) => call('POST', '/beta/feedback', f, token),
    reportErrors: (token, errors) => call('POST', '/beta/errors', { errors }, token),
    tickets: async (token) => (await call<{ tickets: Ticket[] }>('GET', '/support/tickets', undefined, token)).tickets,
    ticket: (token, id) => call('GET', `/support/tickets/${encodeURIComponent(id)}`, undefined, token),
    unreadTickets: async (token) => (await call<{ unread: number }>('GET', '/support/unread', undefined, token)).unread,
    // پیوست روی اینترنت کند زمان می‌برد؛ مهلتش بیشتر است.
    openTicket: (token, t) => request(root, 'POST', '/support/tickets', t, token, t.files?.length ? 180_000 : 12_000),
    replyTicket: (token, id, m) => request(root, 'POST', `/support/tickets/${encodeURIComponent(id)}/messages`, m, token, m.files?.length ? 180_000 : 12_000),
    closeTicket: (token, id) => call('POST', `/support/tickets/${encodeURIComponent(id)}/close`, {}, token),
    ticketFile: async (token, id, file) => {
      let res: Response;
      try {
        res = await fetch(`${root}/support/tickets/${encodeURIComponent(id)}/files/${encodeURIComponent(file)}`, {
          headers: { authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(180_000),
          credentials: 'omit',
          cache: 'no-store',
        });
      } catch {
        throw new ApiError('offline');
      }
      if (res.status === 401) throw new ApiError('unauthorized');
      if (!res.ok) throw new ApiError(res.status === 404 ? 'not_found' : 'server');
      return res.blob();
    },
    join: (signupToken, name, password, deviceName) => call('POST', '/auth/join', { signupToken, name, password: password || undefined, deviceName }),
    acceptInvite: (token) => call('POST', '/auth/invite/accept', {}, token),
    declineInvite: (token) => call('POST', '/auth/invite/decline', {}, token),
    team: (token) => call('GET', '/team', undefined, token),
    invite: (token, i) => call('POST', '/team/invites', i, token),
    cancelInvite: (token, phone) => call('DELETE', `/team/invites/${encodeURIComponent(phone)}`, undefined, token),
    updateMember: (token, id, p) => call('POST', `/team/members/${encodeURIComponent(id)}`, p, token),
    removeMember: (token, id) => call('DELETE', `/team/members/${encodeURIComponent(id)}`, undefined, token),
    billing: (token) => call('GET', '/billing', undefined, token),
    discount: (token, plan, code) => call('POST', '/billing/discount', { plan, code }, token),
    checkout: (token, plan, period, seats, back, theme, amount, code) =>
      call('POST', '/billing/checkout', { plan, period, ...(code ? { code } : {}), ...(seats ? { seats } : {}), ...(back ? { back } : {}), ...(theme ? { theme } : {}), ...(amount !== undefined ? { amount } : {}) }, token),
    payment: (token, id) => call('GET', `/billing/payments/${encodeURIComponent(id)}`, undefined, token),
    // دو گام هوش مصنوعی (گفتار به متن، متن به فیلد) روی اینترنت کند بیشتر از ۱۲ ثانیه طول می‌کشد.
    voiceFill: async (token, v) => {
      const r = await request<VoiceFill>(root, 'POST', '/ai/voice', v, token, 90_000);
      // پاسخ سرور هم دوباره پاک‌سازی می‌شود تا فرم هیچ‌وقت مقدار عجیب نگیرد.
      return { ticket: r.ticket, transcript: r.transcript, fields: cleanVoiceDraft(v.form, r.fields) };
    },
    textFill: async (token, v) => {
      const r = await request<VoiceFill>(root, 'POST', '/ai/text', v, token, 60_000);
      return { transcript: r.transcript, fields: cleanVoiceDraft(v.form, r.fields) };
    },
    linkFill: async (token, v) => {
      const r = await request<VoiceFill & { description?: string }>(root, 'POST', '/ai/link', v, token, 60_000);
      return { ticket: r.ticket, transcript: r.transcript, fields: cleanVoiceDraft('listing', r.fields), description: typeof r.description === 'string' ? r.description.slice(0, 2000) : '' };
    },
  };
}

/**
 * سرور خیالی برای پیش‌نمایش و آزمایش رابط، بدون اینترنت (VITE_KELID_API_URL=demo).
 * پیامک فقط در آزمون مرورگر شبیه‌سازی می‌شود. شمارهٔ ۰۹۱۲۰۰۰۰۰۰۰ با رمز ۱۲۳۴۵۶۷۸ از قبل حساب دارد و هر شماره‌ای که ثبت‌نام کند در همین مرورگر به یاد می‌ماند.
 */
function demoApi(): AuthApi {
  const testOtp = import.meta.env.DEV && import.meta.env.VITE_E2E_OTP;
  let catalog = DEFAULT_CATALOG;
  const loadPlans = async () => {
    if (DEMO_CATALOG_URL) {
      const c = await request<Catalog>(DEMO_CATALOG_URL, 'GET', '/plans');
      if (!c.plans?.length || !c.terms?.length) throw new ApiError('offline');
      catalog = { ...c, plans: c.plans };
    }
    return structuredClone(catalog);
  };
  const verifyCode = async (phone: string, plan: string, code: string) => {
    if (!DEMO_CATALOG_URL) throw new ApiError('bad_code');
    const rule = await request<{ discount: number; until: string; shared?: boolean; campaign?: string; perPhone?: number | null }>(
      DEMO_CATALOG_URL, 'POST', '/billing/discount', { plan, code },
    );
    const scope = rule.shared ? phone : 'office.' + officeOf(phone);
    const key = rule.campaign ? 'kelid.demo.code.' + scope + '.' + rule.campaign : undefined;
    if (key && rule.perPhone != null) {
      const used = Number(localStorage.getItem(key) ?? 0);
      if (used >= rule.perPhone) throw new ApiError('code_limit');
      const held = [...pending.values()].filter((p) => p.key === key && !p.receipt && Date.now() - p.at < 30 * 60_000).length;
      if (used + held >= rule.perPhone) throw new ApiError('code_pending');
    }
    return { discount: rule.discount, until: rule.until, shared: rule.shared, key };
  };
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let tries = 0;
  let pwdFails = 0;
  // حساب‌های پیش‌نمایش در همین مرورگر می‌مانند تا «ثبت‌نام، خروج، ورود دوباره» مثل سرور واقعی کار کند.
  // فقط پیش‌نمایش: رمز ساده در حافظهٔ مرورگر می‌ماند؛ سرور واقعی فقط هش scrypt نگه می‌دارد.
  // officeId/role فقط برای همکارِ دعوت‌شده؛ بقیه مدیر دفتر خودشان‌اند.
  type Account = { name: string; office: string; city?: string; rentRate?: number; password?: string; demoProof?: string; officeId?: string; role?: Role; seeOwnerPhones?: boolean };
  const KEY = 'kelid.demo.accounts';
  const SEED: Account = { name: 'علی رضایی', office: 'املاک پارسا', password: '12345678' };
  // دفتری که اشتراکش تمام شده، برای دیدن حالت فقط‌خواندنی.
  const EXPIRED: Account = { name: 'مینا کریمی', office: 'املاک آفتاب', password: '12345678' };
  const accounts = (): Record<string, Account> => {
    try {
      return { '09120000000': SEED, '09120000001': EXPIRED, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Account>) };
    } catch {
      return { '09120000000': SEED, '09120000001': EXPIRED };
    }
  };
  const remember = (phone: string, a: Account) => {
    try {
      const mine = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Account>;
      localStorage.setItem(KEY, JSON.stringify({ ...mine, [phone]: a }));
    } catch {
      // حافظهٔ مرورگر بسته است؛ پیش‌نمایش فقط تا بستن صفحه یادش می‌ماند.
    }
  };
  let verified = '';
  // Preview only. Keep unfinished test accounts separate from signed-in demo offices.
  const draftKey = (phone: string) => 'kelid.demo.registration.' + phone;
  const draft = (phone: string) => JSON.parse(localStorage.getItem(draftKey(phone)) ?? 'null') as { registration: Registration; demoProof: string } | null;
  async function demoProof(phone: string, value: string) {
    const bytes = new TextEncoder();
    const secret = await crypto.subtle.importKey('raw', bytes.encode(value), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes.encode('demo-' + phone), iterations: 100000 }, secret, 256);
    return btoa(String.fromCharCode(...new Uint8Array(bits)));
  }
  const matches = async (a: Account, phone: string, value: string) => a.demoProof
    ? await demoProof(phone, value) === a.demoProof
    : !!a.password && a.password === value;
  const devices: Device[] = [
    { id: 'd-phone', name: 'گوشی اندروید', createdAt: new Date(Date.now() - 864e5 * 12).toISOString(), lastSeenAt: new Date(Date.now() - 36e5 * 3).toISOString(), current: false },
    { id: 'd-laptop', name: 'لپ‌تاپ دفتر', createdAt: new Date(Date.now() - 864e5 * 30).toISOString(), lastSeenAt: new Date(Date.now() - 36e5 * 26).toISOString(), current: false },
  ];
  // دستگاه‌های همکاران دفتر نمونه؛ با دو دستگاه بالا دفتر پنج‌نفره پر است تا صفحهٔ سقف دستگاه دیده شود.
  const mateDevices: OfficeDevice[] = [
    { id: 'd-maryam-pc', name: 'Chrome روی ویندوز', owner: 'مریم احمدی', mine: false, locked: false, createdAt: new Date(Date.now() - 864e5 * 20).toISOString(), lastSeenAt: new Date(Date.now() - 36e5 * 1).toISOString() },
    { id: 'd-maryam-phone', name: 'گوشی اندروید', owner: 'مریم احمدی', mine: false, locked: false, createdAt: new Date(Date.now() - 864e5 * 9).toISOString(), lastSeenAt: new Date(Date.now() - 36e5 * 5).toISOString() },
    { id: 'd-reza', name: 'آیفون', owner: 'رضا کاظمی', mine: false, locked: false, createdAt: new Date(Date.now() - 864e5 * 40).toISOString(), lastSeenAt: new Date(Date.now() - 36e5 * 75).toISOString() },
  ];
  const officeOf = (phone: string) => accounts()[phone]?.officeId ?? (phone === '09120000000' ? 'o1' : `o${phone}`);
  const phoneOf = (token: string) => (token.startsWith('demo:') ? token.slice('demo:'.length) : '');
  // همکاران دفتر نمونه؛ فقط تا بستن صفحه. شمارهٔ ۰۹۱۳۰۰۰۰۰۰۰ دعوت شده و با کد پیامکی به دفتر می‌پیوندد.
  const ago = (h: number) => new Date(Date.now() - h * 36e5).toISOString();
  const teams: Record<string, Team> = {
    o1: {
      seats: 5,
      members: [
        { id: 'u09120000000', name: 'علی رضایی', phone: '09120000000', role: 'manager', seeOwnerPhones: true, lastSeenAt: ago(0) },
        { id: 'u09121234567', name: 'مریم احمدی', phone: '09121234567', role: 'agent', seeOwnerPhones: true, lastSeenAt: ago(2) },
        { id: 'u09351112233', name: 'رضا کاظمی', phone: '09351112233', role: 'agent', seeOwnerPhones: false, lastSeenAt: ago(75) },
      ],
      invites: [{ phone: '09130000000', name: 'سارا نوری', role: 'agent', seeOwnerPhones: false, invitedBy: 'علی رضایی', createdAt: ago(20) }],
    },
  };
  const teamOf = (phone: string): Team => {
    const office = officeOf(phone);
    const a = accounts()[phone];
    teams[office] ??= { seats: 5, members: [{ id: `u${phone}`, name: a?.name ?? '', phone, role: 'manager', seeOwnerPhones: true, lastSeenAt: ago(0) }], invites: [] };
    const team = teams[office]!;
    team.seats = subOf(office).seats;
    return team;
  };
  const managerTeam = (token: string): Team => {
    const phone = phoneOf(token);
    if (!accounts()[phone]) throw new ApiError('unauthorized');
    const t = teamOf(phone);
    if (t.members.find((m) => m.phone === phone)?.role !== 'manager') throw new ApiError('forbidden');
    return t;
  };
  const inviteFor = (phone: string): { office: string; invite: Invite } | null => {
    for (const [office, t] of Object.entries(teams)) {
      const invite = t.invites.find((i) => i.phone === phone);
      if (invite) return { office, invite };
    }
    return null;
  };
  // سقف دستگاه دفتر نمونه، مثل سرور واقعی: دفتر پر است و اول باید یک دستگاه خارج شود.
  let waiting = '';
  const freeDevice = (phone: string) => {
    waiting = phone;
    if (officeOf(phone) !== 'o1') return;
    const owner = accounts()[phone]?.name ?? '';
    const live: OfficeDevice[] = [...devices.filter((d) => !d.current).map(({ current: _c, ...d }) => ({ ...d, owner, mine: true, locked: false })), ...mateDevices];
    const seats = teamOf(phone).seats;
    if (live.length >= seats) throw new ApiError('device_limit', undefined, undefined, { ticket: 'demo-device', seats, devices: live });
  };
  const session = (phone: string): Session => {
    const a = accounts()[phone] ?? { name: '', office: '' };
    if (!devices.some((d) => d.current)) devices.unshift({ id: 'd-this', name: deviceLabel(), createdAt: new Date().toISOString(), lastSeenAt: new Date().toISOString(), current: true });
    return {
      accessToken: `demo:${phone}`,
      accessExpiresIn: 900,
      refreshToken: `demo-refresh:${phone}`,
      deviceId: 'd-this',
      user: { id: `u${phone}`, name: a.name, phone, hasPassword: !!(a.password || a.demoProof), role: a.role ?? 'manager', seeOwnerPhones: (a.role ?? 'manager') === 'manager' || !!a.seeOwnerPhones },
      // هر حساب دفتر خودش را دارد، مثل سرور واقعی.
      office: { id: officeOf(phone), name: a.office, city: a.city ?? '', rentRate: a.rentRate ?? null },
      invite: null,
      license: demoLicense(officeOf(phone)),
    };
  };

  // اشتراک پیش‌نمایش: دفتر نمونه پنج روز آزمایشی مانده دارد تا یادآوری دیده شود. در همین مرورگر می‌ماند.
  type DemoSub = { usage?: import('@kelid/core').FreeLimits; plan: PlanId; trial: boolean; expiresAt: string; seats: number; payments: Receipt[] };
  const BILL = 'kelid.demo.billing';
  const DAY = 864e5;
  const subs = (): Record<string, DemoSub> => {
    try {
      return JSON.parse(localStorage.getItem(BILL) ?? '{}') as Record<string, DemoSub>;
    } catch {
      return {};
    }
  };
  const subOf = (office: string): DemoSub => {
    const known = subs()[office];
    if (known && Date.parse(known.expiresAt) <= Date.now()) return { ...known, plan: 'free', trial: false, seats: 1 };
    if (known) return known;
    const days = office === 'o1' ? 5 : office === 'o09120000001' ? -3 : catalog.trialDays ?? TRIAL_DAYS;
    const sub: DemoSub = { plan: 'office', trial: office !== 'o09120000001', expiresAt: new Date(Date.now() + days * DAY).toISOString(), seats: 5, payments: [] };
    saveSub(office, sub);
    return days > 0 ? sub : { ...sub, plan: 'free', trial: false, seats: 1 };
  };
  const saveSub = (office: string, sub: DemoSub) => {
    try {
      localStorage.setItem(BILL, JSON.stringify({ ...subs(), [office]: sub }));
    } catch {
      /* فقط تا بستن صفحه */
    }
  };
  // پیش‌نمایش امضا ندارد؛ برنامه در حالت demo امضا را نمی‌سنجد.
  const demoLicense = (office: string) => {
    const s = subOf(office);
    const iat = Math.floor(Date.now() / 1000);
    return `${encodeLicense({ v: 1, off: office, plan: s.plan, seats: s.seats, trial: s.trial, exp: Math.floor(Date.parse(s.expiresAt) / 1000), iat, chk: iat + 14 * 86_400, used: s.usage, fileLimit: catalog.plans.find(p => p.id === s.plan)?.fileLimit, fallback: catalog.plans.find((p) => p.id === 'free')?.freeLimits })}.demo`;
  };
  const demoPlan = (id: string) => catalog.plans.find((x) => x.id === id) ?? catalog.plans[0]!;
  const pending = new Map<string, { office: string; plan: Plan; period: Term; seats: number; amount: number; credit: number; days: number; at: number; key?: string; receipt?: Receipt }>();
  // نرخ روزانهٔ اشتراک پیش‌نمایش: آخرین خرید همان پلن، وگرنه ارزان‌ترین مدت فهرست.
  const demoDayValue = (s: DemoSub) => {
    if (s.trial || s.plan === 'free') return 0;
    const last = s.payments.find((x) => x.plan === s.plan && x.status === 'paid');
    const t = catalog.terms.find((x) => x.id === last?.period) ?? bestTerm(catalog.terms)!;
    return last ? (last.amount + (last.credit ?? 0)) / termDays(t) : priceOf(demoPlan(s.plan), t, s.seats) / termDays(t);
  };
  const demoPeriod = (s: DemoSub) => (s.trial ? null : (s.payments.find((x) => x.plan === s.plan && x.status === 'paid')?.period ?? null));
  const signupInvite = (phone: string) => {
    const found = inviteFor(phone);
    const office = found ? (found.office === 'o1' ? 'املاک پارسا' : (Object.values(accounts()).find((a) => a.officeId === found.office)?.office ?? '')) : '';
    return found ? { officeName: office, invitedBy: found.invite.invitedBy, name: found.invite.name, role: found.invite.role } : null;
  };
  const userOf = (token: string) => {
    const phone = phoneOf(token);
    const a = accounts()[phone];
    if (!a) throw new ApiError('unauthorized');
    return { phone, office: officeOf(phone), manager: (a.role ?? 'manager') === 'manager' };
  };

  return {
    async login(phone, password) {
      await wait(450);
      if (!/^09\d{9}$/.test(phone)) throw new ApiError('bad_phone');
      if (pwdFails >= 5) throw new ApiError('too_many', 900);
      const a = accounts()[phone];
      const pending = !a && draft(phone);
      if (pending && pending.demoProof === await demoProof(phone, password)) {
        verified = phone;
        pwdFails = 0;
        return { signupToken: 'demo-ticket', registration: pending.registration, invite: signupInvite(phone) };
      }
      if (!a || !await matches(a, phone, password)) {
        pwdFails++;
        throw new ApiError('wrong');
      }
      pwdFails = 0;
      freeDevice(phone);
      return session(phone);
    },
    async requestOtp(phone, intent) {
      if (!testOtp) throw new ApiError('sms_failed');
      await wait(500);
      if (!/^09\d{9}$/.test(phone)) throw new ApiError('bad_phone');
      if (intent === 'signup' && (accounts()[phone] || draft(phone))) throw new ApiError('account_exists');
      verified = '';
      tries = 0;
      return { retryAfter: 60 };
    },
    async verify(phone, code, _deviceName, intent, password) {
      await wait(450);
      if (!testOtp || code !== testOtp) {
        tries++;
        if (tries >= 5) throw new ApiError('expired');
        throw new ApiError('wrong', undefined, 5 - tries);
      }
      if (accounts()[phone]) {
        if (intent === 'signup') return { existing: true };
        freeDevice(phone);
        return { session: session(phone) };
      }
      verified = phone;
      const found = inviteFor(phone);
      if (intent === 'signup' && draft(phone)) return { existing: true };
      if (intent === 'signup' && password) {
        const registration = { name: '', officeName: '', city: '', step: found ? 'join' : 'details' };
        localStorage.setItem(draftKey(phone), JSON.stringify({ registration, demoProof: await demoProof(phone, password) }));
      }
      return { signupToken: 'demo-ticket', registration: draft(phone)?.registration, invite: signupInvite(phone) };
    },
    async saveRegistration(_ticket, registration, password) {
      if (!verified || accounts()[verified]) throw new ApiError('expired');
      const proof = draft(verified)?.demoProof ?? (password && await demoProof(verified, password));
      if (!proof) throw new ApiError('expired');
      localStorage.setItem(draftKey(verified), JSON.stringify({ registration, demoProof: proof }));
    },
    async signup(_t, name, officeName, city, password) {
      await wait(500);
      if (!verified) throw new ApiError('expired');
      if (accounts()[verified]) throw new ApiError('account_exists');
      const proof = draft(verified)?.demoProof;
      if (!proof && password.length < 8) throw new ApiError('bad_password');
      const { plans } = forSale(catalog);
      const p = plans.find((item) => item.id === TRIAL_PLAN) ?? plans.find((item) => item.id !== 'free');
      if (!p) throw new ApiError('server');
      remember(verified, { name, office: officeName, city, demoProof: proof ?? await demoProof(verified, password) });
      localStorage.removeItem(draftKey(verified));
      saveSub(officeOf(verified), { plan: p.id, trial: true, expiresAt: new Date(Date.now() + (catalog.trialDays ?? TRIAL_DAYS) * DAY).toISOString(), seats: p.seats, payments: [] });
      return session(verified);
    },
    async setPassword(token, password, current) {
      await wait(400);
      const phone = token.startsWith('demo:') ? token.slice('demo:'.length) : '';
      const a = accounts()[phone];
      if (!a) throw new ApiError('unauthorized');
      if (password.length < 8) throw new ApiError('bad_password');
      if (current !== undefined && !await matches(a, phone, current)) throw new ApiError('wrong');
      remember(phone, { ...a, password: undefined, demoProof: await demoProof(phone, password) });
      pwdFails = 0;
    },
    async refresh(token) {
      await wait(200);
      const phone = token.startsWith('demo-refresh:') ? token.slice('demo-refresh:'.length) : '09120000000';
      if (!accounts()[phone]) throw new ApiError('unauthorized');
      return session(phone);
    },
    async replaceDevice(_t, id) {
      await wait(400);
      const i = devices.findIndex((d) => d.id === id && !d.current);
      if (i >= 0) devices.splice(i, 1);
      const j = mateDevices.findIndex((d) => d.id === id);
      if (j >= 0) mateDevices.splice(j, 1);
      freeDevice(waiting);
      return session(waiting);
    },
    async logout() {
      await wait(250);
      const i = devices.findIndex((d) => d.current);
      if (i >= 0) devices.splice(i, 1);
    },
    async devices() {
      await wait(250);
      return devices.slice();
    },
    async removeDevice(_t, id) {
      await wait(250);
      devices.splice(devices.findIndex((d) => d.id === id), 1);
    },
    async join(_t, name, password) {
      await wait(500);
      const found = verified ? inviteFor(verified) : null;
      if (!found) throw new ApiError('not_found');
      const proof = draft(verified)?.demoProof;
      if (!proof && password.length < 8) throw new ApiError('bad_password');
      const { office, invite } = found;
      const t = teams[office]!;
      remember(verified, { name, office: office === 'o1' ? 'املاک پارسا' : '', demoProof: proof ?? await demoProof(verified, password), officeId: office, role: invite.role, seeOwnerPhones: invite.seeOwnerPhones });
      localStorage.removeItem(draftKey(verified));
      t.invites = t.invites.filter((i) => i.phone !== verified);
      t.members.push({ id: `u${verified}`, name, phone: verified, role: invite.role, seeOwnerPhones: invite.seeOwnerPhones, lastSeenAt: new Date().toISOString() });
      return session(verified);
    },
    async acceptInvite() {
      await wait(400);
      throw new ApiError('not_found');
    },
    async declineInvite() {
      await wait(250);
    },
    async team(token) {
      await wait(300);
      const phone = phoneOf(token);
      if (!accounts()[phone]) throw new ApiError('unauthorized');
      return structuredClone(teamOf(phone));
    },
    async invite(token, i) {
      await wait(450);
      const t = managerTeam(token);
      const phone = phoneDigits(i.phone);
      if (!/^09\d{9}$/.test(phone)) throw new ApiError('bad_phone');
      if (!i.name.trim()) throw new ApiError('bad_name');
      if (t.members.some((m) => m.phone === phone)) throw new ApiError('member');
      const others = t.invites.filter((x) => x.phone !== phone);
      if (t.members.length + others.length >= t.seats) throw new ApiError('no_seat');
      t.invites = [...others, { phone, name: i.name.trim(), role: i.role, seeOwnerPhones: i.role === 'manager' || i.seeOwnerPhones, invitedBy: t.members.find((m) => m.phone === phoneOf(token))?.name ?? '', createdAt: new Date().toISOString() }];
    },
    async cancelInvite(token, phone) {
      await wait(250);
      const t = managerTeam(token);
      t.invites = t.invites.filter((x) => x.phone !== phone);
    },
    async updateMember(token, id, p) {
      await wait(300);
      const t = managerTeam(token);
      const m = t.members.find((x) => x.id === id);
      if (!m) throw new ApiError('not_found');
      if (m.role === 'manager' && p.role === 'agent' && t.members.filter((x) => x.role === 'manager').length <= 1) throw new ApiError('last_manager');
      if (p.role) m.role = p.role;
      if (p.seeOwnerPhones !== undefined) m.seeOwnerPhones = p.seeOwnerPhones;
      if (m.role === 'manager') m.seeOwnerPhones = true;
    },
    async removeMember(token, id) {
      await wait(300);
      const t = managerTeam(token);
      const m = t.members.find((x) => x.id === id);
      if (!m) throw new ApiError('not_found');
      if (m.phone === phoneOf(token)) throw new ApiError('self');
      if (m.role === 'manager' && t.members.filter((x) => x.role === 'manager').length <= 1) throw new ApiError('last_manager');
      t.members = t.members.filter((x) => x.id !== id);
    },
    async plans() {
      await wait(200);
      return loadPlans();
    },
    async billing(token) {
      await wait(300);
      const { phone, office } = userOf(token);
      const available = await loadPlans();
      const s = subOf(office);
      const t = teamOf(phone);
      return { ...s, used: t.members.length + t.invites.length, devices: devices.length, ...available, canPay: true, dayValue: demoDayValue(s), period: demoPeriod(s), payments: s.payments, license: demoLicense(office) };
    },
    async discount(token, plan, code) {
      if (!userOf(token).manager) throw new ApiError('forbidden');
      return verifyCode(phoneOf(token), plan, code);
    },
    async checkout(token, plan, period, seats, _back, _theme, amount, code) {
      await wait(500);
      const { phone, office, manager } = userOf(token);
      if (!manager) throw new ApiError('forbidden');
      const t = teamOf(phone);
      const available = await loadPlans();
      const p = available.plans.find((item) => item.id === plan);
      const term = available.terms.find((item) => item.id === period);
      if (!p || p.id === 'free' || !term) throw new ApiError('not_for_sale');
      if (seats !== undefined && seats > (p.extra?.max ?? p.seats)) throw new ApiError('too_small');
      const discount = code ? await verifyCode(phone, plan, code) : null;
      const n = seatsFor(p, seats);
      if (n < t.members.length + t.invites.length) throw new ApiError('too_small');
      const s = subOf(office);
      if (isDowngrade(s, demoPlan(s.plan), p, Date.now(), n)) throw new ApiError('downgrade');
      if (isEarlyRenewal(s, p, Date.now(), n)) throw new ApiError('renew_early');
      const locked = Date.parse(s.expiresAt) > Date.now() ? demoPeriod(s) : null;
      if (locked && locked !== period) throw new ApiError('term_locked');
      const q = quoteOf(s, p, term, Date.now(), demoDayValue(s), n, discount?.discount);
      if (amount !== undefined && amount !== q.amount) throw new ApiError('price_changed');
      const id = `pay-${Date.now()}`;
      // خرید رایگان رسید بانکی نمی‌خواهد.
      const key = discount && q.price < priceOf(p, term, n) ? discount.key : undefined;
      pending.set(id, { office, key, plan: p, period: term, seats: n, amount: q.amount, credit: q.credit, days: q.days, at: Date.now() });
      return { id, payUrl: '' };
    },
    async payment(token, id) {
      await wait(200);
      const { office } = userOf(token);
      const p = pending.get(id);
      if (!p || p.office !== office) throw new ApiError('not_found');
      const { plan, period: term } = p;
      const names = { planName: plan.name, termName: term.name };
      // پیش‌نمایش: «پرداخت» دو ثانیه و نیم بعد خودش انجام می‌شود.
      if (!p.receipt && (!p.amount || Date.now() - p.at > 2500)) {
        if (p.key) localStorage.setItem(p.key, String(Number(localStorage.getItem(p.key) ?? 0) + 1));
        const s = subOf(office);
        const paidAt = new Date();
        const until = new Date(expiryAfter(s, p.credit, p.days, paidAt.getTime())).toISOString();
        p.receipt = { id, plan: plan.id, period: term.id, ...names, seats: p.seats, amount: p.amount, credit: p.credit, status: 'paid', refId: p.amount ? String(Math.floor(1e8 + Math.random() * 9e8)) : null, card: p.amount ? '6037-99**-****-1234' : null, createdAt: new Date(p.at).toISOString(), paidAt: paidAt.toISOString(), expiresAt: until };
        saveSub(office, { plan: plan.id, usage: s.usage, trial: false, expiresAt: until, seats: p.seats, payments: [p.receipt, ...s.payments] });
      }
      if (p.receipt) return { ...p.receipt, license: demoLicense(office) };
      return { id, plan: plan.id, period: term.id, ...names, seats: p.seats, amount: p.amount, credit: p.credit, status: 'pending', refId: null, card: null, createdAt: new Date(p.at).toISOString(), paidAt: null, expiresAt: null, license: null };
    },
    async updateProfile(token, p) {
      await wait(300);
      const phone = token.startsWith('demo:') ? token.slice('demo:'.length) : '';
      const a = accounts()[phone];
      if (!a) throw new ApiError('unauthorized');
      const next = { ...a, name: p.name?.trim() || a.name, office: p.officeName?.trim() || a.office, city: p.city?.trim() || a.city, rentRate: p.rentRate ?? a.rentRate };
      remember(phone, next);
      return { name: next.name, officeName: next.office, city: next.city ?? '', rentRate: next.rentRate ?? null };
    },
    // پیش‌نمایش: نظر و خطا جایی نمی‌روند، فقط در کنسول دیده می‌شوند.
    async sendFeedback(_t, f) {
      await wait(400);
      console.info('[demo feedback]', f.kind, f.body);
    },
    async reportErrors(_t, errors) {
      await wait(100);
      console.info('[demo errors]', errors.length);
    },
    // پیش‌نمایش بی هوش مصنوعی: هر صحبتی یک نمونهٔ ثابت می‌دهد تا رابط دیده شود.
    async voiceFill(_t, v) {
      await wait(1400);
      const sample: Record<VoiceForm, { transcript: string; fields: unknown }> = {
        listing: {
          transcript: 'یه آپارتمان فروشی تو سعادت‌آباد، خیابون سرو، صد و بیست متر، دو خواب، طبقه سوم از پنج طبقه، ساخت ۹۸. پارکینگ و انباری و آسانسور داره. قیمتش هشت و نیم میلیارده، جای چونه داره. مالک آقای رضایی، شماره ۰۹۱۲۳۴۵۶۷۸۹، عصرها جواب میده.',
          fields: { deal: 'sale', kind: 'apartment', neighborhood: 'سعادت‌آباد', street: 'سرو', area: 120, bedrooms: 2, floor: 3, floorsTotal: 5, yearBuilt: 1398, features: ['پارکینگ', 'انباری', 'آسانسور'], total: 8_500_000_000, negotiable: true, ownerName: 'آقای رضایی', ownerPhone: '09123456789', ownerBestTime: 'عصرها' },
        },
        client: {
          transcript: 'خانم احمدی، شماره ۰۹۳۵۱۲۳۴۵۶۷، دنبال آپارتمان رهن و اجاره تو ونک یا جردنه، حدود هشتاد تا صد متر، دو خواب. تا پونصد میلیون رهن و ماهی پونزده میلیون اجاره می‌تونه بده. خیلی فوریه، آخر ماه باید جابه‌جا بشه.',
          fields: { name: 'خانم احمدی', phone: '09351234567', deal: 'rent', kinds: ['apartment'], neighborhoods: ['ونک', 'جردن'], areaMin: 80, areaMax: 100, bedroomsMin: 2, budget: 500_000_000, rent: 15_000_000, temperature: 'hot', waiting: true, notes: 'تا آخر ماه باید جابه‌جا شود.' },
        },
      };
      const s = sample[v.form];
      return { transcript: s.transcript, fields: cleanVoiceDraft(v.form, s.fields) };
    },
    // پیش‌نمایش بی هوش مصنوعی: متن با قاعده‌های خود برنامه پر می‌شود.
    async textFill(_t, v) {
      await wait(600);
      return { transcript: v.text, fields: ruleDraft(v.form, v.text, [...v.hints, ...(v.places ?? [])], jalaliOf(tehranDayKey()).y) };
    },
    // پیش‌نمایش لینک دیوار: یک آگهی نمونه به همان شکلی که سرور از دیوار می‌سازد.
    async linkFill(_t, v) {
      await wait(900);
      if (!/^https?:\/\/(www\.)?(divar\.ir|sheypoor\.com)\/v\//.test(v.url.trim())) throw new ApiError('bad_link');
      const text = ['فروش', 'آپارتمان ۹۵ متری نوساز', 'در محله سعادت‌آباد', 'خیابان سرو', '۹۵ متر، سال ساخت ۱۴۰۱، ۲ خواب', 'قیمت کل ۸٬۹۰۰٬۰۰۰٬۰۰۰ تومان', 'طبقه ۳ از ۵', 'آسانسور دارد، پارکینگ دارد، انباری دارد', 'نورگیر، کابینت‌های تازه، مشاعات تمیز.'].join('\n');
      const description = 'نورگیر، کابینت‌های تازه، مشاعات تمیز.';
      return { transcript: text, fields: { ...ruleDraft('listing', text, [...v.hints, ...(v.places ?? [])], jalaliOf(tehranDayKey()).y), description }, description };
    },
    // پیش‌نمایش پشتیبانی: تیکت‌ها در همین مرورگر می‌مانند و «تیم بوملک» چند ثانیه بعد خودش جواب می‌دهد.
    async tickets() {
      await wait(250);
      return demoTickets().map((t) => t.ticket);
    },
    async ticket(_t, id) {
      await wait(200);
      const list = demoTickets();
      const t = list.find((x) => x.ticket.id === id);
      if (!t) throw new ApiError('not_found');
      t.ticket.unread = false;
      saveDemoTickets(list);
      return structuredClone(t);
    },
    async unreadTickets() {
      await wait(100);
      return demoTickets().filter((t) => t.ticket.unread).length;
    },
    async openTicket(_t, n) {
      await wait(400);
      const list = demoTickets();
      const had = list.find((x) => x.ticket.id === n.id);
      if (had) return structuredClone(had);
      const at = new Date().toISOString();
      const t: TicketThread = {
        ticket: { id: n.id, topic: n.topic, subject: n.subject.trim(), status: 'open', unread: false, createdAt: at, updatedAt: at, last: { body: n.body.trim(), from: 'user' } },
        messages: [{ id: n.id, body: n.body.trim(), from: 'user', createdAt: at, files: demoFiles(n.files) }],
      };
      saveDemoTickets([t, ...list]);
      demoAnswerLater(n.id);
      return structuredClone(t);
    },
    async replyTicket(_t, id, m) {
      await wait(300);
      const list = demoTickets();
      const t = list.find((x) => x.ticket.id === id);
      if (!t) throw new ApiError('not_found');
      if (!t.messages.some((x) => x.id === m.id)) {
        if (t.ticket.status === 'closed') throw new ApiError('closed');
        const at = new Date().toISOString();
        t.messages.push({ id: m.id, body: m.body.trim(), from: 'user', createdAt: at, files: demoFiles(m.files) });
        t.ticket = { ...t.ticket, status: 'open', unread: false, updatedAt: at, last: { body: m.body.trim(), from: 'user' } };
        saveDemoTickets(list);
        demoAnswerLater(id);
      }
      return structuredClone(t);
    },
    async closeTicket(_t, id) {
      await wait(300);
      const list = demoTickets();
      const t = list.find((x) => x.ticket.id === id);
      if (!t) throw new ApiError('not_found');
      t.ticket = { ...t.ticket, status: 'closed', unread: false, updatedAt: new Date().toISOString() };
      saveDemoTickets(list);
      return structuredClone(t);
    },
    async ticketFile(_t, _id, file) {
      await wait(200);
      const data = demoFileData.get(file);
      if (!data) throw new ApiError('not_found');
      return new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]);
    },
  };
}

const DEMO_TICKETS = 'kelid.demo.tickets';

function demoTickets(): TicketThread[] {
  try {
    const v = JSON.parse(localStorage.getItem(DEMO_TICKETS) ?? 'null') as TicketThread[] | null;
    // تیکت‌های پیش‌نمایشِ پیش از پیوست، فهرست فایل ندارند.
    if (Array.isArray(v)) return v.map((t) => ({ ...t, messages: t.messages.map((m) => ({ ...m, files: (m as Partial<TicketMessage>).files ?? [] })) }));
  } catch {
    // حافظهٔ مرورگر در دسترس نیست؛ همان نمونه.
  }
  // یک تیکت پاسخ‌داده تا نشان «پاسخ تازه» در پیش‌نمایش هم دیده شود.
  const at = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
  return [
    {
      ticket: { id: 'demo-ticket-1', topic: 'question', subject: 'چاپ برگه فایل برای مشتری', status: 'answered', unread: true, createdAt: at(26), updatedAt: at(3), last: { body: 'سلام، در صفحه هر فایل دکمه «چاپ» بالای صفحه است.', from: 'support' } },
      messages: [
        { id: 'demo-ticket-1', body: 'سلام، چطور برگه یک فایل را برای مشتری چاپ کنم؟', from: 'user', createdAt: at(26), files: [] },
        { id: 'demo-ticket-1-a', body: 'سلام، در صفحه هر فایل دکمه «چاپ» بالای صفحه است. اگر عکس‌ها را هم بخواهید، گزینه «با عکس» را بزنید.', from: 'support', createdAt: at(3), files: [] },
      ],
    },
  ];
}

// بایت پیوست‌های پیش‌نمایش فقط تا بستن صفحه می‌مانند؛ حافظهٔ مرورگر برای فایل جا ندارد.
const demoFileData = new Map<string, string>();
function demoFiles(files: NewTicketFile[] | undefined): TicketFile[] {
  return (files ?? []).map((f) => {
    const id = crypto.randomUUID();
    demoFileData.set(id, f.data);
    const ext = f.name.toLowerCase().split('.').pop() ?? '';
    const mime = ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', pdf: 'application/pdf', txt: 'text/plain' } as Record<string, string>)[ext] ?? 'application/octet-stream';
    return { id, name: f.name, mime, size: Math.floor((f.data.length * 3) / 4) };
  });
}

function saveDemoTickets(list: TicketThread[]) {
  try {
    localStorage.setItem(DEMO_TICKETS, JSON.stringify(list));
  } catch {
    // پیش‌نمایش بی حافظه هم کار می‌کند، فقط چیزی نمی‌ماند.
  }
}

function demoAnswerLater(id: string) {
  setTimeout(() => {
    const list = demoTickets();
    const t = list.find((x) => x.ticket.id === id);
    if (!t || t.ticket.status !== 'open') return;
    const at = new Date().toISOString();
    const body = 'سلام، پیامتان رسید. همکاران ما بررسی می‌کنند و همین‌جا جواب می‌دهند.';
    t.messages.push({ id: `${id}-${t.messages.length}`, body, from: 'support', createdAt: at, files: [] });
    t.ticket = { ...t.ticket, status: 'answered', unread: true, updatedAt: at, last: { body, from: 'support' } };
    saveDemoTickets(list);
  }, 6_000);
}

export const DEMO_CATALOG_URL = import.meta.env.DEV ? (import.meta.env.VITE_DEMO_CATALOG_URL as string | undefined)?.replace(/\/+$/, '') : undefined;
export const API_URL = (import.meta.env.VITE_KELID_API_URL as string | undefined) || null;

export function apiFromEnv(): AuthApi | null {
  const url = API_URL;
  if (!url) return null;
  return import.meta.env.DEV && url === 'demo' ? demoApi() : httpApi(url);
}

/** نامی که در فهرست «دستگاه‌های وارد شده» دیده می‌شود. */
export function deviceLabel(): string {
  if (typeof window !== 'undefined' && window.kelid) return 'کامپیوتر (برنامه ویندوز)';
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  if (/iPhone/.test(ua)) return 'آیفون';
  if (/iPad/.test(ua)) return 'آیپد';
  if (/Android/.test(ua)) return /Mobile/.test(ua) ? 'گوشی اندروید' : 'تبلت اندروید';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'مرورگر';
  const os = /Windows/.test(ua) ? 'ویندوز' : /Mac OS/.test(ua) ? 'مک' : /Linux/.test(ua) ? 'لینوکس' : '';
  return os ? `${browser} روی ${os}` : browser;
}
