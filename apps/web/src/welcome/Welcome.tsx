import { useWrite } from '../layout/useWrite';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Icon, Logo, type IconName } from '@kelid/ui';
import { usePrefsContext } from '../App';
import { CityField } from '../places/CityField';
import { useQuery, useStore } from '../data';
import { usePhone } from '../layout/usePhone';
import { callName, greetingNow, type TextSize, type ThemePref } from '../prefs';
import { WelcomeHero } from './WelcomeHero';
import { StepBar } from './StepBar';
import './welcome.css';

const STEPS = ['خوش آمدید', 'نام شما و دفتر', 'نوشته و رنگ صفحه', 'شروع کار'] as const;
const SIZE_LABEL = ['معمولی', 'درشت', 'خیلی درشت'] as const;
const THEMES: Array<[ThemePref, string]> = [['light', 'تم روشن'], ['dark', 'تم تیره'], ['auto', 'تم خودکار']];

/** راه‌اندازی نسخه آفلاین با امکان انتخاب داده‌های نمونه. */
export function Welcome() {
  const prefs = usePrefsContext();
  const store = useStore();
  const write = useWrite();
  const phone = usePhone();
  const hasSample = useQuery('has-sample', (s) => s.hasSampleData());
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [name, setName] = useState(prefs.userName);
  const [office, setOffice] = useState(prefs.officeName);
  const [city, setCity] = useState(prefs.city);
  const [keepSample, setKeepSample] = useState(true);
  const [leaving, setLeaving] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // هر قدم تازه، اولین فیلد یا دکمهٔ اصلی‌اش فوکوس می‌گیرد تا با Enter جلو رفت.
  useEffect(() => {
    if (phone) return;
    bodyRef.current?.querySelector<HTMLElement>('input, .wl-primary')?.focus();
  }, [step, phone]);

  const go = (n: number) => {
    setDir(n > step ? 1 : -1);
    setStep(n);
    // روی گوشی قدم تازه از بالای صفحه شروع شود
    rootRef.current?.scrollTo({ top: 0 });
  };

  const finish = async () => {
    prefs.setUserName(name.trim());
    prefs.setOfficeName(office.trim());
    if (city.trim()) prefs.setCity(city.trim());
    if (hasSample && !keepSample && !(await write(() => store.clearSampleData()))) return;
    setLeaving(true);
    // انیمیشن کنار رفتن تمام شود، بعد برداشته شود
    setTimeout(() => {
      prefs.setWelcomed(true);
    }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 520);
  };

  const next = (e?: FormEvent) => {
    e?.preventDefault();
    if (step < STEPS.length - 1) go(step + 1);
    else void finish();
  };

  const skip = () => {
    prefs.setUserName(name.trim());
    prefs.setOfficeName(office.trim());
    if (city.trim()) prefs.setCity(city.trim());
    prefs.setWelcomed(true);
  };

  const who = callName(name);

  // Enter در فیلد اسم به فیلد دفتر برود، نه قدم بعد؛ روی صفحه‌کلید گوشی طبیعی‌تر است
  const toOffice = (ev: KeyboardEvent<HTMLInputElement>) => {
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    ev.currentTarget.closest('label')?.nextElementSibling?.querySelector('input')?.focus();
  };

  return (
    <div ref={rootRef} className={`wl${leaving ? ' out' : ''}`} role="dialog" aria-modal="true" aria-labelledby="wl-title">
      <WelcomeHero office={office} />

      <form className="wl-main" onSubmit={next}>
        {/* «بعداً» همیشه بالای صفحه است، نه کنار دکمهٔ اصلی (خواست مهدی)؛ روی گوشی کنار خط پیشرفت می‌نشیند تا یک ردیف کامل از ارتفاع صفحه نگیرد */}
        {!phone && (
          <header className="wl-top">
            <Logo size={34} word className="lg-brand" />
            <span className="sp" />
            <button type="button" className="btn btn-s" onClick={skip}>بعداً</button>
          </header>
        )}
        <StepBar at={step} total={STEPS.length} label={STEPS[step] ?? ''} aside={phone && <button type="button" className="wl-skip" onClick={skip}>بعداً</button>} />
        {/* قدم قبلی: فقط یک فلش زیر خط پیشرفت، جدا از دکمهٔ اصلی پایین (خواست مهدی) */}
        {step > 0 && (
          <div className="wl-backrow">
            <button type="button" className="ib wl-back" onClick={() => go(step - 1)} aria-label="قبلی" title="قبلی">
              <Icon name="back" />
            </button>
          </div>
        )}

        <div ref={bodyRef} key={step} className={`wl-body ${dir > 0 ? 'fwd' : 'back'}`}>
          {step === 0 && (
            <>
              <span className="eb">آشنایی کوتاه · کمتر از یک دقیقه</span>
              <h1 id="wl-title" className="wl-h">به بوملک خوش آمدید</h1>
              <p className="wl-lead">دفتر املاکتان، مرتب و همیشه دم دست؛ حتی وقتی اینترنت نیست.</p>
              <ul className="wl-points">
                <Point icon="shield" title="اطلاعات فقط روی همین دستگاه" text="فایل‌ها و شماره مالک‌ها رمزگذاری‌شده نگه داشته می‌شوند." />
                <Point icon="spark" title="مشتری جور را خودش پیدا می‌کند" text="هر فایل تازه با نیاز مشتری‌ها مقایسه می‌شود." />
                <Point icon="cal" title="قرار و قرارداد در یک جا" text="بازدیدها، امضاها و کمیسیون‌ها از یاد نمی‌روند." />
              </ul>
            </>
          )}

          {step === 1 && (
            <>
              <span className="eb">آشنایی</span>
              <h1 id="wl-title" className="wl-h">شما را چه صدا کنیم؟</h1>
              <p className="wl-lead">{phone ? 'هر وقت خواستید از تنظیمات هم عوض می‌شود.' : 'اسم شما در خوش‌آمد صفحه «امروز» و اسم دفتر کنار منو می‌آید. هر وقت خواستید در تنظیمات عوضشان کنید.'}</p>
              <div className="wl-fields">
                <label className="lbl">نام شما<input className="fld wl-fld" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={toOffice} enterKeyHint="next" placeholder="مثلاً علی رضایی" autoComplete="name" /></label>
                <label className="lbl">نام دفتر<input className="fld wl-fld" value={office} onChange={(e) => setOffice(e.target.value)} enterKeyHint="next" placeholder="مثلاً املاک پارسا" autoComplete="organization" /></label>
              </div>
              <CityField value={city} onChange={setCity} className="wl-fld" hint={phone ? undefined : 'محله‌ها و خیابان‌های پیشنهادی فایل‌ها از همین شهر می‌آیند.'} />
              <div className="wl-preview" aria-live="polite">
                <Logo size={36} />
                <span className="col" style={{ minWidth: 0 }}>
                  <b className="wl-ell">{office.trim() || 'نام دفتر'}</b>
                  <span className="xs mute">{greetingNow()}{who ? `، ${who}` : ''}</span>
                </span>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <span className="eb">راحتی چشم</span>
              <h1 id="wl-title" className="wl-h">اندازه نوشته و رنگ صفحه</h1>
              {!phone && <p className="wl-lead">هر کدام را بزنید، همین حالا روی کل برنامه دیده می‌شود. بعداً از تنظیمات هم عوض می‌شود.</p>}
              <span className="wl-gl" id="wl-gl-size">اندازه نوشته</span>
              <div className="wl-choices" role="radiogroup" aria-labelledby="wl-gl-size">
                {([0, 1, 2] as TextSize[]).map((z) => (
                  <Choice key={z} on={prefs.textSize === z} onClick={() => prefs.setTextSize(z)} label={phone ? SIZE_LABEL[z] : `نوشته ${SIZE_LABEL[z]}`}>
                    <span className="wl-aa" style={{ fontSize: [22, 28, 34][z] }}>آ ب پ</span>
                  </Choice>
                ))}
              </div>
              <span className="wl-gl" id="wl-gl-theme">رنگ صفحه (تم)</span>
              <div className="wl-choices" role="radiogroup" aria-labelledby="wl-gl-theme">
                {THEMES.map(([t, label]) => (
                  <Choice key={t} on={prefs.theme === t} onClick={() => prefs.setTheme(t)} label={phone && t === 'auto' ? 'خودکار' : label}>
                    <span className={`wl-win ${t}`}><i /><i /><i /></span>
                  </Choice>
                ))}
              </div>
              <p className="wl-picked" aria-live="polite">
                <Icon name="check" size="s" thick />
                انتخاب شما: نوشته <b>{SIZE_LABEL[prefs.textSize]}</b>، <b>{THEMES.find(([t]) => t === prefs.theme)?.[1]}</b>
              </p>
            </>
          )}

          {step === 3 && (
            <>
              <span className="eb">آماده‌اید</span>
              <h1 id="wl-title" className="wl-h">{who ? `${who}، از کجا شروع کنیم؟` : 'از کجا شروع کنیم؟'}</h1>
              {hasSample ? (
                <>
                  <p className="wl-lead">چند فایل و مشتری نمونه گذاشته‌ایم تا برنامه را بی‌دغدغه امتحان کنید.</p>
                  <div className="wl-choices two" role="radiogroup" aria-label="داده نمونه">
                    <Choice on={keepSample} onClick={() => setKeepSample(true)} label="اول با نمونه‌ها آشنا می‌شوم" hint="هر وقت خواستید از تنظیمات پاکشان کنید.">
                      <Icon name="spark" size="l" />
                    </Choice>
                    <Choice on={!keepSample} onClick={() => setKeepSample(false)} label="دفتر خالی؛ فایل‌های خودم را ثبت می‌کنم" hint="فقط نمونه‌ها پاک می‌شوند.">
                      <Icon name="files" size="l" />
                    </Choice>
                  </div>
                </>
              ) : (
                <p className="wl-lead">همه‌چیز آماده است.</p>
              )}
              {!phone && (
                <div className="wl-keys">
                  <span><span className="kbd">Ctrl N</span> فایل تازه</span>
                  <span><span className="kbd">Ctrl K</span> جستجو در همه‌چیز</span>
                  <span><span className="kbd">Esc</span> بستن هر پنجره</span>
                </div>
              )}
            </>
          )}
        </div>

        <footer className="wl-ft">
          <button type="submit" className="btn btn-p btn-lg wl-primary">
            {step === 0 ? 'شروع آشنایی' : step === STEPS.length - 1 ? 'ورود به بوملک' : 'بعدی'}
          </button>
        </footer>
      </form>
    </div>
  );
}

function Point({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <li>
      <span className="wl-pi"><Icon name={icon} /></span>
      <span className="col"><b>{title}</b><span className="mute">{text}</span></span>
    </li>
  );
}

function Choice({ on, onClick, label, hint, children }: { on: boolean; onClick: () => void; label: string; hint?: string; children: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={on} className="wl-choice" onClick={onClick}>
      <span className="wl-choice-art" aria-hidden="true">{children}</span>
      <span className="wl-choice-txt">
        <span className="wl-choice-l">{label}</span>
        {hint && <span className="xs mute">{hint}</span>}
      </span>
      <span className="wl-tick" aria-hidden="true"><Icon name="check" size="s" thick /></span>
    </button>
  );
}
