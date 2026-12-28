import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { Icon } from '@kelid/ui';
import { folderLimitMessage, isFileOnly, TRIAL_DAYS, toFaDigits, type LicenseInfo } from '@kelid/core';
import { useAuth, useMember } from '../auth/AuthContext';
import { useToast } from '../layout/Toasts';
import { useLicense } from './license';
import { onBlockedWrite } from './readOnly';
import { useCanGoBack, useGoBack } from '../layout/useGoBack';
import { TrialPrices } from './TrialPrices';
import { useCatalog } from './catalog';
import { daysLeftText, planName, untilText, useLicenseWatch, useLiveLicense } from './useBilling';
import './billing.css';

/** چرا ثبت بسته است، به زبان کاربر. */
function blockedText(l: LicenseInfo, manager: boolean): string {
  if (l.phase === 'suspended') return 'حساب دفتر موقتاً بسته شده است. برای باز شدنش با پشتیبانی بوملک تماس بگیرید.';
  if (l.freeLimits) return 'سهمیه‌های رایگان دفتر تمام شده‌اند. فایل‌ها و اطلاعات قبلی را می‌بینید. برای ثبت و ویرایش، اشتراک را ارتقا دهید.';
  if (l.trial) {
    return manager
      ? 'دوره رایگان تمام شد. اطلاعات دفتر همچنان قابل مشاهده است. برای ثبت و ویرایش، اشتراک را فعال کنید.'
      : 'دوره رایگان تمام شد. اطلاعات دفتر قابل مشاهده است. برای فعال کردن اشتراک به مدیر دفتر اطلاع دهید.';
  }
  return manager
    ? 'اشتراک دفتر تمام شده است. اطلاعات‌تان سر جایش است و دیده می‌شود؛ برای ثبت و ویرایش، اشتراک را تمدید کنید.'
    : 'اشتراک دفتر تمام شده است. اطلاعات‌تان سر جایش است و دیده می‌شود؛ برای ثبت و ویرایش، مدیر دفتر باید تمدید کند.';
}

const DISMISS = 'kelid.licenseBar';
const dayInTehran = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' });
const today = () => dayInTehran.format(new Date());

/**
 * یادآوری چند روز مانده به پایان فقط در «امروز» (قابل بستن برای امروز)؛ بعد از پایان، توضیح فقط‌خواندنی بالای همهٔ صفحه‌ها (بسته نمی‌شود).
 * در صفحهٔ اشتراک هیچ‌کدام نیست: کاربر همان‌جا دارد می‌خرد و دکمهٔ «تمدید» آنجا بی‌معناست.
 * همین‌جا هم وقتی ثبت بسته است، هر دقیقه وضعیت از سرور پرسیده می‌شود تا با تمدید بی‌درنگ باز شود.
 */
export function LicenseBar() {
  const lic = useLicense();
  const { manager } = useMember();
  const { pathname } = useLocation();
  const { session } = useAuth();
  const key = `${DISMISS}.${session?.office.id ?? ''}`;
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  });
  const stamp = `${lic?.expiresAt}:${today()}`;
  const hidden = dismissed === stamp;
  useEffect(() => {
    if (!hidden) return;
    const day = today();
    const timer = setInterval(() => {
      if (day !== today()) setDismissed(null);
    }, 60_000);
    return () => clearInterval(timer);
  }, [hidden]);
  useLicenseWatch(!!lic?.readOnly);
  useLiveLicense();
  if (!lic || pathname === '/plans') return null;

  if (lic.readOnly) {
    return (
      <>
        <div className="lic-bar bad enter" role="status">
          <Icon name="lock" />
          <span>{blockedText(lic, manager)}</span>
          {manager && (lic.phase === 'expired' || !!lic.freeLimits) && (
            <span className="lic-acts">
              <Link className="btn btn-p" to="/plans" viewTransition>
                {lic.freeLimits ? 'ارتقای اشتراک' : lic.trial ? 'مشاهده پلن‌ها' : 'تمدید اشتراک'}
              </Link>
            </span>
          )}
        </div>
        {manager && lic.trial && lic.phase === 'expired' && pathname === '/' && (
          <details className="trial-ended" open>
            <summary>پلن‌ها و قیمت‌ها</summary>
            <TrialPrices />
          </details>
        )}
      </>
    );
  }
  if (lic.phase !== 'ending' || hidden || pathname !== '/') return null;
  return (
    <div className="lic-bar enter" role="status">
      <Icon name="bell" />
      <span>
        {lic.trial
          ? lic.daysLeft === 1 ? 'آخرین روز دوره رایگان است.' : `${toFaDigits(lic.daysLeft)} روز از دوره رایگان مانده است.`
          : lic.daysLeft === 1 ? 'اشتراک دفتر امروز تمام می‌شود.' : `${toFaDigits(lic.daysLeft)} روز تا پایان اشتراک دفتر مانده است.`}
        {!manager ? ' به مدیر دفتر یادآوری کنید.' : lic.trial ? ' پس از آن، پلن رایگان تک‌نفره فعال می‌شود.' : ' بعد از پایان، اشتراک را تمدید کنید.'}
      </span>
      <span className="lic-acts">
        {manager && (
          <Link className="btn btn-p" to="/plans" viewTransition>
            {lic.trial ? 'مشاهده پلن‌ها' : 'دیدن اشتراک'}
          </Link>
        )}
        <button
          type="button"
          className="ib ghost"
          aria-label="بستن یادآوری تا فردا"
          onClick={() => {
            setDismissed(stamp);
            try {
              localStorage.setItem(key, stamp);
            } catch {
              /* فقط تا بستن صفحه */
            }
          }}
        >
          <Icon name="x" size="s" />
        </button>
      </span>
    </div>
  );
}

/** از روز هشتم، وضعیت دوره در تنظیمات دیده می‌شود. */
export function TrialStatus() {
  const lic = useLicense();
  const { manager } = useMember();
  if (!lic?.trial || lic.readOnly || lic.daysLeft > TRIAL_DAYS - 7) return null;
  return (
    <section className="trial-settings" aria-label="وضعیت دوره رایگان">
      <Icon name="cal" />
      <span className="col">
        <b>دوره رایگان · {lic.daysLeft === 1 ? 'روز آخر' : daysLeftText(lic)}</b>
        <span className="sm mute">تا {untilText(lic.expiresAt)}</span>
      </span>
      {manager && (
        <Link className="lnk" to="/plans" viewTransition>
          پلن‌ها و قیمت‌ها
        </Link>
      )}
    </section>
  );
}

/** کارت کوچک پلن در نوار کناری؛ بی حساب بوملک چیزی نشان نمی‌دهد. */
export function PlanLine() {
  const lic = useLicense();
  useCatalog();
  if (!lic) return null;
  if (lic.freeLimits) return <span className="sm b">{planName(lic.plan)} · بدون انقضا</span>;
  if (lic.trial && !lic.readOnly) return <span className="sm b">اشتراک دفتر</span>;
  const tone = lic.readOnly ? 'bad' : lic.phase === 'ending' ? 'warn' : '';
  const fill = Math.max(lic.readOnly ? 100 : 4, Math.min(100, (lic.daysLeft / 30) * 100));
  return (
    <>
      <span className="rw sm" style={{ justifyContent: 'space-between', gap: 8 }}>
        <span className="b">{lic.trial ? 'دوره رایگان' : `پلن ${planName(lic.plan)}`}</span>
        <span className="xs num" style={{ color: tone ? `var(--${tone === 'bad' ? 'bad' : 'warn'})` : 'var(--mute)' }}>
          {lic.phase === 'suspended' ? 'معلق' : daysLeftText(lic)}
        </span>
      </span>
      <span className="bar">
        <span className={tone} style={{ width: `${fill}%` }} />
      </span>
    </>
  );
}

/** نوشتنی که بسته بود: یک اعلان کوتاه با راه تمدید. در App ثبت می‌شود تا فرم‌های تمام‌صفحه را هم بپوشاند. */
export function ReadOnlyToast({ go }: { go: (to: string) => void }) {
  const toast = useToast();
  const lic = useLicense();
  const { manager } = useMember();
  useEffect(() => {
    onBlockedWrite((fileLimit, folders) => {
      if (folders) {
        toast(folderLimitMessage(folders), manager ? { label: 'ارتقا', run: () => go('/plans?change=1') } : undefined);
        return;
      }
      if (fileLimit) {
        toast(`سقف این اشتراک ${toFaDigits(fileLimit)} فایل است. برای ثبت بیشتر ارتقا دهید.`, manager ? { label: 'ارتقا', run: () => go('/plans') } : undefined);
        return;
      }
      if (!lic) return;
      if (!lic.readOnly) {
        toast('برای این قابلیت به اشتراک پرو نیاز دارید.', manager ? { label: 'ارتقا', run: () => go('/plans?change=1') } : undefined);
        return;
      }
      const renew = manager && (lic.phase === 'expired' || !!lic.freeLimits);
      const text =
        lic.freeLimits ? blockedText(lic, manager) : lic.phase === 'suspended' ? 'ذخیره نشد؛ حساب دفتر معلق است' : 'ذخیره نشد؛ اشتراک دفتر تمام شده است';
      toast(text, renew ? { label: lic.freeLimits ? 'ارتقا' : 'تمدید', run: () => go('/plans') } : undefined);
    });
    return () => onBlockedWrite(null);
  }, [toast, lic, manager, go]);
  return null;
}

/** فرم‌های ثبت و ویرایش (تمام‌صفحه): بعد از پایان اشتراک به جای فرمی که ذخیره نمی‌شود، توضیح و راه تمدید. */
export function WriteGate({ children }: { children: ReactNode }) {
  const lic = useLicense();
  const { manager } = useMember();
  const goBack = useGoBack();
  const canBack = useCanGoBack();
  const { status } = useAuth();
  if (status !== 'signedIn' || !lic?.readOnly) return children;
  return (
    <div className="ro-page">
      <section className="pl-result card enter" role="alert">
        <span className="pl-mark pl-bad" aria-hidden="true">
          <Icon name="lock" size="l" />
        </span>
        <h1 className="t2">
          {lic.freeLimits ? 'سهمیه رایگان تمام شده است' : lic.phase === 'suspended' ? 'حساب دفتر معلق است' : 'اشتراک دفتر تمام شده است'}
        </h1>
        <p className="mute">{blockedText(lic, manager)}</p>
        {lic.phase === 'expired' && <p className="xs mute">پایان اشتراک: {untilText(lic.expiresAt)}</p>}
        <div className="pl-acts">
          {manager && (lic.phase === 'expired' || !!lic.freeLimits) && (
            <Link className="btn btn-p btn-lg" to="/plans" viewTransition>
              {lic.freeLimits ? 'ارتقای اشتراک' : 'تمدید اشتراک'}
            </Link>
          )}
          <button type="button" className="btn btn-s btn-lg" onClick={() => goBack('/')}>
            {canBack ? 'برگشت' : 'رفتن به امروز'}
          </button>
        </div>
      </section>
    </div>
  );
}

export function useFileOnly() {
  return isFileOnly(useLicense());
}

export function ProGate({ children }: { children: ReactNode }) {
  const basic = useFileOnly();
  const { manager } = useMember();
  if (!basic) return children;
  return (
    <div className="ro-page">
      <section className="pl-result card enter">
        <h1 className="t2">این بخش مخصوص اشتراک پرو است</h1>
        <p className="mute">{manager ? 'با ارتقا به پرو، تقویم، قراردادها، گزارش‌ها و ابزارهای هوشمند فعال می‌شوند.' : 'برای فعال‌سازی این بخش با مدیر دفتر هماهنگ کنید.'}</p>
        {manager && <Link className="btn btn-p" to="/plans?change=1" viewTransition>ارتقای اشتراک</Link>}
        <Link className="btn btn-g" to="/" viewTransition>برگشت به امروز</Link>
      </section>
    </div>
  );
}
