import { describe, expect, it } from 'vitest';
import { purchaseOptions, audienceFor, folderLimit, isFileOnly, planCapacityError, extraPerMonthOf, extraSeatTotal, effectiveSaving, giftText, withDiscount, activePlan, withGlobalDiscount, bestTerm, DEFAULT_CATALOG, planArtKind, decodeLicense, encodeLicense, forSale, licenseInfo, isDowngrade, isEarlyRenewal, monthlyOf, priceOf, quoteOf, dayValueOf, seatsFor, termDays, type LicensePayload } from './plans';

const DAY = 86_400_000;
const now = Date.parse('2026-10-08T12:00:00Z');
const plan = (id: string) => DEFAULT_CATALOG.plans.find((p) => p.id === id)!;
const term = (id: string) => DEFAULT_CATALOG.terms.find((t) => t.id === id)!;
const office = { ...plan('office'), annual: undefined, monthly: 5_000_000, extra: undefined };
const pro = { ...plan('pro'), annual: undefined, seats: 10, monthly: 9_900_000, extra: { monthly: 500_000, max: 50 } };
const solo = plan('solo');
const [month, half, year] = [term('month'), { ...term('half'), gift: 1 }, { ...term('year'), gift: 2 }];

describe('plans', () => {
  it('quotes the exact base and full-price extras for every audience and duration', () => {
    const { plans, terms } = forSale(DEFAULT_CATALOG);
    expect(plans.map(p => [p.id, p.seats])).toEqual([
      ['free', 1], ['personalplus', 1], ['personalpro', 1], ['officeplus', 5], ['office', 5], ['orgplus', 8], ['pro', 8],
    ]);
    expect(plan('free').freeLimits).toEqual({ files: 15, voice: 0, links: 0 });
    for (const [id, monthly, annual, extra] of [
      ['personalplus', 250_000, 2_000_000, 0], ['personalpro', 1_250_000, 12_500_000, 0],
      ['officeplus', 1_000_000, 10_000_000, 0], ['office', 5_000_000, 50_000_000, 0],
      ['orgplus', 1_400_000, 14_000_000, 175_000], ['pro', 6_000_000, 60_000_000, 750_000],
    ] as const) {
      const p = plan(id);
      expect(terms.map(t => priceOf(p, t))).toEqual([monthly, monthly * 6 * 0.9, annual]);
      expect(terms.map(t => priceOf(p, t, p.seats + 1) - priceOf(p, t))).toEqual([extra, extra * 6, extra * 12]);
    }
  });

  it('bills every listed duration and team size in whole thousands of tomans', () => {
    const { plans, terms } = forSale(DEFAULT_CATALOG);
    for (const p of plans) {
      for (let seats = p.seats; seats <= (p.extra?.max ?? p.seats); seats++) {
        for (const t of terms) expect(priceOf(p, t, seats) % 1000).toBe(0);
      }
    }
  });

  it('rounds a discounted base down only once before adding full seats and credit', () => {
    const p = plan('personalplus');
    expect(priceOf(withDiscount(p, 25), month)).toBe(187_000);
    expect(priceOf(withDiscount(p, 25), term('half'))).toBe(1_125_000);
    expect(priceOf(withDiscount(p, 100), month)).toBe(0);
    expect(priceOf(withDiscount({ ...p, monthly: 1000 }, 99), month)).toBe(10);
    const org = { ...plan('orgplus'), monthly: 1_450_000 };
    const current = { plan: 'personalplus', trial: false, expiresAt: new Date(now + DAY).toISOString() };
    expect(quoteOf(current, org, month, now, 12_750, 9, 25)).toMatchObject({
      price: 1_087_000 + 175_000, credit: 12_000, amount: 1_250_000,
    });
  });

  it('keeps the configured extra-seat rate across term, public, shared and private discounts', () => {
    const until = new Date(now + DAY).toISOString();
    for (const id of ['office', 'pro']) {
      const p = { ...plan(id), extra: { monthly: 237_501, max: plan(id).seats + 4 } };
      const shared = withGlobalDiscount(p, { off: 25, until }, now);
      for (const offer of [p, { ...p, discount: 18 }, shared, withDiscount(shared, 80), withDiscount(p, 100)]) {
        for (const t of [...DEFAULT_CATALOG.terms, { ...year, giftDays: 4 }]) {
          const cost = 4 * 237_501 * t.months;
          expect(extraPerMonthOf(offer, t)).toBe(237_501);
          expect(extraSeatTotal(offer, t, p.seats)).toBe(0);
          expect(extraSeatTotal(offer, t, p.seats + 4)).toBe(cost);
          expect(priceOf(offer, t, p.seats + 4)).toBe(priceOf(offer, t) + cost);
        }
      }
    }
  });

  it('separates seat bands from feature access and preserves the full trial', () => {
    expect([1, 2, 5, 6, 7, 8].map(audienceFor)).toEqual(['personal', 'office', 'office', 'org', 'org', 'org']);
    expect(seatsFor(plan('orgplus'), 6)).toBe(8);
    expect(seatsFor(plan('officeplus'), 12)).toBe(5);
    expect(planCapacityError('officeplus', 5, 6)).toBeTruthy();
    expect(planCapacityError('pro', 7)).toBeTruthy();
    for (const p of forSale(DEFAULT_CATALOG).plans) {
      const sub = { plan: p.id, trial: false };
      expect(folderLimit(sub)).toBe(p.freeLimits ? 4 : p.fileLimit ? 15 : undefined);
      expect(isFileOnly(sub)).toBe(!!(p.freeLimits || p.fileLimit));
      expect(folderLimit({ ...sub, trial: true })).toBeUndefined();
    }
    const paid = { plan: 'personalpro', seats: 1, trial: false, expiresAt: new Date(now + DAY).toISOString() };
    expect(isDowngrade(paid, plan('personalpro'), plan('orgplus'), now)).toBe(true);
  });

  it('keeps the original icon choices and chooses named suggestions before capacity', () => {
    expect(DEFAULT_CATALOG.plans.map(planArtKind)).toEqual(['solo', 'solo', 'gem', 'crown', 'office', 'briefcase', 'large', 'towers']);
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

  it('waives only the base with a full code and applies previous credit to any remaining charges', () => {
    const cur = { plan: 'office', trial: false, seats: 5, expiresAt: new Date(now + 5 * DAY).toISOString() };
    const t = { ...month, giftDays: 7 };
    expect(quoteOf(cur, pro, t, now, 160_000, 14, 100)).toMatchObject({
      price: 2_000_000, credit: 800_000, amount: 1_200_000, days: 37, until: now + 37 * DAY,
    });
    expect(quoteOf(cur, pro, t, now, 160_000, 10, 100)).toMatchObject({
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
    expect(bestTerm([month, half, year])).toBe(year);
  });

  it('charges each seat beyond the base of a plan that sells extra seats', () => {
    expect(seatsFor(pro, 15)).toBe(15);
    expect(priceOf(pro, year, 12)).toBe(7_200_000 * 14 + 2 * 500_000 * 12);
    expect(seatsFor(pro, 3)).toBe(pro.seats);
    expect(seatsFor(pro, 9999)).toBe(pro.extra!.max);
    expect(seatsFor(office, 15)).toBe(office.seats);
    expect(monthlyOf(pro, 15)).toBe(pro.monthly + 5 * pro.extra!.monthly);
    expect(priceOf(pro, month, 14)).toBe(11_900_000);
  });

  it('carries paid time forward but closes the trial on activation', () => {
    const in5 = new Date(now + 5 * DAY).toISOString();
    const renew = quoteOf({ plan: 'office', trial: false, expiresAt: in5, seats: 5 }, office, month, now, 160_000);
    expect(renew).toMatchObject({ price: office.monthly, credit: 0, amount: office.monthly, days: 30, until: now + 35 * DAY });
    const trial = { plan: 'office', trial: true, expiresAt: in5 };
    expect(quoteOf(trial, pro, year, now, 160_000)).toMatchObject({ credit: 0, until: now + 426 * DAY });
    expect(quoteOf(trial, office, month, now, 0)).toMatchObject({ credit: 0, until: now + 30 * DAY });
    expect(quoteOf(trial, office, month, now, 0, 5, 100)).toMatchObject({ amount: 0, credit: 0, until: now + 30 * DAY });
  });

  it('offers only higher tiers or more capacity without losing features', () => {
    const { plans } = forSale(DEFAULT_CATALOG);
    const options = (id: string, seats = plan(id).seats, trial = false, days = 5) =>
      purchaseOptions(plans, { plan: id, trial, seats, expiresAt: new Date(now + days * DAY).toISOString() }, plan(id), now);
    const allPaid = plans.filter(p => p.id !== 'free');
    expect(options('office', 5, true).plans).toEqual(allPaid);
    expect(options('free').plans).toEqual(allPaid);
    expect(options('pro', 12, false, 0).plans).toEqual(allPaid);
    const upgrades = (id: string) => options(id).plans.map(p => p.id);
    expect(upgrades('personalplus')).toEqual(['personalpro', 'officeplus', 'office', 'orgplus', 'pro']);
    expect(upgrades('personalpro')).toEqual(['office', 'pro']);
    expect(upgrades('officeplus')).toEqual(['office', 'orgplus', 'pro']);
    expect(upgrades('office')).toEqual(['pro']);
    expect(upgrades('orgplus')).toEqual(['pro']);
    expect(upgrades('pro')).toEqual([]);
    expect(options('orgplus', 12)).toMatchObject({ plans: [{ id: 'pro' }], paidSeats: 12, seatPlan: { id: 'orgplus' } });
    expect(options('pro', 50).seatPlan).toBeUndefined();
    expect(isDowngrade({ plan: 'orgplus', trial: false, seats: 12, expiresAt: new Date(now + DAY).toISOString() }, plan('orgplus'), plan('pro'), now, 8)).toBe(true);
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

  it('keeps lifetime usage on automatic free fallback for trial and paid subscriptions', () => {
    for (const trial of [true, false]) {
      const fallback = { files: 15, voice: 5, links: 10 };
      const p = { ...base, trial, fallback, used: { files: 14, voice: 5, links: 9 } };
      const end = p.exp * 1000;
      expect(licenseInfo(p, end)).toMatchObject({ plan: 'free', seats: 1, readOnly: false, used: p.used });
      expect(licenseInfo({ ...p, used: fallback }, end)).toMatchObject({ plan: 'free', readOnly: true });
      expect(licenseInfo({ ...p, used: fallback }, end - 1).readOnly).toBe(false);
    }
  });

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
