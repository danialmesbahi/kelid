import { PageSkeleton } from '../layout/PageSkeleton';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Icon, PlanArt, onDiscountEnd } from '@kelid/ui';
import { DiscountField, type AppliedCode } from './DiscountField';
import { effectiveSaving, giftText, withDiscount, bestTerm, extraPerMonthOf, formatGrouped, formatPlanText, forSale, isDowngrade, isEarlyRenewal, monthlyOf, perMonthOf, planFeatures, priceOf, quoteOf, seatsFor, toFaDigits, type Period, type Plan, type PlanId, type Term } from '@kelid/core';
import { API_URL, ApiError, type PaymentStatus, type Receipt } from '../auth/api';
import { useAuth, useMember } from '../auth/AuthContext';
import { useToast } from '../layout/Toasts';
import { useFirstVisit } from '../layout/useFirstVisit';
import { StepBar, useSteps } from '../layout/Steps';
import { useCatalog } from './catalog';
import { adoptLicense, useLicense } from './license';
import { daysLeftText, payError, phaseTag, planName, untilText, useBilling } from './useBilling';
import { MySubscription } from './MySubscription';
import { TrimDialog } from './TrimDialog';
import './billing.css';

type Flow =
  | { step: 'idle' }
  | { step: 'opening' }
  | { step: 'going' }
  | { step: 'waiting'; id: string; payUrl: string; at: number; noBank?: boolean }
  | { step: 'paid'; receipt: Receipt }
  | { step: 'failed'; status: PaymentStatus };

const DEMO = API_URL === 'demo';
// پرداختی که منتظرش هستیم با تازه‌شدن صفحه گم نمی‌شود.
const PENDING = 'kelid.pay';
const POLL_MS = 2500;

function savedFlow(pay: string | null): Flow {
  // شناسهٔ برگشت فقط برای پیگیری رسید از سرور است.
  const back = pay && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(pay) ? pay : null;
  try {
    const f = JSON.parse(sessionStorage.getItem(PENDING) ?? 'null') as Extract<Flow, { step: 'waiting' }> | null;
    if (f && typeof f.id === 'string' && (!back || f.id === back)) return { ...f, step: 'waiting' };
  } catch {
    /* حافظهٔ موقت در دسترس نیست */
  }
  return back ? { step: 'waiting', id: back, payUrl: '', at: Date.now() } : { step: 'idle' };
}

function keepFlow(f: Flow) {
  try {
    if (f.step === 'waiting') sessionStorage.setItem(PENDING, JSON.stringify(f));
    else sessionStorage.removeItem(PENDING);
  } catch {
    /* بی حافظهٔ موقت، فقط تا تازه شدن صفحه */
  }
}

/**
 * خرید و تمدید اشتراک. پلن و دوره انتخاب می‌شود، تاریخ پایان تازه پیش از پرداخت دیده می‌شود، بعد درگاه.
 * وب: همین برگه به بانک می‌رود و بانک آن را به ‎/plans?pay=…‎ برمی‌گرداند (در برگه دوم بوملک، پایگاه داده OPFS قفل است).
 * ویندوز: بانک در مرورگر سیستم باز می‌شود و همین صفحه منتظر می‌ماند تا بانک تأیید کند.
 */
export function PlansPage() {
  const { session, api, withToken, status } = useAuth();
  const { manager } = useMember();
  const lic = useLicense();
  const toast = useToast();
  const first = useFirstVisit('plans');
  const { billing, failed, reload } = useBilling();
  const catalog = useCatalog();
  // دفتری که اشتراک خریده: ‎/plans‎ وضعیت اشتراک و تمدید یک‌ضربه‌ای است، ‎/plans?change=1‎ فهرست پلن‌ها برای ارتقا.
  const [params] = useSearchParams();
  const change = params.get('change') === '1';
  const [period, setPeriod] = useState<Period | null>(null);
  const [coupon, setCoupon] = useState<AppliedCode | null>(null);
  useEffect(() => {
    if (!coupon) return;
    return onDiscountEnd(Date.parse(coupon.until), () => setCoupon(null));
  }, [coupon]);
  const [picked, setPicked] = useState<PlanId | null>(null);
  const [wantSeats, setWantSeats] = useState<number | null>(null);
  const [trimFor, setTrimFor] = useState<Plan | null>(null);
  const [flash, setFlash] = useState(false);
  // گوشی: اول پلن و مدت، بعد تیک‌ها و دکمهٔ پرداخت زیرشان؛ صفحهٔ بزرگ همه را با هم دارد.
  const steps = useSteps(manager ? 2 : 1);
  const agreeRef = useRef<HTMLElement>(null);
  // تیک‌های پیش از خرید به همین انتخاب بسته‌اند؛ با عوض شدن پلن، نفرات یا مدت از نو زده می‌شوند.
  const [agreed, setAgreed] = useState<{ sel: string; ids: number[] }>({ sel: '', ids: [] });
  const [flow, setFlowState] = useState<Flow>(() => savedFlow(params.get('pay')));
  const office = session?.office.id;
  const setFlow = (f: Flow) => {
    keepFlow(f);
    setFlowState(f);
  };

  // منتظر بانک: هر چند ثانیه و هر بار که کاربر به این برگه برگشت.
  const waitingId = flow.step === 'waiting' ? flow.id : null;
  useEffect(() => {
    if (!waitingId || !api || !office) return;
    let live = true;
    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      withToken((t) => api.payment(t, waitingId)).then(
        async (r) => {
          if (!live || r.status === 'pending') return;
          if (r.status === 'paid') {
            await adoptLicense(r.license, office);
            if (!live) return;
            keepFlow({ step: 'paid', receipt: r });
            setFlowState({ step: 'paid', receipt: r });
            reload();
          } else {
            keepFlow({ step: 'failed', status: r.status });
            setFlowState({ step: 'failed', status: r.status });
          }
        },
        () => {},
      );
    };
    tick();
    const id = setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', tick);
    addEventListener('focus', tick);
    return () => {
      live = false;
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
      removeEventListener('focus', tick);
    };
  }, [waitingId, api, office, withToken, reload]);

  if (status === 'off' || !api) {
    return (
      <div className="bd enter" style={{ paddingTop: 26 }}>
        <h1 className="t1">اشتراک</h1>
        <div className="card pl-off">
          <Icon name="gem" size="l" />
          <span className="t2">این نسخه اشتراک لازم ندارد</span>
          <span className="mute">بوملک فقط روی همین دستگاه کار می‌کند و همه امکاناتش باز است.</span>
        </div>
      </div>
    );
  }

  if (office && !billing && !failed && !lic && flow.step === 'idle') return <PageSkeleton kind="plans" />;

  // پلن‌ها و مدت‌ها از پنل بوملک؛ پلن پنهانِ خود دفتر فقط برای صفحهٔ «اشتراک دفتر شما» می‌آید، نه برای خرید.
  const all = catalog.plans;
  const { plans, terms } = forSale(catalog);
  const applied = (p: Plan) => coupon?.shared || coupon?.plan === p.id ? coupon : null;
  const discounted = (p: Plan) => withDiscount(p, applied(p)?.discount ?? 0);
  const codeField = (p: Plan, t: Term, n: number) => (
    <DiscountField key={p.id} plan={p.id} applied={applied(p)} saved={priceOf(p, t, n) - priceOf(discounted(p), t, n)}
      disabled={flow.step !== 'idle'} onChange={setCoupon} />
  );
  const best = bestTerm(terms);
  const current = billing
    ? { plan: billing.plan, trial: billing.trial, expiresAt: billing.expiresAt }
    : lic
      ? { plan: lic.plan, trial: lic.trial, expiresAt: new Date(lic.expiresAt).toISOString() }
      : null;
  const used = billing?.used ?? 1;
  const curSeats = billing?.seats ?? lic?.seats;
  const fits = (p: Plan) => (p.extra?.max ?? p.seats) >= used;
  const left = current ? Date.parse(current.expiresAt) - Date.now() : 0;
  // اشتراک پولیِ هنوز فعال: نفرات همان پلن کمتر از خریده‌شده نمی‌شود (کاهش فقط بعد از پایان دوره).
  const paidActive = !!current && !current.trial && left > 0;
  const minSeats = (p: Plan) => Math.max(p.seats, used, paidActive && current?.plan === p.id ? (curSeats ?? 0) : 0);
  // پلن با نفر اضافه: کمتر از نفرات فعلی دفتر نمی‌شود؛ پیش‌فرض همان تعدادی که الان خریده.
  // وسط اشتراک پولی همان تعداد یعنی تمدید زودهنگام که بسته است؛ پیش‌فرض یک نفر بیشتر (ارتقا).
  const mineDefault = (p: Plan) => (curSeats ?? 0) + (paidActive && p.extra ? 1 : 0);
  const seatsOf = (p: Plan) => seatsFor(p, Math.max(minSeats(p), wantSeats ?? (current?.plan === p.id ? mineDefault(p) : 0)));
  const curState = current ? { ...current, seats: curSeats } : null;
  const oldPlan = current ? all.find((p) => p.id === current.plan) : undefined;
  // پلن ارزان‌تر وسط دوره خریدنی نیست؛ کارتش هست ولی خاموش.
  // تمدید همان پلن هم فقط بعد از پایان اشتراک؛ تا آن وقت فقط ارتقا.
  const down = (p: Plan) => !!curState && (isDowngrade(curState, oldPlan, p, Date.now(), seatsOf(p)) || isEarlyRenewal(curState, p, Date.now(), seatsOf(p)));
  const open = (p: Plan) => fits(p) && !down(p);
  const fallback = plans.find((p) => p.id === current?.plan && open(p)) ?? plans.find((p) => !!p.badge && open(p)) ?? plans.find(open) ?? plans.find((p) => p.id === current?.plan);
  // پلنی که جا ندارد هم انتخاب می‌شود تا کاربر ببیند چه زده؛ ولی تا نفرات کم نشده پرداخت نمی‌شود.
  const plan = plans.find((p) => p.id === picked) ?? fallback;
  const planFits = !!plan && fits(plan);
  const extra = plan && !planFits ? used - (plan.extra?.max ?? plan.seats) : 0;
  const seats = plan ? seatsOf(plan) : 0;
  // ارتقای وسط دوره فقط با همان مدت خرید فعلی (سرور هم term_locked می‌دهد).
  const lockedTerm = paidActive && billing?.period ? terms.find((t) => t.id === billing.period) : undefined;
  const term = lockedTerm ?? terms.find((t) => t.id === period) ?? best;
  const dayValue = billing?.dayValue ?? 0;
  // همان حساب سرور: ارتقا = قیمت پلن تازه منهای ارزش روزهای کامل مانده؛ تمدید = قیمت کامل و روزها به آخر اضافه.
  const quote = (p: Plan, t: Term, n: number) => (curState ? quoteOf(curState, p, t, Date.now(), dayValue, n, applied(p)?.discount) : null);
  const q = plan && term ? quote(plan, term, seats) : null;
  const beforeCode = plan && term ? priceOf(plan, term, seats) : 0;
  const price = plan && term ? priceOf(discounted(plan), term, seats) : 0;
  const amount = q?.amount ?? price;
  const freeReason = q?.credit ? 'با اعتبار پلن فعلی' : 'با کد تخفیف ۱۰۰٪';
  const until = q?.until ?? null;
  const planDown = !!plan && down(plan);
  const carryNote =
    !current || left <= 0 || !plan || !q
      ? null
      : current.trial
        ? 'روزهای باقی‌مانده دوره آزمایشی هم سر جایش می‌ماند.'
        : q.credit > 0
          ? q.amount > 0
            ? `ارزش ${toFaDigits(q.daysLeft)} روز مانده از پلن فعلی (${formatGrouped(q.credit)} تومان) از مبلغ کم شد؛ اعتبار پلن تازه از امروز حساب می‌شود.`
            : `اعتبار ${toFaDigits(q.daysLeft)} روز مانده از پلن فعلی (${formatGrouped(q.credit)} تومان) از قیمت این پلن بیشتر است؛ پرداختی لازم نیست و مازادش روز اضافه می‌شود.`
          : 'روزهای باقی‌مانده اشتراک فعلی به آن اضافه می‌شود.';

  // پلن کوچک‌تر از دستگاه‌های واردشده: بعد از پرداخت قدیمی‌ترها بیرون می‌روند (سرور)؛ پیش از پرداخت گفته می‌شود.
  const extraDevices = plan && billing?.devices ? Math.max(0, billing.devices - seats) : 0;

  // مبلغی که کاربر دیده هم می‌رود؛ سرور اگر حساب خودش فرق کند پرداختی نمی‌سازد و صفحه دوباره می‌خواند.
  const payFor = async (p: Plan, t: Term, n: number, sum: number) => {
    if (flow.step === 'opening' || flow.step === 'going') return;
    const web = !window.kelid;
    setFlow({ step: 'opening' });
    try {
      // صفحهٔ نتیجهٔ درگاه همان پوسته‌ای را می‌گیرد که الان روی برنامه است (روشن یا تیره)، نه پوستهٔ سیستم.
      const theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
      const r = await withToken((tk) => api.checkout(tk, p.id, t.id, p.extra ? n : undefined, web ? location.origin : undefined, theme, billing ? sum : undefined, applied(p)?.code));
      const waiting: Flow = { step: 'waiting', id: r.id, payUrl: r.payUrl, at: Date.now(), noBank: sum === 0 && !r.payUrl };
      if (r.payUrl && web) {
        // رفتن به بانک بیرون از برنامه است، نه جابه‌جایی صفحه‌های بوملک؛ پرداخت در انتظار در حافظهٔ برگه می‌ماند تا برگشت.
        keepFlow(waiting);
        setFlowState({ step: 'going' });
        location.assign(r.payUrl);
        return;
      }
      // ویندوز برگه باز نمی‌کند: نشانی بانک در مرورگر خود سیستم باز می‌شود.
      if (r.payUrl) window.open(r.payUrl, '_blank');
      setFlow(waiting);
    } catch (e) {
      setFlow({ step: 'idle' });
      toast(payError(e));
      if (e instanceof ApiError && ['price_changed', 'downgrade', 'bad_code', 'code_limit', 'code_pending', 'not_for_sale'].includes(e.code)) {
        setCoupon(null);
        reload();
      }
    }
  };
  const pay = () => (plan && planFits && !planDown && term ? payFor(plan, term, seats, amount) : undefined);

  if (flow.step === 'going') {
    return (
      <div className="pl-center">
        <section className="pl-result card enter" aria-live="polite">
          <span className="pl-mark pl-wait" aria-hidden="true">
            <Icon name="shield" size="l" />
          </span>
          <h1 className="t2">در حال رفتن به درگاه بانک</h1>
          <p className="mute">چند لحظه صبر کنید. بعد از پرداخت، بانک خودش شما را به بوملک برمی‌گرداند.</p>
          <span className="pl-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </section>
      </div>
    );
  }

  if (flow.step === 'waiting') {
    return (
      <div className="pl-center">
        <section className="pl-result card enter" aria-live="polite">
          <span className="pl-mark pl-wait" aria-hidden="true">
            <Icon name={flow.noBank ? 'gem' : 'card'} size="l" />
          </span>
          <h1 className="t2">{flow.noBank ? 'در حال فعال‌سازی اشتراک' : window.kelid ? 'پرداخت را در صفحه بانک کامل کنید' : 'در حال گرفتن تأیید بانک'}</h1>
          <p className="mute">
            {flow.noBank
              ? 'نیازی به پرداخت نیست. رسید اشتراک همین‌جا نمایش داده می‌شود.'
              : DEMO
              ? 'پیش‌نمایش: پرداخت چند لحظه دیگر خودکار انجام می‌شود.'
              : window.kelid
                ? 'بعد از پرداخت، صفحه بانک را ببندید. این صفحه خودش باخبر می‌شود و اشتراک فعال می‌شود.'
                : 'اگر پرداخت را کامل کرده‌اید، چند لحظه صبر کنید؛ اشتراک همین‌جا فعال می‌شود.'}
          </p>
          <span className="pl-dots" aria-label={flow.noBank ? 'منتظر فعال‌سازی' : 'منتظر تأیید بانک'}>
            <i />
            <i />
            <i />
          </span>
          <div className="pl-acts">
            {flow.payUrl && (
              <a className="btn btn-s" href={flow.payUrl} {...(window.kelid ? { target: '_blank', rel: 'noopener noreferrer' } : { rel: 'noreferrer' })}>
                <Icon name="fwd" size="s" />
                باز کردن دوباره صفحه پرداخت
              </a>
            )}
            <button type="button" className="btn btn-g" onClick={() => setFlow({ step: 'idle' })}>
              انصراف
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (flow.step === 'paid') {
    const r = flow.receipt;
    return (
      <div className="pl-center">
        <section className="pl-result card enter" aria-live="polite">
          <span className="pl-mark stamp" aria-hidden="true">
            <Icon name="check" size="l" thick />
          </span>
          <h1 className="t1">اشتراک فعال شد</h1>
          <p className="sb">
            پلن {planName(r.plan)} تا {r.expiresAt ? untilText(r.expiresAt) : ''}
          </p>
          <p className="mute sm">
            {r.amount > 0 ? `${formatGrouped(r.amount)} تومان پرداخت شد` : r.credit ? 'بدون پرداخت با اعتبار پلن قبلی' : 'بدون پرداخت با کد تخفیف ۱۰۰٪'}
            {r.refId ? (
              <>
                ، کد پیگیری بانک <span className="pl-ref">{toFaDigits(r.refId)}</span>
              </>
            ) : null}
            . رسید در تنظیمات می‌ماند.
          </p>
          <div className="pl-acts">
            <Link className="btn btn-p btn-lg" to="/" viewTransition onClick={() => setFlow({ step: 'idle' })}>
              برگشت به کار
            </Link>
          </div>
        </section>
      </div>
    );
  }

  if (flow.step === 'failed') {
    return (
      <div className="pl-center">
        <section className="pl-result card enter" aria-live="polite">
          <span className="pl-mark pl-bad" aria-hidden="true">
            <Icon name="x" size="l" thick />
          </span>
          <h1 className="t2">{flow.status === 'canceled' ? 'پرداخت لغو شد' : 'پرداخت انجام نشد'}</h1>
          <p className="mute">اشتراک تغییری نکرد. اگر مبلغی از حسابتان کم شده، بانک تا ۷۲ ساعت خودکار برمی‌گرداند.</p>
          <div className="pl-acts">
            <button type="button" className="btn btn-p btn-lg" onClick={() => setFlow({ step: 'idle' })}>
              دوباره امتحان کنید
            </button>
          </div>
        </section>
      </div>
    );
  }

  const tag = lic ? phaseTag[lic.phase] : null;
  const sel = `${plan?.id}|${seats}|${term?.id}|${amount}|${term?.giftDays}|${term?.gift}|${term?.months}`;
  const rules =
    plan && term
      ? [
          `پلن ${formatPlanText(plan.name)}${plan.extra ? ` برای ${toFaDigits(seats)} نفر` : ''}، مدت ${formatPlanText(term.name)} و ${amount === 0 ? 'بدون پرداخت ' + freeReason : `مبلغ ${formatGrouped(amount)} تومان`} را خودم انتخاب کرده‌ام${until ? `؛ اعتبار تا ${untilText(until)} است` : ''}.`,
          'بعد از پایان اعتبار، تا تمدید نشود برنامه فقط‌خواندنی می‌شود و اطلاعات پاک نمی‌شود. ارتقا هر وقت خواستید از صفحه اشتراک انجام می‌شود؛ تمدید و پلن ارزان‌تر بعد از پایان دوره.',
        ]
      : [];
  const ticked = (i: number) => agreed.sel === sel && agreed.ids.includes(i);
  const tick = (i: number, on: boolean) => {
    const ids = agreed.sel === sel ? agreed.ids.filter((x) => x !== i) : [];
    setAgreed({ sel, ids: on ? [...ids, i] : ids });
  };
  const allTicked = rules.every((_, i) => ticked(i));
  const missing = rules.filter((_, i) => !ticked(i)).length;
  // دکمهٔ پرداخت فقط برای مانع واقعی خاموش است؛ تیک‌های نزده را خودش نشان می‌دهد.
  // اعتبار کافی (مبلغ صفر) درگاه لازم ندارد.
  const canPay = manager && !!plan && !!term && !planDown && (billing ? billing.canPay || (billing.dayValue !== undefined && amount === 0) : !failed);
  const showAgree = () => {
    const box = agreeRef.current;
    if (!box) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
    box.querySelector<HTMLInputElement>('.pl-tick:not(.on) input')?.focus({ preventScroll: true });
    setFlash(true);
    setTimeout(() => setFlash(false), 1200);
  };
  const payNote =
    failed && !billing ? (
      <>
        به سرور وصل نشد.{' '}
        <button type="button" className="lnk pl-retry" onClick={reload}>
          دوباره امتحان کنید
        </button>
      </>
    ) : amount === 0 && plan && term ? (
      'فعال‌سازی مستقیم بدون مراجعه به بانک'
    ) : billing && !billing.canPay ? (
      'پرداخت آنلاین هنوز روی سرور فعال نشده است.'
    ) : (
      <>
        <Icon name="shield" size="s" />
        پرداخت امن از درگاه بانکی زرین‌پال
      </>
    );

  const sumText = (
    <div className="col pl-sum-text">
      <span className="sm mute">
        {plan && term ? `پلن ${formatPlanText(plan.name)}${plan.extra ? ` برای ${toFaDigits(seats)} نفر` : ''}، ${formatPlanText(term.name)}` : 'پلنی انتخاب نشده'}
      </span>
      <span className="pl-total">
        {q && q.credit > 0 && (
          <s className="sm mute num">
            {formatGrouped(price)}
          </s>
        )}
        {amount === 0 && plan && term ? (
          <>
            <span>بدون پرداخت</span> <span className="sm mute pl-free-note">{freeReason}</span>
          </>
        ) : (
          <>
            <span className="num">{formatGrouped(amount)}</span> <span className="sm mute">تومان</span>
          </>
        )}
      </span>
      {until && (
        <span className="sm">
          اعتبار تا <b>{untilText(until)}</b>
        </span>
      )}
      {carryNote && <span className="xs mute pl-carry">{carryNote}</span>}
      {extraDevices > 0 && (
        <span className="xs pl-why">
          این پلن {toFaDigits(seats)} دستگاه جا دارد؛ بعد از پرداخت همین دستگاه{seats > 1 ? ' و تازه‌ترین‌ها' : ''} وارد می‌ماند و {toFaDigits(extraDevices)} دستگاه دیگر خارج می‌شود. اطلاعاتی پاک نمی‌شود.
        </span>
      )}
    </div>
  );
  // خلاصهٔ خرید مثل رسید صفحه‌های پرداخت خوب: قیمت، اعتبار کم‌شده، مبلغ نهایی و تاریخ، هر کدام یک ردیف.
  const lines =
    plan && term ? (
      <dl className="pl-lines">
        <dt>
          پلن {formatPlanText(plan.name)}
          {plan.extra ? ` برای ${toFaDigits(seats)} نفر` : ''}، {formatPlanText(term.name)}
        </dt>
        <dd className="num">{formatGrouped(beforeCode)}</dd>
        {beforeCode > price && (
          <>
            <dt>تخفیف کد</dt>
            <dd className="num pl-minus-line"><span dir="ltr">−{formatGrouped(beforeCode - price)}</span></dd>
          </>
        )}
        {giftText(term) && <p className="xs pl-lines-note">{giftText(term)}</p>}
        {q && q.credit > 0 && (
          <>
            <dt>اعتبار {toFaDigits(q.daysLeft)} روز مانده از پلن فعلی</dt>
            <dd className="num pl-minus-line">
              <span dir="ltr">−{formatGrouped(Math.min(q.credit, price))}</span>
            </dd>
          </>
        )}
        <hr />
        <dt className="pl-lines-total">مبلغ پرداخت</dt>
        <dd className="pl-lines-total">
          {amount === 0 ? (
            'بدون پرداخت'
          ) : (
            <>
              <span className="num">{formatGrouped(amount)}</span> <span className="sm mute">تومان</span>
            </>
          )}
        </dd>
        {until && (
          <>
            <dt>اعتبار تا</dt>
            <dd>{untilText(until)}</dd>
          </>
        )}
        {q && q.credit > price && (
          <p className="xs mute pl-lines-note">
            {beforeCode > price
              ? 'مازاد اعتبار با قیمت پیش از اعمال کد به روزهای پلن جدید اضافه می‌شود.'
              : 'مازاد اعتبار به روزهای پلن جدید اضافه می‌شود.'}
          </p>
        )}
        {current?.trial && left > 0 && <p className="xs mute pl-lines-note">روزهای باقی‌مانده دوره آزمایشی هم سر جایش می‌ماند.</p>}
        {extraDevices > 0 && (
          <p className="xs pl-why pl-lines-note">
            این پلن {toFaDigits(seats)} دستگاه جا دارد؛ بعد از پرداخت همین دستگاه{seats > 1 ? ' و تازه‌ترین‌ها' : ''} وارد می‌ماند و {toFaDigits(extraDevices)} دستگاه دیگر خارج می‌شود. اطلاعاتی پاک نمی‌شود.
          </p>
        )}
      </dl>
    ) : null;
  const ticks = rules.map((t, i) => (
    <label key={i} className={ticked(i) ? 'pl-tick on' : 'pl-tick'}>
      <input type="checkbox" className="visually-hidden" checked={ticked(i)} onChange={(e) => tick(i, e.target.checked)} />
      <span className="pl-box" aria-hidden="true">
        <Icon name="check" size="s" thick />
      </span>
      <span className="sm">{t}</span>
    </label>
  ));
  const payButton = (
    <button
      type="button"
      className={plan && (!planFits || !allTicked) && flow.step !== 'opening' ? 'btn btn-s btn-lg enter pl-soon' : 'btn btn-p btn-lg enter'}
      disabled={!canPay || flow.step === 'opening'}
      onClick={() => (!planFits ? plan && setTrimFor(plan) : allTicked ? void pay() : showAgree())}
    >
      {/* اول جا داشتن پلن، بعد تیک‌ها، بعد پرداخت؛ نوشته و کار دکمه همراه همین‌ها عوض می‌شود */}
      <span key={flow.step === 'opening' ? 'go' : !planFits ? `x${extra}` : allTicked ? 'pay' : missing} className="rw pl-label">
        {flow.step === 'opening' ? (
          amount === 0 ? 'در حال فعال‌سازی…' : 'در حال رفتن به بانک…'
        ) : plan && !planFits ? (
          <span>
            برداشتن {toFaDigits(extra)} نفر<span className="pl-long"> اضافه</span>
          </span>
        ) : plan && !allTicked ? (
          // روی گوشی جا کم است: «۲ تأیید مانده»
          <>
            <span>{toFaDigits(missing)} تأیید مانده<span className="pl-long">{amount === 0 ? ' تا فعال‌سازی' : ' تا پرداخت'}</span></span>
          </>
        ) : (
          <>
            <Icon name={amount === 0 ? 'check' : 'card'} size="s" />
            {amount === 0 ? <span>فعال‌سازی<span className="pl-long"> پلن تازه</span></span> : <span>پرداخت<span className="pl-long"> و فعال‌سازی</span></span>}
          </>
        )}
      </span>
    </button>
  );
  const pickStep = !steps.on || steps.at === 0;
  const payStep = steps.on && steps.at === 1;
  // گوشی، مرحلهٔ اول: «ادامه» به تیک‌ها و پرداخت می‌رود؛ پلنی که جا ندارد اول نفرات اضافه را برمی‌دارد.
  // اندازهٔ معمولی، نه بزرگ: کنار مبلغ می‌نشیند و نباید از خود مبلغ پررنگ‌تر باشد.
  const nextButton = (
    <button type="button" className={plan && !planFits ? 'btn btn-s enter' : 'btn btn-p enter'} disabled={!plan || !term} onClick={() => (plan && !planFits ? setTrimFor(plan) : steps.next())}>
      <span key={!planFits ? `x${extra}` : 'next'} className="rw pl-label">
        {plan && !planFits ? (
          <span>برداشتن {toFaDigits(extra)} نفر</span>
        ) : (
          <span>تأیید و پرداخت</span>
        )}
      </span>
    </button>
  );

  // دفتری که اشتراک خریده اول اشتراک خودش را می‌بیند با تمدید یک‌ضربه‌ای همان پلن؛ ارتقا به فهرست پلن‌ها (‎?change=1‎) می‌رود.
  const mineOf = current && !current.trial ? all.find((p) => p.id === current.plan) : undefined;
  if (mineOf && current && !change) {
    // تمدید: همان پلن، همان نفرات، همان مدت آخرین خرید (اگر هنوز فروشی است).
    const again = plans.find((p) => p.id === mineOf.id);
    const lastTerm = terms.find((t) => t.id === billing?.payments.find((x) => x.plan === mineOf.id)?.period) ?? best;
    const n = again ? seatsFor(again, curSeats) : 0;
    const rq = again && lastTerm ? quote(again, lastTerm, n) : null;
    return (
      <MySubscription
        renew={
          again && lastTerm && rq
            ? { term: lastTerm, amount: rq.amount, until: rq.until, early: left > 0, busy: flow.step === 'opening', canPay: billing ? billing.canPay || rq.amount === 0 : !failed, run: () => void payFor(again, lastTerm, n, rq.amount) }
            : null
        }
        codeField={again && lastTerm && manager && left <= 0 ? codeField(again, lastTerm, n) : null}
        mine={mineOf}
        mineSeats={curSeats ?? mineOf.seats}
        used={used}
        expiresAt={current.expiresAt}
        lic={lic}
        billing={billing}
        manager={manager}
        first={first}
      />
    );
  }

  return (
    // هر مرحله دوباره از بالا و با همان حرکت ورود باز می‌شود.
    <div key={steps.at} className={first || steps.on ? 'bd enter pl-page' : 'bd pl-page'} style={{ paddingTop: 26 }}>
      <StepBar steps={steps} titles={['انتخاب پلن', 'تأیید و پرداخت']} />
      {pickStep && (
      <header className="col pl-head">
        {/* خرید و ارتقا یک چیدمان دارند؛ برگشتِ هر دو همان دکمهٔ «برگشت» بالای صفحه است */}
        <span className="eb">اشتراک</span>
        <h1 className="t1">{mineOf && change ? 'ارتقا یا تغییر پلن' : 'پلن دفترتان را انتخاب کنید'}</h1>
        <p className="mute" style={{ margin: 0 }}>
          {mineOf && change && paidActive
            ? 'ارزش روزهای استفاده‌نشده پلن فعلی از مبلغ پلن تازه کم می‌شود. تمدید همین پلن یا پلن ارزان‌تر بعد از پایان اشتراک فعلی است.'
            : 'مدت اشتراک و پلن مناسب دفترتان را انتخاب کنید.'}
        </p>
        {lic && tag && (
          <p className="rw sm pl-now" style={{ margin: '6px 0 0' }}>
            <span className={`tag ${tag.tone}`}>{tag.label}</span>
            <span>
              {lic.trial ? 'دوره آزمایشی' : `پلن ${planName(lic.plan)}`}
              {lic.daysLeft > 0 ? ` تا ${untilText(lic.expiresAt)}، ${daysLeftText(lic)}` : `، پایان: ${untilText(lic.expiresAt)}`}
            </span>
          </p>
        )}
      </header>
      )}

      {pickStep && (
      <div className="pl-terms" role="radiogroup" aria-label="مدت اشتراک">
        {terms.map((t) => {
          // ارتقا وسط دوره فقط با همان مدت فعلی است؛ مدت‌های دیگر دیده می‌شوند ولی خاموش‌اند.
          const off = !!lockedTerm && t !== lockedTerm;
          return (
            <label key={t.id} className={`pl-term${t === term ? ' on' : ''}${off ? ' off' : ''}`}>
              <input type="radio" name="term" className="visually-hidden" checked={t === term} disabled={off} onChange={() => setPeriod(t.id)} />
              <span className="pl-term-name">{formatPlanText(t.name)}</span>
              {/* مثل صفحه‌های قیمت خوب: سود هر مدت کنار نامش روی خود دکمه، و بهترین مدت پررنگ‌تر */}
              {t.off > 0 && <span className="pl-gift">{toFaDigits(t.off)}٪ تخفیف</span>}
              {giftText(t) && <span className={t === best && terms.length > 1 ? 'pl-gift best' : 'pl-gift'}>{giftText(t)}</span>}
            </label>
          );
        })}
      </div>
      )}
      {pickStep && lockedTerm && (
        <p className="rw xs mute pl-locked">
          <Icon name="lock" size="s" />
          <span>ارتقا فقط با مدت فعلی شما ({formatPlanText(lockedTerm.name)}) است.</span>
        </p>
      )}

      {pickStep && (
      <div className="pl-grid stagger" role="radiogroup" aria-label="پلن">
        {plans.map((p) => {
          const ok = fits(p);
          const later = down(p);
          const on = p.id === plan?.id;
          const isCurrent = !!current && !current.trial && current.plan === p.id;
          const n = seatsOf(p);
          if (!term) return null;
          const total = priceOf(p, term, n);
          const full = monthlyOf(p, n);
          const perMonth = perMonthOf(p, term, n);
          const save = effectiveSaving(p, term, n);
          const step = (d: number) => {
            setPicked(p.id);
            setWantSeats(seatsFor(p, Math.max(used, n + d)));
          };
          return (
            <label
              key={p.id}
              className={`pl-card${on ? ' on' : ''}${ok && !later ? '' : ' off'}${p.badge ? ' best' : ''}`}
              // پلنی که جا ندارد: زدن هر جای کارت (برای مدیر) همان پنجرهٔ برداشتن نفرات است.
              onClick={!ok && !later && manager ? () => (setPicked(p.id), setTrimFor(p)) : undefined}
            >
              <input type="radio" name="plan" className="visually-hidden" checked={on} disabled={later} onChange={() => setPicked(p.id)} />
              {isCurrent ? <span className="pl-ribbon cur">پلن فعلی شما</span> : p.badge ? <span className="pl-ribbon">{formatPlanText(p.badge)}</span> : null}
              <span className="pl-top">
                <span className="pl-ic" aria-hidden="true">
                  <PlanArt plan={p} />
                </span>
                <span className="col" style={{ gap: 0, minWidth: 0 }}>
                  <span className="t2">{formatPlanText(p.name)}</span>
                  <span className="sm mute">{p.extra ? `${toFaDigits(p.seats)} نفر پایه، تا سقف ${toFaDigits(p.extra.max)} نفر` : p.seats > 1 ? `تا ${toFaDigits(p.seats)} نفر` : 'فقط یک نفر'}</span>
                </span>
                <span className="pl-check" aria-hidden="true">
                  <Icon name="check" size="s" thick />
                </span>
              </span>

              {p.blurb && <span className="pl-blurb sm mute">{formatPlanText(p.blurb)}</span>}
              <span className="pl-price">
                {save > 0 && (
                  <span className="pl-was">
                    <s className="num">{formatGrouped(full)}</s>
                    <span className="pl-save">{toFaDigits(save)}٪ ارزان‌تر</span>
                  </span>
                )}
                <span className="pl-big">
                  <span className="num">{formatGrouped(perMonth)}</span>
                  <span className="sm mute">تومان در ماه</span>
                </span>
              </span>

              <span className="pl-bill sm">
                {giftText(term) ? (
                  <>
                    <span>
                      یک‌جا <b className="num">{formatGrouped(total)}</b> تومان
                    </span>
                    <span className="pl-giftline">
                      <Icon name="gem" size="s" />
                      {toFaDigits(term.months)} ماه + {giftText(term)}
                    </span>
                  </>
                ) : best && best !== term ? (
                  <span className="mute">
                    با اشتراک {formatPlanText(best.name)} ماهی <b className="num">{formatGrouped(perMonthOf(p, best, n))}</b> تومان
                  </span>
                ) : null}
              </span>

              {p.extra && (
                <span className="pl-seatbox">
                  <span className="pl-step">
                    <span className="sm sb">تعداد نفرات</span>
                    <span className="pl-stepper">
                      <button type="button" aria-label="یک نفر بیشتر" disabled={!ok || n >= p.extra.max} onClick={() => step(1)}>
                        <Icon name="plus" size="s" />
                      </button>
                      <span className="num" aria-live="polite">
                        {toFaDigits(n)}
                      </span>
                      <button type="button" aria-label="یک نفر کمتر" disabled={!ok || n <= minSeats(p)} onClick={() => step(-1)}>
                        <span className="pl-minus" />
                      </button>
                    </span>
                  </span>
                  <span className="xs mute">
                    {n > p.seats ? `${toFaDigits(n - p.seats)} نفر اضافه، هر نفر` : 'هر نفر اضافه'} ماهی {formatGrouped(extraPerMonthOf(p, term))} تومان
                  </span>
                </span>
              )}
              {later && (
                <span className="pl-why xs">
                  <Icon name="lock" size="s" />
                  <span>
                    {isCurrent ? 'تمدید همین پلن' : 'پلن ارزان‌تر'} بعد از پایان اشتراک فعلی ({untilText(Date.parse(current!.expiresAt))}) خریدنی است.
                  </span>
                </span>
              )}
              {!ok && !later && (
                // راه چاره همین‌جا: چند نفر باید کم شود و کجا.
                <span className="col pl-trim">
                  <span className="pl-why">
                    <Icon name="users" size="s" />
                    <span>برای این پلن {toFaDigits(used - (p.extra?.max ?? p.seats))} نفر زیادی دارید</span>
                  </span>
                  {manager ? (
                    <button type="button" className="btn btn-p" onClick={() => setTrimFor(p)}>
                      برداشتن {toFaDigits(used - (p.extra?.max ?? p.seats))} نفر و انتخاب این پلن
                    </button>
                  ) : (
                    <span className="xs mute">این کار با مدیر دفتر است.</span>
                  )}
                </span>
              )}
              {planFeatures(p).map((feature, i) => (
                <span className="pl-feature sm" key={i}>
                  <Icon name="check" size="s" thick />
                  {toFaDigits(feature)}
                </span>
              ))}
            </label>
          );
        })}
      </div>
      )}

      {payStep && plan && (
        <>
          <header className="col pl-head">
            <span className="eb">اشتراک</span>
            <h1 className="t1">{amount === 0 ? 'تأیید و فعال‌سازی' : 'تأیید و پرداخت'}</h1>
          </header>
          <section className="card pl-review" aria-label="پلن انتخابی">
            <span className="rw pl-review-top">
              <span className="sm sb">پلن انتخابی</span>
              <button type="button" className="lnk pl-retry" onClick={steps.back}>
                تغییر
              </button>
            </span>
            {plan && term && manager && codeField(plan, term, seats)}
            {lines}
          </section>
        </>
      )}

      {manager && plan && planFits && payStep && (
        <section ref={agreeRef} className={flash ? 'card pl-agree flash' : 'card pl-agree'} aria-labelledby="pl-agree">
          <h2 id="pl-agree" className="sm sb">
            پیش از فعال‌سازی، این موارد را بخوانید و تیک بزنید
          </h2>
          {ticks}
        </section>
      )}


      {payStep ? (
        <div className="col pl-pay pl-paystep">
          {payButton}
          <span className="xs mute rw pl-trust">{payNote}</span>
          <button type="button" className="btn btn-g" onClick={steps.back}>
            <Icon name="back" size="s" />
            برگشت به انتخاب پلن
          </button>
        </div>
      ) : steps.on ? (
        // گوشی، مرحلهٔ اول: فقط مبلغ و دکمهٔ رفتن به «تأیید و پرداخت».
        manager ? (
          <section className="pl-sum compact" aria-label="خلاصه پرداخت">
            {sumText}
            <div className="col pl-pay">{nextButton}</div>
          </section>
        ) : null
      ) : manager ? (
        // صفحهٔ بزرگ: یک کارت «خلاصه خرید» زیر پلن‌ها؛ رسید، تیک‌ها و دکمهٔ پرداخت با هم، بی نوار شناور.
        <section ref={agreeRef} className={flash ? 'card pl-checkout flash' : 'card pl-checkout'} aria-labelledby="pl-checkout">
          {/* تمام عرض: رسید یک طرف، تیک‌ها و دکمهٔ پرداخت طرف دیگر */}
          <div className="col pl-checkout-sum">
            <h2 id="pl-checkout" className="t2">
              خلاصه خرید
            </h2>
            {plan && term && manager && codeField(plan, term, seats)}
            {lines}
          </div>
          <div className="col pl-checkout-act">
            {plan && planFits && <div className="col pl-checkout-ticks">{ticks}</div>}
            <div className="col pl-pay pl-paystep">
              {payButton}
              <span className="xs mute rw pl-trust">{payNote}</span>
            </div>
          </div>
        </section>
      ) : null}
      {!manager && (
        <p className="rw sm pl-agent">
          <Icon name="lock" size="s" />
          پرداخت و تمدید را مدیر دفتر انجام می‌دهد. اگر اشتراک تمام شده، به مدیرتان خبر دهید.
        </p>
      )}

      {trimFor && (
        <TrimDialog
          plan={trimFor}
          onClose={() => setTrimFor(null)}
          onDone={(n) => {
            const p = trimFor;
            setTrimFor(null);
            setPicked(p.id);
            setWantSeats(null);
            reload();
            toast(`${toFaDigits(n)} نفر از دفتر برداشته شد؛ حالا پلن «${formatPlanText(p.name)}» را می‌شود خرید.`);
          }}
        />
      )}
    </div>
  );
}
