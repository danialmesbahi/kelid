import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { Animated, KeyboardAvoidingView, Linking, Pressable, ScrollView, TextInput, View, type TextInputInstance } from 'react-native';
import { useFieldFocus } from './useFieldFocus';
import { showMessage } from './messages';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@kelid/core/client';
import { toEnDigits, toFaDigits } from '@kelid/core';
import { ProgressFill, useMotionValue } from './motion';
import { authApi, phoneDigits, type DeviceLimit, type Session } from './auth/api';
import { useAuth } from './auth/AuthContext';
import { Logo } from './logo';
import { Icon, T } from './ui';
import { font, useColors } from './theme';

// همان قدم‌ها و متن‌های صفحهٔ ورود وب (apps/web/src/auth/Login.tsx) در اندازهٔ گوشی.
type Step = 'phone' | 'otp' | 'code' | 'newpass' | 'devices';
const STEP_LABEL: Record<Step, string> = { phone: 'ورود', otp: 'شماره موبایل', code: 'کد پیامکی', newpass: 'رمز تازه', devices: 'دستگاه‌ها' };
const LEN = 6;
const MIN_PASSWORD = 8;

/** «۰۹۱۲ ۳۴۵ ۶۷۸۹» برای نمایش؛ داخل فیلد رقم انگلیسی می‌ماند. */
const phoneSpaced = (d: string) => [d.slice(0, 4), d.slice(4, 7), d.slice(7, 11)].filter(Boolean).join(' ');

function waitText(sec: number): string {
  return sec >= 120 ? `${toFaDigits(Math.ceil(sec / 60))} دقیقه` : `${toFaDigits(sec)} ثانیه`;
}
const clock = (sec: number) => toFaDigits(`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);

function seen(iso: string): string {
  const min = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (min < 60) return `${toFaDigits(min)} دقیقه پیش`;
  if (min < 60 * 24) return `${toFaDigits(Math.round(min / 60))} ساعت پیش`;
  return `${toFaDigits(Math.round(min / 60 / 24))} روز پیش`;
}

function errorText(e: unknown, step: Step): string {
  if (!(e instanceof ApiError)) return 'مشکلی پیش آمد. دوباره امتحان کنید.';
  switch (e.code) {
    case 'bad_phone':
      return `این شماره موبایل درست نیست؛ مثل ${toFaDigits('0912 345 6789')} بنویسید.`;
    case 'wrong':
      if (step === 'phone') return 'شماره یا رمز عبور درست نیست.';
      if (step === 'newpass') return 'مهلت گذاشتن رمز تمام شد؛ از تنظیمات ‹حساب› رمز تازه بگذارید.';
      return e.attemptsLeft ? `کد درست نیست. ${toFaDigits(e.attemptsLeft)} بار دیگر می‌توانید امتحان کنید.` : 'کد درست نیست.';
    case 'bad_password':
      return `رمز عبور دست‌کم ${toFaDigits(MIN_PASSWORD)} نویسه باشد.`;
    case 'bad_code':
      return 'کد شش رقم است.';
    case 'unauthorized':
      return step === 'newpass' ? 'مهلت گذاشتن رمز تمام شد؛ از تنظیمات ‹حساب› رمز تازه بگذارید.' : 'نشست ورود تمام شد؛ دوباره وارد شوید.';
    case 'upgrade_required':
      return 'این دفتر تک‌نفره است. برای ورود همکاران، مدیر دفتر باید اشتراک را ارتقا دهد.';
    case 'expired':
      return step === 'devices' ? 'مهلت انتخاب دستگاه تمام شد؛ دوباره وارد شوید.' : 'این کد دیگر معتبر نیست؛ یک کد تازه بگیرید.';
    case 'too_many':
      if (step === 'phone') return `چند بار رمز اشتباه زده شد. ${waitText(e.retryAfter ?? 60)} دیگر دوباره امتحان کنید، یا همین حالا با کد پیامکی وارد شوید.`;
      return `چند بار پشت هم درخواست شد. ${waitText(e.retryAfter ?? 60)} دیگر دوباره امتحان کنید.`;
    case 'sms_failed':
      return 'پیامک فرستاده نشد. چند لحظه بعد دوباره بزنید.';
    case 'offline':
      return 'به اینترنت وصل نیستید. اولین ورود اینترنت می‌خواهد؛ بعد از آن بوملک بدون اینترنت هم کار می‌کند.';
    case 'no_seat':
      return 'در این دفتر جای خالی نمانده. به مدیر دفتر بگویید یک جا آزاد کند، بعد دوباره امتحان کنید.';
    default:
      return 'سرور بوملک جواب نداد. چند لحظه بعد دوباره امتحان کنید.';
  }
}

/** ورود قدم تازه: کمی لغزش از سمت حرکت، مثل kl-wl-fwd وب؛ با «کاهش حرکت» بی‌حرکت. */
function StepIn({ dir, children }: { dir: 1 | -1; children: ReactNode }) {
  const v = useMotionValue(1, 420, 0);
  return (
    <Animated.View
      style={{
        gap: 10,
        opacity: v,
        transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [dir * -28, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

function StepBar({ at, total, label }: { at: number; total: number; label: string }) {
  const c = useColors();
  const n = Math.min(total, Math.max(1, at + 1));
  return (
    <View style={{ gap: 8, marginTop: 4 }} accessibilityRole="progressbar" accessibilityLabel={`قدم ${toFaDigits(n)} از ${toFaDigits(total)}: ${label}`}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
        <T w="bold" size={15} color={c.priText} style={{ flex: 1 }}>
          {label}
        </T>
        <T size={14} color={c.mute}>
          قدم {toFaDigits(n)} از {toFaDigits(total)}
        </T>
      </View>
      <View style={{ height: 8, borderRadius: 99, backgroundColor: c.sunk, borderWidth: 1, borderColor: c.line, overflow: 'hidden' }}>
        <ProgressFill fraction={n / total} color={c.pri} />
      </View>
    </View>
  );
}

/** قاب فیلد شماره و رمز (lg-phone وب): آیکون، نوشتهٔ درشت چپ‌چین، حاشیهٔ پررنگ هنگام فوکوس. */
function Frame({
  icon,
  bad,
  done,
  focused,
  children,
}: {
  icon: 'mobile' | 'lock' | 'check';
  bad?: boolean;
  done?: boolean;
  focused: boolean;
  children: ReactNode;
}) {
  const c = useColors();
  const tone = bad ? c.bad : done ? c.ok : focused ? c.priText : c.mute;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        height: 56,
        paddingHorizontal: 16,
        borderWidth: 1.5,
        borderRadius: 18,
        borderColor: bad ? c.bad : focused ? c.priText : c.line2,
        backgroundColor: done ? c.sel : c.paper,
        shadowColor: c.pri,
        shadowOpacity: focused ? 0.18 : 0,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 0 },
      }}
    >
      <Icon name={icon} color={tone} />
      {children}
    </View>
  );
}

function Label({ text, aside }: { text: string; aside?: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 6 }}>
      <T size={14} w="semibold" color={c.ink2}>
        {text}
      </T>
      {aside}
    </View>
  );
}

function PhoneField({
  inputRef,
  value,
  onChange,
  bad,
  locked,
  onSubmit,
}: {
  value: string;
  onChange: (v: string) => void;
  bad?: boolean;
  locked?: boolean;
  inputRef: Ref<TextInputInstance>;
  onSubmit: () => void;
}) {
  const c = useColors();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 7 }}>
      <Label text="شماره موبایل" />
      <Frame icon={locked ? 'check' : 'mobile'} bad={bad} done={locked} focused={focused}>
        <TextInput
          ref={inputRef}
          value={phoneSpaced(value)}
          onChangeText={(t) => onChange(phoneDigits(t))}
          editable={!locked}
          keyboardType="number-pad"
          textContentType="telephoneNumber"
          autoComplete="tel"
          placeholder="0912 345 6789"
          placeholderTextColor={c.faint}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={onSubmit}
          returnKeyType="next"
          accessibilityLabel="شماره موبایل"
          style={{
            flex: 1,
            height: '100%',
            fontFamily: value ? font.semibold : font.regular,
            fontSize: value ? 18 : 16,
            letterSpacing: value ? 0.5 : 0,
            color: c.ink,
            textAlign: 'left',
            writingDirection: 'ltr',
          }}
        />
      </Frame>
    </View>
  );
}

function PasswordField({
  label = 'رمز عبور',
  value,
  onChange,
  bad,
  aside,
  fresh,
  onSubmit,
  inputRef,
}: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  bad?: boolean;
  aside?: ReactNode;
  fresh?: boolean;
  onSubmit: () => void;
  inputRef: Ref<TextInputInstance>;
}) {
  const c = useColors();
  const [focused, setFocused] = useState(false);
  const [show, setShow] = useState(false);
  return (
    <View style={{ gap: 7 }}>
      <Label text={label} aside={aside} />
      <Frame icon="lock" bad={bad} focused={focused}>
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={onChange}
          secureTextEntry={!show}
          autoCapitalize="none"
          autoCorrect={false}
          textContentType={fresh ? 'newPassword' : 'password'}
          autoComplete={fresh ? 'new-password' : 'current-password'}
          maxLength={128}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={onSubmit}
          returnKeyType="go"
          accessibilityLabel={label}
          style={{
            flex: 1,
            height: '100%',
            fontFamily: font.medium,
            fontSize: 16,
            letterSpacing: show ? 0 : 2,
            color: c.ink,
            textAlign: 'left',
            writingDirection: 'ltr',
          }}
        />
        <Pressable onPress={() => setShow(!show)} hitSlop={10} accessibilityRole="button" accessibilityLabel={show ? 'پنهان کردن رمز' : 'نمایش رمز'}>
          <Icon name={show ? 'eyeOff' : 'eye'} color={c.mute} />
        </Pressable>
      </Frame>
    </View>
  );
}

/** پیام زیر فیلدها (lg-msg وب): خطا قرمز با نشان هشدار، وگرنه یک راهنمای آرام. */
function Message({ error, children }: { error: string; children?: ReactNode }) {
  const c = useColors();
  if (!error && !children) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, minHeight: 26 }} accessibilityLiveRegion="polite">
      {error ? (
        <>
          <View style={{ marginTop: 4 }}>
            <Icon name="warn" size={16} color={c.bad} />
          </View>
          <T size={14.5} w="semibold" color={c.bad} style={{ flex: 1, lineHeight: 26 }}>
            {error}
          </T>
        </>
      ) : (
        children
      )}
    </View>
  );
}

function Hint({ icon, children }: { icon: 'shield' | 'users'; children: ReactNode }) {
  const c = useColors();
  return (
    <>
      <View style={{ marginTop: 4 }}>
        <Icon name={icon} size={16} color={c.mute} />
      </View>
      <T size={14.5} color={c.mute} style={{ flex: 1, lineHeight: 26 }}>
        {children}
      </T>
    </>
  );
}

function Link({ text, onPress, disabled }: { text: string; onPress: () => void; disabled?: boolean }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={8} accessibilityRole="button" style={{ paddingVertical: 4, opacity: disabled ? 0.5 : 1 }}>
      <T size={14.5} w="bold" color={c.priText}>
        {text}
      </T>
    </Pressable>
  );
}

/**
 * ورود با کد پیامکی شروع می‌شود و کاربر می‌تواند ورود با رمز را انتخاب کند.
 * اگر دستگاه‌های دفتر پر باشد، یکی انتخاب می‌شود تا خارج شود. ثبت‌نام دفتر تازه فعلاً از وب و ویندوز است.
 */
export function Login() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { signIn } = useAuth();
  const [step, setStep] = useState<Step>('otp');
  const [dir, setDir] = useState<1 | -1>(1);
  const [deviceBack, setDeviceBack] = useState<'phone' | 'otp'>('otp');
  const [forgot, setForgot] = useState(false);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errCode, setErrCode] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [limit, setLimit] = useState<DeviceLimit | null>(null);
  const [pick, setPick] = useState('');
  const [pending, setPending] = useState<Session | null>(null);
  const { scrollRef, field, focus } = useFieldFocus<'phone' | 'password'>();
  const codeRef = useRef<TextInputInstance>(null);

  const left = Math.max(0, Math.ceil((resendAt - now) / 1000));
  useEffect(() => {
    if (step !== 'code' || resendAt <= Date.now()) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [step, resendAt]);

  const go = (s: Step, back = false) => {
    setDir(back ? -1 : 1);
    setError('');
    setErrCode('');
    setStep(s);
  };
  const fail = (e: unknown) => {
    setErrCode(e instanceof ApiError ? e.code : '');
    setError(errorText(e, step));
  };
  const reject = (codeName: string, text: string) => {
    setErrCode(codeName);
    setError(text);
    if (codeName === 'bad_password') focus('password');
    if (codeName === 'bad_code') codeRef.current?.focus();
  };
  const validPhone = () => {
    if (phone.length === 11 && phone.startsWith('09')) return true;
    focus('phone');
    if (!phone) reject('bad_phone', 'شماره موبایل را بنویسید.');
    else fail(new ApiError('bad_phone'));
    return false;
  };

  // دفتر پر است: فهرست دستگاه‌ها می‌آید و ورود بعد از خارج کردن یکی ادامه پیدا می‌کند.
  const askDevice = (e: unknown) => {
    if (!(e instanceof ApiError) || e.code !== 'device_limit' || !e.limit) return false;
    const l = e.limit as DeviceLimit;
    if (step !== 'devices') setDeviceBack(step === 'phone' ? 'phone' : 'otp');
    setLimit(l);
    setPick(l.devices.find((d) => !d.locked && !d.mine)?.id ?? l.devices.find((d) => !d.locked)?.id ?? '');
    go('devices');
    return true;
  };

  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await job();
    } catch (e) {
      if (!askDevice(e)) fail(e);
    } finally {
      setBusy(false);
    }
  };

  const continueSignup = () => {
    setCode('');
    setPassword('');
    setForgot(false);
    go('otp');
    showMessage('ادامهٔ ثبت‌نام', 'شماره‌تان تأیید شده است. برای تکمیل ثبت‌نام با همین شماره در نسخهٔ وب یا ویندوز وارد شوید.', [
      { text: 'ادامه در وب', onPress: async () => { await Linking.openURL('https://app.boomelk.ir/'); } },
      { text: 'بعداً', style: 'cancel' },
    ]);
  };

  const login = () =>
    run(async () => {
      if (!validPhone()) return;
      if (!password) return reject('bad_password', 'رمز عبور را بنویسید.');
      const r = await authApi.login(phone, password);
      if ('signupToken' in r) return continueSignup();
      await signIn(r);
    });

  const sendCode = () =>
    run(async () => {
      if (!validPhone()) return;
      const r = await authApi.requestOtp(phone);
      setResendAt(Date.now() + (r.retryAfter ?? 60) * 1000);
      setNow(Date.now());
      setCode('');
      if (step !== 'code') go('code');
    });

  const verify = (v = code) =>
    run(async () => {
      if (v.length !== LEN) return reject('bad_code', 'کد شش رقم است.');
      const r = await authApi.verify(phone, v);
      if ('signupToken' in r) {
        if (r.registration) return continueSignup();
        reject('nouser', 'این شماره هنوز در بوملک حساب ندارد. دفترتان را از نسخه وب یا ویندوز بسازید، بعد این‌جا وارد شوید.');
        return;
      }
      if (forgot) {
        setPending(r);
        setPassword('');
        go('newpass');
        return;
      }
      await signIn(r);
    });

  const saveNewPassword = (skip = false) =>
    run(async () => {
      if (!pending) return;
      if (!skip) {
        if (password.length < MIN_PASSWORD) return reject('bad_password', `رمز عبور دست‌کم ${toFaDigits(MIN_PASSWORD)} نویسه باشد.`);
        await authApi.setPassword(pending.accessToken, password);
        pending.user.hasPassword = true;
      }
      await signIn(pending);
    });

  const replaceDevice = () =>
    run(async () => {
      if (!limit) return;
      if (!pick) return reject('no_device', 'یکی از دستگاه‌ها را برای خروج انتخاب کنید.');
      await signIn(await authApi.replaceDevice(limit.ticket, pick));
    });

  const onCode = (raw: string) => {
    const v = toEnDigits(raw).replace(/\D/g, '').slice(0, LEN);
    setCode(v);
    if (error) setError('');
    // رقم ششم = ورود، بی زدن دکمه (پر شدن خودکار از پیامک هم همین‌طور)
    if (v.length === LEN) void verify(v);
  };

  const switchTo = (to: 'password' | 'code', isForgot = false) => {
    setForgot(isForgot);
    setCode('');
    if (to === 'code') setPassword('');
    go(to === 'password' ? 'phone' : 'otp', to === 'password');
  };

  const submit = () => {
    if (step === 'phone') void login();
    else if (step === 'otp') void sendCode();
    else if (step === 'code') void verify();
    else if (step === 'newpass') void saveNewPassword();
    else void replaceDevice();
  };

  const steps: Step[] = step === 'devices' || step === 'phone' ? [] : forgot || step === 'newpass' ? ['otp', 'code', 'newpass'] : ['otp', 'code'];
  const back: Step | null = step === 'devices' ? deviceBack : step === 'code' ? 'otp' : step === 'otp' && forgot ? 'phone' : null;
  const phoneBad = !!error && errCode === 'bad_phone';
  const passBad = !!error && (errCode === 'wrong' || errCode === 'bad_password');
  const primary = busy
    ? step === 'otp'
      ? 'در حال فرستادن…'
      : 'لحظه‌ای صبر کنید…'
    : { phone: 'ورود', otp: 'دریافت کد', code: 'ورود', newpass: 'ذخیره و ورود', devices: 'خروج آن دستگاه و ورود' }[step];

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.paper }}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ flexGrow: 1, paddingTop: Math.max(16, insets.top), paddingHorizontal: 20, paddingBottom: Math.max(16, insets.bottom) }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44 }}>
          <Logo size={34} word />
        </View>
        {steps.length > 0 && <StepBar at={steps.indexOf(step)} total={steps.length} label={STEP_LABEL[step]} />}
        {back && (
          <View style={{ flexDirection: 'row', marginTop: 12 }}>
            <Pressable
              onPress={() => (back === 'phone' && step === 'otp' ? switchTo('password') : go(back, true))}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="قبلی"
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: c.line,
                backgroundColor: c.paper,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="back" color={c.ink} />
            </Pressable>
          </View>
        )}

        <View style={{ flex: 1, justifyContent: 'center', paddingVertical: 12 }}>
          <StepIn key={step} dir={dir}>
            {step === 'phone' && (
              <>
                <T w="bold" size={25} style={{ lineHeight: 36 }} accessibilityRole="header">
                  ورود به دفترتان
                </T>
                <T size={15.5} color={c.ink2} style={{ lineHeight: 29, marginBottom: 4 }}>
                  با شماره موبایل و رمز عبورتان وارد شوید.
                </T>
                <PhoneField inputRef={field('phone')} value={phone} onChange={(v) => (setPhone(v), error && setError(''))} bad={phoneBad} onSubmit={() => focus('password')} />
                {phoneBad && <Message error={error} />}
                <PasswordField
                  inputRef={field('password')}
                  value={password}
                  onChange={(v) => (setPassword(v), error && setError(''))}
                  bad={passBad}
                  onSubmit={() => void login()}
                />
                {!!error && !phoneBad && <Message error={error} />}
                <Pressable
                  onPress={() => switchTo('code')}
                  accessibilityRole="button"
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    paddingVertical: 12,
                    paddingHorizontal: 16,
                    borderWidth: 1,
                    borderStyle: pressed ? 'solid' : 'dashed',
                    borderColor: c.line2,
                    borderRadius: 14,
                    backgroundColor: pressed ? c.sel : 'transparent',
                    marginTop: 6,
                  })}
                >
                  <Icon name="mobile" size={16} color={c.mute} />
                  <T size={14.5} color={c.mute} style={{ flex: 1 }}>
                    نمی‌خواهید رمز بزنید؟{' '}
                    <T size={14.5} w="bold" color={c.priText}>
                      ورود با کد پیامکی
                    </T>
                  </T>
                  <Icon name="chl" size={16} color={c.mute} />
                </Pressable>
              </>
            )}

            {step === 'otp' && (
              <>
                <T w="bold" size={25} style={{ lineHeight: 36 }} accessibilityRole="header">
                  {forgot ? 'با یک کد پیامکی وارد شوید' : 'ورود با کد پیامکی'}
                </T>
                <T size={15.5} color={c.ink2} style={{ lineHeight: 29, marginBottom: 4 }}>
                  {forgot
                    ? 'شماره‌تان را بزنید؛ کدی پیامک می‌کنیم و بعد از ورود، همان‌جا رمز تازه می‌گذارید.'
                    : 'شماره موبایلتان را بزنید؛ یک کد کوتاه پیامک می‌کنیم.'}
                </T>
                <PhoneField inputRef={field('phone')} value={phone} onChange={(v) => (setPhone(v), error && setError(''))} bad={phoneBad} onSubmit={() => void sendCode()} />
                <Message error={error}>
                  <Hint icon="shield">اطلاعات دفترتان فقط برای خودتان و همکارانتان دیده می‌شود.</Hint>
                </Message>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, marginTop: 6 }}>
                  <T size={14.5} color={c.mute}>
                    رمزتان را می‌دانید؟
                  </T>
                  <Link text="ورود با رمز عبور" onPress={() => switchTo('password')} />
                </View>
              </>
            )}

            {(step === 'phone' || (step === 'otp' && !forgot)) && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, marginTop: 10 }}>
                <T size={14.5} color={c.mute}>
                  دفترتان هنوز در بوملک حساب ندارد؟
                </T>
                <Link
                  text="ثبت‌نام دفتر تازه"
                  onPress={() =>
                    showMessage(
                      'ثبت‌نام دفتر تازه',
                      'ساختن دفتر تازه فعلاً از نسخه وب یا ویندوز بوملک است. بعد از ثبت‌نام، با همان شماره این‌جا وارد شوید.',
                    )
                  }
                />
              </View>
            )}

            {step === 'code' && (
              <>
                <T w="bold" size={25} style={{ lineHeight: 36 }} accessibilityRole="header">
                  کد پیامک‌شده را بنویسید
                </T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 6, marginBottom: 4 }}>
                  <T size={15.5} color={c.ink2}>
                    به{' '}
                    <T size={15.5} w="bold">
                      {toFaDigits(phoneSpaced(phone))}
                    </T>{' '}
                    فرستادیم.
                  </T>
                  <Link text="تغییر شماره" onPress={() => go('otp', true)} />
                </View>
                <Pressable onPress={() => codeRef.current?.focus()} accessible={false}>
                  <View style={{ flexDirection: 'row', direction: 'ltr', gap: 10 }}>
                    {Array.from({ length: LEN }, (_, i) => {
                      const on = i < code.length;
                      const cur = i === Math.min(code.length, LEN - 1);
                      return (
                        <View
                          key={i}
                          style={{
                            flex: 1,
                            height: 64,
                            maxWidth: 64,
                            borderRadius: 16,
                            borderWidth: 1.5,
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderColor: error ? c.bad : cur ? c.priText : on ? c.selLine : c.line2,
                            backgroundColor: on ? c.sel : c.paper,
                            opacity: busy ? 0.6 : 1,
                            transform: [{ translateY: on ? -2 : 0 }],
                          }}
                        >
                          <T w="bold" size={28} style={{ lineHeight: 40 }}>
                            {toFaDigits(code[i] ?? '')}
                          </T>
                        </View>
                      );
                    })}
                  </View>
                  <TextInput
                    ref={codeRef}
                    value={code}
                    onChangeText={onCode}
                    keyboardType="number-pad"
                    autoComplete="one-time-code"
                    importantForAutofill="yes"
                    autoCorrect={false}
                    autoFocus
                    maxLength={LEN}
                    editable={!busy}
                    caretHidden
                    accessibilityLabel="کد شش‌رقمی"
                    style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, color: 'transparent' }}
                  />
                </Pressable>
                <Message error={error}>
                  {left > 0 ? (
                    <T size={14.5} color={c.mute} style={{ lineHeight: 26 }}>
                      ارسال دوباره تا{' '}
                      <T size={14.5} w="bold" color={c.mute}>
                        {clock(left)}
                      </T>
                    </T>
                  ) : (
                    <Link text="کد نرسید؟ دوباره بفرست" onPress={() => void sendCode()} disabled={busy} />
                  )}
                </Message>
              </>
            )}

            {step === 'newpass' && (
              <>
                <T w="bold" size={25} style={{ lineHeight: 36 }} accessibilityRole="header">
                  {forgot ? 'رمز تازه بگذارید' : 'یک رمز عبور بگذارید'}
                </T>
                <T size={15.5} color={c.ink2} style={{ lineHeight: 29, marginBottom: 4 }}>
                  از این به بعد با شماره و همین رمز، بی‌معطلیِ پیامک وارد می‌شوید.
                </T>
                <PasswordField
                  inputRef={field('password')}
                  label="رمز تازه"
                  fresh
                  value={password}
                  onChange={(v) => (setPassword(v), error && setError(''))}
                  bad={passBad}
                  onSubmit={() => void saveNewPassword()}
                />
                <Message error={error}>
                  <T size={14.5} color={c.mute}>
                    دست‌کم {toFaDigits(MIN_PASSWORD)} نویسه.
                  </T>
                </Message>
              </>
            )}

            {step === 'devices' && limit && (
              <>
                <T w="bold" size={25} style={{ lineHeight: 36 }} accessibilityRole="header">
                  همه دستگاه‌های دفتر وارد شده‌اند
                </T>
                <T size={15.5} color={c.ink2} style={{ lineHeight: 29, marginBottom: 4 }}>
                  اشتراک دفترتان برای {toFaDigits(limit.seats)} نفر است و همین تعداد دستگاه در بوملک وارد شده. برای ورود از این‌جا، یکی را خارج کنید؛ فایل‌ها و
                  اطلاعات دفتر سر جایشان می‌مانند.
                </T>
                <View style={{ gap: 10 }} accessibilityRole="radiogroup">
                  {limit.devices.map((d) => {
                    const on = pick === d.id;
                    return (
                      <Pressable
                        key={d.id}
                        disabled={d.locked}
                        onPress={() => setPick(d.id)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on, disabled: d.locked }}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 14,
                          paddingVertical: 14,
                          paddingHorizontal: 18,
                          borderRadius: 18,
                          borderWidth: 1.5,
                          borderColor: on ? c.priText : c.line2,
                          backgroundColor: on ? c.sel : c.paper,
                          opacity: d.locked ? 0.5 : 1,
                        }}
                      >
                        <Icon name={/گوشی|آیفون|تبلت|آیپد/.test(d.name) ? 'mobile' : 'pc'} color={on ? c.priText : c.mute} />
                        <View style={{ flex: 1, gap: 2 }}>
                          <T w="bold" size={16} numberOfLines={1}>
                            {d.name}
                          </T>
                          <T size={13} color={c.mute}>
                            {d.mine ? 'دستگاه خودتان' : d.owner} · {d.locked ? 'فقط مدیر می‌تواند خارجش کند' : `آخرین استفاده: ${seen(d.lastSeenAt)}`}
                          </T>
                        </View>
                        <View style={{ opacity: on ? 1 : 0 }}>
                          <Icon name="check" size={16} color={c.priText} />
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
                <Message error={error}>
                  <Hint icon="users">دستگاه بیشتری لازم دارید؟ مدیر دفتر می‌تواند نفرات اشتراک را بیشتر کند.</Hint>
                </Message>
              </>
            )}
          </StepIn>

          <View style={{ flexDirection: 'row', gap: 10, paddingTop: 8 }}>
            {step === 'newpass' && (
              <Pressable
                onPress={() => void saveNewPassword(true)}
                disabled={busy}
                accessibilityRole="button"
                style={{
                  height: 56,
                  paddingHorizontal: 18,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: c.line2,
                  backgroundColor: c.sunk,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <T w="bold">بعداً</T>
              </Pressable>
            )}
            <Pressable
              onPress={submit}
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ busy }}
              style={({ pressed }) => ({
                flex: 1,
                height: 56,
                borderRadius: 14,
                backgroundColor: c.pri,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: busy ? 0.7 : pressed ? 0.9 : 1,
                shadowColor: c.pri,
                shadowOpacity: 0.35,
                shadowRadius: 14,
                shadowOffset: { width: 0, height: 8 },
              })}
            >
              <T w="semibold" size={17} color={c.priInk}>
                {primary}
              </T>
            </Pressable>
          </View>
          {step === 'phone' && (
            <View style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Link text="فراموشی رمز عبور" onPress={() => switchTo('code', true)} disabled={busy} />
            </View>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
