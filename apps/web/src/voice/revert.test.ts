import { describe, expect, it } from 'vitest';
import { applyDraft, revertDraft } from './revert';

describe('revertDraft', () => {
  it('preserves manual edits to a detail through rephrasing and undo', () => {
    type Form = { details: Record<string, string> };
    let cur: Form = { details: { deed: 'تک‌برگ' } };
    const draft = applyDraft<Form, Form['details']>((update) => { cur = update(cur); },
      (state, details) => ({ details: { ...state.details, ...details } }), { frontage: '8', height: '3' });
    cur = { details: { ...cur.details, frontage: '9' } };
    const next = draft.replace({ frontage: '8', height: '4' });
    expect(cur.details).toEqual({ deed: 'تک‌برگ', frontage: '9', height: '4' });
    next.undo();
    expect(cur.details).toStrictEqual({ deed: 'تک‌برگ', frontage: '9' });
  });
  it('undoes only what the draft set and keeps later manual edits', () => {
    const before = { area: '', phone: '', features: [] as string[], notes: 'x' };
    const after = { ...before, area: '120', features: ['پارکینگ'] };
    // بعد از پر شدن، کاربر شماره را دستی نوشت و متراژ را خودش عوض کرد.
    const cur = { ...after, phone: '09121234567', area: '1200' };
    expect(revertDraft(cur, before, after)).toEqual({ area: '1200', phone: '09121234567', features: [], notes: 'x' });
  });

  it('takes the draft items out of a list the user added to by hand', () => {
    const before = { hoods: [] as string[], features: ['انباری'] };
    const after = { hoods: ['ونک'], features: ['انباری', 'پارکینگ'] };
    const cur = { hoods: ['ونک', 'پونک'], features: ['انباری', 'پارکینگ', 'آسانسور'] };
    expect(revertDraft(cur, before, after)).toEqual({ hoods: ['پونک'], features: ['انباری', 'آسانسور'] });
  });

  it('keeps what the user wrote after the draft note', () => {
    expect(revertDraft({ notes: 'یادداشت پیش‌نویس، یادداشت من' }, { notes: '' }, { notes: 'یادداشت پیش‌نویس' }, ['notes'])).toEqual({ notes: 'یادداشت من' });
    expect(revertDraft({ notes: 'قبلی پیش‌نویس من' }, { notes: 'قبلی' }, { notes: 'قبلی پیش‌نویس' }, ['notes'])).toEqual({ notes: 'قبلی من' });
  });

  it('leaves amounts and names the user extended by hand alone', () => {
    const before = { total: '', ownerName: '', notes: '' };
    const after = { total: '8,500,000', ownerName: 'رضا', notes: '' };
    const cur = { total: '8,500,000,000', ownerName: 'رضا احمدی', notes: '' };
    expect(revertDraft(cur, before, after, ['notes'])).toEqual(cur);
  });

  it('corrects only what the text changed and keeps manual edits on the rest', () => {
    type F = { budget: string; name: string; hoods: string[] };
    type D = Partial<F>;
    let f: F = { budget: '', name: '', hoods: [] };
    const setF = (fn: (x: F) => F) => void (f = fn(f));
    const withDraft = (x: F, d: D): F => ({ ...x, ...d, hoods: d.hoods ? [...new Set([...x.hoods, ...d.hoods])] : x.hoods });
    const h = applyDraft(setF, withDraft, { budget: '8,500,000', name: 'رضا', hoods: ['ونک'] });
    f = { ...f, budget: '8,500,000,000', name: 'رضا احمدی' };
    const h2 = h.replace({ budget: '8,500,000', name: 'رضا', hoods: ['پونک'] });
    expect(f).toEqual({ budget: '8,500,000,000', name: 'رضا احمدی', hoods: ['پونک'] });
    h2.undo();
    expect(f).toEqual({ budget: '8,500,000,000', name: 'رضا احمدی', hoods: [] });
  });
});
