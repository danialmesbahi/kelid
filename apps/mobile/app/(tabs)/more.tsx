import { View } from 'react-native';
import { router, type Href } from 'expo-router';
import type { IconName } from '@kelid/ui/icons';
import { Screen } from '../../src/Screen';
import { Card, Icon, T } from '../../src/ui';
import { useColors } from '../../src/theme';
import { useAuth } from '../../src/auth/AuthContext';

/** همان فهرست «بیشتر» نسخهٔ گوشی وب. */
export default function More() {
  const c = useColors();
  const signedIn = !!useAuth().session;
  const items: Array<{ to: Href; icon: IconName; label: string; hint: string }> = [
    { to: '/deals', icon: 'deal', label: 'قراردادها', hint: 'امضاها، کمیسیون و پرداخت‌ها' },
    { to: '/reports', icon: 'chart', label: 'گزارش‌ها', hint: 'درآمد، معامله‌ها و محله‌های پرکار' },
    ...(signedIn ? [{ to: '/plans' as Href, icon: 'card' as const, label: 'اشتراک', hint: 'پلن دفتر و تمدید' }] : []),
    { to: '/settings', icon: 'set', label: 'تنظیمات', hint: 'حساب، دستگاه‌ها و همکاران' },
  ];
  return (
    <Screen title="بیشتر">
      <Card>
        {items.map((it, i) => (
          <View key={it.label} style={{ borderTopWidth: i ? 1 : 0, borderColor: c.line }}>
            <Card
              onPress={() => router.push(it.to)}
              label={it.label}
              style={{ borderWidth: 0, borderRadius: 0, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}
            >
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: c.priTint, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={it.icon} color={c.priText} />
              </View>
              <View style={{ flex: 1 }}>
                <T w="semibold">{it.label}</T>
                <T size={13} color={c.mute}>
                  {it.hint}
                </T>
              </View>
              <Icon name="chl" size={18} color={c.faint} />
            </Card>
          </View>
        ))}
      </Card>
    </Screen>
  );
}
