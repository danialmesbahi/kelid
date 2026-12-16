import { useFieldFocus } from '../../../../src/useFieldFocus';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { toFaDigits } from '@kelid/core';
import { useAuth } from '../../../../src/auth/AuthContext';
import { authApi, errorText } from '../../../../src/auth/api';
import { Field, Group } from '../../../../src/form';
import { BackButton } from '../../../../src/shell';
import { useToast } from '../../../../src/Toast';
import { Button, T } from '../../../../src/ui';
import { useColors } from '../../../../src/theme';

const MIN = 8;

/** گذاشتن یا عوض کردن رمز عبور (مثل بخش حساب در تنظیمات وب). */
export default function PasswordScreen() {
  const c = useColors();
  const toast = useToast();
  const { session, withToken } = useAuth();
  const has = session?.user.hasPassword !== false;
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const { scrollRef, field, focus } = useFieldFocus<'current' | 'next' | 'again'>();
  const [currentError, setCurrentError] = useState('');
  const [nextError, setNextError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (busy) return;
    if (has && !current) {
      setCurrentError('رمز عبور فعلی را وارد کنید.');
      return focus('current');
    }
    const short = next.length < MIN;
    setNextError(short ? `رمز تازه دست‌کم ${toFaDigits(MIN)} نویسه باشد.` : '');
    setError(!again ? 'رمز تازه را تکرار کنید.' : next !== again ? 'دو رمز یکی نیستند.' : '');
    if (short) return focus('next');
    if (next !== again) return focus('again');
    setBusy(true);
    try {
      await withToken((t) => authApi.setPassword(t, next, current || undefined));
      router.back();
      toast('رمز عبور ذخیره شد');
    } catch (e) {
      setBusy(false);
      const message = errorText(e);
      if (has && (e as { code?: string })?.code === 'wrong') {
        setCurrentError(message);
        return focus('current');
      }
      setError(message);
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView
        ref={scrollRef}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, gap: 22 }}
        keyboardShouldPersistTaps="handled"
      >
        <BackButton to="/settings" />
        <T color={c.mute}>با رمز عبور بدون پیامک وارد می‌شوید. رمز را جایی ننویسید و به کسی ندهید.</T>
        <Group title="رمز عبور">
          {has && <Field inputRef={field('current')} label="رمز عبور فعلی" value={current} onChange={(v) => { setCurrent(v); setCurrentError(''); }} secure req error={currentError || undefined} />}
          <Field inputRef={field('next')} label="رمز عبور جدید" value={next} onChange={(v) => { setNext(v); setNextError(''); setError(''); }} secure req error={nextError || undefined} />
          <Field inputRef={field('again')} label="تکرار رمز عبور جدید" value={again} onChange={(v) => { setAgain(v); setError(''); }} secure req error={error || undefined} />
        </Group>
        <Button title={busy ? 'در حال ذخیره…' : 'ذخیره رمز'} icon="lock" onPress={() => void save()} disabled={busy} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
