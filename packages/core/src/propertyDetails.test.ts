import { describe, expect, it } from 'vitest';
import { listingFacts } from './format';
import { detailInputs, parsePropertyInputs, propertyFacts } from './propertyDetails';
import { seed } from './seed';
import { listingShareText } from './share';
import { sanitizeFields } from './sync/sanitize';

describe('property-specific fields', () => {
  it('keeps unknown distinct from empty land and recognizes Persian decimal separators', () => {
    expect(parsePropertyInputs('land', { condition: '' }).details).toBeUndefined();
    const { details, errors } = parsePropertyInputs('land', { condition: 'زمین خالی', frontage: '۱۲٫۵', passage: '۸', permittedFloors: '۳' });
    expect(errors).toEqual({});
    expect(details).toEqual({ condition: 'زمین خالی', frontage: 12.5, passage: 8, permittedFloors: 3 });
    expect(parsePropertyInputs('land', detailInputs(details)).details).toEqual(details);
  });

  it('drops inactive fields and does not accept invalid measurements or unknown options', () => {
    expect(parsePropertyInputs('shop', { condition: 'کلنگی', frontage: '۹', plotArea: '۳۲۵', shopRight: 'فقط سرقفلی' }).details)
      .toEqual({ frontage: 9, shopRight: 'فقط سرقفلی' });
    expect(Object.keys(parsePropertyInputs('office', { rooms: '۰', unitsPerFloor: '1.5', officeType: 'غلط' }).errors))
      .toEqual(['officeType', 'rooms', 'unitsPerFloor']);
    for (const propertyDetails of [{rooms: -1}, {rooms: '5'}, {rooms: []}, {bad: true}, {height: Infinity}, {condition: 'x'}]) {
      expect(sanitizeFields('listing', { propertyDetails, area: 42 })).toEqual({ area: 42 });
    }
    expect(sanitizeFields('listing', { propertyDetails: null })).toEqual({ propertyDetails: null });
  });

  it('shows only relevant facts in the listing and shared text', () => {
    const l = { ...seed.listings[0]!, kind: 'villa' as const, area: 120, propertyDetails: { plotArea: 360, villaStyle: 'دوبلکس', rooms: 2 } };
    expect(propertyFacts(l)).toEqual([['مساحت زمین', '۳۶۰ مترمربع'], ['نوع بنا', 'دوبلکس']]);
    expect(listingFacts(l)).toContainEqual(['متراژ زیربنا', '۱۲۰ متر']);
    const text = listingShareText(l);
    expect(text).toContain('دوبلکس');
    expect(text).toContain('۳۶۰ مترمربع');
    expect(text).not.toContain('اتاق کار');
  });
});
