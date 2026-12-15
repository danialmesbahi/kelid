import { useEffect, useState } from 'react';
import { usePrefsContext } from '../App';
import { useAuth, useMember } from '../auth/AuthContext';
import { flushProfile, queueProfile } from '../auth/profile';
import { loadCity, type CityPlaces } from './places';

/** دادهٔ شهر؛ تا بار شود undefined، شهری که داده ندارد null. */
export function useCityPlaces(city: string): CityPlaces | null | undefined {
  const [got, setGot] = useState<{ city: string; data: CityPlaces | null }>();
  useEffect(() => {
    let live = true;
    loadCity(city).then(
      (data) => live && setGot({ city, data }),
      () => live && setGot({ city, data: null }),
    );
    return () => {
      live = false;
    };
  }, [city]);
  return got?.city === city ? got.data : undefined;
}

/** شهر دفتر؛ عوض کردنش با حساب بوملک روی سرور هم می‌رود تا همکاران همان پیشنهادها را ببینند (فقط مدیر). */
export function useOfficeCity(): { city: string; setCity: (c: string) => void; canEdit: boolean } {
  const { city, setCity } = usePrefsContext();
  const { status, api, withToken, setNames } = useAuth();
  const { manager } = useMember();
  const signedIn = status === 'signedIn' && !!api;
  return {
    city,
    canEdit: !signedIn || manager,
    setCity: (c: string) => {
      setCity(c);
      if (!signedIn || !c) return;
      queueProfile({ city: c });
      void flushProfile(api, withToken, (r) => void setNames(r.name, r.officeName, r.city, r.rentRate));
    },
  };
}
