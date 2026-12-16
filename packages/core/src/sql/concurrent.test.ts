import { afterEach, beforeEach, expect, it } from 'vitest';
import Database from 'better-sqlite3-multiple-ciphers';
import { CachedStore } from '../cachedStore';
import { seed } from '../seed';
import { MemoryStore, type KelidStore } from '../store';
import { nodeSqliteDriver } from './nodeDriver';
import { SqlStore } from './sqlStore';

let db: Database.Database;
let store: KelidStore;
const file = seed.listings[0]!;
beforeEach(async () => {
  db = new Database(':memory:');
  store = new CachedStore(await SqlStore.open(nodeSqliteDriver(db)));
});
afterEach(() => db.close());

it('gives simultaneous individual and bulk listings distinct plaque numbers', async () => {
  const [first, batch, last] = await Promise.all([store.addListing(file), store.addListings([file, file]), store.addListing(file)]);
  expect([first, ...batch, last].map((l) => l.plaque)).toEqual([1, 2, 3, 4]);
});

it('keeps both edits when notes blur at the same time as a stage change', async () => {
  const d = await store.addDeal({ listingId: file.id, stage: 'talking', checklist: [] });
  await Promise.all([store.updateDeal(d.id, { notes: 'سند' }), store.updateDeal(d.id, { stage: 'signed' })]);
  expect((await store.listDeals())[0]).toMatchObject({ notes: 'سند', stage: 'signed' });
});

it('rolls back both records and their sync entries if the listing write fails', async () => {
  const l = await store.addListing({ ...file, status: 'active' });
  const d = await store.addDeal({ listingId: l.id, stage: 'talking', checklist: [] });
  db.exec("CREATE TRIGGER fail_status BEFORE UPDATE OF status ON listings BEGIN SELECT RAISE(ABORT,'failed'); END;");
  await expect(store.updateDeal(d.id, { stage: 'done' }, 'closed')).rejects.toThrow('failed');
  expect((await store.listDeals())[0]?.stage).toBe('talking');
  expect((await store.getListing(l.id))?.status).toBe('active');
  expect(db.prepare('SELECT COUNT(*) AS n FROM outbox').get()).toEqual({ n: 2 });
  db.exec('DROP TRIGGER fail_status');
  await store.updateDeal(d.id, { stage: 'done' }, 'closed');
  expect((await store.getListing(l.id))?.status).toBe('closed');
  expect(db.prepare('SELECT COUNT(*) AS n FROM outbox').get()).toEqual({ n: 4 });
});

it('publishes one consistent change per deal and clears cached listing status in both stores', async () => {
  for (const s of [store, new CachedStore(new MemoryStore({ listings: [], clients: [], visits: [], todos: [] }))]) {
    const l = await s.addListing({ ...file, status: 'active' });
    await s.listListings();
    let changes = 0;
    const stop = s.subscribe(() => changes++);
    const d = await s.addDeal({ listingId: l.id, stage: 'talking', checklist: [] }, 'negotiating');
    expect((await s.listListings())[0]?.status).toBe('negotiating');
    await s.updateDeal(d.id, { stage: 'lost' }, 'active');
    expect((await s.listListings())[0]?.status).toBe('active');
    expect(changes).toBe(2);
    stop();
  }
});
