import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { Icon, Logo, watchCatalog } from '@kelid/ui';
import { formatDate, toEnDigits, toFaDigits, TRIAL_DAYS } from '@kelid/core';
import { usePrefsContext } from '../App';
import { useStore } from '../data';
import { useToast } from '../layout/Toasts';
import { usePhone } from '../layout/usePhone';
import { WelcomeHero } from '../welcome/WelcomeHero';
import { StepBar } from '../welcome/StepBar';
import { CityField } from '../places/CityField';
import { ApiError, deviceLabel, type DeviceLimit, type InviteInfo, type Registration, type Session, type SignupProof } from './api';
import { seen } from './AccountSection';
import { formatPhone, phoneDigits, phoneInputText } from './phone';
import { useSmsCode } from './useSmsCode';
import { useAuth } from './AuthContext';
import { TrialPrices } from '../billing/TrialPrices';
import { keepCatalog, useCatalog } from '../billing/catalog';
import '../welcome/welcome.css';
import './login.css';

/** existing: ورود به حساب موجود از ثبت‌نام یا تعیین اولین رمز، با خوش‌آمد ساده. */
export type AuthMode = 'login' | 'signup' | 'join' | 'existing';
/** code: ورود پیش‌فرض با پیامک یا فراموشی رمز. password: ورود اختیاری با رمز. signup: دفتر تازه. */
type Flow = 'password' | 'code' | 'signup';
/** join: شماره‌ای که دفتری دعوتش کرده، بعد از کد درست. devices: دستگاه‌های دفتر به سقف نفرات اشتراک رسیده. */
type Step = 'phone' | 'otp' | 'code' | 'details' | 'trial' | 'nouser' | 'newpass' | 'join' | 'devices';
const SIGNUP_STEPS: Step[] = ['otp', 'code', 'details', 'trial'];
const STEP_LABEL: Record<Step, string> = {
  phone: 'ورود', otp: 'شماره موبایل', code: 'تأیید شماره', details: 'مشخصات دفتر', trial: 'شروع رایگان',
  nouser: 'شماره', newpass: 'رمز تازه', join: 'پیوستن به دفتر', devices: 'دستگاه‌ها',
};
const LEN = 6;
const MIN_PASSWORD = 8;

function pastedCode(text: string) {
  const matches = toEnDigits(text).match(/\d+/g)?.filter((n) => n.length === LEN) ?? [];
  return new Set(matches).size === 1 ? matches[0] : undefined;
}

function errorText(e: unknown, step: Step): string {
  if (!(e instanceof ApiError)) return 'مشکلی پیش آمد. دوباره امتحان کنید.';
  switch (e.code) {
    case 'bad_phone':
      return `این شماره موبایل درست نیست؛ مثل ${formatPhone('09123456789')} بنویسید.`;
    case 'upgrade_required': return 'اشتراک این دفتر تک‌نفره است. برای ورود همکاران، مدیر دفتر باید اشتراک را ارتقا دهد.';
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
 * ورود با کد پیامکی شروع می‌شود. تعیین رمز تازه فقط در مسیر فراموشی رمز است.
 * ثبت‌نام: شماره و رمز، کد پیامکی، مشخصات دفتر، شروع رایگان. رمز فقط موقع ساخت حساب فرستاده می‌شود.
 */
export function Login({ onDone }: { onDone: (mode: AuthMode) => void }) {
  const { api, signIn } = useAuth();
  const prefs = usePrefsContext();
  const store = useStore();
  const toast = useToast();
  const isPhone = usePhone();
  const [flow, setFlow] = useState<Flow>('code');
  const [step, setStep] = useState<Step>('otp');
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
  const [registered, setRegistered] = useState(false);
  const saving = useRef<Promise<void> | null>(null);
  // دفتری که این شماره را دعوت کرده (بعد از کد درست).
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [name, setName] = useState('');
  const [office, setOffice] = useState('');
  const [city, setCity] = useState('');
  const [showPrices, setShowPrices] = useState(false);
  const catalog = useCatalog();
  const trialDays = catalog.trialDays ?? TRIAL_DAYS;
  const [submitting, setSubmitting] = useState(false);
  const [sending, setSending] = useState(false);
  const busy = submitting || sending;
  const [error, setError] = useState('');
  // کدام فیلد قرمز شود: رمز اشتباه نباید شماره را هم اشتباه نشان دهد.
  const [errCode, setErrCode] = useState('');
  const [shake, setShake] = useState(false);
  const [sentTo, setSentTo] = useState<{ phone: string; signup: boolean } | null>(null);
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

  const sms = useSmsCode(step === 'code' && !busy, (value) => {
    if (!code && value.length === LEN && /^\d+$/.test(value)) onCode(value);
  });

  const order: Step[] = ['phone', 'otp', 'code', 'nouser', 'join', 'details', 'trial', 'newpass', 'devices'];
  const go = (s: Step, f: Flow = flow) => {
    if (s !== 'code') sms.cancel();
    setDir(order.indexOf(s) >= order.indexOf(step) ? 1 : -1);
    setError('');
    setErrCode('');
    setShake(false);
    setFlow(f);
    setShowPrices(false);
    setStep(s);
  };

  // ثبت‌نام: فهرست تازهٔ پلن‌ها و قیمت‌ها از سرور؛ بی‌اینترنت همان که روی دستگاه مانده (یا پیش‌فرض).
  const wantsPlans = !!ticket;
  useEffect(() => {
    if (!wantsPlans || !api) return;
    return watchCatalog(() => api.plans(), keepCatalog);
  }, [wantsPlans, api]);


  // هر قدم تازه، فیلد اصلی‌اش فوکوس می‌گیرد؛ روی گوشی نه، تا صفحه‌کلید بی‌خواسته باز نشود و صفحه را جابه‌جا نکند.
  useEffect(() => {
    bodyRef.current?.closest('form')?.scrollTo(0, 0);
    bodyRef.current?.scrollTo(0, 0);
    if (isPhone || step === 'code') return;
    if (step === 'phone' && phoneRef.current?.value) passRef.current?.focus();
    else bodyRef.current?.querySelector<HTMLInputElement>('input:not([readonly])')?.focus();
  }, [step, flow, isPhone]);

  useEffect(() => {
    if (step === 'devices' && error) {
      bodyRef.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: 'nearest' });
    }
  }, [step, error]);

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
    setSubmitting(true);
    setError('');
    try {
      await limit.then(await api.replaceDevice(limit.ticket, pick));
    } catch (e) {
      if (askDevice(e, limit.then)) return;
      fail(e);
    } finally {
      setSubmitting(false);
    }
  };

  const validPhone = () => {
    if (phone.length === 11 && phone.startsWith('09')) return true;
    if (!phone) reject('bad_phone', 'شماره موبایل را بنویسید.');
    else fail(new ApiError('bad_phone'));
    return false;
  };

  /** ورود با رمز در صورت انتخاب کاربر. */
  const logIn = async () => {
    if (!api || busy || !validPhone()) return;
    if (!password) return passwordMissing(false), passRef.current?.focus();
    setSubmitting(true);
    setError('');
    try {
      const result = await api.login(phone, password, deviceLabel());
      if ('signupToken' in result) return resume(result);
      await finish(result, 'login');
    } catch (e) {
      if (askDevice(e, (s) => finish(s, 'login'))) return;
      fail(e);
      passRef.current?.select();
    } finally {
      setSubmitting(false);
    }
  };

  const sendCode = async () => {
    if (!api || busy || !validPhone()) return;
    sms.start();
    // ویرایش رمز یا برگشت به همان شماره تا مهلت ارسال دوباره، پیامک تازه مصرف نمی‌کند.
    const signup = flow === 'signup';
    const reuse = step === 'otp' && sentTo?.phone === phone && sentTo.signup === signup && resendAt > Date.now();
    const checkFirst = signup && step === 'otp' && !reuse;
    const openCode = () => {
      flushSync(() => {
        setNow(Date.now());
        setCode('');
        go('code');
      });
      codeRef.current?.focus({ preventScroll: true });
    };
    setSending(!reuse);
    setExisting(false);
    setError('');
    // Keep signup visible until accepted. Login can still focus during the
    // tap so that iOS offers the code on the keyboard immediately.
    if (!checkFirst) openCode();
    if (reuse) return;
    try {
      const { retryAfter } = await api.requestOtp(phone, signup ? 'signup' : undefined);
      if (checkFirst) openCode();
      setSentTo({ phone, signup });
      setResendAt(Date.now() + retryAfter * 1000);
      setNow(Date.now());
    } catch (e) {
      sms.cancel();
      setCode('');
      if (signup && e instanceof ApiError && e.code === 'account_exists') {
        if (step !== 'otp') go('otp');
        setExisting(true);
        setShake(true);
        phoneRef.current?.focus();
        return;
      }
      if (step === 'otp' && !checkFirst) go('otp');
      if (e instanceof ApiError && e.code === 'too_many' && step === 'code') setResendAt(Date.now() + (e.retryAfter ?? 60) * 1000);
      fail(e);
    } finally {
      setSending(false);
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
    setRegistered(false);
    setInvite(null);
    setCode('');
    clearPasswords();
    setForgot(isForgot);
    setExisting(false);
    setName('');
    setOffice('');
    setCity('');
    go(f === 'password' ? 'phone' : 'otp', f);
  };

  const showLogin = () => {
    switchTo('code');
    setExisting(true);
  };

  const signupError = (e: unknown) => {
    if (e instanceof ApiError && e.code === 'account_exists') return showLogin();
    if (e instanceof ApiError && e.code === 'expired') {
      if (registered) {
        switchTo('code');
        return reject('expired', 'برای ادامهٔ ثبت‌نام دوباره وارد شوید. اطلاعاتتان محفوظ است.');
      }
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

  function resume(proof: SignupProof) {
    const saved = proof.registration;
    if (!saved) return showLogin();
    setTicket(proof.signupToken);
    setRegistered(true);
    setForgot(false);
    clearPasswords();
    setCode('');
    setExisting(false);
    setSentTo(null);
    setInvite(proof.invite);
    setName(saved.name || (saved.step === 'join' ? proof.invite?.name ?? '' : ''));
    setOffice(saved.officeName);
    setCity(saved.city);
    go(saved.step === 'join' && !proof.invite ? 'details' : saved.step, 'signup');
  }

  // Serialize edits so a slower autosave cannot undo a later step transition.
  const save = useEffectEvent((draft: Registration) => {
    if (!api || !registered || !ticket) return;
    const send = () => api.saveRegistration(ticket, draft);
    const request = saving.current ? saving.current.then(send, send) : send();
    saving.current = request;
    void request.catch(() => {
      if (saving.current === request) setError('اطلاعات هنوز ذخیره نشده. دوباره تلاش کنید.');
    });
  });
  useEffect(() => {
    if (!registered || !ticket || (step !== 'details' && step !== 'join') || busy) return;
    const draft = { step, name, officeName: office, city } as const;
    let sent = false;
    const flush = () => {
      if (!sent) save(draft);
      sent = true;
    };
    const timer = window.setTimeout(flush, 350);
    window.addEventListener('pagehide', flush);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', flush);
    };
  }, [registered, ticket, step, name, office, city, busy]);

  const advance = async (next: 'details' | 'join' | 'trial') => {
    if (!api || busy || !ticket) return;
    setSubmitting(true);
    setError('');
    try {
      await saving.current?.catch(() => {});
      saving.current = null;
      await api.saveRegistration(ticket, { step: next, name, officeName: office, city }, registered ? undefined : password);
      setRegistered(true);
      clearPasswords();
      go(next);
    } catch (e) {
      signupError(e);
    } finally {
      setSubmitting(false);
    }
  };

  /** ورود عادی با پیامک مستقیم به دفتر می‌رود. */
  const signedIn = async (s: Session) => {
    if (flow === 'code' && forgot) {
      setPending(s);
      clearPasswords();
      go('newpass');
    } else await finish(s, 'login');
  };

  const verify = async () => {
    if (!api || busy) return;
    if (code.length !== LEN) {
      reject('bad_code', code ? `کد ${toFaDigits(LEN)} رقم است؛ همه رقم‌ها را بنویسید.` : 'کد پیامک‌شده را بنویسید.');
      return codeRef.current?.focus();
    }
    setSubmitting(true);
    setError('');
    try {
      const r = await api.verify(phone, code, deviceLabel(), flow === 'signup' ? 'signup' : undefined, flow === 'signup' ? password : undefined);
      setSentTo(null);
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
      if (r.registration) return resume(r);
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
      setSubmitting(false);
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
    setSubmitting(true);
    setError('');
    try {
      await api.setPassword(pending.accessToken, password);
      toast('رمز تازه ذخیره شد؛ دفعه بعد با همین رمز وارد شوید');
      await finish({ ...pending, user: { ...pending.user, hasPassword: true } }, mode);
    } catch (e) {
      fail(e);
    } finally {
      setSubmitting(false);
    }
  };

  /** پیوستن به دفتری که دعوت کرده: نام و رمز، بی‌کد دوباره. */
  const joinOffice = async () => {
    if (!api || busy || !invite) return;
    if (!name.trim()) return void fail(new ApiError('bad_name'));
    if (!registered && !validNewPassword()) return;
    setSubmitting(true);
    setError('');
    try {
      await finish(await api.join(ticket, name.trim(), password, deviceLabel()), 'join');
    } catch (e) {
      if (askDevice(e, (s) => finish(s, 'join'))) return;
      if (e instanceof ApiError && e.code === 'not_found') setInvite(null);
      signupError(e);
    } finally {
      setSubmitting(false);
    }
  };

  const createOffice = async () => {
    if (!api || busy) return;
    if (!ticket) return signupError(new ApiError('expired'));
    if (!registered && !validNewPassword()) return;
    setSubmitting(true);
    setError('');
    try {
      const session = await api.signup(ticket, name.trim(), office.trim(), city.trim(), password, deviceLabel());
      await finish(session, 'signup');
    } catch (e) {
      signupError(e);
    } finally {
      setSubmitting(false);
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
        if (registered && ticket) return go(invite ? 'join' : 'details');
        if (document.activeElement === phoneRef.current && !password) return passRef.current?.focus();
        if (!validNewPassword()) return;
        if (ticket) return void advance(invite ? 'join' : 'details');
      }
      void sendCode();
    } else if (step === 'details') {
      if (!validNames()) return;
      if (!city.trim()) return reject('bad_name', 'استان و شهر دفتر را انتخاب کنید.');
      void advance('trial');
    } else if (step === 'code') void verify();
    else if (step === 'newpass') void saveNewPassword();
    else if (step === 'join' && invite) void joinOffice();
    else if (step === 'devices') void replaceDevice();
    else if (step === 'trial') void createOffice();
    else if (step === 'nouser' || step === 'join') startOffice();
  };

  // کسی که با کد وارد شده و دفتر ندارد، از همان تأیید برای ثبت‌نام استفاده می‌کند.
  const startOffice = () => {
    if (flow === 'signup') return go('details');
    setForgot(false);
    setInvite(null);
    go('otp', 'signup');
  };

  function onCode(raw: string) {
    sms.cancel();
    const v = toEnDigits(raw).replace(/\D/g, '').slice(0, LEN);
    setCode(v);
    if (error) setError('');
  }

  // A keyboard suggestion can fill all six digits while the send is still pending.
  // Only a new value or the end of that send should trigger verification.
  const verifyFilledCode = useEffectEvent(() => {
    if (step === 'code') void verify();
  });
  useEffect(() => {
    if (!sending && code.length === LEN) verifyFilledCode();
  }, [sending, code]);

  async function pasteCode() {
    const input = codeRef.current;
    if (!input || busy) return;
    // فقط با لمس کاربر. اگر در این فاصله شماره یا ورودی عوض شد، نتیجه کنار گذاشته می‌شود.
    const value = await navigator.clipboard.readText().then(pastedCode, () => undefined);
    if (input !== codeRef.current || input.readOnly || input.value !== code) return;
    if (value) return onCode(value);
    reject('bad_code', 'کد شش‌رقمی را کپی کنید یا اینجا بنویسید.');
    input.focus();
  }

  const steps: Step[] =
    step === 'devices' ? [] : step === 'join' ? ['otp', 'code', 'join'] :
    flow === 'signup' ? SIGNUP_STEPS : flow === 'code' ? (forgot || step === 'newpass' ? ['otp', 'code', 'newpass'] : ['otp', 'code']) : [];
  const idx = step === 'nouser' ? 1 : steps.indexOf(step);
  const back: Step | null =
    step === 'devices' ? (flow === 'password' ? 'phone' : 'otp') :
    step === 'otp' ? (forgot ? 'phone' : flow === 'signup' ? 'otp' : null) : step === 'details' && invite ? 'join' :
    step === 'details' || step === 'code' || step === 'nouser' || step === 'join' ? 'otp' :
    step === 'trial' ? 'details' : null;
  const goBack = () => {
    if (busy || !back) return;
    if (showPrices) return setShowPrices(false);
    if (step === 'otp' && flow === 'signup') return switchTo('code');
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
  const heading = (title: string) => (
    <h1 id="lg-title" className={step === 'trial' ? 'wl-h lg-trial-title' : 'wl-h'}>{title}</h1>
  );
  const isMobile = (n: string) => /گوشی|آیفون|تبلت|آیپد/.test(n);

  const phoneBad = existing || (!!error && errCode === 'bad_phone');
  const passBad = !!error && (errCode === 'wrong' || errCode === 'bad_password');
  const mismatch = !!error && errCode === 'mismatch';
  const newPasswordFields = (
    <>
      {step === 'newpass' && <input type="text" name="username" autoComplete="username" value={phone} readOnly hidden />}
      <PasswordField
        inputRef={passRef}
        readOnly={busy}
        label={step === 'newpass' ? 'رمز تازه' : 'رمز عبور'}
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
              if (ticket || sentTo?.phone === phone) clearPasswords();
              setTicket('');
              setRegistered(false);
              setInvite(null);
              setCode('');
              setName('');
              setOffice('');
              setCity('');
            }
            if (error) setError('');
          }}
          aria-invalid={phoneBad}
          aria-labelledby="lg-phone-label"
          aria-describedby={existing ? 'lg-existing' : 'lg-msg'}
        />
      </span>
      {existing && <span id="lg-existing" role="alert" className="sm lg-existing">این شماره موجوده</span>}
    </label>
  );

  const content = (
    <div className="lg-content" ref={bodyRef}>
        <div key={`${flow}-${step}-${showPrices}`} className={`wl-body ${dir > 0 ? 'fwd' : 'back'}`}>
          {step === 'phone' && (
            <>
              <span className="eb">ورود</span>
              {/* «خوش برگشتید» فقط برای کسی که قبلاً روی این دستگاه وارد شده؛ کاربر تازه هنوز برنگشته. */}
              <h1 id="lg-title" className="wl-h">{prefs.welcomed ? 'به دفترتان خوش برگشتید' : 'ورود به دفترتان'}</h1>
              <p className="wl-lead">با شماره موبایل و رمز عبورتان وارد شوید.</p>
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
              {heading(flow === 'signup' ? 'ثبت‌نام دفتر تازه' : forgot ? 'با یک کد پیامکی وارد شوید' : prefs.welcomed ? 'به دفترتان خوش برگشتید' : 'ورود به دفترتان')}
              {flow !== 'signup' && (
                <p className="wl-lead wl-keep">{forgot ? 'شماره را تأیید کنید و رمز تازه بگذارید.' : 'کد ورود را به شماره موبایلتان می‌فرستیم.'}</p>
              )}
              {phoneField}
              {flow === 'signup' && !registered && newPasswordFields}
              <Message id="lg-msg" error={error}>
                <Icon name={ticket ? 'check' : 'shield'} size="s" />
                {ticket ? 'شماره تأیید شده است.' : flow !== 'signup' ? 'کد را فقط در بوملک وارد کنید.' : existing ? 'برای ورود از گزینهٔ «ورود به حساب» استفاده کنید.' : 'برای شمارهٔ جدید، کد تأیید پیامک می‌شود.'}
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

          {step === 'trial' && (
            <>
              {heading(showPrices ? 'پلن‌ها و قیمت‌ها' : `${toFaDigits(trialDays)} روز مهمان بوملک باش!`)}
              <div id="lg-trial-info" className="lg-trial-info">
                {showPrices ? (
                  <>
                    <p className="sm mute">قیمت‌ها برای بعد از دوره رایگان است. برای شروع نیازی به انتخاب پلن ندارید.</p>
                    <TrialPrices />
                  </>
                ) : (
                  <>
                    <p className="wl-lead">در دوره آزمایشی، ثبت فایل، استفاده از صدا و خواندن لینک آگهی نامحدود است.</p>
                    <div className="lg-free-period">
                      <span className="lg-free-mark"><Icon name="cal" size="l" /></span>
                      <span className="col">
                        <b>رایگان تا {formatDate(new Date(Date.now() + trialDays * 86_400_000))}</b>
                        <span className="sm mute">بعد از این تاریخ، پلن رایگان تک‌نفره فعال می‌شود و فایل‌های قبلی می‌مانند.</span>
                      </span>
                    </div>
                    <p className="lg-msg"><Icon name="shield" size="s" />بدون نیاز به کارت بانکی و بدون تمدید خودکار</p>
                  </>
                )}
              </div>
              {error && <Message id="lg-msg" error={error} />}
            </>
          )}

          {step === 'code' && (
            <>
              <span className="eb">{flow === 'signup' ? 'ثبت‌نام دفتر تازه' : forgot ? 'فراموشی رمز' : 'ورود با کد'}</span>
              {heading('کد پیامک‌شده را بنویسید')}
              <p className="wl-lead wl-keep">
                {sending ? 'در حال ارسال به' : 'کد را به'} <b className="lg-num" dir="ltr">{formatPhone(phone)}</b>{sending ? '… ' : ' فرستادیم. '}
                <button type="button" className="lnk lg-link" onClick={goBack} disabled={busy}>تغییر شماره</button>
              </p>
              <div className={`lg-otp${error ? ' bad' : ''}${submitting ? ' busy' : ''}${shake ? ' shake' : ''}`} onAnimationEnd={() => setShake(false)} onClick={() => codeRef.current?.focus()}>
                <input
                  ref={codeRef}
                  className="lg-otp-in"
                  name="otp"
                  dir="ltr"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="done"
                  maxLength={LEN}
                  value={code}
                  onChange={(e) => onCode(e.target.value)}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData('text');
                    if (pasted.length < LEN) return;
                    e.preventDefault();
                    const value = pastedCode(pasted);
                    if (!submitting && value) onCode(value);
                  }}
                  aria-label="کد شش‌رقمی"
                  aria-invalid={!!error}
                  aria-describedby={error ? 'lg-otp-error lg-msg' : 'lg-msg'}
                  readOnly={submitting}
                />
                {Array.from({ length: LEN }, (_, i) => (
                  <span key={i} className={`lg-cell${i < code.length ? ' on' : ''}${i === Math.min(code.length, LEN - 1) ? ' cur' : ''}`} aria-hidden="true">
                    {code[i] ?? ''}
                  </span>
                ))}
              </div>
              {error && <Message id="lg-otp-error" error={error} />}
              <Message id="lg-msg" error="">
                {isPhone && typeof navigator.clipboard?.readText === 'function' && (
                  <button type="button" className="lnk lg-link lg-paste" onClick={pasteCode} disabled={busy}>
                    چسباندن کد
                  </button>
                )}
                {sending ? null : left > 0 ? (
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
              {heading('همه دستگاه‌های دفتر وارد شده‌اند')}
              <p className="wl-lead wl-keep">
                ظرفیت اشتراک دفتر {toFaDigits(limit.seats)} نفر است. برای ورود، یک دستگاه را خارج کنید. اطلاعات دفتر حفظ می‌شود.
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
                مدیر دفتر می‌تواند ظرفیت اشتراک را افزایش دهد.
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
              ? sending ? (flow === 'signup' && step === 'otp' ? 'در حال بررسی…' : 'در حال فرستادن…') : 'لحظه‌ای صبر کنید…'
              : step === 'phone' ? 'ورود'
              : step === 'otp' ? (ticket || flow === 'signup' ? 'ادامه' : 'دریافت کد')
              : step === 'details' ? 'ادامه'
              : step === 'trial' ? 'شروع رایگان'
              : step === 'code' ? (flow === 'signup' ? 'تأیید و ادامه' : 'ورود')
              : step === 'newpass' ? 'ذخیره و ورود'
              : step === 'join' && invite ? 'پیوستن به دفتر'
              : step === 'devices' ? 'خروج آن دستگاه و ورود'
              : 'ساختن دفتر تازه'}
          </button>
        </footer>
        {/* راه‌های دیگر (پیامک، ثبت‌نام، ورود) بعد از دکمهٔ اصلی می‌آیند تا دکمه درست زیر فیلدها باشد */}
        {step === 'trial' && (
          <div className="wl-after lg-price-link">
            <button
              className="lnk lg-link"
              type="button"
              disabled={busy}
              aria-expanded={showPrices}
              aria-controls="lg-trial-info"
              onClick={() => setShowPrices(!showPrices)}
            >
              {showPrices ? 'بازگشت به دوره رایگان' : 'مشاهده پلن‌ها و قیمت‌ها'}
            </button>
          </div>
        )}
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
            {flow === 'signup' ? (
              <p className="lg-switch">
                قبلاً ثبت‌نام کرده‌اید؟
                <button type="button" className="lnk lg-link" onClick={() => switchTo('code')} disabled={busy}>ورود به حساب</button>
              </p>
            ) : (
              <>
                <div className="lg-options">
                  <button type="button" className="lnk lg-link" onClick={() => switchTo('password')} disabled={busy}>ورود با رمز عبور</button>
                </div>
                {!forgot && (
                  <p className="lg-switch">
                    دفترتان هنوز در بوملک حساب ندارد؟
                    <button type="button" className="lnk lg-link" disabled={busy} onClick={() => switchTo('signup')}>ثبت‌نام دفتر تازه</button>
                  </p>
                )}
              </>
            )}
          </div>
        ) : null}
    </div>
  );

  return (
    <div className={`wl lg${leaving ? ' out' : ''}`} role="dialog" aria-modal="true" aria-labelledby="lg-title">
      <WelcomeHero office={step === 'join' ? (invite?.officeName ?? '') : flow === 'signup' ? office : ''} />

      <form className="wl-main" data-step={step} onSubmit={submit} noValidate>
        <header className="wl-top">
          <Logo size={34} word className="lg-brand" />
          <span className="sp" />
        </header>
        {steps.length > 0 && <StepBar at={idx} total={steps.length} label={step === 'otp' && flow === 'signup' ? 'شماره و رمز عبور' : STEP_LABEL[step]} />}
        {backButton && <div className="wl-backrow">{backButton}</div>}
        {content}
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
