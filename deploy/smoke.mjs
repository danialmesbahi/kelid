import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const config = parseEnv(readFileSync(new URL('./client.env', import.meta.url), 'utf8'));
const { VITE_SITE_URL: site, VITE_SITE_APP_URL: app, VITE_KELID_API_URL: api } = config;
const admin = site.replace('https://', 'https://admin.');
async function check(url, options = {}) {
  const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(url + ' HTTP ' + response.status);
  return response;
}
for (const url of [site, app, admin]) {
  if (!(await (await check(url)).text()).includes('بوملک')) throw new Error('صفحهٔ ناشناخته ' + url);
}
for (const [origin, route] of [[app, '/clients/new'], [admin, '/tickets/test/test']]) {
  const nested = await check(origin + route);
  if (nested.headers.get('referrer-policy') !== 'no-referrer' || !(await nested.text()).includes('src="/assets/'))
    throw new Error('مسیر مستقیم یا تنظیمات میزبان درست نیست ' + origin);
  for (const path of ['/assets/missing.js', '/api/health']) {
    const response = await fetch(origin + path, { redirect: 'error', signal: AbortSignal.timeout(15000) });
    if (response.status !== 404) throw new Error('پاسخ نامعتبر برای ' + origin + path);
  }
}
if ((await (await check(api + '/health')).json()).status !== 'ok') throw new Error('دیتابیس آماده نیست');
const plans = await check(api + '/plans', { headers: { origin: site } });
if (plans.headers.get('access-control-allow-origin') !== '*' || !(await plans.json()).plans?.length) throw new Error('قیمت‌های سایت در دسترس نیستند.');
for (const origin of [app, admin, 'null']) {
  const response = await check(api + '/health', { headers: { origin } });
  if (response.headers.get('access-control-allow-origin') !== origin) throw new Error('مبدأ نامعتبر ' + origin);
}
const headers = ['authorization', 'content-type', 'x-video-mime', 'x-thumb-length'];
const video = await check(api + '/sync/videos/test', {
  method: 'OPTIONS',
  headers: { origin: app, 'access-control-request-method': 'POST', 'access-control-request-headers': headers.join(',') },
});
const allowed = video.headers.get('access-control-allow-headers')?.toLowerCase().split(/,\s*/);
if (!headers.every((h) => allowed?.includes(h))) throw new Error('مجوز مرورگر برای ارسال ویدیو کامل نیست.');
console.log('سایت، برنامه، پنل، دیتابیس و مجوزهای مرورگر در دسترس‌اند.');
