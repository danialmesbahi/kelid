import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, constants, existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';

process.umask(0o077);
const mac = '.env.backup-mac';
const server = '.env.backup-server';
const cli = resolve('apps/server/dist/backup/cli.js');
const root = join(homedir(), 'Library', 'Application Support', 'BoomelkBackups');
const label = 'ir.boomelk.backup';
const file = join(homedir(), 'Library', 'LaunchAgents', label + '.plist');
const xml = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const write = (path, data) => writeFileSync(path, data, { mode: 0o600, flag: 'wx' });
const read = (path) => {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.mode & 0o077) throw new Error('فایل تنظیمات باید خصوصی باشد.');
  return parseEnv(readFileSync(path, 'utf8'));
};

function setup() {
  const command = process.argv[2];
  if (command === 'prepare') {
    const bucket = process.argv[3] ?? '';
    if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) throw new Error('نام باکت خصوصی را بدهید.');
    if ([mac, server].some(existsSync)) throw new Error('فایل تنظیمات موجود است. کلید تغییر نکرد.');
    const config = [
      'S3_ENDPOINT=https://storage.iran.liara.site',
      'S3_REGION=default',
      'S3_BUCKET=' + bucket,
      'S3_ACCESS_KEY_ID=',
      'S3_SECRET_ACCESS_KEY=',
      'BACKUP_KEY=' + randomBytes(32).toString('hex'),
      '',
    ].join('\n');
    write(mac, '# کلید فقط خواندنی باکت برای مک\n' + config);
    write(server, '# کلید جداگانهٔ باکت برای سرویس بکاپ\nBACKUP_ENABLED=0\n' + config);
    console.log('فایل‌های خصوصی بکاپ آماده شدند. هیچ سرویسی فعال نشد.');
    return;
  }
  if (command !== 'install-mac' && command !== 'check') throw new Error('node scripts/backup.mjs prepare | check | install-mac');
  const a = read(mac),
    b = read(server);
  if (!/^[a-f0-9]{64}$/.test(a.BACKUP_KEY ?? '') || ['BACKUP_KEY', 'S3_BUCKET', 'S3_REGION', 'S3_ENDPOINT'].some((k) => !a[k] || a[k] !== b[k]))
    throw new Error('تنظیمات مک و سرور هماهنگ نیست.');
  if (!a.S3_ACCESS_KEY_ID || !a.S3_SECRET_ACCESS_KEY || !b.S3_ACCESS_KEY_ID || !b.S3_SECRET_ACCESS_KEY || a.S3_ACCESS_KEY_ID === b.S3_ACCESS_KEY_ID)
    throw new Error('دو دسترسی مجزای باکت لازم است. برای مک فقط خواندن را فعال کنید.');
  execFileSync(process.execPath, [cli, 'check'], { stdio: 'inherit' });
  if (command === 'check') return;
  if (process.platform !== 'darwin' || existsSync(file) || existsSync(root)) throw new Error('نصب مک فقط روی مسیر تازه مجاز است.');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  copyFileSync(cli, join(root, 'backup.mjs'), constants.COPYFILE_EXCL);
  copyFileSync(mac, join(root, mac), constants.COPYFILE_EXCL);
  mkdirSync(join(homedir(), 'Library', 'LaunchAgents'), { recursive: true });
  // فایل LaunchAgent فقط مسیرها را نگه می‌دارد.
  write(
    file,
    `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>WorkingDirectory</key><string>${xml(root)}</string>
<key>ProgramArguments</key><array><string>${xml(process.execPath)}</string><string>backup.mjs</string><string>pull</string></array>
<key>RunAtLoad</key><true/>
<key>StartInterval</key><integer>21600</integer>
<key>StartCalendarInterval</key><dict><key>Hour</key><integer>9</integer><key>Minute</key><integer>30</integer></dict>
<key>StandardOutPath</key><string>${xml(root)}/backup.log</string>
<key>StandardErrorPath</key><string>${xml(root)}/errors.log</string>
</dict></plist>\n`,
  );
  execFileSync('/usr/bin/plutil', ['-lint', file], { stdio: 'inherit' });
  execFileSync('/bin/launchctl', ['bootstrap', 'gui/' + process.getuid(), file], { stdio: 'inherit' });
}
try {
  setup();
} catch (error) {
  console.error(error.code || error.status ? 'عملیات بکاپ تکمیل نشد. وضعیت فایل‌ها و دسترسی را بررسی کنید.' : error.message);
  process.exitCode = 1;
}
