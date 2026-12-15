// خواندن آگهی دیوار از لینکش، بی هوش مصنوعی: خود دیوار دادهٔ آگهی را مرتب (متراژ، قیمت، طبقه، امکانات…) می‌دهد.
// این داده به متنی فارسی تبدیل می‌شود که همان راه «چسباندن متن» فرم را از رویش پر می‌کند و کاربر می‌تواند درستش کند.

/** فقط همین میزبان‌ها؛ سرور هیچ آدرس دیگری را به خواست کاربر باز نمی‌کند. */
const HOSTS = new Set(['divar.ir', 'www.divar.ir']);
const API = 'https://api.divar.ir/v8/posts-v2/web/';
const MAX_BYTES = 2 * 1024 * 1024;

/** «https://divar.ir/v/عنوان/gaZr81xB» → «gaZr81xB»؛ لینک غیر دیوار یا بی شناسه → null. */
export function divarToken(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (!HOSTS.has(u.hostname.toLowerCase())) return null;
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts[0] !== 'v') return null;
  const token = parts[parts.length - 1] ?? '';
  return /^[A-Za-z0-9_-]{6,16}$/.test(token) ? token : null;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === 'string' ? v.replace(/[‎‏]/g, '').trim() : '');

// ردیف‌هایی که دربارهٔ خود ملک نیستند.
const SKIP = /تصویر|قیمت هر متر|زنگ خطر|گزارش|یادداشت|کارشناسی|سایر ویژگی/;

/** پاسخ API دیوار → متن فارسی مشخصات ملک، همان شکلی که مشاور می‌نویسد. */
export function divarText(body: unknown): string {
  const lines: string[] = [];
  let description = '';
  let free = false;
  for (const section of arr(obj(body).sections)) {
    const name = str(obj(section).section_name);
    for (const w of arr(obj(section).widgets)) {
      const type = str(obj(w).widget_type);
      const d = obj(obj(w).data);
      if (type === 'BREADCRUMB') {
        // «فروش مسکونی» / «اجاره مسکونی» / «فروش اداری و تجاری»: نوع معامله.
        const crumbs = arr(d.parent_items).map((i) => str(obj(i).title));
        const deal = [...crumbs, str(obj(d.current_item).title)].find((t) => /^(فروش|اجاره)/.test(t));
        if (deal) lines.push(deal.startsWith('اجاره') ? 'رهن و اجاره' : 'فروش');
      } else if (name === 'TITLE' && type === 'LEGEND_TITLE_ROW') {
        if (str(d.title)) lines.push(str(d.title));
      } else if (name === 'TITLE' && type === 'EXPANDABLE_SECTION') {
        // «۲ هفته پیش در تهران، بریانک، خ محبی» → محله و خیابان
        const where = str(d.title).split(/ در /).slice(1).join(' در ');
        const [, hood, street] = where.split('،').map((s) => s.trim());
        if (hood) lines.push(`در محله ${hood}`);
        if (street) lines.push(`خیابان ${street.replace(/^خ\.?\s*/, '')}`);
      } else if (type === 'DESCRIPTION_ROW' && name === 'DESCRIPTION') {
        description = str(d.text);
      } else if (type === 'GROUP_INFO_ROW') {
        // متراژ ۱۰۱، ساخت ۱۴۰۰، اتاق ۲
        const items = arr(d.items).map((i) => [str(obj(i).title), str(obj(i).value)] as const);
        const parts = items.filter(([t, v]) => t && v).map(([t, v]) => (t === 'متراژ' ? `${v} متر` : t === 'اتاق' ? `${v} خواب` : t === 'ساخت' ? `سال ساخت ${v}` : `${t} ${v}`));
        if (parts.length) lines.push(parts.join('، '));
      } else if (type === 'UNEXPANDABLE_ROW') {
        const t = str(d.title);
        const v = str(d.value);
        if (!t || !v || SKIP.test(t)) continue;
        // «اجارهٔ ماهانه: رایگان» یعنی رهن کامل؛ «غیر قابل تبدیل» چیزی به فایل اضافه نمی‌کند.
        if (/^اجاره/.test(t) && /رایگان|^۰$|^0$/.test(v)) free = true;
        else if (!/غیر ?قابل/.test(v)) lines.push(`${t} ${v}`);
      } else if (type === 'GROUP_FEATURE_ROW') {
        // «آسانسور»، «پارکینگ ندارد»، «انباری»
        const feats = arr(d.items).map((i) => str(obj(i).title)).filter(Boolean).map((t) => (/ندارد$/.test(t) ? t : `${t} دارد`));
        if (feats.length) lines.push(feats.join('، '));
      }
    }
  }
  if (free) {
    const i = lines.indexOf('رهن و اجاره');
    if (i >= 0) lines[i] = 'رهن کامل';
    else lines.unshift('رهن کامل');
  }
  if (description) lines.push(description);
  return lines.join('\n').slice(0, 4000);
}

export class DivarError extends Error {
  constructor(readonly code: 'not_found' | 'link_failed' | 'not_property') {
    super(code);
  }
}

/** آگهی از دستهٔ «املاک» دیوار است؟ (مسیر بالای آگهی: املاک › فروش مسکونی › …) */
export function isProperty(body: unknown): boolean {
  for (const section of arr(obj(body).sections))
    for (const w of arr(obj(section).widgets)) {
      if (str(obj(w).widget_type) !== 'BREADCRUMB') continue;
      const d = obj(obj(w).data);
      const titles = [...arr(d.parent_items).map((i) => str(obj(i).title)), str(obj(d.current_item).title)];
      if (titles.some((t) => /^(املاک|مسکن)/.test(t))) return true;
    }
  return false;
}

/** متن «توضیحات» خود آگهی، دست‌نخورده؛ همان را مشاور در توضیحات فایل می‌خواهد. */
export function divarDescription(body: unknown): string {
  for (const section of arr(obj(body).sections))
    for (const w of arr(obj(section).widgets))
      if (str(obj(w).widget_type) === 'DESCRIPTION_ROW' && str(obj(section).section_name) === 'DESCRIPTION') return str(obj(obj(w).data).text).slice(0, 2000);
  return '';
}

/** سقف را حین خواندن پاسخ اعمال می‌کنیم تا پاسخ حجیم وارد حافظه نشود. */
export async function readAd(res: Response): Promise<unknown> {
  if (!res.ok || !res.body || Number(res.headers.get('content-length')) > MAX_BYTES) {
    await res.body?.cancel().catch(() => {});
    throw new DivarError(res.status === 404 || res.status === 410 ? 'not_found' : 'link_failed');
  }
  const reader = res.body.getReader();
  try {
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) throw new DivarError('link_failed');
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new DivarError('link_failed');
  } finally {
    await reader.cancel().catch(() => {});
  }
}

// فقط فیلدهای عمومی و شناخته‌شدهٔ «کنار» را می‌خوانیم؛ واحد قیمت خام را حدس نمی‌زنیم.
function kenarAd(body: unknown, token: string) {
  const post = obj(body);
  const category = str(post.category);
  if (!category || (post.token && post.token !== token)) throw new DivarError('link_failed');
  const property = /^(apartment|house-villa|plot-old|office|shop|industry-agriculture)-(sell|rent)$/.exec(category);
  if (!property && !['real-estate', 'residential-sell', 'residential-rent', 'commercial-sell', 'commercial-rent', 'presell', 'partnership'].includes(category))
    throw new DivarError('not_property');
  const data = obj(post.data);
  const title = str(data.title);
  const description = str(data.description).slice(0, 2000);
  if (!title && !description) throw new DivarError('link_failed');
  const deal = category.endsWith('-sell') ? 'فروش' : category.endsWith('-rent') ? 'اجاره' : '';
  const area = str(data.size) || (typeof data.size === 'number' ? String(data.size) : '');
  const text = [deal, title, /^\d{1,6}$/.test(area) ? `${area} متر` : '', description].filter(Boolean).join('\n').slice(0, 4000);
  return { text, description };
}

export async function fetchDivar(token: string, fetchImpl: typeof fetch = fetch, key?: string): Promise<{ text: string; description: string }> {
  if (!/^[A-Za-z0-9_-]{6,16}$/.test(token)) throw new DivarError('link_failed');
  const api = key ? 'https://open-api.divar.ir/v1/open-platform/finder/post/' : API;
  const headers: Record<string, string> = { accept: 'application/json' };
  if (key) headers['X-API-Key'] = key;
  const res = await fetchImpl(api + token, { headers, redirect: 'error', signal: AbortSignal.timeout(15_000) }).catch(() => {
    throw new DivarError('link_failed');
  });
  const body = await readAd(res);
  if (key) return kenarAd(body, token);
  // گربه و ماشین و موبایل فرم فایل را پر نمی‌کنند؛ فقط آگهی ملک.
  if (!isProperty(body)) throw new DivarError('not_property');
  const text = divarText(body);
  if (!text) throw new DivarError('not_found');
  return { text, description: divarDescription(body) };
}
