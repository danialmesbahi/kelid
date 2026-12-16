import { existsSync, lstatSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { extract } from './archive';
import { channelCopy, channelPurpose, daily, keyId, pullDatabase, restoreDatabase } from './database';
import { restoreMedia, weekly } from './media';
import { LiaraStore } from './store';

async function main() {
  process.umask(0o077);
  const [command, ...args] = process.argv.slice(2);
  if (command === 'channel' || command === 'restore-channel') {
    const secret = process.env.CHANNEL_BACKUP_KEY ?? '';
    if (!/^[a-f0-9]{64}$/.test(secret) || secret === process.env.BACKUP_KEY) throw new Error();
    const key = Buffer.from(secret, 'hex');
    if (command === 'restore-channel' && args.length === 2) return extract(resolve(args[0]!), resolve(args[1]!), key, channelPurpose);
    if (command !== 'channel' || args.length || process.env.CHANNEL_EXPORT_ENABLED !== '1' || existsSync('PREVIEW_ONLY')) throw new Error();
    return channelCopy(process.cwd(), key);
  }
  if (!['daily', 'pull', 'restore-db', 'restore-media', 'check'].includes(command ?? '')) throw new Error();
  if (command === 'daily' && (existsSync('PREVIEW_ONLY') || process.env.BACKUP_ENABLED !== '1')) throw new Error();
  const env = command === 'daily' ? process.env : readSettings();
  if (!/^[a-f0-9]{64}$/.test(env.BACKUP_KEY ?? '')) throw new Error();
  const key = Buffer.from(env.BACKUP_KEY!, 'hex');
  const dir = resolve('archives', keyId(key));
  if (command === 'restore-db' || command === 'restore-media') {
    if (args.length !== 2) throw new Error();
    const restore = command === 'restore-db' ? restoreDatabase : restoreMedia;
    await restore(dir, key, args[0]!, resolve(args[1]!));
    return;
  }
  const store = new LiaraStore(
    {
      endpoint: env.S3_ENDPOINT ?? '',
      bucket: env.S3_BUCKET ?? '',
      region: env.S3_REGION ?? '',
      accessKeyId: env.S3_ACCESS_KEY_ID ?? '',
      secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? '',
    },
    command !== 'daily',
  );
  if (command === 'check') return;
  const now = new Date();
  if (command === 'daily') {
    await daily(store, key, now);
    return;
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  // توقف پشتیبان‌گیری دیتابیس مانع نجات عکس‌ها نمی‌شود.
  const results = await Promise.allSettled([pullDatabase(store, key, dir, now), weekly(store, key, dir, now)]);
  for (const [i, result] of results.entries()) {
    if (result.status === 'rejected') {
      console.error(i === 0 ? 'دریافت پشتیبان پایگاه داده ناموفق بود.' : 'پشتیبان‌گیری از فایل‌ها ناموفق بود.');
      process.exitCode = 1;
    }
  }
}

function readSettings() {
  const file = '.env.backup-mac';
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.mode & 0o077) throw new Error();
  return parseEnv(readFileSync(file, 'utf8'));
}

main()
  .then(() => {
    if (!process.exitCode) console.log(new Date().toISOString(), 'عملیات بوملک با موفقیت انجام شد.');
  })
  .catch(() => {
    console.error(new Date().toISOString(), 'عملیات ناموفق بود. فرمان، دسترسی‌ها، فضای خالی و تنظیمات خصوصی پشتیبان را بررسی کنید.');
    process.exitCode = 1;
  });
