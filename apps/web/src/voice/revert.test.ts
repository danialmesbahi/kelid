import { describe, expect, it } from 'vitest';
import { revertDraft } from './revert';

describe('revertDraft', () => {
  it('undoes only what the draft set and keeps later manual edits', () => {
    const before = { area: '', phone: '', features: [] as string[], notes: 'x' };
    const after = { ...before, area: '120', features: ['پارکینگ'] };
    // بعد از پر شدن، کاربر شماره را دستی نوشت و متراژ را خودش عوض کرد.
    const cur = { ...after, phone: '09121234567', area: '130' };
    expect(revertDraft(cur, before, after)).toEqual({ area: '130', phone: '09121234567', features: [], notes: 'x' });
  });
});
