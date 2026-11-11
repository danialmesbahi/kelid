import { afterEach, describe, expect, it, vi } from 'vitest';
import { bedroomsLabel, buildingAge, buildingAgeLabel, persianYear, pricePerMeter, featuresFor, floorLabel, hasSpec, listingFacts, listingPlace, formatPlaque, formatToman, matchListing, normalizeForSearch, filterListings, seedListings, seedClients, newId } from './index';

describe('persian', () => {
  it('normalizes spacing, letters and digits for search', () => {
    expect(normalizeForSearch('سعادت آباد')).toBe(normalizeForSearch('سعادت‌آباد'));
    expect(normalizeForSearch('كريمي')).toBe(normalizeForSearch('کریمی'));
    expect(normalizeForSearch('۰۲۷')).toBe('027');
  });

  it('formats plaques with three Persian digits', () => {
    expect(formatPlaque(27)).toBe('۰۲۷');
    expect(formatPlaque(null)).toBe('؟');
  });
});

describe('format', () => {
  it('formats toman amounts', () => {
    expect(formatToman(28_000_000_000)).toBe('۲۸ میلیارد');
    expect(formatToman(2_200_000_000)).toBe('۲٫۲ میلیارد');
    expect(formatToman(800_000_000)).toBe('۸۰۰ میلیون');
  });
  it('calls floor zero همکف', () => {
    const l = seedListings[0]!;
    expect(floorLabel({ ...l, floor: 0, floorsTotal: undefined })).toBe('همکف');
    expect(floorLabel({ ...l, floor: 0, floorsTotal: 4 })).toBe('همکف از ۴');
    expect(floorLabel({ ...l, floor: 3, floorsTotal: undefined })).toBe('۳');
    expect(floorLabel({ ...l, floor: undefined })).toBe('—');
  });
  it('joins place without a dangling comma', () => {
    expect(listingPlace({ neighborhood: 'ونک', street: 'ملاصدرا' })).toBe('ونک، ملاصدرا');
    expect(listingPlace({ neighborhood: 'ونک', street: '' })).toBe('ونک');
  });
});

describe('bedrooms', () => {
  it('shows a dash for shops, land and unknown bedroom counts', () => {
    expect(bedroomsLabel({ kind: 'apartment', bedrooms: 2 })).toBe('۲');
    expect(bedroomsLabel({ kind: 'apartment', bedrooms: 0 })).toBe('—');
    expect(bedroomsLabel({ kind: 'shop', bedrooms: 3 })).toBe('—');
  });
});

describe('search', () => {
  it('finds listings by plaque code and neighborhood', () => {
    expect(filterListings(seedListings, { query: '۰۲۷' }).map((l) => l.plaque)).toEqual([27]);
    expect(filterListings(seedListings, { query: 'سعادت آباد' }).length).toBe(2);
  });

  it('puts whole-word matches before matches inside another word', () => {
    const base = seedListings[0]!;
    const punak = { ...base, id: 'p', plaque: 1, neighborhood: 'پونک' };
    const vanak = { ...base, id: 'v', plaque: 2, neighborhood: 'ونک' };
    expect(filterListings([punak, vanak], { query: 'ونک' }).map((l) => l.id)).toEqual(['v', 'p']);
  });
});

describe('match', () => {
  it('scores a perfect match high and a wrong deal type zero', () => {
    const karimi = seedClients[0]!.need;
    const l027 = seedListings.find((l) => l.plaque === 27)!;
    const l031 = seedListings.find((l) => l.plaque === 31)!;
    expect(matchListing(l027, karimi).score).toBeGreaterThanOrEqual(95);
    expect(matchListing(l031, karimi).score).toBe(0);
  });
});

describe('id', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('makes v4 UUIDs even where crypto.randomUUID is missing (phone over plain http)', () => {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    expect(newId()).toMatch(uuid);
    const real = globalThis.crypto;
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array<ArrayBuffer>) => real.getRandomValues(a) });
    const ids = new Set(Array.from({ length: 200 }, () => newId()));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(uuid);
  });
});

describe('fields by property kind', () => {
  const apt = seedListings.find((l) => l.kind === 'apartment')!;
  it('land has no floors or build year, villa no floor or unit', () => {
    expect(['floor', 'floorsTotal', 'unit', 'yearBuilt', 'bedrooms'].some((s) => hasSpec('land', s as never))).toBe(false);
    expect(hasSpec('villa', 'floor')).toBe(false);
    expect(hasSpec('villa', 'unit')).toBe(false);
    expect(hasSpec('shop', 'bedrooms')).toBe(false);
    expect(hasSpec('apartment', 'unit')).toBe(true);
  });
  it('drops other kinds’ amenities but keeps typed and already-saved ones', () => {
    expect(featuresFor('land', ['آسانسور', 'شومینه', 'سند تک‌برگ'])).toEqual(['شومینه', 'سند تک‌برگ']);
    expect(featuresFor('apartment', ['حیاط'], ['حیاط'])).toEqual(['حیاط']);
  });
  it('shows only the facts the kind has; the unit only for the office', () => {
    const l = { ...apt, floor: 3, floorsTotal: 5, unit: 9, yearBuilt: 1400, bedrooms: 2 };
    expect(listingFacts(l, true).map(([k]) => k)).toEqual(['متراژ', 'اتاق خواب', 'طبقه و واحد', 'سال ساخت']);
    expect(listingFacts(l, true)[2]![1]).toBe('۳ از ۵ · واحد ۹');
    expect(listingFacts(l).map(([k]) => k)).toEqual(['متراژ', 'اتاق خواب', 'طبقه', 'سال ساخت']);
    expect(listingFacts({ ...l, kind: 'land' }).map(([k]) => k)).toEqual(['متراژ']);
    expect(listingFacts({ ...l, kind: 'villa' }).map(([k]) => k)).toEqual(['متراژ', 'اتاق خواب', 'تعداد طبقات', 'سال ساخت']);
  });
});

describe('listing form helpers', () => {
  // ۲۰ آبان ۱۴۰۵
  const now = new Date('2026-11-11T10:00:00Z');
  it('reads the Persian year in Tehran', () => {
    expect(persianYear(now)).toBe(1405);
    // ۱ فروردین ۱۴۰۵ ساعت ۰۰:۳۰ تهران هنوز در UTC روز قبل است
    expect(persianYear(new Date('2026-03-20T21:00:00Z'))).toBe(1405);
  });
  it('turns build year into building age', () => {
    expect(buildingAge(1398, now)).toBe(7);
    expect(buildingAge(1405, now)).toBe(0);
    expect(buildingAge(2015, now)).toBe(11);
    expect(buildingAge(139, now)).toBeUndefined();
    expect(buildingAge(1410, now)).toBeUndefined();
    expect(buildingAgeLabel(0)).toBe('نوساز');
    expect(buildingAgeLabel(7)).toBe('۷ ساله');
  });
  it('computes price per meter', () => {
    expect(pricePerMeter(8_500_000_000, 120)).toBe(70_833_000);
    expect(pricePerMeter(0, 120)).toBeUndefined();
    expect(pricePerMeter(1_000_000, 0)).toBeUndefined();
  });
});
