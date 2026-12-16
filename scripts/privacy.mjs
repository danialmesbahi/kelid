import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { pathToFileURL } from 'node:url';

export function privateFile(path) {
  return /(^|\/)(?:\.env(?:$|\.)|\.ssh\/|\.aws\/|\.DS_Store$|node_modules\/|archives\/|dist(?:-electron|-e2e)?\/|release\/|id_(?:rsa|ed25519)$|credentials\.json$)|\.(?:env|key|pem|pfx|p12|p8|jks|keystore|mobileprovision|db(?:-wal|-shm)?|sqlite\d?|dump|enc|partial|bak|log|ipa|apk|exe)$/i.test(
    path,
  );
}

function secrets() {
  const values = new Set();
  for (const dir of ['.', 'apps/server', 'apps/site', 'apps/mobile', 'apps/admin', 'apps/web']) {
    for (const name of readdirSync(dir).filter((n) => /^\.env(?:$|\.)/.test(n) && n !== '.env.example')) {
      const file = resolve(dir, name);
      if (!lstatSync(file).isFile()) throw new Error('فایل تنظیمات محلی نباید پیوند باشد.');
      const env = parseEnv(readFileSync(file, 'utf8'));
      for (const [k, v] of Object.entries(env)) {
        if (!v) continue;
        if (/(?:API_KEY|PRIVATE_KEY|SIGNING_KEY|TOKEN|PASSWORD|SECRET|ACCESS_KEY(?:_ID)?|MERCHANT_ID|BACKUP_KEY)$/.test(k) && v.length >= 12) values.add(v);
        if (k.endsWith('DATABASE_URL') && URL.canParse(v)) {
          const password = new URL(v).password;
          if (password.length >= 12) values.add(password);
        }
      }
    }
  }
  return [...values].map((s) => Buffer.from(s));
}

export function inspect(path, data, values) {
  const signature =
    /-----BEGIN (?:OPENSSH |RSA |EC |ENCRYPTED )?PRIVATE KEY-----|\b(?:AKIA[A-Z\d]{16}|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_\w{60,}|AIza[\w-]{35}|sk-(?:proj-|ant-)?[a-zA-Z0-9_-]{30,}|xox[baprs]-[A-Za-z0-9-]{15,})/;
  const text = data.subarray(0, 4096).includes(0) ? '' : data.toString('utf8');
  const assignment =
    /^\s*(?:#\s*)?(?:[A-Z\d_]*_API_KEY|BOOMELK_RELEASE_SIGNING_KEY|GITHUB_READ_TOKEN|TELEGRAM_BOT_TOKEN|CHANNEL_BACKUP_KEY|BACKUP_KEY|LICENSE_PRIVATE_KEY|JWT_SECRET|S3_SECRET_ACCESS_KEY|S3_ACCESS_KEY_ID|AVANEGAR_TOKEN|ZARINPAL_MERCHANT_ID)=[ \t]*["']?[\w+/.-]{12,}/m;
  if (values.some((s) => data.includes(s)) || signature.test(text) || assignment.test(text)) throw new Error('احتمال وجود کلید خصوصی در ' + path);
}

// فایل‌های مرحله‌بندی‌شده را مستقیماً از گیت بخوان، حتی اگر بعداً روی دیسک تغییر کرده باشند.
export function checkGit() {
  const values = secrets();
  const git = (args, input) => execFileSync('git', args, { input, maxBuffer: 128 * 1024 * 1024 });
  const entries = git(['ls-files', '--stage', '-z'])
    .toString()
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const i = line.indexOf('\t');
      const [mode, id, stage] = line.slice(0, i).split(' ');
      const path = line.slice(i + 1);
      if (stage !== '0' || !/^100(644|755)$/.test(mode) || (path !== '.env.example' && privateFile(path))) throw new Error('فایل غیرمجاز در گیت ' + path);
      return { path, id };
    });
  const result = git(['cat-file', '--batch'], entries.map((e) => e.id + '\n').join(''));
  let offset = 0;
  for (const entry of entries) {
    const end = result.indexOf(10, offset);
    const [id, type, size] = result.toString('ascii', offset, end).split(' ');
    if (end < 0 || id !== entry.id || type !== 'blob' || !/^\d+$/.test(size)) throw new Error('بررسی گیت کامل نشد.');
    offset = end + 1;
    inspect(entry.path, result.subarray(offset, offset + Number(size)), values);
    offset += Number(size) + 1;
  }
}

export function checkFiles(dir) {
  const values = secrets();
  for (const item of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const file = resolve(item.parentPath, item.name);
    if (item.isSymbolicLink() || (privateFile(item.name) && file !== resolve(dir, 'client.env'))) throw new Error('فایل خصوصی در بستهٔ انتشار');
    if (item.isFile()) inspect(item.name, readFileSync(file), values);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    checkGit();
    console.log('فایل‌های گیت بررسی شدند.');
  } catch (error) {
    console.error(error.code || error.status ? 'بررسی فایل‌های گیت متوقف شد.' : error.message);
    process.exitCode = 1;
  }
}
