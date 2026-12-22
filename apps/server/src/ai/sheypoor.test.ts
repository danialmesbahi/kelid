import { ruleDraft } from '@kelid/core/voiceRules';
import { describe, expect, it } from 'vitest';
import { DivarError } from './divar';
import { fetchSheypoor, isSheypoorProperty, sheypoorDescription, sheypoorId, sheypoorText } from './sheypoor';

// نمونهٔ ساختگی به شکل پاسخ API شیپور (نه دادهٔ آگهی واقعی).
const attr = (key: string, value: string) => ({ id: '1', key, value });
function listing(deal: 'sale' | 'rent', rows: object[], price: object[] | null = null) {
  const cat = deal === 'sale' ? 'خرید و فروش خانه و آپارتمان' : 'رهن و اجاره خانه و آپارتمان';
  return {
    data: {
      type: 'publicListingDetails',
      attributes: {
        title: deal === 'sale' ? 'فروش آپارتمان 85 متر در ونک' : 'اجاره آپارتمان 85 متر در ونک',
        categoryId: deal === 'sale' ? 43604 : 43606,
        price,
        breadcrumbs: [
          { title: 'استان تهران', type: 'region' },
          { title: 'تهران', type: 'city' },
          { title: 'املاک', type: 'category' },
          { title: cat, type: 'category' },
          { title: 'ونک', type: 'neighbourhood' },
        ],
        attributes: [
          attr('متراژ', '85'),
          attr('نوع ملک', 'آپارتمان'),
          attr('تعداد اتاق', '2'),
          ...rows,
          attr('پارکینگ', 'دارد'),
          attr('انباری', 'ندارد'),
          attr('آسانسور', 'دارد'),
          attr('سن بنا', '7 سال'),
        ],
        description: 'نورگیر و دنج\nبازدید همه روزه <br><span class="blue link  dir-ltr">0912XXX1234(نمایش کامل)</span>',
      },
    },
  };
}

describe('sheypoor link', () => {
  it('keeps the original saying without setting an owner name', () => {
    const body = listing('sale', []);
    body.data.attributes.description = 'مالِک خداست، بازدید عصر';
    const text = sheypoorText(body, 1405);
    expect(sheypoorDescription(body)).toBe(body.data.attributes.description);
    expect(ruleDraft('listing', text, [], 1405).ownerName).toBeUndefined();
  });
  it('accepts only sheypoor ad links', () => {
    expect(sheypoorId('https://www.sheypoor.com/v/فروش-آپارتمان-85-متر-469132551.html')).toBe('469132551');
    expect(sheypoorId(' http://sheypoor.com/v/%D9%81%D8%B1%D9%88%D8%B4-469132551.html?utm=1 ')).toBe('469132551');
    expect(sheypoorId('https://www.sheypoor.com/s/tehran/real-estate')).toBeNull();
    expect(sheypoorId('https://www.sheypoor.com.evil.com/v/x-469132551.html')).toBeNull();
    expect(sheypoorId('https://divar.ir/v/x/AbCd12_x')).toBeNull();
    expect(sheypoorId('آپارتمان ونک')).toBeNull();
  });

  it('turns a sale ad into text the rules can fill from', () => {
    const text = sheypoorText(
      listing('sale', [attr('طبقه ملک', '3'), attr('قیمت هر متر', '111,000,000')], [{ amount: 9_500_000_000, currency: 'تومان' }]),
      1405,
    );
    expect(text.split('\n').slice(0, 7)).toEqual([
      'فروش',
      'فروش آپارتمان 85 متر در ونک',
      'در محله ونک',
      '۸۵ متر، سال ساخت ۱۳۹۸، ۲ خواب',
      'قیمت کل ۹٬۵۰۰٬۰۰۰٬۰۰۰ تومان',
      'طبقه ۳',
      'آسانسور دارد، پارکینگ دارد، انباری ندارد',
    ]);
    expect(text).not.toContain('XXX');
    expect(ruleDraft('listing', text, ['ونک'], 1405)).toMatchObject({
      deal: 'sale',
      area: 85,
      bedrooms: 2,
      total: 9_500_000_000,
      neighborhood: 'ونک',
      floor: 3,
      yearBuilt: 1398,
    });
  });

  it('reads rent ads and treats no monthly rent as full mortgage', () => {
    const rent = sheypoorText(listing('rent', [attr('رهن', '400,000,000 تومان'), attr('اجاره', '45,000,000 تومان')]), 1405);
    expect(rent.split('\n')[0]).toBe('رهن و اجاره');
    expect(ruleDraft('listing', rent, [], 1405)).toMatchObject({ deal: 'rent', deposit: 400_000_000, rent: 45_000_000 });
    // طبقه‌ای که فقط در توضیحات آمده
    const withFloor = listing('rent', [attr('رهن', '400,000,000 تومان')]);
    withFloor.data.attributes.description = 'طبقه ملک: 4\nنورگیر';
    expect(sheypoorText(withFloor, 1405)).toContain('طبقه ۴');
    const full = sheypoorText(listing('rent', [attr('رهن', '1,200,000,000 تومان'), attr('اجاره', '0 تومان')]), 1405);
    expect(full.split('\n')[0]).toBe('رهن کامل');
    expect(ruleDraft('listing', full, [], 1405)).toMatchObject({ deal: 'full', deposit: 1_200_000_000 });
  });

  it('keeps the ad description without html or the masked phone', () => {
    expect(sheypoorDescription(listing('sale', []))).toBe('نورگیر و دنج\nبازدید همه روزه');
  });

  it('accepts only real-estate ads and maps API failures', async () => {
    const car = { data: { attributes: { title: 'پراید', breadcrumbs: [{ title: 'وسایل نقلیه', type: 'category' }] } } };
    expect(isSheypoorProperty(car)).toBe(false);
    expect(isSheypoorProperty(listing('sale', []))).toBe(true);
    const reply = (status: number, body = '{}') => (async () => new Response(body, { status })) as unknown as typeof fetch;
    await expect(fetchSheypoor('469132551', 1405, reply(200, JSON.stringify(car)))).rejects.toEqual(new DivarError('not_property'));
    await expect(fetchSheypoor('469132551', 1405, reply(404))).rejects.toEqual(new DivarError('not_found'));
    await expect(fetchSheypoor('469132551', 1405, reply(500))).rejects.toEqual(new DivarError('link_failed'));
    await expect(fetchSheypoor('469132551', 1405, reply(200, 'not json'))).rejects.toEqual(new DivarError('link_failed'));
    const ok = await fetchSheypoor('469132551', 1405, reply(200, JSON.stringify(listing('sale', []))));
    expect(ok.text).toContain('در محله ونک');
    expect(ok.description).toBe('نورگیر و دنج\nبازدید همه روزه');
  });
});
