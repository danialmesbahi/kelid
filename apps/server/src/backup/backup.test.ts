import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { daily, folder, pullDatabase, restoreDatabase } from './database';
import { weekly, restoreMedia } from './media';
import { LiaraStore, type Entry, type Store, prefix } from './store';

class FakeStore implements Store {
  files = new Map<string, Buffer>();
  damage = false;
  async list(p: string) {
    return [...this.files].filter(([key]) => key.startsWith(p)).map(([key, b]) => ({ key, etag: '"abc"', size: b.length }));
  }
  async read(entry: Entry) {
    const body = this.files.get(entry.key)!;
    return Readable.from([this.damage ? body.subarray(1) : body]);
  }
  async put(key: string, file: string) {
    this.files.set(key, readFileSync(file));
  }
  async remove(key: string) {
    this.files.delete(key);
  }
}

let dir: string;
let store: FakeStore;
const key = randomBytes(32);
const day = (n: number) => new Date(Date.UTC(2026, 1, n, 2));
const dump = (file: string) => writeFileSync(file, 'fake private customer records'.repeat(5000));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'boomelk-test-'));
  store = new FakeStore();
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.unstubAllGlobals();
});

describe('پشتیبان رمزگذاری‌شده', () => {
  it('keeps seven successful dates and restores original bytes without replacing existing files', async () => {
    store.files.set('photo/file', Buffer.from('x'));
    store.files.set(folder(key) + 'unrelated', Buffer.from('x'));
    for (const n of [1, 2, 4, 5, 6, 7, 10, 11]) await daily(store, key, day(n), dump);
    await daily(store, key, day(11), () => {
      throw new Error('duplicate');
    });
    expect(store.files.size).toBe(9);
    expect(store.files.has('photo/file')).toBe(true);
    expect(store.files.has(folder(key) + 'unrelated')).toBe(true);
    await pullDatabase(store, key, dir, day(11));
    const files = readdirSync(dir).sort();
    expect(files).toHaveLength(7);
    expect(files[0]).toMatch(/^2026-02-02-/);
    const latest = files.at(-1)!;
    expect(readFileSync(join(dir, latest)).includes('customer records')).toBe(false);
    const dest = join(dir, 'out.dump');
    await expect(restoreDatabase(dir, randomBytes(32), latest, dest)).rejects.toThrow();
    expect(existsSync(dest)).toBe(false);
    await restoreDatabase(dir, key, latest, dest);
    expect(readFileSync(dest, 'utf8')).toBe('fake private customer records'.repeat(5000));
    await expect(restoreDatabase(dir, key, latest, dest)).rejects.toThrow();
    expect(readdirSync(dir).some((f) => f.endsWith('.partial'))).toBe(false);
    await expect(pullDatabase(store, key, dir, day(15))).rejects.toThrow();
  });
  it('does not rotate on dump failure, full bucket or readback corruption', async () => {
    for (let n = 1; n <= 7; n++) await daily(store, key, day(n), dump);
    const old = [...store.files.keys()];
    await expect(
      daily(store, key, day(8), () => {
        throw new Error('db');
      }),
    ).rejects.toThrow();
    vi.spyOn(store, 'put').mockRejectedValueOnce(new Error('quota'));
    await expect(daily(store, key, day(8), dump)).rejects.toThrow();
    store.damage = true;
    await expect(daily(store, key, day(9), dump)).rejects.toThrow();
    expect(old.every((k) => store.files.has(k))).toBe(true);
    await expect(pullDatabase(store, key, dir, day(9))).rejects.toThrow();
    expect(readdirSync(dir)).toHaveLength(0);
  });
  it('backs up files weekly, preserving the previous version independently of cloud deletions', async () => {
    store.files.set(prefix + 'archive', Buffer.from('encrypted'));
    const photo = 'office/photo/123/full';
    const support = 'support/office/123/abc';
    store.files.set(photo, Buffer.from('photo'));
    store.files.set(support, Buffer.from('attachment'));
    const spy = vi.spyOn(store, 'read');
    await weekly(store, key, dir, day(1));
    expect(spy).toHaveBeenCalledTimes(2);
    store.files.delete(photo);
    await weekly(store, key, dir, day(3));
    await weekly(store, key, dir, day(8));
    expect(spy).toHaveBeenCalledTimes(2);
    await restoreMedia(dir, key, 'media-2026-02-01.json.enc', join(dir, 'restored'));
    expect(readFileSync(join(dir, 'restored', photo), 'utf8')).toBe('photo');
    expect(readFileSync(join(dir, 'restored', support), 'utf8')).toBe('attachment');
    await restoreMedia(dir, key, 'media-2026-02-08.json.enc', join(dir, 'later'));
    expect(existsSync(join(dir, 'later', photo))).toBe(false);
  });
  it('does not mark incomplete or unsafe transfers as successful', async () => {
    store.files.set('../secret', Buffer.from('bad'));
    await expect(weekly(store, key, dir, day(1))).rejects.toThrow();
    store.files.clear();
    store.damage = true;
    store.files.set('office/id/789/thumb', Buffer.from('test'));
    await expect(weekly(store, key, dir, day(2))).rejects.toThrow();
    expect(readdirSync(dir)).toEqual(['objects']);
    expect(readdirSync(join(dir, 'objects'))).toEqual([]);
  });
});

describe('فضای پشتیبان لیارا', () => {
  const config = { endpoint: 'https://storage.iran.liara.site', bucket: 'fake', region: 'default', accessKeyId: 'test', secretAccessKey: 'test' };
  it('reads Liara numeric quotes and signs If-Match with the decoded ETag', async () => {
    const listing = (etag: string) =>
      new Response(
        `<ListBucketResult><IsTruncated>false</IsTruncated><KeyCount>1</KeyCount><Contents><Key>office%2Fname</Key><ETag>${etag}</ETag><Size>5</Size></Contents></ListBucketResult>`,
      );
    const api = vi
      .fn()
      .mockResolvedValueOnce(listing('&#34;abc-2&#34;'))
      .mockResolvedValueOnce(new Response('photo'))
      .mockResolvedValueOnce(listing('&amp;#34;abc-2&amp;#34;'))
      .mockResolvedValueOnce(listing('&#34;abc&#10;bad&#34;'));
    vi.stubGlobal('fetch', api);
    const store = new LiaraStore(config, true);
    const [entry] = await store.list('');
    expect(entry?.etag).toBe('"abc-2"');
    await store.read(entry!);
    expect(api.mock.calls[1]![1].headers['if-match']).toBe('"abc-2"');
    expect(api.mock.calls[1]![1].headers.authorization).toContain('if-match');
    await expect(store.list('')).rejects.toThrow();
    await expect(store.list('')).rejects.toThrow();
  });
  it('uses signed paginated listings with no redirects and rejects truncated XML', async () => {
    const api = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          '<ListBucketResult><IsTruncated>true</IsTruncated><KeyCount>1</KeyCount><Contents><Key>office%2Fname</Key><ETag>&quot;abc&quot;</ETag><Size>5</Size></Contents><NextContinuationToken>+/=</NextContinuationToken></ListBucketResult>',
        ),
      )
      .mockResolvedValueOnce(new Response('<ListBucketResult><IsTruncated>false</IsTruncated><KeyCount>0</KeyCount></ListBucketResult>'))
      .mockResolvedValueOnce(new Response('<ListBucketResult><IsTruncated>true</IsTruncated><KeyCount>0</KeyCount>'));
    vi.stubGlobal('fetch', api);
    const s = new LiaraStore(config, true);
    expect(await s.list('')).toEqual([{ key: 'office/name', size: 5, etag: '"abc"' }]);
    expect(api.mock.calls[1]![0]).toContain('continuation-token=%2B%2F%3D&encoding-type=url&list-type=2&prefix=');
    expect(api.mock.calls[1]![1].redirect).toBe('error');
    expect(api.mock.calls[1]![1].headers.authorization).toMatch(/^AWS4-HMAC-SHA256/);
    await expect(s.list('')).rejects.toThrow();
  });
  it('fails closed outside Liara and refuses to delete media or write from Mac', async () => {
    const api = vi.fn();
    vi.stubGlobal('fetch', api);
    expect(() => new LiaraStore({ ...config, endpoint: 'https://bad.example' }, false)).toThrow();
    const db = folder(key) + '2026-01-01-' + 'a'.repeat(64) + '.dump.enc';
    await expect(new LiaraStore(config, true).remove(db)).rejects.toThrow();
    await expect(new LiaraStore(config, false).remove('office/abc/full')).rejects.toThrow();
    expect(api).not.toHaveBeenCalled();
  });
});
