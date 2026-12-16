import { createHash } from 'node:crypto';
import { openAsBlob } from 'node:fs';
import { signV4, type S3Config } from '../storage/s3';

export interface Entry {
  key: string;
  etag: string;
  size: number;
}

export const prefix = '_boomelk/db-v1/';
export const archiveName = /^\d{4}-\d{2}-\d{2}-[a-f0-9]{64}\.dump\.enc$/;

export interface Store {
  list(prefix: string): Promise<Entry[]>;
  read(entry: Entry): Promise<AsyncIterable<Uint8Array>>;
  put(key: string, file: string, hash: string): Promise<void>;
  remove(key: string): Promise<void>;
}

function field(xml: string, name: string) {
  const match = xml.match(new RegExp('<' + name + '>([^<]*)</' + name + '>'));
  if (!match) throw new Error('پاسخ ناقص فهرست فضای ابری');
  return match[1]!.replace(/&(?:quot|#34|#x22);/g, '"').replaceAll('&apos;', "'").replaceAll('&gt;', '>').replaceAll('&lt;', '<').replaceAll('&amp;', '&');
}

// فهرست ناقص نباید مبنای چرخش نسخه‌ها یا ثبت موفقیت قرار بگیرد.
export function page(xml: string) {
  const done = field(xml, 'IsTruncated');
  const entries = Array.from(xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g), ([, item]) => {
    const key = decodeURIComponent(field(item!, 'Key'));
    const size = Number(field(item!, 'Size'));
    const etag = field(item!, 'ETag');
    if (!key || !Number.isSafeInteger(size) || size < 0 || !/^"[\w.-]+"$/.test(etag)) throw new Error('مشخصات نامعتبر فایل ابری');
    return { key, size, etag };
  });
  const next = done === 'true' ? field(xml, 'NextContinuationToken') : '';
  if (!/<\/ListBucketResult>\s*$/.test(xml) || Number(field(xml, 'KeyCount')) !== entries.length || (done !== 'false' && !next))
    throw new Error('فهرست ناقص فضای ابری');
  return { entries, next };
}

const escape = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const emptyHash = createHash('sha256').digest('hex');

export class LiaraStore implements Store {
  constructor(
    private readonly config: S3Config,
    private readonly readonlyMode: boolean,
  ) {
    if (
      config.endpoint !== 'https://storage.iran.liara.site' ||
      !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(config.bucket) ||
      !config.region ||
      !config.accessKeyId ||
      !config.secretAccessKey
    )
      throw new Error('تنظیمات ناقص فضای ابری لیارا');
  }

  private async request(method: 'GET' | 'PUT' | 'DELETE', key: string, query = '', etag?: string, body?: Blob, payloadHash = emptyHash) {
    if (
      method !== 'GET' &&
      (this.readonlyMode || !key.startsWith(prefix) || !/^[a-f0-9]{24}[/]/.test(key.slice(prefix.length)) || !archiveName.test(key.slice(prefix.length + 25)))
    )
      throw new Error('تغییر این مسیر مجاز نیست');
    if (key.split('/').some((s) => s === '.' || s === '..')) throw new Error('مسیر نامعتبر');
    const { endpoint, bucket, region, accessKeyId, secretAccessKey } = this.config;
    const path = '/' + bucket + '/' + key;
    const amzDate = new Date()
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}/, '');
    const headers: Record<string, string> = { 'x-amz-date': amzDate, 'x-amz-content-sha256': payloadHash };
    if (etag) headers['if-match'] = etag;
    const authorization = signV4({
      method,
      path,
      query,
      host: new URL(endpoint).host,
      headers,
      payloadHash,
      amzDate,
      region,
      service: 's3',
      accessKeyId,
      secretAccessKey,
    });
    const url = endpoint + path.split('/').map(escape).join('/') + (query ? '?' + query : '');
    const res = await fetch(url, { method, headers: { ...headers, authorization }, redirect: 'error', body, signal: AbortSignal.timeout(900_000) });
    if (!res.ok) throw new Error('خطای فضای ابری ' + res.status);
    return res;
  }

  async list(filter: string) {
    const all: Entry[] = [];
    const seen = new Set<string>();
    let token = '';
    do {
      if (seen.has(token)) throw new Error('صفحهٔ تکراری فضای ابری');
      seen.add(token);
      const query = (token ? 'continuation-token=' + escape(token) + '&' : '') + 'encoding-type=url&list-type=2&prefix=' + escape(filter);
      const { entries, next } = page(await (await this.request('GET', '', query)).text());
      all.push(...entries);
      token = next;
    } while (token);
    if (new Set(all.map((e) => e.key)).size !== all.length || all.some((e) => !e.key.startsWith(filter))) throw new Error('فهرست نامعتبر فضای ابری');
    return all;
  }

  async read(entry: Entry) {
    const res = await this.request('GET', entry.key, '', entry.etag);
    if (!res.body) throw new Error('فایل ابری خالی است');
    return res.body;
  }

  async put(key: string, file: string, hash: string) {
    const res = await this.request('PUT', key, '', undefined, await openAsBlob(file), hash);
    await res.arrayBuffer();
  }

  async remove(key: string) {
    const res = await this.request('DELETE', key);
    await res.arrayBuffer();
  }
}
