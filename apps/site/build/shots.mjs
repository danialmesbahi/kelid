/* global process, URL, Image, document, Buffer, console -- اسکریپت Node که بخشی از آن در مرورگر اجرا می‌شود */
// عکس واقعی برنامه برای سایت: برنامهٔ وب در حال اجرا (npm run dev) را با دادهٔ نمونه باز می‌کند
// و از صفحه‌ها در اندازهٔ دسکتاپ و گوشی عکس WebP می‌گیرد تا پیش‌نمایش سایت همیشه همان طراحی امروز برنامه باشد.
// اجرا پیش از هر انتشار سایت: npm run shots -w @kelid/site   (نشانی دیگر: KELID_APP_URL=…)
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = process.env.KELID_APP_URL ?? 'http://localhost:5173';
const out = fileURLToPath(new URL('../public/art/', import.meta.url));

// با همین نسبتِ قاب سایت، ردیف آخر تقویم هم بالای نوار پایین گوشی جا می‌شود.
const step = { width: 476, height: 620, scale: 2, widths: [860] };
const SHOTS = [
  { name: 'app-desktop', width: 1280, height: 800, scale: 2, tab: 'فایل‌ها', widths: [1280, 2560] },
  // نوار وضعیت آیفون در خود قاب سایت کشیده می‌شود؛ عکس گوشی از زیر آن شروع می‌شود.
  { name: 'app-phone', width: 390, height: 797, scale: 2, tab: 'فایل‌ها', widths: [780] },
  { ...step, name: 'step-add', clicks: ['ثبت فایل جدید'], ready: '#vf-listing' },
  { ...step, name: 'step-clients', tab: 'مشتری‌ها' },
  { ...step, name: 'step-calendar', clicks: ['بخش‌ها', 'تقویم'], ready: '.cal-days' },
  { ...step, name: 'step-deals', clicks: ['بخش‌ها', 'قراردادها'], ready: '.dl-tabs' },
];

const browser = await chromium.launch({ channel: 'chrome' });
for (const s of SHOTS) {
  const ctx = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.scale, colorScheme: 'light', reducedMotion: 'reduce', locale: 'fa-IR', timezoneId: 'Asia/Tehran' });
  const page = await ctx.newPage();
  if (s.name === 'app-phone') {
    // نوار خانه را قاب آیفون روی عکس می‌کشد؛ مثل خود گوشی برای آن جا بگذاریم.
    const session = await ctx.newCDPSession(page);
    await session.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom: 34 } });
  }
  await page.goto(app, { waitUntil: 'networkidle' });
  // اولین بار: آشنایی را رد می‌کنیم تا دادهٔ نمونه بماند.
  const later = page.getByText('بعداً').first();
  if (await later.count()) await later.click();
  if (s.tab) await page.getByRole('navigation', { name: 'منوی اصلی' }).getByRole('link', { name: s.tab }).click();
  // تقویم و قراردادها از «بخش‌ها» باز می‌شوند و ثبت فایل از نوار بالای گوشی.
  for (const name of s.clicks ?? []) {
    await page.getByRole('link', { name, exact: true }).click();
  }
  // تا پایان جابه‌جایی، ممکن است هنوز تصویر صفحهٔ قبلی روی فرم یا تقویم باشد.
  const ready = s.tab ? page.getByRole('heading', { name: s.tab, exact: true }) : page.locator(s.ready);
  await ready.waitFor();
  await page.evaluate(async () => {
    await document.activeViewTransition?.finished;
    await document.fonts.ready;
  });
  if (s.name === 'step-add') {
    await ready.fill('آپارتمان فروشی در ونک، خیابان ملاصدرا، ۱۰۵ متر، دو خواب، طبقه هشتم، ۲۴ میلیارد تومان');
    await ready.blur();
  }
  await page.mouse.move(0, 0);
  const png = (await page.screenshot({ animations: 'disabled' })).toString('base64');
  for (const w of s.widths) {
    // تبدیل به WebP با خود مرورگر؛ وابستگی تازه‌ای لازم نیست.
    const webp = await page.evaluate(
      async ({ png, w }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${png}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = w;
        c.height = Math.round((img.height * w) / img.width);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        return c.toDataURL('image/webp', 0.86).split(',')[1];
      },
      { png, w },
    );
    writeFileSync(`${out}${s.name}-${w}.webp`, Buffer.from(webp, 'base64'));
    console.log(`${s.name}-${w}.webp`);
  }
  await ctx.close();
}
await browser.close();
