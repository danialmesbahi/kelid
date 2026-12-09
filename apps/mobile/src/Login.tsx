import { useState } from 'react';
import { Image, KeyboardAvoidingView, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@kelid/core/client';
import { toFaDigits } from '@kelid/core';
import { authApi, phoneDigits } from './auth/api';
import { useAuth } from './auth/AuthContext';
import { Button, T } from './ui';
import { font, radius, useColors } from './theme';
import icon from '../../web/public/icons/icon-192.png';

type Mode = 'password' | 'code';

function errorText(e: unknown, mode: Mode): string {
  if (!(e instanceof ApiError)) return 'مشکلی پیش آمد. دوباره امتحان کنید.';
  switch (e.code) {
    case 'bad_phone':
      return 'این شماره موبایل درست نیست؛ مثل ۰۹۱۲۳۴۵۶۷۸۹ بنویسید.';
    case 'wrong':
      if (mode === 'password') return 'شماره یا رمز عبور درست نیست.';
      return e.attemptsLeft ? `کد درست نیست. ${toFaDigits(e.attemptsLeft)} بار دیگر می‌توانید امتحان کنید.` : 'کد درست نیست.';
    case 'bad_code':
      return 'کد شش رقم است.';
    case 'expired':
      return 'این کد دیگر معتبر نیست؛ یک کد تازه بگیرید.';
    case 'too_many':
      return 'چند بار پشت هم امتحان شد. کمی بعد دوباره امتحان کنید.';
    case 'sms_failed':
      return 'پیامک فرستاده نشد. چند لحظه بعد دوباره بزنید.';
    case 'offline':
      return 'به اینترنت وصل نیستید. اولین ورود اینترنت می‌خواهد؛ بعد از آن بوملک بدون اینترنت هم کار می‌کند.';
    case 'device_limit':
      return 'دستگاه‌های دفتر به سقف اشتراک رسیده. از برنامهٔ ویندوز یا وب، در تنظیمات ‹حساب›، یک دستگاه را خارج کنید و دوباره وارد شوید.';
    case 'no_seat':
      return 'در این دفتر جای خالی نمانده. به مدیر دفتر بگویید یک جا آزاد کند.';
    default:
      return 'مشکلی پیش آمد. دوباره امتحان کنید.';
  }
}

function Input(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  secure?: boolean;
  keyboard?: 'phone-pad' | 'number-pad' | 'default';
  autoFocus?: boolean;
  onSubmit?: () => void;
}) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <T size={14} w="semibold" color={c.ink2}>
        {props.label}
      </T>
      <TextInput
        value={props.value}
        onChangeText={props.onChange}
        secureTextEntry={props.secure}
        keyboardType={props.keyboard ?? 'default'}
        autoFocus={props.autoFocus}
        autoCapitalize="none"
        autoCorrect={false}
        textContentType={props.secure ? 'password' : props.keyboard === 'number-pad' ? 'oneTimeCode' : 'telephoneNumber'}
        onSubmitEditing={props.onSubmit}
        accessibilityLabel={props.label}
        style={{
          height: 52,
          paddingHorizontal: 14,
          borderRadius: radius.m,
          borderWidth: 1,
          borderColor: c.line2,
          backgroundColor: c.paper,
          color: c.ink,
          fontFamily: font.regular,
          fontSize: 17,
          textAlign: 'right',
        }}
      />
    </View>
  );
}

/** ورود با شماره و رمز (روش اصلی) یا کد پیامکی. ثبت‌نام دفتر تازه فعلاً از وب یا ویندوز است. */
export function Login() {
  const c = useColors();
  const top = useSafeAreaInsets().top;
  const { signIn } = useAuth();
  const [mode, setMode] = useState<Mode>('password');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await job();
    } catch (e) {
      setError(errorText(e, mode));
    } finally {
      setBusy(false);
    }
  };

  const login = () =>
    run(async () => {
      const p = phoneDigits(phone);
      if (p.length !== 11) throw new ApiError('bad_phone');
      await signIn(await authApi.login(p, password));
    });

  const sendCode = () =>
    run(async () => {
      const p = phoneDigits(phone);
      if (p.length !== 11) throw new ApiError('bad_phone');
      await authApi.requestOtp(p);
      setSent(true);
    });

  const verify = () =>
    run(async () => {
      const r = await authApi.verify(phoneDigits(phone), code.trim());
      if ('signupToken' in r) {
        setError('این شماره هنوز حساب بوملک ندارد. ثبت‌نام دفتر را از نسخهٔ وب یا ویندوز انجام دهید، بعد اینجا وارد شوید.');
        return;
      }
      await signIn(r);
    });

  const switchMode = () => {
    setMode(mode === 'password' ? 'code' : 'password');
    setError('');
    setSent(false);
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: top + 48, paddingHorizontal: 24, paddingBottom: 40, gap: 18 }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <Image source={icon} style={{ width: 84, height: 84, borderRadius: 20 }} accessibilityIgnoresInvertColors />
          <T w="bold" size={26}>
            ورود به بوملک
          </T>
          <T color={c.mute} style={{ textAlign: 'center' }}>
            با همان شماره و رمزی که در برنامهٔ ویندوز یا وب دارید.
          </T>
        </View>

        <Input label="شماره موبایل" value={phone} onChange={setPhone} keyboard="phone-pad" autoFocus />
        {mode === 'password' && <Input label="رمز عبور" value={password} onChange={setPassword} secure onSubmit={() => void login()} />}
        {mode === 'code' && sent && (
          <Input label="کد پیامک‌شده" value={code} onChange={setCode} keyboard="number-pad" autoFocus onSubmit={() => void verify()} />
        )}

        {!!error && (
          <View style={{ backgroundColor: c.badTint, borderRadius: radius.m, padding: 12 }}>
            <T size={14} color={c.bad}>
              {error}
            </T>
          </View>
        )}

        {mode === 'password' ? (
          <Button title={busy ? 'در حال ورود…' : 'ورود'} onPress={() => void login()} disabled={busy} />
        ) : sent ? (
          <Button title={busy ? 'در حال بررسی…' : 'ورود'} onPress={() => void verify()} disabled={busy} />
        ) : (
          <Button title={busy ? 'در حال فرستادن…' : 'فرستادن کد'} onPress={() => void sendCode()} disabled={busy} />
        )}

        <Pressable onPress={switchMode} accessibilityRole="button" style={{ alignItems: 'center', padding: 8 }}>
          <T w="semibold" color={c.priText}>
            {mode === 'password' ? 'ورود با کد پیامکی' : 'ورود با رمز عبور'}
          </T>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
