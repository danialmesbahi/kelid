import { useState, type FormEvent } from 'react';
import {
  effectiveSaving,
  formatDate,
  formatGrouped,
  formatPlanText,
  formatTime,
  maxDiscount,
  normalizeDiscountCode,
  perMonthOf,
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

const usage = (offer: CodeDiscount) => (offer.perPhone == null ? 'هر شماره نامحدود' : 'هر شماره ' + toFaDigits(offer.perPhone) + ' بار');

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
      <div className="rw vendor-pc-ft">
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
    <section className="col vendor-discounts" aria-label={title}>
      <article className="card vendor-global-offer" aria-label={sharedTitle}>
        <div className="col vendor-offer-info">
          <div className="rw vendor-discount-tags">
            <Icon name="grid" size="m" />
            <h2 className="t2">{sharedTitle}</h2>
            {shared && <span className="tag ok">{toFaDigits(shared.off)}٪ تخفیف</span>}
          </div>
          <span className="sm mute">
            {isCode
              ? 'این کد را خودتان به مشتری می‌دهید. روی همه پلن‌ها کار می‌کند و در سایت نمایش داده نمی‌شود.'
              : 'روی همه پلن‌های فعلی و آینده اعمال می‌شود. مشتری قیمت نهایی را در سایت و برنامه می‌بیند.'}
          </span>
          {isCode && catalog.globalCode && <span className="sm sb">{usage(catalog.globalCode)} در مجموع همه پلن‌ها</span>}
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
      <div className="vendor-pcs">
        {catalog.plans
          .filter((p) => !p.deleted)
          .map((p) => {
            const offer = active(p);
            return (
              <article key={p.id} className="card vendor-pc">
                <div className="rw vendor-discount-tags">
                  <span className="vendor-plan-art">
                    <PlanArt plan={p} />
                  </span>
                  <h3 className="t2 sp">{formatPlanText(p.name)}</h3>
                  {p.hidden && <span className="tag">پنهان</span>}
                </div>
                <span className={offer ? 't2' : 'sm mute'}>
                  {offer ? toFaDigits(offer.off) + '٪ تخفیف' : isCode ? 'کد اختصاصی ندارد' : 'تخفیف جداگانه ندارد'}
                </span>
                {isCode && catalog.codeDiscounts?.[p.id] && <span className="sm sb">{usage(catalog.codeDiscounts[p.id]!)}</span>}
                {offer && (
                  <time className="sm mute" dateTime={offer.until}>
                    تا {deadline(offer.until)}
                  </time>
                )}
                {shared && (isCode || shared.off > (offer?.off ?? 0)) && (
                  <span className="sm vendor-shared-hint">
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
  const plans = catalog.plans.filter((p) => !p.hidden && !p.deleted);
  const [percent, setPercent] = useState(offer ? String(offer.off) : '');
  const [duration, setDuration] = useState(offer ? String(Math.ceil((Date.parse(offer.until) - Date.now()) / DAY)) : '');
  const [code, setCode] = useState('');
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
      return setError('تعداد استفاده هر شماره باید یک عدد صحیح و حداقل ۱ باشد.');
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
      <form className="vendor-dlg-bd vendor-offer-form" onSubmit={submit}>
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
            <span className="xs mute vendor-hint">کد را یادداشت کنید. بعد از ذخیره، متن کد نمایش داده نمی‌شود.</span>
          </label>
        )}
        <div className="vendor-grid2">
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
          <div className="col vendor-discounts">
            <div className="rw vendor-discount-tags">
              <label className="lbl sp" htmlFor="uses-per-phone">
                تعداد استفاده هر شماره
              </label>
              <span className="sm mute">نامحدود</span>
              <Switch
                label="استفاده نامحدود برای هر شماره"
                checked={unlimited}
                onChange={(v) => {
                  setUnlimited(v);
                  setError('');
                }}
              />
            </div>
            <input
              id="uses-per-phone"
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
            <span className="xs mute">{plan ? 'فقط خرید موفق با این کد حساب می‌شود.' : 'خریدهای موفق هر شماره روی همه پلن‌ها با هم حساب می‌شوند.'}</span>
          </div>
        )}
        <span className="sm mute">
          {validDays ? 'از لحظه ذخیره تا ' + deadline(new Date(Date.now() + days * DAY).toISOString()) : 'مدت اعتبار تخفیف از لحظه ذخیره شروع می‌شود.'}
        </span>
        <p className="xs mute">
          {kind === 'code' && off === 100
            ? 'با این کد، خرید ' +
              (plan ? 'این پلن' : 'همه پلن‌ها') +
              ' برای همه مدت‌ها' +
              (!plan || plan.extra ? ' و نفرات اضافه' : '') +
              ' رایگان است. روزها و ماه‌های هدیه هم اضافه می‌شوند.'
            : 'از تخفیف مدت، پلن و کد فقط بیشترین درصد اعمال می‌شود. روزها و ماه‌های هدیه هم به اعتبار اشتراک اضافه می‌شوند.'}
        </p>
        {validOff && (
          <details className="vendor-prices" open={kind === 'public'}>
            <summary className="sm sb">پیش‌نمایش قیمت‌ها با احتساب هدیه</summary>
            <div className="col vendor-discounts">
              {!plan && (
                <label className="lbl">
                  مدت برای پیش‌نمایش
                  <select className="fld" value={selected?.id ?? ''} onChange={(e) => setPeriod(e.target.value)}>
                    {terms.map((t) => (
                      <option key={t.id} value={t.id}>
                        {formatPlanText(t.name)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {prices.map(({ id, label, item, term }) => (
                <div key={id} className="col">
                  <div className="rw vendor-discount-tags">
                    <span className="sm sp">{formatPlanText(label)}</span>
                    <b className="sm num">{formatGrouped(priceOf(item, term))} تومان</b>
                  </div>
                  <span className="xs mute">
                    ماهی {formatGrouped(perMonthOf(item, term))} تومان، معادل {toFaDigits(effectiveSaving(item, term))}٪ تخفیف
                  </span>
                </div>
              ))}
            </div>
          </details>
        )}
        {error && (
          <p className="vendor-note bad" role="alert">
            {error}
          </p>
        )}
        <div className="vendor-dlg-ft">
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
