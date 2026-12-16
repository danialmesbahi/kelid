import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { hasRole } from '@kelid/core/vendorAccess';
import { Link, useNavigate } from 'react-router';
import { Icon } from '@kelid/ui';
import { DEFAULT_CATALOG, formatDate, formatGrouped, tehranDayKey, toFaDigits } from '@kelid/core';
import { ApiError, type OfficeStatus, type PaymentStatus } from './api';
import { useAuth } from './auth';
import { createQuery } from './query';
import type { AdminApi } from './api';

export const statusTag: Record<OfficeStatus, { label: string; tone: '' | 'ok' | 'warn' | 'bad' }> = {
  active: { label: 'فعال', tone: 'ok' },
  trial: { label: 'آزمایشی', tone: '' },
  ending: { label: 'رو به پایان', tone: 'warn' },
  expired: { label: 'تمام شده', tone: 'bad' },
  suspended: { label: 'معلق', tone: 'bad' },
};

export const payTag: Record<PaymentStatus, { label: string; tone: '' | 'ok' | 'warn' | 'bad' }> = {
  paid: { label: 'موفق', tone: 'ok' },
  pending: { label: 'در انتظار بانک', tone: 'warn' },
  failed: { label: 'ناموفق', tone: 'bad' },
  canceled: { label: 'لغو شده', tone: '' },
};

export const dateText = (iso: string) => formatDate(new Date(iso));
export const toman = (n: number) => `${formatGrouped(n)} تومان`;

/** «۱۲ روز مانده»، «امروز تمام می‌شود»، «۳ روز پیش تمام شد». */
export function leftText(iso: string, now = new Date()): string {
  const expiry = new Date(iso);
  // فردا ممکن است فقط چند دقیقه فاصله داشته باشد.
  const days = (Date.parse(tehranDayKey(expiry)) - Date.parse(tehranDayKey(now))) / 86_400_000;
  if (days > 0) return `${toFaDigits(days)} روز مانده`;
  if (days === 0) return expiry > now ? 'امروز تمام می‌شود' : 'امروز تمام شد';
  return `${toFaDigits(-days)} روز پیش تمام شد`;
}

/** آخرین فعالیت به زبان آدم: «همین حالا»، «۳ ساعت پیش»، «۵ روز پیش»، بعد از یک ماه تاریخ. */
export function ago(iso: string | null): string {
  if (!iso) return 'هنوز وارد نشده';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 2) return 'همین حالا';
  if (min < 60) return `${toFaDigits(min)} دقیقه پیش`;
  if (min < 24 * 60) return `${toFaDigits(Math.round(min / 60))} ساعت پیش`;
  const days = Math.round(min / 60 / 24);
  if (days === 1) return 'دیروز';
  if (days < 30) return `${toFaDigits(days)} روز پیش`;
  return dateText(iso);
}

/** شماره موبایل خوانا: ۰۹۱۲ ۱۲۳ ۴۵۶۷ (همیشه چپ‌به‌راست). */
export function Phone({ value }: { value: string }) {
  const s = value.length === 11 ? `${value.slice(0, 4)} ${value.slice(4, 7)} ${value.slice(7)}` : value;
  return (
    <span dir="ltr" className="num ph-n">
      {toFaDigits(s)}
    </span>
  );
}

export function errorText(e: unknown): string {
  if (!(e instanceof ApiError)) return 'کار انجام نشد؛ دوباره امتحان کنید.';
  switch (e.code) {
    case 'offline':
      return 'به سرور وصل نشد؛ اینترنت را بررسی کنید.';
    case 'too_small':
      return 'این پلن برای تعداد همکاران این دفتر کوچک است.';
    case 'not_found':
      return 'این مورد پیدا نشد.';
    case 'already':
      return 'وضعیت دفتر همین حالا عوض شده است؛ صفحه به‌روز شد.';
    case 'too_many':
      return 'چند بار پشت هم امتحان شد؛ کمی بعد دوباره بزنید.';
    case 'bad_file':
      return 'این نوع فایل پذیرفته نیست؛ فقط عکس، PDF، Word، Excel یا متن.';
    case 'too_big':
      return 'جمع پیوست‌های هر پیام حداکثر ۵ مگابایت است.';
    case 'plan_limit':
      return 'برای فروش پلن تازه، ابتدا یکی از سه پلن فعلی را پنهان کنید.';
    case 'bad_code':
      return 'کد خصوصی و درصد آن را بررسی کنید.';
    case 'bad_discount':
      return 'درصد تخفیف معتبر نیست.';
    case 'bad_extra':
      return 'سقف نفرات باید بیشتر از نفرات پایه پلن باشد.';
    case 'last':
      return 'دست‌کم یک پلن و یک مدت باید برای فروش بماند.';
    case 'no_plan':
      return 'این پلن دیگر در فهرست نیست؛ پلن دیگری انتخاب کنید.';
    default:
      return 'کار انجام نشد؛ دوباره امتحان کنید.';
  }
}

/** اسکلت فقط وقتی کار بیشتر از ۱۲۰ میلی‌ثانیه طول بکشد دیده می‌شود (بدون چرخنده). */
export function useSlow(pending: boolean, ms = 120): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!pending) {
      setSlow(false);
      return;
    }
    const t = setTimeout(() => setSlow(true), ms);
    return () => clearTimeout(t);
  }, [pending, ms]);
  return pending && slow;
}

/** پارامترهای درخواست جزو کلیدند؛ خبر دیررس همیشه فقط همان کلید را تازه می‌کند. */
export function useLoad<T>(key: string, fn: (api: AdminApi, token: string) => Promise<T>, watch?: string, keep = false) {
  const { call, queries } = useAuth();
  let query = queries.get(key) as ReturnType<typeof createQuery<T>> | undefined;
  if (!query) {
    query = createQuery(() => call(fn), watch);
    queries.set(key, query);
  }
  const state = useSyncExternalStore(query.subscribe, query.snapshot);
  const slow = useSlow(state.pending && state.data === undefined);
  // هنگام عوض شدن فیلتر فقط در مکث کوتاه پیش از اسکلت، چیدمان قبلی حفظ می‌شود.
  const previous = useRef<T>(undefined);
  useEffect(() => {
    if (state.data !== undefined || state.error) previous.current = state.data;
  }, [state]);
  const stale = keep && state.pending && !slow && state.data === undefined && previous.current !== undefined;
  return { ...state, data: stale ? previous.current : state.data, slow, stale, reload: query.reload, set: query.set };
}

/** پلن‌ها و مدت‌های خرید از سرور (حذف‌شده‌ها هم، برای نام پرداخت‌های قدیمی)؛ تا برسد، نام‌ها از فهرست پیش‌فرض. */
export function useCatalog() {
  return useLoad('catalog', (a, t) => a.catalog(t), 'catalog');
}

/** نام پلن و مدت برای فهرست‌ها و سابقه. */
export function usePlanNames() {
  return useLoad('plan-names', (a, t) => a.planNames(t), 'catalog');
}

export function OfficeLink({ to, children, className }: { to: string; children: ReactNode; className?: string }) {
  const { admin } = useAuth();
  return admin && hasRole(admin, 'offices') ? (
    <Link to={to} viewTransition className={className}>{children}</Link>
  ) : (
    <div className={className?.replace(' hov', '')}>{children}</div>
  );
}

export function useNames() {
  const cat = usePlanNames().data ?? DEFAULT_CATALOG;
  return {
    plan: (id: string) => cat.plans.find((p) => p.id === id)?.name ?? id,
    term: (id: string) => cat.terms.find((t) => t.id === id)?.name ?? id,
  };
}

/** فیلتر یا جستجو عوض شد: اگر ابزارهای فهرست به بالای صفحه چسبیده‌اند (گوشی)، صفحه جایی می‌رود که
 *  ابزارها همان‌جا بمانند و فهرست تازه از اولش دیده شود؛ نه این‌که ته فهرستِ کوتاه‌تر یا بالای صفحه بپرد. */
export function toListTop(tools: HTMLElement | null) {
  if (!tools || getComputedStyle(tools).position !== 'sticky') return;
  const stuck = parseFloat(getComputedStyle(tools).top) || 0;
  const parent = tools.parentElement;
  if (!parent) return;
  const target = parent.getBoundingClientRect().top + window.scrollY + (parseFloat(getComputedStyle(tools).marginTop) || 0) - stuck;
  if (window.scrollY > target) window.scrollTo(0, target);
}

/** حرکت ورود ردیف‌ها فقط برای فهرستی که صفحه با آن باز شد؛ با عوض شدن فیلتر یا جستجو ردیف‌ها دوباره نمی‌پرند. */
export function useEnter(key: string, animation = 'stagger'): string {
  const { seen } = useAuth();
  const [first, setFirst] = useState(() => seen.has(key) ? null : key);
  useEffect(() => {
    seen.add(key);
    if (key !== first) setFirst(null);
  }, [seen, first, key]);
  return key === first ? animation : '';
}

/** برگشت از جزئیات، جستجو و جای اسکرول فهرست قبلی را نگه می‌دارد. */
export function BackButton({ fallback }: { fallback: string }) {
  const navigate = useNavigate();
  const back = () => {
    if ((window.history.state?.idx ?? 0) > 0) void navigate(-1);
    else void navigate(fallback, { replace: true, viewTransition: true });
  };
  return (
    <button type="button" className="btn btn-back vendor-back" onClick={back}>
      <Icon name="back" size="s" />
      برگشت
    </button>
  );
}

/** صفحه لمسی (گوشی، آیپد): فیلدها خودبه‌خود فوکوس نمی‌گیرند تا صفحه‌کلید ناخواسته باز نشود و صفحه نپرد. */
export const isTouch = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/** Esc و Tab داخل پنجره. هیچ فیلدی خودبه‌خود فوکوس نمی‌گیرد (خواست مهدی)؛ فقط خود پنجره، تا Tab از داخلش شروع شود. */
export function useTrap(ref: RefObject<HTMLDivElement | null>, onClose: () => void) {
  // تابع بستن تازه، بی آن‌که فوکوس با هر بار رندر دوباره جابه‌جا شود
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close.current();
      }
      if (e.key !== 'Tab' || !ref.current) return;
      const f = [...ref.current.querySelectorAll<HTMLElement>('button, input, textarea, select, a[href]')].filter(
        (el) => !el.matches(':disabled') && el.getClientRects().length && el.tabIndex >= 0,
      );
      if (!f.length) return;
      if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === ref.current)) {
        e.preventDefault();
        f[f.length - 1]!.focus();
      } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) {
        e.preventDefault();
        f[0]!.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    // صفحه زیر پنجره تکان نخورد
    document.documentElement.classList.add('vendor-lock');
    return () => {
      document.removeEventListener('keydown', onKey);
      document.documentElement.classList.remove('vendor-lock');
      if (!isTouch()) before?.focus?.({ preventScroll: true });
    };
  }, [ref]);
}

/** پنجره روی صفحه: Esc و کلیک بیرون می‌بندند، فوکوس داخلش می‌ماند و بعد از بستن برمی‌گردد.
 *  روی گوشی فرم‌ها تمام‌صفحه‌اند با دکمه «برگشت»؛ small (مثل تأیید خروج) برگه کوچک پایین می‌ماند. */
export function Dialog({
  title,
  onClose,
  children,
  wide = false,
  small = false,
  dismissOnBackdrop = true,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  small?: boolean;
  dismissOnBackdrop?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useTrap(ref, onClose);
  return createPortal(
    <div className={`overlay vendor-ov${small ? ' small' : ''}`} onMouseDown={dismissOnBackdrop ? onClose : undefined}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={`vendor-dlg pop${wide ? ' wide' : ''}${small ? ' small' : ''}`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="vendor-dlg-hd">
          <button type="button" className="btn btn-back vendor-dlg-back" onClick={onClose}>
            <Icon name="chr" size="s" />
            برگشت
          </button>
          <h2 className="t2 sp">{title}</h2>
          <button type="button" className="ib ghost vendor-dlg-x" aria-label="بستن" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** برگه پایین صفحه برای فهرست گزینه‌ها (مثل iOS): با کشیدن دستگیره یا عنوان به پایین بسته می‌شود. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; dy: number } | null>(null);
  useTrap(ref, onClose);
  const move = (dy: number) => {
    if (ref.current) ref.current.style.transform = dy > 0 ? `translateY(${dy}px)` : '';
  };
  return createPortal(
    <div className="overlay vendor-ov vendor-sheet-ov" onMouseDown={onClose}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className="vendor-sheet" onMouseDown={(e) => e.stopPropagation()}>
        <div
          className="vendor-sheet-hd"
          onPointerDown={(e) => {
            drag.current = { y: e.clientY, dy: 0 };
            e.currentTarget.setPointerCapture(e.pointerId);
            ref.current?.classList.add('dragging');
          }}
          onPointerMove={(e) => {
            if (!drag.current) return;
            drag.current.dy = e.clientY - drag.current.y;
            move(drag.current.dy);
          }}
          onPointerUp={() => {
            const dy = drag.current?.dy ?? 0;
            drag.current = null;
            ref.current?.classList.remove('dragging');
            // بیش از یک‌چهارم قد برگه پایین کشیده شد: بسته شود؛ وگرنه سر جایش برگردد
            if (dy > Math.min(120, (ref.current?.offsetHeight ?? 400) / 4)) onClose();
            else move(0);
          }}
          onPointerCancel={() => ((drag.current = null), ref.current?.classList.remove('dragging'), move(0))}
        >
          <span className="vendor-grab" aria-hidden="true" />
          <h2 className="b">{title}</h2>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export type FilterOption<T extends string> = { value: T; label: string; count?: number };

/** فیلتر فهرست: روی کامپیوتر دکمه‌های کنار هم؛ روی گوشی یک دکمه کوچک که برگه گزینه‌ها را باز می‌کند (بی اسکرول افقی). */
export function Filter<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: FilterOption<T>[];
  value: T;
  onChange: (v: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const cur = options.find((o) => o.value === value) ?? options[0];
  return (
    <>
      <div className="seg vendor-fseg" role="tablist" aria-label={label}>
        {options.map((o) => (
          <button key={o.value} type="button" role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
      <button type="button" className={`vendor-pill${value !== options[0]?.value ? ' on' : ''}`} aria-haspopup="dialog" aria-label={`${label}، ${cur?.label}`} aria-expanded={open} onClick={() => setOpen(true)}>
        <span className="vendor-pill-k">{label}:</span>
        {cur?.label}
        <Icon name="down" size="s" />
      </button>
      {open && (
        <Sheet title={label} onClose={close}>
          <div className="vendor-opts" role="listbox" aria-label={label}>
            {options.map((o) => (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={value === o.value}
                onClick={() => {
                  onChange(o.value);
                  close();
                }}
              >
                <span className="sp">{o.label}</span>
                {o.count !== undefined && <span className="vendor-opt-n num">{toFaDigits(o.count)}</span>}
                <span className="vendor-opt-ck">{value === o.value && <Icon name="check" size="s" thick />}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}

type Toast = { id: number; text: string; bad?: boolean; action?: { label: string; run: () => void }; leaving?: boolean };
type Notify = (text: string, opts?: { bad?: boolean; action?: { label: string; run: () => void } }) => void;
const ToastCtx = createContext<Notify>(() => undefined);

/** اعلان کوچک پایین صفحه؛ همیشه فقط تازه‌ترین دیده می‌شود. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dismiss = useCallback((id: number) => {
    setToasts((ts) => ts.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    setTimeout(() => setToasts((ts) => ts.filter((t) => t.id !== id)), 220);
  }, []);
  const notify = useCallback<Notify>(
    (text, opts) => {
      const t: Toast = { id: ++seq.current, text, ...opts };
      setToasts((ts) => [...ts.map((x) => ({ ...x, leaving: true })), t]);
      setTimeout(() => setToasts((ts) => ts.filter((x) => !x.leaving || x.id === t.id)), 220);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => dismiss(t.id), t.action ? 6000 : 3500);
    },
    [dismiss],
  );
  return (
    <ToastCtx.Provider value={notify}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.leaving ? 'out' : ''}`}>
            <Icon name={t.bad ? 'warn' : 'check'} size="s" thick />
            <span className="sp sm">{t.text}</span>
            {t.action && (
              <button
                type="button"
                onClick={() => {
                  t.action!.run();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button type="button" className="toast-x" aria-label="بستن اعلان" onClick={() => dismiss(t.id)}>
              <Icon name="x" size="s" />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);
