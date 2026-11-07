import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Icon, Logo, type IconName } from '@kelid/ui';
import { toFaDigits } from '@kelid/core';
import { usePrefsContext } from '../App';
import { CityField } from '../places/CityField';
import { useQuery, useStore } from '../data';
import { usePhone } from '../layout/usePhone';
import { callName, greetingNow, type TextSize, type ThemePref } from '../prefs';
import { WelcomeHero } from './WelcomeHero';
import { StepBar } from './StepBar';
import './welcome.css';

const STEPS = ['خوش آمدید', 'نام شما و دفتر', 'نوشته و رنگ صفحه', 'شروع کار'] as const;
// بعد از ثبت‌نام نام و دفتر را صفحهٔ ثبت‌نام گرفته؛ خوش‌آمد با «مسیر پیش رو»، راحتی چشم، شروع. قدم نام‌ها جا می‌افتد.
const SIGNUP_STEPS = [0, 2, 3];
const SIZE_LABEL = ['معمولی', 'درشت', 'خیلی درشت'] as const;
const THEMES: Array<[ThemePref, string]> = [['light', 'تم روشن'], ['dark', 'تم تیره'], ['auto', 'خودکار، مثل گوشی']];

/**
 * آشنایی بار اول: چهار قدم کوتاه با نوشتهٔ درشت و دکمه‌های بزرگ، برای کسی که اولین بار برنامه را باز می‌کند.
 * هر تغییری (اندازهٔ نوشته، پوسته) همان لحظه روی خود برنامه دیده می‌شود. همه‌جا «بعداً» هست.
 */
export function Welcome({
  continued = false,
  signedUp = false,
  onStart,
}: {
  /** همین الان از صفحهٔ ثبت‌نام آمده؛ صحنه دوباره بازی نمی‌شود. */
  continued?: boolean;
  /** دفتر با ثبت‌نام ساخته شده؛ نام و دفتر دیگر پرسیده نمی‌شوند و به جای نمونه‌ها، مسیر پیش رو نشان داده می‌شود. */
  signedUp?: boolean;
  /** آخر آشنایی: کجا برود (ثبت اولین فایل یا صفحهٔ امروز). */
  onStart?: (to: '/' | '/add') => void;
}) {
  const prefs = usePrefsContext();
  const store = useStore();
  const phone = usePhone();
  const hasSample = useQuery('has-sample', (s) => s.hasSampleData());
  const order = signedUp ? SIGNUP_STEPS : [0, 1, 2, 3];
  const [step, setStep] = useState(0);
  const [startTo, setStartTo] = useState<'/' | '/add'>('/add');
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
    if (hasSample && !keepSample) await store.clearSampleData();
    setLeaving(true);
    // انیمیشن کنار رفتن تمام شود، بعد برداشته شود
    setTimeout(() => {
      prefs.setWelcomed(true);
      if (signedUp) onStart?.(startTo);
    }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 520);
  };

  const at = order.indexOf(step);
  const next = (e?: FormEvent) => {
    e?.preventDefault();
    if (at < order.length - 1) go(order[at + 1]!);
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
    <div ref={rootRef} className={`wl${continued ? ' cont' : ''}${leaving ? ' out' : ''}`} role="dialog" aria-modal="true" aria-labelledby="wl-title">
      <WelcomeHero office={office} />

      <form className="wl-main" onSubmit={next}>
        {/* روی گوشی «بعداً» کنار خط پیشرفت می‌نشیند تا یک ردیف کامل از ارتفاع صفحه نگیرد */}
        {!phone && (
          <header className="wl-top">
            <Logo size={34} word className="lg-brand" />
            <span className="sp" />
            {!signedUp && <button type="button" className="btn btn-s" onClick={skip}>بعداً</button>}
          </header>
        )}
        <StepBar at={at} total={order.length} label={STEPS[step] ?? ''} aside={phone && !signedUp && <button type="button" className="wl-skip" onClick={skip}>بعداً</button>} />

        <div ref={bodyRef} key={step} className={`wl-body ${dir > 0 ? 'fwd' : 'back'}`}>
          {step === 0 && signedUp && (
            <>
              <span className="eb">دفترتان ساخته شد</span>
              <h1 id="wl-title" className="wl-h">{who ? `${who}، به کلید خوش آمدید` : 'به کلید خوش آمدید'}</h1>
              <p className="wl-lead">
                دفتر <b>«{office.trim() || 'شما'}»</b> آماده است. این مسیری است که پیش رو دارید:
              </p>
              <ol className="wl-path">
                <PathStep n={1} icon="files" title="فایل‌ها را ثبت کنید" text="فروش، اجاره یا رهن کامل؛ با عکس و مشخصات. هر فایل پلاک خودش را می‌گیرد." />
                <PathStep n={2} icon="users" title="مشتری‌ها و نیازشان" text="کلید خودش فایل‌های جور را برای هر مشتری پیدا می‌کند." />
                <PathStep n={3} icon="cal" title="بازدیدها و کارهای روز" text="قرارها در تقویم و صفحهٔ «امروز» یادتان می‌مانند." />
                <PathStep n={4} icon="mobile" title="روی هر دستگاهی" text="با همین شماره و رمز روی گوشی یا کامپیوتر دیگر وارد شوید؛ همه‌چیز همگام است." />
              </ol>
              <p className="wl-safe">
                <Icon name="shield" size="s" />
                <span>اطلاعات روی همین دستگاه رمزگذاری‌شده ذخیره می‌شود و هر وقت اینترنت باشد با سرور کلید همگام می‌شود. بی‌اینترنت هم کار کنید؛ چیزی گم نمی‌شود.</span>
              </p>
            </>
          )}

          {step === 0 && !signedUp && (
            <>
              <span className="eb">آشنایی کوتاه · کمتر از یک دقیقه</span>
              <h1 id="wl-title" className="wl-h">به کلید خوش آمدید</h1>
              <p className="wl-lead">دفتر املاکتان، مرتب و همیشه دم دست؛ حتی وقتی اینترنت نیست.</p>
              <ul className="wl-points">
                <Point icon="shield" title="اطلاعات فقط روی همین دستگاه" text="فایل‌ها و شمارهٔ مالک‌ها رمزگذاری‌شده نگه داشته می‌شوند." />
                <Point icon="spark" title="مشتری جور را خودش پیدا می‌کند" text="هر فایل تازه با نیاز مشتری‌ها مقایسه می‌شود." />
                <Point icon="cal" title="قرار و قرارداد در یک جا" text="بازدیدها، امضاها و کمیسیون‌ها از یاد نمی‌روند." />
              </ul>
            </>
          )}

          {step === 1 && (
            <>
              <span className="eb">آشنایی</span>
              <h1 id="wl-title" className="wl-h">شما را چه صدا کنیم؟</h1>
              <p className="wl-lead">{phone ? 'هر وقت خواستید از تنظیمات هم عوض می‌شود.' : 'اسم شما در خوش‌آمد صفحهٔ «امروز» و اسم دفتر کنار منو می‌آید. هر وقت خواستید در تنظیمات عوضشان کنید.'}</p>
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
              <span className="eb">{signedUp ? 'یک تنظیم کوچک' : 'راحتی چشم'}</span>
              <h1 id="wl-title" className="wl-h">اندازهٔ نوشته و رنگ صفحه</h1>
              {!phone && <p className="wl-lead">هر کدام را بزنید، همین حالا روی کل برنامه دیده می‌شود. بعداً از تنظیمات هم عوض می‌شود.</p>}
              <span className="wl-gl" id="wl-gl-size">اندازهٔ نوشته</span>
              <div className="wl-choices" role="radiogroup" aria-labelledby="wl-gl-size">
                {([0, 1, 2] as TextSize[]).map((z) => (
                  <Choice key={z} on={prefs.textSize === z} onClick={() => prefs.setTextSize(z)} label={phone ? SIZE_LABEL[z] : `نوشتهٔ ${SIZE_LABEL[z]}`}>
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
                انتخاب شما: نوشتهٔ <b>{SIZE_LABEL[prefs.textSize]}</b>، <b>{THEMES.find(([t]) => t === prefs.theme)?.[1]}</b>
              </p>
            </>
          )}

          {step === 3 && (
            <>
              <span className="eb">آماده‌اید</span>
              <h1 id="wl-title" className="wl-h">{who ? `${who}، از کجا شروع کنیم؟` : 'از کجا شروع کنیم؟'}</h1>
              {signedUp ? (
                <>
                  <p className="wl-lead">دفترتان خالی و آماده است. هر چه ثبت کنید همان لحظه ذخیره می‌شود.</p>
                  <div className="wl-choices two" role="radiogroup" aria-label="شروع">
                    <Choice on={startTo === '/add'} onClick={() => setStartTo('/add')} label="ثبت اولین فایل" hint="کمتر از یک دقیقه؛ بقیه را بعداً کامل کنید.">
                      <Icon name="plus" size="l" />
                    </Choice>
                    <Choice on={startTo === '/'} onClick={() => setStartTo('/')} label="اول نگاهی به برنامه" hint="صفحهٔ «امروز» و منوها را ببینید.">
                      <Icon name="today" size="l" />
                    </Choice>
                  </div>
                </>
              ) : hasSample ? (
                <>
                  <p className="wl-lead">چند فایل و مشتری نمونه گذاشته‌ایم تا برنامه را بی‌دغدغه امتحان کنید.</p>
                  <div className="wl-choices two" role="radiogroup" aria-label="دادهٔ نمونه">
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
          {at > 0 ? (
            <button type="button" className="btn btn-back btn-lg" onClick={() => go(order[at - 1]!)}><Icon name="back" size="s" />قبلی</button>
          ) : (
            signedUp && <button type="button" className="btn btn-back btn-lg" onClick={skip}>بعداً</button>
          )}
          <span className="sp" />
          <button type="submit" className="btn btn-p btn-lg wl-primary">
            {step === 0 && !signedUp ? 'شروع آشنایی' : at === order.length - 1 ? (signedUp && startTo === '/add' ? 'ثبت اولین فایل' : 'ورود به کلید') : `بعدی: ${STEPS[order[at + 1]!]}`}
            <Icon name="chl" size="s" />
          </button>
        </footer>
      </form>
    </div>
  );
}

function PathStep({ n, icon, title, text }: { n: number; icon: IconName; title: string; text: string }) {
  return (
    <li>
      <span className="wl-pn" aria-hidden="true">{toFaDigits(n)}</span>
      <span className="col" style={{ minWidth: 0 }}>
        <b><Icon name={icon} size="s" />{title}</b>
        <span className="mute">{text}</span>
      </span>
    </li>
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
