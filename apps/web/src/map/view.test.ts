import { describe, expect, it } from 'vitest';
import { loadCities, loadCity } from '../places/places';
import { mapView } from './view';

describe('listing map', () => {
  it('waits for the selected city and opens directly in Bushehr', async () => {
    expect(mapView('بوشهر', undefined)).toBeUndefined();
    expect(mapView(' بوشهر ', await loadCities())).toEqual({ center: [50.8458, 28.9311], zoom: 12 });
  });

  it('centers cities without neighborhood data and respects province labels', async () => {
    const cities = await loadCities();
    expect(mapView('جيرفت', cities)?.center).toEqual([57.7373, 28.6697]);
    expect(mapView('محمدآباد (کرمان)', cities)?.center).toEqual([59.0196, 28.6523]);
    expect(mapView('محمدآباد (سیستان و بلوچستان)', cities)?.center).toEqual([61.4636, 30.8861]);
  });

  it('keeps the selected city and its cached neighborhoods together when normalized names collide', async () => {
    const cities = await loadCities();
    expect((await loadCity('خرم‌آباد'))?.province).toBe('لرستان');
    expect((await loadCity('خرم آباد'))?.province).toBe('مازندران');
    expect(mapView('خرم‌آباد', cities)?.center).toEqual([48.3538, 33.4842]);
    expect(mapView('خرم آباد', cities)?.center).toEqual([50.8728, 36.7814]);
  });

  it('uses Tehran only as the empty-city default and keeps a saved pin above city changes', async () => {
    const cities = await loadCities();
    const pin = { lng: 50.83, lat: 28.98 };
    expect(mapView('  ', undefined)).toEqual({ center: [51.389, 35.6892], zoom: 11 });
    expect(mapView('شهر خارج از فهرست', cities)?.zoom).toBe(4);
    expect(mapView('بوشهر', undefined, pin)).toEqual({ center: [pin.lng, pin.lat], zoom: 16 });
    expect(mapView('شیراز', cities, pin)).toEqual(mapView('بوشهر', cities, pin));
  });

  it('includes a valid local center for every entry in the city picker', async () => {
    const cities = await loadCities();
    expect(cities.length).toBeGreaterThan(1000);
    for (const {
      center: [lng, lat],
    } of cities) {
      expect(lng >= 44 && lng <= 63.4 && lat >= 25 && lat <= 39.8).toBe(true);
    }
  });
});
