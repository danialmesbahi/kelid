import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { link, open, unlink } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';

type Source = AsyncIterable<Uint8Array>;
const magic = Buffer.from('BMK1');
const headerSize = magic.length + 12;

export async function digest(source: Source) {
  const hash = createHash('sha256');
  for await (const chunk of source) hash.update(chunk);
  return hash.digest('hex');
}

// نام نهایی فقط بعد از موفقیت کامل ظاهر می‌شود. هیچ فایل قبلی جایگزین نمی‌شود.
export async function publish(path: string, write: (temp: string) => Promise<void>) {
  const temp = path + '.' + randomBytes(12).toString('hex') + '.partial';
  try {
    await write(temp);
    await link(temp, path);
  } finally {
    await unlink(temp).catch((err) => {
      if (err.code !== 'ENOENT') throw err;
    });
  }
}

export async function seal(source: Source, file: string, key: Buffer, purpose: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(purpose));
  async function* encrypt() {
    yield Buffer.concat([magic, iv]);
    for await (const chunk of source) yield cipher.update(chunk);
    yield cipher.final();
    yield cipher.getAuthTag();
  }
  await pipeline(encrypt(), createWriteStream(file, { flags: 'wx', mode: 0o600, flush: true }));
}

// تا قبل از بررسی برچسب صحت، خروجی فقط در فایل موقت خصوصی یا محاسبهٔ هش استفاده می‌شود.
async function* decrypt(file: string, key: Buffer, purpose: string) {
  const handle = await open(file, 'r');
  try {
    const { size } = await handle.stat();
    const header = Buffer.alloc(headerSize);
    const tag = Buffer.alloc(16);
    if (
      size <= headerSize + tag.length ||
      (await handle.read(header, 0, header.length, 0)).bytesRead !== header.length ||
      !header.subarray(0, magic.length).equals(magic) ||
      (await handle.read(tag, 0, tag.length, size - tag.length)).bytesRead !== tag.length
    )
      throw new Error('نسخهٔ پشتیبان ناقص است');
    const decipher = createDecipheriv('aes-256-gcm', key, header.subarray(magic.length));
    decipher.setAAD(Buffer.from(purpose));
    decipher.setAuthTag(tag);
    for await (const chunk of handle.createReadStream({ start: headerSize, end: size - tag.length - 1, autoClose: false })) yield decipher.update(chunk);
    yield decipher.final();
  } finally {
    await handle.close();
  }
}

export async function verify(file: string, key: Buffer, purpose: string) {
  return digest(decrypt(file, key, purpose));
}

export async function extract(file: string, target: string, key: Buffer, purpose: string) {
  await publish(target, (temp) => pipeline(decrypt(file, key, purpose), createWriteStream(temp, { flags: 'wx', mode: 0o600, flush: true })));
}

export const fileHash = (file: string) => digest(createReadStream(file));
