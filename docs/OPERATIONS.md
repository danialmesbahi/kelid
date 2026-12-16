# عملیات بوملک

## جداسازی سرویس‌ها

برای میزبان تکی، [نصب اولیه](DEPLOY.md) و [تعویض نسخه](DELIVERY.md) با systemd انجام می‌شود. در راه‌اندازی اول API روی ۳۰۰۰ و صوت و آگهی روی ۳۱۰۰ هستند. در تعویض نسخه هر جایگاه پردازهٔ صوت خودش را با فاصلهٔ ۱۰۰ پورت دارد. فرایندهای صوت و API جداگانه بازیابی می‌شوند. محدودیت پردازنده، حافظه، چهار اتصال دیتابیس و شش درخواست هم‌زمان برای صوت در هر پردازه تعریف شده است. در حالت اشباع، سرویس صوت ۵۰۳ و زمان تلاش بعدی می‌فرستد. خرابی میزبان یا PostgreSQL همچنان می‌تواند چند بخش را از دسترس خارج کند.

در تولید ابتدا تنظیمات مستقل را بسازید و پس از تغییر کلیدهای مشترک دوباره تولید کنید. کلید ارسال پیامک، دسترسی اشیا، رمز مالک و مجوز اشتراک در محیط AI قرار نمی‌گیرد. بستهٔ انتشار، ورودی AI و سلامت هر دو پردازه را کنترل می‌کند. در ارتقای اولیه اثر انگشت نسخه تغییر می‌کند تا انتشار خودکار روی میزبان قدیمی متوقف شود. مسیر `/live` فقط اجرای پردازه را می‌سنجد و `/health` آمادگی سرویس با پایگاه را می‌سنجد. سلامت پردازهٔ صوت به معنی انجام موفق درخواست به شرکت تبدیل صوت نیست.

### تمرین قابل تکرار

در CI با PostgreSQL موقت و `BOOMELK_LOAD=1` مراحل ۲۰، ۸۰ و ۱۶۰ کاربر هم‌زمان روی HTTP محلی با دادهٔ ساختگی اجرا می‌شود. تنها پایگاه اختصاصی تست مجاز است. صدک تأخیر و خطاها را از سطرهای `office-load` بخوانید. برای ظرفیت واقعی به نمونه‌برداری روی محیط آزمایشی هم‌اندازهٔ تولید نیاز است.

در یک checkout تمیز با Node 22، npm، Python 3، Docker و Compose از ریشه اجرا کنید. کلید زیر تصادفی است و بستهٔ تمرین نباید منتشر شود.

```sh
set -eu
npm ci
export BOOMELK_LICENSE_PUBLIC_KEY=$(node -p "require('node:crypto').randomBytes(32).toString('base64url')")
BOOMELK_DOMAIN=boomelk.ir npm run launch -- ci
node scripts/delivery.mjs pack
export VERSION=checks
sh deploy/containers/build.sh
bash deploy/containers/drill.sh
sh deploy/containers/scan.sh
```

تمرین، پنج سرویس و یک پایگاه موقت محلی می‌سازد. لندینگ و AI را متوقف و در دسترس بودن بقیه را کنترل می‌کند. سپس بازگشت خودکار پردازهٔ AI پس از خروج را می‌سنجد. نتیجه در `release/drill.html` است. Trivy با بانک تازه در مرحلهٔ جداگانه و بدون سوکت Docker اسکن می‌کند. آسیب‌پذیری شدید یا بحرانی، خطای دریافت بانک و شکست تست جلوی بسته‌بندی را می‌گیرند. اسکن دوره‌ای روی شاخهٔ پیش‌فرض پس از انتشار گردش‌کار اجرا می‌شود. نتایج مربوط به تصویر، معماری و تاریخ همان اجرا هستند.

Compose و Kubernetes گزینه‌های مستقل‌اند. برای محیط کانتینری با خروجی بازبینی‌شده و کلید عمومی واقعی، `node deploy/split-env.mjs /path/to/private.env /path/to/new-directory` را در یک پوشهٔ خصوصی خالی اجرا کنید. `DATABASE_URL` باید به پایگاه مهاجرت‌یافتهٔ قابل دسترس از شبکهٔ کانتینر با نقش عادی اشاره کند. برای Compose مسیر پوشه را در `BOOMELK_ENV_DIR` و برچسب ایمیج را در `VERSION` قرار دهید. ورودی‌های ۱۸۰۸۰ تا ۱۸۰۸۴ فقط روی loopback هستند. Compose پس از خروج پردازه آن را برمی‌گرداند. خرابی healthcheck به تنهایی باعث راه‌اندازی مجدد Compose نمی‌شود.

برای Kubernetes پنج آدرس قطعی رجیستری به شکل `registry/path@sha256:…` با کلیدهای `core`، `ai`، `site`، `web` و `admin` در فایل JSON بدهید. خروجی `node deploy/containers/kube.mjs images.json` را در کلاستر آزمایشی با `kubectl apply --dry-run=server -f -` بررسی کنید. فضای نام `boomelk`، Secretهای مجزای `boomelk-core` و `boomelk-ai` و گواهی `boomelk-tls`، کنترلر فعال سازگار با کلاس `nginx`، فضای نام ورودی `ingress-nginx` و اجرای NetworkPolicy را بررسی کنید. برای کنترلر دیگر، سیاست ورودی و تنظیمات معادل را تطبیق دهید. یک replica در هر بخش برای جداسازی است. برای تحمل خرابی ماشین باید روی چند گره ظرفیت اضافه فراهم شود.

## پایش خصوصی

در پوشهٔ بستهٔ معتبر، با Node 22 در مسیر `/usr/bin/node`، Python 3، tzdata، curl و systemd اجرا کنید. اگر موتور خصوصی استفاده می‌شود، مسیر دقیق آن را در واحدها جایگزین کنید. کلیدها فقط بیرون از بسته و با دسترسی محدود root نگهداری می‌شوند.

```sh
getent passwd boomelk-report || sudo useradd --system --user-group --no-create-home --shell /usr/sbin/nologin boomelk-report
sudo install -d -m 700 /etc/boomelk
sudo install -d -m 755 /usr/local/lib/boomelk
sudo install -m 644 monitor.py menu.mjs notify.mjs /usr/local/lib/boomelk/
sudo install -m 644 site/assets/Vazirmatn*.woff2 /usr/local/lib/boomelk/dashboard.woff2
sudo install -m 644 apps/server/dist/backup/cli.js /usr/local/lib/boomelk/backup.mjs
sudo install -m 644 boomelk-monitor.service boomelk-monitor.timer boomelk-channel.service boomelk-channel.timer boomelk-notify@.service boomelk-menu.service boomelk-report.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now boomelk-monitor.timer
sudo systemctl start boomelk-monitor.service
sudo cat /var/lib/boomelk-status/status.txt
```

قبل از انتشار در `/etc/boomelk/monitor.env` مقدار `MONITOR_MODE=standby` بگذارید. پس از HTTPS و فعال شدن پشتیبان لیارا مقدار را به `host` یا `compose` تغییر دهید. پایشگر هر دقیقه CPU، رم، بدترین وضعیت فضای دیسک، آمادگی سرویس‌ها، اعتبار گواهی و سن بکاپ را می‌سنجد. حالت Compose سلامت کانتینرها و حجم کش و تصاویر را نیز می‌خواند. با `MONITOR_MENU=1` و `MONITOR_CHANNEL=1` عمر آخرین دریافت موفق ربات و ارسال موفق نسخهٔ کانال کنترل می‌شود. هر گزینه را فقط برای سرویس فعال خودش روشن کنید.

داشبورد `/var/lib/boomelk-status/dashboard.html` و خروجی `boomelk.prom` را فقط از اتصال مدیریتی امن بخوانید. فایل HTML ذخیره‌شده روی مک وضعیت لحظهٔ دریافت را دارد. تاریخچه حداکثر هفت روز است. برای خطای تکراری پس از سه نمونه و رفع آن پس از دو نمونه رویداد ثبت می‌شود. در قطعی کامل میزبان، پایش محلی قادر به ارسال هشدار نیست. برای آزمون بیرونی، از ماشین جداگانه `python3 -B deploy/monitor.py --external` و برای بررسی robots و نقشه `node deploy/reachability.mjs` را اجرا کنید. گزینهٔ `--public` پس از موفقیت بررسی محلی، درخواست HEAD عمومی را از طریق Globalping در حداکثر ۸۰ کشور پیگیری می‌کند. این اندازه‌گیری عمومی است. شبیه‌سازی نام خزنده تأیید نمایه‌شدن نیست.

کش HTML لندینگ ۶۰ ثانیه، راهنمای خزنده و نقشهٔ سایت یک ساعت و دارایی‌های هش‌دار یک سال است. اطلاعات API ذخیره نمی‌شود. CDN خارجی، خرید فضای جدید یا پاک‌سازی خودکار volumeهای Docker در این روش وجود ندارد. قبل از پاک کردن تصویرهای بدون استفاده، نسخهٔ بازگشت را مشخص کنید.

## ربات، کانال و بازیابی

در فایل خصوصی `/etc/boomelk/notify.env` توکن، شناسهٔ کانال خصوصی، شناسهٔ مالک و شناسه‌های عددی مجاز را مطابق نمونه بگذارید. ربات باید مدیر با اجازهٔ ارسال باشد و کانال فقط شامل افراد مجاز و خود ربات باشد. لینک دعوت عمومی نسازید. ربات باید اختصاصی باشد. در صورت وجود وب‌هوک، ابتدا علت را بررسی کنید. روش زیر فقط مجوزها را می‌خواند.

```sh
sudo systemctl start boomelk-notify@check.service
sudo journalctl -u boomelk-notify@check.service -n 3
```

برای منو `TELEGRAM_MENU_ENABLED=1` و سپس `sudo systemctl enable --now boomelk-menu.service` را اجرا کنید. بررسی ناموفق پیش از شروع هر پنج دقیقه تکرار می‌شود. در گفت‌وگوی خصوصی `/start`، `/menu` یا `/status` را امتحان کنید. پاسخ به افراد خارج از فهرست، گروه، فرمان اجرایی یا درخواست فایل داده نمی‌شود. اگر اتصال برقرار نشد، قبل از بررسی کلید، HTTPS خروجی به api.telegram.org را بدون ارسال توکن آزمایش کنید.

برای گزارش، `TELEGRAM_REPORT_ENABLED=1` و `boomelk-report.timer` را تنها پس از مجوز مقصد فعال کنید. گزارش ساعت ۸:۱۰ و ۲۰:۱۰ تهران و هشدار هنگام تغییر وضعیت ارسال می‌شود. پیام‌ها حاوی اطلاعات فنی هستند.

برای بکاپ پایگاه، پس از نصب PostgreSQL و آزمون بازیابی، در `/etc/boomelk/channel.env` یک کلید مستقل ۳۲ بایتی هگز با نام `CHANNEL_BACKUP_KEY` و گزینهٔ `CHANNEL_EXPORT_ENABLED=1` قرار دهید. نسخهٔ دوم کلید را بیرون از سرور نگه دارید. برای تمرین بدون ارسال، `TELEGRAM_BACKUP_ENABLED=0` بماند و `sudo systemctl start boomelk-channel.service` اجرا شود. پس از مجوز ارسال، `TELEGRAM_BACKUP_ENABLED=1` و `sudo systemctl enable --now boomelk-channel.timer` زمان‌بندی ۸ و ۲۰ تهران را فعال می‌کند. زمان‌بند پایدار پس از خاموشی ممکن است نوبت عقب‌افتاده را فوری اجرا کند.

نسخهٔ کانال شامل داده‌های حساس حساب و پرداخت است. pg_dump فشرده، بدون large object و بدون محتوای جداول photo_blobs و support_files تهیه می‌شود. خروجی رمزگذاری‌شده و صحت‌سنجی‌شده جای نسخهٔ قبل را می‌گیرد. سقف هر ارسال ۴۸ میلیون بایت است. شکست یا عبور از سقف باید رسیدگی شود. فایل موقت و نسخهٔ قبلی هنگام تولید به کمی فضای بیشتر نیاز دارند. کلید رمزگشایی به سرویس ربات داده نمی‌شود. پشتیبان مستقل پایگاه و فایل‌ها طبق [راهنمای لیارا](DEPLOY.md) جداگانه حفظ شود. پیام‌رسان تنها مقصد بازیابی نباشد.

پس از تطبیق SHA-256 فایل دریافت‌شده، روی ماشین امن با کلید خارج از سرور و پایگاه خالی جداگانه، بازیابی را تمرین کنید. نام و نشانی پایگاه بازیابی را قبل از اجرا بررسی کنید. فایل خروجی نباید از قبل وجود داشته باشد.

```sh
umask 077
node --env-file=/path/to/private/channel.env /path/to/backup.mjs restore-channel archive.dump.enc recovery.dump
pg_restore --exit-on-error --no-owner --no-acl --dbname=isolated_restore recovery.dump
```

برای توقف ارسال، ابتدا هر دو گزینهٔ گزارش و ارسال بکاپ را صفر کنید و زمان‌بندهای مربوط را متوقف کنید. منوی مستقل با `sudo systemctl disable --now boomelk-menu.service` متوقف می‌شود. توقف ربات نباید پایش محلی، پشتیبان اصلی یا API را متوقف کند.
