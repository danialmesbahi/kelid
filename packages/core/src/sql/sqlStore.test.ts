import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import Database from 'better-sqlite3-multiple-ciphers';
import { nodeSqliteDriver, openEncrypted } from './nodeDriver';
import { SqlStore } from './sqlStore';
import { seed } from '../seed';
import type { NewListing } from '../store';

const dirs: string[] = [];
function tempFile() {
  const d = mkdtempSync(join(tmpdir(), 'kelid-test-'));
  dirs.push(d);
  return join(d, 'kelid.db');
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const sample: NewListing = {
  deal: 'sale', status: 'active', kind: 'apartment', neighborhood: 'ونک', street: 'ملاصدرا', area: 90, bedrooms: 2,
  features: ['پارکینگ'], price: { total: 20_000_000_000 }, negotiable: true, owner: { name: 'مالک', phone: '0912' }, cover: 'f', photoCount: 0,
};

describe('SqlStore on encrypted SQLite', () => {
  it('seeds sample data once and survives reopening', async () => {
    const file = tempFile();
    let db = openEncrypted(Database as never, file, 'k1');
    let store = await SqlStore.open(nodeSqliteDriver(db), seed);
    expect((await store.listListings()).length).toBe(seed.listings.length);
    const added = await store.addListing(sample);
    expect(added.plaque).toBe(53);
    db.close();

    db = openEncrypted(Database as never, file, 'k1');
    store = await SqlStore.open(nodeSqliteDriver(db), seed);
    const all = await store.listListings();
    expect(all.length).toBe(seed.listings.length + 1);
    expect(all[0]!.id).toBe(added.id);
    db.close();
  });

  it('rejects the wrong key', () => {
    const file = tempFile();
    const db = openEncrypted(Database as never, file, 'right');
    db.exec('CREATE TABLE x(a)');
    db.close();
    expect(() => openEncrypted(Database as never, file, 'wrong')).toThrow();
  });

  it('searches with Persian normalization, filters by deal, archives and restores', async () => {
    const db = openEncrypted(Database as never, tempFile(), 'k');
    const store = await SqlStore.open(nodeSqliteDriver(db), seed);
    expect((await store.listListings({ query: 'سعادت آباد' })).length).toBe(2);
    expect((await store.listListings({ query: '۰۲۷' })).map((l) => l.plaque)).toEqual([27]);
    expect((await store.listListings({ deal: 'full' })).every((l) => l.deal === 'full')).toBe(true);

    const l = (await store.listListings({ query: '۰۲۷' }))[0]!;
    await store.archiveListing(l.id);
    expect(await store.getListing(l.id)).toBeUndefined();
    await store.restoreListing(l.id);
    expect((await store.getListing(l.id))?.plaque).toBe(27);

    const updated = await store.updateListing(l.id, { price: { total: 27_000_000_000 } });
    expect(updated.price.total).toBe(27_000_000_000);
    db.close();
  });

  it('records every change in the sync outbox and notifies listeners', async () => {
    const db = openEncrypted(Database as never, tempFile(), 'k');
    const store = await SqlStore.open(nodeSqliteDriver(db), seed);
    let calls = 0;
    store.subscribe(() => calls++);
    const todos = await store.listTodos();
    await store.setTodoDone(todos[1]!.id, true);
    await store.addListing(sample);
    expect(calls).toBe(2);
    const rows = db.prepare('SELECT entity, op FROM outbox ORDER BY seq').all();
    expect(rows).toEqual([{ entity: 'todo', op: 'upsert' }, { entity: 'listing', op: 'upsert' }]);
    db.close();
  });

  it('adds many listings in one transaction, each with its own plaque and outbox row', async () => {
    const db = openEncrypted(Database as never, tempFile(), 'k');
    const store = await SqlStore.open(nodeSqliteDriver(db), seed);
    let calls = 0;
    store.subscribe(() => calls++);
    const made = await store.addListings([sample, { ...sample, neighborhood: 'تجریش' }]);
    expect(made.map((l) => l.plaque)).toEqual([53, 54]);
    expect(calls).toBe(1);
    expect((await store.listListings({ query: 'تجریش' })).map((l) => l.id)).toContain(made[1]!.id);
    expect(db.prepare("SELECT COUNT(*) AS n FROM outbox WHERE entity = 'listing'").get()).toEqual({ n: 2 });
    expect(await store.addListings([])).toEqual([]);
    expect(calls).toBe(1);
    db.close();
  });

  it('persists assisted-save tickets only in the outbox and counts archived non-sample listings', async () => {
    const db = openEncrypted(Database as never, tempFile(), 'k');
    const store = await SqlStore.open(nodeSqliteDriver(db), seed);
    expect(await store.registeredFiles()).toBe(0);
    const fillTickets = { voice: 'voice-ticket', links: 'link-ticket' };
    const file = await store.addListing({ ...sample, fillTickets });
    expect(file).not.toHaveProperty('fillTickets');
    await store.updateListing(file.id, { street: 'ولیعصر' });
    await store.archiveListing(file.id);
    const reopened = await SqlStore.open(nodeSqliteDriver(db));
    expect(await reopened.registeredFiles()).toBe(1);
    const { changes } = await reopened.pendingChanges(10);
    expect(changes[0]?.fields.fillTickets).toEqual(fillTickets);
    expect(changes[1]?.fields).not.toHaveProperty('fillTickets');
    await reopened.restoreListing(file.id);
    expect(await reopened.registeredFiles()).toBe(1);
    expect(await reopened.getListing(file.id)).not.toHaveProperty('fillTickets');
    db.close();
  });

  it('syncs folder membership and names independently without changing the listing itself', async () => {
    const db = openEncrypted(Database as never, tempFile(), 'k');
    const store = await SqlStore.open(nodeSqliteDriver(db));
    const listing = await store.addListing(sample);
    const original = await store.listListings();
    const folder = { id: 'f1', name: 'بازدید', listingIds: [listing.id], createdBy: 'me' };
    await store.saveFolder(folder);
    const { changes, lastSeq } = await store.pendingChanges(10);
    expect(changes[1]).toMatchObject({ kind: 'folder', id: 'f1', fields: { listingIds: [listing.id], name: 'بازدید' } });
    await store.ackChanges(lastSeq);
    const reopened = await SqlStore.open(nodeSqliteDriver(db));
    expect(await reopened.listFolders()).toEqual([folder]);
    await reopened.saveFolder({ ...folder, name: 'ویژه' });
    expect((await reopened.pendingChanges(10)).changes[0]!.fields).toEqual({ name: 'ویژه' });
    await reopened.applyRemote([{ kind: 'folder', id: 'f1', fields: { name: 'قدیمی', listingIds: [] } }], '5', null);
    expect(await reopened.listFolders()).toEqual([{ ...folder, name: 'ویژه', listingIds: [] }]);
    await reopened.saveFolder({ ...folder, name: 'ویژه', listingIds: [], color: '#6354d2' });
    expect((await reopened.pendingChanges(10)).changes.at(-1)?.fields).toEqual({ color: '#6354d2' });
    await expect(reopened.saveFolder({ ...folder, color: 'red' })).rejects.toThrow('رنگ پوشه');
    await reopened.deleteFolder('f1');
    expect(await reopened.listFolders()).toEqual([]);
    expect(await reopened.listListings()).toEqual(original);
    await reopened.applyRemote([{ kind: 'folder', id: 'f2', fields: { ...folder } }], '6', null);
    expect(await reopened.listFolders()).toEqual([{ ...folder, id: 'f2' }]);
    await reopened.resetLocalData();
    expect(await reopened.listFolders()).toEqual([]);
    db.close();
  });
  it('clears sample data on request', async () => {
    const db = openEncrypted(Database as never, tempFile(), 'k');
    const store = await SqlStore.open(nodeSqliteDriver(db), seed);
    await store.addListing(sample);
    expect(await store.hasSampleData()).toBe(true);
    await store.clearSampleData();
    expect(await store.hasSampleData()).toBe(false);
    expect((await store.listListings()).length).toBe(1);
    db.close();
  });
  it('upgrades pre-title databases and persists optional titles without disturbing the old records', async () => {
    const file = tempFile();
    let db = openEncrypted(Database as never, file, 'k1');
    const old = await SqlStore.open(nodeSqliteDriver(db), seed);
    await old.applyRemote([], '17', null);
    db.exec('ALTER TABLE listings DROP COLUMN title; PRAGMA user_version = 11;');
    db.close();

    db = openEncrypted(Database as never, file, 'k1');
    const store = await SqlStore.open(nodeSqliteDriver(db));
    expect((await store.syncInfo()).cursor).toBe('0');
    expect((await store.getListing(seed.listings[0]!.id))?.plaque).toBe(27);
    expect((await store.listListings()).every(l => l.title === undefined)).toBe(true);
    const created = await store.addListings([{ ...sample, title: '  برج   نیلوفر  ' }, { ...sample, title: '  ‌ ' }]);
    expect(created.map(l => l.title)).toEqual(['برج نیلوفر', undefined]);
    await store.applyRemote([], '18', null);
    db.close();

    db = openEncrypted(Database as never, file, 'k1');
    const reopened = await SqlStore.open(nodeSqliteDriver(db));
    expect((await reopened.syncInfo()).cursor).toBe('18');
    const id = created[0]!.id;
    expect((await reopened.getListing(id))?.title).toBe('برج نیلوفر');
    expect((await reopened.updateListing(id, { area: 100 })).title).toBe('برج نیلوفر');
    expect((await reopened.updateListing(id, { title: '   ' })).title).toBeUndefined();
    expect((await reopened.pendingChanges(10)).changes.at(-1)?.fields).toEqual({ title: null });
    db.close();
  });

  it('re-adds map columns when another build used up their migration number', async () => {
    const file = tempFile();
    let db = openEncrypted(Database as never, file, 'k1');
    await SqlStore.open(nodeSqliteDriver(db), seed);
    // شبیه نسخهٔ آزمایشی: شمارهٔ ۱۰ مصرف شده ولی ستون‌های نقشه ساخته نشده‌اند
    db.exec('DROP TABLE listing_folders; ALTER TABLE listings DROP COLUMN lat; ALTER TABLE listings DROP COLUMN lng; PRAGMA user_version = 11;');
    db.close();

    db = openEncrypted(Database as never, file, 'k1');
    const store = await SqlStore.open(nodeSqliteDriver(db), seed);
    const added = await store.addListing({ ...sample, location: { lat: 35.75, lng: 51.4 } });
    expect((await store.getListing(added.id))?.location).toEqual({ lat: 35.75, lng: 51.4 });
    expect(await store.listFolders()).toEqual([]);
    db.close();
  });
  it('keeps the convert-rate column whether or not a test build already added it', async () => {
    const file = tempFile();
    let db = openEncrypted(Database as never, file, 'k1');
    await SqlStore.open(nodeSqliteDriver(db), seed);
    db.close();
    // بار دوم ستون هست (مثل دیتابیس پیش‌نمایش)؛ نباید خطای ستون تکراری بدهد
    db = openEncrypted(Database as never, file, 'k1');
    const store = await SqlStore.open(nodeSqliteDriver(db), seed);
    const added = await store.addListing({ ...sample, deal: 'full', price: { deposit: 2_000_000_000 }, convertRate: 3_000_000 });
    expect((await store.getListing(added.id))?.convertRate).toBe(3_000_000);
    db.close();
  });
  it("keeps each file's own city and leaves old files without one", async () => {
    const db = openEncrypted(Database as never, tempFile(), 'k1');
    const store = await SqlStore.open(nodeSqliteDriver(db), seed);
    const old = await store.addListing(sample);
    expect((await store.getListing(old.id))?.city).toBeUndefined();
    const added = await store.addListing({ ...sample, city: 'شیراز' });
    expect((await store.getListing(added.id))?.city).toBe('شیراز');
    await store.updateListing(added.id, { city: 'کنگان (بوشهر)' });
    expect((await store.getListing(added.id))?.city).toBe('کنگان (بوشهر)');
    db.close();
  });
});
