import { Platform, View } from 'react-native';
import { Tabs } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { TABS, TabBar, TopBar } from '../../src/shell';
import { font, useColors, usePrefs } from '../../src/theme';

// در چیدمان عمودی، نوشتهٔ فارسی کمی پایین‌تر از نماد قرار می‌گیرد.
const label = { tabBarItemTitleFontFamily: font.semibold, tabBarItemTitleFontSize: 11 };
const stackedLabel = { ...label, tabBarItemTitlePositionAdjustment: { horizontal: 0, vertical: 3 } };
const inline = { normal: label, selected: label, focused: label };
const appearance = {
  stacked: { normal: stackedLabel, selected: stackedLabel, focused: stackedLabel },
  inline,
  compactInline: inline,
};
const tabProps = { ios: { standardAppearance: appearance, scrollEdgeAppearance: appearance } };

export default function TabsLayout() {
  const c = useColors();
  const { theme } = usePrefs();

  if (Platform.OS !== 'ios') {
    return (
      <Tabs
        backBehavior="history"
        tabBar={() => <TabBar />}
        screenOptions={{ header: () => <TopBar />, sceneStyle: { backgroundColor: c.paper }, animation: 'none' }}
      >
        {TABS.map((tab) => (
          <Tabs.Screen key={tab.name} name={tab.name} />
        ))}
      </Tabs>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      <TopBar />
      <NativeTabs
        backBehavior="history"
        tintColor={c.priText}
        minimizeBehavior="never"
        sidebarAdaptable={false}
        unstable_nativeProps={{ direction: 'rtl', colorScheme: theme === 'auto' ? 'inherit' : theme }}
      >
        {TABS.map((tab) => (
          <NativeTabs.Trigger key={tab.name} name={tab.name} unstable_nativeProps={tabProps}>
            <NativeTabs.Trigger.Icon sf={tab.sf} />
            <NativeTabs.Trigger.Label>{tab.label}</NativeTabs.Trigger.Label>
          </NativeTabs.Trigger>
        ))}
      </NativeTabs>
    </View>
  );
}
