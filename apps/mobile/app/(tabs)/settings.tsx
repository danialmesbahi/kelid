import { Alert, View } from 'react-native';
import { router, type Href } from 'expo-router';
import type { IconName } from '@kelid/ui/icons';
import Constants from 'expo-constants';
import { toFaDigits, type KelidStore } from '@kelid/core';
import { useQuery, useStore } from '../../src/data';
import { useAuth } from '../../src/auth/AuthContext';
import { syncNow, syncText, useSyncStatus } from '../../src/sync';
import { Screen } from '../../src/Screen';
import { Button, Card, Icon, SectionTitle, T } from '../../src/ui';
import { useColors } from '../../src/theme';

const hasSample = (s: KelidStore) => s.hasSampleData();

export default function Settings() {
  const c = useColors();
  const store = useStore();
  const sample = useQuery('has-sample', hasSample);
  const { session, signOut } = useAuth();
  const sync = useSyncStatus();
  const st = sync && syncText(sync);
  const tone = st && { ok: c.ok, busy: c.priText, warn: c.warn, bad: c.bad }[st.tone];

  const askSignOut = () =>
    Alert.alert('خروج از حساب', 'این گوشی از حساب بوملک بیرون می‌رود. برای دیدن فایل‌ها دوباره باید وارد شوید.', [
      { text: 'انصراف', style: 'cancel' },
      { text: 'خروج', style: 'destructive', onPress: () => void signOut() },
    ]);

  const clearSample = () =>
    Alert.alert('پاک کردن دادهٔ نمونه', 'فایل‌ها و مشتری‌های نمونه پاک می‌شوند. چیزهایی که خودتان ثبت کرده‌اید می‌ماند.', [
      { text: 'انصراف', style: 'cancel' },
      { text: 'پاک کن', style: 'destructive', onPress: () => void store.clearSampleData() },
    ]);

  return (
    <Screen title="تنظیمات" stack>
      {session && (
        <View>
          <SectionTitle>حساب</SectionTitle>
          <Card style={{ padding: 16, gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Icon name="user" color={c.priText} />
              <View style={{ flex: 1 }}>
                <T w="semibold">{session.user.name}</T>
                <T size={13} color={c.mute}>
                  {session.office.name}
                </T>
              </View>
            </View>
            {st && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: tone ?? c.faint }} />
                <T size={14} color={c.ink2} style={{ flex: 1 }}>
                  {st.label}
                </T>
                <Button kind="ghost" icon="sync" title="همین حالا" onPress={syncNow} />
              </View>
            )}
            <Button kind="ghost" icon="out" title="خروج از حساب" onPress={askSignOut} />
          </Card>
        </View>
      )}
      {session && (
        <Card>
          {(
            [
              { to: '/account/password', icon: 'lock', label: session.user.hasPassword === false ? 'گذاشتن رمز عبور' : 'عوض کردن رمز عبور' },
              { to: '/account/devices', icon: 'mobile', label: 'دستگاه‌ها' },
              ...(session.user.role === 'agent' ? [] : [{ to: '/account/team' as Href, icon: 'users' as const, label: 'همکاران' }]),
              { to: '/plans', icon: 'card', label: 'اشتراک' },
            ] satisfies Array<{ to: Href; icon: IconName; label: string }>
          ).map((it, i) => (
            <Card
              key={it.label}
              onPress={() => router.push(it.to)}
              label={it.label}
              style={{
                borderWidth: 0,
                borderTopWidth: i ? 1 : 0,
                borderColor: c.line,
                borderRadius: 0,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                padding: 16,
              }}
            >
              <Icon name={it.icon} color={c.priText} />
              <T style={{ flex: 1 }}>{it.label}</T>
              <Icon name="chl" size={18} color={c.faint} />
            </Card>
          ))}
        </Card>
      )}
      {!session && (
        <View>
          <SectionTitle>داده‌ها</SectionTitle>
          <Card style={{ padding: 16, gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Icon name="mobile" color={c.priText} />
              <View style={{ flex: 1 }}>
                <T w="semibold">روی همین گوشی</T>
                <T size={13} color={c.mute}>
                  همه‌چیز در حافظهٔ گوشی ذخیره می‌شود و بدون اینترنت هم کار می‌کند. برای ورود به حساب دفتر و همگام‌سازی، برنامه باید با نشانی سرور ساخته شود.
                </T>
              </View>
            </View>
            {sample && <Button kind="ghost" icon="trash" title="پاک کردن دادهٔ نمونه" onPress={clearSample} />}
          </Card>
        </View>
      )}
      <View>
        <SectionTitle>دربارهٔ برنامه</SectionTitle>
        <Card style={{ padding: 16, flexDirection: 'row', justifyContent: 'space-between' }}>
          <T>بوملک برای iOS</T>
          <T color={c.mute}>نسخهٔ {toFaDigits(Constants.expoConfig?.version ?? '')}</T>
        </Card>
      </View>
    </Screen>
  );
}
