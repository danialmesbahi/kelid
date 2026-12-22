import { ruleDraft } from '@kelid/core/voiceRules';
import { describe, expect, it } from 'vitest';
import { DivarError, divarText, divarToken, fetchDivar, isProperty } from './divar';

// نمونهٔ ساختگی به شکل پاسخ API دیوار (نه دادهٔ آگهی واقعی).
const row = (title: string, value: string) => ({ widget_type: 'UNEXPANDABLE_ROW', data: { title, value } });
function post(deal: 'فروش مسکونی' | 'اجارهٔ مسکونی', rows: object[]) {
  return {
    sections: [
      { section_name: 'BREADCRUMB', widgets: [{ widget_type: 'BREADCRUMB', data: { parent_items: [{ title: 'املاک' }, { title: deal }] } }] },
      {
        section_name: 'TITLE',
        widgets: [
          { widget_type: 'LEGEND_TITLE_ROW', data: { title: 'آپارتمان نوساز نمونه' } },
          { widget_type: 'EXPANDABLE_SECTION', data: { title: 'لحظاتی پیش در تهران، ونک، خ ملاصدرا' } },
        ],
      },
      {
        section_name: 'LIST_DATA',
        widgets: [
          { widget_type: 'GROUP_INFO_ROW', data: { items: [{ title: 'متراژ', value: '۸۵' }, { title: 'ساخت', value: '۱۳۹۸' }, { title: 'اتاق', value: '۲' }] } },
          row('تصویر‌ها برای همین ملک است؟', 'بله'),
          ...rows,
          row('طبقه', '۳ از ۵'),
          { widget_type: 'GROUP_FEATURE_ROW', data: { items: [{ title: 'آسانسور' }, { title: 'پارکینگ ندارد' }, { title: 'انباری' }] } },
        ],
      },
      { section_name: 'DESCRIPTION', widgets: [{ widget_type: 'DESCRIPTION_ROW', data: { text: 'نورگیر و دنج' } }] },
    ],
  };
}

describe('divar link', () => {
  it('does not turn the saying مالک خدا into a contact', () => {
    const body = post('فروش مسکونی', []);
    body.sections.push({ section_name: 'DESCRIPTION', widgets: [{ widget_type: 'DESCRIPTION_ROW', data: { text: 'مالک خدا، بازدید عصر' } }] });
    const text = divarText(body);
    expect(text).toContain('مالک خدا');
    expect(ruleDraft('listing', text, [], 1405).ownerName).toBeUndefined();
  });
  it('accepts only divar ad links', () => {
    expect(divarToken('https://divar.ir/v/آپارتمان-نمونه/AbCd12_x')).toBe('AbCd12_x');
    expect(divarToken(' http://www.divar.ir/v/AbCd12_x?utm=1 ')).toBe('AbCd12_x');
    expect(divarToken('https://divar.ir/s/tehran/buy-apartment')).toBeNull();
    expect(divarToken('https://divar.ir.evil.com/v/x/AbCd12_x')).toBeNull();
    expect(divarToken('https://example.com/v/x/AbCd12_x')).toBeNull();
    expect(divarToken('ftp://divar.ir/v/x/AbCd12_x')).toBeNull();
    expect(divarToken('آپارتمان ونک')).toBeNull();
  });

  it('turns a sale ad into text the rules can fill from', () => {
    const text = divarText(post('فروش مسکونی', [row('قیمت کل', '۹٬۵۰۰٬۰۰۰٬۰۰۰ تومان'), row('قیمت هر متر', '۱۱۱٬۷۶۴٬۷۰۵ تومان')]));
    expect(text).toBe(['فروش', 'آپارتمان نوساز نمونه', 'در محله ونک', 'خیابان ملاصدرا', '۸۵ متر، سال ساخت ۱۳۹۸، ۲ خواب', 'قیمت کل ۹٬۵۰۰٬۰۰۰٬۰۰۰ تومان', 'طبقه ۳ از ۵', 'آسانسور دارد، پارکینگ ندارد، انباری دارد', 'نورگیر و دنج'].join('\n'));
    const f = ruleDraft('listing', text, ['ونک'], 1405);
    expect(f).toMatchObject({ deal: 'sale', area: 85, bedrooms: 2, total: 9_500_000_000, neighborhood: 'ونک', floor: 3, floorsTotal: 5, yearBuilt: 1398 });
  });

  it('reads rent ads and treats free monthly rent as full mortgage', () => {
    const rent = divarText(post('اجارهٔ مسکونی', [row('ودیعه', '۳۰۰٬۰۰۰٬۰۰۰ تومان'), row('اجارهٔ ماهانه', '۱۵٬۰۰۰٬۰۰۰ تومان'), row('ودیعه و اجاره', 'غیر قابل تبدیل')]));
    expect(rent).not.toContain('قابل تبدیل');
    expect(ruleDraft('listing', rent, [], 1405)).toMatchObject({ deal: 'rent', deposit: 300_000_000, rent: 15_000_000 });
    const full = divarText(post('اجارهٔ مسکونی', [row('ودیعه', '۱٬۲۰۰٬۰۰۰٬۰۰۰ تومان'), row('اجارهٔ ماهانه', 'رایگان')]));
    expect(full.split('\n')[0]).toBe('رهن کامل');
    expect(ruleDraft('listing', full, [], 1405)).toMatchObject({ deal: 'full', deposit: 1_200_000_000 });
  });

  it('accepts only real-estate ads', async () => {
    const cat = { sections: [{ section_name: 'BREADCRUMB', widgets: [{ widget_type: 'BREADCRUMB', data: { parent_items: [{ title: 'حیوانات' }, { title: 'گربه' }] } }] }, { section_name: 'TITLE', widgets: [{ widget_type: 'LEGEND_TITLE_ROW', data: { title: 'گربهٔ پرشین' } }] }] };
    expect(isProperty(cat)).toBe(false);
    expect(isProperty(post('فروش مسکونی', []))).toBe(true);
    await expect(fetchDivar('AbCd12_x', (async () => new Response(JSON.stringify(cat))) as unknown as typeof fetch)).rejects.toEqual(new DivarError('not_property'));
  });

  it('maps API failures to clear errors', async () => {
    const reply = (status: number, body = '{}') => (async () => new Response(body, { status })) as unknown as typeof fetch;
    await expect(fetchDivar('AbCd12_x', reply(404))).rejects.toEqual(new DivarError('not_found'));
    await expect(fetchDivar('AbCd12_x', reply(500))).rejects.toEqual(new DivarError('link_failed'));
    await expect(fetchDivar('AbCd12_x', reply(200, 'not json'))).rejects.toEqual(new DivarError('link_failed'));
    await expect(fetchDivar('AbCd12_x', reply(200, '{"sections":[]}'))).rejects.toEqual(new DivarError('not_property'));
    const down = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    await expect(fetchDivar('AbCd12_x', down)).rejects.toEqual(new DivarError('link_failed'));
    const ok = await fetchDivar('AbCd12_x', reply(200, JSON.stringify(post('فروش مسکونی', []))));
    expect(ok.text).toContain('در محله ونک');
    expect(ok.description).toBe('نورگیر و دنج');
  });

  it('uses the approved Kenar endpoint exclusively when a key is configured', async () => {
    const urls: string[] = [];
    const impl: typeof fetch = async (url, options) => {
      urls.push(String(url));
      expect(new Headers(options?.headers).get('x-api-key')).toBe('test-key');
      expect(options?.redirect).toBe('error');
      return Response.json({ category: 'apartment-sell', token: 'abc12345', data: { title: 'آپارتمان', size: 120, description: 'دو خواب', private: 'hidden' } });
    };
    const result = await fetchDivar('abc12345', impl, 'test-key');
    expect(result).toEqual({ text: 'فروش\nآپارتمان\n120 متر\nدو خواب', description: 'دو خواب' });
    expect(urls).toEqual(['https://open-api.divar.ir/v1/open-platform/finder/post/abc12345']);
    await expect(fetchDivar('abc12345', async () => Response.json({ category: 'mobile-phones' }), 'test-key')).rejects.toEqual(new DivarError('not_property'));
    await expect(fetchDivar('abc12345', async () => new Response(null, { status: 403 }), 'test-key')).rejects.toEqual(new DivarError('link_failed'));
    await expect(fetchDivar('abc12345', async () => new Response('آ'.repeat(1_100_000)), 'test-key')).rejects.toEqual(new DivarError('link_failed'));
  });
});
