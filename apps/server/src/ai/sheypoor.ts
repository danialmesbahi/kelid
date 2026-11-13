// خواندن آگهی شیپور از لینکش، مثل دیوار و بی هوش مصنوعی: API عمومی شیپور مشخصات آگهی را مرتب می‌دهد.
// خروجی همان متن فارسی‌ای است که divarText می‌سازد تا یک راه (قاعده‌ها یا هوش مصنوعی) هر دو را پر کند.
import { toFaDigits } from '@kelid/core/persian';
import { DivarError } from './divar';

/** فقط همین میزبان‌ها؛ سرور هیچ آدرس دیگری را به خواست کاربر باز نمی‌کند. */
const HOSTS = new Set(['sheypoor.com', 'www.sheypoor.com']);
const API = 'https://www.sheypoor.com/api/v10.0.0/listings/';
const MAX_BYTES = 2 * 1024 * 1024;

/** «https://www.sheypoor.com/v/فروش-آپارتمان-50-متر-469132551.html» → «469132551»؛ لینک دیگر → null. */
export function sheypoorId(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (!HOSTS.has(u.hostname.toLowerCase())) return null;
  if (!u.pathname.startsWith('/v/')) return null;
  return /-(\d{6,12})\.html$/.exec(u.pathname)?.[1] ?? null;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === 'string' ? v.replace(/[‎‏]/g, '').trim() : typeof v === 'number' ? String(v) : '');
const attrsOf = (body: unknown): Obj => obj(obj(obj(body).data).attributes);
// «400,000,000 تومان» / «7 سال» → عدد؛ نبود عدد → null
const num = (v: string): number | null => {
  const d = v.replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0)).replace(/[^\d]/g, '');
  return d ? Number(d) : null;
};
// پول با جداکنندهٔ هزارگان، بقیهٔ عددها (سال، طبقه) بی جداکننده
const fa = (n: number) => n.toLocaleString('fa-IR');

/** آگهی از دستهٔ «املاک» شیپور است؟ */
export function isSheypoorProperty(body: unknown): boolean {
  return arr(attrsOf(body).breadcrumbs).some((b) => str(obj(b).type) === 'category' && /^(املاک|مسکن)/.test(str(obj(b).title)));
}

/** توضیحات آگهی بی HTML و بی شمارهٔ نیمه‌پنهان شیپور («0937XXX7203(نمایش کامل)»). */
export function sheypoorDescription(body: unknown): string {
  return str(attrsOf(body).description)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<span[^>]*>[^<]*X{3}[^<]*<\/span>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .split('\n')
    .map((l) => l.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 2000);
}

/** پاسخ API شیپور → متن فارسی مشخصات ملک، به همان شکل divarText. year: سال شمسی امروز، برای «سن بنا». */
export function sheypoorText(body: unknown, year: number): string {
  const a = attrsOf(body);
  const lines: string[] = [];
  const crumbs = arr(a.breadcrumbs).map(obj);
  const cats = crumbs.filter((b) => str(b.type) === 'category').map((b) => str(b.title));
  const rows = new Map(arr(a.attributes).map((r) => [str(obj(r).key), str(obj(r).value)] as const));
  const deposit = num(rows.get('رهن') ?? '');
  const rent = num(rows.get('اجاره') ?? '');
  // «خرید و فروش خانه و آپارتمان» / «رهن و اجاره خانه و آپارتمان»؛ اجارهٔ صفر یعنی رهن کامل.
  const renting = cats.some((t) => /اجاره|رهن/.test(t)) || deposit !== null;
  if (renting) lines.push(deposit && !rent ? 'رهن کامل' : 'رهن و اجاره');
  else if (cats.some((t) => /فروش/.test(t))) lines.push('فروش');
  const title = str(a.title);
  if (title) lines.push(title);
  const kind = rows.get('نوع ملک');
  if (kind && !title.includes(kind)) lines.push(kind);
  const hood = crumbs.find((b) => str(b.type) === 'neighbourhood');
  if (hood && str(hood.title)) lines.push(`در محله ${str(hood.title)}`);
  // متراژ ۵۰، ساخت ۱۳۹۸، ۱ خواب — سن بنا به سال ساخت تبدیل می‌شود.
  const area = num(rows.get('متراژ') ?? '');
  const age = num(rows.get('سن بنا') ?? '');
  const rooms = num(rows.get('تعداد اتاق') ?? '');
  const info = [
    area !== null && `${toFaDigits(area)} متر`,
    age !== null && `سال ساخت ${toFaDigits(year - age)}`,
    rooms !== null && `${toFaDigits(rooms)} خواب`,
  ].filter(Boolean);
  if (info.length) lines.push(info.join('، '));
  const total = arr(a.price)
    .map((p) => Number(obj(p).amount))
    .find((n) => Number.isFinite(n) && n > 0);
  if (total && !renting) lines.push(`قیمت کل ${fa(total)} تومان`);
  if (deposit) lines.push(`ودیعه ${fa(deposit)} تومان`);
  if (rent) lines.push(`اجارهٔ ماهانه ${fa(rent)} تومان`);
  // طبقه گاهی فقط در اول توضیحات آمده است: «طبقه ملک: 1»
  const floorText = /طبقه(?: ملک)?\s*:\s*([\d۰-۹]+)/.exec(str(a.description))?.[1];
  const floor = num(rows.get('طبقه ملک') ?? rows.get('طبقه') ?? floorText ?? '');
  if (floor !== null) lines.push(`طبقه ${toFaDigits(floor)}`);
  const feats = ['آسانسور', 'پارکینگ', 'انباری'].filter((f) => rows.has(f)).map((f) => (/ندارد/.test(rows.get(f) ?? '') ? `${f} ندارد` : `${f} دارد`));
  if (feats.length) lines.push(feats.join('، '));
  const description = sheypoorDescription(body);
  if (description) lines.push(description);
  return lines.join('\n').slice(0, 4000);
}

/** آگهی را از API عمومی شیپور می‌گیرد؛ خطاها همان خطاهای لینک دیوار‌اند. */
export async function fetchSheypoor(id: string, year: number, fetchImpl: typeof fetch = fetch): Promise<{ text: string; description: string }> {
  const res = await fetchImpl(`${API}${encodeURIComponent(id)}`, {
    headers: { accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  }).catch(() => {
    throw new DivarError('link_failed');
  });
  if (res.status === 404 || res.status === 410) throw new DivarError('not_found');
  if (!res.ok) throw new DivarError('link_failed');
  const raw = await res.text();
  if (raw.length > MAX_BYTES) throw new DivarError('link_failed');
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new DivarError('link_failed');
  }
  if (!isSheypoorProperty(body)) throw new DivarError('not_property');
  const text = sheypoorText(body, year);
  if (!text) throw new DivarError('not_found');
  return { text, description: sheypoorDescription(body) };
}
