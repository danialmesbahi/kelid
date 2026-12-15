import { expect, it } from 'vitest';
import { leftText } from './ui';

it('counts subscription days across Tehran midnight, independently of the device time zone', () => {
  const before = '2026-12-15T20:29:00Z';
  const after = '2026-12-15T20:31:00Z';
  expect(leftText(after, new Date(before))).toBe('۱ روز مانده');
  expect(leftText(before, new Date(after))).toBe('۱ روز پیش تمام شد');
  expect(leftText(before, new Date('2026-12-15T15:00:00Z'))).toBe('امروز تمام می‌شود');
  expect(leftText(after, new Date('2026-12-16T02:00:00Z'))).toBe('امروز تمام شد');
});
