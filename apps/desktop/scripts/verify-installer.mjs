// روی سیستم مقصد اجرا شود. فقط گزارش عمومی بازبینی تولید می‌کند و چیزی نمی‌فرستد.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

const { version } = JSON.parse(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8'));
const file = resolve(process.argv[2] || '.');
const run = (binary, args) => execFileSync(binary, args, { encoding: 'utf8', env: { ...process.env, INSTALLER: file } }).trim();
async function digest() {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

function check() {
  if (process.platform === 'win32' && basename(file) === 'Boomelk-Setup-' + version + '.exe') {
    const result = run('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      "$sig = Get-AuthenticodeSignature -LiteralPath $env:INSTALLER; if ($sig.Status -ne 'Valid') {exit 1}; $sig.SignerCertificate.Thumbprint",
    ]);
    if (!/^[0-9A-F]{40}$/i.test(result)) throw new Error('Invalid publisher');
    console.error('اثر انگشت گواهی ناشر را با گواهی بوملک تطبیق دهید', result);
    return { verification: 'Authenticode' };
  }
  if (process.platform === 'darwin' && basename(file) === 'Boomelk-' + version + '-universal.dmg') {
    run('/usr/bin/codesign', ['--verify', '--strict', '-R=anchor apple generic and certificate leaf[field.1.2.840.113635.100.6.1.13] exists', file]);
    run('/usr/bin/codesign', ['--display', '--verbose=2', file]);
    run('/usr/bin/xcrun', ['stapler', 'validate', file]);
    run('/usr/sbin/spctl', ['--assess', '--type', 'open', '--context', 'context:primary-signature', file]);
    return { verification: 'Developer ID + notarization' };
  }
  throw new Error('Wrong platform or filename');
}

try {
  const sha256 = await digest();
  const report = check();
  if ((await digest()) !== sha256) throw new Error('File changed');
  console.log(JSON.stringify({ version, ...report, sha256 }));
} catch {
  console.error('گزارش صادر نشد. سیستم عامل، نام فایل و امضای بسته نهایی را بررسی کنید.');
  process.exitCode = 1;
}
