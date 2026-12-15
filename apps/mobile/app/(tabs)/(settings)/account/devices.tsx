import { SectionSkeleton } from '../../../../src/Skeleton';
import { useCallback } from 'react';
import { View } from 'react-native';
import { showMessage } from '../../../../src/messages';
import { formatJalaliDay, tehranDayKey } from '@kelid/core';
import { useAuth } from '../../../../src/auth/AuthContext';
import { authApi, errorText } from '../../../../src/auth/api';
import { useRemote } from '../../../../src/auth/useRemote';
import { Screen } from '../../../../src/Screen';
import { useToast } from '../../../../src/Toast';
import { Button, Card, Empty, Icon, T } from '../../../../src/ui';
import { useColors } from '../../../../src/theme';

const day = (iso: string) => formatJalaliDay(tehranDayKey(new Date(iso)));

/** دستگاه‌هایی که با این حساب وارد شده‌اند؛ دستگاه گم‌شده یا فروخته‌شده را بیرون کنید. */
export default function Devices() {
  const c = useColors();
  const toast = useToast();
  const { withToken } = useAuth();
  const { data, error, reload } = useRemote(useCallback((t: string) => authApi.devices(t), []));

  const remove = (id: string, name: string) =>
    showMessage(`«${name}» بیرون شود؟`, 'آن دستگاه دیگر به فایل‌های دفتر دسترسی ندارد تا دوباره وارد شود.', [
      { text: 'نه', style: 'cancel' },
      {
        text: 'بیرون کن',
        style: 'destructive',
        onPress: () =>
          void withToken((t) => authApi.removeDevice(t, id)).then(
            () => (toast('دستگاه بیرون شد'), void reload()),
            (e: unknown) => showMessage('انجام نشد', errorText(e)),
          ),
      },
    ]);

  return (
    <Screen stack title="دستگاه‌ها" sub="جاهایی که با حساب شما وارد شده‌اند">
      {!data && !error && <SectionSkeleton kind="results" />}
      {error && <Empty text={error} />}
      {data && data.length === 0 && <Empty text="دستگاهی نیست." />}
      <View style={{ gap: 8 }}>
        {data?.map((d) => (
          <Card key={d.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
            <Icon name={/آیفون|اندروید|گوشی/.test(d.name) ? 'mobile' : 'pc'} color={c.priText} />
            <View style={{ flex: 1 }}>
              <T w="semibold">
                {d.name}
                {d.current ? ' · همین گوشی' : ''}
              </T>
              <T size={13} color={c.mute}>
                {`آخرین بار ${day(d.lastSeenAt)} · از ${day(d.createdAt)}`}
              </T>
            </View>
            {!d.current && <Button kind="ghost" title="بیرون کن" onPress={() => remove(d.id, d.name)} />}
          </Card>
        ))}
      </View>
    </Screen>
  );
}
