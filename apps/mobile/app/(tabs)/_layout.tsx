import { Tabs } from 'expo-router';
import { TabBar, TopBar } from '../../src/shell';
import { useColors } from '../../src/theme';

// همهٔ صفحه‌ها زیر نوار بالا و بالای نوار پایین‌اند، مثل نسخهٔ گوشی وب؛ صفحه‌های غیر از چهار بخش اصلی در نوار دیده نمی‌شوند.
const HIDDEN = [
  'add',
  'files/[id]/index',
  'files/[id]/edit',
  'clients/new',
  'clients/[id]/index',
  'clients/[id]/edit',
  'deals/index',
  'deals/new',
  'deals/[id]',
  'reports',
  'settings',
  'plans',
  'account/password',
  'account/devices',
  'account/team',
];

// فرم‌ها تمام‌صفحه‌اند (مثل وب): سرِ خودشان و دکمهٔ ثبت پایین، بی نوار بالا و پایین
const FORMS = new Set(['add', 'files/[id]/edit', 'clients/new', 'clients/[id]/edit']);

export default function TabsLayout() {
  const c = useColors();
  return (
    <Tabs
      backBehavior="history"
      tabBar={() => <TabBar />}
      screenOptions={{ header: () => <TopBar />, sceneStyle: { backgroundColor: c.paper }, animation: 'none' }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="files" />
      <Tabs.Screen name="clients" />
      <Tabs.Screen name="calendar" />
      {/* نوار پایین خودمان فقط چهار بخش را نشان می‌دهد؛ href: null در این نسخهٔ expo-router صفحه را کلاً غیرقابل رفتن می‌کند */}
      {HIDDEN.map((name) => (
        <Tabs.Screen key={name} name={name} options={FORMS.has(name) ? { headerShown: false } : undefined} />
      ))}
    </Tabs>
  );
}
