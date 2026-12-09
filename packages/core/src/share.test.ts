import { describe, expect, it } from 'vitest';
import { listingShareSections, listingShareText, seedListings, type Listing } from './index';

const base = seedListings.find((l) => l.deal === 'sale')!;

describe('listing share', () => {
  it('groups the specs and never leaks office-only data', () => {
    const l: Listing = { ...base, address: 'نشانی محرمانه', unit: 7, owner: { name: 'مالک', phone: '09121112233' }, description: 'نورگیر و دنج' };
    const text = listingShareText(l, 'املاک نمونه', 'تهران');
    for (const title of ['📍 موقعیت', '💰 قیمت', '📐 مشخصات', '✨ امکانات', '📝 توضیحات']) expect(text).toContain(title);
    expect(text).toContain('قیمت هر متر');
    expect(text).toContain('🏢 املاک نمونه');
    expect(text).toContain('تهران، ');
    expect(text).not.toContain('نشانی محرمانه');
    expect(text).not.toContain('09121112233');
    expect(text).not.toContain('مالک');
    expect(text).not.toContain('واحد');
  });

  it('shows rent prices and skips empty sections', () => {
    const l: Listing = { ...base, deal: 'rent', kind: 'land', features: [], description: undefined, price: { deposit: 500_000_000, monthlyRent: 20_000_000 }, convertRate: 3_000_000 };
    const titles = listingShareSections(l).map((s) => s.title);
    expect(titles).not.toContain('امکانات');
    expect(titles).not.toContain('توضیحات');
    const text = listingShareText(l);
    expect(text).toContain('ودیعه: ۵۰۰ میلیون تومان');
    expect(text).toContain('اجاره ماهانه: ۲۰ میلیون تومان');
    expect(text).toContain('قابل تبدیل');
    // زمین اتاق خواب و طبقه ندارد
    expect(text).not.toContain('اتاق خواب');
    expect(text).not.toContain('طبقه');
  });
});
