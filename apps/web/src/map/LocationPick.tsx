import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@kelid/ui';
import { normalizeForSearch, toEnDigits, toFaDigits, type DealType, type GeoPoint } from '@kelid/core';
import { useSlow } from '../data';
import type { KelidMap } from './engine';
import { useCityPlaces } from '../places/hooks';
import { canonical, fullAddress, sameName, type Spot } from './near';
import './map.css';

// جای ملک روی نقشه: پین وسط نقشه ثابت است و مشاور نقشه را زیرش می‌کشد (مثل اسنپ)؛ برای دست لرزان و
// انگشت روی گوشی از «کشیدن پین» ساده‌تر است. رنگ پین همان رنگ پلاک نوع معامله است.

const TEHRAN = { center: [51.389, 35.6892] as [number, number], zoom: 11 };
const LAST = 'kelid.map.last';

/** فایل بعدی همان‌جا باز شود که فایل قبلی علامت خورد؛ دفترها معمولاً در چند محلهٔ نزدیک کار می‌کنند. */
function lastView(): { center: [number, number]; zoom: number } {
  try {
    const v = JSON.parse(localStorage.getItem(LAST) ?? 'null') as { center: [number, number]; zoom: number } | null;
    if (v && Number.isFinite(v.center[0]) && Number.isFinite(v.center[1]) && Number.isFinite(v.zoom)) return v;
  } catch { /* حافظهٔ مرورگر در دسترس نیست */ }
  return TEHRAN;
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;

export function LocationPick({ city: cityName, value, onChange, deal, hood, street, address: addressNow, onPlace }: {
  /** شهر فایل؛ نام محله و خیابان نزدیک پین به نوشتار فهرست همین شهر درمی‌آید */
  city: string;
  value?: GeoPoint; onChange: (p: GeoPoint | undefined) => void; deal: DealType;
  /** محله و خیابان فعلی فرم، و نوشتن پیشنهاد نقشه در آن‌ها */
  hood: string; street: string; address: string; onPlace: (p: { hood?: string; street?: string; address: string }) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const mapRef = useRef<KelidMap | null>(null);
  const pick = useRef(onChange);
  useEffect(() => { pick.current = onChange; }, [onChange]);
  const [ready, setReady] = useState(false);
  const [moving, setMoving] = useState(false);
  const [full, setFull] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [locating, setLocating] = useState(false);
  const [locErr, setLocErr] = useState('');
  const slow = useSlow(!ready && online && !failed);
  // «این‌جا کجاست؟»: محله و خیابان نزدیک پین، به نوشتار فهرست شهر فایل
  const [raw, setRaw] = useState<Spot | null>(null);
  const city = useCityPlaces(cityName);
  const spot = useMemo(() => (raw ? canonical(raw, city) : null), [raw, city]);
  // فقط نقطهٔ شروع؛ بعد از آن خود نقشه جای پین است
  const [start] = useState(() => (value ? { center: [value.lng, value.lat] as [number, number], zoom: 16 } : lastView()));

  useEffect(() => {
    const on = () => { setOnline(true); setFailed(false); };
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  useEffect(() => {
    if (!online) return;
    let map: KelidMap | undefined;
    let dead = false;
    let theme: MutationObserver | undefined;
    void import('./engine')
      .then(({ openMap, restyle, spotNear }) => {
        const el = box.current;
        if (dead || !el) return;
        const c = mapRef.current?.getCenter();
        map = openMap(el, c ? [c.lng, c.lat] : start.center, mapRef.current?.getZoom() ?? start.zoom);
        mapRef.current = map;
        const m = map;
        let gotTile = false;
        let user = false;
        // بعد از هر علامت زدن (و در ویرایش، از اول) وقتی کاشی‌ها رسیدند نشانی پیدا می‌شود
        let want = start.zoom >= 16;
        m.on('idle', () => {
          if (!want) return;
          want = false;
          const at = m.getCenter();
          void spotNear(m, at).then((s) => {
            // تا نشانی برسد، پین جابه‌جا نشده باشد
            const c = m.getCenter();
            if (dead || c.lng !== at.lng || c.lat !== at.lat) return;
            setRaw(s.hood || s.street ? s : null);
          });
        });
        m.on('data', (e) => { if (e.dataType === 'source' && 'tile' in e && e.tile) gotTile = true; });
        m.on('error', () => { if (!gotTile) setFailed(true); });
        m.once('load', () => setReady(true));
        // فقط حرکتی که خود مشاور داد پین را جابه‌جا می‌کند، نه باز شدن نقشه یا دکمهٔ بزرگ‌نمایی
        m.on('movestart', (e) => { if (e.originalEvent || (e as { pick?: boolean }).pick) { user = true; setMoving(true); setRaw(null); } });
        m.on('moveend', () => {
          setMoving(false);
          if (!user) return;
          user = false;
          const p = m.getCenter();
          pick.current({ lat: round(p.lat), lng: round(p.lng) });
          want = true;
          m.triggerRepaint();
          try { localStorage.setItem(LAST, JSON.stringify({ center: [p.lng, p.lat], zoom: m.getZoom() })); } catch { /* اختیاری */ }
        });
        theme = new MutationObserver(() => restyle(m, el));
        theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
      })
      .catch(() => setFailed(true));
    return () => {
      dead = true;
      theme?.disconnect();
      map?.remove();
      setReady(false);
    };
  }, [online, retry, start]);

  // پین از جای دیگری (مثلاً لینک آگهی) پر شد: نقشه همان‌جا برود
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !value) return;
    const c = m.getCenter();
    if (Math.abs(c.lat - value.lat) > 1e-5 || Math.abs(c.lng - value.lng) > 1e-5) m.jumpTo({ center: [value.lng, value.lat], zoom: Math.max(m.getZoom(), 15) });
  }, [value, ready]);

  // محله یا خیابان در فرم نوشته شد و پین هنوز نخورده: نقشه همان‌جا برود تا مشاور فقط کمی جابه‌جایش کند.
  // جای محله از فهرست شهر دفتر است؛ خیابان روی کاشی‌های دور محله‌اش (یا محله‌های خود خیابان) پیدا می‌شود.
  const went = useRef('');
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready || value || !city) return;
    const hn = normalizeForSearch(hood);
    const h = hn ? city.hoodIndex.findIndex((x) => x.norm === hn) : -1;
    const name = street.trim();
    const sn = normalizeForSearch(name);
    const si = sn ? city.streetIndex.findIndex((x) => x.norm === sn || x.bare === sn) : -1;
    const bases = [...new Set([h, ...(city.streets[si]?.hoods ?? [])])].map((i) => city.hoodAt[i]).filter((x): x is [number, number] => !!x);
    const first = bases[0];
    if (!first) return;
    const key = `${h}|${sn}`;
    if (went.current === key) return;
    let live = true;
    // تا تایپ تمام شود
    const t = setTimeout(() => {
      void (async () => {
        let to: { center: [number, number]; zoom: number } = { center: first, zoom: 15 };
        if (name) {
          const { streetNear } = await import('./engine');
          for (const [lng, lat] of bases) {
            const p = await streetNear(m, { lng, lat }, name).catch(() => undefined);
            if (p) { to = { center: [p.lng, p.lat], zoom: 16.5 }; break; }
          }
        }
        if (!live) return;
        went.current = key;
        m.flyTo({ ...to, duration: 1000 });
      })();
    }, 450);
    return () => { live = false; clearTimeout(t); };
  }, [hood, street, city, ready, value]);

  // بزرگ‌نمایی روی نقشه فقط نقشه را بزرگ کند، نه کل صفحه را: Ctrl/⌘ + چرخ (و نیشگون تاچ‌پد) روی برچسب نشانی،
  // دکمه‌ها یا پیش از بار شدن نقشه به مرورگر نمی‌رسد و به خود نقشه داده می‌شود؛ نیشگون آیفون (gesture) هم.
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const m = mapRef.current;
      const onMap = e.target instanceof Node && !!box.current?.contains(e.target);
      if (onMap || !(e.ctrlKey || e.metaKey || (m && !m.cooperativeGestures.isEnabled()))) return;
      e.preventDefault();
      m?.getCanvas().dispatchEvent(new WheelEvent('wheel', e));
    };
    const noZoom = (e: Event) => e.preventDefault();
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('gesturestart', noZoom, { passive: false });
    el.addEventListener('gesturechange', noZoom, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('gesturestart', noZoom);
      el.removeEventListener('gesturechange', noZoom);
    };
  }, []);

  // تمام‌صفحه: حرکت آزاد نقشه، Esc می‌بندد
  useEffect(() => {
    const m = mapRef.current;
    if (full) m?.cooperativeGestures.disable();
    else m?.cooperativeGestures.enable();
    m?.resize();
    if (!full) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setFull(false); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [full, ready]);

  // نشانی کامل برای فیلد: رقم‌ها انگلیسی، مثل هر چیزی که در فیلد تایپ می‌شود
  const address = spot ? toEnDigits(fullAddress(spot)) : '';
  // زنجیرهٔ نشانی روی برچسب، بی محله (که درشت بالایش آمده)
  const path = spot ? [spot.main, spot.street !== spot.hood ? spot.street : undefined, spot.number && `پلاک ${spot.number}`].filter((x): x is string => !!x) : [];
  const written = !!spot && (!spot.hood || sameName(hood, spot.hood)) && (!spot.street || sameName(street, spot.street)) && (!address || sameName(addressNow, address));

  const zoom = (d: number) => mapRef.current?.easeTo({ zoom: mapRef.current.getZoom() + d, duration: 250 });

  const locate = () => {
    setLocErr('');
    if (!navigator.geolocation) return setLocErr('این دستگاه موقعیت‌یاب ندارد.');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        mapRef.current?.flyTo({ center: [pos.coords.longitude, pos.coords.latitude], zoom: 17, duration: 900 }, { pick: true });
      },
      () => { setLocating(false); setLocErr('موقعیت شما پیدا نشد؛ اجازهٔ موقعیت را بدهید یا نقشه را دستی بکشید.'); },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  };

  const down = !online || failed;
  return (
    <div className={`lp${full ? ' full' : ''}`}>
      <div className="lp-head">
        <span className="lbl">جای ملک روی نقشه <span className="hint">اختیاری</span></span>
        {full && <button type="button" className="btn btn-p" onClick={() => setFull(false)}><Icon name="check" size="s" thick />{value ? 'همین‌جاست' : 'بستن'}</button>}
      </div>
      <div ref={frame} className="lp-box">
        <div ref={box} className="lp-map" role="application" aria-label="نقشه؛ نقشه را بکشید تا پین روی جای ملک بنشیند" />
        {slow && <span className="skel lp-skel" aria-hidden="true" />}
        {down ? (
          <div className="lp-down">
            <Icon name="cloud" size="l" />
            <span className="sb">{online ? 'نقشه باز نشد.' : 'بدون اینترنت نقشه باز نمی‌شود.'}</span>
            <span className="xs mute">بقیهٔ فرم بدون نقشه هم ثبت می‌شود؛ جای ملک را بعداً هم می‌شود زد.</span>
            {online && <button type="button" className="btn btn-s" onClick={() => { setFailed(false); setRetry((n) => n + 1); }}>دوباره امتحان کنید</button>}
          </div>
        ) : (
          <>
            <div className={`lp-pin ${deal}${value ? ' on' : ''}${moving ? ' lift' : ''}`} aria-hidden="true">
              {!value && !moving && ready && <span className="lp-tip pop-in">نقشه را بکشید تا پین روی ملک بنشیند</span>}
              <svg viewBox="0 0 40 52" width="40" height="52">
                <path d="M20 51C20 51 3 32.5 3 19.5a17 17 0 0 1 34 0C37 32.5 20 51 20 51Z" />
                <circle cx="20" cy="19.5" r="7" />
              </svg>
              <span className="lp-dot" />
            </div>
            {spot && value && !moving && (
              // برچسب نشانی مثل جاکلیدی از پین آویزان است؛ یک لمس، محله، خیابان و نشانی کامل را در فرم می‌نویسد.
              <div className={`lp-tag ${deal}`} role="group" aria-label="نشانی پیشنهادی نقشه">
                <span className="lp-tag-k">این‌جا</span>
                <b className="lp-tag-h">{toFaDigits(spot.hood ?? spot.street ?? '')}</b>
                {path.length > 0 && (
                  <span className="lp-tag-path">
                    {path.map((x, i) => (
                      <span key={x} className="lp-tag-step">{i > 0 && <Icon name="chl" size="s" />}{toFaDigits(x)}</span>
                    ))}
                  </span>
                )}
                {spot.landmark && <span className="lp-tag-near"><Icon name="pin" size="s" />نزدیک {toFaDigits(spot.landmark)}</span>}
                {written ? (
                  <span className="lp-tag-ok"><Icon name="check" size="s" thick />محله، خیابان و نشانی در فرم نوشته شد</span>
                ) : (
                  <button type="button" className="lp-tag-go" onClick={() => onPlace({ hood: spot.hood, street: spot.street, address })}>
                    <Icon name="edit" size="s" />{spot.hood && spot.street ? 'محله، خیابان و نشانی را بنویس' : 'در فرم بنویس'}
                  </button>
                )}
              </div>
            )}
            <div className="lp-ctl">
              <button type="button" onClick={() => setFull((x) => !x)} aria-label={full ? 'کوچک کردن نقشه' : 'نقشهٔ تمام‌صفحه'}><Icon name={full ? 'shrink' : 'expand'} size="s" /></button>
              <span className="lp-grp">
                <button type="button" onClick={() => zoom(1)} aria-label="بزرگ‌نمایی"><Icon name="plus" size="s" /></button>
                <button type="button" onClick={() => zoom(-1)} aria-label="کوچک‌نمایی"><Icon name="minus" size="s" /></button>
              </span>
              <button type="button" onClick={locate} aria-label="جای فعلی من" aria-busy={locating} className={locating ? 'busy' : ''}><Icon name="locate" size="s" /></button>
            </div>
            <span className="lp-attr">© OpenStreetMap</span>
          </>
        )}
      </div>
      <div className="lp-foot" aria-live="polite">
        {locErr ? (
          <span className="xs" style={{ color: 'var(--bad)' }}>{locErr}</span>
        ) : value ? (
          <>
            <span className="lp-ok"><Icon name="check" size="s" thick /></span>
            <span className="sm sb">جای ملک علامت خورد</span>
            <span className="sp" />
            <button type="button" className="btn btn-s btn-sm" onClick={() => { setRaw(null); pick.current(undefined); }}>پاک کردن</button>
          </>
        ) : (
          <span className="xs mute">نقشه را بکشید یا «جای فعلی من» را بزنید؛ وقتی در خود ملک هستید سریع‌تر است.</span>
        )}
      </div>
    </div>
  );
}
