import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { chmod, mkdtemp, readdir, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { archiveName, prefix, type Entry, type Store } from './store';
import { digest, extract, fileHash, publish, seal, verify } from './archive';

// کلید جدید هرگز باعث پاک شدن نسخه‌های قبلی نمی‌شود.
export const keyId = (key: Buffer) => createHash('sha256').update(key).digest('hex').slice(0, 24);
export const folder = (key: Buffer) => prefix + keyId(key) + '/';
const nameOf = (entry: Entry) => entry.key.split('/').at(-1)!;
const dateOf = (name: string) => name.slice(0, 10);
const expected = (name: string) => name.slice(11, 75);
const purpose = (name: string) => 'database/' + dateOf(name);
const list = async (store: Store, key: Buffer) => {
  const path = folder(key);
  return (await store.list(path))
    .filter((e) => e.key.startsWith(path) && archiveName.test(e.key.slice(path.length)))
    .sort((a, b) => a.key.localeCompare(b.key));
};

function pg(command: string, args: string[]) {
  // رمز فضای ابری و کلید بکاپ نباید وارد محیط ابزارهای PostgreSQL شوند.
  execFileSync(command, args, {
    stdio: 'ignore',
    env: { PATH: process.env.PATH, PGHOST: process.env.PGHOST, PGPORT: process.env.PGPORT, PGUSER: process.env.PGUSER },
  });
}

export function dumpDatabase(file: string) {
  pg('pg_dump', ['--no-password', '--format=custom', '--file', file, 'kelid']);
  pg('pg_restore', ['--exit-on-error', '--file=/dev/null', file]);
}

// نسخهٔ مستقل کانال شامل فایل‌های باینری قدیمی یا پیوست‌های پشتیبانی نیست.
export const channelPurpose = 'boomelk/channel/database/v1';
export async function channelCopy(dir: string, key: Buffer) {
  const temp = await mkdtemp(join(tmpdir(), 'boomelk-channel-'));
  const encrypted = join(dir, 'database.enc.partial');
  try {
    const file = join(temp, 'channel.dump');
    pg('pg_dump', [
      '--no-password', '--format=custom', '--compress=6', '--no-blobs',
      '--exclude-table-data=public.photo_blobs', '--exclude-table-data=public.support_files',
      '--file', file, 'kelid',
    ]);
    if ((await stat(file)).size > 47_999_900) throw new Error('حجم نسخهٔ کانال بیش از سقف مجاز است.');
    pg('pg_restore', ['--exit-on-error', '--file=/dev/null', file]);
    await unlink(encrypted).catch((err) => { if (err.code !== 'ENOENT') throw err; });
    await seal(createReadStream(file), encrypted, key, channelPurpose);
    if ((await verify(encrypted, key, channelPurpose)) !== (await fileHash(file))) throw new Error();
    // فقط سرویس گزارش عضو گروه خواندنی این فایل است.
    await chmod(encrypted, 0o640);
    const hash = await fileHash(encrypted);
    await rename(encrypted, join(dir, 'database.enc'));
    const checksum = join(dir, 'database.sha256');
    await writeFile(checksum, hash, { mode: 0o600 });
    await chmod(checksum, 0o640);
  } finally {
    await rm(temp, { recursive: true, force: true });
    await rm(encrypted, { force: true });
  }
}

export async function daily(store: Store, key: Buffer, now: Date, dump = dumpDatabase) {
  const day = now.toISOString().slice(0, 10);
  const entries = await list(store, key);
  const today = entries.find((e) => dateOf(nameOf(e)) === day);
  if (entries.some((e) => dateOf(nameOf(e)) > day)) throw new Error('ساعت سرور را بررسی کنید');
  if (today) {
    if ((await digest(await store.read(today))) !== expected(nameOf(today))) throw new Error('نسخهٔ امروز خراب است');
  } else {
    const dir = await mkdtemp(join(tmpdir(), 'boomelk-db-'));
    try {
      const file = join(dir, 'kelid.dump');
      const encrypted = file + '.enc';
      dump(file);
      await seal(createReadStream(file), encrypted, key, purpose(day));
      if ((await verify(encrypted, key, purpose(day))) !== (await fileHash(file))) throw new Error('خطای اعتبارسنجی پایگاه داده');
      const hash = await fileHash(encrypted);
      const path = folder(key) + day + '-' + hash + '.dump.enc';
      await store.put(path, encrypted, hash);
      const saved = (await list(store, key)).find((e) => e.key === path);
      if (!saved || (await digest(await store.read(saved))) !== hash) throw new Error('نسخهٔ ارسال‌شده تأیید نشد');
      entries.push(saved);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  // هنگام شکست انتقال یا پر شدن باکت، هیچ نسخه‌ای برای آزادکردن فضا حذف نمی‌شود.
  const days = [...new Set(entries.map((e) => dateOf(nameOf(e))))];
  const expired = new Set(days.slice(0, -7));
  for (const e of entries) if (expired.has(dateOf(nameOf(e)))) await store.remove(e.key);
}

export async function pullDatabase(store: Store, key: Buffer, dir: string, now: Date) {
  const entries = await list(store, key);
  if (!entries.length) throw new Error('نسخهٔ دیتابیس پیدا نشد');
  const last = Date.parse(dateOf(nameOf(entries.at(-1)!)));
  if (!Number.isFinite(last) || last > now.getTime() || now.getTime() - last > 48 * 3600_000) throw new Error('آخرین بکاپ قدیمی است');
  const existing = new Set(await readdir(dir));
  for (const entry of entries) {
    const name = nameOf(entry);
    const path = join(dir, name);
    if (existing.has(name)) {
      if ((await fileHash(path)) !== expected(name)) throw new Error('نسخهٔ محلی آسیب دیده است');
      continue;
    }
    await publish(path, async (file) => {
      await pipeline(await store.read(entry), createWriteStream(file, { flags: 'wx', mode: 0o600, flush: true }));
      if ((await fileHash(file)) !== expected(name)) throw new Error('دریافت ناقص');
      await verify(file, key, purpose(name));
    });
  }
  const names = (await readdir(dir)).filter((n) => archiveName.test(n)).sort();
  for (const name of names.slice(0, -7)) await unlink(join(dir, name));
}

export async function restoreDatabase(dir: string, key: Buffer, name: string, target: string) {
  if (!archiveName.test(name)) throw new Error('نام نسخه نامعتبر است');
  const file = join(dir, name);
  if ((await fileHash(file)) !== expected(name)) throw new Error('نسخهٔ دیتابیس ناقص است');
  await extract(file, target, key, purpose(name));
}
