import { expect, it, vi } from 'vitest';
import { MemoryStore } from '@kelid/core';
import { seed } from '@kelid/core/seed';
import { guardWrites, ReadOnlyError } from './readOnly';
vi.mock('./license', () => ({ isReadOnly: () => true }));

it('protects bulk imports as well as single listings when read only', async () => {
  const store = guardWrites(new MemoryStore(seed));
  const before = await store.listListings();
  await expect(store.addListings([before[0]!])).rejects.toBeInstanceOf(ReadOnlyError);
  await expect(store.addListing(before[0]!)).rejects.toBeInstanceOf(ReadOnlyError);
  expect(await store.listListings()).toEqual(before);
});
