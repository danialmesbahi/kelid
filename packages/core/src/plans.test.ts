import { describe, expect, it } from 'vitest';
import { effectiveSaving, giftText, withDiscount, activePlan, withGlobalDiscount, bestTerm, DEFAULT_CATALOG, planArtKind, decodeLicense, encodeLicense, forSale, licenseInfo, isDowngrade, isEarlyRenewal, monthlyOf, priceOf, quoteOf, dayValueOf, seatsFor, termDays, type LicensePayload } from './plans';

const DAY = 86_400_000;
const now = Date.parse('2026-10-08T12:00:00Z');
const plan = (id: string) => DEFAULT_CATALOG.plans.find((p) => p.id === id)!;
const term = (id: string) => DEFAULT_CATALOG.terms.find((t) => t.id === id)!;
const office = plan('office');
const pro = plan('pro');
const solo = plan('solo');
const [month, half, year] = [term('month'), term('half'), term('year')];

describe('plans', () => {
  it('keeps the original icon choices and chooses named suggestions before capacity', () => {
    expect(DEFAULT_CATALOG.plans.map(planArtKind)).toEqual(['solo', 'office', 'large']);
    expect(planArtKind({ name: 'دفتر طلايي', seats: 1 })).toBe('crown');
    expect(planArtKind({ name: 'حرفه‌ای', seats: 1 })).toBe('briefcase');
    expect(planArtKind({ name: 'دفتر الماس', seats: 18, icon: 'pin' })).toBe('pin');
    expect(planArtKind({ name: 'ناشناس', seats: 18 })).toBe('large');
  });

  it('falls back to the other public discount at expiry, including in a cached catalog', () => {
    const early = new Date(now + DAY).toISOString();
    const late = new Date(now + 2 * DAY).toISOString();
    const plan = { ...solo, discount: 12, discountUntil: late };
    const global = withGlobalDiscount(plan, { off: 20, until: early }, now);
    expect(global.discount).toBe(20);
    expect(activePlan(global, now + DAY)).toEqual(plan);
    expect(activePlan(global, now + 2 * DAY)).toEqual(solo);
    const local = withGlobalDiscount({ ...solo, discount: 25, discountUntil: early }, { off: 12, until: late }, now);
    expect(local.discount).toBe(25);
    expect(activePlan(local, now + DAY)).toEqual(plan);
    expect(withGlobalDiscount(plan, { off: 12, until: early }, now)).toEqual(plan);
    expect(withGlobalDiscount(plan, { off: 25, until: early }, now + DAY)).toEqual(plan);
  });

  it('chooses a single percentage and grants exact extra days without charging for them', () => {
    const t = { ...month, months: 3, off: 10, giftDays: 7 };
    const publicPlan = { ...solo, discount: 15 };
    expect(priceOf(publicPlan, t)).toBe(5_100_000);
    expect(priceOf(withDiscount(publicPlan, 5), t)).toBe(5_100_000);
    expect(priceOf(withDiscount(publicPlan, 20), t)).toBe(4_800_000);
    expect(priceOf({ ...solo, discount: 5 }, t)).toBe(5_400_000);
    expect(termDays(t)).toBe(98);
    expect(giftText({ ...t, gift: 1 })).toBe('۱ ماه و ۷ روز هدیه');
    expect(effectiveSaving(publicPlan, t)).toBe(21);
    expect(quoteOf({ plan: 'office', trial: true, expiresAt: new Date(now).toISOString() }, publicPlan, t, now, 0)).toMatchObject({ days: 98, amount: 5_100_000, until: now + 98 * DAY });
  });

  it('covers extra seats with a full code and keeps unused paid days on upgrade', () => {
    const cur = { plan: 'office', trial: false, seats: 5, expiresAt: new Date(now + 5 * DAY).toISOString() };
    const t = { ...month, giftDays: 7 };
    expect(quoteOf(cur, pro, t, now, 160_000, 14, 100)).toMatchObject({
      price: 0, credit: 0, amount: 0, days: 37, until: now + 42 * DAY,
    });
    expect(priceOf(withDiscount(office, 1), month)).toBe(4_950_000);
    expect(priceOf(withDiscount(office, 99), month)).toBe(50_000);
    expect(effectiveSaving(withDiscount(office, 99), { ...month, giftDays: 60 })).toBe(99);
  });

  it('applies the code once and converts surplus credit at the price before the code', () => {
    const cur = { plan: 'office', trial: false, seats: 5, expiresAt: new Date(now + 20 * DAY).toISOString() };
    const q = quoteOf(cur, pro, month, now, 160_000, 10, 99);
    expect(q).toMatchObject({ price: 99_000, credit: 3_200_000, amount: 0, days: 39, until: now + 39 * DAY });
  });

  it('keeps small customized prices payable after discounts', () => {
    const promo = { ...month, off: 10 };
    expect(priceOf({ ...solo, monthly: 1000 }, promo)).toBe(900);
    expect(priceOf({ ...solo, monthly: 30000 }, promo)).toBe(27000);
  });

  it('discounts longer terms and adds their gift months', () => {
    expect(priceOf(office, month)).toBe(office.monthly);
    expect(priceOf(office, half)).toBe(26_950_000);
    expect(priceOf(office, year)).toBe(51_100_000);
    expect([termDays(month), termDays(half), termDays(year)]).toEqual([30, 213, 426]);
    expect(new Set(DEFAULT_CATALOG.plans.map((p) => p.id)).size).toBe(DEFAULT_CATALOG.plans.length);
    expect(bestTerm(DEFAULT_CATALOG.terms)).toBe(year);
  });

  it('charges each seat beyond the base of a plan that sells extra seats', () => {
    expect(seatsFor(pro, 15)).toBe(15);
    expect(priceOf(pro, year, 12)).toBe((7_200_000 + 2 * 350_000) * 14);
    expect(seatsFor(pro, 3)).toBe(pro.seats);
    expect(seatsFor(pro, 9999)).toBe(pro.extra!.max);
    expect(seatsFor(office, 15)).toBe(office.seats);
    expect(monthlyOf(pro, 15)).toBe(pro.monthly + 5 * pro.extra!.monthly);
    expect(priceOf(pro, month, 14)).toBe(11_900_000);
  });

  it('adds a period after the remaining days of the same plan or the trial', () => {
    const in5 = new Date(now + 5 * DAY).toISOString();
    const renew = quoteOf({ plan: 'office', trial: false, expiresAt: in5, seats: 5 }, office, month, now, 160_000);
    expect(renew).toMatchObject({ price: office.monthly, credit: 0, amount: office.monthly, days: 30, until: now + 35 * DAY });
    // روزهای آزمایشی کامل می‌مانند، حتی با پلن دیگر، و اعتباری حساب نمی‌شود.
    expect(quoteOf({ plan: 'office', trial: true, expiresAt: in5 }, pro, year, now, 160_000)).toMatchObject({ credit: 0, until: now + 5 * DAY + 426 * DAY });
  });

  it('starts from now when the subscription already ended', () => {
    const ago = new Date(now - 40 * DAY).toISOString();
    expect(quoteOf({ plan: 'office', trial: false, expiresAt: ago, seats: 5 }, pro, month, now, 160_000)).toMatchObject({ credit: 0, amount: pro.monthly, until: now + 30 * DAY });
  });

  it('takes the unused days of the current plan off the price of an upgrade', () => {
    const in10 = new Date(now + 10 * DAY + 3 * 3_600_000).toISOString();
    const cur = { plan: 'office', trial: false, expiresAt: in10, seats: 5 };
    const rate = dayValueOf(office.monthly, 0, 30);
    const up = quoteOf(cur, pro, month, now, rate);
    // فقط روزهای کامل، گرد به پایین تا هزار تومان؛ دورهٔ تازه از امروز.
    expect(up).toMatchObject({ daysLeft: 10, credit: 1_666_000, amount: pro.monthly - 1_666_000, days: 30, until: now + 30 * DAY });
    // نفر بیشتر روی همان پلن هم تغییر است.
    expect(quoteOf({ plan: 'pro', trial: false, expiresAt: in10, seats: 12 }, pro, month, now, 300_000, 14).credit).toBe(3_000_000);
  });

  it('turns credit beyond the price into extra days instead of a refund', () => {
    const in300 = new Date(now + 300 * DAY).toISOString();
    const q = quoteOf({ plan: 'office', trial: false, expiresAt: in300, seats: 5 }, solo, month, now, 120_000);
    expect(q).toMatchObject({ credit: 36_000_000, amount: 0, days: 30 + Math.floor((34_000_000 * 30) / solo.monthly) });
    expect(q.until).toBe(now + q.days * DAY);
    // نرخ نامعلوم: روزهای مانده مثل قبل سر جایش.
    expect(quoteOf({ plan: 'gone', trial: false, expiresAt: in300 }, office, month, now, 0)).toMatchObject({ credit: 0, until: now + 330 * DAY });
  });

  it('blocks a cheaper plan until the paid period ends', () => {
    const in10 = new Date(now + 10 * DAY).toISOString();
    const cur = { plan: 'office', trial: false, expiresAt: in10, seats: 5 };
    expect(isDowngrade(cur, office, solo, now)).toBe(true);
    expect(isDowngrade(cur, office, pro, now)).toBe(false);
    expect(isDowngrade(cur, office, office, now)).toBe(false);
    expect(isDowngrade({ ...cur, plan: 'pro', seats: 14 }, pro, pro, now, 12)).toBe(true);
    expect(isDowngrade({ ...cur, trial: true }, office, solo, now)).toBe(false);
    expect(isDowngrade({ ...cur, expiresAt: new Date(now - DAY).toISOString() }, office, solo, now)).toBe(false);
  });

  it('renews the same plan only after it ended', () => {
    const cur = { plan: 'office', trial: false, expiresAt: new Date(now + 10 * DAY).toISOString(), seats: 5 };
    expect(isEarlyRenewal(cur, office, now)).toBe(true);
    expect(isEarlyRenewal(cur, pro, now)).toBe(false);
    expect(isEarlyRenewal({ ...cur, expiresAt: new Date(now - DAY).toISOString() }, office, now)).toBe(false);
    expect(isEarlyRenewal({ ...cur, trial: true }, office, now)).toBe(false);
  });

  it('values a day of a purchase by its full price, credit included', () => {
    expect(dayValueOf(3_000_000, 2_000_000, 50)).toBe(100_000);
    expect(dayValueOf(1, 0, 0)).toBe(0);
  });
});

describe('catalog', () => {
  it('offers only what is not hidden, and picks the cheapest month as the best term', () => {
    const c = { plans: [office, { ...pro, hidden: true }], terms: [month, { ...year, hidden: true }, half] };
    expect(forSale(c)).toEqual({ plans: [office], terms: [month, half] });
    expect(bestTerm(forSale(c).terms)).toBe(half);
    expect(bestTerm([])).toBeUndefined();
  });
});

describe('license', () => {
  const base: LicensePayload = {
    v: 1,
    off: 'o1',
    plan: 'office',
    seats: 5,
    trial: false,
    exp: (now + 30 * DAY) / 1000,
    iat: now / 1000,
    chk: (now + 14 * DAY) / 1000,
  };

  it('round-trips the signed part', () => {
    const body = encodeLicense(base);
    const d = decodeLicense(`${body}.AAAA`);
    expect(d?.payload).toEqual(base);
    expect(d?.body).toBe(body);
    expect(decodeLicense('nope')).toBeNull();
    expect(decodeLicense(`${body}.AA.x`)).toBeNull();
  });

  it('only warns for the last 72 hours of a trial and preserves paid and suspended states', () => {
    const trial = { ...base, trial: true, exp: (now + 14 * DAY) / 1000 };
    expect(licenseInfo(trial, now + 7 * DAY)).toMatchObject({ daysLeft: 7, phase: 'trial', readOnly: false });
    expect(licenseInfo(trial, now + 11 * DAY - 1)).toMatchObject({ daysLeft: 4, phase: 'trial', readOnly: false });
    expect(licenseInfo(trial, now + 11 * DAY)).toMatchObject({ daysLeft: 3, phase: 'ending', readOnly: false });
    expect(licenseInfo(trial, now + 14 * DAY)).toMatchObject({ daysLeft: 0, phase: 'expired', readOnly: true });
    expect(licenseInfo({ ...trial, sus: true }, now)).toMatchObject({ phase: 'suspended', readOnly: true });
    expect(licenseInfo({ ...trial, trial: false }, now + 7 * DAY).phase).toBe('ending');
  });

  it('tells the phase', () => {
    expect(licenseInfo(base, now)).toMatchObject({ phase: 'active', readOnly: false, daysLeft: 30 });
    expect(licenseInfo({ ...base, trial: true }, now).phase).toBe('trial');
    // بی اینترنت ماندن (گذشتن از chk) ثبت را نمی‌بندد؛ فقط پایان اشتراک می‌بندد.
    expect(licenseInfo(base, now + 25 * DAY)).toMatchObject({ phase: 'ending', readOnly: false });
    expect(licenseInfo({ ...base, chk: base.exp }, now + 24 * DAY)).toMatchObject({ phase: 'ending', daysLeft: 6, readOnly: false });
    expect(licenseInfo(base, now + 31 * DAY)).toMatchObject({ phase: 'expired', readOnly: true, daysLeft: 0 });
    expect(licenseInfo({ ...base, sus: true }, now)).toMatchObject({ phase: 'suspended', readOnly: true });
  });
});
