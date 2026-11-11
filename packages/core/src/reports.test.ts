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
  });

  it('widens to the whole year', () => {
    const r = officeReport({ listings: [], clients: [], deals: [deal({ stage: 'done', closedAt: at('2026-04-01'), commissionSeller: 1 })], visits: [] }, 'year', NOW);
    expect(r).toMatchObject({ closed: 1, income: 1 });
    expect(officeReport({ listings: [], clients: [], deals: [], visits: [] }, 'quarter', NOW).places).toEqual([]);
  });
});
