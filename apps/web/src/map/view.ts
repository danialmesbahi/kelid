import { normalizeForSearch, type GeoPoint } from '@kelid/core';
import { findCity, type CityRef } from '../places/places';

type MapView = { center: [lng: number, lat: number]; zoom: number };

export function mapView(city: string, cities: CityRef[] | undefined, pin?: GeoPoint): MapView | undefined {
  if (pin) return { center: [pin.lng, pin.lat], zoom: 16 };
  if (!normalizeForSearch(city)) return { center: [51.389, 35.6892], zoom: 11 };
  // تا فهرست برسد نقشه را در شهر اشتباه باز نکنیم.
  if (!cities) return undefined;
  const ref = findCity(cities, city);
  if (ref) return { center: ref.center, zoom: ref.key === 'tehran' ? 11 : 12 };
  // شهر دستی بیرون فهرست؛ کاربر از نمای ایران جای ملک را پیدا کند.
  return { center: [53.7, 32.4], zoom: 4 };
}
