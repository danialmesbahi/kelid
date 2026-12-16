import { expect, it } from 'vitest';
import Database from 'better-sqlite3-multiple-ciphers';
import { SqlStore } from '../sql/sqlStore';
import { nodeSqliteDriver } from '../sql/nodeDriver';
import { seed } from '../seed';
import { prepareOffice } from './office';

it('binds offline before rendering and checks photo uploads separately from the outbox', async () => {
  const db = new Database(':memory:');
  try {
    const store = await SqlStore.open(nodeSqliteDriver(db));
    expect(await prepareOffice(store, 'first')).toEqual({ state: 'ok' });
    const file = await store.addListing(seed.listings[0]!);
    const [photo] = await store.addPhotos(file.id, [{ mime: 'image/jpeg', width: 1, height: 1, bytes: new Uint8Array([1]), thumb: new Uint8Array([2]) }]);
    expect(await prepareOffice(store, 'second')).toMatchObject({ state: 'other', previous: 'first', pending: 2 });
    await store.ackChanges((await store.pendingChanges(10)).lastSeq);
    expect(await prepareOffice(store, 'second')).toMatchObject({ state: 'other', photos: true, pending: 0 });
    await expect(store.resetLocalData('first')).rejects.toThrow();
    expect(await store.getListing(file.id)).toBeDefined();
    await store.markPhotosUploaded([photo!.id]);
    await expect(store.resetLocalData('second')).rejects.toThrow();
    await store.resetLocalData('first');
    expect(await prepareOffice(store, 'second')).toEqual({ state: 'ok' });
    expect(await store.listListings()).toEqual([]);
  } finally {
    db.close();
  }
});
