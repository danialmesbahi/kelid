import { Tabs } from 'expo-router';
import type { IconName } from '@kelid/ui/icons';
import { Icon } from '../../src/ui';
import { font, useColors } from '../../src/theme';

const tabs: Array<{ name: string; title: string; icon: IconName }> = [
  { name: 'index', title: 'امروز', icon: 'today' },
  { name: 'files', title: 'فایل‌ها', icon: 'files' },
  { name: 'clients', title: 'مشتری‌ها', icon: 'users' },
  { name: 'calendar', title: 'تقویم', icon: 'cal' },
  { name: 'more', title: 'بیشتر', icon: 'grid' },
];

export default function TabsLayout() {
  const c = useColors();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.priText,
        tabBarInactiveTintColor: c.faint,
        tabBarStyle: { backgroundColor: c.paper, borderTopColor: c.line },
        tabBarLabelStyle: { fontFamily: font.semibold, fontSize: 11 },
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      {tabs.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarIcon: ({ color, focused }) => <Icon name={t.icon} size={24} color={typeof color === 'string' ? color : undefined} thick={focused} />,
          }}
        />
      ))}
    </Tabs>
  );
}
