import { Link } from 'react-router';
import { useState } from 'react';
import { Icon, Segmented } from '@kelid/ui';
import { formatToman, MAX_RENT_RATE, toFaDigits } from '@kelid/core';
import { usePrefsContext } from '../App';
import { useQuery, useStorageInfo, useStore } from '../data';
import { useToast } from '../layout/Toasts';
import { useFirstVisit } from '../layout/useFirstVisit';
import type { TextSize, ThemePref } from '../prefs';
import { AccountSection } from '../auth/AccountSection';
import { useAuth, useMember } from '../auth/AuthContext';
import { TeamSection } from '../auth/TeamSection';
import { flushProfile, queueProfile } from '../auth/profile';
import { UpdateSection } from '../updates';
import { SubscriptionSection } from '../billing/SubscriptionSection';
import { CityField } from '../places/CityField';
import { useOfficeCity } from '../places/hooks';
import { amountText, onlyAmount } from '../layout/Field';

const whereText = {
  desktop: { title: 'روی همین کامپیوتر، رمزگذاری‌شده', detail: 'دیتابیس با AES-256 رمز شده و کلیدش را خود ویندوز برای حساب کاربری شما نگه می‌دارد.' },
  browser: { title: 'روی همین مرورگر', detail: 'داده در حافظه ماندگار مرورگر ذخیره می‌شود و بدون اینترنت هم در دسترس است.' },
  memory: { title: 'موقت', detail: 'این مرورگر حافظه ماندگار ندارد؛ با بستن صفحه داده‌ها پاک می‌شوند. از Chrome یا Edge به‌روز استفاده کنید.' },
  locked: { title: 'موقت (تب دیگری باز است)', detail: 'بوملک در یک تب یا پنجره دیگر همین مرورگر باز است. آن را ببندید و این صفحه را دوباره باز کنید تا به اطلاعات اصلی وصل شوید.' },
} as const;
const syncedTemp = 'اطلاعات از سرور دفتر می‌آید و هر تغییر همان لحظه فرستاده می‌شود؛ فقط بدون اینترنت چیزی روی این مرورگر نگه داشته نمی‌شود.';

export function SettingsPage() {
  const { theme, setTheme, textSize, setTextSize, userName, setUserName, officeName, setOfficeName, setWelcomed, rentRate } = usePrefsContext();
  const storage = useStorageInfo();
  const store = useStore();
  const toast = useToast();
  const first = useFirstVisit('settings');
  const hasSample = useQuery('has-sample', (s) => s.hasSampleData());
  const [confirming, setConfirming] = useState(false);
  const { status, api, withToken, setNames } = useAuth();
  // نام دفتر مال همهٔ همکاران است؛ فقط مدیر عوضش می‌کند.
  const { manager } = useMember();

  // با حساب بوملک، نام‌ها روی سرور هم عوض می‌شوند تا دستگاه‌های دیگر دفتر ببینند؛ بی‌اینترنت در صف می‌مانند.
  const saveName = (key: 'name' | 'officeName', value: string) => {
    if (key === 'name') setUserName(value);
    else setOfficeName(value);
    if (status !== 'signedIn' || !api || !value) return;
    queueProfile({ [key]: value });
    void flushProfile(api, withToken, (r) => void setNames(r.name, r.officeName, r.city, r.rentRate));
  };

  return (
    <div className={first ? 'bd set-page enter' : 'bd set-page'} style={{ paddingTop: 26 }}>
      <h1 className="t1">تنظیمات</h1>

      {/* دو ستون جدا: شما و حسابتان | دفتر و خود برنامه؛ روی صفحهٔ پهن کنار هم، روی گوشی زیر هم */}
      <div className="set-col">
        <section aria-labelledby="me" className="card col" style={{ padding: 24, gap: 14 }}>
          <h2 id="me" className="t2">شما و دفتر</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14, maxWidth: 620 }}>
            <label className="lbl">نام شما<input className="fld" defaultValue={userName} onBlur={(e) => e.target.value.trim() !== userName && saveName('name', e.target.value.trim())} placeholder="مثلاً علی رضایی" /></label>
            <label className="lbl">
              نام دفتر
              <input
                key={manager ? 'edit' : officeName}
                className="fld"
                defaultValue={officeName}
                readOnly={!manager}
                aria-describedby={manager ? undefined : 'office-only'}
                onBlur={(e) => manager && e.target.value.trim() !== officeName && saveName('officeName', e.target.value.trim())}
                placeholder="مثلاً املاک پارسا"
              />
              {!manager && <span id="office-only" className="xs mute">نام دفتر را مدیر دفتر عوض می‌کند.</span>}
            </label>
            <OfficeCity />
            {/* با نرخ تازه از دستگاه دیگر، فیلد از نو شروع می‌شود */}
            <RentRate key={rentRate} />
          </div>
          <button type="button" className="lnk sm" style={{ alignSelf: 'flex-start', border: 0, background: 'none', padding: '4px 0', display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={() => setWelcomed(false)}>
            <Icon name="spark" size="s" />
            نمایش دوباره آشنایی با بوملک
          </button>
        </section>

        <AccountSection />
      </div>

      <div className="set-col">
        {status === 'signedIn' && <TeamSection />}
        <SubscriptionSection />

        <section aria-labelledby="look" className="card col" style={{ padding: 24, gap: 14 }}>
          <h2 id="look" className="t2">ظاهر</h2>
          <div className="rw" style={{ gap: 16, flexWrap: 'wrap' }}>
            <span className="sb" style={{ width: 120 }}>پوسته</span>
            <Segmented<ThemePref>
              label="پوسته"
              value={theme}
              onChange={setTheme}
              options={[
                { value: 'light', label: <><Icon name="today" size="s" />روشن</> },
                { value: 'dark', label: <><Icon name="moon" size="s" />تیره</> },
                // در وب و گوشی «ویندوز» درست نیست؛ پوسته از خود دستگاه پیروی می‌کند.
                { value: 'auto', label: <><Icon name="pc" size="s" />{window.kelid ? 'هماهنگ با ویندوز' : 'هماهنگ با دستگاه'}</> },
              ]}
            />
          </div>
          <div className="rw" style={{ gap: 16, flexWrap: 'wrap' }}>
            <span className="sb" style={{ width: 120 }}>اندازه نوشته</span>
            <Segmented<TextSize> label="اندازه نوشته" value={textSize} onChange={setTextSize} options={[{ value: 0, label: 'معمولی' }, { value: 1, label: 'درشت' }, { value: 2, label: 'خیلی درشت' }]} />
          </div>
        </section>

        <section aria-labelledby="data" className="card col" style={{ padding: 24, gap: 16 }}>
          <div className="rw" style={{ gap: 16, alignItems: 'flex-start' }}>
            <span className="ib" style={{ width: 52, height: 52, border: 0, background: storage.persistent ? 'var(--pri-tint)' : 'var(--warn-tint)', color: storage.persistent ? 'var(--pri-text)' : 'var(--warn)', borderRadius: 16 }}>
              <Icon name={storage.persistent ? 'shield' : 'warn'} size="l" />
            </span>
            <div className="col sp" style={{ gap: 2 }}>
              <h2 id="data" className="t2">محل ذخیره اطلاعات: {whereText[storage.where].title}</h2>
              <span className="mute sm" style={{ lineHeight: 1.8 }}>
                {status === 'signedIn' && !storage.persistent ? syncedTemp : whereText[storage.where].detail}
              </span>
            </div>
          </div>
          {/* ورود از اکسل کار یک‌بارهٔ اسباب‌کشی است، نه کار هر روز؛ برای همین اینجا و در صفحهٔ خالی فایل‌هاست. */}
          <div className="rw soft" style={{ gap: 12, padding: '14px 16px', borderRadius: 14, flexWrap: 'wrap' }}>
            <span className="col sp" style={{ lineHeight: 1.6 }}>
              <span className="sb">ورود فایل‌ها از اکسل</span>
              <span className="xs mute">فایل‌هایی که در اکسل یا برنامهٔ دیگری دارید، یک‌جا به بوملک بیاورید.</span>
            </span>
            <Link viewTransition className="btn btn-s" to="/import"><Icon name="up" size="s" />انتخاب جدول</Link>
          </div>
          {hasSample && (
            <div className="rw soft" style={{ gap: 12, padding: '14px 16px', borderRadius: 14, flexWrap: 'wrap' }}>
              <span className="col sp" style={{ lineHeight: 1.6 }}>
                <span className="sb">داده نمونه</span>
                <span className="xs mute">فایل‌ها و مشتری‌های نمونه برای آشنایی با برنامه‌اند. وقتی آماده‌اید، پاکشان کنید.</span>
              </span>
              {confirming ? (
                <span className="rw" style={{ gap: 8 }}>
                  <button type="button" className="btn btn-g" onClick={() => setConfirming(false)}>انصراف</button>
                  <button
                    type="button"
                    className="btn btn-d"
                    onClick={async () => {
                      await store.clearSampleData();
                      setConfirming(false);
                      toast('داده نمونه پاک شد؛ فایل‌های خودتان سر جایشان هستند');
                    }}
                  >
                    بله، پاک شود
                  </button>
                </span>
              ) : (
                <button type="button" className="btn btn-s" onClick={() => setConfirming(true)}>پاک کردن داده نمونه</button>
              )}
            </div>
          )}
        </section>

        <UpdateSection />
      </div>
    </div>
  );
}

/** نرخ تبدیل رهن و اجاره؛ درصد تطبیق مشتری و فایل خودکار با آن حساب می‌شود. نرخ دفتر است و فقط مدیر عوضش می‌کند. */
function RentRate() {
  const { rentRate, setRentRate } = usePrefsContext();
  const { status, api, withToken, setNames } = useAuth();
  const { manager } = useMember();
  const signedIn = status === 'signedIn' && !!api;
  const canEdit = !signedIn || manager;
  const [draft, setDraft] = useState(amountText(rentRate));
  const n = Number(draft.replace(/\D/g, ''));
  const save = () => {
    // نرخ بیرون از بازهٔ سرور در صف می‌ماند و جلوی ذخیرهٔ نام و شهر را هم می‌گیرد
    // مدیری که وسط نوشتن نقشش عوض شده، دیگر نمی‌تواند ذخیره کند (سرور هم رد می‌کند و صف گیر می‌کند)
    if (!canEdit || !n || n > MAX_RENT_RATE || n === rentRate) return setDraft(amountText(rentRate));
    setRentRate(n);
    if (!signedIn) return;
    queueProfile({ rentRate: n });
    void flushProfile(api, withToken, (r) => void setNames(r.name, r.officeName, r.city, r.rentRate));
  };
  return (
    <label className="lbl">
      اجاره هر ۱۰۰ میلیون رهن
      <input
        className="fld num"
        inputMode="numeric"
        value={canEdit ? draft : amountText(rentRate)}
        readOnly={!canEdit}
        onChange={(e) => setDraft(onlyAmount(e.target.value))}
        onBlur={save}
        onKeyDown={(e) => e.key === 'Enter' && save()}
        placeholder="به تومان"
        aria-describedby="rent-rate"
      />
      <span id="rent-rate" className="xs mute" style={{ fontWeight: 400 }}>
        {n ? `${formatToman(n)} تومان در ماه (${toFaDigits(Math.round((n / 1_000_000) * 100) / 100)}٪)؛ ` : ''}
        {canEdit ? 'فایل رهن کامل «قابل تبدیل» با همین نرخ به رهن و اجاره حساب می‌شود.' : 'این نرخ را مدیر دفتر عوض می‌کند.'}
      </span>
    </label>
  );
}

/** شهر دفتر؛ فرم فایل محله و خیابان را از همین شهر پیشنهاد می‌دهد. */
function OfficeCity() {
  const { city, setCity, canEdit } = useOfficeCity();
  if (!canEdit) {
    return (
      <label className="lbl">
        شهر دفتر
        <input className="fld" value={city} readOnly aria-describedby="city-only" />
        <span id="city-only" className="xs mute">شهر دفتر را مدیر دفتر عوض می‌کند.</span>
      </label>
    );
  }
  // با عوض شدن شهر از دستگاه دیگر، فیلد از نو با شهر تازه شروع می‌شود
  return <CityEdit key={city} city={city} onSave={setCity} />;
}

function CityEdit({ city, onSave }: { city: string; onSave: (c: string) => void }) {
  const [draft, setDraft] = useState(city);
  const save = (v: string) => {
    if (v.trim() && v.trim() !== city) onSave(v.trim());
  };
  return (
    // Enter داخل فیلد شهر هم ذخیره می‌کند، نه فقط انتخاب از فهرست.
    // یک ردیف کامل می‌گیرد تا استان و شهر مثل نام و دفتر کنار هم باشند، نه زیر هم در یک ستون.
    <div style={{ gridColumn: '1 / -1' }} onKeyDown={(e) => e.key === 'Enter' && !e.defaultPrevented && (e.preventDefault(), save(draft))}>
      <CityField value={draft} onChange={setDraft} onPick={save} hint="محله و خیابان پیشنهادی فایل‌ها از این شهر می‌آید (نقشه باز OpenStreetMap)." />
    </div>
  );
}
