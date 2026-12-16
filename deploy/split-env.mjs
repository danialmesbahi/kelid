import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { resolve } from 'node:path';

// تنظیمات مستقل؛ متغیر تازه نباید خودکار به سرویس صوت برسد.
const [input, target] = process.argv.slice(2);
const stat = lstatSync(input);
if (!stat.isFile() || stat.mode & 0o077) throw Error('دسترسی فایل مبدا باید ۶۰۰ باشد.');
const env = parseEnv(readFileSync(input, 'utf8'));
const shared = ['DATABASE_URL', 'JWT_SECRET', 'CORS_ORIGINS', 'NODE_ENV', 'TRUST_PROXY'];
const audio = [
  'AI_PROVIDER',
  'AI_API_KEY',
  'AI_BASE_URL',
  'AI_MODEL',
  'AI_TRANSCRIBE_MODEL',
  'AI_EXTRACT_MODEL',
  'DIVAR_API_KEY',
  'STT_PROVIDER',
  'AVANEGAR_TOKEN',
  'AVANEGAR_URL',
];
const core = [
  'SMS_PROVIDER',
  'FARAZ_API_KEY',
  'FARAZ_PATTERN_CODE',
  'FARAZ_LINE_NUMBER',
  'KAVENEGAR_API_KEY',
  'KAVENEGAR_TEMPLATE',
  'S3_BUCKET',
  'S3_ENDPOINT',
  'S3_REGION',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
  'PUBLIC_URL',
  'PAYMENT_GATEWAY',
  'LICENSE_PRIVATE_KEY',
  'ZARINPAL_MERCHANT_ID',
  'ZARINPAL_SANDBOX',
  'LOG_LEVEL',
];
if (env.NODE_ENV !== 'production' || shared.some((k) => !env[k])) throw Error('تنظیمات مشترک کامل نیست.');
for (const [file, keys] of [
  ['ai.env', audio],
  ['core.env', core],
]) {
  const settings = [...shared, ...keys]
    .filter((k) => env[k])
    .map((k) => {
      if (/[\s"'\\$#\x60]/.test(env[k])) throw Error('قالب نامعتبر ' + k);
      return k + '=' + env[k];
    });
  writeFileSync(resolve(target, file), settings.join('\n') + '\n', { mode: 0o600, flag: 'wx' });
}
