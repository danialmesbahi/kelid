import '../src/polyfills';
import type { ReactElement } from 'react';
import { I18nManager, Platform, View } from 'react-native';
import { reloadAppAsync } from 'expo';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import vazirRegular from 'vazirmatn/fonts/ttf/Vazirmatn-Regular.ttf';
import vazirMedium from 'vazirmatn/fonts/ttf/Vazirmatn-Medium.ttf';
import vazirSemiBold from 'vazirmatn/fonts/ttf/Vazirmatn-SemiBold.ttf';
import vazirBold from 'vazirmatn/fonts/ttf/Vazirmatn-Bold.ttf';
import { StoreProvider } from '../src/data';
import { AuthProvider, useAuth } from '../src/auth/AuthContext';
import { Login } from '../src/Login';
import { SyncRunner } from '../src/sync';
import { ToastProvider } from '../src/Toast';
import { font, useColors } from '../src/theme';

// برنامه فارسی و راست‌به‌چپ است. در Expo Go تنظیم app.json اثری ندارد؛ بار اول یک بار دوباره بالا می‌آید.
// پیش‌نمایش وب (فقط برای مقایسه با نسخهٔ وب): جهت را خود صفحه می‌گیرد، نه I18nManager.
if (Platform.OS === 'web') document.documentElement.dir = 'rtl';
else if (!I18nManager.isRTL) {
  I18nManager.allowRTL(true);
  I18nManager.forceRTL(true);
  void reloadAppAsync('rtl');
}

export default function RootLayout() {
  const c = useColors();
  const [fontsReady] = useFonts({
    [font.regular]: vazirRegular,
    [font.medium]: vazirMedium,
    [font.semibold]: vazirSemiBold,
    [font.bold]: vazirBold,
  });

  const splash = <View style={{ flex: 1, backgroundColor: c.bg }} />;
  if (!fontsReady) return splash;
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <AuthProvider>
        <ToastProvider>
          <Gate splash={splash} />
        </ToastProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

/** با سرور بوملک: تا ورود صفحهٔ ورود؛ بعد برنامه و همگام‌سازی پشت صحنه. بدون سرور مستقیم برنامه. */
function Gate({ splash }: { splash: ReactElement }) {
  const c = useColors();
  const { status } = useAuth();
  if (status === 'loading') return splash;
  if (status === 'signedOut') return <Login />;
  return (
    <StoreProvider fallback={splash}>
      {status === 'signedIn' && <SyncRunner />}
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.bg },
          headerShadowVisible: false,
          headerTintColor: c.priText,
          headerTitleStyle: { fontFamily: font.bold, fontSize: 17, color: c.ink },
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: c.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="files/[id]/index" options={{ title: '' }} />
        <Stack.Screen name="files/[id]/edit" options={{ title: 'ویرایش فایل' }} />
        <Stack.Screen name="add" options={{ title: 'فایل تازه', presentation: 'modal' }} />
        <Stack.Screen name="show" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
        <Stack.Screen name="visit" options={{ title: 'قرار', presentation: 'modal' }} />
        <Stack.Screen name="settings" options={{ title: '' }} />
        <Stack.Screen name="clients/new" options={{ title: 'مشتری تازه', presentation: 'modal' }} />
        <Stack.Screen name="clients/[id]/index" options={{ title: '' }} />
        <Stack.Screen name="clients/[id]/edit" options={{ title: 'ویرایش مشتری' }} />
        <Stack.Screen name="deals/index" options={{ title: '' }} />
        <Stack.Screen name="deals/new" options={{ title: 'معامله تازه', presentation: 'modal' }} />
        <Stack.Screen name="deals/[id]" options={{ title: '' }} />
        <Stack.Screen name="reports" options={{ title: '' }} />
        <Stack.Screen name="plans" options={{ title: '' }} />
        <Stack.Screen name="account/password" options={{ title: 'رمز عبور' }} />
        <Stack.Screen name="account/devices" options={{ title: '' }} />
        <Stack.Screen name="account/team" options={{ title: '' }} />
      </Stack>
    </StoreProvider>
  );
}
