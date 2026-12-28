import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Screen } from '../../../src/Screen';
import { SectionArt, type SectionName } from '../../../src/art';
import { T } from '../../../src/ui';
import { useColors } from '../../../src/theme';

const ITEMS: Array<{ to: Href; art: SectionName; label: string }> = [
  { to: '/folders', art: 'folder', label: 'پوشه‌ها' },
  { to: '/calendar', art: 'calendar', label: 'تقویم' },
  { to: '/deals', art: 'deals', label: 'قراردادها' },
  { to: '/reports', art: 'reports', label: 'گزارش‌ها' },
  { to: '/plans', art: 'plan', label: 'اشتراک' },
];

/** «بخش‌ها»، زبانهٔ وسط نوار پایین (MenuPage وب): هر بخشی که در نوار جا نشده، کاشی‌های درشت چهارتایی. */
export default function MenuScreen() {
  const c = useColors();
  return (
    <Screen title="بخش‌ها">
      <View accessibilityRole="menu" style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 18 }}>
        {ITEMS.map((n) => (
          <Pressable
            key={n.label}
            onPress={() => router.push(n.to)}
            accessibilityRole="link"
            accessibilityLabel={n.label}
            style={{ width: '25%', paddingHorizontal: 4, alignItems: 'center', gap: 8 }}
          >
            {({ pressed }) => (
              <>
                <View
                  style={{
                    width: '100%',
                    maxWidth: 72,
                    aspectRatio: 1,
                    padding: 7,
                    borderRadius: 22,
                    backgroundColor: c.paper2,
                    borderWidth: 1,
                    borderColor: c.line,
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: pressed ? 0.8 : 1,
                  }}
                >
                  <SectionArt name={n.art} size={56} />
                </View>
                <T size={14} w="semibold" numberOfLines={1}>
                  {n.label}
                </T>
              </>
            )}
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}
