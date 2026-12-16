import { expect, it, vi } from 'vitest';
import Database from 'better-sqlite3-multiple-ciphers';
import { SqlStore } from '../sql/sqlStore';
import { nodeSqliteDriver } from '../sql/nodeDriver';
import { seed } from '../seed';
import { openOffice, prepareOffice } from './office';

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

function switchTarget(store: SqlStore) {
  return { store, subscribe: (fn: () => void) => store.subscribe(fn), refresh: vi.fn() };
}

it('opens a different office silently only after changes and media have both been uploaded', async () => {
  const db = new Database(':memory:');
  try {
    const store = await SqlStore.open(nodeSqliteDriver(db));
    const target = switchTarget(store);
    const clear = vi.fn();
    const open = (office: string) => openOffice(target, office, () => true, clear);
    const reset = vi.spyOn(store, 'resetLocalData');
    expect(await open('first')).toEqual({ state: 'ok' });
    const file = await store.addListing(seed.listings[0]!);
    expect(await open('first')).toEqual({ state: 'ok' });
    expect(await open('second')).toEqual({ state: 'other', previous: 'first', pending: 1, photos: false });
    const [media] = await store.addPhotos(file.id, [{ mime: 'video/mp4', width: 1, height: 1, bytes: new Uint8Array([1]), thumb: new Uint8Array([2]) }]);
    await store.ackChanges((await store.pendingChanges(10)).lastSeq);
    expect(await open('second')).toEqual({ state: 'other', previous: 'first', pending: 0, photos: true });
    expect(await store.getListing(file.id)).toBeDefined();
    await store.markPhotosUploaded([media!.id]);
    expect(await open('first')).toEqual({ state: 'ok' });
    expect(await openOffice(target, 'second', () => false, clear)).toBeNull();
    expect(reset).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
    expect(target.refresh).not.toHaveBeenCalled();
    expect(await open('second')).toEqual({ state: 'ok' });
    expect(reset).toHaveBeenCalledExactlyOnceWith('first');
    expect(clear).toHaveBeenCalledOnce();
    expect(target.refresh).toHaveBeenCalledOnce();
    expect(await store.syncInfo()).toMatchObject({ office: 'second', cursor: '0', pending: 0 });
    expect(await store.listListings()).toEqual([]);
  } finally {
    db.close();
  }
});

it('keeps a write that arrives after the initial office check and blocks the new office', async () => {
  const db = new Database(':memory:');
  try {
    const store = await SqlStore.open(nodeSqliteDriver(db));
    await prepareOffice(store, 'first');
    const target = switchTarget(store);
    const clear = vi.fn();
    const reset = store.resetLocalData;
    vi.spyOn(store, 'resetLocalData').mockImplementationOnce(async (previous) => {
      await store.addTodo({ title: 'پیگیری' });
      await reset(previous);
    });
    expect(await openOffice(target, 'second', () => true, clear)).toMatchObject({ state: 'other', previous: 'first', pending: 1 });
    expect(await store.syncInfo()).toMatchObject({ office: 'first', pending: 1 });
    expect(await store.listTodos()).toHaveLength(1);
    expect(clear).not.toHaveBeenCalled();
    expect(target.refresh).not.toHaveBeenCalled();
  } finally {
    db.close();
  }
});

it('does not proceed or retry without the guard when a media check or local reset fails', async () => {
  const db = new Database(':memory:');
  try {
    const store = await SqlStore.open(nodeSqliteDriver(db));
    await prepareOffice(store, 'first');
    const target = switchTarget(store);
    const clear = vi.fn();
    const reset = vi.spyOn(store, 'resetLocalData').mockRejectedValueOnce(new Error('reset failed'));
    vi.spyOn(store, 'hasPendingUploads').mockRejectedValueOnce(new Error('read failed'));
    await expect(openOffice(target, 'second', () => true, clear)).rejects.toThrow('read failed');
    expect(reset).not.toHaveBeenCalled();
    await expect(openOffice(target, 'second', () => true, clear)).rejects.toThrow('reset failed');
    expect(reset).toHaveBeenCalledExactlyOnceWith('first');
    expect((await store.syncInfo()).office).toBe('first');
    expect(clear).not.toHaveBeenCalled();
    expect(target.refresh).not.toHaveBeenCalled();
  } finally {
    db.close();
  }
});
