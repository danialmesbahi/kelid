import { useSearchParams } from 'react-router';
import { Discounts } from './Discounts';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Icon, PlanArt, Switch, onDiscountEnd, useConfirm } from '@kelid/ui';
import { planCapacityError, isPlus, includedFeatures, ORG_MIN_SEATS, freeFeatures, PLAN_ICONS, activePlan, withGlobalDiscount, effectiveSaving, giftText, type PlanArtKind, type PlanIcon, formatGrouped, formatPlanText, priceOf, toEnDigits, toFaDigits, withoutHehHamza, type Plan, type Term } from '@kelid/core';
import type { AdminApi, AdminCatalog, PlanInput, TermInput } from '../api';
import { useAuth } from '../auth';
import { LoadState } from '../Loading';
import { Dialog, errorText, toman, useCatalog, useEnter, useToast } from '../ui';

const iconOptions: PlanIcon[] = ['auto', ...(Object.keys(PLAN_ICONS) as PlanArtKind[])];

type Editing = { kind: 'plan'; item: Plan } | { kind: 'term'; item: Term | null } | null;

/** پلن‌ها ثابت‌اند و فقط مشخصاتشان ویرایش می‌شود. مدت‌های خرید جداگانه مدیریت می‌شوند. */
export function Plans() {
  const { call } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('t');
  const discounts = tab === 'public' || tab === 'code';
  const toast = useToast();
  const [confirm, confirmation] = useConfirm();
  const cat = useCatalog();
  const { data, set } = cat;
  useEffect(() => {
    if (!data) return;
    const codes = Object.entries(data.codeDiscounts ?? {});
    const deadline = Math.min(
      ...data.plans.map((p) => p.discountUntil ? Date.parse(p.discountUntil) : Infinity),
      ...codes.map(([, c]) => Date.parse(c.until)),
      data.globalCode ? Date.parse(data.globalCode.until) : Infinity,
      data.globalDiscount ? Date.parse(data.globalDiscount.until) : Infinity,
    );
    return onDiscountEnd(deadline, () => set({
      ...data,
      globalCode: data.globalCode && Date.parse(data.globalCode.until) > Date.now() ? data.globalCode : undefined,
      globalDiscount: data.globalDiscount && Date.parse(data.globalDiscount.until) > Date.now() ? data.globalDiscount : undefined,
      plans: data.plans.map((p) => activePlan(p)),
      codeDiscounts: Object.fromEntries(codes.filter(([, c]) => Date.parse(c.until) > Date.now())),
    }));
  }, [data, set]);
  const enter = useEnter('plans');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Editing>(null);
  const plans = cat.data?.plans.filter((p) => !p.deleted) ?? [];
  const pricedPlans = plans.filter((p) => !p.hidden).map((p) => withGlobalDiscount(p, data?.globalDiscount));
  const terms = cat.data?.terms.filter((t) => !t.deleted) ?? [];

  const run = async (fn: (a: AdminApi, t: string) => Promise<AdminCatalog>) => {
    setSaving(true);
    try {
      cat.set(await call(fn));
      return true;
    } catch (e) {
      toast(errorText(e), { bad: true });
      return false;
    } finally {
      setSaving(false);
    }
  };
  const removeTerm = async (term: Term) => {
    const name = formatPlanText(term.name);
    const ok = await confirm({
      title: `«${name}» حذف شود؟`,
      text: 'این مدت دیگر در فهرست خرید دفترها نمایش داده نمی‌شود.',
      yes: 'حذف شود',
      danger: true,
    });
    if (!ok) return;
    if (await run((a, t) => a.setTermDeleted(t, term.id, true)))
      toast(`«${name}» حذف شد.`, { action: { label: 'برگرداندن', run: () => void run((a, t) => a.setTermDeleted(t, term.id, false)) } });
  };
  const moveTerm = (i: number, d: number) => {
    const ids = terms.map((x) => x.id);
    [ids[i], ids[i + d]] = [ids[i + d]!, ids[i]!];
    void run((a, t) => a.orderTerms(t, ids));
  };

  return (
    <>
      <header className="hd">
        <div className="col ad-hd-main" style={{ gap: 4 }}>
          <span className="eb">فروش اشتراک</span>
          <h1 className="t1">پلن‌ها و قیمت‌ها</h1>
          <span className="mute sm ad-sub">
            دفترها تغییرات پلن‌ها را در صفحه خرید برنامه می‌بینند. پرداخت‌های در جریان با مبلغ قبلی تکمیل می‌شوند.
          </span>
        </div>
      </header>

      <div className="bd" inert={saving} aria-busy={saving}>
        <div className="ad-tools">
          <div className="seg" aria-label="مدیریت اشتراک" role="tablist">
            {([['', 'پلن‌ها و مدت‌ها'], ['public', 'تخفیف عمومی'], ['code', 'کد تخفیف']] as const).map(([value, label]) => (
              <button key={value} type="button" role="tab" aria-selected={value ? tab === value : !discounts} onClick={() => setParams(value ? { t: value } : {}, { viewTransition: true })}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {!cat.data ? (
          <LoadState load={cat} kind="plans" />
        ) : discounts ? (
          <Discounts key={tab} kind={tab} catalog={cat.data} onSave={(id, input) => run((a, t) => a.saveDiscount(t, id, input))} />
        ) : (
          <>
            <section className="col" style={{ gap: 12 }} aria-labelledby="pl-h">
              <h2 id="pl-h" className="t2">
                پلن‌ها <span className="tag">{toFaDigits(pricedPlans.length)} در فروش</span>
              </h2>
              {(data?.globalDiscount || data?.globalCode) && (
                <div className="rw ad-discount-tags">
                  <span className="sm sb">همه پلن‌ها</span>
                  {data.globalDiscount && <span className="tag ok">{toFaDigits(data.globalDiscount.off)}٪ خودکار</span>}
                  {data.globalCode && <span className="tag">{toFaDigits(data.globalCode.off)}٪ با کد مشترک</span>}
                </div>
              )}
              <div className={`ad-pcs ${enter}`}>
                {plans.map((p) => (
                  <article key={p.id} className={`card ad-pc${p.hidden ? ' ad-pc-off' : ''}`}>
                    <div className="rw" style={{ gap: 8, flexWrap: 'wrap' }}>
                      <span className="ad-plan-art"><PlanArt plan={p} /></span>
                      <h3 className="t2 sp">{formatPlanText(p.name)}</h3>
                      {p.badge && <span className="tag ok">{formatPlanText(p.badge)}</span>}
                      {p.hidden && <span className="tag">پنهان</span>}
                    </div>
                    {(!!p.discount || !!cat.data?.codeDiscounts?.[p.id]) && (
                      <div className="rw ad-discount-tags">
                        {!!p.discount && <span className="tag ok">{toFaDigits(p.discount)}٪ عمومی</span>}
                        {!!cat.data?.codeDiscounts?.[p.id] && <span className="tag">{toFaDigits(cat.data.codeDiscounts[p.id]!.off)}٪ با کد خصوصی</span>}
                      </div>
                    )}
                    {p.blurb && <p className="sm mute ad-pc-blurb">{formatPlanText(p.blurb)}</p>}
                    <p className="ad-pc-price">
                      {p.freeLimits ? <b>رایگان، بدون انقضا</b> : <><b className="num">{formatGrouped(p.monthly)}</b> <span className="sm mute">تومان در ماه</span></>}
                    </p>
                    <p className="sm ad-pc-seats">
                      {p.seats > 1 ? `تا ${toFaDigits(p.seats)} نفر` : 'یک نفر'}
                      {p.extra && `؛ هر نفر بیشتر ماهی ${formatGrouped(p.extra.monthly)}، تا ${toFaDigits(p.extra.max)} نفر`}
                    </p>
                    {(p.features.length > 0 || p.freeLimits) && (
                      <ul className="ad-pc-feats sm">
                        {[...(p.freeLimits ? freeFeatures(p.freeLimits) : []), ...includedFeatures(p)].map((f, k) => (
                          <li key={k}>
                            <Icon name="check" size="s" />
                            {formatPlanText(f)}
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="xs mute ad-pc-n">{cat.data!.offices[p.id] ? `${toFaDigits(cat.data!.offices[p.id]!)} دفتر روی این پلن` : 'هنوز دفتری روی این پلن نیست'}</p>
                    <div className="rw ad-pc-ft">
                      <button type="button" className="btn btn-s ad-pc-edit" onClick={() => setEditing({ kind: 'plan', item: p })}>
                        <Icon name="edit" size="s" />
                        ویرایش
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            <section className="col" style={{ gap: 12, marginTop: 28 }} aria-labelledby="tm-h">
              <div className="col" style={{ gap: 2 }}>
                <div className="rw">
                  <h2 id="tm-h" className="t2 sp">مدت‌های خرید</h2>
                  <button type="button" className="btn btn-s" onClick={() => setEditing({ kind: 'term', item: null })}>
                    <Icon name="cal" size="s" />
                    مدت تازه
                  </button>
                </div>
                <span className="sm mute">بیشترین تخفیف روی مبلغ پایه اعمال می‌شود. مبلغ تخفیف‌خورده به هزار تومان پایین‌تر گرد می‌شود. هدیه به زمان اشتراک اضافه می‌شود.</span>
              </div>
              <div className="card ad-table">
                {terms.map((t, i) => (
                  <div key={t.id} className={`ad-row ad-trow${t.hidden ? ' ad-pc-off' : ''}`}>
                    <span className="rw" style={{ gap: 8 }}>
                      <b>{formatPlanText(t.name)}</b>
                      {t.hidden && <span className="tag">پنهان</span>}
                    </span>
                    <span className="sm">
                      {toFaDigits(t.months)} ماه{giftText(t) && ` + ${giftText(t)}`}
                    </span>
                    <span className="sm">{t.off ? `${toFaDigits(t.off)}٪ تخفیف` : 'بی تخفیف'}</span>
                    <span className="rw" style={{ gap: 4, justifyContent: 'flex-end' }}>
                      <button type="button" className="ib ghost" aria-label={`${formatPlanText(t.name)} یکی جلوتر`} disabled={i === 0} onClick={() => moveTerm(i, -1)}>
                        <Icon name="down" size="s" className="ad-flip" />
                      </button>
                      <button type="button" className="ib ghost" aria-label={`${formatPlanText(t.name)} یکی عقب‌تر`} disabled={i === terms.length - 1} onClick={() => moveTerm(i, 1)}>
                        <Icon name="down" size="s" />
                      </button>
                      <button type="button" className="ib ghost" aria-label={`حذف مدت ${formatPlanText(t.name)}`} onClick={() => void removeTerm(t)}>
                        <Icon name="trash" size="s" />
                      </button>
                      <button type="button" className="btn btn-s" onClick={() => setEditing({ kind: 'term', item: t })}>
                        <Icon name="edit" size="s" />
                        ویرایش
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <PriceTable plans={pricedPlans.filter((p) => p.id !== 'free')} terms={terms.filter((t) => !t.hidden)} />
          </>
        )}
      </div>

      {confirmation}
      {editing?.kind === 'plan' && (
        <PlanDialog
          plan={editing.item}
          discount={Math.max(editing.item.discount ?? 0, data?.globalDiscount?.off ?? 0)}
          terms={terms.filter((t) => !t.hidden)}
          onClose={() => setEditing(null)}
          onSave={(b) => run((a, t) => a.savePlan(t, editing.item.id, b))}
        />
      )}
      {editing?.kind === 'term' && (
        <TermDialog
          term={editing.item}
          plan={pricedPlans.find((p) => p.badge) ?? pricedPlans[0]}
          onClose={() => setEditing(null)}
          onSave={(b) => run((a, t) => a.saveTerm(t, editing.item?.id ?? null, b))}
        />
      )}
    </>
  );
}

/** قیمت هر پلن در هر مدت، همان عددی که دفتر پیش از پرداخت می‌بیند. */
function PriceTable({ plans, terms }: { plans: Plan[]; terms: Term[] }) {
  if (!plans.length || !terms.length) return null;
  return (
    <section className="col" style={{ gap: 12, marginTop: 28 }} aria-labelledby="pt-h">
      <div className="col" style={{ gap: 2 }}>
        <h2 id="pt-h" className="t2">
          قیمت‌ها در صفحه خرید
        </h2>
        <span className="sm mute">مبلغ یک‌جای هر خرید؛ زیرش هزینه هر ماه. پلن‌ها و مدت‌های پنهان این‌جا نیستند.</span>
      </div>
      <div className="card ad-ptable-wrap">
        <table className="ad-ptable">
          <thead>
            <tr>
              <th scope="col">پلن</th>
              {terms.map((t) => (
                <th key={t.id} scope="col">
                  {formatPlanText(t.name)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {plans.map((p) => (
              <tr key={p.id}>
                <th scope="row">{formatPlanText(p.name)}</th>
                {terms.map((t) => (
                  <td key={t.id} data-term={formatPlanText(t.name)}>
                    <span className="num b">{formatGrouped(priceOf(p, t))}</span>
                    {effectiveSaving(p, t) > 0 && <span className="xs">{toFaDigits(effectiveSaving(p, t))}٪ با احتساب هدیه</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** عدد از کادر: رقم فارسی هم پذیرفته می‌شود، بقیه دور ریخته. */
const digits = (v: string, max = 12) =>
  toEnDigits(v)
    .replace(/\D/g, '')
    .slice(0, max);

function Num({ label, value, onChange, hint, max }: { label: string; value: string; onChange: (v: string) => void; hint?: ReactNode; max?: number }) {
  return (
    <label className="lbl">
      {label}
      <input className="fld num" inputMode="numeric" value={value} onChange={(e) => onChange(digits(e.target.value, max))} />
      {hint && <span className="xs mute ad-hint">{hint}</span>}
    </label>
  );
}

function Foot({ error, busy, onClose, label }: { error: string; busy: boolean; onClose: () => void; label: string }) {
  return (
    <>
      {error && (
        <p className="ad-note bad" role="alert">
          <Icon name="warn" size="s" />
          {error}
        </p>
      )}
      <div className="ad-dlg-ft">
        <button type="button" className="btn btn-g" onClick={onClose}>
          انصراف
        </button>
        <button type="submit" className="btn btn-p" disabled={busy}>
          {busy ? 'لحظه‌ای صبر کنید…' : label}
        </button>
      </div>
    </>
  );
}

function PlanDialog({ plan, discount, terms, onClose, onSave }: { plan: Plan; discount: number; terms: Term[]; onClose: () => void; onSave: (b: PlanInput) => Promise<boolean> }) {
  const [name, setName] = useState(plan.name);
  const [icon, setIcon] = useState<PlanIcon>(plan.icon ?? 'auto');
  const [blurb, setBlurb] = useState(plan.blurb);
  const [limits, setLimits] = useState(plan.freeLimits);
  const [seats, setSeats] = useState(String(plan.seats));
  const [monthly, setMonthly] = useState(String(plan.monthly));
  const plus = isPlus(plan.id);
  const fixed = ['personalplus', 'personalpro', 'officeplus', 'office'].includes(plan.id);
  const [annual, setAnnual] = useState(String(plan.annual ?? ''));
  const [fileLimit, setFileLimit] = useState(String(plan.fileLimit ?? ''));
  const [extra, setExtra] = useState(!!plan.extra);
  const [extraMonthly, setExtraMonthly] = useState(String(plan.extra?.monthly ?? ''));
  const [extraMax, setExtraMax] = useState(String(plan.extra?.max ?? ''));
  const [features, setFeatures] = useState(plan.features.join('\n'));
  const [badge, setBadge] = useState(plan.badge ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const n = Number(seats);
  const price = Number(monthly);
  const ex = extra ? { monthly: Number(extraMonthly || 0), max: Number(extraMax) } : null;
  const draft: Plan | null = name.trim() && n >= 1 && price >= 1000 ? { id: plan.id, name, blurb, annual: Number(annual) || undefined, seats: n, monthly: price, discount, features: [], ...(ex ? { extra: ex } : {}) } : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) return setError('نام پلن را بنویسید.');
    if (!(n >= 1 && n <= 500)) return setError('تعداد نفرات باید بین ۱ و ۵۰۰ باشد.');
    const capacityError = planCapacityError(plan.id, n, ex?.max);
    if (capacityError) return setError(capacityError);
    if (limits && (!Number.isInteger(limits.files) || limits.files < 1 || limits.files > 100000)) return setError('سقف فایل باید بین ۱ و ۱۰۰٬۰۰۰ باشد.');
    if (plus && !(Number(fileLimit) >= 1 && Number(fileLimit) <= 100000)) return setError('سقف ثبت فایل را بین ۱ و ۱۰۰٬۰۰۰ وارد کنید.');
    if (annual && !(Number(annual) >= 1000 && Number(annual) <= price * 12)) return setError('قیمت سالانه باید بین هزار تومان و مبلغ ۱۲ ماه باشد.');
    if (!limits && !(price >= 1000)) return setError('قیمت ماهانه را به تومان بنویسید (دست‌کم ۱٬۰۰۰).');
    if (ex && !(ex.max > n && ex.max <= 500)) return setError('سقف نفرات باید بیشتر از نفرات پایه و حداکثر ۵۰۰ باشد.');
    const list = features
      .split('\n')
      .map((f) => f.trim())
      .filter(Boolean);
    if (price > 10_000_000_000 || (ex && ex.monthly > 10_000_000_000)) return setError('سقف قیمت ماهانه ۱۰ میلیارد تومان است.');
    if (list.some((f) => f.length > 120)) return setError('هر ویژگی حداکثر ۱۲۰ حرف باشد.');
    if (list.length > 10) return setError('حداکثر ۱۰ خط ویژگی.');
    setBusy(true);
    setError('');
    if (await onSave({ icon, freeLimits: limits, annual: annual ? Number(annual) : null, fileLimit: plus ? Number(fileLimit) : undefined, name: name.trim(), blurb: blurb.trim(), seats: n, monthly: price, extra: ex, features: list, badge: badge.trim() || null })) onClose();
    else setBusy(false);
  };

  return (
    <Dialog title={`ویرایش پلن «${formatPlanText(plan.name)}»`} onClose={onClose} wide>
      <form className="ad-dlg-bd" onSubmit={submit}>
        <div className="ad-grid2">
          <label className="lbl">
            نام پلن
            <input className="fld" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="مثلاً «دفتر»" />
          </label>
          <label className="lbl">
            برچسب کارت برجسته
            <input className="fld" value={badge} maxLength={30} onChange={(e) => setBadge(e.target.value)} placeholder="خالی = کارت معمولی؛ مثلاً «محبوب‌ترین»" />
          </label>
        </div>
        <fieldset className="ad-art-picker">
          <legend className="sm sb">آیکون پلن</legend>
          <div className="ad-art-grid">
            {iconOptions.map((key) => (
              <label key={key}>
                <input type="radio" name="plan-icon" value={key} checked={icon === key} onChange={() => setIcon(key)} />
                <span className="ad-plan-art"><PlanArt plan={{ name, seats: n, icon: key }} /></span>
                {key === 'auto' ? 'خودکار' : PLAN_ICONS[key]}
              </label>
            ))}
          </div>
          <p className="xs mute">در حالت خودکار، آیکون با نام پلن و تعداد نفرات تغییر می‌کند.</p>
        </fieldset>
        <label className="lbl">
          توضیح کوتاه
          <input className="fld" value={blurb} maxLength={120} onChange={(e) => setBlurb(e.target.value)} placeholder="مثلاً «برای بیشتر دفترهای املاک»" />
        </label>
        {limits ? (
          <>
            <p className="sm mute">این پلن تک‌نفره و بدون پرداخت و تاریخ پایان است. تنظیمات زیر روی دسترسی کاربران رایگان اعمال می‌شوند.</p>
            <Num label="سقف ثبت فایل" value={String(limits.files || '')} max={6}
              onChange={(value) => setLimits({ ...limits, files: Number(value) })} hint="بایگانی کردن فایل، سهمیه را برنمی‌گرداند." />
            <p className="xs mute">۴ پوشه شخصی، بدون ابزارهای پرو. فایل‌های ثبت‌شده در دوره‌های قبلی هم محاسبه می‌شوند.</p>
          </>
        ) : (
          <>
        <div className="ad-grid2">
          <Num label="قیمت ماهانه (تومان)" value={monthly} onChange={v => {
            const factor = plan.id === 'personalplus' ? 8 : 10;
            if (annual && Number(annual) === price * factor) setAnnual(String(Number(v) * factor));
            setMonthly(v);
          }} hint={price ? toman(price) : 'قیمت یک ماه، بی تخفیف'} />
          <Num label="قیمت یک‌ساله (تومان)" value={annual} onChange={setAnnual} max={12} hint="مبلغ پایه بدون هزینه نفر اضافه" />
          {fixed ? <p className="sm mute">ظرفیت ثابت {toFaDigits(n)} نفر</p> :
            <Num label="تعداد نفرات" value={seats} onChange={setSeats} max={3} hint={plan.id === 'orgplus' || plan.id === 'pro' ? `حداقل ${toFaDigits(ORG_MIN_SEATS)} نفر` : 'عضوها و دعوت‌های باز دفتر'} />}
          {plus && <Num label="سقف ثبت فایل" value={fileLimit} onChange={setFileLimit} max={6} hint="برای کل حساب، شامل فایل‌های بایگانی‌شده" />}
        </div>

        {!fixed && <div className="chk ad-chk">
          <span className="col sp">
            <span className="sm sb">نفر اضافه هم می‌فروشد</span>
            <span className="xs mute">تخفیف مدت، پلن و کد روی هزینه نفرات اضافه اعمال نمی‌شود.</span>
          </span>
          <Switch checked={extra} onChange={setExtra} label="نفر اضافه هم می‌فروشد" />
        </div>}
        {extra && (
          <div className="ad-grid2">
            <Num
              label="قیمت ماهانه هر نفر اضافه (تومان)"
              value={extraMonthly}
              onChange={setExtraMonthly}
              hint={extraMonthly ? toman(Number(extraMonthly)) : undefined}
            />
            <Num label="سقف کل نفرات" value={extraMax} onChange={setExtraMax} max={3} />
          </div>
        )}

          </>
        )}

        <label className="lbl">
          ویژگی‌های کارت پلن در برنامه
          <textarea className="fld" rows={4} value={withoutHehHamza(features)} onChange={(e) => setFeatures(e.target.value)} placeholder="هر خط یک ویژگی" />
        </label>

        {draft && terms.length > 0 && (
          <div className="ad-sum">
            <span className="sm mute">مبلغ هر خرید{ex ? ' با نفرات پایه' : ''}</span>
            <span className="ad-sum-terms">
              {terms.map((t) => (
                <span key={t.id} className="sm">
                  {formatPlanText(t.name)}: <b className="num">{formatGrouped(priceOf(draft, t))}</b>
                </span>
              ))}
            </span>
          </div>
        )}
        <Foot error={error} busy={busy} onClose={onClose} label="ذخیره" />
      </form>
    </Dialog>
  );
}

function TermDialog({ term, plan, onClose, onSave }: { term: Term | null; plan: Plan | undefined; onClose: () => void; onSave: (b: TermInput) => Promise<boolean> }) {
  const [name, setName] = useState(term?.name ?? '');
  const [months, setMonths] = useState(String(term?.months ?? ''));
  const [gift, setGift] = useState(String(term?.gift ?? 0));
  const [giftDays, setGiftDays] = useState(String(term?.giftDays ?? 0));
  const [off, setOff] = useState(String(term?.off ?? 0));
  const [shown, setShown] = useState(!term?.hidden);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const m = Number(months);
  const g = Number(gift || 0);
  const d = Number(giftDays);
  const o = Number(off || 0);
  const draft: Term | null = m >= 1 && m <= 36 && g <= 24 && d <= 365 && o <= 90 ? { id: 'x', name, months: m, gift: g, giftDays: d, off: o } : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) return setError('نام مدت را بنویسید؛ مثلاً «شش‌ماهه».');
    if (!(m >= 1 && m <= 36)) return setError('ماه‌های پولی باید بین ۱ و ۳۶ باشد.');
    if (d > 365) return setError('روز هدیه حداکثر ۳۶۵ است.');
    if (g > 24) return setError('ماه هدیه حداکثر ۲۴ است.');
    if (o > 90) return setError('تخفیف حداکثر ۹۰ درصد است.');
    setBusy(true);
    setError('');
    if (await onSave({ name: name.trim(), months: m, gift: g, giftDays: d, off: o, hidden: !shown })) onClose();
    else setBusy(false);
  };

  return (
    <Dialog title={term ? `ویرایش مدت «${formatPlanText(term.name)}»` : 'مدت تازه'} onClose={onClose}>
      <form className="ad-dlg-bd" onSubmit={submit}>
        <label className="lbl">
          نام مدت
          <input className="fld" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder="مثلاً «سه‌ماهه»" />
        </label>
        <div className="ad-grid2">
          <Num label="ماه‌های پولی" value={months} onChange={setMonths} max={2} />
          <Num label="درصد تخفیف" value={off} onChange={setOff} max={2} />
          <Num label="ماه هدیه" value={gift} onChange={setGift} max={2} />
          <Num label="روز هدیه" value={giftDays} onChange={setGiftDays} max={3} />
        </div>
        <div className="chk ad-chk">
          <span className="col sp">
            <span className="sm sb">برای فروش نشان داده شود</span>
            <span className="xs mute">با خاموش کردن این گزینه، این مدت از صفحه خرید حذف می‌شود.</span>
          </span>
          <Switch checked={shown} onChange={setShown} label="برای فروش نشان داده شود" />
        </div>
        {draft && (
          <div className="ad-sum">
            <span className="sm mute">
              {toFaDigits(draft.months + draft.gift)} ماه{d ? ' و ' + toFaDigits(d) + ' روز' : ''} اعتبار{plan ? `؛ پلن ${formatPlanText(plan.name)}` : ''}
            </span>
            {plan && (
              <span className="b">
                {toman(priceOf(plan, draft))} ({toFaDigits(effectiveSaving(plan, draft))}٪ تخفیف با احتساب هدیه)
              </span>
            )}
          </div>
        )}
        <Foot error={error} busy={busy} onClose={onClose} label={term ? 'ذخیره' : 'ساختن مدت'} />
      </form>
    </Dialog>
  );
}
