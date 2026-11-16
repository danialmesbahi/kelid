import { describe, expect, it } from 'vitest';
import { canonical, fullAddress, sameName, spotAt, streetPoint, withKind, type GeoFeature } from './near';
import { indexed, type CityPlaces } from '../places/places';

const at = { lng: 51.41, lat: 35.73 };
// هر ۰٫۰۰۱ درجه حدود ۹۰ تا ۱۱۰ متر
const point = (properties: Record<string, unknown>, lng: number, lat: number): GeoFeature => ({ properties, geometry: { type: 'Point', coordinates: [lng, lat] } });
const road = (properties: Record<string, unknown>, lat: number): GeoFeature => ({ properties, geometry: { type: 'LineString', coordinates: [[51.4, lat], [51.42, lat]] } });
const none = { places: [], roads: [], numbers: [], pois: [] };

describe('where the pin is', () => {
  it('builds the address from the neighbourhood down to the plate, skipping municipal districts', () => {
    const s = spotAt(at, {
      places: [
        point({ name: 'منطقه ۶ شهرداری تهران', class: 'suburb' }, 51.4101, 35.7301),
        point({ name: 'ناحیه ۵', class: 'quarter' }, 51.4101, 35.7301),
        point({ name: 'یوسف‌آباد', class: 'neighbourhood' }, 51.413, 35.731),
        point({ name: 'امیرآباد', class: 'neighbourhood' }, 51.4, 35.74),
      ],
      roads: [
        road({ name: 'هجدهم', class: 'minor', 'name:en': '18th Street' }, 35.7302),
        road({ name: 'راماتیا', class: 'minor', 'name:en': 'Ramatia Deadend' }, 35.7306),
        road({ name: 'پله دوم', class: 'path' }, 35.73),
        road({ name: 'اسدآبادی', class: 'secondary' }, 35.733),
      ],
      numbers: [point({ housenumber: 'پلاک 27' }, 51.41005, 35.73005), point({ housenumber: '9' }, 51.411, 35.731)],
      pois: [
        point({ name: 'بل آرتی', class: 'shop', rank: 11 }, 51.41, 35.7301),
        point({ name: 'ایستگاه پارک', class: 'bus', rank: 3 }, 51.41, 35.7302),
        point({ name: 'جم', class: 'hospital', rank: 2 }, 51.411, 35.731),
      ],
    });
    expect(s).toEqual({ hood: 'یوسف‌آباد', main: 'خیابان اسدآبادی', street: 'خیابان هجدهم', number: '27', landmark: 'بیمارستان جم' });
    expect(fullAddress(s)).toBe('یوسف‌آباد، خیابان اسدآبادی، خیابان هجدهم، پلاک 27، نزدیک بیمارستان جم');
  });

  it('names the kind of a street from its English name', () => {
    expect(withKind(road({ name: 'راماتیا', class: 'minor', 'name:en': 'Ramatia Deadend' }, 0))).toBe('بن‌بست راماتیا');
    expect(withKind(road({ name: 'صادق', class: 'service' }, 0))).toBe('کوچه صادق');
    expect(withKind(road({ name: 'کوچه نهم', class: 'minor' }, 0))).toBe('کوچه نهم');
    expect(withKind(road({ name: 'همت', class: 'motorway' }, 0))).toBe('بزرگراه همت');
  });

  it('suggests nothing when everything is far, and no main road when the pin is on one', () => {
    expect(spotAt(at, { ...none, places: [point({ name: 'دور', class: 'neighbourhood' }, 51.5, 35.8)] })).toEqual({});
    const onMain = spotAt(at, { ...none, roads: [road({ name: 'ولی‌عصر', class: 'primary' }, 35.7301), road({ name: 'مطهری', class: 'primary' }, 35.733)] });
    expect(onMain).toEqual({ street: 'خیابان ولی‌عصر' });
  });

  it('uses the office city spelling of the names', () => {
    const city = { hoods: ['یوسف آباد'], hoodIndex: [indexed('یوسف آباد')], streets: [{ name: 'خیابان مطهری', hoods: [0] }], streetIndex: [indexed('خیابان مطهری')] } as unknown as CityPlaces;
    expect(canonical({ hood: 'يوسف‌آباد', street: 'خیابان مطهری', number: '3' }, city)).toEqual({ hood: 'یوسف آباد', street: 'خیابان مطهری', number: '3' });
    expect(canonical({ hood: 'ناشناس' }, city)).toEqual({ hood: 'ناشناس', street: undefined });
    expect(sameName('یوسف‌آباد', 'يوسف آباد')).toBe(true);
  });

  it('finds the typed street nearest to its neighbourhood', () => {
    const roads = [road({ name: 'معلم', class: 'secondary' }, 35.7305), road({ name: 'معلم', class: 'secondary' }, 35.76), road({ name: 'مطهری' }, 35.7301)];
    const p = streetPoint(roads, at, 'خیابان معلم');
    expect(p?.lng).toBeCloseTo(51.41, 4);
    expect(p?.lat).toBeCloseTo(35.7305, 4);
    // هم‌نام در محلهٔ دیگر (بیش از ۳ کیلومتر) نه
    expect(streetPoint([roads[1]!], at, 'معلم')).toBeUndefined();
    expect(streetPoint(roads, at, 'ناشناس')).toBeUndefined();
  });
});
