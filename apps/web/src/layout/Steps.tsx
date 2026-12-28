import { useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { toFaDigits } from '@kelid/core';
import { Icon } from '@kelid/ui';
import { usePhone } from './usePhone';
import './steps.css';

export type Steps = {
  /** روی گوشی فرم بلند مرحله به مرحله است؛ روی صفحهٔ بزرگ همه با هم و این قلاب کاری نمی‌کند. */
  on: boolean;
  at: number;
  count: number;
  first: boolean;
  last: boolean;
  /** برگشت به مرحلهٔ قبل‌تر (هر چند مرحله)، یا رفتن به مرحلهٔ بعدی. */
  go: (to: number) => void;
  next: () => void;
  back: () => void;
};

/**
 * مرحله‌ها در تاریخچهٔ همان صفحه می‌مانند (state، نه نشانی): دکمهٔ برگشت گوشی یک مرحله عقب می‌رود،
 * در خرید، انتخاب پلن در حافظه است. پس از رفرش فقط مرحله‌هایی معتبرند که از شروع جدید ساخته شده باشند.
 */
export function useSteps(count: number, { allScreens = false, restartOnMount = false } = {}): Steps {
  const phone = usePhone();
  const loc = useLocation();
  const navigate = useNavigate();
  const [startKey] = useState(loc.key);
  const state = (loc.state ?? null) as { step?: unknown; stepFrom?: string } | null;
  const valid = !restartOnMount || state?.stepFrom === startKey;
  const raw = valid && typeof state?.step === 'number' ? state.step : 0;
  const on = (phone || allScreens) && count > 1;
  const at = on ? Math.min(Math.max(raw, 0), count - 1) : 0;
  const go = (to: number) => {
    if (!on || to === at || to < 0 || to >= count) return;
    if (to < at) navigate(to - raw);
    else navigate({ pathname: loc.pathname, search: loc.search, hash: loc.hash }, { state: { ...state, step: raw + 1, stepFrom: startKey } });
  };
  return { on, at, count, first: at === 0, last: at === count - 1, go, next: () => go(at + 1), back: () => go(at - 1) };
}

/** بالای هر مرحله: کجای کار هستیم و چند مرحله مانده. مرحله‌های گذشته با زدن باز می‌شوند. */
export function StepBar({ steps, titles, firstBack }: { steps: Steps; titles: readonly string[]; firstBack?: ReactNode }) {
  if (!steps.on) return null;
  return (
    <nav className="stp" aria-label="مرحله‌ها">
      <ol className="stp-bar">
        {titles.map((t, i) => (
          <li key={i} className={i < steps.at ? 'done' : i === steps.at ? 'on' : undefined}>
            {i < steps.at ? (
              <button type="button" aria-label={`برگشت به مرحله ${toFaDigits(i + 1)}: ${t}`} onClick={() => steps.go(i)} />
            ) : (
              <span aria-current={i === steps.at ? 'step' : undefined} aria-label={i === steps.at ? undefined : `مرحله ${toFaDigits(i + 1)}: ${t}`} />
            )}
          </li>
        ))}
      </ol>
      <span className="rw stp-meta">
        <span className="xs mute stp-count">
          مرحله {toFaDigits(steps.at + 1)} از {toFaDigits(steps.count)}
        </span>
        {/* راه برگشت همیشه دیده می‌شود؛ کاربر پشیمان نباید دنبال دکمهٔ برگشت گوشی بگردد */}
        {steps.first ? firstBack : (
          <button type="button" className="btn btn-g stp-back" onClick={steps.back}>
            <Icon name="back" size="s" />
            {titles[steps.at - 1] ?? 'قبلی'}
          </button>
        )}
      </span>
    </nav>
  );
}

/** دکمه‌های پایین هر مرحله روی گوشی: «قبلی» و «بعدی»؛ در مرحلهٔ آخر جای «بعدی» را دکمهٔ ثبت خود فرم می‌گیرد. */
export function StepNav({ steps, onNext, done }: { steps: Steps; onNext?: () => void; done: ReactNode }) {
  return (
    <>
      {!steps.first && (
        <button type="button" className="btn btn-s btn-lg stp-prev" onClick={steps.back}>
          <Icon name="back" size="s" />
          قبلی
        </button>
      )}
      {steps.last ? (
        done
      ) : (
        <button type="button" className="btn btn-p btn-lg stp-next" onClick={onNext ?? steps.next}>
          بعدی
          <Icon name="fwd" size="s" />
        </button>
      )}
    </>
  );
}

/** اولین فیلد نادرست را بدون پرش اولیه فوکوس کن و به وسط صفحه بیاور. */
export function focusInvalid(root: HTMLElement | null) {
  const el = root?.querySelector<HTMLInputElement>('[aria-invalid="true"]');
  if (!el) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'center', behavior: reduced ? 'instant' : 'smooth' });
}
