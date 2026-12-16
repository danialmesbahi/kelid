import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { initialSettings, launchSettings, nginxConfig, publicSettings } from '../apps/server/dist/launch.js';
import releaseConfig from './releaseConfig.cjs';
import { checkFiles, checkGit, privateFile } from './privacy.mjs';

const [command, domain] = process.argv.slice(2);
const file = '.env.launch';
const read = (name) => readFileSync(name, 'utf8');

function run() {
  if (command === 'init' && domain) {
    writeFileSync(file, initialSettings(domain), { flag: 'wx', mode: 0o600 });
    console.log('فایل خصوصی .env.launch ساخته شد. مقادیر خالی را طبق docs/DEPLOY.md تکمیل کنید.');
    return;
  }
  const preview = command === 'preview';
  const ci = command === 'ci';
  if (!ci && !preview && command !== 'build' && command !== 'check') throw new Error('npm run launch -- init DOMAIN | check | preview | build | ci');
  checkGit();
  if (!preview && !ci && (!lstatSync(file).isFile() || lstatSync(file).mode & 0o077)) throw new Error('دسترسی فایل .env.launch باید ۶۰۰ باشد.');
  const env = ci ? {} : preview
    ? {
        ...parseEnv(initialSettings('boomelk.example')),
        FARAZ_API_KEY: 'preview',
        FARAZ_PATTERN_CODE: 'preview',
        AVANEGAR_TOKEN: 'preview',
        S3_ENDPOINT: 'https://storage.example',
        S3_BUCKET: 'preview',
        S3_REGION: 'preview',
        S3_ACCESS_KEY_ID: 'preview',
        S3_SECRET_ACCESS_KEY: 'preview',
      }
    : parseEnv(read(file));
  const settings = ci ? publicSettings(process.env.BOOMELK_DOMAIN || '', process.env.BOOMELK_LICENSE_PUBLIC_KEY || '', process.env.BOOMELK_LOCAL_MAP || '0') : launchSettings(env);
  if (
    !preview &&
    (/\.(example|invalid|test|localhost)$/.test(settings.domain) || env.ZARINPAL_MERCHANT_ID === '00000000-0000-0000-0000-000000000000' || Object.values(env).includes('preview'))
  )
    throw new Error('برای انتشار، دامنه و اطلاعات واقعی لازم است.');
  for (const target of ['web', 'admin', 'site']) releaseConfig.client(target, settings.vite, preview ? 'preview-launch' : 'production');
  console.log('تنظیمات محلی معتبر است. اعتبار سرویس‌های بیرونی جداگانه بررسی می‌شود.');
  if (command === 'check') return;

  mkdirSync('release', { recursive: true });
  const dir = mkdtempSync(resolve('release', 'building-'));
  const out = (name) => resolve(dir, name);
  const write = (name, text) => writeFileSync(out(name), text, { flag: 'wx' });
  write('schema.sha256', createHash('sha256').update(read('apps/server/src/migrations.ts').replaceAll('\r\n', '\n')).digest('hex') + '\n');
  if (preview) write('PREVIEW_ONLY', 'فقط برای آزمایش محلی. کلید و دامنهٔ واقعی ندارد.\n');
  const childEnv = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, ...settings.vite };
  for (const [workspace, target] of [
    ['web', 'web'],
    ['admin', 'admin'],
    ['site', 'site'],
  ]) {
    const args = ['run', 'build', '-w', '@kelid/' + workspace, '--', '--outDir', out(target)];
    if (preview || workspace === 'site') args.push('--mode', preview ? 'preview-launch' : 'web-launch');
    execFileSync(process.execPath, [process.env.npm_execpath, ...args], { env: childEnv, stdio: 'inherit' });
    // فایل‌های محلی سیستم‌عامل و تنظیمات خصوصی نباید از پوشهٔ عمومی منتشر شوند.
    for (const item of readdirSync(out(target), { recursive: true, withFileTypes: true })) {
      if (item.name === '.DS_Store' && item.isFile()) unlinkSync(resolve(item.parentPath, item.name));
      else if (item.isSymbolicLink() || item.name.startsWith('.') || privateFile(item.name))
        throw new Error('فایل غیرعمومی در خروجی ' + target + ' پیدا شد. پوشهٔ public را بررسی کنید.');
    }
  }
  const links = releaseConfig.desktopDownloads(preview ? 'preview-launch' : 'web-launch', JSON.parse(read('apps/site/build/desktop-downloads.json')));
  const html = read(out('site/index.html'));
  const downloads = [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>/gi)]
    .filter(([tag, href]) => /\sdownload\b/i.test(tag) || /\.(exe|dmg)\b/i.test(href))
    .map(([, href]) => href);
  const expected = Object.values(links).filter(Boolean);
  if (downloads.some((url) => !expected.includes(url)) || expected.some((url) => !downloads.includes(url))) {
    throw new Error('نشانی دریافت فایل با گزارش تایید نسخه دسکتاپ سازگار نیست.');
  }
  mkdirSync(out('apps/server/dist/admin'), { recursive: true });
  mkdirSync(out('apps/server/dist/backup'), { recursive: true });
  for (const name of ['package.json', 'package-lock.json', 'apps/server/package.json', 'apps/server/dist/main.js', 'apps/server/dist/admin/cli.js', 'apps/server/dist/backup/cli.js'])
    copyFileSync(name, out(name));
  for (const name of ['delivery.py', 'nginx.conf.template', 'boomelk@.service', 'boomelk-delivery.service', 'boomelk-delivery.timer', 'boomelk.service', 'bootstrap.sql', 'backup.sh', 'boomelk-backup.service', 'boomelk-backup.timer', 'boomelk-liara.service', 'boomelk-liara.timer', 'smoke.mjs'])
    copyFileSync('deploy/' + name, out(name));
  write('boomelk.conf', nginxConfig(read('deploy/nginx.conf.template'), settings.domain, read(out('web/index.html')), read(out('admin/index.html'))));
  write(
    'client.env',
    Object.entries(settings.vite)
      .map(([key, value]) => key + '=' + value)
      .join('\n') + '\n',
  );
  checkFiles(dir);
  // دادهٔ نمونه و کدهای محلی حتی اگر فراخوانی نشوند نباید در خروجی بمانند.
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:js|html)$/.test(entry.name)) continue;
    const source = read(resolve(entry.parentPath, entry.name));
    if (/kelid\.(?:admin\.)?demo\.|l-027|l-052|مالک نمونه|devCode|dev-pay|sandbox\.zarinpal\.com|Boomelk-preview\.apk|VITE_E2E_OTP|\[dev sms\]/.test(source))
      throw new Error('کد یا دادهٔ نمایشی در بستهٔ انتشار پیدا شد.');
  }
  const ready = resolve('release', ci ? 'ci-build' : (preview ? 'preview-' : 'server-') + dir.slice(-6));
  renameSync(dir, ready);
  console.log(preview ? 'بستهٔ تمرینی' : 'بستهٔ انتشار', ready);
}

try {
  run();
} catch (error) {
  console.error(
    error.code === 'EEXIST'
      ? 'فایل از قبل وجود دارد و تغییر نکرد.'
      : error.code === 'ENOENT' && error.path === file
        ? 'ابتدا npm run launch -- init DOMAIN را اجرا کنید.'
        : error.message,
  );
  process.exitCode = 1;
}
