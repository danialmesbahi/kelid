import { describe, expect, it, vi } from 'vitest';
import { ApiError } from './api';
import { createQuery } from './query';

describe('admin queries', () => {
  it('shares a request and coalesces refreshes during the initial load', async () => {
    const get = vi.fn().mockResolvedValueOnce('first').mockResolvedValueOnce('latest');
    const q = createQuery(get);
    const off1 = q.subscribe(vi.fn());
    const off2 = q.subscribe(vi.fn());
    q.reload();
    q.reload();
    expect(get).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(q.snapshot()).toEqual({ data: 'latest', pending: false }));
    expect(get).toHaveBeenCalledTimes(2);
    off1();
    off2();
  });

  it('keeps a saved change if an older read completes afterwards', async () => {
    const q = createQuery(async () => 'old');
    const off = q.subscribe(vi.fn());
    q.set('saved');
    await Promise.resolve();
    expect(q.snapshot()).toEqual({ data: 'saved', pending: false });
    off();
  });

  it('allows retry, preserves the last result while offline and drops a missing record', async () => {
    const error = new ApiError('offline');
    const get = vi
      .fn()
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce('office')
      .mockRejectedValueOnce(error)
      .mockRejectedValueOnce(new ApiError('not_found'));
    const q = createQuery(get);
    const off = q.subscribe(vi.fn());
    await vi.waitFor(() => expect(q.snapshot()).toMatchObject({ error, pending: false }));
    q.reload();
    await vi.waitFor(() => expect(q.snapshot()).toEqual({ data: 'office', pending: false }));
    q.reload();
    expect(q.snapshot().data).toBe('office');
    await vi.waitFor(() => expect(q.snapshot()).toMatchObject({ error, data: 'office', pending: false }));
    q.reload();
    await vi.waitFor(() => expect(q.snapshot()).toMatchObject({ data: undefined, pending: false }));
    off();
  });
});
