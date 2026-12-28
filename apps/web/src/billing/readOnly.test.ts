import { expect, it, vi } from 'vitest';
import { guardStoreWrites, MemoryStore, licenseInfo, DEFAULT_FREE_LIMITS } from '@kelid/core';
import { seed } from '@kelid/core/seed';
import { guardWrites, ReadOnlyError } from './readOnly';
vi.mock('./license', () => ({ currentLicense: () => ({ readOnly: true }) }));

it('protects bulk imports as well as single listings when read only', async () => {
  const store = guardWrites(new MemoryStore(seed));
  const before = await store.listListings();
  await expect(store.addListings([before[0]!])).rejects.toBeInstanceOf(ReadOnlyError);
  await expect(store.addListing(before[0]!)).rejects.toBeInstanceOf(ReadOnlyError);
  expect(await store.listListings()).toEqual(before);
});

it('does not allow two simultaneous saves, a batch or an archive to reopen the last free slot', async () => {
  const raw = new MemoryStore(seed);
  const file = seed.listings[0]!;
  await raw.addListings(Array.from({ length: 14 }, () => file));
  const store = guardStoreWrites(raw, () => licenseInfo({
    v: 1, off: 'example', plan: 'free', trial: false, seats: 1, iat: 0, chk: 0, exp: 0, fallback: DEFAULT_FREE_LIMITS,
  }, Date.now()));
  await expect(store.addListings([file, file])).rejects.toBeInstanceOf(ReadOnlyError);
  const saves = await Promise.allSettled([store.addListing(file), store.addListing(file)]);
  expect(saves.map(r => r.status)).toEqual(['fulfilled', 'rejected']);
  if (saves[0]?.status === 'fulfilled') await store.archiveListing(saves[0].value.id);
  expect(await store.registeredFiles()).toBe(15);
  await expect(store.addListing(file)).rejects.toBeInstanceOf(ReadOnlyError);
});

it.each([['free', 4], ['personalplus', 15], ['officeplus', 15], ['orgplus', 15]] as const)('limits active personal folders on %s, including concurrent saves', async (plan, limit) => {
  const raw = new MemoryStore(seed);
  const sub = { v: 1 as const, off: 'test', plan: String(plan), trial: false, seats: 1, iat: 0, chk: 0, exp: 1_900_000_000 };
  const store = guardStoreWrites(raw, () => licenseInfo(sub, 1));
  const folder = (n: number) => ({ id: String(n), name: String(n), listingIds: [], createdBy: 'me' });
  for (let n = 1; n < limit; n++) await store.saveFolder(folder(n));
  const jobs = await Promise.allSettled([store.saveFolder(folder(limit)), store.saveFolder(folder(limit + 1))]);
  expect(jobs.map(r => r.status)).toEqual(['fulfilled', 'rejected']);
  await store.saveFolder({ ...folder(1), name: 'ویرایش' });
  await store.saveFolder({ ...folder(99), createdBy: 'other' });
  await store.deleteFolder('1');
  await store.saveFolder(folder(limit + 1));
  await expect(store.addTodo({ title: 'تست' })).rejects.toBeInstanceOf(ReadOnlyError);
  sub.plan = 'pro';
  await store.saveFolder(folder(limit + 2));
  sub.plan = plan;
  await store.saveFolder({ ...folder(2), name: 'بعد از انقضا' });
  await expect(store.saveFolder(folder(limit + 3))).rejects.toMatchObject({ folders: limit });
});

it('enforces Plus lifetime file count offline and exempts trials and Pro', async () => {
  const raw = new MemoryStore(seed);
  const p = { v: 1 as const, off: 'test', plan: 'personalplus', trial: false, seats: 1, iat: 0, chk: 0, exp: 1_900_000_000 };
  const store = guardStoreWrites(raw, () => licenseInfo(p, 1));
  const file = seed.listings[0]!;
  await store.addListings(Array.from({ length: 200 }, () => file));
  await expect(store.addListing(file)).rejects.toMatchObject({ fileLimit: 200 });
  p.trial = true;
  await store.addListing(file);
  p.plan = 'personalpro';
  p.trial = false;
  await store.addListing(file);
});
