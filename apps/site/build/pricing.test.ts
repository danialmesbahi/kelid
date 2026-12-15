import { describe, expect, it } from 'vitest';
import { DEFAULT_CATALOG, PLAN_ICONS, planArtKind, priceOf, type PlanArtKind } from '../../../packages/core/src/plans';
import { formatGrouped } from '../../../packages/core/src/format';
import { catalogOffers, pricingHtml } from './pricing';

describe('plan cards', () => {
  it('shows the effective extra seat price for each period and counts the actual access days', () => {
    const html = pricingHtml(DEFAULT_CATALOG, 14);
    expect(html).toContain('class="plan-extra per per-month">هر نفر اضافه ماهی ۵۰۰٬۰۰۰ تومان');
    expect(html).toContain('class="plan-extra per per-half">هر نفر اضافه ماهی ۴۰۰٬۰۰۰ تومان');
    expect(html).toContain('class="plan-extra per per-year">هر نفر اضافه ماهی ۳۵۰٬۰۰۰ تومان');
    expect(html).toContain('۱۰۰٬۸۰۰٬۰۰۰ تومان برای ۱۴ ماه<br>روزی حدود ۲۳۷ هزار تومان');
    expect(html.match(/class="plan-extra /g)).toHaveLength(3);
  });

  it('uses the checkout difference for custom periods even when the server sends the old default text', () => {
    const plan = {
      ...DEFAULT_CATALOG.plans[2]!,
      extra: { monthly: 732_000, max: 28 },
      features: ['تا ۱۰ همکار؛ هر نفر بیشتر ماهی ۵۰۰ هزار تومان', 'کار کامل بدون اینترنت', 'ویژگی سفارشی'],
    };
    const term = { id: 'season', name: 'فصلی', months: 3, gift: 1, off: 12 };
    const monthly = (priceOf(plan, term, plan.seats + 1) - priceOf(plan, term)) / (term.months + term.gift);
    const html = pricingHtml({ plans: [plan], terms: [term] }, 14);
    expect(html).toContain(`هر نفر اضافه ماهی ${formatGrouped(monthly)} تومان، تا ۲۸ نفر`);
    expect(html).toContain('ویژگی سفارشی');
    expect(html).toContain('دسترسی آفلاین به فایل‌های ذخیره‌شده');
    expect(html).not.toMatch(/۵۰۰ هزار تومان|کار کامل بدون اینترنت/);
  });

  it('renders old plan copy without the mark over heh and preserves other letters and source values', () => {
    const plan = { ...DEFAULT_CATALOG.plans[0]!, name: 'ویژ\u06c0 2', features: ['شماره\u0654 مالک', 'تأیید مدیر'] };
    const html = pricingHtml({ plans: [plan], terms: DEFAULT_CATALOG.terms }, 14);
    expect(html).toContain('ویژه ۲');
    expect(html).toContain('شماره مالک');
    expect(html).toContain('تأیید مدیر');
    expect(plan.features[0]).toBe('شماره\u0654 مالک');
  });

  it('keeps the original icon choices and chooses named suggestions before capacity', () => {
    expect(DEFAULT_CATALOG.plans.map(planArtKind)).toEqual(['solo', 'office', 'large']);
    expect(planArtKind({ name: 'دفتر طلايي', seats: 1 })).toBe('crown');
    expect(planArtKind({ name: 'حرفه‌ای', seats: 1 })).toBe('briefcase');
    expect(planArtKind({ name: 'دفتر الماس', seats: 18, icon: 'pin' })).toBe('pin');
    expect(planArtKind({ name: 'ناشناس', seats: 18 })).toBe('large');
  });

  it('renders every built-in icon and escapes vendor text', () => {
    const icons = Object.keys(PLAN_ICONS) as PlanArtKind[];
    expect(icons).toHaveLength(15);
    for (const icon of icons) {
      const plan = { ...DEFAULT_CATALOG.plans[0]!, icon, name: '<script>', features: ['<img>', 'امکان 2'] };
      const catalog = { plans: [plan], terms: DEFAULT_CATALOG.terms };
      const html = pricingHtml(catalog, 14);
      expect(html).toContain(`data-plan-icon="${icon}"`);
      expect(html).toContain('امکان ۲');
      expect(html).not.toMatch(/<script>|<img>/);
      expect(catalogOffers(catalog).offerCount).toBe(1);
    }
  });
});
