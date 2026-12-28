// ورود فایل‌ها از جدول (اکسل یا CSV): ستون‌ها از روی سرتیترشان شناخته می‌شوند و هر ردیف یک فایل می‌شود.
// همه‌چیز قاعده‌ای است و بی اینترنت کار می‌کند؛ ردیفی که محله، متراژ یا مبلغ لازم را ندارد کنار می‌رود و دلیلش گفته می‌شود.
import { listingPriceErrors } from './listingPrice';
import { normalizeListingTitle, type DealType, type PropertyKind } from './model';
import { normalizeForSearch, toEnDigits } from './persian';
import type { NewListing } from './store';

export type SheetField =
  | 'deal' | 'kind' | 'neighborhood' | 'street' | 'address' | 'area' | 'bedrooms' | 'floor' | 'floorsTotal' | 'yearBuilt'
  | 'total' | 'deposit' | 'monthlyRent' | 'ownerName' | 'ownerPhone' | 'description' | 'features' | 'title';

/** نام فارسی هر ستون، به همان ترتیبی که در فهرست انتخاب و نمونهٔ دانلودی می‌آید. */
export const SHEET_FIELDS: ReadonlyArray<{ field: SheetField; label: string }> = [
  { field: 'deal', label: 'نوع معامله' },
  { field: 'kind', label: 'نوع ملک' },
  { field: 'neighborhood', label: 'محله' },
  { field: 'street', label: 'خیابان' },
  { field: 'address', label: 'نشانی' },
  { field: 'area', label: 'متراژ' },
  { field: 'bedrooms', label: 'خواب' },
  { field: 'floor', label: 'طبقه' },
  { field: 'floorsTotal', label: 'تعداد طبقات' },
  { field: 'yearBuilt', label: 'سال ساخت' },
  { field: 'total', label: 'قیمت کل' },
  { field: 'deposit', label: 'ودیعه' },
  { field: 'monthlyRent', label: 'اجاره ماهانه' },
  { field: 'ownerName', label: 'نام مالک' },
  { field: 'ownerPhone', label: 'تلفن مالک' },
  { field: 'description', label: 'توضیحات' },
  { field: 'features', label: 'امکانات' },
  { field: 'title', label: 'عنوان فایل' },
];

// نام‌هایی که دفترها برای ستون‌ها می‌گذارند؛ اول جور شدن کامل، بعد «شامل بودن» (بلندترها اول).
const SYNONYMS: ReadonlyArray<[SheetField | null, string[]]> = [
  // قیمت هر متر از قیمت کل و متراژ ساخته می‌شود؛ خودش جایی نمی‌رود.
  [null, ['قیمت هر متر', 'قیمت متری', 'هر متر', 'متری', 'ردیف', 'شماره فایل', 'کد فایل', 'تاریخ', 'پلاک']],
  ['floorsTotal', ['تعداد طبقات', 'کل طبقات', 'طبقات']],
  ['ownerPhone', ['تلفن مالک', 'شماره مالک', 'موبایل مالک', 'تلفن', 'موبایل', 'همراه', 'شماره تماس', 'تماس']],
  ['ownerName', ['نام مالک', 'اسم مالک', 'مالک']],
  ['deal', ['نوع معامله', 'معامله', 'نوع فایل', 'نوع قرارداد']],
  ['kind', ['نوع ملک', 'کاربری', 'نوع']],
  ['yearBuilt', ['سال ساخت', 'ساخت', 'سن بنا']],
  ['monthlyRent', ['اجاره ماهانه', 'اجاره', 'کرایه', 'اجاره بها']],
  ['deposit', ['ودیعه', 'رهن', 'پول پیش', 'پیش']],
  ['total', ['قیمت کل', 'قیمت', 'مبلغ', 'ارزش']],
  ['neighborhood', ['محله', 'منطقه', 'محدوده']],
  ['street', ['خیابان']],
  ['address', ['نشانی', 'آدرس']],
  ['area', ['متراژ', 'مساحت', 'زیربنا', 'متر']],
  ['bedrooms', ['تعداد خواب', 'خواب', 'اتاق']],
  ['floor', ['طبقه']],
  ['title', ['عنوان فایل', 'عنوان ملک', 'عنوان آگهی', 'عنوان']],
  ['description', ['توضیحات', 'توضیح', 'یادداشت']],
  ['features', ['امکانات', 'ویژگی ها', 'ویژگیها', 'ویژگی']],
];

/** سرتیتر هر ستون → فیلد کلید (یا null یعنی «وارد نشود»). هر فیلد فقط به یک ستون می‌رسد. */
export function guessColumns(headers: readonly string[]): Array<SheetField | null> {
  const norm = headers.map((h) => normalizeForSearch(h ?? ''));
  const out: Array<SheetField | null> = norm.map(() => null);
  const used = new Set<SheetField>();
  const skip = new Set<number>();
  const pairs = SYNONYMS.flatMap(([f, names]) => names.map((n) => [f, normalizeForSearch(n)] as const)).sort((a, b) => b[1].length - a[1].length);
  for (const exact of [true, false])
    for (const [f, n] of pairs)
      norm.forEach((h, i) => {
        if (!h || skip.has(i) || out[i] || (f && used.has(f))) return;
        if (exact ? h !== n : !h.includes(n)) return;
        if (!f) skip.add(i);
        else {
          out[i] = f;
          used.add(f);
        }
      });
  return out;
}

/** CSV یا TSV (جداکننده از خط اول حدس زده می‌شود) → جدول متن. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const first = src.slice(0, src.search(/\r?\n|$/));
  const sep = first.includes('\t') ? '\t' : (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) rows.push([...row, cell]);
  return rows;
}

/** «۸٫۵ میلیارد»، «2,500,000,000»، «۴۵۰ میلیون تومان» → عدد تومان. عدد خالی همان تومان است. */
export function parseAmount(raw: string): number | undefined {
  const t = toEnDigits(raw).replace(/[٬,،\s]/g, (m) => (m.trim() ? '' : ' ')).replace(/٫/g, '.');
  if (/[-−]\s*\d/.test(t)) return undefined;
  let sum = 0;
  let found = false;
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(میلیارد|میلیون|هزار)?/g)) {
    const n = Number(m[1]);
    if (!Number.isFinite(n)) continue;
    found = true;
    sum += n * (m[2] === 'میلیارد' ? 1e9 : m[2] === 'میلیون' ? 1e6 : m[2] === 'هزار' ? 1e3 : 1);
  }
  if (/ریال/.test(t)) sum /= 10;
  return found && sum > 0 ? Math.round(sum) : undefined;
}

/** متراژ اعشار هم می‌تواند داشته باشد («۸۵٫۵»، «85/5»)؛ تا دو رقم نگه داشته می‌شود. */
function parseArea(raw: string): number | undefined {
  const m = toEnDigits(raw).replace(/[٬,]/g, '').replace(/(\d)\s*[٫/]\s*(\d)/g, '$1.$2').match(/\d+(?:\.\d+)?/);
  return m ? Math.round(Number(m[0]) * 100) / 100 : undefined;
}

function parseInt0(raw: string): number | undefined {
  const t = toEnDigits(raw).replace(/[٬,]/g, '');
  if (/همکف/.test(t)) return 0;
  const m = t.match(/-?\d+(?:\.\d+)?/);
  return m ? Math.round(Number(m[0])) : undefined;
}

function dealOf(raw: string): DealType | undefined {
  const t = normalizeForSearch(raw);
  if (!t) return undefined;
  if (/فروش|sale|sell/.test(t)) return 'sale';
  if (/رهنکامل|فقطرهن|فولرهن|رهنفول|full/.test(t)) return 'full';
  if (/اجاره|رهن|کرایه|rent/.test(t)) return 'rent';
  return undefined;
}

function kindOf(raw: string): PropertyKind | undefined {
  const t = normalizeForSearch(raw);
  if (!t) return undefined;
  if (/مغازه|تجاری|shop|store/.test(t)) return 'shop';
  if (/دفتر|اداری|office/.test(t)) return 'office';
  if (/زمین|کلنگی|land/.test(t)) return 'land';
  if (/ویلا|خانه|حیاط|villa|house/.test(t)) return 'villa';
  if (/آپارتمان|اپارتمان|اپارتمان|برج|apartment|flat/.test(t)) return 'apartment';
  return undefined;
}

/** «۹۸» → ۱۳۹۸، «۰۳» → ۱۴۰۳، سال میلادی → شمسی تقریبی. */
function yearOf(raw: string, thisYear: number): number | undefined {
  const n = parseInt0(raw);
  if (n === undefined || n <= 0) return undefined;
  if (n < 100) return n <= thisYear % 100 ? 1400 + n : 1300 + n;
  if (n > 1900 && n < 2200) return n - 621;
  return n >= 1250 && n <= thisYear ? n : undefined;
}

/** «۹۱۲۱۲۳۴۵۶۷» یا «+98 912…» → «09121234567»؛ شمارهٔ نادرست null. */
function phoneOf(raw: string): string | null {
  let d = toEnDigits(raw).replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('0098')) d = `0${d.slice(4)}`;
  else if (d.startsWith('98') && d.length === 12) d = `0${d.slice(2)}`;
  else if (d.length === 10 && !d.startsWith('0')) d = `0${d}`;
  return /^0\d{10}$/.test(d) ? d : null;
}

export type SheetListing = Omit<NewListing, 'cover' | 'photoCount' | 'createdBy'>;
export interface SheetRow {
  /** شمارهٔ ردیف در خود جدول (۱ = سرتیتر). */
  line: number;
  listing?: SheetListing;
  /** چرا این ردیف وارد نمی‌شود. */
  error?: string;
  /** چیزی که درست خوانده نشد ولی جلوی ورود را نمی‌گیرد. */
  notes: string[];
}

/** هر ردیف جدول (بعد از سرتیتر) → فایل آمادهٔ ثبت، یا دلیل کنار رفتنش. ردیف‌های کاملاً خالی حذف می‌شوند. */
export function sheetRows(table: readonly (readonly string[])[], columns: readonly (SheetField | null)[], thisYear: number): SheetRow[] {
  const out: SheetRow[] = [];
  table.slice(1).forEach((cells, i) => {
    if (cells.every((c) => !String(c ?? '').trim())) return;
    const v: Partial<Record<SheetField, string>> = {};
    columns.forEach((f, c) => {
      const cell = String(cells[c] ?? '').trim();
      if (f && cell) v[f] = cell;
    });
    const notes: string[] = [];
    const line = i + 2;
    const total = v.total ? parseAmount(v.total) : undefined;
    const deposit = v.deposit ? parseAmount(v.deposit) : undefined;
    const monthlyRent = v.monthlyRent ? parseAmount(v.monthlyRent) : undefined;
    const deal = (v.deal ? dealOf(v.deal) : undefined) ?? (monthlyRent ? 'rent' : deposit ? 'full' : 'sale');
    const area = v.area ? parseArea(v.area) : undefined;
    const neighborhood = v.neighborhood ?? '';
    if (!neighborhood || !area || area <= 0) {
      out.push({ line, notes, error: !neighborhood && !area ? 'محله و متراژ ندارد' : !neighborhood ? 'محله ندارد' : 'متراژ ندارد' });
      return;
    }
    const priceErrors = listingPriceErrors(deal, { total, deposit, monthlyRent });
    const priceError = Object.values(priceErrors).join(' ');
    if (priceError) {
      out.push({ line, notes, error: priceError });
      return;
    }
    let phone = v.ownerPhone ? phoneOf(v.ownerPhone) : '';
    if (phone === null) {
      notes.push('شماره مالک درست نبود و وارد نشد');
      phone = '';
    }
    const price = deal === 'sale' ? { ...(total ? { total } : {}) } : deal === 'full' ? { ...(deposit ? { deposit } : {}) } : { ...(deposit ? { deposit } : {}), ...(monthlyRent ? { monthlyRent } : {}) };
    const floor = v.floor ? parseInt0(v.floor) : undefined;
    const floorsTotal = v.floorsTotal ? parseInt0(v.floorsTotal) : undefined;
    const yearBuilt = v.yearBuilt ? yearOf(v.yearBuilt, thisYear) : undefined;
    const bedrooms = v.bedrooms ? parseInt0(v.bedrooms) : undefined;
    out.push({
      line,
      notes,
      listing: {
        deal,
        title: normalizeListingTitle(v.title),
        status: 'active',
        kind: (v.kind ? kindOf(v.kind) : undefined) ?? 'apartment',
        neighborhood: neighborhood.slice(0, 100),
        street: (v.street ?? '').replace(/^(خیابان|خ\.?)\s*/, '').slice(0, 100),
        ...(v.address ? { address: v.address.slice(0, 300) } : {}),
        area,
        bedrooms: bedrooms !== undefined && bedrooms >= 0 && bedrooms < 50 ? bedrooms : 0,
        ...(floor !== undefined && floor >= -5 && floor < 200 ? { floor } : {}),
        ...(floorsTotal !== undefined && floorsTotal > 0 && floorsTotal < 200 ? { floorsTotal } : {}),
        ...(yearBuilt ? { yearBuilt } : {}),
        features: v.features ? [...new Set(v.features.split(/[،,؛;|\n]+/).map((s) => s.trim()).filter(Boolean))].slice(0, 30) : [],
        price,
        negotiable: false,
        ...(v.description ? { description: v.description.slice(0, 2000) } : {}),
        owner: { name: (v.ownerName ?? '').slice(0, 100), phone },
      },
    });
  });
  return out;
}

/** نمونهٔ جدول برای دانلود: سرتیترها و یک ردیف مثال؛ با BOM تا اکسل فارسی را درست باز کند. */
export function sheetTemplate(): string {
  const head = SHEET_FIELDS.map((f) => f.label);
  const sample = ['فروش', 'آپارتمان', 'سعادت‌آباد', 'سرو', '', '120', '2', '3', '5', '1398', '8.5 میلیارد', '', '', 'آقای رضایی', '09121234567', 'نورگیر، بازسازی شده', 'پارکینگ، انباری، آسانسور', 'آپارتمان دوخوابه نزدیک پارک'];
  const q = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return `\uFEFF${[head, sample].map((r) => r.map(q).join(',')).join('\r\n')}\r\n`;
}
