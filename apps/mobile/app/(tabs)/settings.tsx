import { Alert, View } from 'react-native';
import Constants from 'expo-constants';
import { toFaDigits, type KelidStore } from '@kelid/core';
import { useQuery, useStore } from '../../src/data';
import { Screen } from '../../src/Screen';
import { Button, Card, Icon, SectionTitle, T } from '../../src/ui';
import { useColors } from '../../src/theme';

const hasSample = (s: KelidStore) => s.hasSampleData();

export default function Settings() {
  const c = useColors();
  const store = useStore();
  const sample = useQuery('has-sample', hasSample);

  const clearSample = () =>
    Alert.alert('پاک کردن دادهٔ نمونه', 'فایل‌ها و مشتری‌های نمونه پاک می‌شوند. چیزهایی که خودتان ثبت کرده‌اید می‌ماند.', [
      { text: 'انصراف', style: 'cancel' },
      { text: 'پاک کن', style: 'destructive', onPress: () => void store.clearSampleData() },
    ]);

  return (
    <Screen title="تنظیمات">
      <View>
        <SectionTitle>داده‌ها</SectionTitle>
        <Card style={{ padding: 16, gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Icon name="mobile" color={c.priText} />
            <View style={{ flex: 1 }}>
              <T w="semibold">روی همین گوشی</T>
              <T size={13} color={c.mute}>
                همه‌چیز در حافظهٔ گوشی ذخیره می‌شود و بدون اینترنت هم کار می‌کند. ورود به حساب بوملک و همگام‌سازی با دفتر به‌زودی.
              </T>
            </View>
          </View>
          {sample && <Button kind="ghost" icon="trash" title="پاک کردن دادهٔ نمونه" onPress={clearSample} />}
        </Card>
      </View>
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
