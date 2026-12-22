import { describe, expect, it } from 'vitest';
import { clientSubmission, mergeClientForm, type ClientFormState } from './clientForm';

const base: ClientFormState = {
  name: 'رضایی',
  phone: '09121234567',
  notes: 'صبح',
  temperature: 'warm',
  waiting: false,
  private: false,
  deal: 'sale',
  kinds: ['apartment'],
  neighborhoods: ['ونک'],
  areaMin: '60',
  areaMax: '',
  bedroomsMin: '',
  budget: '8,000,000,000',
  rent: '',
};

describe('client form sync', () => {
  it('persists pins independently of typed neighborhoods and clears the last one', () => {
    const locations = [{ lat: 35.7, lng: 51.4, hood: 'پونک', label: 'پونک، خیابان نمونه' }];
    const state = { ...base, locations };
    expect(clientSubmission(base, state).edited.need).toMatchObject({ locations, neighborhoods: ['ونک'] });
    expect(clientSubmission(state, { ...state, locations: [] }).edited.need).not.toHaveProperty('locations');
    expect(mergeClientForm(base, state, { ...base, name: 'نام تازه' }).locations).toEqual(locations);
  });
  it('saves only the local note even if the new name has not reached the form yet', () => {
    const draft = { ...base, notes: 'عصر' };
    const remote = { ...base, name: 'رضا رضایی', private: true };
    const { edited } = clientSubmission(base, draft);
    expect(edited).toStrictEqual({ notes: 'عصر' });
    const merged = mergeClientForm(base, draft, remote);
    expect(merged).toEqual({ ...remote, notes: 'عصر' });
    expect(clientSubmission(remote, merged).edited).toStrictEqual(edited);
  });

  it('keeps typing across successive pulls and follows untouched fields within the same need', () => {
    const first = { ...base, areaMin: '95', neighborhoods: ['پونک'] };
    const draft = mergeClientForm(base, { ...base, budget: '9,000,000,000', neighborhoods: ['ونک'] }, first);
    const next = { ...first, areaMin: '100', temperature: 'hot' as const };
    const { edited } = clientSubmission(next, mergeClientForm(first, draft, next));
    expect(Object.keys(edited)).toEqual(['need']);
    expect(edited.need).toMatchObject({ areaMin: 100, neighborhoods: ['پونک'], budgetMax: 9_000_000_000 });
  });

  it('distinguishes clearing a note from leaving it unchanged, including normalized values', () => {
    const draft = { ...base, phone: '+98 912 123 4567', budget: '۸۰۰۰۰۰۰۰۰۰', notes: '  ' };
    expect(clientSubmission(base, draft).edited).toStrictEqual({ notes: undefined });
    expect(clientSubmission(base, { ...draft, notes: 'صبح ' }).edited).toStrictEqual({});
  });
});
