# خروجی آزمایشی آفلاین بوملک برای اندروید

شناسه `ir.kelid.mobile.preview` داده‌های این نصب را از نسخه اصلی جدا می‌کند. بدون نشانی API برنامه با داده نمونه باز می‌شود و اطلاعات را فقط روی گوشی نگه می‌دارد.

برای ساخت دوباره روی مک، JDK 17 و Android SDK را با `JAVA_HOME` و `ANDROID_HOME` معرفی کنید. ساخت اولیه با پلتفرم ۳۷، ابزارهای ساخت ۳۶ و ۳۷، NDK 27.1.12297006 و CMake 3.30.5 انجام شد. از ریشه مخزن اجرا کنید.

```sh
cd apps/mobile
export NODE_ENV=production EXPO_NO_DOTENV=1 EXPO_PUBLIC_KELID_OFFLINE_PREVIEW=1
unset EXPO_PUBLIC_KELID_API_URL
# در اولین ساخت یا بعد از تغییر تنظیمات بومی
npx expo prebuild --platform android --no-install
cd android
./gradlew --init-script ../preview/android.gradle \
  -PreactNativeArchitectures=arm64-v8a,armeabi-v7a \
  -Pandroid.cmakeVersion=3.30.5 -Pexpo.useLegacyPackaging=true \
  -Pandroid.enableMinifyInReleaseBuilds=false :app:assembleRelease
```

برای نصب آپدیت روی نسخه موجود از همان کلید آزمایشی خارج مخزن استفاده کنید. از پوشه `apps/mobile/android` فایل را امضا و بررسی کنید.

```sh
set -e
keys="$HOME/Library/Application Support/Boomelk/AndroidPreview"
signer="$ANDROID_HOME/build-tools/37.0.0/apksigner"
apk="app/build/outputs/apk/release/Boomelk-preview.apk"
"$signer" sign --ks "$keys/preview.p12" --ks-pass "file:$keys/preview.pass" \
  --ks-key-alias boomelk-preview --v4-signing-enabled false --out "$apk" \
  app/build/outputs/apk/release/app-release-unsigned.apk
"$signer" verify --verbose "$apk"
mkdir -p ../release
cp "$apk" ../release/Boomelk-preview.apk
```

لندینگ در توسعه و ساخت معمول، این فایل را برای دانلود مستقیم در `/download/Boomelk-preview.apk` قرار می‌دهد. خروجی‌های مخصوص وب در حالت‌های `web-launch` و `preview-launch` این فایل را منتشر نمی‌کنند.
