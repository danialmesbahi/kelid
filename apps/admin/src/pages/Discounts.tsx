import { useState, type FormEvent } from 'react';
import {
  effectiveSaving,
  formatDate,
  formatGrouped,
  formatPlanText,
  formatTime,
  maxDiscount,
  normalizeDiscountCode,
  priceOf,
  toEnDigits,
  toFaDigits,
  withDiscount,
  type Plan,
  withGlobalDiscount,
  type TimedDiscount,
  type CodeDiscount,
} from '@kelid/core';
import { Icon, PlanArt, Switch, useConfirm } from '@kelid/ui';
import type { AdminCatalog, DiscountInput } from '../api';
import { Choice } from '../Choice';
import { Dialog, useToast } from '../ui';

type Target = Plan | 'all';
interface Props {
  kind: DiscountInput['kind'];
  catalog: AdminCatalog;
  onSave: (id: string | null, input: DiscountInput) => Promise<boolean>;
}

const DAY = 86_400_000;
const deadline = (until: string) => formatDate(new Date(until)) + '، ساعت ' + formatTime(until);
const digits = (s: string) => toEnDigits(s).replace(/\D/g, '');

const usage = (offer: CodeDiscount, scope: 'هر حساب' | 'هر شماره') =>
  scope + (offer.perPhone == null ? ' نامحدود' : ' ' + toFaDigits(offer.perPhone) + ' بار');

export function Discounts({ kind, catalog, onSave }: Props) {
  const [editing, setEditing] = useState<Target | null>(null);
  const [confirm, confirmation] = useConfirm();
  const toast = useToast();
  const isCode = kind === 'code';
  const title = isCode ? 'کد تخفیف' : 'تخفیف عمومی';
  const sharedTitle = isCode ? 'کد مشترک همه پلن‌ها' : 'تخفیف خودکار همه پلن‌ها';
  const nameOf = (p: Target) => (p === 'all' ? sharedTitle : title + ' «' + formatPlanText(p.name) + '»');
  const active = (p: Target) => {
    if (p === 'all') return isCode ? catalog.globalCode : catalog.globalDiscount;
    if (isCode) return catalog.codeDiscounts?.[p.id];
    return p.discount && p.discountUntil ? { off: p.discount, until: p.discountUntil } : undefined;
  };
  const shared = active('all');
  async function stop(p: Target) {
    const ok = await confirm({
      title: 'پایان ' + nameOf(p),
      text:
        p === 'all'
          ? 'برای همه پلن‌ها غیرفعال می‌شود. تنظیمات اختصاصی هر پلن و خریدهای قبلی تغییری نمی‌کنند.'
          : 'برای خریدهای تازه غیرفعال می‌شود. تنظیمات سراسری و خریدهای قبلی تغییری نمی‌کنند.',
      yes: 'غیرفعال شود',
      danger: true,
    });
    if (ok && (await onSave(p === 'all' ? null : p.id, { kind, off: 0, days: 1 }))) toast(nameOf(p) + ' غیرفعال شد.');
  }
  const actions = (p: Target) => {
    const offer = active(p);
    const create = p === 'all' ? (isCode ? 'ساخت کد مشترک' : 'تعریف تخفیف سراسری') : isCode ? 'ساخت کد' : 'تعریف تخفیف';
    return (
      <div className="rw ad-pc-ft">
        {offer && (
          <button type="button" className="btn btn-g" onClick={() => void stop(p)}>
            غیرفعال کردن
          </button>
        )}
        <button type="button" className={offer || p !== 'all' ? 'btn btn-s' : 'btn btn-p'} onClick={() => setEditing(p)}>
          {offer ? 'ویرایش' : create}
        </button>
      </div>
    );
  };

  return (
    <section className="col ad-discounts" aria-label={title}>
      <article className="card ad-global-offer" aria-label={sharedTitle}>
        <div className="col ad-offer-info">
          <div className="rw ad-discount-tags">
            <Icon name="grid" size="m" />
            <h2 className="t2">{sharedTitle}</h2>
            {shared && <span className="tag ok">{toFaDigits(shared.off)}٪ تخفیف</span>}
          </div>
          <span className="sm mute">
            {isCode
              ? 'این کد روی همه پلن‌ها کار می‌کند. آن را مستقیم به مشتری بدهید.'
              : 'روی همه پلن‌های فعلی و آینده اعمال می‌شود. مشتری قیمت نهایی را در صفحه خرید برنامه می‌بیند.'}
          </span>
          {isCode && catalog.globalCode && <span className="sm sb">{usage(catalog.globalCode, 'هر شماره')} در مجموع همه پلن‌ها</span>}
          {shared && (
            <time className="sm sb" dateTime={shared.until}>
              تا {deadline(shared.until)}
            </time>
          )}
        </div>
        {actions('all')}
      </article>
      <h2 className="t2">{isCode ? 'کد اختصاصی هر پلن' : 'تخفیف جداگانه هر پلن'}</h2>
      <span className="sm mute">
        {isCode ? 'کد اختصاصی فقط برای همان پلن است. مشتری در هر خرید یک کد وارد می‌کند.' : 'اگر چند تخفیف هم‌زمان فعال باشند، فقط بیشترین درصد اعمال می‌شود.'}
      </span>
      <div className="ad-pcs">
        {catalog.plans
          .filter((p) => !p.deleted && !p.freeLimits)
          .map((p) => {
            const offer = active(p);
            return (
              <article key={p.id} className="card ad-pc">
                <div className="rw ad-discount-tags">
                  <span className="ad-plan-art">
                    <PlanArt plan={p} />
                  </span>
                  <h3 className="t2 sp">{formatPlanText(p.name)}</h3>
                  {p.hidden && <span className="tag">پنهان</span>}
                </div>
                <span className={offer ? 't2' : 'sm mute'}>
                  {offer ? toFaDigits(offer.off) + '٪ تخفیف' : isCode ? 'کد اختصاصی ندارد' : 'تخفیف جداگانه ندارد'}
                </span>
                {isCode && catalog.codeDiscounts?.[p.id] && <span className="sm sb">{usage(catalog.codeDiscounts[p.id]!, 'هر حساب')}</span>}
                {offer && (
                  <time className="sm mute" dateTime={offer.until}>
                    تا {deadline(offer.until)}
                  </time>
                )}
                {shared && (isCode || shared.off > (offer?.off ?? 0)) && (
                  <span className="sm ad-shared-hint">
                    {isCode ? 'کد مشترک' : 'تخفیف سراسری'} {toFaDigits(shared.off)}٪ فعال است
                  </span>
                )}
                {actions(p)}
              </article>
            );
          })}
      </div>
      {editing && (
        <OfferDialog
          plan={editing === 'all' ? null : editing}
          catalog={catalog}
          kind={kind}
          title={nameOf(editing)}
          offer={active(editing)}
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            if (await onSave(editing === 'all' ? null : editing.id, input)) {
              setEditing(null);
              toast(nameOf(editing) + ' ذخیره شد.');
            }
          }}
        />
      )}
      {confirmation}
    </section>
  );
}

function OfferDialog({
  plan,
  catalog,
  kind,
  title,
  offer,
  onClose,
  onSave,
}: {
  plan: Plan | null;
  catalog: AdminCatalog;
  kind: DiscountInput['kind'];
  title: string;
  offer?: TimedDiscount | CodeDiscount;
  onClose: () => void;
  onSave: (input: DiscountInput) => Promise<void>;
}) {
  const terms = catalog.terms.filter((t) => !t.hidden && !t.deleted);
  const [period, setPeriod] = useState('');
  const selected = terms.find((t) => t.id === period) ?? terms[0];
  const plans = catalog.plans.filter((p) => !p.hidden && !p.deleted && !p.freeLimits);
  const [percent, setPercent] = useState(offer ? String(offer.off) : '');
  const [duration, setDuration] = useState(offer ? String(Math.ceil((Date.parse(offer.until) - Date.now()) / DAY)) : '');
  const [code, setCode] = useState('');
  const limitLabel = plan ? 'سقف خرید موفق هر حساب' : 'تعداد استفاده هر شماره';
  const priorLimit = offer && 'perPhone' in offer ? offer.perPhone : 1;
  const [unlimited, setUnlimited] = useState(priorLimit === null);
  const [uses, setUses] = useState(String(priorLimit ?? 1));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const off = Number(percent);
  const days = Number(duration);
  const preview = (p: Plan) => {
    if (kind === 'code') return withDiscount(withGlobalDiscount(p, catalog.globalDiscount), off);
    return plan ? { ...p, discount: Math.max(off, catalog.globalDiscount?.off ?? 0) } : withDiscount(p, off);
  };
  const prices = plan
    ? terms.map((term) => ({ id: term.id, label: term.name, item: preview(plan), term }))
    : selected
      ? plans.map((p) => ({ id: p.id, label: p.name, item: preview(p), term: selected }))
      : [];
  const validDays = days >= 1 && days <= 365;
  const limit = maxDiscount(kind);
  const validOff = /^\d{1,3}$/.test(percent) && off >= 1 && off <= limit;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!validOff) return setError('درصد تخفیف را بین ۱ و ' + toFaDigits(limit) + ' وارد کنید.');
    if (!validDays) return setError('مدت اعتبار را بین ۱ و ۳۶۵ روز وارد کنید.');
    const perPhone = unlimited ? null : Number(uses);
    if (kind === 'code' && perPhone !== null && (!/^\d+$/.test(uses) || perPhone < 1 || perPhone > 2_147_483_647))
      return setError(limitLabel + ' باید یک عدد صحیح و حداقل ۱ باشد.');
    const normalized = normalizeDiscountCode(code);
    if (kind === 'code' && (normalized || !offer) && (normalized.length < 4 || normalized.length > 64))
      return setError('کد تخفیف باید بین ۴ و ۶۴ کاراکتر باشد.');
    setBusy(true);
    setError('');
    await onSave({ kind, off, days, ...(kind === 'code' ? { perPhone } : {}), ...(normalized ? { code: normalized } : {}) });
    setBusy(false);
  }
  return (
    <Dialog title={title} onClose={onClose}>
      <form className="ad-dlg-bd ad-offer-form" onSubmit={submit}>
        {kind === 'code' && (
          <label className="lbl">
            {plan ? 'کد تخفیف خصوصی' : 'کد تخفیف مشترک'}
            <input
              className="fld"
              dir="auto"
              autoComplete="off"
              value={code}
              maxLength={64}
              onChange={(e) => setCode(e.target.value)}
              placeholder={offer ? 'خالی بگذارید تا کد فعلی بماند' : 'حداقل ۴ کاراکتر'}
            />
            <span className="xs mute ad-hint">کد را یادداشت کنید. بعد از ذخیره، متن کد نمایش داده نمی‌شود.</span>
          </label>
        )}
        <div className="ad-grid2">
          <label className="lbl">
            درصد تخفیف
            <input
              className="fld num"
              inputMode="numeric"
              value={percent}
              placeholder={'۱ تا ' + toFaDigits(limit)}
              onChange={(e) => {
                setPercent(toEnDigits(e.target.value.trim()));
                setError('');
              }}
            />
          </label>
          <label className="lbl">
            مدت اعتبار (روز)
            <input
              className="fld num"
              inputMode="numeric"
              value={duration}
              maxLength={3}
              placeholder="۱ تا ۳۶۵"
              onChange={(e) => setDuration(digits(e.target.value))}
            />
          </label>
        </div>
        {kind === 'code' && (
          <div className="col ad-discounts">
            <div className="rw ad-discount-tags">
              <label className="lbl sp" htmlFor="code-usage-limit">
                {limitLabel}
              </label>
              <span className="sm mute">نامحدود</span>
              <Switch
                label={plan ? 'استفاده نامحدود برای هر حساب' : 'استفاده نامحدود برای هر شماره'}
                checked={unlimited}
                onChange={(v) => {
                  setUnlimited(v);
                  setError('');
                }}
              />
            </div>
            <input
              id="code-usage-limit"
              aria-describedby="code-usage-hint"
              className="fld num"
              inputMode="numeric"
              value={unlimited ? '' : uses}
              disabled={unlimited}
              placeholder={unlimited ? 'نامحدود' : '۱'}
              onChange={(e) => {
                setUses(toEnDigits(e.target.value.trim()));
                setError('');
              }}
            />
            <span id="code-usage-hint" className="xs mute">
              {plan
                ? 'این سقف بین مدیران یک حساب مشترک است. فقط خرید موفق با این کد حساب می‌شود. پرداخت ناموفق یا لغوشده سهمیه کم نمی‌کند.'
                : 'خریدهای موفق هر شماره روی همه پلن‌ها با هم حساب می‌شوند.'}
            </span>
          </div>
        )}
        <span className="sm mute">
          {validDays ? 'از لحظه ذخیره تا ' + deadline(new Date(Date.now() + days * DAY).toISOString()) : 'مدت اعتبار تخفیف از لحظه ذخیره شروع می‌شود.'}
        </span>
        <p className="xs mute">
          {kind === 'code' && off === 100
            ? 'این کد مبلغ پایه را برای همه مدت‌ها صفر می‌کند.'
            : 'از تخفیف مدت، پلن و کد فقط بیشترین درصد روی مبلغ پایه اعمال می‌شود.'}
          {(!plan || plan.extra) && ' هزینه نفرات اضافه با نرخ کامل محاسبه می‌شود.'}
          {' '}زمان هدیه به اعتبار اشتراک اضافه می‌شود.
        </p>
        {validOff && (
          <details className="ad-prices" open={kind === 'public'}>
            <summary className="sm sb">پیش‌نمایش قیمت‌ها با احتساب هدیه</summary>
            <div className="col ad-discounts">
              {!plan && (
                <Choice label="مدت برای پیش‌نمایش" value={selected?.id ?? ''} onChange={setPeriod}
                  options={terms.map((t) => ({ value: t.id, label: formatPlanText(t.name) }))} />
              )}
              {prices.map(({ id, label, item, term }) => (
                <div key={id} className="col">
                  <div className="rw ad-discount-tags">
                    <span className="sm sp">{formatPlanText(label)}</span>
                    <b className="sm num">{formatGrouped(priceOf(item, term))} تومان</b>
                  </div>
                  <span className="xs mute">
                    معادل {toFaDigits(effectiveSaving(item, term))}٪ تخفیف
                  </span>
                </div>
              ))}
            </div>
          </details>
        )}
        {error && (
          <p className="ad-note bad" role="alert">
            {error}
          </p>
        )}
        <div className="ad-dlg-ft">
          <button type="button" className="btn btn-g" onClick={onClose}>
            انصراف
          </button>
          <button type="submit" className="btn btn-p" disabled={busy}>
            {busy ? 'در حال ذخیره' : 'ذخیره'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
