import { describe, expect, it } from 'vitest';
import type { Client, Deal, Listing, Visit } from './model';
import { officeReport, periodStart } from './reports';
import { seedClients, seedListings } from './seed';

// ۲۰ آبان ۱۴۰۵، ظهر تهران
const NOW = new Date('2026-11-11T08:30:00Z');
const at = (day: string) => `${day}T08:00:00.000Z`;

const listing = (over: Partial<Listing>): Listing => ({ ...seedListings[0]!, ...over });
const client = (over: Partial<Client>): Client => ({ ...seedClients[0]!, ...over });
const deal = (over: Partial<Deal>): Deal => ({ id: 'd', listingId: 'l', stage: 'talking', checklist: [], createdAt: at('2026-10-01'), updatedAt: at('2026-10-01'), ...over });
const visit = (startsAt: string, kind: Visit['kind'] = 'visit'): Visit => ({ id: startsAt, kind, title: '', startsAt, endsAt: startsAt, done: false });

describe('office report', () => {
  it('starts each period on a Jalali month', () => {
    expect(periodStart('month', '2026-11-11')).toBe('2026-10-23'); // ۱ آبان
    expect(periodStart('quarter', '2026-11-11')).toBe('2026-08-23'); // ۱ شهریور
    expect(periodStart('year', '2026-11-11')).toBe('2026-03-21'); // ۱ فروردین
  });

  it('counts this month and keeps six months of income', () => {
    const r = officeReport(
      {
        listings: [
          listing({ id: 'a', deal: 'sale', status: 'active', neighborhood: 'تجریش', createdAt: at('2026-10-25') }),
          listing({ id: 'b', deal: 'rent', status: 'reserved', neighborhood: 'تجريش', createdAt: at('2026-09-01') }),
          listing({ id: 'c', deal: 'full', status: 'archived', neighborhood: 'ونک', createdAt: at('2026-10-30') }),
        ],
        clients: [
          client({ id: 'x', temperature: 'hot', waitingForNews: true, createdAt: at('2026-11-01'), need: { deal: 'full', kinds: [], neighborhoods: ['ونک'] } }),
          client({ id: 'y', temperature: 'cold', waitingForNews: false, createdAt: at('2026-07-01'), need: { deal: 'rent', kinds: [], neighborhoods: ['تجریش', 'تجريش'] } }),
        ],
        deals: [
          deal({ id: '1', stage: 'done', closedAt: at('2026-11-02'), commissionBuyer: 10_000_000, commissionSeller: 5_000_000 }),
          deal({ id: '2', stage: 'done', closedAt: at('2026-09-10'), commissionBuyer: 8_000_000 }),
          deal({ id: '3', stage: 'deposit' }),
          deal({ id: '4', stage: 'lost', updatedAt: at('2026-11-05') }),
          deal({ id: '5', stage: 'lost', updatedAt: at('2026-08-05') }),
        ],
        visits: [visit(at('2026-11-03')), visit(at('2026-11-20')), visit(at('2026-11-04'), 'call'), visit(at('2026-10-01'))],
      },
      'month',
      NOW,
    );
    expect(r).toMatchObject({ from: '2026-10-23', newListings: 2, newClients: 1, visits: 1, closed: 1, income: 15_000_000 });
    expect(r.stock).toEqual({ sale: 1, rent: 1, full: 0 });
    expect(r.stages).toEqual({ talking: 0, deposit: 1, signed: 0, done: 1, lost: 1 });
    expect(r.months.map((m) => m.label)).toEqual(['خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان']);
    expect(r.months.at(-1)).toMatchObject({ income: 15_000_000, closed: 1 });
    expect(r.months.at(-3)).toMatchObject({ income: 8_000_000, closed: 1 });
    // ی عربی همان محله است و یک مشتری با دو نوشتار یک بار شمرده می‌شود
    expect(r.places[0]).toEqual({ name: 'تجریش', listings: 2, clients: 1 });
    expect(r.places).toContainEqual({ name: 'ونک', listings: 0, clients: 1 });
    expect(r.clients).toMatchObject({ hot: 1, warm: 0, cold: 1, waiting: 1, noMatch: 1 });
    // یک تمام‌شده و یک منصرف در این ماه
    expect(r.winRate).toBe(50);
    expect(r.avgDays).toBe(32);
    expect(r.kinds).toEqual([{ kind: seedListings[0]!.kind, count: 2 }]);
  });

  it('compares with the same days of the previous period', () => {
    const r = officeReport(
      {
        listings: [],
        clients: [],
        deals: [
          deal({ id: 'now', stage: 'done', closedAt: at('2026-11-05'), commissionBuyer: 3 }),
          // ۵ مهر: در همان ۲۰ روز اول ماه قبل
          deal({ id: 'early', stage: 'done', closedAt: at('2026-09-27'), commissionBuyer: 2 }),
          // ۲۸ مهر: بعد از روزی که امروز در آن هستیم، پس در مقایسه نمی‌آید
          deal({ id: 'late', stage: 'done', closedAt: at('2026-10-20'), commissionBuyer: 7 }),
          deal({ id: 'open', stage: 'signed', commissionSeller: 4, dueDay: '2026-11-15', listingId: 'x' }),
          deal({ id: 'past', stage: 'deposit', dueDay: '2026-11-01' }),
        ],
        visits: [],
      },
      'month',
      NOW,
    );
    expect(r.prev).toMatchObject({ closed: 1, income: 2 });
    expect(r.pending).toBe(4);
    expect(r.upcoming).toEqual([{ dealId: 'open', listingId: 'x', day: '2026-11-15' }]);
  });

  it('flags files that need work and credits each colleague', () => {
    const old = at('2026-09-01');
    const r = officeReport(
      {
        listings: [
          listing({ id: 'p', status: 'active', photoCount: 0, updatedAt: old, createdBy: 'u1', createdAt: at('2026-11-01') }),
          listing({ id: 'q', status: 'active', photoCount: 3, updatedAt: at('2026-11-10'), createdBy: 'u2', createdAt: at('2026-11-02') }),
          listing({ id: 'z', status: 'archived', photoCount: 0, updatedAt: old }),
        ],
        clients: [client({ createdBy: 'u2', createdAt: at('2026-11-03') })],
        deals: [deal({ listingId: 'p', stage: 'done', closedAt: at('2026-11-06') })],
        visits: [visit(at('2026-11-03')), { ...visit(at('2026-11-04')), listingId: 'q' }, { ...visit(at('2026-11-05')), listingId: 'q' }, { ...visit(at('2026-11-06')), listingId: 'p' }],
      },
      'month',
      NOW,
    );
    expect(r.health).toEqual({ noPhoto: 1, stale: 1 });
    expect(r.unvisited).toBe(0);
    expect(r.averages.area).toBe(seedListings[0]!.area);
    expect(r.averages.rent).toBeNull();
    expect(r.months.at(-1)!.visits).toBe(4);
    expect(r.topVisited).toEqual([{ listingId: 'q', visits: 2 }, { listingId: 'p', visits: 1 }]);
    expect(r.byMember).toEqual([
      { id: 'u1', listings: 1, clients: 0, closed: 1 },
      { id: 'u2', listings: 1, clients: 1, closed: 0 },
    ]);
  });

  it('widens to the whole year', () => {
    const r = officeReport({ listings: [], clients: [], deals: [deal({ stage: 'done', closedAt: at('2026-04-01'), commissionSeller: 1 })], visits: [] }, 'year', NOW);
    expect(r).toMatchObject({ closed: 1, income: 1, winRate: 100 });
    // آبان ماه هشتم است: هشت ستون از فروردین
    expect(r.months.map((m) => m.label)).toEqual(['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان']);
    expect(officeReport({ listings: [], clients: [], deals: [], visits: [] }, 'quarter', NOW).places).toEqual([]);
  });
});
