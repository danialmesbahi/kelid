import { useFileOnly } from '../billing/LicenseUi';
import type { FillTickets } from '@kelid/core';
import { writeError } from '../layout/useWrite';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router';
import { Icon, Segmented, Switch, useClientForm, type ClientFormState as FormState, type IconName } from '@kelid/ui';
import {
  bestMatches, formatToman, normalizeForSearch, normalizePhone, toEnDigits, toFaDigits,
  type Client, type ClientDraft, type ClientLocation, type ClientTemperature, type DealType, type PropertyKind,
} from '@kelid/core';
import { useQuery, useStore } from '../data';
import { PageSkeleton } from '../layout/PageSkeleton';
import { useToast } from '../layout/Toasts';
import { useGoBack } from '../layout/useGoBack';
import { FormExit } from '../layout/BackButton';
import { focusInvalid } from '../layout/Steps';
import { LeaveDialog } from '../layout/LeaveDialog';
import { amountText, FieldError, onlyAmount, onlyDigits, phoneDigits, PhoneInput, Req } from '../layout/Field';
import { VoiceFill } from '../voice/VoiceFill';
import { applyDraft } from '../voice/revert';
import { useCanSetPrivate, useMyId, VisibilityPick } from '../layout/Visibility';
import { FormNotFound } from '../layout/FormNotFound';
import { usePrefsContext } from '../App';
import { ClientLocationDialog } from '../map/LocationPick';

// همان کارت‌های فرم فایل، با زبان مشتری: او می‌خرد یا اجاره می‌کند.
const DEALS: Array<{ value: DealType; cls: string; icon: IconName; label: string; hint: string }> = [
  { value: 'sale', cls: '', icon: 'dealSale', label: 'خرید', hint: 'دنبال ملک برای خرید' },
  { value: 'rent', cls: 'r', icon: 'dealRent', label: 'رهن و اجاره', hint: 'ودیعه و اجاره ماهانه' },
  { value: 'full', cls: 'f', icon: 'dealFull', label: 'رهن کامل', hint: 'فقط ودیعه، بی اجاره' },
];

const KINDS: Array<{ value: PropertyKind; label: string; icon: IconName }> = [
  { value: 'apartment', label: 'آپارتمان', icon: 'kindApartment' },
  { value: 'villa', label: 'ویلایی', icon: 'kindVilla' },
  { value: 'shop', label: 'مغازه', icon: 'kindShop' },
  { value: 'office', label: 'دفتر کار', icon: 'kindOffice' },
  { value: 'land', label: 'زمین', icon: 'kindLand' },
];

const TEMPS: Array<{ value: ClientTemperature; label: string }> = [
  { value: 'hot', label: 'جدی و فوری' },
  { value: 'warm', label: 'معمولی' },
  { value: 'cold', label: 'فعلاً دست نگه داشته' },
];

function parseAmount(s: string): number | undefined {
  const n = Number(toEnDigits(s).replace(/[^\d]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}
const numText = (n?: number) => (n === undefined ? '' : String(n));

function toState(c?: Client): FormState {
  return {
    name: c?.name ?? '', phone: phoneDigits(c?.phone ?? ''), deal: c?.need.deal ?? 'sale', kinds: c?.need.kinds ?? ['apartment'], neighborhoods: c?.need.neighborhoods ?? [],
    locations: c?.need.locations ?? [],
    areaMin: numText(c?.need.areaMin), areaMax: numText(c?.need.areaMax), bedroomsMin: numText(c?.need.bedroomsMin),
    budget: amountText(c?.need.budgetMax), rent: amountText(c?.need.rentMax),
    temperature: c?.temperature ?? 'warm', waiting: c?.waitingForNews ?? false, notes: c?.notes ?? '',
    private: c?.private ?? false,
  };
}

/** فقط آنچه در صحبت آمده روی فرم می‌نشیند؛ محله‌های تازه کنار محله‌های قبلی می‌آیند. */
function withDraft(f: FormState, d: ClientDraft): FormState {
  const n = { ...f };
  if (d.name) n.name = d.name;
  if (d.phone) n.phone = phoneDigits(d.phone);
  if (d.deal) n.deal = d.deal;
  if (d.kinds) n.kinds = d.kinds;
  if (d.neighborhoods) {
    const have = new Set(f.neighborhoods.map(normalizeForSearch));
    n.neighborhoods = [...f.neighborhoods, ...d.neighborhoods.filter((x) => !have.has(normalizeForSearch(x)))];
  }
  for (const k of ['areaMin', 'areaMax', 'bedroomsMin'] as const) if (d[k] !== undefined) n[k] = numText(d[k]);
  if (d.budget) n.budget = amountText(d.budget);
  if (d.rent) n.rent = amountText(d.rent);
  if (d.temperature) n.temperature = d.temperature;
  if (d.waiting !== undefined) n.waiting = d.waiting;
  if (d.private !== undefined) n.private = d.private;
  if (d.notes) n.notes = f.notes.trim() && !f.notes.includes(d.notes) ? `${f.notes.trim()}\n${d.notes}` : d.notes;
  return n;
}

const NAME_MSG = 'نام مشتری را بنویسید.';
// همان قاعدهٔ شمارهٔ مالک: اختیاری، ولی اگر نوشته شد ۱۱ رقم و با ۰ (موبایل یا ثابت با کد شهر)
const PHONE_MSG = 'شماره باید ۱۱ رقم باشد و با ۰ شروع شود؛ مثلاً ۰۹۱۲۳۴۵۶۷۸۹.';
const phoneOk = (p: string) => !p.trim() || /^0\d{10}$/.test(normalizePhone(p));

function AmountField({ label, value, onChange, example }: { label: string; value: string; onChange: (v: string) => void; example: string }) {
  const n = parseAmount(value);
  return (
    <label className="lbl">
      {label}
      <input className="fld num" inputMode="numeric" value={value} onChange={(e) => onChange(onlyAmount(e.target.value))} placeholder={`مثلاً ${example}`} style={{ fontSize: 19 }} />
      <span className="hint">{n ? `${formatToman(n)} تومان` : ' '}</span>
    </label>
  );
}

function NeighborhoodTag({ name, onEdit, onRemove }: { name: string; onEdit?: () => void; onRemove: () => void }) {
  return (
    <span className="tag ok client-hood">
      {onEdit ? (
        <button type="button" aria-label={`ویرایش موقعیت ${name} روی نقشه`} onClick={onEdit}>{name}</button>
      ) : <span>{name}</span>}
      <button type="button" className="client-hood-remove" aria-label={`حذف ${name}`} onClick={onRemove}>
        <Icon name="x" size="s" />
      </button>
    </span>
  );
}

function Section({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="col" style={{ border: 0, margin: 0, padding: 0, gap: 14 }}>
      <legend className="t2" style={{ padding: '0 0 14px' }}>{legend}</legend>
      {children}
    </fieldset>
  );
}

const grid = (min: number) => ({ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))`, gap: 14 }) as const;

/** فرم تمام‌صفحهٔ ثبت و ویرایش مشتری. */
function ClientForm({ client, onSaved }: { client?: Client; onSaved: (c: Client, matches: number) => void }) {
  const store = useStore();
  const me = useMyId();
  const canSetPrivate = useCanSetPrivate()(client);
  const basic = useFileOnly();
  const data = useQuery('client-form', async (s) => ({ clients: await s.listClients(), listings: await s.listListings() }));
  const { f, setF, submission, dirty } = useClientForm(client, toState);
  const [hood, setHood] = useState('');
  const { city } = usePrefsContext();
  const [picking, setPicking] = useState<'new' | ClientLocation | null>(null);
  const toast = useToast();
  const locations = f.locations ?? [];
  const [error, setError] = useState('');
  const [nameErr, setNameErr] = useState(false);
  const [phoneErr, setPhoneErr] = useState(false);
  const tickets = useRef<FillTickets>({});
  const saving = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const set = <K extends keyof FormState>(k: K) => (v: FormState[K]) => setF((x) => ({ ...x, [k]: v }));
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !saving.current && currentLocation.pathname !== nextLocation.pathname);

  useEffect(() => {
    if (!dirty || window.kelid) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [dirty]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 's' || e.key === 'س')) {
        e.preventDefault();
        formRef.current?.requestSubmit();
      } else if (e.key === 'Escape' && blocker.state === 'blocked') blocker.reset();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [blocker]);

  const phone = normalizePhone(f.phone);
  const duplicate = phone.length >= 7 ? data?.clients.find((c) => c.id !== client?.id && normalizePhone(c.phone) === phone) : undefined;

  // پیشنهاد محله از فایل‌های خود دفتر؛ آنچه انتخاب شده یا با متن تایپ‌شده جور نیست کنار می‌رود.
  const chosen = new Set([...f.neighborhoods, ...locations.flatMap(p => p.hood ? [p.hood] : [])].map(normalizeForSearch));
  const typed = normalizeForSearch(hood);
  const suggestions = [...new Set((data?.listings ?? []).map((l) => l.neighborhood))]
    .filter((n) => !chosen.has(normalizeForSearch(n)) && (!typed || normalizeForSearch(n).includes(typed)))
    .slice(0, 8);
  const addHood = (name: string) => {
    const v = name.trim();
    if (v && !chosen.has(normalizeForSearch(v))) set('neighborhoods')([...f.neighborhoods, v]);
    setHood('');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving.current) return;
    const { input, edited } = submission();
    if (!input.name || !phoneOk(f.phone)) {
      setError(!input.name ? NAME_MSG : PHONE_MSG);
      if (!input.name) setNameErr(true);
      else setPhoneErr(true);
      requestAnimationFrame(() => focusInvalid(formRef.current));
      return;
    }
    setError('');
    saving.current = true;
    try {
      const meta = Object.keys(tickets.current).length ? { fillTickets: tickets.current } : {};
      const saved = client ? await store.updateClient(client.id, { ...edited, ...meta }) : await store.addClient({ ...input, createdBy: me, ...meta });
      onSaved(saved, basic ? 0 : bestMatches(data?.listings ?? [], saved.need).length);
    } catch (err) {
      saving.current = false;
      setError(writeError(err));
    }
  };

  const toggleKind = (k: PropertyKind, on: boolean) => set('kinds')(on ? [...f.kinds, k] : f.kinds.filter((x) => x !== k));

  return (
    <div className="lf-page">
      <form ref={formRef} onSubmit={submit} noValidate className="col lf-card">
        <header className="top lf-top">
          <FormExit fallback={client ? `/clients?c=${client.id}` : '/clients'} />
          <span className="b lf-title">{client ? `ویرایش ${client.name}` : 'مشتری جدید'}</span>
        </header>
        {blocker.state === 'blocked' && <LeaveDialog onStay={() => blocker.reset()} onLeave={() => blocker.proceed()} />}

        <div className="col enter" style={{ width: '100%', maxWidth: 760, margin: '0 auto', padding: '28px 20px 40px', gap: 36, flex: 1 }}>
          {!client && (
            <VoiceFill tickets={tickets}
              form="client"
              onDraft={(d, prev) => {
                if (d.name && nameErr) {
                  setNameErr(false);
                  setError('');
                }
                // برگرداندن و اصلاح فقط آنچه پیش‌نویس پر کرده را عوض می‌کند؛ چیزی که کاربر دستی نوشته می‌ماند.
                return prev ? prev.replace(d) : applyDraft(setF, withDraft, d, ['notes']);
              }}
            />
          )}
          <Section legend="۱. چه کسی است؟">
            <div style={grid(220)}>
              <label className="lbl">
                <span>نام<Req /></span>
                <input
                  className="fld"
                  value={f.name}
                  onChange={(e) => {
                    set('name')(e.target.value);
                    if (nameErr) {
                      setNameErr(false);
                      setError('');
                    }
                  }}
                  placeholder="مثلاً آقای کریمی"
                  aria-required="true"
                  aria-invalid={nameErr}
                  aria-describedby={nameErr ? 'err-name' : undefined}
                />
                <FieldError id="err-name" text={nameErr ? NAME_MSG : undefined} />
              </label>
              <label className="lbl">
                شماره تماس
                <PhoneInput
                  value={f.phone}
                  onChange={(d) => {
                    set('phone')(d);
                    // خطا همین که شماره درست شد برود، نه با دکمهٔ ذخیره
                    if (phoneErr && phoneOk(d)) {
                      setPhoneErr(false);
                      setError('');
                    }
                  }}
                  aria-invalid={phoneErr}
                  aria-describedby={phoneErr ? 'err-phone' : undefined}
                />
                <FieldError id="err-phone" text={phoneErr ? PHONE_MSG : undefined} />
              </label>
            </div>
            {duplicate && (
              <div role="alert" className="rw sm" style={{ gap: 10, flexWrap: 'wrap', padding: '10px 14px', borderRadius: 12, background: 'var(--warn-tint)', color: 'var(--warn)' }}>
                <Icon name="warn" size="s" />
                <span className="sp sb">این شماره برای «{duplicate.name}» ثبت شده است.</span>
                <Link viewTransition className="lnk" to={`/clients?c=${duplicate.id}`}>باز کردن پرونده او</Link>
              </div>
            )}
          </Section>

          <Section legend="۲. دنبال چه می‌گردد؟">
            <div className="dealpick">
              {DEALS.map((d) => (
                <button key={d.value} type="button" aria-pressed={f.deal === d.value} onClick={() => set('deal')(d.value)} className={`dealopt ${d.cls}`}>
                  <span className="dealopt-ic"><Icon name={d.icon} size="l" /></span>
                  <span className="col" style={{ gap: 2, minWidth: 0 }}>
                    <span className="b" style={{ fontSize: 16 }}>{d.label}</span>
                    <span className="xs mute">{d.hint}</span>
                  </span>
                  {f.deal === d.value && <span className="dealopt-ok pop-in" aria-hidden="true"><Icon name="check" size="s" thick /></span>}
                </button>
              ))}
            </div>
            <span className="sb sm" style={{ color: 'var(--ink2)' }}>نوع ملک <span className="hint">هیچ‌کدام = فرقی ندارد</span></span>
            <div className="kindpick">
              {KINDS.map((k) => (
                <label key={k.value} className="kindopt">
                  <input type="checkbox" checked={f.kinds.includes(k.value)} onChange={(e) => toggleKind(k.value, e.target.checked)} />
                  <span className="kindopt-ok" aria-hidden="true"><Icon name="check" size="s" thick /></span>
                  <span className="kindopt-ic"><Icon name={k.icon} /></span>
                  {k.label}
                </label>
              ))}
            </div>
          </Section>

          <Section legend="۳. کجا؟">
            {(f.neighborhoods.length > 0 || locations.length > 0) && (
              <div className="rw" style={{ gap: 8, flexWrap: 'wrap' }} aria-label="محله‌های انتخاب‌شده">
                {f.neighborhoods.map((n) => (
                  <NeighborhoodTag key={`name-${n}`} name={n}
                    onRemove={() => set('neighborhoods')(f.neighborhoods.filter((x) => x !== n))} />
                ))}
                {locations.map((point, i) => (
                  <NeighborhoodTag key={`pin-${point.lat},${point.lng}`}
                    name={point.hood?.trim() || `موقعیت ${toFaDigits(i + 1)}`}
                    onEdit={() => setPicking(point)}
                    onRemove={() => set('locations')(locations.filter((_, j) => j !== i))} />
                ))}
              </div>
            )}
            <div className="rw" style={{ gap: 8 }}>
              <input className="fld" value={hood} onChange={(e) => setHood(e.target.value)} placeholder={chosen.size ? 'محله دیگر' : 'نام محله؛ اگر فرقی ندارد خالی بگذارید'} aria-label="افزودن محله"
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addHood(hood); } }} style={{ flex: 1 }} />
              <button type="button" className="btn btn-s" onClick={() => addHood(hood)} disabled={!hood.trim()}><Icon name="plus" size="s" />افزودن</button>
            </div>
            {suggestions.length > 0 && (
              <div className="rw" style={{ gap: 6, flexWrap: 'wrap' }}>
                <span className="xs mute">از فایل‌های شما:</span>
                {suggestions.map((n) => (
                  <button key={n} type="button" className="tag" onClick={() => addHood(n)} style={{ border: 0 }}><Icon name="plus" size="s" />{n}</button>
                ))}
              </div>
            )}
            <button type="button" className="btn btn-s" disabled={locations.length >= 200} onClick={() => setPicking('new')}>
              <Icon name="pin" />افزودن موقعیت جدید
            </button>
            {picking !== null && <ClientLocationDialog
              city={city} deal={f.deal} hood={hood.trim() || f.neighborhoods[0] || ''}
              value={picking === 'new' ? undefined : picking}
              onClose={() => setPicking(null)}
              onPick={(point) => {
                const next = [...locations];
                const index = picking === 'new' ? next.length : next.findIndex(p => p.lat === picking.lat && p.lng === picking.lng);
                if (index < 0) toast('این موقعیت قبلا حذف شده است.');
                else if (next.some((p, i) => i !== index && p.lat === point.lat && p.lng === point.lng)) toast('این موقعیت قبلا اضافه شده است.');
                else {
                  next[index] = point;
                  set('locations')(next);
                }
                setPicking(null);
              }}
            />}
          </Section>

          <Section legend="۴. اندازه">
            <div style={grid(140)}>
              <label className="lbl">متراژ از<input className="fld num" inputMode="numeric" value={f.areaMin} onChange={(e) => set('areaMin')(onlyDigits(e.target.value, 6))} /></label>
              <label className="lbl">متراژ تا<input className="fld num" inputMode="numeric" value={f.areaMax} onChange={(e) => set('areaMax')(onlyDigits(e.target.value, 6))} /></label>
              <label className="lbl">حداقل خواب<input className="fld num" inputMode="numeric" value={f.bedroomsMin} onChange={(e) => set('bedroomsMin')(onlyDigits(e.target.value, 2))} /></label>
            </div>
          </Section>

          <Section legend="۵. بودجه">
            {f.deal === 'sale' && <AmountField label="حداکثر قیمت (تومان)" value={f.budget} onChange={set('budget')} example="8,500,000,000" />}
            {f.deal === 'rent' && (
              <div style={grid(220)}>
                <AmountField label="حداکثر ودیعه (تومان)" value={f.budget} onChange={set('budget')} example="500,000,000" />
                <AmountField label="حداکثر اجاره ماهانه (تومان)" value={f.rent} onChange={set('rent')} example="25,000,000" />
              </div>
            )}
            {f.deal === 'full' && <AmountField label="حداکثر مبلغ رهن (تومان)" value={f.budget} onChange={set('budget')} example="2,000,000,000" />}
          </Section>

          <Section legend="۶. پیگیری">
            <div className="rw" style={{ gap: 12, flexWrap: 'wrap' }}>
              <span className="sb sm" style={{ color: 'var(--ink2)' }}>چقدر جدی است؟</span>
              <Segmented<ClientTemperature> label="جدیت مشتری" value={f.temperature} onChange={set('temperature')} options={TEMPS} />
            </div>
            <div className="rw" style={{ gap: 12 }}>
              <Switch checked={f.waiting} onChange={set('waiting')} label="منتظر خبر از شماست" />
              <span className="sm">منتظر خبر از شماست <span className="hint">بالای فهرست مشتری‌ها می‌آید</span></span>
            </div>
            <label className="lbl">
              یادداشت <span className="hint">فقط برای دفتر</span>
              <textarea className="fld" rows={3} value={f.notes} onChange={(e) => set('notes')(e.target.value)} style={{ lineHeight: 1.9 }} />
            </label>
          </Section>

          {canSetPrivate && (
            <Section legend="۷. چه کسی ببیند؟">
              <VisibilityPick label="چه کسی این مشتری را ببیند" value={f.private} onChange={set('private')} />
            </Section>
          )}
        </div>

        {/* مثل فرم فایل: دکمهٔ ثبت همیشه پایین فرم و زیر دست است. */}
        <footer className="lf-foot">
          <div className="lf-foot-in">
            {error ? <span role="alert" className="tag bad">{error}</span> : <span className="xs mute lf-kbd"><span className="req" style={{ marginInlineStart: 0 }}>*</span> ضروری · ذخیره سریع: Ctrl+S</span>}
            <span className="sp" />
            <button type="submit" className="btn btn-p btn-lg lf-save"><Icon name="check" size="s" thick />{client ? 'ذخیره تغییرات' : 'ثبت مشتری'}</button>
          </div>
        </footer>
      </form>
    </div>
  );
}

export function NewClientPage() {
  const navigate = useNavigate();
  const toast = useToast();
  return (
    <ClientForm
      onSaved={(c, matches) => {
        navigate(`/clients?c=${c.id}`, { replace: true, viewTransition: true });
        toast(matches ? `${c.name} ثبت شد · ${toFaDigits(matches)} فایل مناسب پیدا شد` : `${c.name} ثبت شد`);
      }}
    />
  );
}

export function EditClientPage() {
  const { id = '' } = useParams();
  const goBack = useGoBack();
  const toast = useToast();
  const data = useQuery(`client-edit:${id}`, async (s) => ({ c: await s.getClient(id) }));
  if (!data) return <PageSkeleton kind="form" />;
  if (!data.c) {
    return (
      <FormNotFound title="این مشتری پیدا نشد" text="شاید حذف شده باشد." to="/clients" label="مشتری‌ها" />
    );
  }
  return (
    <ClientForm
      key={data.c.id}
      client={data.c}
      onSaved={(c) => {
        // ویرایش از پروندهٔ همین مشتری باز می‌شود؛ برگشت به همان.
        goBack(`/clients?c=${c.id}`);
        toast(`تغییرات ${c.name} ذخیره شد`);
      }}
    />
  );
}
