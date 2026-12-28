import type { MagPost, MagPage, MagQuery, MagSave } from '@kelid/core/mag';
import { addDays, tehranDayKey } from '@kelid/core/jalali';
import { vendorSections, type VendorAccess, type VendorRole } from '@kelid/core/vendorAccess';
import { extensionStart, planCapacityError, activePlan, maxDiscount, type TimedDiscount, type CodeDiscount, type PlanIcon, priceOf, type Period, type Plan, type PlanId, type Term } from '@kelid/core/plans';
import { normalizeForSearch, toEnDigits } from '@kelid/core/persian';
import { demoCatalogId, demoCodeHash, readDemoCatalog, saveDemoCatalog, SHARED_CODE } from './demoCatalog';

// همه تماس‌های پنل با سرور (apps/server/src/admin/routes.ts). VITE_ADMIN_API_URL=demo = داده نمایشی برای پیش‌نمایش.

export type OfficeStatus = 'trial' | 'active' | 'ending' | 'expired' | 'suspended';
export type PaymentStatus = 'paid' | 'pending' | 'failed' | 'canceled';

export interface Admin extends VendorAccess {
  id: string;
  name: string;
  phone: string;
}

export interface Office {
  id: string;
  name: string;
  /** دفتر آزمایشی بتا */
  pilot: boolean;
  plan: string;
  trial: boolean;
  status: OfficeStatus;
  expiresAt: string;
  seats: number;
  members: number;
  createdAt: string;
  lastSeenAt: string | null;
  suspendedAt: string | null;
  suspendReason: string | null;
  /** تومان */
  paidTotal: number;
  manager: { name: string; phone: string } | null;
}

export interface Payment {
  id: string;
  plan: string;
  period: Period;
  /** تومان */
  amount: number;
  gateway: string;
  status: PaymentStatus;
  refId: string | null;
  card: string | null;
  createdAt: string;
  paidAt: string | null;
}

export interface Note {
  id: string;
  kind: 'note' | 'extend' | 'suspend' | 'resume';
  body: string;
  createdAt: string;
  admin: string;
}

export interface Member {
  id: string;
  name: string;
  phone: string;
  role: 'manager' | 'agent';
  createdAt: string;
  lastSeenAt: string | null;
}

export interface OfficeDetail {
  usage: { listings: number; clients: number; voice: number; divar: number; sheypoor: number };
  office: Office;
  members: Member[];
  invites: Array<{ name: string; phone: string; role: string; createdAt: string }>;
  payments: Payment[];
  notes: Note[];
}

export interface RevenueDay {
  day: string;
  revenue: number;
  count: number;
}

export interface Stats {
  offices: number;
  trial: number;
  active: number;
  ending: number;
  expired: number;
  suspended: number;
  fresh: number;
  /** تومان، ۳۰ روز اخیر */
  revenueDays?: RevenueDay[];
  revenue30: number;
  payments30: number;
  revenueTotal: number;
  pilot: number;
  openFeedback: number;
  openErrors: number;
  /** تیکت‌هایی که منتظر پاسخ ما هستند. */
  openTickets: number;
}

export type FeedbackKind = 'problem' | 'idea' | 'praise';

export interface Feedback {
  id: string;
  kind: FeedbackKind;
  body: string;
  page: string;
  appVersion: string;
  platform: string;
  createdAt: string;
  doneAt: string | null;
  office: { id: string; name: string; pilot: boolean };
  user: { name: string; phone: string; role: string };
}

export type TicketTopic = 'problem' | 'question' | 'billing' | 'idea';
export type TicketStatus = 'open' | 'answered' | 'closed';

/** تیکت پشتیبانی؛ «باز» = منتظر پاسخ ما. */
export interface Ticket {
  id: string;
  topic: TicketTopic;
  subject: string;
  status: TicketStatus;
  page: string;
  appVersion: string;
  platform: string;
  createdAt: string;
  updatedAt: string;
  messages: number;
  last: { body: string; from: 'user' | 'support' };
  office: { id: string; name: string; pilot: boolean };
  user: { name: string; phone: string; role: string };
}

/** پیوست پیام؛ بایت‌ها فقط وقتی کسی بازش کرد می‌آیند. */
export interface TicketFile {
  id: string;
  name: string;
  mime: string;
  size: number;
}

/** پیوستی که می‌فرستیم؛ data = بایت‌ها به base64. نوعش را سرور از خود بایت‌ها می‌فهمد. */
export interface NewTicketFile {
  name: string;
  data: string;
}

export interface TicketDetail {
  ticket: Ticket;
  messages: Array<{ id: string; body: string; from: 'user' | 'support'; author: string; createdAt: string; files: TicketFile[] }>;
}

/** یک باگ در همه دفترها (با اثرانگشت یکی شده). */
export interface ClientError {
  fingerprint: string;
  count: number;
  offices: number;
  firstSeen: string;
  lastSeen: string;
  message: string;
  stack: string;
  page: string;
  appVersion: string;
  platform: string;
  recent: Array<{ id: string; name: string }>;
}

/** پلن‌ها و مدت‌های خرید از دید پنل: پنهان‌ها و حذف‌شده‌ها هم (حذف‌شده‌ها فقط برای نام پرداخت‌های قدیمی). */
export interface AdminCatalog {
  globalDiscount?: TimedDiscount;
  globalCode?: CodeDiscount;
  codeDiscounts?: Record<string, CodeDiscount>;
  plans: Array<Plan & { deleted?: boolean }>;
  terms: Array<Term & { deleted?: boolean }>;
  /** چند دفتر الان روی هر پلن‌اند. */
  offices: Record<string, number>;
}

export interface DiscountInput {
  kind: 'public' | 'code';
  off: number;
  days: number;
  code?: string;
  /** همان فیلد قدیمی API، برای کد خصوصی به ازای حساب اشتراک. */
  perPhone?: number | null;
}

export interface PlanInput {
  annual?: number | null;
  fileLimit?: number;
  freeLimits?: Plan['freeLimits'];
  icon: PlanIcon;
  name: string;
  blurb: string;
  seats: number;
  monthly: number;
  extra: { monthly: number; max: number } | null;
  features: string[];
  badge: string | null;
}

export interface TermInput {
  giftDays: number;
  name: string;
  months: number;
  gift: number;
  off: number;
  hidden: boolean;
}


export type OfficeFilter = OfficeStatus | 'pilot';

export type ErrorCode =
  | 'offline'
  | 'unauthorized'
  | 'incomplete' | 'duplicate_slug' | 'bad_time' | 'locked_slug' | 'invalid'
  | 'bad_login'
  | 'locked'
  | 'too_many'
  | 'too_small'
  | 'not_found'
  | 'stale'
  | 'forbidden'
  | 'already'
  | 'bad_file'
  | 'too_big'
  | 'wrong'
  | 'same_password'
  | 'expired'
  | 'bad_code'
  | 'bad_discount'
  | 'bad_extra'
  | 'last'
  | 'no_plan'
  | 'server';

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly retryAfter = 0,
  ) {
    super(code);
  }
}

type PlanNames = {
  plans: Array<Pick<Plan, 'name' | 'seats' | 'id' | 'icon' | 'hidden'> & { deleted?: boolean; maxSeats?: number }>;
  terms: Array<Pick<Term, 'name' | 'id'>>;
};
export interface Manager extends VendorAccess {
  revision: string;
  pending: boolean;
  disabled: boolean;
  removed: boolean;
  expired: boolean;
  settingUp: boolean;
  temporaryUntil: string | null;
  name: string;
  phone: string;
}

type ManagerFields = { name: string; phone: string; roles: VendorRole[]; password: string };
type Temporary = { temporary: string; temporaryUntil: string };
type ManagerResult = { revision: string } & Partial<Temporary>;

export interface ManagerSetup {
  secret: string;
  ticket: string;
}

export interface AdminSession {
  token: string;
  expiresIn: number;
  admin: Admin;
}

export interface AdminApi {
  magList(token: string, query: MagQuery): Promise<MagPage>;
  magPost(token: string, id: string): Promise<MagPost>;
  magCover(token: string, id: string): Promise<Blob>;
  magVideo(token: string, id: string, name: string): Promise<Blob>;
  magSave(token: string, input: MagSave, videos?: Map<string, File>): Promise<{ id: string }>;
  managers(token: string): Promise<{ admins: Manager[] }>;
  readTemporary(token: string, revision: string): Promise<Temporary>;
  createManager(token: string, input: ManagerFields): Promise<ManagerResult>;
  updateManager(token: string, input: ManagerFields & { revision: string }): Promise<ManagerResult>;
  changeManager(token: string, action: 'remove' | 'restore', input: { revision: string; password: string }): Promise<ManagerResult>;
  planNames(token: string): Promise<PlanNames>;
  firstLogin(phone: string, password: string): Promise<ManagerSetup>;
  activateManager(input: { ticket: string; password: string; code: string }): Promise<AdminSession>;
  changePassword(token: string, current: string, password: string): Promise<void>;
  setupFactor(token: string, password: string, code: string): Promise<ManagerSetup>;
  confirmFactor(token: string, ticket: string, code: string): Promise<void>;
  login(phone: string, password: string, code: string, remember?: boolean): Promise<AdminSession>;
  logout(token: string): Promise<void>;
  me(token: string): Promise<Admin>;
  stats(token: string): Promise<Stats>;
  offices(token: string, q: string, status: OfficeFilter | null): Promise<Office[]>;
  office(token: string, id: string): Promise<OfficeDetail>;
  extend(token: string, id: string, b: { days: number; plan: PlanId; trial: boolean; note: string }): Promise<OfficeDetail>;
  suspend(token: string, id: string, reason: string): Promise<OfficeDetail>;
  resume(token: string, id: string, note: string): Promise<OfficeDetail>;
  addNote(token: string, id: string, body: string): Promise<OfficeDetail>;
  payments(token: string, status: PaymentStatus | null): Promise<Array<Payment & { office: { id: string; name: string } }>>;
  setPilot(token: string, id: string, pilot: boolean): Promise<OfficeDetail>;
  feedback(token: string, status: 'open' | 'done'): Promise<Feedback[]>;
  markFeedback(token: string, office: string, id: string, done: boolean): Promise<void>;
  errors(token: string, status: 'open' | 'resolved'): Promise<ClientError[]>;
  resolveError(token: string, fingerprint: string, resolved: boolean): Promise<void>;
  tickets(token: string, status: TicketStatus): Promise<Ticket[]>;
  ticket(token: string, office: string, id: string): Promise<TicketDetail>;
  /** پاسخ ما؛ تیکت «پاسخ داده شد» می‌شود و کاربر در برنامه نشان می‌بیند. */
  replyTicket(token: string, office: string, id: string, body: string, files?: NewTicketFile[]): Promise<TicketDetail>;
  ticketFile(token: string, office: string, id: string, file: string): Promise<Blob>;
  setTicketStatus(token: string, office: string, id: string, status: TicketStatus): Promise<TicketDetail>;
  catalog(token: string): Promise<AdminCatalog>;
  /** شناسه خالی یعنی همه پلن‌ها. */
  saveDiscount(token: string, id: string | null, discount: DiscountInput): Promise<AdminCatalog>;
  savePlan(token: string, id: string, b: PlanInput): Promise<AdminCatalog>;
  saveTerm(token: string, id: string | null, b: TermInput): Promise<AdminCatalog>;
  /** حذف نرم (deleted = true) یا برگرداندن. */
  setTermDeleted(token: string, id: string, deleted: boolean): Promise<AdminCatalog>;
  orderTerms(token: string, ids: string[]): Promise<AdminCatalog>;
  /**
   * اتصال زنده: changed با شناسه دفترهایی که عوض شدند (فهرست خالی = همه‌چیز را تازه کن). تا بسته شدن اتصال
   * باز می‌ماند؛ قطع شدنش با ApiError می‌آید تا دوباره وصل شود.
   */
  listen(token: string, on: { open(): void; changed(offices: string[]): void }, signal: AbortSignal): Promise<void>;
}

// سرور هر ۲۵ ثانیه یک خط خالی می‌فرستد؛ سکوت طولانی‌تر یعنی اتصال بی‌صدا مرده (وای‌فای عوض شد، پراکسی بست).
const LIVE_SILENCE_MS = 70_000;

const URL_ = (import.meta.env.VITE_ADMIN_API_URL as string | undefined) || (import.meta.env.DEV ? 'http://localhost:3000' : '');
export const DEMO = import.meta.env.DEV && URL_ === 'demo';

function httpApi(base: string): AdminApi {
  async function call<T>(method: 'GET' | 'POST', path: string, token: string | null, body?: object, remember = false): Promise<T> {
    let res: Response;
    try {
      res = await fetch(base + path, {
        method,
        headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body && !(body instanceof FormData) ? { 'content-type': 'application/json' } : {}) },
        body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
        credentials: remember || token?.startsWith('device.') ? 'include' : 'omit',
        keepalive: path === '/admin/logout',
        cache: 'no-store',
      });
    } catch {
      throw new ApiError('offline');
    }
    if (res.status === 204) return undefined as T;
    if (res.ok && /^(video\/|image\/webp)/.test(res.headers.get('content-type') ?? '')) return (await res.blob()) as T;
    if (res.ok) return (await res.json()) as T;
    const e = (await res.json().catch(() => ({}))) as { error?: string; retryAfter?: number };
    const known: ErrorCode[] = ['incomplete','duplicate_slug','bad_time','locked_slug','invalid','unauthorized', 'bad_login', 'locked', 'too_many', 'too_small', 'not_found', 'stale', 'forbidden', 'already', 'bad_file', 'too_big', 'wrong', 'same_password', 'expired', 'bad_code', 'bad_discount', 'bad_extra', 'last', 'no_plan'];
    throw new ApiError(known.includes(e.error as ErrorCode) ? (e.error as ErrorCode) : 'server', e.retryAfter ?? 0);
  }
  const qs = (o: Record<string, string | null>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(o)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `?${s}` : '';
  };
  return {
    managers: (token) => call('GET', '/admin/managers', token),
    readTemporary: (token, revision) => call('POST', '/admin/managers/temporary', token, { revision }),
    updateManager: (token, input) => call('POST', '/admin/managers/update', token, input),
    changeManager: (token, action, input) => call('POST', '/admin/managers/' + action, token, input),
    planNames: (token) => call('GET', '/admin/plan-names', token),
    createManager: (token, input) => call('POST', '/admin/managers', token, input),
    firstLogin: (phone, password) => call('POST', '/admin/first-login', null, { phone, password }),
    activateManager: (input) => call('POST', '/admin/first-login/complete', null, input),
    changePassword: (token, current, password) => call('POST', '/admin/password', token, { current, password }),
    setupFactor: (token, password, code) => call('POST', '/admin/factor/setup', token, { password, code }),
    confirmFactor: (token, ticket, code) => call('POST', '/admin/factor/confirm', token, { ticket, code }),
    login: (phone, password, code, remember = false) => call('POST', '/admin/login', null, { phone, password, code, remember }, remember),
    logout: (t) => call('POST', '/admin/logout', t),
    me: async (t) => (await call<{ admin: Admin }>('GET', '/admin/me', t)).admin,
    magList: (t, query) => call('GET', '/admin/mag' + qs({ ...query, page: String(query.page) }), t),
    magPost: (t, id) => call('GET', '/admin/mag/' + encodeURIComponent(id), t),
    magCover: (t, id) => call('GET', '/admin/mag/' + encodeURIComponent(id) + '/cover', t),
    magVideo: (t, id, name) => call('GET', '/admin/mag/' + encodeURIComponent(id) + '/videos/' + encodeURIComponent(name), t),
    magSave: (t, input, videos) => {
      if (!videos?.size) return call('POST', '/admin/mag', t, input);
      const form = new FormData();
      form.append('article', JSON.stringify(input));
      for (const [name, file] of videos) form.append(name, file, name);
      return call('POST', '/admin/mag', t, form);
    },
    stats: (t) => call('GET', '/admin/stats', t),
    offices: async (t, q, status) =>
      (await call<{ offices: Office[] }>('GET', `/admin/offices${qs({ q: q.trim() || null, status: status === 'pilot' ? null : status, pilot: status === 'pilot' ? 'true' : null })}`, t))
        .offices,
    office: (t, id) => call('GET', `/admin/offices/${id}`, t),
    extend: (t, id, b) => call('POST', `/admin/offices/${id}/extend`, t, b),
    suspend: (t, id, reason) => call('POST', `/admin/offices/${id}/suspend`, t, { reason }),
    resume: (t, id, note) => call('POST', `/admin/offices/${id}/resume`, t, note ? { note } : {}),
    addNote: (t, id, body) => call('POST', `/admin/offices/${id}/notes`, t, { body }),
    payments: async (t, status) =>
      (await call<{ payments: Array<Payment & { office: { id: string; name: string } }> }>('GET', `/admin/payments${qs({ status })}`, t)).payments,
    setPilot: (t, id, pilot) => call('POST', `/admin/offices/${id}/pilot`, t, { pilot }),
    feedback: async (t, status) => (await call<{ feedback: Feedback[] }>('GET', `/admin/feedback${qs({ status })}`, t)).feedback,
    markFeedback: (t, office, id, done) => call('POST', `/admin/feedback/${office}/${id}`, t, { done }),
    errors: async (t, status) => (await call<{ errors: ClientError[] }>('GET', `/admin/errors${qs({ status })}`, t)).errors,
    resolveError: (t, fp, resolved) => call('POST', `/admin/errors/${fp}`, t, { resolved }),
    tickets: async (t, status) => (await call<{ tickets: Ticket[] }>('GET', `/admin/tickets${qs({ status })}`, t)).tickets,
    ticket: (t, office, id) => call('GET', `/admin/tickets/${office}/${id}`, t),
    replyTicket: (t, office, id, body, files) => call('POST', `/admin/tickets/${office}/${id}/messages`, t, { body, ...(files?.length ? { files } : {}) }),
    ticketFile: async (t, office, id, file) => {
      let res: Response;
      try {
        res = await fetch(`${base}/admin/tickets/${office}/${id}/files/${file}`, { headers: { authorization: `Bearer ${t}` }, credentials: t.startsWith('device.') ? 'include' : 'omit', cache: 'no-store' });
      } catch {
        throw new ApiError('offline');
      }
      if (!res.ok) throw new ApiError(res.status === 401 ? 'unauthorized' : res.status === 404 ? 'not_found' : 'server');
      return res.blob();
    },
    setTicketStatus: (t, office, id, status) => call('POST', `/admin/tickets/${office}/${id}/status`, t, { status }),
    catalog: (t) => call('GET', '/admin/catalog', t),
    saveDiscount: (t, id, discount) => call('POST', id ? `/admin/plans/${id}/discount` : '/admin/catalog/discount', t, discount),
    savePlan: (t, id, b) => call('POST', `/admin/plans/${id}`, t, b),
    saveTerm: (t, id, b) => call('POST', id ? `/admin/terms/${id}` : '/admin/terms', t, b),
    setTermDeleted: (t, id, deleted) => call('POST', `/admin/terms/${id}/${deleted ? 'delete' : 'restore'}`, t, {}),
    orderTerms: (t, ids) => call('POST', '/admin/catalog/order', t, { kind: 'terms', ids }),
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
          res = await fetch(`${base}/admin/events`, {
            headers: { authorization: `Bearer ${token}`, accept: 'text/event-stream' },
            signal: ctl.signal,
            credentials: token.startsWith('device.') ? 'include' : 'omit',
            cache: 'no-store',
          });
        } catch {
          if (signal.aborted) return;
          throw new ApiError('offline');
        }
        if (res.status === 401) throw new ApiError('unauthorized');
        if (!res.ok || !res.body) throw new ApiError('server');
        on.open();
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buf = '';
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            alive();
            buf += value;
            for (let i = buf.indexOf('\n\n'); i >= 0; i = buf.indexOf('\n\n')) {
              const line = /^data: (.*)$/m.exec(buf.slice(0, i))?.[1];
              buf = buf.slice(i + 2);
              if (!line) continue;
              try {
                const o = (JSON.parse(line) as { o?: unknown }).o;
                if (Array.isArray(o)) on.changed(o.filter((x): x is string => typeof x === 'string'));
              } catch {
                on.changed([]);
              }
            }
            if (buf.length > 65_536) buf = '';
          }
        } catch {
          if (!signal.aborted) throw new ApiError('offline');
        }
        if (!signal.aborted) throw new ApiError('offline');
      } finally {
        clearTimeout(quiet);
        signal.removeEventListener('abort', abort);
      }
    },
  };
}

export const api: AdminApi | null = DEMO ? demoApi() : URL_ ? httpApi(URL_.replace(/\/+$/, '')) : null;

/* ---------- داده نمایشی: همان رفتار سرور، در حافظه ---------- */

function demoApi(): AdminApi {
  const DAY = 86_400_000;
  const now = Date.now();
  const iso = (d: number) => new Date(now + d * DAY).toISOString();
  const me: Admin = { roles: [...vendorSections], id: 'a1', name: 'مهدی سعادت', phone: '09120000000' };
  const people = [
    'علی رضایی',
    'مریم احمدی',
    'رضا کاظمی',
    'سارا نوری',
    'حسین مرادی',
    'زهرا کریمی',
    'امیر جعفری',
    'نرگس حیدری',
    'محمد یوسفی',
    'لیلا صادقی',
    'بهرام فتحی',
    'فاطمه رحیمی',
  ];
  const names = [
    'املاک پارسا',
    'املاک آفتاب',
    'مشاور املاک نگین',
    'املاک الماس شرق',
    'املاک سپید',
    'مسکن طلایی',
    'املاک کوه‌نور',
    'املاک ونک',
    'املاک آرامش',
    'مشاور املاک ایرانیان',
    'املاک دیبا',
    'املاک ستاره',
  ];
  // [روزهای مانده، آزمایشی، پلن، اعضا، تعلیق، روز ساخت]
  const shapes: Array<[number, boolean, PlanId, number, boolean, number]> = [
    [200, false, 'office', 4, false, -160],
    [-3, false, 'office', 3, false, -120],
    [9, true, 'office', 1, false, -5],
    [4, false, 'pro', 11, false, -300],
    [26, false, 'solo', 1, false, -65],
    [2, true, 'office', 2, false, -12],
    [140, false, 'pro', 8, true, -210],
    [12, true, 'office', 1, false, -2],
    [330, false, 'office', 5, false, -35],
    [-20, true, 'office', 1, false, -34],
    [60, false, 'solo', 1, false, -95],
    [13, true, 'office', 3, false, -1],
  ];
  const cat = readDemoCatalog();
  const plan = (id: string) => cat.plans.find((p) => p.id === id)!;
  const term = (id: string) => cat.terms.find((t) => t.id === id)!;
  const offices: OfficeDetail[] = shapes.map(([left, trial, planId, members, suspended, made], i) => {
    const id = `o${i + 1}`;
    const p = plan(planId);
    const phone = `0912${String(1000000 + i * 7919).slice(-7)}`;
    const pays: Payment[] = trial
      ? []
      : [0, 1].slice(0, i % 3 === 0 ? 2 : 1).map((k) => ({
          id: `${id}p${k}`,
          plan: planId,
          period: k === 0 && left > 60 ? 'year' : 'month',
          amount: priceOf(p, term(k === 0 && left > 60 ? 'year' : 'month')),
          gateway: 'zarinpal',
          status: 'paid',
          refId: String(80000000 + i * 1234 + k),
          card: '6037-99**-****-1234',
          createdAt: iso(made + 14 + k * 30),
          paidAt: iso(made + 14 + k * 30),
        }));
    if (i === 1)
      pays.unshift({
        id: `${id}px`,
        plan: 'office',
        period: 'month',
        amount: p.monthly,
        gateway: 'zarinpal',
        status: 'canceled',
        refId: null,
        card: null,
        createdAt: iso(-2),
        paidAt: null,
      });
    const team: Member[] = Array.from({ length: members }, (_, k) => ({
      id: `${id}u${k}`,
      name: people[(i + k) % people.length]!,
      phone: k === 0 ? phone : `0935${String(2000000 + i * 131 + k * 17).slice(-7)}`,
      role: k === 0 ? 'manager' : 'agent',
      createdAt: iso(made + k * 3),
      lastSeenAt: i === 9 ? iso(-19) : iso(-((i * 37 + k * 11) % 50) / 24),
    }));
    const notes: Note[] = [];
    if (suspended) notes.push({ id: `${id}n1`, kind: 'suspend', body: 'پرداخت با کارت دزدی؛ تا بررسی بانک معلق', createdAt: iso(-1), admin: me.name });
    if (i === 0)
      notes.push({ id: `${id}n2`, kind: 'note', body: 'برای وارد کردن فایل‌های اکسل قدیمی تماس گرفتند؛ راهنمایی شد.', createdAt: iso(-8), admin: me.name });
    const office: Office = {
      id,
      name: names[i]!,
      plan: planId,
      trial,
      status: 'active',
      expiresAt: iso(left),
      seats: p.seats,
      members,
      createdAt: iso(made),
      lastSeenAt: team[0]?.lastSeenAt ?? null,
      suspendedAt: suspended ? iso(-1) : null,
      suspendReason: suspended ? 'پرداخت با کارت دزدی؛ تا بررسی بانک معلق' : null,
      pilot: i === 0 || i === 3 || i === 8,
      paidTotal: pays.filter((x) => x.status === 'paid').reduce((s, x) => s + x.amount, 0),
      manager: { name: team[0]!.name, phone },
    };
    return {
      office,
      usage: { listings: members * 24 + i, clients: members * 15 + i, voice: members * 7, divar: i * 3, sheypoor: i },
      members: team,
      invites: i === 0 ? [{ name: 'سارا نوری', phone: '09130000000', role: 'agent', createdAt: iso(-1) }] : [],
      payments: pays,
      notes,
    };
  });

  const fb = (i: number, kind: FeedbackKind, body: string, page: string, hours: number, done = false): Feedback => {
    const d = offices[i]!;
    const m = d.members[d.members.length > 1 ? 1 : 0]!;
    return {
      id: `f${i}${hours}`,
      kind,
      body,
      page,
      appVersion: '0.1.0',
      platform: i % 2 ? 'pwa' : 'desktop',
      createdAt: new Date(now - hours * 3_600_000).toISOString(),
      doneAt: done ? new Date(now - (hours - 1) * 3_600_000).toISOString() : null,
      office: { id: d.office.id, name: d.office.name, pilot: d.office.pilot },
      user: { name: m.name, phone: m.phone, role: m.role },
    };
  };
  const feedback: Feedback[] = [
    fb(0, 'problem', 'وقتی عکس فایل را از گوشی می‌گیرم، عکس برعکس ذخیره می‌شود.', '/files/:id/edit', 2),
    fb(3, 'idea', 'کاش می‌شد فایل‌ها را برای مشتری در واتساپ هم فرستاد، نه فقط پیامک.', '/show', 5),
    fb(8, 'praise', 'تقویم خیلی خوب شده، همکارها هم راحت کار می‌کنند. ممنون.', '/calendar', 26),
    fb(3, 'problem', 'جستجوی «ونك» با ک عربی چیزی پیدا نمی‌کرد.', '/files', 72, true),
  ];
  const tk = (i: number, topic: TicketTopic, subject: string, msgs: Array<[from: 'user' | 'support', body: string, hours: number]>): TicketDetail => {
    const d = offices[i]!;
    const m = d.members[0]!;
    const last = msgs.at(-1)!;
    const messages = msgs.map(([from, body, hours], n) => ({
      id: `t${i}-${n}`,
      body,
      from,
      author: from === 'user' ? m.name : 'سارا نوری',
      createdAt: new Date(now - hours * 3_600_000).toISOString(),
      files: [] as TicketFile[],
    }));
    return {
      ticket: {
        id: `t${i}`,
        topic,
        subject,
        status: last[0] === 'user' ? 'open' : 'answered',
        page: '/files',
        appVersion: '0.1.0',
        platform: i % 2 ? 'pwa' : 'desktop',
        createdAt: messages[0]!.createdAt,
        updatedAt: messages.at(-1)!.createdAt,
        messages: messages.length,
        last: { body: last[1], from: last[0] },
        office: { id: d.office.id, name: d.office.name, pilot: d.office.pilot },
        user: { name: m.name, phone: m.phone, role: m.role },
      },
      messages,
    };
  };
  const tickets: TicketDetail[] = [
    tk(1, 'billing', 'تمدید اشتراک سالانه', [['user', 'سلام، اشتراکمان تمام شده. می‌خواهم یک ساله تمدید کنم؛ تخفیف هم دارد؟', 20]]),
    tk(3, 'problem', 'عکس‌ها روی گوشی دیر باز می‌شوند', [
      ['user', 'عکس فایل‌ها روی گوشی همکارم خیلی دیر باز می‌شود. اینترنتش هم خوب است.', 30],
      ['support', 'سلام، ممنون که خبر دادید. لطفاً بگویید گوشی اندروید است یا آیفون؟', 28],
      ['user', 'اندروید، سامسونگ A54.', 4],
    ]),
    tk(5, 'question', 'چاپ برگه فایل برای مشتری', [
      ['user', 'چطور برگه یک فایل را برای مشتری چاپ کنم؟', 26],
      ['support', 'سلام، در صفحه هر فایل دکمه «چاپ» بالای صفحه است.', 3],
    ]),
  ];
  const clientErrors: ClientError[] = [
    {
      fingerprint: '3fa1c0de9b2e4471',
      count: 14,
      offices: 2,
      firstSeen: iso(-3),
      lastSeen: new Date(now - 40 * 60_000).toISOString(),
      message: "TypeError: Cannot read properties of undefined (reading 'plaque')",
      stack: "TypeError: Cannot read properties of undefined (reading 'plaque')\n    at ListingCard (assets/index-Bx3k.js:2:41120)\n    at renderWithHooks (assets/react-Dq9.js:1:22011)",
      page: '/files/:id',
      appVersion: '0.1.0',
      platform: 'desktop',
      recent: [offices[3]!.office, offices[0]!.office].map((o) => ({ id: o.id, name: o.name })),
    },
    {
      fingerprint: '91c2aa07e3d5b810',
      count: 3,
      offices: 1,
      firstSeen: iso(-1),
      lastSeen: iso(-0.4),
      message: 'QuotaExceededError: The quota has been exceeded.',
      stack: 'QuotaExceededError: The quota has been exceeded.\n    at savePhoto (assets/index-Bx3k.js:2:88310)',
      page: '/add',
      appVersion: '0.1.0',
      platform: 'pwa',
      recent: [{ id: offices[8]!.office.id, name: offices[8]!.office.name }],
    },
  ];
  const resolved = new Set<string>();

  const status = (o: Office): OfficeStatus => {
    const left = Date.parse(o.expiresAt) - Date.now();
    if (o.suspendedAt) return 'suspended';
    if (left <= 0) return 'expired';
    if (left <= 7 * DAY) return 'ending';
    return o.trial ? 'trial' : 'active';
  };
  const fresh = (d: OfficeDetail): OfficeDetail => {
    d.office.status = status(d.office);
    d.office.paidTotal = d.payments.filter((x) => x.status === 'paid').reduce((s, x) => s + x.amount, 0);
    return structuredClone(d);
  };
  // بایت پیوست‌های پیش‌نمایش فقط تا بستن صفحه.
  const fileData = new Map<string, string>();
  const findTicket = (id: string) => {
    const x = tickets.find((t) => t.ticket.id === id);
    if (!x) throw new ApiError('not_found');
    return x;
  };
  const find = (id: string) => {
    const d = offices.find((x) => x.office.id === id);
    if (!d) throw new ApiError('not_found');
    return d;
  };
  const wait = <T>(v: () => T | Promise<T>, ms = 220) =>
    new Promise<T>((ok, bad) =>
      setTimeout(() => {
        try {
          ok(v());
        } catch (e) {
          bad(e);
        }
      }, ms),
    );
  // شمارنده‌های منو در پیش‌نمایش هم مثل سرور پس از تغییر تازه شوند.
  let changed: ((ids: string[]) => void) | undefined;
  const mutate = <T>(fn: () => T, ms?: number) => wait(fn, ms).then((value) => {
    changed?.([]);
    return value;
  });
  const note = (d: OfficeDetail, kind: Note['kind'], body: string) =>
    d.notes.unshift({ id: `n${Date.now()}`, kind, body, createdAt: new Date().toISOString(), admin: me.name });
  const fa = (n: number) => String(n).replace(/\d/g, (x) => '۰۱۲۳۴۵۶۷۸۹'[Number(x)]!);

  return {
    magList: () => Promise.reject(new ApiError('forbidden')),
    magPost: () => Promise.reject(new ApiError('forbidden')),
    magCover: () => Promise.reject(new ApiError('forbidden')),
    magVideo: () => Promise.reject(new ApiError('forbidden')),
    magSave: () => Promise.reject(new ApiError('forbidden')),
    managers: () => Promise.reject(new ApiError('unauthorized')),
    readTemporary: () => Promise.reject(new ApiError('forbidden')),
    updateManager: () => Promise.reject(new ApiError('forbidden')),
    changeManager: () => Promise.reject(new ApiError('forbidden')),
    planNames: () => wait(() => {
      const catalog = catalogOut();
      return { ...catalog, plans: catalog.plans.map(p => ({ ...p, maxSeats: p.extra?.max })) };
    }),
    createManager: () => Promise.reject(new ApiError('unauthorized')),
    firstLogin: () => Promise.reject(new ApiError('unauthorized')),
    activateManager: () => Promise.reject(new ApiError('unauthorized')),
    changePassword: () => Promise.reject(new ApiError('unauthorized')),
    setupFactor: () => Promise.reject(new ApiError('unauthorized')),
    confirmFactor: () => Promise.reject(new ApiError('unauthorized')),
    logout: async () => {},
    login: (phone, password, code, remember) =>
      wait(() => {
        // صفحه‌کلید فارسی هم باید کار کند: ۰۹۱۲… و ۱۲۳۴۵۶ همان ارقام انگلیسی‌اند.
        const en = (s: string) => toEnDigits(s).replace(/\D/g, '');
        if (en(phone).slice(-10) !== '9120000000' || toEnDigits(password) !== '12345678' || en(code).length !== 6) throw new ApiError('bad_login');
        return { token: 'demo', expiresIn: remember ? 30 * 86400 : 8 * 3600, admin: me };
      }, 500),
    me: () => wait(() => me, 60),
    // پیش‌نمایش سروری ندارد؛ اتصال «زنده» همیشه باز است و کار خود همین صفحه بی‌واسطه دیده می‌شود.
    listen: (_t, on, signal) =>
      new Promise((done) => {
        changed = on.changed;
        on.open();
        signal.addEventListener('abort', () => {
          changed = undefined;
          done();
        });
      }),
    stats: () =>
      wait(() => {
        const all = offices.map((d) => status(d.office));
        const count = (s: OfficeStatus) => all.filter((x) => x === s).length;
        const paid = offices.flatMap((d) => d.payments).filter((p) => p.status === 'paid');
        const today = tehranDayKey();
        const revenueDays = Array.from({ length: 30 }, (_, i) => ({ day: addDays(today, i - 29), count: 0, revenue: 0 }));
        const byDay = new Map(revenueDays.map((d) => [d.day, d]));
        for (const p of paid) {
          if (!p.paidAt || Date.parse(p.paidAt) > Date.now()) continue;
          const day = byDay.get(tehranDayKey(new Date(p.paidAt)));
          if (day) {
            day.count++;
            day.revenue += p.amount;
          }
        }
        return {
          offices: offices.length,
          trial: count('trial'),
          active: count('active'),
          ending: count('ending'),
          expired: count('expired'),
          suspended: count('suspended'),
          fresh: offices.filter((d) => Date.parse(d.office.createdAt) > Date.now() - 30 * DAY).length,
          revenueDays,
          revenue30: revenueDays.reduce((s, d) => s + d.revenue, 0),
          payments30: revenueDays.reduce((s, d) => s + d.count, 0),
          revenueTotal: paid.reduce((s, p) => s + p.amount, 0),
          pilot: offices.filter((d) => d.office.pilot).length,
          openFeedback: feedback.filter((f) => !f.doneAt).length,
          openErrors: clientErrors.filter((e) => !resolved.has(e.fingerprint)).length,
          openTickets: tickets.filter((x) => x.ticket.status === 'open').length,
        };
      }),
    offices: (_t, q, st) =>
      wait(() => {
        const text = normalizeForSearch(q);
        const digits = text.replace(/\D/g, '');
        return offices
          .map(fresh)
          .filter((d) => !st || (st === 'pilot' ? d.office.pilot : d.office.status === st))
          .filter((d) => !text || normalizeForSearch(d.office.name).includes(text) || (digits.length >= 3 && d.members.some((m) => m.phone.includes(digits))))
          .sort((a, b) => Date.parse(b.office.createdAt) - Date.parse(a.office.createdAt))
          .map((d) => d.office);
      }),
    office: (_t, id) => wait(() => fresh(find(id))),
    extend: (_t, id, b) =>
      mutate(() => {
        const d = find(id);
        const p = cat.plans.find((x) => x.id === b.plan && !x.deleted);
        if (!p || p.id === 'free') throw new ApiError('no_plan');
        const used = d.members.length + d.invites.length;
        const max = p.extra?.max ?? p.seats;
        if (max < used) throw new ApiError('too_small');
        Object.assign(d.office, {
          plan: p.id,
          seats: Math.min(max, Math.max(p.seats, used, d.office.seats)),
          trial: b.trial,
          expiresAt: new Date(extensionStart(d.office, b.trial, Date.now()) + b.days * DAY).toISOString(),
        });
        note(d, 'extend', `تمدید ${fa(b.days)} روزه، پلن ${p.name}${b.trial ? ' (آزمایشی)' : ''}: ${b.note}`);
        return fresh(d);
      }, 400),
    suspend: (_t, id, reason) =>
      mutate(() => {
        const d = find(id);
        if (d.office.suspendedAt) throw new ApiError('already');
        Object.assign(d.office, { suspendedAt: new Date().toISOString(), suspendReason: reason });
        note(d, 'suspend', reason);
        return fresh(d);
      }, 400),
    resume: (_t, id, n) =>
      mutate(() => {
        const d = find(id);
        if (!d.office.suspendedAt) throw new ApiError('already');
        Object.assign(d.office, { suspendedAt: null, suspendReason: null });
        note(d, 'resume', n || 'تعلیق برداشته شد');
        return fresh(d);
      }, 400),
    addNote: (_t, id, body) =>
      wait(() => {
        const d = find(id);
        note(d, 'note', body);
        return fresh(d);
      }),
    payments: (_t, st) =>
      wait(() =>
        offices
          .flatMap((d) => d.payments.map((p) => ({ ...p, office: { id: d.office.id, name: d.office.name } })))
          .filter((p) => !st || p.status === st)
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
      ),
    setPilot: (_t, id, pilot) =>
      mutate(() => {
        const d = find(id);
        if (d.office.pilot !== pilot) note(d, 'note', pilot ? 'به دفترهای آزمایشی (بتا) اضافه شد' : 'از دفترهای آزمایشی (بتا) بیرون آمد');
        d.office.pilot = pilot;
        for (const f of feedback) if (f.office.id === id) f.office.pilot = pilot;
        return fresh(d);
      }),
    feedback: (_t, st) => wait(() => structuredClone(feedback.filter((f) => !f.doneAt === (st === 'open')))),
    markFeedback: (_t, _o, id, done) =>
      mutate(() => {
        const f = feedback.find((x) => x.id === id);
        if (!f) throw new ApiError('not_found');
        f.doneAt = done ? (f.doneAt ?? new Date().toISOString()) : null;
      }),
    errors: (_t, st) => wait(() => structuredClone(clientErrors.filter((e) => resolved.has(e.fingerprint) === (st === 'resolved')))),
    resolveError: (_t, fp, r) =>
      mutate(() => {
        if (r) resolved.add(fp);
        else resolved.delete(fp);
      }),
    tickets: (_t, st) =>
      wait(() =>
        structuredClone(
          tickets
            .filter((x) => x.ticket.status === st)
            .map((x) => x.ticket)
            .sort((a, b) => (st === 'open' ? 1 : -1) * (Date.parse(a.updatedAt) - Date.parse(b.updatedAt))),
        ),
      ),
    ticket: (_t, _o, id) => wait(() => structuredClone(findTicket(id))),
    replyTicket: (_t, _o, id, body, files) =>
      mutate(() => {
        const x = findTicket(id);
        const at = new Date().toISOString();
        const attached = (files ?? []).map((f) => {
          const fid = crypto.randomUUID();
          fileData.set(fid, f.data);
          return { id: fid, name: f.name, mime: f.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream', size: Math.floor((f.data.length * 3) / 4) };
        });
        x.messages.push({ id: `${id}-${x.messages.length}`, body: body.trim(), from: 'support', author: 'شما', createdAt: at, files: attached });
        x.ticket = { ...x.ticket, status: 'answered', updatedAt: at, messages: x.messages.length, last: { body: body.trim(), from: 'support' } };
        return structuredClone(x);
      }),
    ticketFile: (_t, _o, _id, file) =>
      wait(() => {
        const data = fileData.get(file);
        if (!data) throw new ApiError('not_found');
        return new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]);
      }),
    setTicketStatus: (_t, _o, id, st) =>
      mutate(() => {
        const x = findTicket(id);
        x.ticket = { ...x.ticket, status: st, updatedAt: new Date().toISOString() };
        return structuredClone(x);
      }),
    catalog: () => wait(catalogOut),
    saveDiscount: (_t, id, b) =>
      wait(async () => {
        const p = cat.plans.find((item) => item.id === id && !item.deleted);
        if (id !== null && !p) throw new ApiError('not_found');
        if (!Number.isInteger(b.days) || b.days < 1 || b.days > 365) throw new ApiError('bad_discount');
        if (!Number.isInteger(b.off) || b.off < 0 || b.off > maxDiscount(b.kind) || (!b.off && b.code)) throw new ApiError('bad_discount');
        const until = new Date(Date.now() + b.days * 86_400_000).toISOString();
        const key = id ?? SHARED_CODE;
        if (b.kind === 'public') {
          if (p) {
            p.discount = b.off || undefined;
            p.discountUntil = b.off ? until : undefined;
          } else {
            cat.globalDiscount = b.off ? { off: b.off, until } : undefined;
          }
        } else if (b.off) {
          const old = cat.codes[key];
          const hash = b.code ? await demoCodeHash(key, b.code) : old && Date.parse(old.until) > Date.now() ? old.hash : null;
          if (!hash) throw new ApiError('bad_code');
          if (b.perPhone != null && (!Number.isInteger(b.perPhone) || b.perPhone < 1 || b.perPhone > 2_147_483_647)) throw new ApiError('bad_discount');
          const same = old && old.hash === hash && Date.parse(old.until) > Date.now();
          const perPhone = b.perPhone !== undefined ? b.perPhone : same ? old.perPhone ?? null : 1;
          const campaign = same && old.campaign ? old.campaign : crypto.randomUUID();
          cat.codes[key] = { hash, off: b.off, until, perPhone, campaign };
        } else {
          delete cat.codes[key];
        }
        saveDemoCatalog(cat);
        return catalogOut();
      }),
    savePlan: (_t, id, b) =>
      wait(() => {
        if ((b.extra && b.extra.max <= b.seats) || planCapacityError(id, b.seats, b.extra?.max)) throw new ApiError('bad_extra');
        const i = cat.plans.findIndex((x) => x.id === id && !x.deleted);
        const prev = cat.plans[i];
        if (!prev) throw new ApiError('not_found');
        const p: Plan = {
          id,
          name: b.name.trim(),
          icon: b.icon,
          blurb: b.blurb.trim(),
          seats: b.seats,
          monthly: b.monthly,
          ...(b.annual ? { annual: b.annual } : {}),
          ...(b.fileLimit ? { fileLimit: b.fileLimit } : {}),
          ...(b.freeLimits ? { freeLimits: b.freeLimits } : {}),
          ...(b.extra ? { extra: b.extra } : {}),
          features: b.features.map((f) => f.trim()).filter(Boolean),
          ...(b.badge?.trim() ? { badge: b.badge.trim() } : {}),
          ...(prev.hidden ? { hidden: true } : {}),
        };
        cat.plans[i] = { ...p, discount: prev.discount, discountUntil: prev.discountUntil };
        return guarded(() => (cat.plans[i] = prev));
      }, 350),
    saveTerm: (_t, id, b) =>
      wait(() => {
        const t: Term = { id: id ?? demoCatalogId(), name: b.name.trim(), months: b.months, gift: b.gift, giftDays: b.giftDays, off: b.off, ...(b.hidden ? { hidden: true } : {}) };
        const i = cat.terms.findIndex((x) => x.id === id);
        if (id && i < 0) throw new ApiError('not_found');
        const before = structuredClone(cat.terms);
        if (i >= 0) cat.terms[i] = t;
        else cat.terms.push(t);
        return guarded(() => (cat.terms = before));
      }, 350),
    setTermDeleted: (_t, id, deleted) =>
      wait(() => {
        const x = cat.terms.find((y) => y.id === id && !!y.deleted !== deleted);
        if (!x) throw new ApiError('not_found');
        x.deleted = deleted || undefined;
        return guarded(() => (x.deleted = !deleted || undefined));
      }),
    orderTerms: (_t, ids) =>
      wait(() => {
        cat.terms.sort((a, b) => (ids.indexOf(a.id) + 1 || 999) - (ids.indexOf(b.id) + 1 || 999));
        saveDemoCatalog(cat);
        return catalogOut();
      }),
  };

  function catalogOut(): AdminCatalog {
    const count: Record<string, number> = {};
    for (const d of offices) count[d.office.plan] = (count[d.office.plan] ?? 0) + 1;
    const gone = <T extends { deleted?: boolean }>(l: T[]) => [...l.filter((x) => !x.deleted), ...l.filter((x) => x.deleted)];
    const codeDiscounts = Object.fromEntries(Object.entries(cat.codes).filter(([, c]) => Date.parse(c.until) > Date.now()).map(([id, c]) => [id, { off: c.off, until: c.until, perPhone: c.perPhone ?? null }]));
    const globalDiscount = cat.globalDiscount && Date.parse(cat.globalDiscount.until) > Date.now() ? cat.globalDiscount : undefined;
    const globalCode = codeDiscounts[SHARED_CODE];
    delete codeDiscounts[SHARED_CODE];
    return structuredClone({ globalDiscount, globalCode, codeDiscounts, plans: gone(cat.plans).map((p) => activePlan(p)), terms: gone(cat.terms), offices: count });
  }
  // مثل سرور: دست‌کم یک پلن و یک مدت فروشی می‌ماند، وگرنه تغییر برمی‌گردد.
  function guarded(undo: () => void): AdminCatalog {
    const on = <T extends { hidden?: boolean; deleted?: boolean }>(l: T[]) => l.some((x) => !x.hidden && !x.deleted);
    if (!on(cat.plans) || !on(cat.terms)) {
      undo();
      throw new ApiError('last');
    }
    saveDemoCatalog(cat);
    return catalogOut();
  }
}
