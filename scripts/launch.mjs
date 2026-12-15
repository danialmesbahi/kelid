import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { initialSettings, launchSettings, nginxConfig } from '../apps/server/dist/launch.js';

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
  if (!preview && command !== 'build' && command !== 'check') throw new Error('npm run launch -- init DOMAIN | check | preview | build');
  if (!preview && statSync(file).mode & 0o077) throw new Error('دسترسی فایل .env.launch باید ۶۰۰ باشد.');
  const env = preview
    ? {
        ...parseEnv(initialSettings('boomelk.example')),
        KAVENEGAR_API_KEY: 'preview',
        KAVENEGAR_TEMPLATE: 'preview',
        AVANEGAR_TOKEN: 'preview',
        S3_ENDPOINT: 'https://storage.example',
        S3_BUCKET: 'preview',
        S3_REGION: 'preview',
        S3_ACCESS_KEY_ID: 'preview',
        S3_SECRET_ACCESS_KEY: 'preview',
        ZARINPAL_MERCHANT_ID: '00000000-0000-0000-0000-000000000000',
      }
    : parseEnv(read(file));
  const settings = launchSettings(env);
  if (
    !preview &&
    (settings.domain.endsWith('.example') || env.ZARINPAL_MERCHANT_ID === '00000000-0000-0000-0000-000000000000' || Object.values(env).includes('preview'))
  )
    throw new Error('برای انتشار، دامنه و اطلاعات واقعی لازم است.');
  console.log('تنظیمات محلی معتبر است. اعتبار سرویس‌های بیرونی جداگانه بررسی می‌شود.');
  if (command === 'check') return;

  mkdirSync('release', { recursive: true });
  const dir = mkdtempSync(resolve('release', 'building-'));
  const out = (name) => resolve(dir, name);
  const write = (name, text) => writeFileSync(out(name), text, { flag: 'wx' });
  if (preview) write('PREVIEW_ONLY', 'فقط برای آزمایش محلی. کلید و دامنهٔ واقعی ندارد.\n');
  const childEnv = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, ...settings.vite };
  for (const [workspace, target] of [
    ['web', 'web'],
    ['admin', 'admin'],
    ['site', 'site'],
  ]) {
    const args = ['run', 'build', '-w', '@kelid/' + workspace, '--', '--outDir', out(target)];
    if (workspace === 'site') args.push('--mode', preview ? 'preview-launch' : 'web-launch');
    execFileSync(process.execPath, [process.env.npm_execpath, ...args], { env: childEnv, stdio: 'inherit' });
    // فایل‌های محلی سیستم‌عامل و تنظیمات خصوصی نباید از پوشهٔ عمومی منتشر شوند.
    for (const item of readdirSync(out(target), { recursive: true, withFileTypes: true })) {
      if (item.name === '.DS_Store' && item.isFile()) unlinkSync(resolve(item.parentPath, item.name));
      else if (item.isSymbolicLink() || item.name.startsWith('.') || /\.(pem|key|db|sqlite|p12|env)$/i.test(item.name))
        throw new Error('فایل غیرعمومی در خروجی ' + target + ' پیدا شد. پوشهٔ public را بررسی کنید.');
    }
  }
  if (read(out('site/index.html')).includes(' download>')) throw new Error('پیوند نصب‌کننده در نسخهٔ وب باقی مانده است.');
  mkdirSync(out('apps/server/dist/admin'), { recursive: true });
  for (const name of ['package.json', 'package-lock.json', 'apps/server/package.json', 'apps/server/dist/main.js', 'apps/server/dist/admin/cli.js'])
    copyFileSync(name, out(name));
  for (const name of ['boomelk.service', 'bootstrap.sql', 'backup.sh', 'boomelk-backup.service', 'boomelk-backup.timer', 'smoke.mjs'])
    copyFileSync('deploy/' + name, out(name));
  write('boomelk.conf', nginxConfig(read('deploy/nginx.conf.template'), settings.domain, read(out('web/index.html')), read(out('admin/index.html'))));
  write(
    'client.env',
    Object.entries(settings.vite)
      .map(([key, value]) => key + '=' + value)
      .join('\n') + '\n',
  );
  const ready = resolve('release', (preview ? 'preview-' : 'server-') + dir.slice(-6));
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
