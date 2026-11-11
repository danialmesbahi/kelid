import { describe, expect, it } from 'vitest';
import { canonical, sameName, spotAt, type GeoFeature } from './near';
import { indexed, type CityPlaces } from '../places/places';

const at = { lng: 51.41, lat: 35.73 };
// هر ۰٫۰۰۱ درجه حدود ۹۰ تا ۱۱۰ متر
const point = (name: string, cls: string, lng: number, lat: number): GeoFeature => ({ properties: { name, class: cls }, geometry: { type: 'Point', coordinates: [lng, lat] } });
const road = (name: string, cs: number[][]): GeoFeature => ({ properties: { name }, geometry: { type: 'LineString', coordinates: cs } });

describe('where the pin is', () => {
  it('picks the nearest neighbourhood, skipping municipal districts, and the nearest street', () => {
    const places = [
      point('منطقه ۶ شهرداری تهران', 'suburb', 51.4101, 35.7301),
      point('یوسف‌آباد', 'neighbourhood', 51.413, 35.731),
      point('امیرآباد', 'neighbourhood', 51.4, 35.74),
      point('عباس‌آباد', 'suburb', 51.4102, 35.7302),
    ];
    const roads = [road('خیابان ۳۳', [[51.4, 35.7302], [51.42, 35.7302]]), road('مطهری', [[51.4, 35.7325], [51.42, 35.7325]])];
    expect(spotAt(at, places, roads)).toEqual({ hood: 'یوسف‌آباد', street: 'خیابان ۳۳' });
  });

  it('suggests nothing when everything is far', () => {
    expect(spotAt(at, [point('دور', 'neighbourhood', 51.5, 35.8)], [road('دور', [[51.5, 35.8], [51.51, 35.8]])])).toEqual({ hood: undefined, street: undefined });
  });

  it('uses the office city spelling of the names', () => {
    const city = { hoods: ['یوسف آباد'], hoodIndex: [indexed('یوسف آباد')], streets: [{ name: 'خیابان مطهری', hoods: [0] }], streetIndex: [indexed('خیابان مطهری')] } as unknown as CityPlaces;
    expect(canonical({ hood: 'يوسف‌آباد', street: 'مطهری' }, city)).toEqual({ hood: 'یوسف آباد', street: 'خیابان مطهری' });
    expect(canonical({ hood: 'ناشناس' }, city)).toEqual({ hood: 'ناشناس', street: undefined });
    expect(sameName('یوسف‌آباد', 'يوسف آباد')).toBe(true);
  });
});
