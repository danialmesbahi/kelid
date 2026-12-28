import { describe, expect, it } from 'vitest';
import { guessColumns, parseAmount, parseCsv, sheetRows, sheetTemplate, SHEET_FIELDS } from './sheet';

describe('sheet import', () => {
  it('recognizes the column names offices use', () => {
    expect(guessColumns(['ردیف', 'نوع معامله', 'نوع', 'محله', 'متراژ (متر)', 'قیمت هر متر', 'قیمت', 'رهن', 'اجاره', 'مالک', 'موبایل', 'سال ساخت', 'تعداد طبقات', 'طبقه', 'چیز دیگر'])).toEqual([
      null, 'deal', 'kind', 'neighborhood', 'area', null, 'total', 'deposit', 'monthlyRent', 'ownerName', 'ownerPhone', 'yearBuilt', 'floorsTotal', 'floor', null,
    ]);
    // هر فیلد فقط یک ستون
    expect(guessColumns(['تلفن', 'تلفن مالک'])).toEqual([null, 'ownerPhone']);
    // نمونهٔ دانلودی خودش کامل شناخته می‌شود
    expect(guessColumns(SHEET_FIELDS.map((f) => f.label))).toEqual(SHEET_FIELDS.map((f) => f.field));
  });

  it('recognizes an optional listing title and leaves blank titles automatic', () => {
    const [a, b] = sheetRows([['عنوان ملک', 'محله', 'متراژ', 'قیمت'], [' واحد   جنوبی ', 'ونک', '۸۰', '۵ میلیارد'], ['', 'ونک', '۸۲', '۶ میلیارد']], ['title', 'neighborhood', 'area', 'total'], 1405);
    expect(guessColumns(['عنوان ملک'])).toEqual(['title']);
    expect(a?.listing?.title).toBe('واحد جنوبی');
    expect(b?.listing?.title).toBeUndefined();
  });

  it('reads CSV with quotes, BOM and Excel semicolons', () => {
    expect(parseCsv('\uFEFFمحله,توضیحات\r\nونک,"نورگیر، ""دنج""\nخط دوم"\r\n')).toEqual([['محله', 'توضیحات'], ['ونک', 'نورگیر، "دنج"\nخط دوم']]);
    expect(parseCsv('a;b;c\n1;2;3')).toEqual([['a', 'b', 'c'], ['1', '2', '3']]);
    expect(parseCsv('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
  });

  it('parses Persian money', () => {
    expect(parseAmount('۸٫۵ میلیارد')).toBe(8_500_000_000);
    expect(parseAmount('2,500,000,000')).toBe(2_500_000_000);
    expect(parseAmount('۳ میلیارد و ۲۰۰ میلیون تومان')).toBe(3_200_000_000);
    expect(parseAmount('۴۵۰ میلیون')).toBe(450_000_000);
    expect(parseAmount('100,000,000 ریال')).toBe(10_000_000);
    expect(parseAmount('توافقی')).toBeUndefined();
  });

  it('only imports rows with all amounts for their deal type', () => {
    const table = [
      ['نوع معامله', 'محله', 'متراژ', 'قیمت کل', 'ودیعه', 'اجاره ماهانه'],
      ['فروش', 'ونک', '۷۰', 'توافقی', '۲۰۰ میلیون', '۱۰ میلیون'],
      ['رهن کامل', 'ونک', '۷۰', '۵ میلیارد', '۰', '۱۰ میلیون'],
      ['رهن و اجاره', 'ونک', '۷۰', '', '', '۱۰ میلیون'],
      ['رهن و اجاره', 'ونک', '۷۰', '', '۲۰۰ میلیون', '-۱'],
      ['رهن و اجاره', 'ونک', '۷۰', '', '', ''],
      ['رهن کامل', 'ونک', '۷۰', '', '۳۰۰ میلیون', ''],
    ];
    const rows = sheetRows(table, guessColumns(table[0]!), 1405);
    expect(rows.filter((r) => r.listing)).toHaveLength(1);
    expect(rows[0]!.error).toContain('قیمت کل');
    expect(rows[1]!.error).toContain('رهن کامل');
    expect(rows[2]!.error).toContain('ودیعه');
    expect(rows[3]!.error).toContain('اجاره ماهانه');
    expect(rows[4]!.error).toMatch(/ودیعه.*اجاره ماهانه/);
    expect(rows[5]!.listing).toMatchObject({ deal: 'full', price: { deposit: 300_000_000 } });
  });

  it('turns rows into listings and explains skipped ones', () => {
    const table = parseCsv(sheetTemplate());
    const cols = guessColumns(table[0]!);
    const extra = [
      ['اجاره', 'آپارتمان', 'ونک', '', '', '۸۵٫۵', '۲', 'همکف', '', '۰۲', '', '۵۰۰ میلیون', '۲۰ میلیون', 'خانم احمدی', '۹۱۲۱۱۱۲۲۳۳', '', ''],
      ['', 'زمین', 'لواسان', '', '', '500', '', '', '', '2015', '', '۲ میلیارد', '', '', '12345', '', ''],
      ['فروش', '', '', '', '', '90', '', '', '', '', '', '', '', '', '', '', ''],
      ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    ];
    const rows = sheetRows([...table, ...extra], cols, 1405);
    expect(rows).toHaveLength(4);
    expect(rows[0]!.listing).toMatchObject({ deal: 'sale', kind: 'apartment', neighborhood: 'سعادت‌آباد', street: 'سرو', area: 120, bedrooms: 2, floor: 3, floorsTotal: 5, yearBuilt: 1398, price: { total: 8_500_000_000 }, owner: { name: 'آقای رضایی', phone: '09121234567' }, features: ['پارکینگ', 'انباری', 'آسانسور'] });
    expect(rows[1]!.listing).toMatchObject({ deal: 'rent', area: 85.5, floor: 0, yearBuilt: 1402, price: { deposit: 500_000_000, monthlyRent: 20_000_000 }, owner: { phone: '09121112233' } });
    // بی نوع معامله و فقط ودیعه: رهن کامل؛ شمارهٔ خراب کنار می‌رود ولی فایل وارد می‌شود
    expect(rows[2]!.listing).toMatchObject({ deal: 'full', kind: 'land', yearBuilt: 1394, price: { deposit: 2_000_000_000 }, owner: { phone: '' } });
    expect(rows[2]!.notes).toEqual(['شماره مالک درست نبود و وارد نشد']);
    expect(rows[3]).toMatchObject({ line: 5, error: 'محله ندارد' });
  });
});
