import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { type Entry, prefix, type Store } from './store';
import { extract, publish, seal, verify } from './archive';

const manifest = /^media-\d{4}-\d{2}-\d{2}\.json\.enc$/;
const idOf = (entry: Entry) =>
  createHash('sha256')
    .update(JSON.stringify([entry.key, entry.etag, entry.size]))
    .digest('hex');
function safePath(key: string) {
  return (
    typeof key === 'string' &&
    key.length <= 1024 &&
    !key.startsWith(prefix) &&
    key.split('/').every((part) => /^[\w.-]{1,240}$/.test(part) && part !== '.' && part !== '..')
  );
}

// محتوای تکراری با همان کلید و ETag دوباره دانلود نمی‌شود. حذف از مبدأ به مک سرایت نمی‌کند.
export async function weekly(store: Store, key: Buffer, dir: string, now: Date) {
  const last = (await readdir(dir))
    .filter((n) => manifest.test(n))
    .sort()
    .at(-1);
  const day = now.toISOString().slice(0, 10);
  if (last && Date.parse(day) - Date.parse(last.slice(6, 16)) < 7 * 86400_000) {
    await verify(join(dir, last), key, last);
    return;
  }
  const name = 'media-' + day + '.json.enc';
  const objects = join(dir, 'objects');
  await mkdir(objects, { mode: 0o700, recursive: true });
  const old = new Set(await readdir(objects));
  const entries = (await store.list('')).filter((e) => !e.key.startsWith(prefix) && !(e.key.endsWith('/') && e.size === 0));
  for (const entry of entries) {
    if (!safePath(entry.key) || !entry.size) throw new Error('مسیر یا اندازهٔ فایل نامعتبر است');
    const id = idOf(entry);
    const file = join(objects, id + '.enc');
    if (old.has(id + '.enc')) {
      await verify(file, key, id);
      continue;
    }
    await publish(file, async (temp) => {
      const hash = createHash('sha256');
      let size = 0;
      async function* checked() {
        for await (const part of await store.read(entry)) {
          hash.update(part);
          size += part.length;
          yield part;
        }
      }
      await seal(checked(), temp, key, id);
      if (size !== entry.size || (await verify(temp, key, id)) !== hash.digest('hex')) throw new Error('فایل ناقص است');
    });
  }
  await publish(join(dir, name), async (temp) => {
    await seal(Readable.from([Buffer.from(JSON.stringify(entries))]), temp, key, name);
    await verify(temp, key, name);
  });
}

export async function restoreMedia(dir: string, key: Buffer, name: string, target: string) {
  if (!manifest.test(name)) throw new Error('نام نسخه نامعتبر است');
  // فقط در مقصدی که قبلاً وجود نداشته، بدون تغییر فضای ابری.
  await mkdir(target, { mode: 0o700 });
  const index = join(target, '.index-' + randomBytes(8).toString('hex'));
  await extract(join(dir, name), index, key, name);
  let entries: Entry[];
  try {
    entries = JSON.parse(await readFile(index, 'utf8'));
  } finally {
    await unlink(index);
  }
  if (!Array.isArray(entries)) throw new Error('فهرست نامعتبر است');
  for (const entry of entries) {
    if (!safePath(entry.key)) throw new Error('مسیر فایل نامعتبر است');
    const id = idOf(entry);
    await mkdir(join(target, entry.key, '..'), { recursive: true, mode: 0o700 });
    await extract(join(dir, 'objects', id + '.enc'), join(target, entry.key), key, id);
  }
}
