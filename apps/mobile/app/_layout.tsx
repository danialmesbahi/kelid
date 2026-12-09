import '../src/polyfills';
import { I18nManager, View } from 'react-native';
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
import { font, useColors } from '../src/theme';

// برنامه فارسی و راست‌به‌چپ است. در Expo Go تنظیم app.json اثری ندارد؛ بار اول یک بار دوباره بالا می‌آید.
if (!I18nManager.isRTL) {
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
      <StoreProvider fallback={splash}>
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
          <Stack.Screen name="files/[id]" options={{ title: '' }} />
          <Stack.Screen name="add" options={{ title: 'فایل تازه', presentation: 'modal' }} />
        </Stack>
      </StoreProvider>
    </SafeAreaProvider>
  );
}
