import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { Icon, Logo } from '@kelid/ui';
import { PlanArt, watchCatalog } from '@kelid/ui';
import { perMonthOf, forSale, formatDate, formatGrouped, toEnDigits, toFaDigits, TRIAL_DAYS, TRIAL_PLAN, type Plan, type PlanId } from '@kelid/core';
import { usePrefsContext } from '../App';
import { useStore } from '../data';
import { useToast } from '../layout/Toasts';
import { usePhone } from '../layout/usePhone';
import { WelcomeHero } from '../welcome/WelcomeHero';
import { StepBar } from '../welcome/StepBar';
import { CityField } from '../places/CityField';
import { ApiError, deviceLabel, type DeviceLimit, type InviteInfo, type Session } from './api';
import { seen } from './AccountSection';
import { formatPhone, phoneDigits, phoneInputText } from './phone';
import { useAuth } from './AuthContext';
import { keepCatalog, useCatalog } from '../billing/catalog';
import '../welcome/welcome.css';
import './login.css';

/** existing: ورود به حساب موجود از ثبت‌نام یا تعیین اولین رمز، با خوش‌آمد ساده. */
export type AuthMode = 'login' | 'signup' | 'join' | 'existing';
/** password: شماره و رمز (راه اصلی). code: ورود با کد پیامکی یا فراموشی رمز. signup: دفتر تازه. */
type Flow = 'password' | 'code' | 'signup';
/** join: شماره‌ای که دفتری دعوتش کرده، بعد از کد درست. devices: دستگاه‌های دفتر به سقف نفرات اشتراک رسیده. */
type Step = 'phone' | 'otp' | 'code' | 'details' | 'plan' | 'nouser' | 'newpass' | 'join' | 'devices';
const SIGNUP_STEPS: Step[] = ['otp', 'code', 'details', 'plan'];
const STEP_LABEL: Record<Step, string> = {
  phone: 'ورود', otp: 'شماره موبایل', code: 'تأیید شماره', details: 'مشخصات دفتر', plan: 'انتخاب پلن',
  nouser: 'شماره', newpass: 'رمز تازه', join: 'پیوستن به دفتر', devices: 'دستگاه‌ها',
};
const LEN = 6;
const MIN_PASSWORD = 8;

function errorText(e: unknown, step: Step): string {
  if (!(e instanceof ApiError)) return 'مشکلی پیش آمد. دوباره امتحان کنید.';
  switch (e.code) {
    case 'bad_phone':
      return `این شماره موبایل درست نیست؛ مثل ${formatPhone('09123456789')} بنویسید.`;
    case 'wrong':
      if (step === 'phone') return 'شماره یا رمز عبور درست نیست.';
      if (step === 'newpass') return 'مهلت گذاشتن رمز تمام شد؛ از تنظیمات ‹حساب› رمز تازه بگذارید.';
      return e.attemptsLeft ? `کد درست نیست. ${toFaDigits(e.attemptsLeft)} بار دیگر می‌توانید امتحان کنید.` : 'کد درست نیست.';
    case 'bad_password':
      return `رمز عبور دست‌کم ${toFaDigits(MIN_PASSWORD)} نویسه باشد.`;
    case 'bad_code':
      return 'کد شش رقم است.';
    case 'unauthorized':
      if (step === 'newpass') return 'مهلت گذاشتن رمز تمام شد؛ از تنظیمات ‹حساب› رمز تازه بگذارید.';
      return 'نشست ورود تمام شد؛ دوباره وارد شوید.';
    case 'expired':
      if (step === 'devices') return 'مهلت انتخاب دستگاه تمام شد؛ دوباره وارد شوید.';
      return 'این کد دیگر معتبر نیست؛ یک کد تازه بگیرید.';
    case 'too_many':
      if (step === 'phone') return `چند بار رمز اشتباه زده شد. ${waitText(e.retryAfter ?? 60)} دیگر دوباره امتحان کنید، یا همین حالا با کد پیامکی وارد شوید.`;
      return `چند بار پشت هم درخواست شد. ${waitText(e.retryAfter ?? 60)} دیگر دوباره امتحان کنید.`;
    case 'sms_failed':
      return 'پیامک فرستاده نشد. چند لحظه بعد دوباره بزنید.';
    case 'offline':
      return 'به اینترنت وصل نیستید. اولین ورود اینترنت می‌خواهد؛ بعد از آن بوملک بدون اینترنت هم کار می‌کند.';
    case 'bad_name':
      return step === 'join' ? 'نامتان را بنویسید.' : 'نام شما، نام دفتر، استان و شهر دفتر را بنویسید.';
    default:
      return 'سرور بوملک جواب نداد. چند لحظه بعد دوباره امتحان کنید.';
  }
}

function waitText(sec: number): string {
  return sec >= 120 ? `${toFaDigits(Math.ceil(sec / 60))} دقیقه` : `${toFaDigits(sec)} ثانیه`;
}

function clock(sec: number): string {
  return toFaDigits(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);
}

/**
 * ورود و ثبت‌نام.
 * ورود: شماره و رمز عبور، در یک صفحه. کد پیامکی راه دوم است (رمز یادش نیست یا نمی‌خواهد رمز بزند)؛ بعد از «فراموشی رمز» همان‌جا رمز تازه می‌گذارد.
 * ثبت‌نام: شماره و رمز، کد پیامکی، مشخصات دفتر، پلن. رمز فقط موقع ساخت حساب فرستاده می‌شود.
 */
export function Login({ onDone }: { onDone: (mode: AuthMode) => void }) {
  const { api, signIn } = useAuth();
  const prefs = usePrefsContext();
  const store = useStore();
  const toast = useToast();
  const isPhone = usePhone();
  const [flow, setFlow] = useState<Flow>('password');
  const [step, setStep] = useState<Step>('phone');
  // از «فراموشی رمز عبور» آمده: بعد از کد، رمز تازه.
  const [forgot, setForgot] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const clearPasswords = () => {
    setPassword('');
    setConfirmation('');
  };
  // ورود با کد انجام شد و حالا رمز تازه می‌گذارد؛ نشست تا آن موقع کنار نگه داشته می‌شود.
  const [pending, setPending] = useState<Session | null>(null);
  const [existing, setExisting] = useState(false);
  const [dir, setDir] = useState(1);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  // کد درست بود ولی شماره حساب نداشت: ساختن دفتر دیگر کد تازه نمی‌خواهد.
  const [ticket, setTicket] = useState('');
  // دفتری که این شماره را دعوت کرده (بعد از کد درست).
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [name, setName] = useState('');
  const [office, setOffice] = useState('');
  const [city, setCity] = useState('');
  // پلنی که دورهٔ رایگان دفتر تازه با آن شروع می‌شود.
  const [plan, setPlan] = useState<PlanId>(TRIAL_PLAN);
  const catalog = useCatalog();
  const trialDays = catalog.trialDays ?? TRIAL_DAYS;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // کدام فیلد قرمز شود: رمز اشتباه نباید شماره را هم اشتباه نشان دهد.
  const [errCode, setErrCode] = useState('');
  const [shake, setShake] = useState(false);
  const [sentTo, setSentTo] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [leaving, setLeaving] = useState(false);
  // سقف دستگاه: فهرست دستگاه‌های باز حساب و این‌که بعد از بیرون کردن یکی، ورود از کجا ادامه پیدا کند.
  const [limit, setLimit] = useState<(DeviceLimit & { then: (s: Session) => Promise<void> }) | null>(null);
  const [pick, setPick] = useState('');
  const bodyRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);
  const confirmationRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);

  const order: Step[] = ['phone', 'otp', 'code', 'nouser', 'join', 'details', 'plan', 'newpass', 'devices'];
  const go = (s: Step, f: Flow = flow) => {
    setDir(order.indexOf(s) >= order.indexOf(step) ? 1 : -1);
    setError('');
    setErrCode('');
    setShake(false);
    setFlow(f);
    setStep(s);
  };

  // ثبت‌نام: فهرست تازهٔ پلن‌ها و قیمت‌ها از سرور؛ بی‌اینترنت همان که روی دستگاه مانده (یا پیش‌فرض).
  const wantsPlans = !!ticket;
  useEffect(() => {
    if (!wantsPlans || !api) return;
    return watchCatalog(() => api.plans(), keepCatalog);
  }, [wantsPlans, api]);
  const { plans, terms } = forSale(catalog);
  const chosen: Plan | undefined = plans.find((p) => p.id === plan) ?? plans.find((p) => p.id === TRIAL_PLAN) ?? plans[0];

  // هر قدم تازه، فیلد اصلی‌اش فوکوس می‌گیرد؛ روی گوشی نه، تا صفحه‌کلید بی‌خواسته باز نشود و صفحه را جابه‌جا نکند.
  useEffect(() => {
    bodyRef.current?.closest('form')?.scrollTo(0, 0);
    if (isPhone) return;
    if (step === 'phone' && existing) passRef.current?.focus();
    else bodyRef.current?.querySelector<HTMLInputElement>('input:not([readonly])')?.focus();
  }, [step, flow, isPhone, existing]);

  // همیشه چیدمان با ردیف جدا را می‌سنجیم تا جابه‌جایی دکمه خودش تصمیم را برنگرداند.
  useLayoutEffect(() => {
    const body = bodyRef.current;
    const form = body?.closest('form');
    const heading = body?.querySelector<HTMLElement>('.lg-heading');
    if (!body || !form || !heading) return;
    const footer = form.querySelector<HTMLElement>('.wl-ft');
    const after = form.querySelector<HTMLElement>('.wl-after');
    const lastField = confirmationRef.current?.closest<HTMLElement>('.lg-field');
    const viewport = window.visualViewport;
    const measure = () => {
      heading.removeAttribute('data-inline');
      // offset با حرکت ورود فرم و اسکرول تغییر نمی‌کند. دور کادر فعال هم کمی جا لازم است.
      const needed = lastField ? lastField.offsetTop + lastField.offsetHeight + 5 : body.scrollHeight;
      const height = Math.min(form.clientHeight, viewport?.height ?? form.clientHeight);
      const available = height - body.offsetTop - (footer?.offsetHeight ?? 0) - (after?.offsetHeight ?? 0);
      heading.toggleAttribute('data-inline', needed > Math.min(body.clientHeight, available));
    };
    measure();
    // خود عنوان با تغییر چیدمان اندازه عوض می‌کند و نباید دوباره اندازه‌گیری را فعال کند.
    const observer = new ResizeObserver(measure);
    observer.observe(form, { box: 'border-box' });
    form.querySelectorAll('.wl-top, .wl-prog, .lg-field, .wl-ft, .wl-after').forEach((el) => observer.observe(el, { box: 'border-box' }));
    viewport?.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      viewport?.removeEventListener('resize', measure);
    };
  }, [flow, step, isPhone, invite]);

  // شمارش معکوس فقط تا وقتی لازم است؛ بعدش هیچ تایمری نمی‌ماند.
  const left = Math.max(0, Math.ceil((resendAt - now) / 1000));
  useEffect(() => {
    if (step !== 'code' || resendAt <= Date.now()) return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= resendAt) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [step, resendAt]);

  /** خطای خود فرم (فیلد خالی یا کوتاه)؛ code می‌گوید کدام فیلد قرمز شود. */
  const reject = (code: string, text: string) => {
    setError(text);
    setErrCode(code);
    setShake(true);
  };
  const fail = (e: unknown) => reject(e instanceof ApiError ? e.code : '', errorText(e, step));
  const passwordMissing = (fresh: boolean) =>
    password
      ? reject('bad_password', errorText(new ApiError('bad_password'), step))
      : reject('bad_password', fresh ? `یک رمز عبور بگذارید؛ دست‌کم ${toFaDigits(MIN_PASSWORD)} نویسه.` : 'رمز عبور را بنویسید.');

  const validNewPassword = () => {
    if (password.length < MIN_PASSWORD) {
      passwordMissing(true);
      passRef.current?.focus();
      return false;
    }
    if (password === confirmation) return true;
    reject('mismatch', confirmation ? 'رمز عبور و تکرارش یکسان نیستند.' : 'رمز عبور را دوباره بنویسید.');
    confirmationRef.current?.focus();
    confirmationRef.current?.select();
    return false;
  };

  /** حساب روی دستگاه دیگری باز است: به‌جای خطا، فهرست دستگاه‌ها. */
  const askDevice = (e: unknown, then: (s: Session) => Promise<void>) => {
    if (!(e instanceof ApiError) || e.code !== 'device_limit' || !e.limit) return false;
    setLimit({ ...e.limit, then });
    setPick(e.limit.devices.find((d) => !d.locked)?.id ?? '');
    go('devices');
    return true;
  };

  /** دستگاه انتخاب‌شده بیرون می‌رود و ورود همان‌جا که مانده بود ادامه پیدا می‌کند. */
  const replaceDevice = async () => {
    if (!api || !limit || busy) return;
    if (!pick) return reject('no_device', 'یکی از دستگاه‌ها را برای خروج انتخاب کنید.');
    setBusy(true);
    setError('');
    try {
      await limit.then(await api.replaceDevice(limit.ticket, pick));
    } catch (e) {
      if (askDevice(e, limit.then)) return;
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const validPhone = () => {
    if (phone.length === 11 && phone.startsWith('09')) return true;
    if (!phone) reject('bad_phone', 'شماره موبایل را بنویسید.');
    else fail(new ApiError('bad_phone'));
    return false;
  };

  /** راه اصلی: شماره و رمز. */
  const logIn = async () => {
    if (!api || busy || !validPhone()) return;
    if (!password) return passwordMissing(false), passRef.current?.focus();
    setBusy(true);
    setError('');
    try {
      await finish(await api.login(phone, password, deviceLabel()), 'login');
    } catch (e) {
      if (askDevice(e, (s) => finish(s, 'login'))) return;
      fail(e);
      passRef.current?.select();
    } finally {
      setBusy(false);
    }
  };

  const sendCode = async () => {
    if (!api || busy || !validPhone()) return;
    // ویرایش رمز یا برگشت به همان شماره تا مهلت ارسال دوباره، پیامک تازه مصرف نمی‌کند.
    if (step === 'otp' && sentTo === phone && resendAt > Date.now()) {
      setNow(Date.now());
      setCode('');
      return go('code');
    }
    setBusy(true);
    setError('');
    try {
      const { retryAfter } = await api.requestOtp(phone);
      setSentTo(phone);
      setResendAt(Date.now() + retryAfter * 1000);
      setNow(Date.now());
      setCode('');
      if (step !== 'code') go('code');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'too_many' && step === 'code') setResendAt(Date.now() + (e.retryAfter ?? 60) * 1000);
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const finish = async (s: Session, kind: AuthMode) => {
    await signIn(s);
    // نام‌ها از این به بعد از سرور می‌آیند؛ همان‌ها در منو و صفحهٔ امروز دیده می‌شوند.
    if (s.user.name) prefs.setUserName(s.user.name);
    if (s.office.name) prefs.setOfficeName(s.office.name);
    // سرور قدیمی شهر را برنمی‌گرداند؛ همان که در ثبت‌نام انتخاب شد می‌ماند.
    const officeCity = s.office.city || (kind === 'signup' ? city.trim() : '');
    if (officeCity) prefs.setCity(officeCity);
    if (await store.hasSampleData()) await store.clearSampleData();
    if (kind === 'signup') {
      // دفتر تازه: آشنایی کوتاه همیشه می‌آید، حتی اگر این مرورگر قبلاً آشنایی را دیده باشد؛ بی‌فاصله جای این صفحه را می‌گیرد.
      prefs.setWelcomed(false);
      return onDone(kind);
    }
    // دستگاه تازه در دفتری که از قبل هست: آشنایی لازم نیست و نمونه‌ها نباید کنار فایل‌های واقعی دفتر بنشینند.
    prefs.setWelcomed(true);
    setLeaving(true);
    setTimeout(() => onDone(kind), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 520);
  };

  // خروج از مسیر ثبت‌نام، شمارهٔ تأییدشده و رمز نیمه‌کاره را به مسیر بعدی نمی‌برد.
  const switchTo = (f: Flow, isForgot = false) => {
    setTicket('');
    setInvite(null);
    setCode('');
    clearPasswords();
    setForgot(isForgot);
    setExisting(false);
    setName('');
    setOffice('');
    setCity('');
    setPlan(TRIAL_PLAN);
    go(f === 'password' ? 'phone' : 'otp', f);
  };

  const showLogin = () => {
    switchTo('password');
    setExisting(true);
  };

  const signupError = (e: unknown) => {
    if (e instanceof ApiError && e.code === 'account_exists') return showLogin();
    if (e instanceof ApiError && e.code === 'expired') {
      // مهلت بلیت ۱۵ دقیقه است. اگر شماره عوض نشود، مشخصات دفتر را نگه می‌داریم.
      setTicket('');
      setInvite(null);
      clearPasswords();
      setCode('');
      go('otp', flow);
      return reject('expired', 'مهلت ثبت‌نام تمام شد. شماره را دوباره تأیید کنید.');
    }
    fail(e);
  };

  /** ورود با کد انجام شد؛ اگر رمز را فراموش کرده یا هنوز رمزی ندارد، همین‌جا رمز تازه، بدون رمز قبلی. */
  const signedIn = async (s: Session) => {
    if (flow === 'code' && (forgot || s.user.hasPassword === false)) {
      setPending(s);
      clearPasswords();
      go('newpass');
    } else await finish(s, 'login');
  };

  const verify = async (value = code) => {
    if (!api || busy) return;
    if (value.length !== LEN) {
      reject('bad_code', value ? `کد ${toFaDigits(LEN)} رقم است؛ همه رقم‌ها را بنویسید.` : 'کد پیامک‌شده را بنویسید.');
      return codeRef.current?.focus();
    }
    setBusy(true);
    setError('');
    try {
      const r = await api.verify(phone, value, deviceLabel(), flow === 'signup' ? 'signup' : undefined);
      setSentTo('');
      if ('existing' in r) return showLogin();
      if ('session' in r) {
        // سرور قدیمی ممکن است به‌جای نتیجهٔ بررسی، نشست برگرداند.
        if (flow === 'signup') {
          await api.logout(r.session.refreshToken).catch(() => {});
          return showLogin();
        }
        await signedIn(r.session);
        return;
      }
      setTicket(r.signupToken);
      setInvite(r.invite);
      setCode('');
      if (r.invite) {
        if (!name.trim()) setName(r.invite.name);
        go('join');
      } else go(flow === 'signup' ? 'details' : 'nouser');
    } catch (e) {
      setCode('');
      if (flow === 'signup' && e instanceof ApiError && e.code === 'device_limit') return showLogin();
      if (askDevice(e, signedIn)) return;
      fail(e);
      codeRef.current?.focus();
    } finally {
      setBusy(false);
    }
  };

  /** نام‌ها خالی‌اند: پیام همان فیلدی را می‌گوید که خالی مانده. */
  const validNames = () => {
    if (name.trim() && office.trim()) return true;
    reject('bad_name', !name.trim() && !office.trim() ? 'نام خودتان و نام دفتر را بنویسید.' : !name.trim() ? 'نام خودتان را بنویسید.' : 'نام دفتر را بنویسید.');
    return false;
  };

  /** رمز تازه بعد از ورود با کد؛ «بعداً» هم همان ورود است، بی‌رمز. */
  const saveNewPassword = async (skip = false) => {
    if (!api || !pending || busy) return;
    const mode = pending.user.hasPassword === false ? 'existing' : 'login';
    if (skip) return void finish(pending, mode);
    if (!validNewPassword()) return;
    setBusy(true);
    setError('');
    try {
      await api.setPassword(pending.accessToken, password);
      toast('رمز تازه ذخیره شد؛ دفعه بعد با همین رمز وارد شوید');
      await finish({ ...pending, user: { ...pending.user, hasPassword: true } }, mode);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  /** پیوستن به دفتری که دعوت کرده: نام و رمز، بی‌کد دوباره. */
  const joinOffice = async () => {
    if (!api || busy || !invite) return;
    if (!name.trim()) return void fail(new ApiError('bad_name'));
    if (!validNewPassword()) return;
    setBusy(true);
    setError('');
    try {
      await finish(await api.join(ticket, name.trim(), password, deviceLabel()), 'join');
    } catch (e) {
      if (askDevice(e, (s) => finish(s, 'join'))) return;
      if (e instanceof ApiError && e.code === 'not_found') setInvite(null);
      signupError(e);
    } finally {
      setBusy(false);
    }
  };

  const createOffice = async () => {
    if (!api || busy) return;
    if (!ticket) return signupError(new ApiError('expired'));
    if (!validNewPassword()) return;
    setBusy(true);
    setError('');
    try {
      const session = await api.signup(ticket, name.trim(), office.trim(), city.trim(), password, deviceLabel(), chosen?.id);
      await finish(session, 'signup');
    } catch (e) {
      signupError(e);
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (step !== 'phone' && passRef.current && document.activeElement === passRef.current && !confirmation) return confirmationRef.current?.focus();
    if (step === 'phone') {
      // «بعدی» صفحه‌کلید گوشی در خانهٔ شماره به خانهٔ رمز می‌رود، نه اینکه خطای «رمز را بنویسید» بدهد
      if (phone && document.activeElement === phoneRef.current) return passRef.current?.focus();
      void logIn();
    } else if (step === 'otp') {
      if (flow === 'signup') {
        if (!validPhone()) return phoneRef.current?.focus();
        if (document.activeElement === phoneRef.current && !password) return passRef.current?.focus();
        if (!validNewPassword()) return;
        if (ticket) return go(invite ? 'join' : 'details');
      }
      void sendCode();
    } else if (step === 'details') {
      if (!validNames()) return;
      if (!city.trim()) return reject('bad_name', 'استان و شهر دفتر را انتخاب کنید.');
      go('plan');
    } else if (step === 'code') void verify();
    else if (step === 'newpass') void saveNewPassword();
    else if (step === 'join' && invite) void joinOffice();
    else if (step === 'devices') void replaceDevice();
    else if (step === 'plan') void createOffice();
    else if (step === 'nouser' || step === 'join') startOffice();
  };

  // کسی که با کد وارد شده و دفتر ندارد، از همان تأیید برای ثبت‌نام استفاده می‌کند.
  const startOffice = () => {
    if (flow === 'signup') return go('details');
    setForgot(false);
    setInvite(null);
    go('otp', 'signup');
  };

  const onCode = (raw: string) => {
    const v = toEnDigits(raw).replace(/\D/g, '').slice(0, LEN);
    setCode(v);
    if (error) setError('');
    // رقم ششم = ورود، بدون زدن دکمه (پر شدن خودکار از پیامک هم همین‌طور)
    if (v.length === LEN) void verify(v);
  };

  const steps: Step[] =
    step === 'devices' ? [] : step === 'join' ? ['otp', 'code', 'join'] :
    flow === 'signup' ? SIGNUP_STEPS : flow === 'code' ? (forgot || step === 'newpass' ? ['otp', 'code', 'newpass'] : ['otp', 'code']) : [];
  const idx = step === 'nouser' ? 1 : steps.indexOf(step);
  const back: Step | null =
    step === 'devices' ? (flow === 'password' ? 'phone' : 'otp') :
    step === 'otp' ? 'phone' : step === 'details' && invite ? 'join' :
    step === 'details' || step === 'code' || step === 'nouser' || step === 'join' ? 'otp' :
    step === 'plan' ? 'details' : null;
  const goBack = () => {
    if (busy || !back) return;
    if (back === 'phone') return switchTo('password');
    if (back === 'otp' && flow !== 'signup') return switchTo(flow, forgot);
    go(back);
  };
  const backLabel = step === 'nouser' ? 'شماره دیگر' : 'قبلی';
  const backButton = back && (
    <button type="button" className="ib wl-back" onClick={goBack} disabled={busy} aria-label={backLabel} title={backLabel}>
      <Icon name="back" />
    </button>
  );
  const adaptiveBack = isPhone || (flow === 'signup' && step === 'otp');
  const heading = (title: string) => {
    const h = <h1 id="lg-title" className={step === 'plan' ? 'wl-h lg-plan-h' : 'wl-h'}>{title}</h1>;
    return adaptiveBack && backButton ? <div className="lg-heading">{backButton}{h}</div> : h;
  };
  const isMobile = (n: string) => /گوشی|آیفون|تبلت|آیپد/.test(n);

  const phoneBad = !!error && errCode === 'bad_phone';
  const passBad = !!error && (errCode === 'wrong' || errCode === 'bad_password');
  const mismatch = !!error && errCode === 'mismatch';
  const newPasswordFields = (
    <>
      {step === 'newpass' && <input type="text" name="username" autoComplete="username" value={phone} readOnly hidden />}
      <PasswordField
        inputRef={passRef}
        readOnly={busy}
        label={step === 'newpass' ? 'رمز تازه' : 'رمز عبور جدید'}
        value={password}
        onChange={(v) => { setPassword(v); if (error) setError(''); }}
        autoComplete="new-password"
        bad={passBad}
        shake={shake && passBad}
        onShakeEnd={() => setShake(false)}
        aside={<span className="xs mute">دست‌کم {toFaDigits(MIN_PASSWORD)} نویسه</span>}
      />
      <PasswordField
        inputRef={confirmationRef}
        readOnly={busy}
        label="تکرار رمز عبور"
        confirmation
        value={confirmation}
        onChange={(v) => { setConfirmation(v); if (error) setError(''); }}
        autoComplete="new-password"
        bad={mismatch}
        shake={shake && mismatch}
        onShakeEnd={() => setShake(false)}
      />
    </>
  );
  const phoneField = (
    <label className="lbl lg-field">
      <span id="lg-phone-label">شماره موبایل</span>
      <span className={`lg-phone${phoneBad ? ' bad' : ''}${shake && phoneBad ? ' shake' : ''}`} onAnimationEnd={() => setShake(false)}>
        <Icon name="mobile" />
        <input
          ref={phoneRef}
          className="lg-input"
          type="tel"
          inputMode="numeric"
          dir="ltr"
          name="username"
          autoComplete={step === 'otp' && flow === 'code' ? 'tel-national' : 'username'}
          enterKeyHint={step === 'otp' && flow === 'code' ? 'send' : 'next'}
          placeholder="0912 345 6789"
          value={phoneInputText(phone)}
          readOnly={busy || step === 'join'}
          onChange={(e) => {
            const next = phoneDigits(e.target.value);
            if (next === phone) return;
            setPhone(next);
            if (existing) setExisting(false);
            if (step === 'otp') {
              if (ticket || (sentTo && sentTo === phone)) clearPasswords();
              setTicket('');
              setInvite(null);
              setCode('');
              setName('');
              setOffice('');
              setCity('');
              setPlan(TRIAL_PLAN);
            }
            if (error) setError('');
          }}
          aria-invalid={phoneBad}
          aria-labelledby="lg-phone-label"
          aria-describedby={existing ? 'lg-existing' : 'lg-msg'}
        />
      </span>
      {existing && <span id="lg-existing" role="status" className="sm lg-existing">این شماره موجوده</span>}
    </label>
  );

  return (
    <div className={`wl lg${leaving ? ' out' : ''}`} role="dialog" aria-modal="true" aria-labelledby="lg-title">
      <WelcomeHero office={step === 'join' ? (invite?.officeName ?? '') : flow === 'signup' ? office : ''} />

      <form className="wl-main" onSubmit={submit} noValidate>
        <header className="wl-top">
          <Logo size={34} word className="lg-brand" />
          <span className="sp" />
        </header>
        {steps.length > 0 && <StepBar at={idx} total={steps.length} label={step === 'otp' && flow === 'signup' ? 'شماره و رمز عبور' : STEP_LABEL[step]} />}
        {!adaptiveBack && backButton && <div className="wl-backrow">{backButton}</div>}

        <div ref={bodyRef} key={`${flow}-${step}`} className={`wl-body ${dir > 0 ? 'fwd' : 'back'}`}>
          {step === 'phone' && (
            <>
              <span className="eb">ورود</span>
              {/* «خوش برگشتید» فقط برای کسی که قبلاً روی این دستگاه وارد شده؛ کاربر تازه هنوز برنگشته. */}
              <h1 id="lg-title" className="wl-h">{!existing && prefs.welcomed ? 'به دفترتان خوش برگشتید' : 'ورود به دفترتان'}</h1>
              <p className="wl-lead">{existing ? 'برای ورود، رمز قبلی حسابتان را بنویسید.' : 'با شماره موبایل و رمز عبورتان وارد شوید.'}</p>
              {phoneField}
              <PasswordField
                inputRef={passRef}
                readOnly={busy}
                value={password}
                onChange={(v) => {
                  setPassword(v);
                  if (error) setError('');
                }}
                autoComplete="current-password"
                bad={passBad}
                shake={shake && passBad}
                onShakeEnd={() => setShake(false)}
              />
              {error && <Message id="lg-msg" error={error} />}
            </>
          )}

          {step === 'otp' && (
            <>
              {flow !== 'signup' && <span className="eb">{forgot ? 'فراموشی رمز' : 'ورود با کد پیامکی'}</span>}
              {heading(flow === 'signup' ? 'ثبت‌نام دفتر تازه' : forgot ? 'با یک کد پیامکی وارد شوید' : 'ورود بدون رمز')}
              {flow !== 'signup' && (
                <p className="wl-lead wl-keep">{forgot ? 'شماره را تأیید کنید و رمز تازه بگذارید.' : 'کد ورود را به شماره موبایلتان می‌فرستیم.'}</p>
              )}
              {phoneField}
              {flow === 'signup' && newPasswordFields}
              <Message id="lg-msg" error={error}>
                <Icon name={ticket ? 'check' : 'shield'} size="s" />
                {ticket ? 'شماره تأیید شده است.' : flow === 'signup' ? 'کد تأیید به این شماره پیامک می‌شود.' : 'کد را فقط در بوملک وارد کنید.'}
              </Message>
            </>
          )}

          {step === 'details' && (
            <>
              {heading('اطلاعات دفتر شما')}
              <div className="wl-fields">
                <label className="lbl">نام شما<input className="fld wl-fld" value={name} onChange={(e) => { setName(e.target.value); if (error) setError(''); }} maxLength={100} enterKeyHint="next" placeholder="مثلاً علی رضایی" autoComplete="name" aria-invalid={!!error && !name.trim()} /></label>
                <label className="lbl">نام دفتر<input className="fld wl-fld" value={office} onChange={(e) => { setOffice(e.target.value); if (error) setError(''); }} maxLength={200} enterKeyHint="next" placeholder="مثلاً املاک پارسا" autoComplete="organization" aria-invalid={!!error && !office.trim()} /></label>
              </div>
              <CityField compact={isPhone} value={city} onChange={(v) => { setCity(v); if (error) setError(''); }} className="wl-fld" invalid={!!error && !city.trim()} />
              {error && <Message id="lg-msg" error={error} />}
            </>
          )}

          {step === 'plan' && (
            <>
              {/* عنوان کوچک «ثبت‌نام دفتر تازه» این‌جا نمی‌آید: خط پیشرفت نام قدم را می‌گوید و قدم باید بی‌اسکرول جا شود */}
              {heading('دفترتان چند نفره است؟')}
              {/* اول پرسش قدم، بعد دورهٔ رایگان به‌عنوان اطمینان؛ خط زمانش نشان می‌دهد پلن انتخابی از امروز تا کی رایگان است */}
              <section className="lg-trial" aria-labelledby="lg-trial-t">
                <div className="lg-trial-head">
                  <span className="lg-trial-n" aria-hidden="true">{toFaDigits(trialDays)}</span>
                  <span className="lg-trial-copy">
                    <b id="lg-trial-t">
                      <span className="visually-hidden">{toFaDigits(trialDays)} </span>روز استفاده رایگان
                    </b>
                    <span><span className="lg-trial-dup">{toFaDigits(trialDays)} روز اول رایگان؛ </span><span className="lg-trial-nb">بدون نیاز به ثبت کارت بانکی.</span></span>
                  </span>
                </div>
                <ol className="lg-trial-line" aria-label="دوره رایگان">
                  <li>
                    <b>امروز</b>
                    <span>شروع با پلن «{toFaDigits(chosen?.name ?? 'دفتر')}»</span>
                  </li>
                  <li>
                    <b>{formatDate(new Date(Date.now() + trialDays * 86_400_000))}</b>
                    <span>پایان دوره رایگان</span>
                  </li>
                </ol>
              </section>
              <p className="lg-plan-cap" aria-hidden="true">
                <span>پلن</span>
                <span>شروع قیمت ماهانه</span>
              </p>
              <div className="lg-devs lg-plans" role="radiogroup" aria-label="پلن دفتر؛ قیمت‌ها ماهانه و برای بعد از دوره رایگان‌اند">
                {plans.map((p) => (
                  <label key={p.id} className={`lg-dev lg-plan${chosen?.id === p.id ? ' on' : ''}`}>
                    <input type="radio" name="lg-plan" value={p.id} checked={chosen?.id === p.id} onChange={() => setPlan(p.id)} />
                    <span className="lg-plan-art" aria-hidden="true">
                      <PlanArt plan={p} />
                    </span>
                    <span className="lg-dev-t">
                      <b>
                        {toFaDigits(p.name)}
                        {p.badge && <span className="tag ok lg-plan-badge">{toFaDigits(p.badge)}</span>}
                      </b>
                      <span className="xs mute">
                        {seatsText(p)}
                        {p.blurb && <span className="lg-plan-blurb"> · {toFaDigits(p.blurb)}</span>}
                      </span>
                    </span>
                    <span className="lg-plan-price">
                      <b>{formatGrouped(Math.min(...terms.map((t) => perMonthOf(p, t))))}</b>
                      <span className="xs mute">تومان در ماه</span>
                    </span>
                  </label>
                ))}
              </div>
              <Message id="lg-msg" error={error}>
                <Icon name="check" size="s" />
                پلن را بعداً هم می‌شود عوض کرد. بعد از دوره رایگان هیچ مبلغی خودکار پرداخت نمی‌شود.
              </Message>
            </>
          )}

          {step === 'code' && (
            <>
              <span className="eb">{flow === 'signup' ? 'ثبت‌نام دفتر تازه' : forgot ? 'فراموشی رمز' : 'ورود با کد'}</span>
              {heading('کد پیامک‌شده را بنویسید')}
              <p className="wl-lead wl-keep">
                به <b className="lg-num" dir="ltr">{formatPhone(phone)}</b> فرستادیم.{' '}
                <button type="button" className="lnk lg-link" onClick={goBack} disabled={busy}>تغییر شماره</button>
              </p>
              <div className={`lg-otp${error ? ' bad' : ''}${busy ? ' busy' : ''}${shake ? ' shake' : ''}`} onAnimationEnd={() => setShake(false)} onClick={() => codeRef.current?.focus()}>
                <input
                  ref={codeRef}
                  className="lg-otp-in"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  enterKeyHint="done"
                  maxLength={LEN}
                  value={code}
                  onChange={(e) => onCode(e.target.value)}
                  aria-label="کد شش‌رقمی"
                  aria-invalid={!!error}
                  aria-describedby={error ? 'lg-otp-error lg-msg' : 'lg-msg'}
                  readOnly={busy}
                />
                {Array.from({ length: LEN }, (_, i) => (
                  <span key={i} className={`lg-cell${i < code.length ? ' on' : ''}${i === Math.min(code.length, LEN - 1) ? ' cur' : ''}`} aria-hidden="true">
                    {code[i] ?? ''}
                  </span>
                ))}
              </div>
              {error && <Message id="lg-otp-error" error={error} />}
              <Message id="lg-msg" error="">
                {left > 0 ? (
                  <span className="mute">ارسال دوباره تا <b className="lg-num">{clock(left)}</b></span>
                ) : (
                  <button type="button" className="lnk lg-link" onClick={() => void sendCode()} disabled={busy}>
                    <Icon name="sync" size="s" />
                    کد نرسید؟ دوباره بفرست
                  </button>
                )}
              </Message>
            </>
          )}

          {step === 'nouser' && (
            <>
              <span className="eb">حسابی پیدا نشد</span>
              {heading('این شماره هنوز در بوملک حساب ندارد')}
              <p className="wl-lead wl-keep">
                اگر دفترتان حساب دارد، با شماره‌ای وارد شوید که در دفتر ثبت شده. اگر نه، همین حالا با{' '}
                <b className="lg-num" dir="ltr">{formatPhone(phone)}</b> دفتر تازه بسازید؛ کد دوباره لازم نیست.
              </p>
              <Message id="lg-msg" error={error} />
            </>
          )}

          {step === 'join' && (
            <>
              <span className="eb">دعوت به دفتر</span>
              {invite ? (
                <>
                  {heading('به «' + invite.officeName + '» بپیوندید')}
                  <p className="wl-lead wl-keep">
                    {invite.invitedBy} شما را به‌عنوان <b>{invite.role === 'manager' ? 'مدیر' : 'مشاور'}</b> به دفتر دعوت کرده است.{flow === 'code' && ' نامتان را ببینید و یک رمز عبور بگذارید.'}
                  </p>
                  <div className="wl-fields lg-one">
                    <label className="lbl">نام شما<input className="fld wl-fld" value={name} onChange={(e) => { setName(e.target.value); if (error) setError(''); }} maxLength={100} enterKeyHint="next" placeholder="مثلاً سارا نوری" autoComplete="name" aria-invalid={!!error && errCode === 'bad_name'} aria-describedby="lg-msg" /></label>
                  </div>
                  {phoneField}
                  {flow === 'code' && newPasswordFields}
                  <Message id="lg-msg" error={error}>
                    <Icon name="check" size="s" />
                    شماره‌تان همین الان تأیید شد؛ کد دوباره لازم نیست.
                  </Message>
                </>
              ) : (
                <>
                  {heading('دعوت برقرار نیست')}
                  <Message id="lg-msg" error={error} />
                </>
              )}
            </>
          )}

          {step === 'devices' && limit && (
            <>
              <span className="eb">دستگاه‌های دفتر پر است</span>
              {heading('همه دستگاه‌های دفتر وارد شده‌اند')}
              <p className="wl-lead wl-keep">
                اشتراک دفترتان برای {toFaDigits(limit.seats)} نفر است و همین تعداد دستگاه در بوملک وارد شده. برای ورود از این‌جا، یکی را خارج کنید؛ فایل‌ها و اطلاعات دفتر سر جایشان می‌مانند.
              </p>
              <div className="lg-devs" role="radiogroup" aria-label="دستگاهی که خارج می‌شود">
                {limit.devices.map((d) => (
                  <label key={d.id} className={`lg-dev${pick === d.id ? ' on' : ''}${d.locked ? ' off' : ''}`}>
                    <input type="radio" name="lg-dev" value={d.id} checked={pick === d.id} disabled={d.locked} onChange={() => setPick(d.id)} />
                    <Icon name={isMobile(d.name) ? 'mobile' : 'pc'} />
                    <span className="lg-dev-t">
                      <b>{d.name}</b>
                      <span className="xs mute">
                        {d.mine ? 'دستگاه خودتان' : d.owner} · {d.locked ? 'فقط مدیر می‌تواند خارجش کند' : `آخرین استفاده: ${seen(d.lastSeenAt)}`}
                      </span>
                    </span>
                    <Icon name="check" size="s" className="lg-dev-ok" />
                  </label>
                ))}
              </div>
              <Message id="lg-msg" error={error}>
                <Icon name="users" size="s" />
                دستگاه بیشتری لازم دارید؟ مدیر دفتر می‌تواند نفرات اشتراک را بیشتر کند.
              </Message>
            </>
          )}

          {step === 'newpass' && (
            <>
              <span className="eb">{forgot ? 'فراموشی رمز' : 'وارد شدید'}</span>
              <h1 id="lg-title" className="wl-h">{forgot ? 'رمز تازه بگذارید' : 'یک رمز عبور بگذارید'}</h1>
              <p className="wl-lead">از این به بعد با شماره و همین رمز، بی‌معطلیِ پیامک وارد می‌شوید.</p>
              {newPasswordFields}
              <Message id="lg-msg" error={error}>
                <Icon name="shield" size="s" />
                رمز را فقط خودتان بدانید؛ بوملک هیچ‌وقت آن را از شما نمی‌پرسد.
              </Message>
            </>
          )}
        </div>

        <footer className="wl-ft">
          {step === 'newpass' && <button type="button" className="btn btn-back btn-lg" onClick={() => void saveNewPassword(true)} disabled={busy}>بعداً</button>}
          {step === 'join' && invite && <button type="button" className="btn btn-back btn-lg" onClick={startOffice} disabled={busy}>دفتر جدا می‌سازم</button>}
          <span className="sp" />
          <button type="submit" className="btn btn-p btn-lg wl-primary" disabled={busy} aria-busy={busy}>
            {busy
              ? step === 'otp' ? 'در حال فرستادن…' : 'لحظه‌ای صبر کنید…'
              : step === 'phone' ? 'ورود'
              : step === 'otp' ? (ticket ? 'ادامه' : flow === 'signup' ? 'دریافت کد تأیید' : 'دریافت کد')
              : step === 'details' ? 'ادامه و انتخاب پلن'
              : step === 'plan' ? 'ساخت حساب و ورود'
              : step === 'code' ? (flow === 'signup' ? 'تأیید و ادامه' : 'ورود')
              : step === 'newpass' ? 'ذخیره و ورود'
              : step === 'join' && invite ? 'پیوستن به دفتر'
              : step === 'devices' ? 'خروج آن دستگاه و ورود'
              : 'ساختن دفتر تازه'}
          </button>
        </footer>
        {/* راه‌های دیگر (پیامک، ثبت‌نام، ورود) بعد از دکمهٔ اصلی می‌آیند تا دکمه درست زیر فیلدها باشد */}
        {step === 'phone' ? (
          <div key="after-phone" className="wl-after">
            <div className="lg-options">
              <button type="button" className="lnk lg-link" disabled={busy} onClick={() => switchTo('code', true)}>فراموشی رمز عبور</button>
              <button type="button" className="lnk lg-link" disabled={busy} onClick={() => switchTo('code')}>ورود با کد پیامکی</button>
            </div>
            <p className="lg-switch">
              دفترتان هنوز در بوملک حساب ندارد؟
              <button type="button" className="lnk lg-link" disabled={busy} onClick={() => switchTo('signup')}>ثبت‌نام دفتر تازه</button>
            </p>
          </div>
        ) : step === 'otp' ? (
          <div key="after-otp" className="wl-after">
            <p className="lg-switch">
              {flow === 'signup' ? 'قبلاً ثبت‌نام کرده‌اید؟' : 'رمزتان را می‌دانید؟'}
              <button type="button" className="lnk lg-link" onClick={() => switchTo('password')} disabled={busy}>
                {flow === 'signup' ? 'ورود به حساب' : 'ورود با رمز عبور'}
              </button>
            </p>
          </div>
        ) : null}
      </form>
    </div>
  );
}

/** رمز عبور با دکمهٔ نمایش؛ مدیر رمز مرورگر از روی autoComplete پیدایش می‌کند. */
function PasswordField(props: {
  inputRef: RefObject<HTMLInputElement | null>;
  label?: string;
  confirmation?: boolean;
  readOnly?: boolean;
  value: string;
  onChange: (v: string) => void;
  autoComplete: 'current-password' | 'new-password';
  bad?: boolean;
  shake?: boolean;
  onShakeEnd?: () => void;
  aside?: ReactNode;
}) {
  const [show, setShow] = useState(false);
  const id = useId();
  return (
    <div className="lbl lg-field">
      <span className="lg-lblrow">
        <label htmlFor={id}>{props.label ?? 'رمز عبور'}</label>
        {props.aside}
      </span>
      <span className={`lg-phone lg-pass${props.bad ? ' bad' : ''}${props.shake ? ' shake' : ''}`} onAnimationEnd={props.onShakeEnd}>
        <Icon name="lock" />
        <input
          ref={props.inputRef}
          id={id}
          className="lg-input"
          type={show ? 'text' : 'password'}
          name={props.confirmation ? 'passwordConfirmation' : 'password'}
          autoComplete={props.autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          dir="ltr"
          enterKeyHint={props.autoComplete === 'new-password' && !props.confirmation ? 'next' : 'go'}
          maxLength={128}
          value={props.value}
          readOnly={props.readOnly}
          onChange={(e) => props.onChange(e.target.value)}
          aria-invalid={props.bad}
          aria-describedby="lg-msg"
        />
        {/* با موس فوکوس در فیلد می‌ماند تا Enter بعدی فرم را بفرستد، نه دوباره دکمه را بزند. */}
        <button type="button" className="ib ghost lg-eye" onMouseDown={(e) => e.preventDefault()} onClick={() => setShow((v) => !v)} aria-label={props.confirmation ? (show ? 'پنهان کردن تکرار رمز' : 'نمایش تکرار رمز') : (show ? 'پنهان کردن رمز' : 'نمایش رمز')} aria-pressed={show}>
          <Icon name={show ? 'eyeOff' : 'eye'} />
        </button>
      </span>
    </div>
  );
}

/** «یک نفر»، «تا ۵ نفر»، یا «۱۰ نفر و بیشتر» برای پلنی که نفر اضافه می‌گیرد. */
function seatsText(p: Plan): string {
  if (p.seats <= 1) return 'یک نفر';
  return p.extra ? `${toFaDigits(p.seats)} نفر و بیشتر` : `تا ${toFaDigits(p.seats)} نفر`;
}

function Message({ id, error, children }: { id: string; error: string; children?: ReactNode }) {
  return (
    <p id={id} className={`lg-msg${error ? ' err' : ''}`} role={error ? 'alert' : undefined} aria-live="polite">
      {error ? (
        <>
          <Icon name="warn" size="s" />
          {error}
        </>
      ) : (
        children
      )}
    </p>
  );
}
