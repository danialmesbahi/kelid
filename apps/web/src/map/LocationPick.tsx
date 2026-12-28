import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Icon } from '@kelid/ui';
import { normalizeForSearch, toEnDigits, toFaDigits, type ClientLocation, type DealType, type GeoPoint } from '@kelid/core';
import { useBackClose } from '../layout/useBackClose';
import { useSlow } from '../data';
import type { KelidMap } from './engine';
import { useCityPlaces } from '../places/hooks';
import { loadCities } from '../places/places';
import { mapView } from './view';
import { canonical, fullAddress, sameName, type Spot } from './near';
import './map.css';

const round = (n: number) => Math.round(n * 1e6) / 1e6;

interface LocationProps {
  /** شهر فایل؛ نام محله و خیابان نزدیک پین به نوشتار فهرست همین شهر درمی‌آید */
  city: string;
  value?: GeoPoint; onChange: (p: GeoPoint | undefined) => void; deal: DealType;
  /** محله و خیابان فعلی فرم، و نوشتن پیشنهاد نقشه در آن‌ها */
  hood: string; street: string; address: string; onPlace: (p: { hood?: string; street?: string; address: string }) => void;
}

export function LocationPick(props: LocationProps) {
  return (
    <section className="lp lp-inline" aria-label="موقعیت ملک">
      <MapContent key={props.city} {...props} />
    </section>
  );
}

interface ClientPickerProps {
  city: string;
  deal: DealType;
  hood: string;
  value?: ClientLocation;
  onPick: (point: ClientLocation) => void;
  onClose: () => void;
}

export function ClientLocationDialog({ onClose, ...props }: ClientPickerProps) {
  useBackClose(onClose);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={dialog} className="lp" aria-label="موقعیت مورد نظر مشتری" onCancel={onClose} onKeyDown={(e) => e.stopPropagation()}>
      <MapContent {...props} onClose={onClose} />
    </dialog>
  );
}

function MapContent(props: LocationProps | ClientPickerProps) {
  const { city: cityName, value: saved, deal, hood } = props;
  const client = 'onPick' in props;
  const street = client ? '' : props.street;
  const addressNow = client ? '' : props.address;
  const [value, setValue] = useState<GeoPoint | undefined>(saved);
  const [manualHood, setManualHood] = useState<{ point: GeoPoint; name: string } | null>(null);
  const [previous, setPrevious] = useState<GeoPoint | undefined>(saved);
  if (previous !== saved) {
    setPrevious(saved);
    setValue(saved);
  }
  const locationRequest = useRef<symbol | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<KelidMap | null>(null);
  const [ready, setReady] = useState(false);
  const [moving, setMoving] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [locating, setLocating] = useState(false);
  const [locErr, setLocErr] = useState('');
  const slow = useSlow(!ready && online && !failed);
  // «این‌جا کجاست؟»: محله و خیابان نزدیک پین، به نوشتار فهرست شهر فایل
  const [result, setResult] = useState<{ point: GeoPoint; spot: Spot } | null>(null);
  const raw = result?.point === value ? result?.spot : undefined;
  const city = useCityPlaces(cityName);
  const spot = useMemo(() => (raw ? canonical(raw, city) : null), [raw, city]);
  const cities = loadCities();
  const view = useMemo(() => mapView(cityName, cities, value), [cityName, cities, value]);
  const canOpen = !!view;
  // بعد از قطع اینترنت از آخرین نقطه انتخابی ادامه بده.
  const currentView = useEffectEvent(() => view);
  const touched = useRef(false);

  useEffect(() => {
    const on = () => { setOnline(true); setFailed(false); };
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  useEffect(() => {
    if (!online || !canOpen) return;
    let map: KelidMap | undefined;
    let dead = false;
    let theme: MutationObserver | undefined;
    void import('./engine')
      .then(({ openMap, restyle }) => {
        const el = box.current;
        if (dead || !el) return;
        const start = currentView();
        if (!start) return;
        map = openMap(el, start.center, start.zoom, !client);
        mapRef.current = map;
        setLocating(false);
        setMoving(false);
        setLocErr('');
        const m = map;
        let gotTile = false;
        let user = false;
        m.on('click', (e) => {
          m.easeTo({ center: e.lngLat, zoom: Math.max(16, m.getZoom()), duration: 300 }, { pick: true });
        });
        m.on('data', (e) => { if (e.dataType === 'source' && 'tile' in e && e.tile) gotTile = true; });
        m.on('error', () => { if (!gotTile) setFailed(true); });
        m.once('load', () => setReady(true));
        // فقط حرکتی که خود مشاور داد پین را جابه‌جا می‌کند، نه باز شدن نقشه یا دکمهٔ بزرگ‌نمایی
        m.on('movestart', (e) => {
          if (e.originalEvent || (e as { pick?: boolean }).pick) {
            touched.current = true;
            locationRequest.current = null;
            setLocating(false);
            setLocErr('');
            user = true;
            setMoving(true);
          }
        });
        m.on('moveend', () => {
          setMoving(false);
          if (!user) return;
          user = false;
          const p = m.getCenter();
          setValue({ lat: round(p.lat), lng: round(p.wrap().lng) });
        });
        theme = new MutationObserver(() => restyle(m, el));
        theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
      })
      .catch(() => { if (!dead) setFailed(true); });
    return () => {
      dead = true;
      theme?.disconnect();
      mapRef.current = null;
      locationRequest.current = null;
      map?.remove();
      setReady(false);
    };
  }, [online, retry, canOpen, client]);

  // فقط نشانی آخرین پین قابل ثبت است، حتی اگر پاسخ پین قبلی دیرتر برسد.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !value || !online || failed) return;
    let active = true;
    void import('./engine')
      .then(({ spotNear }) => spotNear(map, value))
      .catch(() => ({}))
      .then((spot) => {
        if (active) setResult({ point: value, spot });
      });
    return () => { active = false; };
  }, [ready, value, online, failed]);

  // محله یا خیابان در فرم نوشته شد و پین هنوز نخورده: نقشه همان‌جا برود تا مشاور فقط کمی جابه‌جایش کند.
  // جای محله از فهرست شهر دفتر است؛ خیابان روی کاشی‌های دور محله‌اش (یا محله‌های خود خیابان) پیدا می‌شود.
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready || value || !city || touched.current) return;
    const hn = normalizeForSearch(hood);
    const h = hn ? city.hoodIndex.findIndex((x) => x.norm === hn) : -1;
    const name = street.trim();
    const sn = normalizeForSearch(name);
    const si = sn ? city.streetIndex.findIndex((x) => x.norm === sn || x.bare === sn) : -1;
    const bases = [...new Set([h, ...(city.streets[si]?.hoods ?? [])])].map((i) => city.hoodAt[i]).filter((x): x is [number, number] => !!x);
    const first = bases[0];
    if (!first) return;
    let live = true;
    m.jumpTo({ center: first, zoom: 15 });
    if (name) {
      void (async () => {
        const { streetNear } = await import('./engine');
        for (const [lng, lat] of bases) {
          if (!live || touched.current) break;
          const p = await streetNear(m, { lng, lat }, name).catch(() => undefined);
          if (p && live && !touched.current) {
            m.easeTo({ center: [p.lng, p.lat], zoom: 16.5, duration: 300 });
            break;
          }
        }
      })();
    }
    return () => { live = false; };
  }, [hood, street, city, ready, value]);

  const address = spot?.hood || spot?.street ? toEnDigits(fullAddress(spot)) : '';
  const detectedHood = client ? (value === props.value && props.value?.hood?.trim()) || spot?.hood?.trim() : '';
  const typedHood = manualHood && manualHood.point === value ? manualHood.name : '';
  const clientHood = (detectedHood || typedHood.trim()).slice(0, 200);
  const written = !!spot && (!spot.hood || sameName(hood, spot.hood)) && (!spot.street || sameName(street, spot.street)) && (!address || sameName(addressNow, address));

  const zoom = (d: number) => {
    touched.current = true;
    mapRef.current?.easeTo({ zoom: mapRef.current.getZoom() + d, duration: 250 });
  };

  const locate = () => {
    setLocErr('');
    if (!navigator.geolocation) return setLocErr('این دستگاه موقعیت‌یاب ندارد.');
    const request = Symbol();
    locationRequest.current = request;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (request !== locationRequest.current) return;
        setLocating(false);
        mapRef.current?.flyTo({ center: [pos.coords.longitude, pos.coords.latitude], zoom: 17, duration: 900 }, { pick: true });
      },
      () => {
        if (request !== locationRequest.current) return;
        setLocating(false);
        setLocErr('موقعیت پیدا نشد. روی نقشه بزنید یا دسترسی به موقعیت را فعال کنید.');
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  };

  const down = !online || failed;
  const confirmed = !!value && value === saved && !client;
  const canConfirm = !confirmed && !down && ready && !moving && !locating && !!value && !!spot;
  const confirm = () => {
    if (!canConfirm) return;
    if (client) {
      if (value === props.value && !typedHood.trim() && (!clientHood || props.value.hood)) return props.onClose();
      const label = address || clientHood || `${value.lat}, ${value.lng}`;
      props.onPick({ lat: value.lat, lng: value.lng, label: label.slice(0, 500), ...(clientHood && { hood: clientHood }) });
      return;
    }
    props.onChange(value);
    if (address && !written) props.onPlace({ hood: spot.hood, street: spot.street, address });
  };

  return (
    <>
      <div className="lp-head">
        <div>
          <strong>{client ? 'موقعیت مورد نظر مشتری' : 'موقعیت ملک'}</strong>
          <span className="xs mute">{[cityName, hood, street].filter(Boolean).join('، ')}</span>
        </div>
        {client ? <button type="button" className="btn btn-s" onClick={props.onClose}>انصراف</button>
          : saved ? <button type="button" className="btn btn-s" onClick={() => {
            locationRequest.current = null;
            setLocating(false);
            touched.current = false;
            setValue(undefined);
            setResult(null);
            props.onChange(undefined);
          }}>حذف موقعیت</button> : <span className="xs mute">اختیاری</span>}
      </div>
      <div className="lp-box">
        <div ref={box} className="lp-map" role="application" aria-label={client ? 'نقشه مشتری' : 'نقشه موقعیت ملک'} />
        {slow && <span className="skel lp-skel" aria-hidden="true" />}
        {down ? (
          <div className="lp-down">
            <Icon name="cloud" size="l" />
            <span className="sb">{online ? 'نقشه باز نشد.' : 'بدون اینترنت نقشه باز نمی‌شود.'}</span>
            <span className="xs mute">می‌توانید فرم را بدون موقعیت ذخیره کنید و بعدا نقشه را تکمیل کنید.</span>
            {online && <button type="button" className="btn btn-s" onClick={() => { setFailed(false); setRetry((n) => n + 1); }}>دوباره امتحان کنید</button>}
          </div>
        ) : (
          <>
            <div className={`lp-pin ${deal}${value ? ' on' : ''}${moving ? ' lift' : ''}`} aria-hidden="true">
              <svg viewBox="0 0 40 52" width="40" height="52">
                <path d="M20 51C20 51 3 32.5 3 19.5a17 17 0 0 1 34 0C37 32.5 20 51 20 51Z" />
                <circle cx="20" cy="19.5" r="7" />
              </svg>
              <span className="lp-dot" />
            </div>
            <div className="lp-ctl">
              <button type="button" disabled={!ready} onClick={() => zoom(1)} aria-label="بزرگ‌نمایی"><Icon name="plus" /></button>
              <button type="button" disabled={!ready} onClick={() => zoom(-1)} aria-label="کوچک‌نمایی"><Icon name="minus" /></button>
            </div>
            <button type="button" className="btn lp-locate" onClick={locate} disabled={!ready || locating} aria-busy={locating}>
              <Icon name="locate" />{locating ? 'در حال جستجو…' : 'موقعیت من'}
            </button>
            <span className="lp-attr">© OpenStreetMap</span>
          </>
        )}
      </div>
      {!down && (
        <div className="lp-foot">
          <div role="status" className="lp-status sm">
            {locErr ? <span style={{ color: 'var(--bad)' }}>{locErr}</span>
              : !ready ? 'در حال بارگذاری نقشه…'
              : moving || !value ? 'نقشه را بکشید یا روی محل مورد نظر بزنید.'
              : !spot ? 'در حال پیدا کردن نشانی…'
              : client ? detectedHood || 'نام محله پیدا نشد. می‌توانید آن را وارد کنید.'
              : address ? toFaDigits(address) : 'نشانی پیدا نشد. فقط موقعیت ثبت می‌شود.'}
          </div>
          {client && value && spot && !moving && !detectedHood && (
            <input className="fld" aria-label="نام محله روی نقشه" placeholder="نام محله" maxLength={200}
              value={typedHood} onChange={e => setManualHood({ point: value, name: e.target.value })}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); confirm(); } }} />
          )}
          <button type="button" className="btn btn-p btn-w btn-lg" onClick={confirm} disabled={!canConfirm}>
            {confirmed && !moving ? 'موقعیت تأیید شد' : 'تأیید موقعیت'}
          </button>
        </div>
      )}
    </>
  );
}
