import { useEffect, useRef, useState } from 'react';
import { Icon } from '@kelid/ui';
import type { DealType, GeoPoint } from '@kelid/core';
import { useSlow } from '../data';
import type { KelidMap } from './engine';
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

export function LocationPick({ value, onChange, deal }: { value?: GeoPoint; onChange: (p: GeoPoint | undefined) => void; deal: DealType }) {
  const box = useRef<HTMLDivElement>(null);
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
      .then(({ openMap, restyle }) => {
        const el = box.current;
        if (dead || !el) return;
        const c = mapRef.current?.getCenter();
        map = openMap(el, c ? [c.lng, c.lat] : start.center, mapRef.current?.getZoom() ?? start.zoom);
        mapRef.current = map;
        const m = map;
        let gotTile = false;
        let user = false;
        m.on('data', (e) => { if (e.dataType === 'source' && 'tile' in e && e.tile) gotTile = true; });
        m.on('error', () => { if (!gotTile) setFailed(true); });
        m.once('load', () => setReady(true));
        // فقط حرکتی که خود مشاور داد پین را جابه‌جا می‌کند، نه باز شدن نقشه یا دکمهٔ بزرگ‌نمایی
        m.on('movestart', (e) => { if (e.originalEvent || (e as { pick?: boolean }).pick) { user = true; setMoving(true); } });
        m.on('moveend', () => {
          setMoving(false);
          if (!user) return;
          user = false;
          const p = m.getCenter();
          pick.current({ lat: round(p.lat), lng: round(p.lng) });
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
      <div className="lp-box">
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
            <button type="button" className="btn btn-s btn-sm" onClick={() => pick.current(undefined)}>پاک کردن</button>
          </>
        ) : (
          <span className="xs mute">نقشه را بکشید یا «جای فعلی من» را بزنید؛ وقتی در خود ملک هستید سریع‌تر است.</span>
        )}
      </div>
    </div>
  );
}
