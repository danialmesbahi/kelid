import { useSearchParams } from 'react-router';
import { Discounts } from './Discounts';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Icon, PlanArt, Switch, onDiscountEnd, useConfirm } from '@kelid/ui';
import { MAX_VISIBLE_PLANS, PLAN_ICONS, activePlan, withGlobalDiscount, effectiveSaving, giftText, type PlanArtKind, type PlanIcon, bestTerm, formatGrouped, formatPlanText, perMonthOf, priceOf, toEnDigits, toFaDigits, withoutHehHamza, type Plan, type Term } from '@kelid/core';
import type { AdminApi, AdminCatalog, CatalogKind, PlanInput, TermInput } from '../api';
import { useAuth } from '../auth';
import { LoadState } from '../Loading';
import { Dialog, errorText, toman, useCatalog, useEnter, useToast } from '../ui';

const iconOptions: PlanIcon[] = ['auto', ...(Object.keys(PLAN_ICONS) as PlanArtKind[])];

type Editing = { kind: 'plan'; item: Plan | null } | { kind: 'term'; item: Term | null } | null;

/**
 * پلن‌ها و مدت‌های خرید؛ همان که دفترها در صفحه خرید برنامه و کارت‌های قیمت سایت می‌بینند.
 * حذف بعد از تأیید، برگشت‌پذیر است؛ دفترهایی که پلن حذف‌شده را دارند تا پایان اعتبار نگهش می‌دارند.
 */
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
  const visible = pricedPlans.length;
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
  const remove = async (kind: CatalogKind, id: string, rawName: string) => {
    const name = formatPlanText(rawName);
    const ok = await confirm({
      title: `«${name}» حذف شود؟`,
      text:
        kind === 'plans'
          ? 'این پلن از فهرست خرید حذف می‌شود. اشتراک دفترهای فعلی تا پایان اعتبار برقرار می‌ماند.'
          : 'این مدت دیگر در فهرست خرید دفترها نمایش داده نمی‌شود.',
      yes: 'حذف شود',
      danger: true,
    });
    if (!ok) return;
    if (await run((a, t) => a.setDeleted(t, kind, id, true)))
      toast(`«${name}» حذف شد.`, { action: { label: 'برگرداندن', run: () => void run((a, t) => a.setDeleted(t, kind, id, false)) } });
  };
  const move = (kind: CatalogKind, list: Array<{ id: string }>, i: number, d: number) => {
    const ids = list.map((x) => x.id);
    [ids[i], ids[i + d]] = [ids[i + d]!, ids[i]!];
    void run((a, t) => a.order(t, kind, ids));
  };

  return (
    <>
      <header className="hd">
        <div className="col vendor-hd-main" style={{ gap: 4 }}>
          <span className="eb">فروش اشتراک</span>
          <h1 className="t1">پلن‌ها و قیمت‌ها</h1>
          <span className="mute sm vendor-sub">
            تغییرات پلن‌ها در برنامه و سایت بوملک نمایش داده می‌شوند. پرداخت‌های در جریان با مبلغ قبلی تکمیل می‌شوند.
          </span>
        </div>
        {!discounts && <div className="rw vendor-acts">
          <button type="button" className="btn btn-s" disabled={!cat.data || saving} onClick={() => setEditing({ kind: 'term', item: null })}>
            <Icon name="cal" size="s" />
            مدت تازه
          </button>
          <button type="button" className="btn btn-p" disabled={!cat.data || saving} onClick={() => setEditing({ kind: 'plan', item: null })}>
            <Icon name="plus" size="s" />
            پلن تازه
          </button>
        </div>}
      </header>

      <div className="bd" inert={saving} aria-busy={saving}>
        <div className="vendor-tools">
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
                پلن‌ها <span className="tag">{toFaDigits(visible)} از {toFaDigits(MAX_VISIBLE_PLANS)} در فروش</span>
              </h2>
              {visible >= MAX_VISIBLE_PLANS && (
                <p className="sm mute">پلن تازه پنهان می‌ماند. برای فروش آن، ابتدا یکی از سه پلن فعلی را پنهان کنید.</p>
              )}
              {(data?.globalDiscount || data?.globalCode) && (
                <div className="rw vendor-discount-tags">
                  <span className="sm sb">همه پلن‌ها</span>
                  {data.globalDiscount && <span className="tag ok">{toFaDigits(data.globalDiscount.off)}٪ خودکار</span>}
                  {data.globalCode && <span className="tag">{toFaDigits(data.globalCode.off)}٪ با کد مشترک</span>}
                </div>
              )}
              <div className={`vendor-pcs ${enter}`}>
                {plans.map((p, i) => (
                  <article key={p.id} className={`card vendor-pc${p.hidden ? ' vendor-pc-off' : ''}`}>
                    <div className="rw" style={{ gap: 8, flexWrap: 'wrap' }}>
                      <span className="vendor-plan-art"><PlanArt plan={p} /></span>
                      <h3 className="t2 sp">{formatPlanText(p.name)}</h3>
                      {p.badge && <span className="tag ok">{formatPlanText(p.badge)}</span>}
                      {p.hidden && <span className="tag">پنهان</span>}
                    </div>
                    {(!!p.discount || !!cat.data?.codeDiscounts?.[p.id]) && (
                      <div className="rw vendor-discount-tags">
                        {!!p.discount && <span className="tag ok">{toFaDigits(p.discount)}٪ عمومی</span>}
                        {!!cat.data?.codeDiscounts?.[p.id] && <span className="tag">{toFaDigits(cat.data.codeDiscounts[p.id]!.off)}٪ با کد خصوصی</span>}
                      </div>
                    )}
                    {p.blurb && <p className="sm mute vendor-pc-blurb">{formatPlanText(p.blurb)}</p>}
                    <p className="vendor-pc-price">
                      <b className="num">{formatGrouped(p.monthly)}</b> <span className="sm mute">تومان در ماه</span>
                    </p>
                    <p className="sm vendor-pc-seats">
                      {p.seats > 1 ? `تا ${toFaDigits(p.seats)} نفر` : 'یک نفر'}
                      {p.extra && `؛ هر نفر بیشتر ماهی ${formatGrouped(p.extra.monthly)}، تا ${toFaDigits(p.extra.max)} نفر`}
                    </p>
                    {p.features.length > 0 && (
                      <ul className="vendor-pc-feats sm">
                        {p.features.map((f, k) => (
                          <li key={k}>
                            <Icon name="check" size="s" />
                            {formatPlanText(f)}
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="xs mute vendor-pc-n">{cat.data!.offices[p.id] ? `${toFaDigits(cat.data!.offices[p.id]!)} دفتر روی این پلن` : 'هنوز دفتری روی این پلن نیست'}</p>
                    <div className="rw vendor-pc-ft">
                      <Order kind="plans" list={plans} i={i} move={move} name={formatPlanText(p.name)} />
                      <button type="button" className="ib ghost" aria-label={`حذف پلن ${formatPlanText(p.name)}`} onClick={() => void remove('plans', p.id, p.name)}>
                        <Icon name="trash" size="s" />
                      </button>
                      <button type="button" className="btn btn-s vendor-pc-edit" onClick={() => setEditing({ kind: 'plan', item: p })}>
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
                <h2 id="tm-h" className="t2">
                  مدت‌های خرید
                </h2>
                <span className="sm mute">از تخفیف مدت، پلن و کد خصوصی فقط بیشترین درصد اعمال می‌شود. هدیه به زمان اشتراک اضافه می‌شود.</span>
              </div>
              <div className="card vendor-table">
                {terms.map((t, i) => (
                  <div key={t.id} className={`vendor-row vendor-trow${t.hidden ? ' vendor-pc-off' : ''}`}>
                    <span className="rw" style={{ gap: 8 }}>
                      <b>{formatPlanText(t.name)}</b>
                      {t.hidden && <span className="tag">پنهان</span>}
                    </span>
                    <span className="sm">
                      {toFaDigits(t.months)} ماه{giftText(t) && ` + ${giftText(t)}`}
                    </span>
                    <span className="sm">{t.off ? `${toFaDigits(t.off)}٪ تخفیف` : 'بی تخفیف'}</span>
                    <span className="rw" style={{ gap: 4, justifyContent: 'flex-end' }}>
                      <Order kind="terms" list={terms} i={i} move={move} name={formatPlanText(t.name)} />
                      <button type="button" className="ib ghost" aria-label={`حذف مدت ${formatPlanText(t.name)}`} onClick={() => void remove('terms', t.id, t.name)}>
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

            <PriceTable plans={pricedPlans} terms={terms.filter((t) => !t.hidden)} />
          </>
        )}
      </div>

      {confirmation}
      {editing?.kind === 'plan' && (
        <PlanDialog
          full={visible >= MAX_VISIBLE_PLANS && (!editing.item || !!editing.item.hidden)}
          plan={editing.item}
          discount={Math.max(editing.item?.discount ?? 0, data?.globalDiscount?.off ?? 0)}
          terms={terms.filter((t) => !t.hidden)}
          onClose={() => setEditing(null)}
          onSave={(b) => run((a, t) => a.savePlan(t, editing.item?.id ?? null, b))}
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

function Order({ kind, list, i, move, name }: { kind: CatalogKind; list: Array<{ id: string }>; i: number; move: (k: CatalogKind, l: Array<{ id: string }>, i: number, d: number) => void; name: string }) {
  return (
    <>
      <button type="button" className="ib ghost" aria-label={`${name} یکی جلوتر`} disabled={i === 0} onClick={() => move(kind, list, i, -1)}>
        <Icon name="down" size="s" className="vendor-flip" />
      </button>
      <button type="button" className="ib ghost" aria-label={`${name} یکی عقب‌تر`} disabled={i === list.length - 1} onClick={() => move(kind, list, i, 1)}>
        <Icon name="down" size="s" />
      </button>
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
      <div className="card vendor-ptable-wrap">
        <table className="vendor-ptable">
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
                    <span className="xs mute">ماهی {formatGrouped(perMonthOf(p, t))}</span>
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
      {hint && <span className="xs mute vendor-hint">{hint}</span>}
    </label>
  );
}

function Foot({ error, busy, onClose, label }: { error: string; busy: boolean; onClose: () => void; label: string }) {
  return (
    <>
      {error && (
        <p className="vendor-note bad" role="alert">
          <Icon name="warn" size="s" />
          {error}
        </p>
      )}
      <div className="vendor-dlg-ft">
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

function PlanDialog({ full, plan, discount, terms, onClose, onSave }: { full: boolean; plan: Plan | null; discount: number; terms: Term[]; onClose: () => void; onSave: (b: PlanInput) => Promise<boolean> }) {
  const [name, setName] = useState(plan?.name ?? '');
  const [icon, setIcon] = useState<PlanIcon>(plan?.icon ?? 'auto');
  const [blurb, setBlurb] = useState(plan?.blurb ?? '');
  const [seats, setSeats] = useState(String(plan?.seats ?? 1));
  const [monthly, setMonthly] = useState(plan ? String(plan.monthly) : '');
  const [extra, setExtra] = useState(!!plan?.extra);
  const [extraMonthly, setExtraMonthly] = useState(String(plan?.extra?.monthly ?? ''));
  const [extraMax, setExtraMax] = useState(String(plan?.extra?.max ?? ''));
  const [features, setFeatures] = useState(plan?.features.join('\n') ?? '');
  const [badge, setBadge] = useState(plan?.badge ?? '');
  const [shown, setShown] = useState(!full && !plan?.hidden);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const n = Number(seats);
  const price = Number(monthly);
  const ex = extra ? { monthly: Number(extraMonthly || 0), max: Number(extraMax) } : null;
  const draft: Plan | null = name.trim() && n >= 1 && price >= 1000 ? { id: 'x', name, blurb, seats: n, monthly: price, discount, features: [], ...(ex ? { extra: ex } : {}) } : null;
  const best = bestTerm(terms);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!name.trim()) return setError('نام پلن را بنویسید.');
    if (!(n >= 1 && n <= 500)) return setError('تعداد نفرات باید بین ۱ و ۵۰۰ باشد.');
    if (!(price >= 1000)) return setError('قیمت ماهانه را به تومان بنویسید (دست‌کم ۱٬۰۰۰).');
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
    if (await onSave({ icon, name: name.trim(), blurb: blurb.trim(), seats: n, monthly: price, extra: ex, features: list, badge: badge.trim() || null, hidden: full || !shown })) onClose();
    else setBusy(false);
  };

  return (
    <Dialog title={plan ? `ویرایش پلن «${formatPlanText(plan.name)}»` : 'پلن تازه'} onClose={onClose} wide>
      <form className="vendor-dlg-bd" onSubmit={submit}>
        <div className="vendor-grid2">
          <label className="lbl">
            نام پلن
            <input className="fld" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="مثلاً «دفتر»" />
          </label>
          <label className="lbl">
            برچسب کارت برجسته
            <input className="fld" value={badge} maxLength={30} onChange={(e) => setBadge(e.target.value)} placeholder="خالی = کارت معمولی؛ مثلاً «محبوب‌ترین»" />
          </label>
        </div>
        <fieldset className="vendor-art-picker">
          <legend className="sm sb">آیکون پلن</legend>
          <div className="vendor-art-grid">
            {iconOptions.map((key) => (
              <label key={key}>
                <input type="radio" name="plan-icon" value={key} checked={icon === key} onChange={() => setIcon(key)} />
                <span className="vendor-plan-art"><PlanArt plan={{ name, seats: n, icon: key }} /></span>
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
        <div className="vendor-grid2">
          <Num label="قیمت ماهانه (تومان)" value={monthly} onChange={setMonthly} hint={price ? toman(price) : 'قیمت یک ماه، بی تخفیف'} />
          <Num label="تعداد نفرات" value={seats} onChange={setSeats} max={3} hint="عضوها و دعوت‌های باز دفتر" />
        </div>

        <div className="chk vendor-chk">
          <span className="col sp">
            <span className="sm sb">نفر اضافه هم می‌فروشد</span>
            <span className="xs mute">دفتر می‌تواند بیشتر از نفرات پایه بخرد؛ هر نفر قیمت جدا دارد.</span>
          </span>
          <Switch checked={extra} onChange={setExtra} label="نفر اضافه هم می‌فروشد" />
        </div>
        {extra && (
          <div className="vendor-grid2">
            <Num
              label="قیمت ماهانه هر نفر اضافه (تومان)"
              value={extraMonthly}
              onChange={setExtraMonthly}
              hint={extraMonthly ? toman(Number(extraMonthly)) : undefined}
            />
            <Num label="سقف کل نفرات" value={extraMax} onChange={setExtraMax} max={3} />
          </div>
        )}

        <label className="lbl">
          ویژگی‌های کارت در برنامه و سایت
          <textarea className="fld" rows={4} value={withoutHehHamza(features)} onChange={(e) => setFeatures(e.target.value)} placeholder="هر خط یک ویژگی" />
        </label>

        {full ? (
          <p className="sm mute"><span className="tag">پنهان</span> هر سه جایگاه فروش پر است. برای فروش این پلن ابتدا یکی از پلن‌های فعلی را پنهان کنید.</p>
        ) : (
          <div className="chk vendor-chk">
            <span className="col sp">
              <span className="sm sb">برای فروش نشان داده شود</span>
              <span className="xs mute">خاموش: از سایت و صفحه خرید برنامه می‌رود؛ دفترهایی که دارندش نگهش می‌دارند.</span>
            </span>
            <Switch checked={shown} onChange={setShown} label="برای فروش نشان داده شود" />
          </div>
        )}

        {draft && terms.length > 0 && (
          <div className="vendor-sum">
            <span className="sm mute">مبلغ هر خرید{ex ? ' با نفرات پایه' : ''}</span>
            <span className="vendor-sum-terms">
              {terms.map((t) => (
                <span key={t.id} className="sm">
                  {formatPlanText(t.name)}: <b className="num">{formatGrouped(priceOf(draft, t))}</b>
                  {t === best && t.months > 1 && <span className="xs mute"> (ماهی {formatGrouped(perMonthOf(draft, t))})</span>}
                </span>
              ))}
            </span>
          </div>
        )}
        <Foot error={error} busy={busy} onClose={onClose} label={plan ? 'ذخیره' : 'ساختن پلن'} />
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
      <form className="vendor-dlg-bd" onSubmit={submit}>
        <label className="lbl">
          نام مدت
          <input className="fld" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder="مثلاً «سه‌ماهه»" />
        </label>
        <div className="vendor-grid2">
          <Num label="ماه‌های پولی" value={months} onChange={setMonths} max={2} />
          <Num label="درصد تخفیف" value={off} onChange={setOff} max={2} />
          <Num label="ماه هدیه" value={gift} onChange={setGift} max={2} />
          <Num label="روز هدیه" value={giftDays} onChange={setGiftDays} max={3} />
        </div>
        <div className="chk vendor-chk">
          <span className="col sp">
            <span className="sm sb">برای فروش نشان داده شود</span>
            <span className="xs mute">خاموش: در سایت و صفحه خرید انتخاب‌کردنی نیست.</span>
          </span>
          <Switch checked={shown} onChange={setShown} label="برای فروش نشان داده شود" />
        </div>
        {draft && (
          <div className="vendor-sum">
            <span className="sm mute">
              {toFaDigits(draft.months + draft.gift)} ماه{d ? ' و ' + toFaDigits(d) + ' روز' : ''} اعتبار{plan ? `؛ پلن ${formatPlanText(plan.name)}` : ''}
            </span>
            {plan && (
              <span className="b">
                {toman(priceOf(plan, draft))}، ماهی {formatGrouped(perMonthOf(plan, draft))} ({toFaDigits(effectiveSaving(plan, draft))}٪ تخفیف با احتساب هدیه)
              </span>
            )}
          </div>
        )}
        <Foot error={error} busy={busy} onClose={onClose} label={term ? 'ذخیره' : 'ساختن مدت'} />
      </form>
    </Dialog>
  );
}
