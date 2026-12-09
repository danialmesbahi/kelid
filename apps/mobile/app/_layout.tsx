import '../src/polyfills';
import type { ReactElement } from 'react';
import { I18nManager, Platform, View } from 'react-native';
import { reloadAppAsync } from 'expo';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import vazirLight from 'vazirmatn/fonts/ttf/Vazirmatn-Light.ttf';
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
    [font.light]: vazirLight,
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
        <Stack.Screen name="show" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
        <Stack.Screen name="visit" options={{ headerShown: false, presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' } }} />
        <Stack.Screen name="share" options={{ headerShown: false, presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' } }} />
        <Stack.Screen name="new-deal" options={{ headerShown: false, presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' } }} />
        <Stack.Screen name="all-deals" options={{ headerShown: false, presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' } }} />
        <Stack.Screen name="deal/[id]" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="search" options={{ headerShown: false, presentation: 'modal' }} />
      </Stack>
    </StoreProvider>
  );
}
