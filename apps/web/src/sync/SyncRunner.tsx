import { useWrite } from '../layout/useWrite';
import { useEffect, useRef } from 'react';
import { DEFAULT_RENT_RATE } from '@kelid/core';
import { usePrefsContext } from '../App';
import { useAuth } from '../auth/AuthContext';
import { flushProfile, pendingProfile } from '../auth/profile';
import { getSyncTarget, useStorageInfo, useStore } from '../data';
import { startSync, useSyncStatus } from './state';

/** وقتی وارد حساب شده‌اید و دیتابیس ماندگار است، همگام‌سازی پشت صحنه کار می‌کند. چیزی نمایش نمی‌دهد. */
export function SyncRunner() {
  const { session, withToken, api, setNames } = useAuth();
  const { setUserName, setOfficeName, setCity, setRentRate } = usePrefsContext();
  const store = useStore();
  const write = useWrite();
  const token = useRef(withToken);
  useEffect(() => {
    token.current = withToken;
  }, [withToken]);
  const office = session?.office.id;
  const { persistent } = useStorageInfo();
  const pending = useSyncStatus()?.pending ?? 0;

  // حافظهٔ موقت: بستن صفحه پیش از رسیدن تغییرها به سرور یعنی گم شدنشان؛ مرورگر یک بار می‌پرسد.
  useEffect(() => {
    if (persistent || !pending) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [persistent, pending]);

  useEffect(() => {
    const target = getSyncTarget();
    if (!office || !target) return;
    return startSync(target, (fn) => token.current(fn), office);
  }, [office]);

  // دادهٔ نمونه مال حالت بی‌حساب است؛ در حساب دفتر فقط دادهٔ واقعی دیده می‌شود (نمونه‌ها هرگز فرستاده هم نمی‌شوند).
  useEffect(() => {
    void write(async () => {
      if (await store.hasSampleData()) await store.clearSampleData();
    });
  }, [store, write]);

  // نام‌ها از سرور؛ مگر ویرایشی از همین دستگاه هنوز در راه باشد.
  const userName = session?.user.name;
  const officeName = session?.office.name;
  const city = session?.office.city;
  // null یعنی دفتر نرخ نگذاشته؛ undefined یعنی سرور قدیمی که نرخ نمی‌شناسد و نرخ همین دستگاه می‌ماند.
  const rentRate = session?.office.rentRate;
  useEffect(() => {
    if (pendingProfile()) return;
    if (userName) setUserName(userName);
    if (officeName) setOfficeName(officeName);
    if (city) setCity(city);
    if (rentRate !== undefined) setRentRate(rentRate || DEFAULT_RENT_RATE);
    // هر نشست تازه (حتی با همان مقدارها) مقدارهای سرور را برمی‌گرداند؛ مثلاً نرخی که سرور رد کرده
  }, [session, userName, officeName, city, rentRate, setUserName, setOfficeName, setCity, setRentRate]);

  // ویرایش نام بی‌اینترنت: با برگشت اینترنت می‌رود.
  useEffect(() => {
    if (!api) return;
    const flush = () => void flushProfile(api, (fn) => token.current(fn), (r) => void setNames(r.name, r.officeName, r.city, r.rentRate));
    flush();
    addEventListener('online', flush);
    return () => removeEventListener('online', flush);
  }, [api, setNames]);
  return null;
}
