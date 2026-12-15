import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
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
/** ثبت‌نام چند قدم کوتاه است تا روی گوشی هیچ قدمی اسکرول نخورد: plan (پلن دورهٔ رایگان)، details (نام‌ها)، place (شهر)، account (شماره و رمز). */
type Step = 'phone' | 'otp' | 'plan' | 'details' | 'place' | 'account' | 'code' | 'nouser' | 'newpass' | 'join' | 'devices';
const STEP_LABEL: Record<Step, string> = {
  phone: 'ورود', otp: 'شماره موبایل', plan: 'پلن دفتر', details: 'نام شما و دفتر', place: 'شهر دفتر', account: 'شماره و رمز عبور',
  code: 'کد پیامکی', nouser: 'شماره', newpass: 'رمز تازه', join: 'پیوستن به دفتر', devices: 'دستگاه‌ها',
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
      return step === 'join' ? 'نامتان را بنویسید.' : step === 'details' ? 'نام خودتان و نام دفتر را بنویسید.' : step === 'place' ? 'استان و شهر دفتر را انتخاب کنید.' : 'نام شما، نام دفتر، استان و شهر دفتر را بنویسید.';
    case 'no_seat':
      return 'در این دفتر جای خالی نمانده. به مدیر دفتر بگویید یک جا آزاد کند، بعد دوباره امتحان کنید.';
    case 'not_found':
      return 'این دعوت دیگر برقرار نیست. اگر لازم است، مدیر دفتر دوباره دعوتتان کند؛ یا دفتر خودتان را بسازید.';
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
 * ثبت‌نام: نام شما، نام دفتر، شماره و رمز ← کد پیامکی برای تأیید شماره ← آشنایی کوتاه.
 * این‌که شماره‌ای حساب دارد یا نه نه از رمز اشتباه معلوم می‌شود و نه پیش از کد درست، تا کسی نتواند شماره‌ها را امتحان کند.
 */
export function Login({ onDone }: { onDone: (mode: AuthMode) => void }) {
  const { api, signIn } = useAuth();
  const prefs = usePrefsContext();
  const store = useStore();
  const toast = useToast();
  const isPhone = usePhone();
  const [flow, setFlow] = useState<Flow>('password');
  const [step, setStep] = useState<Step>('phone');
  // از «فراموش کردید؟» آمده: بعد از کد، رمز تازه.
  const [forgot, setForgot] = useState(false);
  const [password, setPassword] = useState('');
  // ورود با کد انجام شد و حالا رمز تازه می‌گذارد؛ نشست تا آن موقع کنار نگه داشته می‌شود.
  const [pending, setPending] = useState<Session | null>(null);
  // فقط سرور توسعه: کدی که به‌جای پیامک روی صفحه می‌آید.
  const [devCode, setDevCode] = useState('');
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
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [leaving, setLeaving] = useState(false);
  // سقف دستگاه: فهرست دستگاه‌های باز حساب و این‌که بعد از بیرون کردن یکی، ورود از کجا ادامه پیدا کند.
  const [limit, setLimit] = useState<(DeviceLimit & { then: (s: Session) => Promise<void> }) | null>(null);
  const [pick, setPick] = useState('');
  const bodyRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);

  const order: Step[] = ['phone', 'otp', 'plan', 'details', 'place', 'account', 'code', 'nouser', 'newpass', 'join', 'devices'];
  const go = (s: Step, f: Flow = flow) => {
    setDir(order.indexOf(s) >= order.indexOf(step) ? 1 : -1);
    setError('');
    setFlow(f);
    setStep(s);
  };

  // ثبت‌نام: فهرست تازهٔ پلن‌ها و قیمت‌ها از سرور؛ بی‌اینترنت همان که روی دستگاه مانده (یا پیش‌فرض).
  const wantsPlans = flow === 'signup' || step === 'nouser' || step === 'join';
  useEffect(() => {
    if (!wantsPlans || !api) return;
    return watchCatalog(() => api.plans(), keepCatalog);
  }, [wantsPlans, api]);
  const { plans, terms } = forSale(catalog);
  const chosen: Plan | undefined = plans.find((p) => p.id === plan) ?? plans.find((p) => p.id === TRIAL_PLAN) ?? plans[0];

  // هر قدم تازه، فیلد اصلی‌اش فوکوس می‌گیرد؛ روی گوشی نه، تا صفحه‌کلید بی‌خواسته باز نشود و صفحه را جابه‌جا نکند.
  useEffect(() => {
    if (isPhone) return;
    bodyRef.current?.querySelector<HTMLInputElement>('input:not([readonly])')?.focus();
  }, [step, flow, isPhone]);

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
    setBusy(true);
    setError('');
    try {
      const { retryAfter, devCode: dev } = await api.requestOtp(phone);
      setDevCode(dev ?? '');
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

  const createOffice = async (t: string) => {
    if (!api) return;
    try {
      await finish(await api.signup(t, name.trim(), office.trim(), city.trim(), password, deviceLabel(), chosen?.id), 'signup');
    } catch (e) {
      // شماره از قبل حساب داشت و آن حساب روی دستگاه دیگری باز است.
      if (!askDevice(e, (s) => finish(s, 'existing'))) throw e;
    }
  };

  /** ورود با کد انجام شد؛ اگر رمز را فراموش کرده یا هنوز رمزی ندارد، همین‌جا رمز تازه، بدون رمز قبلی. */
  const signedIn = async (s: Session) => {
    if (flow === 'code' && (forgot || s.user.hasPassword === false)) {
      setPending(s);
      setPassword('');
      go('newpass');
    } else await finish(s, flow === 'signup' ? 'existing' : 'login');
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
      const r = await api.verify(phone, value, deviceLabel());
      if ('session' in r) {
        // ثبت‌نام با شماره‌ای که از قبل حساب دارد: همان حساب و همان رمز قبلی باز می‌شود، چیزی دوباره ساخته نمی‌شود.
        if (flow === 'signup') toast('این شماره از قبل در بوملک حساب داشت؛ وارد همان حساب شدید');
        await signedIn(r.session);
      } else if (r.invite) {
        // دعوت شده: پیوستن به همان دفتر راه اصلی است؛ ساختن دفتر جدا هم یک دکمه آن‌طرف‌تر است.
        setTicket(r.signupToken);
        setInvite(r.invite);
        if (!name.trim()) setName(r.invite.name);
        if (flow !== 'signup') setPassword('');
        go('join');
      } else if (flow === 'signup') {
        await createOffice(r.signupToken);
      } else {
        setTicket(r.signupToken);
        go('nouser');
      }
    } catch (e) {
      setCode('');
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

  const validDetails = () => {
    if (!name.trim() || !office.trim() || !city.trim()) return fail(new ApiError('bad_name')), false;
    if (!ticket && !validPhone()) return false;
    if (password.length < MIN_PASSWORD) return passwordMissing(true), passRef.current?.focus(), false;
    return true;
  };

  /** رمز تازه بعد از ورود با کد؛ «بعداً» هم همان ورود است، بی‌رمز. */
  const saveNewPassword = async (skip = false) => {
    if (!api || !pending || busy) return;
    const mode = pending.user.hasPassword === false ? 'existing' : 'login';
    if (skip) return void finish(pending, mode);
    if (password.length < MIN_PASSWORD) return passwordMissing(true), passRef.current?.focus();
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
    if (password.length < MIN_PASSWORD) return passwordMissing(true), passRef.current?.focus();
    setBusy(true);
    setError('');
    try {
      await finish(await api.join(ticket, name.trim(), password, deviceLabel()), 'join');
    } catch (e) {
      if (askDevice(e, (s) => finish(s, 'join'))) return;
      if (e instanceof ApiError && e.code === 'expired') {
        // بلیت ربع ساعت اعتبار دارد؛ بعدش یک کد تازه.
        setTicket('');
        setInvite(null);
        go('otp', 'code');
      } else if (e instanceof ApiError && e.code === 'not_found') setInvite(null);
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  /** ثبت‌نام: با شماره‌ای که همین الان تأیید شده دیگر کد نمی‌خواهد. */
  const submitDetails = async () => {
    if (!validDetails()) return;
    if (!ticket) return void sendCode();
    setBusy(true);
    setError('');
    try {
      await createOffice(ticket);
    } catch (e) {
      fail(e);
      // بلیت ساختن دفتر ربع ساعت اعتبار دارد؛ بعدش با کد تازه.
      if (e instanceof ApiError && e.code === 'expired') setTicket('');
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (step === 'phone') {
      // «بعدی» صفحه‌کلید گوشی در خانهٔ شماره به خانهٔ رمز می‌رود، نه اینکه خطای «رمز را بنویسید» بدهد
      if (phone && document.activeElement === phoneRef.current) return passRef.current?.focus();
      void logIn();
    }
    else if (step === 'otp') void sendCode();
    else if (step === 'details') {
      if (validNames()) go('place');
    } else if (step === 'place') {
      if (city.trim()) go('account');
      else fail(new ApiError('bad_name'));
    } else if (step === 'account') void submitDetails();
    else if (step === 'code') void verify();
    else if (step === 'newpass') void saveNewPassword();
    else if (step === 'join') void (invite ? joinOffice() : go(flow === 'signup' ? 'details' : 'plan', 'signup'));
    else if (step === 'devices') void replaceDevice();
    else if (step === 'plan') go('details', 'signup');
    else go('plan', 'signup');
  };

  const onCode = (raw: string) => {
    const v = toEnDigits(raw).replace(/\D/g, '').slice(0, LEN);
    setCode(v);
    if (error) setError('');
    // رقم ششم = ورود، بدون زدن دکمه (پر شدن خودکار از پیامک هم همین‌طور)
    if (v.length === LEN) void verify(v);
  };

  const switchTo = (f: Flow, isForgot = false) => {
    setTicket('');
    setInvite(null);
    setCode('');
    setForgot(isForgot);
    if (f !== 'code') setPassword('');
    go(f === 'password' ? 'phone' : f === 'code' ? 'otp' : 'plan', f);
  };

  // ورود با رمز یک صفحه است و نقطهٔ قدم ندارد.
  const steps: Step[] =
    step === 'devices'
      ? []
      : step === 'join'
      ? flow === 'signup' ? ['plan', 'details', 'place', 'account', 'code', 'join'] : ['otp', 'code', 'join']
      : flow === 'signup' ? (ticket ? ['plan', 'details', 'place', 'account'] : ['plan', 'details', 'place', 'account', 'code']) : flow === 'code' ? (forgot || step === 'newpass' ? ['otp', 'code', 'newpass'] : ['otp', 'code']) : [];
  const idx = step === 'nouser' ? 1 : steps.indexOf(step);
  const back: Step | null =
    step === 'devices' ? (flow === 'password' ? 'phone' : 'otp') : step === 'code' ? (flow === 'signup' ? 'account' : 'otp') : step === 'account' ? 'place' : step === 'place' ? 'details' : step === 'otp' ? 'phone' : step === 'nouser' ? 'otp' : step === 'details' ? 'plan' : step === 'plan' && ticket ? (invite ? 'join' : 'nouser') : null;
  const backFlow = (s: Step): Flow => (s === 'phone' ? 'password' : s === 'otp' || s === 'nouser' ? 'code' : flow);
  const isMobile = (n: string) => /گوشی|آیفون|تبلت|آیپد/.test(n);

  const phoneBad = !!error && errCode === 'bad_phone';
  const passBad = !!error && (errCode === 'wrong' || errCode === 'bad_password');
  const phoneField = (
    <label className="lbl lg-field">
      شماره موبایل
      <span className={`lg-phone${phoneBad ? ' bad' : ''}${shake && phoneBad ? ' shake' : ''}${ticket ? ' done' : ''}`} onAnimationEnd={() => setShake(false)}>
        <Icon name={ticket ? 'check' : 'mobile'} />
        <input
          ref={phoneRef}
          className="lg-input"
          type="tel"
          inputMode="numeric"
          dir="ltr"
          autoComplete={step === 'otp' ? 'tel-national' : 'username'}
          enterKeyHint={step === 'otp' ? 'send' : 'next'}
          placeholder="0912 345 6789"
          value={phoneInputText(phone)}
          readOnly={!!ticket}
          onChange={(e) => {
            setPhone(phoneDigits(e.target.value));
            if (error) setError('');
          }}
          aria-invalid={phoneBad}
          aria-describedby="lg-msg"
        />
      </span>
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
        {steps.length > 0 && <StepBar at={idx} total={steps.length} label={STEP_LABEL[step]} />}
        {/* قدم قبلی: فقط یک فلش زیر خط پیشرفت، جدا از دکمهٔ اصلی پایین (خواست مهدی) */}
        {back && (
          <div className="wl-backrow">
            <button type="button" className="ib wl-back" onClick={() => go(back, backFlow(back))} disabled={busy} aria-label={step === 'nouser' ? 'شماره دیگر' : 'قبلی'} title={step === 'nouser' ? 'شماره دیگر' : 'قبلی'}>
              <Icon name="back" />
            </button>
          </div>
        )}

        <div ref={bodyRef} key={`${flow}-${step}`} className={`wl-body ${dir > 0 ? 'fwd' : 'back'}`}>
          {step === 'phone' && (
            <>
              <span className="eb">ورود</span>
              {/* «خوش برگشتید» فقط برای کسی که قبلاً روی این دستگاه وارد شده؛ کاربر تازه هنوز برنگشته. */}
              <h1 id="lg-title" className="wl-h">{prefs.welcomed ? 'به دفترتان خوش برگشتید' : 'ورود به دفترتان'}</h1>
              <p className="wl-lead">با شماره موبایل و رمز عبورتان وارد شوید.</p>
              {phoneField}
              <PasswordField
                inputRef={passRef}
                value={password}
                onChange={(v) => {
                  setPassword(v);
                  if (error) setError('');
                }}
                autoComplete="current-password"
                bad={passBad}
                shake={shake && passBad}
                onShakeEnd={() => setShake(false)}
                aside={<button type="button" className="lnk lg-link" onClick={() => switchTo('code', true)}>فراموش کردید؟</button>}
              />
              {/* بی‌خطا جای خالی نمی‌گیرد تا راه دوم ورود درست زیر رمز بنشیند. */}
              {error && <Message id="lg-msg" error={error} />}
            </>
          )}

          {step === 'otp' && (
            <>
              <span className="eb">{forgot ? 'فراموشی رمز' : 'ورود با کد پیامکی'}</span>
              <h1 id="lg-title" className="wl-h">{forgot ? 'با یک کد پیامکی وارد شوید' : 'ورود بدون رمز'}</h1>
              <p className="wl-lead">
                {forgot ? 'شماره‌تان را بزنید؛ کدی پیامک می‌کنیم و بعد از ورود، همان‌جا رمز تازه می‌گذارید.' : 'شماره موبایلتان را بزنید؛ یک کد کوتاه پیامک می‌کنیم.'}
              </p>
              {phoneField}
              <Message id="lg-msg" error={error}>
                <Icon name="shield" size="s" />
                اطلاعات دفترتان فقط برای خودتان و همکارانتان دیده می‌شود.
              </Message>
            </>
          )}

          {step === 'details' && (
            <>
              <span className="eb">ثبت‌نام دفتر تازه</span>
              <h1 id="lg-title" className="wl-h">دفترتان را در بوملک بسازیم</h1>
              <p className="wl-lead">اول نام خودتان و دفترتان. بعداً از تنظیمات هم عوض می‌شوند.</p>
              <div className="wl-fields">
                <label className="lbl">نام شما<input className="fld wl-fld" value={name} onChange={(e) => { setName(e.target.value); if (error) setError(''); }} maxLength={100} enterKeyHint="next" placeholder="مثلاً علی رضایی" autoComplete="name" aria-invalid={!!error && !name.trim()} /></label>
                <label className="lbl">نام دفتر<input className="fld wl-fld" value={office} onChange={(e) => { setOffice(e.target.value); if (error) setError(''); }} maxLength={200} enterKeyHint="next" placeholder="مثلاً املاک پارسا" autoComplete="organization" aria-invalid={!!error && !office.trim()} /></label>
              </div>
              <Message id="lg-msg" error={error} />
            </>
          )}

          {step === 'plan' && (
            <>
              {/* عنوان کوچک «ثبت‌نام دفتر تازه» این‌جا نمی‌آید: خط پیشرفت نام قدم را می‌گوید و قدم باید بی‌اسکرول جا شود */}
              <h1 id="lg-title" className="wl-h lg-plan-h">دفترتان چند نفره است؟</h1>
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

          {step === 'place' && (
            <>
              <span className="eb">ثبت‌نام دفتر تازه</span>
              <h1 id="lg-title" className="wl-h">دفترتان در کدام شهر است؟</h1>
              <p className="wl-lead">محله‌ها و خیابان‌های پیشنهادی فایل‌ها از همین شهر می‌آیند.</p>
              <CityField value={city} onChange={(v) => { setCity(v); if (error) setError(''); }} className="wl-fld" invalid={!!error && !city.trim()} />
              <Message id="lg-msg" error={error} />
            </>
          )}

          {step === 'account' && (
            <>
              <span className="eb">ثبت‌نام دفتر تازه</span>
              <h1 id="lg-title" className="wl-h">شماره و رمز ورود</h1>
              <p className="wl-lead">با همین شماره و رمز روی هر دستگاهی وارد دفترتان می‌شوید.</p>
              {phoneField}
              <PasswordField
                inputRef={passRef}
                label="رمز عبور برای ورودهای بعدی"
                value={password}
                onChange={(v) => {
                  setPassword(v);
                  if (error) setError('');
                }}
                autoComplete="new-password"
                bad={passBad}
                shake={shake && passBad}
                onShakeEnd={() => setShake(false)}
                aside={<span className="xs mute">دست‌کم {toFaDigits(MIN_PASSWORD)} نویسه</span>}
              />
              <Message id="lg-msg" error={error}>
                {ticket ? (
                  <><Icon name="check" size="s" />این شماره همین الان تأیید شد؛ کد دوباره لازم نیست.</>
                ) : (
                  <><Icon name="shield" size="s" />برای تأیید شماره یک کد پیامک می‌کنیم.</>
                )}
              </Message>
            </>
          )}

          {step === 'code' && (
            <>
              <span className="eb">{flow === 'signup' ? 'ثبت‌نام دفتر تازه' : forgot ? 'فراموشی رمز' : 'ورود با کد'}</span>
              <h1 id="lg-title" className="wl-h">کد پیامک‌شده را بنویسید</h1>
              <p className="wl-lead wl-keep">
                به <b className="lg-num" dir="ltr">{formatPhone(phone)}</b> فرستادیم.{' '}
                <button type="button" className="lnk lg-link" onClick={() => go(flow === 'signup' ? 'account' : 'otp')}>تغییر شماره</button>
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
                  aria-describedby="lg-msg"
                  readOnly={busy}
                />
                {Array.from({ length: LEN }, (_, i) => (
                  <span key={i} className={`lg-cell${i < code.length ? ' on' : ''}${i === Math.min(code.length, LEN - 1) ? ' cur' : ''}`} aria-hidden="true">
                    {code[i] ?? ''}
                  </span>
                ))}
              </div>
              <Message id="lg-msg" error={error}>
                {left > 0 ? (
                  <span className="mute">ارسال دوباره تا <b className="lg-num">{clock(left)}</b></span>
                ) : (
                  <button type="button" className="lnk lg-link" onClick={() => void sendCode()} disabled={busy}>
                    <Icon name="sync" size="s" />
                    کد نرسید؟ دوباره بفرست
                  </button>
                )}
              </Message>
              {(devCode || api?.demoCode) && <span className="lg-demo">نسخه آزمایشی (پیامک واقعی فرستاده نمی‌شود): کد <b className="lg-num">{toFaDigits(devCode || api?.demoCode || '')}</b></span>}
            </>
          )}

          {step === 'nouser' && (
            <>
              <span className="eb">حسابی پیدا نشد</span>
              <h1 id="lg-title" className="wl-h">این شماره هنوز در بوملک حساب ندارد</h1>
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
                  <h1 id="lg-title" className="wl-h">به «{invite.officeName}» بپیوندید</h1>
                  <p className="wl-lead wl-keep">
                    {invite.invitedBy} شما را به‌عنوان <b>{invite.role === 'manager' ? 'مدیر' : 'مشاور'}</b> به دفتر دعوت کرده است. نامتان را ببینید و یک رمز عبور بگذارید.
                  </p>
                  <div className="wl-fields lg-one">
                    <label className="lbl">نام شما<input className="fld wl-fld" value={name} onChange={(e) => { setName(e.target.value); if (error) setError(''); }} maxLength={100} enterKeyHint="next" placeholder="مثلاً سارا نوری" autoComplete="name" aria-invalid={!!error && errCode === 'bad_name'} aria-describedby="lg-msg" /></label>
                  </div>
                  {phoneField}
                  <PasswordField
                    inputRef={passRef}
                    label="رمز عبور برای ورودهای بعدی"
                    value={password}
                    onChange={(v) => {
                      setPassword(v);
                      if (error) setError('');
                    }}
                    autoComplete="new-password"
                    bad={passBad}
                    shake={shake && passBad}
                    onShakeEnd={() => setShake(false)}
                    aside={<span className="xs mute">دست‌کم {toFaDigits(MIN_PASSWORD)} نویسه</span>}
                  />
                  <Message id="lg-msg" error={error}>
                    <Icon name="check" size="s" />
                    شماره‌تان همین الان تأیید شد؛ کد دوباره لازم نیست.
                  </Message>
                </>
              ) : (
                <>
                  <h1 id="lg-title" className="wl-h">دعوت برقرار نیست</h1>
                  <Message id="lg-msg" error={error} />
                </>
              )}
            </>
          )}

          {step === 'devices' && limit && (
            <>
              <span className="eb">دستگاه‌های دفتر پر است</span>
              <h1 id="lg-title" className="wl-h">همه دستگاه‌های دفتر وارد شده‌اند</h1>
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
              <PasswordField
                inputRef={passRef}
                label="رمز تازه"
                value={password}
                onChange={(v) => {
                  setPassword(v);
                  if (error) setError('');
                }}
                autoComplete="new-password"
                bad={passBad}
                shake={shake && passBad}
                onShakeEnd={() => setShake(false)}
                aside={<span className="xs mute">دست‌کم {toFaDigits(MIN_PASSWORD)} نویسه</span>}
              />
              <Message id="lg-msg" error={error}>
                <Icon name="shield" size="s" />
                رمز را فقط خودتان بدانید؛ بوملک هیچ‌وقت آن را از شما نمی‌پرسد.
              </Message>
            </>
          )}
        </div>

        <footer className="wl-ft">
          {step === 'newpass' && <button type="button" className="btn btn-back btn-lg" onClick={() => void saveNewPassword(true)} disabled={busy}>بعداً</button>}
          {step === 'join' && invite && <button type="button" className="btn btn-back btn-lg" onClick={() => go(flow === 'signup' ? 'details' : 'plan', 'signup')} disabled={busy}>دفتر جدا می‌سازم</button>}
          <span className="sp" />
          <button type="submit" className="btn btn-p btn-lg wl-primary" disabled={busy} aria-busy={busy}>
            {busy
              ? step === 'otp' || (step === 'account' && !ticket) ? 'در حال فرستادن…' : 'لحظه‌ای صبر کنید…'
              : step === 'phone' ? 'ورود'
              : step === 'otp' ? 'دریافت کد'
              : step === 'plan' ? 'بعدی'
              : step === 'details' ? 'بعدی'
              : step === 'place' ? 'بعدی'
              : step === 'account' ? (ticket ? 'ساختن دفتر و ورود' : 'دریافت کد تأیید')
              : step === 'code' ? (flow === 'signup' ? 'ساختن دفتر' : 'ورود')
              : step === 'newpass' ? 'ذخیره و ورود'
              : step === 'join' && invite ? 'پیوستن به دفتر'
              : step === 'devices' ? 'خروج آن دستگاه و ورود'
              : 'ساختن دفتر تازه'}
          </button>
        </footer>
        {/* راه‌های دیگر (پیامک، ثبت‌نام، ورود) بعد از دکمهٔ اصلی می‌آیند تا دکمه درست زیر فیلدها باشد */}
        {step === 'phone' ? (
          <div key="after-phone" className="wl-after">
            <button type="button" className="lg-alt" onClick={() => switchTo('code')}>
              <Icon name="mobile" size="s" />
              <span>نمی‌خواهید رمز بزنید؟ <b>ورود با کد پیامکی</b></span>
              <Icon name="chl" size="s" />
            </button>
            <p className="lg-switch">
              دفترتان هنوز در بوملک حساب ندارد؟
              <button type="button" className="lnk lg-link" onClick={() => switchTo('signup')}>ثبت‌نام دفتر تازه</button>
            </p>
            {api?.demoCode && <span className="lg-demo">پیش‌نمایش: شماره <b className="lg-num" dir="ltr">{formatPhone('09120000000')}</b> با رمز <b className="lg-num">۱۲۳۴۵۶۷۸</b></span>}
          </div>
        ) : step === 'otp' ? (
          <div key="after-otp" className="wl-after">
            <p className="lg-switch">
              رمزتان را می‌دانید؟
              <button type="button" className="lnk lg-link" onClick={() => switchTo('password')}>ورود با رمز عبور</button>
            </p>
          </div>
        ) : step === 'plan' && !ticket ? (
          <div key="after-plan" className="wl-after">
            <p className="lg-switch">
              حساب دارید؟
              <button type="button" className="lnk lg-link" onClick={() => switchTo('password')}>ورود</button>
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
          autoComplete={props.autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          dir="ltr"
          enterKeyHint="go"
          maxLength={128}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          aria-invalid={props.bad}
          aria-describedby="lg-msg"
        />
        {/* با موس فوکوس در فیلد می‌ماند تا Enter بعدی فرم را بفرستد، نه دوباره دکمه را بزند. */}
        <button type="button" className="ib ghost lg-eye" onMouseDown={(e) => e.preventDefault()} onClick={() => setShow((v) => !v)} aria-label={show ? 'پنهان کردن رمز' : 'نمایش رمز'} aria-pressed={show}>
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
