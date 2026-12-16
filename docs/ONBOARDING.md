# راه‌اندازی برای هم‌تیمی‌ها

این راهنما شما را از یک ویندوز خالی به برنامهٔ در حال اجرا می‌رساند. حدود ۱۵ دقیقه طول می‌کشد.

## ۱. پیش‌نیازها

| ابزار | نسخه | چرا |
|---|---|---|
| [Node.js](https://nodejs.org) | ۲۲ یا بالاتر (همراهش npm ۱۰+ نصب می‌شود) | اجرای پروژه |
| [Git](https://git-scm.com) | هر نسخهٔ جدید | گرفتن کد |
| [GitHub CLI](https://cli.github.com) | اختیاری | ساخت PR از ترمینال |

به Visual Studio یا Python برای ساخت ماژول‌ها نیازی نیست. ماژول SQLite رمزگذاری‌شده نسخهٔ آماده (prebuilt) دارد.

## ۲. گرفتن و اجرای پروژه

```bash
git clone https://github.com/danialmesbahi/kelid.git
```

```bash
cd kelid
```

```bash
npm run setup
```

این دستور یک‌جا همه کارها را انجام می‌دهد:
- وابستگی‌ها را نصب می‌کند؛
- hook گیت را می‌گذارد تا جلوی push مستقیم به `main` را بگیرد؛
- typecheck و تست‌ها را اجرا می‌کند.

```bash
npm run dev
```

نسخهٔ وب روی http://localhost:5173 باز می‌شود. برای نسخهٔ ویندوز:

```bash
npm run dev:desktop
```

قبل از هر Pull Request:

```bash
npm run typecheck
```

```bash
npm test
```

## ۳. روند کار تیمی

1. از [فهرست کارها](https://github.com/danialmesbahi/kelid/issues) یک مورد آزاد بردارید و به خودتان اختصاص دهید.
2. از آخرین `origin/develop` شاخهٔ جدا بسازید. تغییرات هر بازخورد را به `develop` بفرستید.
3. پیش از ادغام، `npm run lint`، `npm run typecheck`، `npm test` و `npm run e2e` را اجرا کنید. نتیجهٔ بررسی هم‌تیمی و CI را در درخواست ادغام ببینید.
4. تغییرات پایگاه داده باید در انتهای فهرست migrationها اضافه شوند. نسخه‌های منتشرشده را ویرایش نکنید.
5. `main` مخصوص انتشار است. فقط با بازبینی هم‌تیمی، CI سبز و ادغام squash نسخهٔ جدید را منتشر کنید. از ارسال مستقیم به این شاخه خودداری کنید.

## ۴. مشکلات رایج

| نشانه | راه‌حل |
|---|---|
| هشدار `install scripts blocked … better-sqlite3-multiple-ciphers (node-gyp rebuild)` | **عادی است؛ تأییدش نکنید.** این ماژول نسخهٔ آماده دارد و اسکریپتش فقط سعی می‌کند با Visual Studio دوباره بسازد |
| بستهٔ دیگری install script مسدودشده دارد (npm ۱۲) | `npm install-scripts approve <نام بسته>` و بستهٔ تأییدشده در `allowScripts` فایل `package.json` ریشه ثبت می‌شود |
| برنامهٔ ویندوزِ نصب‌شده باز نمی‌شود | نسخهٔ dev (`npm run dev:desktop`) هنوز باز است؛ اول آن را ببندید |
| در مرورگر پیام «تب دیگری باز است» | بوملک را فقط در یک تب باز نگه دارید |
| تست‌ها با `Missing field moduleType` خطا می‌دهند | نسخهٔ اصلی Vite در `apps/web` و Vitest باید یکی باشد |
| `npm run dist:win` دنبال Visual Studio می‌گردد | `npmRebuild: false` در `apps/desktop/package.json` نباید حذف شود |

## ۵. داده‌های برنامه روی سیستم شما

- ویندوز: `%APPDATA%\Kelid\kelid.db` (رمزگذاری‌شده) و `kelid.key` (قفل‌شده با حساب ویندوز شما). برای شروع از صفر هر دو را پاک کنید.
- وب: از DevTools مرورگر ← Application ← Storage ← Clear site data.
