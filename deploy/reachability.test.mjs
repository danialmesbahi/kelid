import { it, expect, vi } from 'vitest';
import { countries, measure } from './reachability.mjs';
it('counts distinct countries and caps the public checks at 80', () => {
  const probes = Array.from({ length: 110 }, (_, i) => ({
    location: { continent: 'AS', country: String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26)) },
  }));
  const list = countries([...probes, ...probes, { location: { continent: 'AS', country: 'IR' } }]);
  expect(list).toHaveLength(80);
  expect(list[0]).toBe('IR');
  expect(new Set(list).size).toBe(80);
});
it('does not send an unready domain for public distributed measurement', async () => {
  const api = vi.fn(async () => new Response('not ready', { status: 503 }));
  await expect(measure(api)).rejects.toThrow();
  expect(api).toHaveBeenCalledTimes(1);
});
