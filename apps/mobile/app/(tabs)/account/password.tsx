import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { toFaDigits } from '@kelid/core';
import { useAuth } from '../../../src/auth/AuthContext';
import { authApi, errorText } from '../../../src/auth/api';
import { Field, Group } from '../../../src/form';
import { useToast } from '../../../src/Toast';
import { Button, T } from '../../../src/ui';
import { useColors } from '../../../src/theme';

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
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (next.length < MIN) return setError(`رمز تازه دست‌کم ${toFaDigits(MIN)} نویسه باشد.`);
    if (next !== again) return setError('دو رمز یکی نیستند.');
    setBusy(true);
    setError('');
    try {
      await withToken((t) => authApi.setPassword(t, next, current || undefined));
      router.back();
      toast('رمز عبور ذخیره شد');
    } catch (e) {
      setBusy(false);
      setError(errorText(e));
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 22 }} keyboardShouldPersistTaps="handled">
        <T color={c.mute}>با رمز عبور بدون پیامک وارد می‌شوید. رمز را جایی ننویسید و به کسی ندهید.</T>
        <Group title="رمز عبور">
          {has && <Field label="رمز فعلی" value={current} onChange={setCurrent} secure note="اگر رمزی نگذاشته بودید خالی بگذارید." />}
          <Field label="رمز تازه" value={next} onChange={setNext} secure req />
          <Field label="تکرار رمز تازه" value={again} onChange={setAgain} secure req error={error || undefined} />
        </Group>
        <Button title={busy ? 'در حال ذخیره…' : 'ذخیرهٔ رمز'} icon="lock" onPress={() => void save()} disabled={busy || !next} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
