import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useBlocker } from 'react-router';
import { useGoBack } from '../layout/useGoBack';
import { focusInvalid, StepBar, StepNav, useSteps } from '../layout/Steps';
import { LeaveDialog } from '../layout/LeaveDialog';
import { amountText, FieldError, onlyAmount, onlyDecimal, onlyDigits, phoneDigits, PhoneInput, Req } from '../layout/Field';
import { useMember } from '../auth/AuthContext';
import { usePrefsContext } from '../App';
import { useCanSetPrivate, VisibilityPick } from '../layout/Visibility';
import { PlaceFields } from '../places/PlaceFields';
import { CheckBox, Icon, Segmented, type IconName } from '@kelid/ui';
import { DEFAULT_RENT_RATE, fullDepositOf, MAX_RENT_RATE, rateFromOffer, rentForDeposit, buildingAge, buildingAgeLabel, dealLabel, featuresFor, hasBedrooms, hasSpec, formatToman, pricePerMeter, toEnDigits, toFaDigits, KIND_FEATURES, type DealType, type GeoPoint, type Listing, type ListingDraft, type ListingStatus, type NewListing, type PropertyKind } from '@kelid/core';
import { VoiceFill } from '../voice/VoiceFill';
import { applyDraft } from '../voice/revert';
import { PhotoPick } from '../photos/PhotoPick';
import { PhotoGallery } from '../photos/Gallery';
import { LocationPick } from '../map/LocationPick';

/** همهٔ فیلدهای فرم؛ کاور و تعداد عکس جدا مدیریت می‌شوند. */
export type ListingFields = Omit<NewListing, 'cover' | 'photoCount'>;

// همان فهرستی که پر کردن با صدا می‌شناسد، تا امکان گفته‌شده همین‌جا تیک بخورد.

/** نوع معامله با نشانهٔ خودش؛ رنگ هر کارت همان رنگ پلاک است. */
const DEALS: Array<{ value: DealType; cls: string; icon: IconName; hint: string }> = [
  { value: 'sale', cls: '', icon: 'dealSale', hint: 'انتقال سند به خریدار' },
  { value: 'rent', cls: 'r', icon: 'dealRent', hint: 'ودیعه و اجاره ماهانه' },
  { value: 'full', cls: 'f', icon: 'dealFull', hint: 'فقط ودیعه، بی اجاره' },
];

const KINDS: Array<{ value: PropertyKind; label: string }> = [
  { value: 'apartment', label: 'آپارتمان' },
  { value: 'villa', label: 'ویلایی' },
  { value: 'shop', label: 'مغازه' },
  { value: 'office', label: 'دفتر کار' },
  { value: 'land', label: 'زمین' },
];

/** وضعیت‌هایی که مشاور دستی عوض می‌کند؛ «بایگانی» دکمهٔ جدا دارد. */
export function statusOptions(deal: DealType, current?: ListingStatus): Array<{ value: ListingStatus; label: string }> {
  return [
    { value: 'active', label: 'موجود' },
    { value: 'reserved', label: 'رزرو' },
    ...(current === 'negotiating' ? [{ value: 'negotiating' as const, label: 'در مذاکره' }] : []),
    { value: 'closed', label: deal === 'sale' ? 'فروخته شد' : 'اجاره رفت' },
  ];
}

/** «۲۸٬۰۰۰٬۰۰۰٬۰۰۰» یا «28000000000» → عدد */
function parseAmount(s: string): number | undefined {
  const n = Number(toEnDigits(s).replace(/[^\d]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function parseNum(s: string): number | undefined {
  const digits = toEnDigits(s).replace(/[^\d]/g, '');
  return digits ? Number(digits) : undefined;
}

/** متراژ اعشار دارد («85.5»)؛ نقطهٔ تنها در آخر («85.») هم همان ۸۵ است. */
function parseDecimal(s: string): number | undefined {
  const n = Number(toEnDigits(s).replace(/[٫/,،]/g, '.').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined;
}

const numText = (n?: number) => (n === undefined ? '' : String(n));

type FormState = {
  deal: DealType; kind: PropertyKind; status: ListingStatus;
  city: string; neighborhood: string; street: string; address: string; location?: GeoPoint;
  area: string; bedrooms: string; floor: string; floorsTotal: string; unit: string; yearBuilt: string;
  features: string[]; total: string; deposit: string; rent: string; negotiable: boolean; convert: boolean; altDeposit: string; altRent: string;
  /** نرخ ذخیره‌شدهٔ فایل؛ تا وقتی حالت دوم دست نخورده همین می‌ماند (حالت دوم فقط نمونه‌ای از روی آن است) */
  keptRate?: number;
  description: string; ownerName: string; ownerPhone: string; ownerBestTime: string; private: boolean;
};

/** officeCity: شهر پیش‌فرض فایل تازه و فایل‌های قدیمی که شهر ندارند. */
function toState(l: Listing | undefined, officeCity: string): FormState {
  return {
    deal: l?.deal ?? 'sale', kind: l?.kind ?? 'apartment', status: l?.status ?? 'active',
    city: l?.city ?? officeCity, neighborhood: l?.neighborhood ?? '', street: l?.street ?? '', address: l?.address ?? '', location: l?.location,
    // خواب ۰ یعنی «ننوشته»؛ مثل فرم تازه خالی می‌ماند
    area: numText(l?.area), bedrooms: l?.bedrooms ? String(l.bedrooms) : '', floor: numText(l?.floor), floorsTotal: numText(l?.floorsTotal), unit: numText(l?.unit), yearBuilt: numText(l?.yearBuilt),
    features: l?.features ?? [],
    total: amountText(l?.price.total), deposit: amountText(l?.price.deposit), rent: amountText(l?.price.monthlyRent), negotiable: l?.negotiable ?? false,
    convert: !!l?.convertRate, altDeposit: '', altRent: '', keptRate: l?.convertRate,
    description: l?.description ?? '', ownerName: l?.owner.name === '—' ? '' : l?.owner.name ?? '', ownerPhone: phoneDigits(l?.owner.phone ?? ''), ownerBestTime: l?.owner.bestTime ?? '',
    private: l?.private ?? false,
  };
}

/** فقط آنچه در صحبت آمده روی فرم می‌نشیند؛ توضیح تازه به توضیح قبلی اضافه می‌شود. */
function withDraft(f: FormState, d: ListingDraft): FormState {
  const n = { ...f };
  if (d.deal) n.deal = d.deal;
  if (d.kind) n.kind = d.kind;
  for (const k of ['neighborhood', 'street', 'address', 'ownerName', 'ownerBestTime'] as const) if (d[k]) n[k] = d[k];
  for (const k of ['area', 'bedrooms', 'floor', 'floorsTotal', 'unit', 'yearBuilt'] as const) if (d[k] !== undefined) n[k] = numText(d[k]);
  // فهرست امکانات فقط همان امکانات ثابت فرم است؛ امکانی که در صحبت آمد و در فهرست نیست به توضیحات می‌رود.
  const extra: string[] = [];
  const list = KIND_FEATURES[n.kind];
  for (const x of d.features ?? []) {
    if (!list.includes(x)) extra.push(x);
    else if (!n.features.includes(x)) n.features = [...n.features, x];
  }
  if (d.total) n.total = amountText(d.total);
  if (d.deposit) n.deposit = amountText(d.deposit);
  // فقط رهن گفته شد و فرم روی فروش بود: رهن کامل است، وگرنه مبلغ در فرم دیده نمی‌شود.
  if (!d.deal && d.deposit && !d.rent && n.deal === 'sale') n.deal = 'full';
  if (d.rent) n.rent = amountText(d.rent);
  if (d.negotiable !== undefined) n.negotiable = d.negotiable;
  if (d.ownerPhone) n.ownerPhone = phoneDigits(d.ownerPhone);
  if (d.status) n.status = d.status;
  if (d.private !== undefined) n.private = d.private;
  const more = [d.description, extra.length ? `امکانات دیگر: ${extra.join('، ')}` : ''].filter((x): x is string => !!x && !f.description.includes(x));
  if (more.length) n.description = [f.description.trim(), ...more].filter(Boolean).join('\n');
  return n;
}

const only = (f: FormState, spec: Parameters<typeof hasSpec>[1], v: string) => (hasSpec(f.kind, spec) ? parseNum(v) : undefined);

type Required = 'neighborhood' | 'area' | 'ownerPhone';
type Part = 'photos' | 'deal' | 'where' | 'specs' | 'price' | 'desc' | 'owner' | 'who';
/** هر فیلد ضروری در کدام مرحلهٔ گوشی است. */
const REQ_PART: Record<Required, Part> = { neighborhood: 'where', area: 'specs', ownerPhone: 'owner' };
const REQ_MSG = 'فیلدهای ستاره‌دار را پر کنید.';
const PHONE_MSG = 'شماره مالک باید ۱۱ رقم باشد و با ۰ شروع شود؛ مثلاً ۰۹۱۲۳۴۵۶۷۸۹.';
const PHONE_FOOT = 'شماره مالک درست نیست.';

/** فیلدهای ضروری که خالی مانده‌اند، با پیامی که می‌گوید چه بنویسند. */
function missing(f: FormState): Partial<Record<Required, string>> {
  const out: Partial<Record<Required, string>> = {};
  if (!f.neighborhood.trim()) out.neighborhood = 'محله ملک را بنویسید.';
  if (!parseDecimal(f.area)) out.area = 'متراژ را بنویسید.';
  // شمارهٔ مالک اختیاری است؛ ولی اگر نوشته شد باید درست باشد (موبایل یا ثابت با کد شهر: ۱۱ رقم، با ۰)
  if (f.ownerPhone && !/^0\d{10}$/.test(toEnDigits(f.ownerPhone))) out.ownerPhone = PHONE_MSG;
  return out;
}

/** keep: امکاناتی که فایل از قبل با همین نوع ملک داشت. */
function toFields(f: FormState, keep: readonly string[] = []): ListingFields | string {
  const area = parseDecimal(f.area);
  if (!f.neighborhood.trim() || !area) return 'محله و متراژ را بنویسید.';
  // کلیدهای undefined عمداً نوشته می‌شوند تا با عوض شدن نوع معامله، قیمت قبلی پاک شود.
  const price: Listing['price'] =
    f.deal === 'sale' ? { total: parseAmount(f.total), deposit: undefined, monthlyRent: undefined }
    : f.deal === 'rent' ? { total: undefined, deposit: parseAmount(f.deposit), monthlyRent: parseAmount(f.rent) }
    : { total: undefined, deposit: parseAmount(f.deposit), monthlyRent: undefined };
  // فایل فروشی تبدیل ندارد؛ با عوض شدن نوع معامله نرخ هم پاک می‌شود.
  const convertRate = f.deal === 'full' && f.convert ? offerRate(f) : undefined;
  if (f.deal === 'full' && f.convert && (!convertRate || convertRate > MAX_RENT_RATE)) return 'برای تبدیل، نرخ یا حالت دیگر رهن و اجاره را درست بنویسید.';
  return {
    deal: f.deal, kind: f.kind, status: f.status,
    city: f.city.trim() || undefined, neighborhood: f.neighborhood.trim(), street: f.street.trim(), address: f.address.trim() || undefined, location: f.location,
    // مشخصاتی که این نوع ملک ندارد (مثلاً طبقهٔ زمین) با عوض شدن نوع پاک می‌شوند.
    area, bedrooms: hasBedrooms(f) ? (parseNum(f.bedrooms) ?? 0) : 0,
    floor: only(f, 'floor', f.floor), floorsTotal: only(f, 'floorsTotal', f.floorsTotal), unit: only(f, 'unit', f.unit), yearBuilt: only(f, 'yearBuilt', f.yearBuilt),
    features: featuresFor(f.kind, f.features, keep), price, convertRate, negotiable: f.negotiable, description: f.description.trim() || undefined,
    owner: { name: f.ownerName.trim() || '—', phone: toEnDigits(f.ownerPhone).trim(), bestTime: f.ownerBestTime.trim() || undefined },
    private: f.private,
  };
}

/** فقط چیزهایی که کاربر در همین فرم عوض کرده؛ تا تغییر هم‌زمان (مثلاً وضعیت از صفحهٔ فایل) با دادهٔ کهنهٔ فرم برنگردد. */
function editedFields(start: ListingFields | string, next: ListingFields): Partial<ListingFields> {
  if (typeof start === 'string') return next;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(next) as Array<keyof ListingFields>) {
    if (JSON.stringify(start[k]) !== JSON.stringify(next[k])) out[k] = next[k];
  }
  return out as Partial<ListingFields>;
}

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

/** قیمت هر متر از قیمت کل و متراژ؛ فقط نمایش است و دستی عوض نمی‌شود. */
function PerMeterField({ total, area }: { total: string; area: string }) {
  const t = parseAmount(total);
  const a = parseDecimal(area);
  const n = t && a ? pricePerMeter(t, a) : undefined;
  return (
    <label className="lbl">
      <span>قیمت هر متر (تومان) <span className="hint">خودکار</span></span>
      <input className="fld num fld-auto" readOnly tabIndex={-1} value={amountText(n)} placeholder="از قیمت کل و متراژ" style={{ fontSize: 19 }} />
      <span className="hint">{n ? `${formatToman(n)} تومان` : ' '}</span>
    </label>
  );
}

/** نرخ تبدیل از حالت دومی که صاحب‌خانه گفته؛ فایل رهن کامل اجاره ندارد. */
function offerRate(f: FormState): number | undefined {
  if (f.keptRate) return f.keptRate;
  // خانهٔ خالی یعنی صفر (مثلاً «یا ۲ میلیارد رهن کامل»)؛ صفر در این فیلدها نوشته نمی‌شود
  if (!f.altDeposit && !f.altRent) return undefined;
  const deposit = parseAmount(f.deposit) ?? 0;
  const altDeposit = parseNum(f.altDeposit) ?? 0;
  const altRent = parseNum(f.altRent) ?? 0;
  return rateFromOffer(deposit, f.deal === 'rent' ? (parseAmount(f.rent) ?? 0) : 0, altDeposit, altRent);
}

/** فایل قابل تبدیلِ ذخیره‌شده: یک حالت نمونه از روی نرخش (نصف رهن، با اجارهٔ معادل؛ بی‌ودیعه = رهن کامل). */
function altOffer(f: FormState, rate: number): { altDeposit: string; altRent: string } {
  const deposit = parseAmount(f.deposit) ?? 0;
  const rent = f.deal === 'rent' ? (parseAmount(f.rent) ?? 0) : 0;
  if (!deposit) return { altDeposit: rent ? amountText(Math.round(fullDepositOf(0, rent, rate))) : '', altRent: '' };
  const round = Math.round(deposit / 2 / 100_000_000) * 100_000_000;
  const altDeposit = round > 0 && round < deposit ? round : Math.round(deposit / 2);
  return { altDeposit: amountText(altDeposit), altRent: amountText(Math.round(rent + rentForDeposit(deposit - altDeposit, rate))) };
}

/**
 * نرخ تبدیل همین فایل («اجاره صدی چند») و حالت دوم قیمت، همان‌طور که صاحب‌خانه می‌گوید؛ هر کدام عوض شود دیگری از رویش حساب می‌شود.
 * نرخ تنظیمات دفتر فقط پیش‌فرض است.
 */
function ConvertField({ f, officeRate, onChange }: { f: FormState; officeRate: number; onChange: (p: Partial<FormState>) => void }) {
  const rate = offerRate(f);
  // با نرخ ذخیره‌شده، نمونه از روی قیمت فعلی ساخته می‌شود؛ نوشتن در آن نرخ را از حالت دوم می‌گیرد
  const alt = f.keptRate ? altOffer(f, f.keptRate) : { altDeposit: f.altDeposit, altRent: f.altRent };
  const edit = (k: 'altDeposit' | 'altRent') => (v: string) => onChange({ ...alt, [k]: v, keptRate: undefined });
  // نوشتن نرخ، حالت دوم را از روی نرخ تازه می‌سازد
  const editRate = (v: string) => onChange({ keptRate: parseAmount(v), altDeposit: '', altRent: '' });
  const filled = !!alt.altDeposit || !!alt.altRent;
  const valid = !!rate && rate <= MAX_RENT_RATE;
  return (
    <div className="col" style={{ gap: 14 }}>
      <label className="lbl" style={{ maxWidth: 360 }}>
        اجاره هر ۱۰۰ میلیون رهن (تومان)
        <input className="fld num" inputMode="numeric" value={amountText(rate)} onChange={(e) => editRate(onlyAmount(e.target.value))} placeholder="مثلاً 3,000,000" style={{ fontSize: 19 }} aria-describedby="file-rate" />
        <span id="file-rate" className="hint">
          {valid
            ? `${formatToman(rate)} تومان در ماه (${toFaDigits(Math.round((rate / 1_000_000) * 100) / 100)}٪)${rate === officeRate ? '؛ همان نرخ تنظیمات دفتر' : '؛ فقط برای همین فایل'}`
            : rate ? 'این نرخ زیادی بالاست.' : 'نرخ همین فایل؛ پیش‌فرضش نرخ تنظیمات دفتر است.'}
        </span>
      </label>
      <div className="col" style={{ gap: 6 }}>
        <span className="sb">یعنی این قیمت هم قبول است:</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
          <AmountField label="رهن (تومان)" value={alt.altDeposit} onChange={edit('altDeposit')} example="1,000,000,000" />
          <AmountField label="اجاره ماهانه (تومان)" value={alt.altRent} onChange={edit('altRent')} example="30,000,000" />
        </div>
        <span className="hint">
          {valid
            ? 'اگر صاحب‌خانه حالت دیگری گفته، همین‌جا بنویسید؛ نرخ بالا خودکار حساب می‌شود.'
            : filled ? 'رهن کمتر باید با اجاره بیشتر باشد (یا برعکس).' : 'حالت دیگری که صاحب‌خانه قبول دارد؛ مثلاً ۱ میلیارد رهن و ۳۰ میلیون اجاره. خانه خالی یعنی صفر.'}
        </span>
      </div>
    </div>
  );
}

function Section({ legend, children, boxed }: { legend: string; children: ReactNode; boxed?: boolean }) {
  return (
    <fieldset className="col" style={boxed ? { margin: 0, padding: 18, gap: 14, borderRadius: 18, background: 'var(--paper2)', border: '1px solid var(--line)' } : { border: 0, margin: 0, padding: 0, gap: 14 }}>
      <legend className="t2" style={{ padding: boxed ? '0 6px' : '0 0 14px' }}>{legend}</legend>
      {children}
    </fieldset>
  );
}

const grid = (min: number) => ({ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))`, gap: 14 }) as const;

/**
 * فرم مشترک ثبت و ویرایش فایل. اگر چیزی عوض شده و کاربر بی‌ذخیره بیرون برود، یک بار می‌پرسد.
 */
export function ListingForm({ listing, title, submitLabel, cancelTo, showStatus, onSubmit }: {
  listing?: Listing; title: string; submitLabel: string; cancelTo: string; showStatus?: boolean;
  /** `edited` فقط فیلدهای عوض‌شده نسبت به فایلی است که فرم با آن باز شد؛ ویرایش باید همین را بفرستد. */
  /** photos: عکس‌های اختیاری فایل تازه؛ در ویرایش عکس‌ها همان‌جا در گالری ذخیره می‌شوند. */
  onSubmit: (fields: ListingFields, edited: Partial<ListingFields>, photos: File[]) => Promise<void>;
}) {
  const { rentRate, city: officeCity } = usePrefsContext();
  const [f, setF] = useState(() => toState(listing, officeCity));
  // با زدن «قابل تبدیل»، رهن و اجاره با نرخ تنظیمات دفتر پر می‌شود؛ نرخ ذخیره‌شدهٔ خود فایل یا حالتی که نوشته‌اند می‌ماند
  const setConvert = (convert: boolean) =>
    setF((x) => ({ ...x, convert, keptRate: x.keptRate ?? (convert && !x.altDeposit && !x.altRent ? rentRate || DEFAULT_RENT_RATE : undefined) }));
  // مشاورِ بی‌اجازه شمارهٔ مالکِ فایل ثبت‌شده را ندارد که ببیند یا عوض کند؛ در فایل تازه می‌نویسدش.
  const { ownerPhones } = useMember();
  const phoneLocked = !ownerPhones && !!listing;
  const canSetPrivate = useCanSetPrivate()(listing);
  // امکاناتی که فایل با نوع فعلی‌اش داشت، با عوض کردن نوع و برگشتن گم نمی‌شوند.
  const keep = listing && listing.kind === f.kind ? listing.features : [];
  const [start] = useState(() => toFields(toState(listing, officeCity), listing?.features));
  const [initial] = useState(() => JSON.stringify(toState(listing, officeCity)));
  const [error, setError] = useState('');
  const [errs, setErrs] = useState<Partial<Record<Required, string>>>({});
  // همهٔ فیلدهای ضروری که پر شد، پیام پایین فرم هم می‌رود
  useEffect(() => {
    if (!Object.keys(errs).length) setError((x) => (x === REQ_MSG || x === PHONE_FOOT ? '' : x));
  }, [errs]);
  const [custom, setCustom] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const saving = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const goBack = useGoBack();
  const set = <K extends keyof FormState>(k: K) => (v: FormState[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    // با نوشتن در فیلد، پیام خطای همان فیلد می‌رود
    if (k in errs) setErrs((e) => { const n = { ...e }; delete n[k as Required]; return n; });
  };
  const dirty = JSON.stringify(f) !== initial || photos.length > 0;

  // گوشی: هر بخش فرم یک مرحله است، نه یک صفحهٔ بلند.
  const parts: Array<{ key: Part; title: string }> = [
    { key: 'photos', title: 'عکس' },
    { key: 'deal', title: 'نوع' },
    { key: 'where', title: 'کجا' },
    { key: 'specs', title: 'مشخصات' },
    { key: 'price', title: 'قیمت' },
    { key: 'desc', title: 'توضیحات' },
    { key: 'owner', title: 'مالک' },
    ...(canSetPrivate ? [{ key: 'who' as const, title: 'چه کسی ببیند' }] : []),
  ];
  const steps = useSteps(parts.length);
  const show = (k: Part) => !steps.on || parts[steps.at]?.key === k;
  const stepOf = (k: Required) => parts.findIndex((p) => p.key === REQ_PART[k]);
  // بعد از برگشتن به مرحله‌ای که فیلد خطادار دارد
  const focusAfter = useRef(false);
  useEffect(() => {
    if (!focusAfter.current) return;
    focusAfter.current = false;
    requestAnimationFrame(() => focusInvalid(formRef.current));
  }, [steps.at]);
  /** «بعدی» فقط وقتی جلو می‌رود که فیلدهای ضروری همین مرحله درست باشد. */
  const nextStep = () => {
    const miss = missing(f);
    const here = (Object.keys(miss) as Required[]).filter((k) => stepOf(k) === steps.at);
    if (here.length) {
      setErrs(Object.fromEntries(here.map((k) => [k, miss[k]])));
      requestAnimationFrame(() => focusInvalid(formRef.current));
      return;
    }
    steps.next();
  };

  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !saving.current && currentLocation.pathname !== nextLocation.pathname);

  // بستن یا تازه کردن تب در وب؛ در ویندوز پنجره بی‌صدا بسته نمی‌شود، پس آنجا لازم نیست.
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

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    // دوبار کلیک یا نگه داشتن Ctrl+S نباید دو فایل بسازد
    if (saving.current) return;
    // Enter در مرحله‌ای جز آخر = «بعدی»، نه ثبت
    if (steps.on && !steps.last) return nextStep();
    const miss = missing(f);
    if (Object.keys(miss).length) {
      setErrs(miss);
      setError(miss.neighborhood || miss.area ? REQ_MSG : PHONE_FOOT);
      // اولین فیلد خالی دیده و آمادهٔ نوشتن شود؛ روی گوشی اول به مرحلهٔ همان فیلد برمی‌گردیم
      const target = Math.min(...(Object.keys(miss) as Required[]).map(stepOf));
      if (steps.on && target !== steps.at) {
        focusAfter.current = true;
        steps.go(target);
      } else requestAnimationFrame(() => focusInvalid(formRef.current));
      return;
    }
    const fields = toFields(f, keep);
    if (typeof fields === 'string') {
      setError(fields);
      return;
    }
    setError('');
    saving.current = true;
    try {
      await onSubmit(fields, editedFields(start, fields), photos);
    } catch (err) {
      saving.current = false;
      setError(err instanceof Error ? err.message : 'ذخیره نشد؛ دوباره امتحان کنید.');
    }
  };

  // عکس‌ها (زیر دستیار) اولین بخش شماره‌دارند؛ شمارهٔ بقیهٔ بخش‌ها یکی جلو می‌رود.
  const no = (i: number) => toFaDigits(i + 1);
  const yb = parseNum(f.yearBuilt);
  const age = yb ? buildingAge(yb) : undefined;
  const kindFeatures = KIND_FEATURES[f.kind];
  const allFeatures = [...kindFeatures, ...featuresFor(f.kind, f.features, keep).filter((x) => !kindFeatures.includes(x))];
  const addCustom = () => {
    const v = custom.trim();
    if (v && !f.features.includes(v)) set('features')([...f.features, v]);
    setCustom('');
  };

  return (
    <div className="lf-page">
      <form ref={formRef} onSubmit={submit} noValidate className="col lf-card">
        <header className="top lf-top">
          <button type="button" className="btn btn-back" onClick={() => goBack(cancelTo)}><Icon name="back" size="s" />برگشت</button>
          <span className="b lf-title">{title}</span>
        </header>
        {blocker.state === 'blocked' && <LeaveDialog onStay={() => blocker.reset()} onLeave={() => blocker.proceed()} />}

        <div key={steps.at} className="col enter" style={{ width: '100%', maxWidth: 760, margin: '0 auto', padding: steps.on ? '20px 20px 28px' : '28px 20px 40px', gap: steps.on ? 24 : 36, flex: 1 }}>
          <StepBar steps={steps} titles={parts.map((p) => p.title)} />
          {/* ثبت و ویرایش یک فرم‌اند: دستیار پر کردن در ویرایش هم فقط آنچه گفته شده را عوض می‌کند. */}
          {steps.first && (
            <VoiceFill
              form="listing"
              onDraft={(said, prev) => {
                // شمارهٔ مالکِ قفل‌شده با دستیار هم عوض نمی‌شود
                const d = phoneLocked ? { ...said, ownerPhone: undefined } : said;
                setErrs((e) => {
                  const n = { ...e };
                  if (d.neighborhood) delete n.neighborhood;
                  if (d.area) delete n.area;
                  return n;
                });
                // برگرداندن و اصلاح فقط آنچه پیش‌نویس پر کرده را عوض می‌کند؛ چیزی که کاربر دستی نوشته می‌ماند.
                return prev ? prev.replace(d) : applyDraft(setF, withDraft, d, ['description']);
              }}
            />
          )}
          {show('photos') && (
            <Section legend={`۱. عکس و ویدیوی ملک${listing ? '' : ' (اختیاری)'}`}>
              {/* فایل ثبت‌شده عکس‌های خودش را دارد؛ افزودن، مرتب کردن و حذف مثل صفحهٔ فایل همان لحظه ذخیره می‌شود. */}
              {listing ? <PhotoGallery listing={listing} bare /> : <PhotoPick files={photos} onChange={setPhotos} />}
            </Section>
          )}
          {show('deal') && (
          <Section legend={`${no(1)}. این ملک برای چیست؟`}>
            <div className="dealpick">
              {DEALS.map((d) => (
                <button key={d.value} type="button" aria-pressed={f.deal === d.value} onClick={() => set('deal')(d.value)} className={`dealopt ${d.cls}`}>
                  <span className="dealopt-ic"><Icon name={d.icon} size="l" /></span>
                  <span className="col" style={{ gap: 2, minWidth: 0 }}>
                    <span className="b" style={{ fontSize: 16 }}>{dealLabel[d.value]}</span>
                    <span className="xs mute">{d.hint}</span>
                  </span>
                  {f.deal === d.value && <span className="dealopt-ok pop-in" aria-hidden="true"><Icon name="check" size="s" thick /></span>}
                </button>
              ))}
            </div>
            <div className="rw" style={{ gap: 12, flexWrap: 'wrap' }}>
              <span className="sb sm" style={{ color: 'var(--ink2)' }}>نوع ملک</span>
              <Segmented<PropertyKind> label="نوع ملک" value={f.kind} onChange={set('kind')} options={KINDS} />
            </div>
            {showStatus && (
              <div className="rw" style={{ gap: 12, flexWrap: 'wrap' }}>
                <span className="sb sm" style={{ color: 'var(--ink2)' }}>وضعیت</span>
                <Segmented<ListingStatus> label="وضعیت فایل" value={f.status} onChange={set('status')} options={statusOptions(f.deal, listing?.status)} />
              </div>
            )}
          </Section>
          )}

          {show('where') && (
          <Section legend={`${no(2)}. کجاست؟`}>
            <PlaceFields city={f.city} onCity={set('city')} hood={f.neighborhood} street={f.street} onHood={set('neighborhood')} onStreet={set('street')} hoodError={errs.neighborhood} />
            <label className="lbl">نشانی کامل <span className="hint">فقط برای دفتر؛ به مشتری نشان داده نمی‌شود</span><input className="fld" value={f.address} onChange={(e) => set('address')(e.target.value)} /></label>
            <LocationPick city={f.city} value={f.location} onChange={set('location')} deal={f.deal} hood={f.neighborhood} street={f.street} address={f.address}
              onPlace={(p) => { if (p.hood) set('neighborhood')(p.hood); if (p.street) set('street')(p.street); if (p.address) set('address')(p.address); }} />
          </Section>
          )}

          {show('specs') && (
          <Section legend={`${no(3)}. مشخصات`}>
            <div style={grid(120)}>
              <label className="lbl">
                <span>متراژ<Req /></span>
                <input className="fld num" inputMode="decimal" value={f.area} onChange={(e) => set('area')(onlyDecimal(e.target.value))} aria-required="true" aria-invalid={!!errs.area} aria-describedby={errs.area ? 'err-area' : undefined} />
                <FieldError id="err-area" text={errs.area} />
              </label>
              {hasBedrooms(f) && <label className="lbl">خواب<input className="fld num" inputMode="numeric" value={f.bedrooms} onChange={(e) => set('bedrooms')(onlyDigits(e.target.value, 2))} /></label>}
              {hasSpec(f.kind, 'floor') && <label className="lbl">طبقه<input className="fld num" inputMode="numeric" value={f.floor} onChange={(e) => set('floor')(onlyDigits(e.target.value, 3))} /></label>}
              {hasSpec(f.kind, 'floorsTotal') && <label className="lbl">تعداد طبقات<input className="fld num" inputMode="numeric" value={f.floorsTotal} onChange={(e) => set('floorsTotal')(onlyDigits(e.target.value, 3))} /></label>}
              {hasSpec(f.kind, 'unit') && <label className="lbl">واحد<input className="fld num" inputMode="numeric" value={f.unit} onChange={(e) => set('unit')(onlyDigits(e.target.value, 4))} /></label>}
              {hasSpec(f.kind, 'yearBuilt') && (
                <label className="lbl">
                  سال ساخت
                  {/* سن بنا همان لحظه کنار سال می‌نشیند تا مشاور حساب نکند */}
                  <span className="fld-wrap">
                    <input className="fld num" inputMode="numeric" value={f.yearBuilt} onChange={(e) => set('yearBuilt')(onlyDigits(e.target.value, 4))} placeholder="مثلاً 1398" aria-describedby={age !== undefined ? 'age-built' : undefined} />
                    {age !== undefined && <span id="age-built" className="fld-tag pop-in">{buildingAgeLabel(age)}</span>}
                  </span>
                </label>
              )}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 8 }}>
              {allFeatures.map((x) => (
                <label key={x} className="chk">
                  <CheckBox size={22} label={x} checked={f.features.includes(x)} onChange={(on) => set('features')(on ? [...f.features, x] : f.features.filter((y) => y !== x))} />
                  {x}
                </label>
              ))}
            </div>
            <div className="rw" style={{ gap: 8 }}>
              <input className="fld" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="امکان دیگر، مثلاً شومینه" aria-label="افزودن امکان دیگر"
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }} style={{ flex: 1 }} />
              <button type="button" className="btn btn-s" onClick={addCustom} disabled={!custom.trim()}><Icon name="plus" size="s" />افزودن</button>
            </div>
          </Section>
          )}

          {show('price') && (
          <Section legend={`${no(4)}. قیمت`}>
            {f.deal === 'sale' && (
              <div style={grid(220)}>
                <AmountField label="قیمت کل (تومان)" value={f.total} onChange={set('total')} example="8,500,000,000" />
                <PerMeterField total={f.total} area={f.area} />
              </div>
            )}
            {f.deal === 'rent' && (
              <div style={grid(220)}>
                <AmountField label="ودیعه (تومان)" value={f.deposit} onChange={set('deposit')} example="500,000,000" />
                <AmountField label="اجاره ماهانه (تومان)" value={f.rent} onChange={set('rent')} example="25,000,000" />
              </div>
            )}
            {f.deal === 'full' && <AmountField label="مبلغ رهن کامل (تومان)" value={f.deposit} onChange={set('deposit')} example="2,000,000,000" />}
            <label className="chk" style={{ alignSelf: 'flex-start' }}>
              <CheckBox size={22} label="قیمت قابل مذاکره است" checked={f.negotiable} onChange={set('negotiable')} />
              قیمت قابل مذاکره است
            </label>
            {f.deal === 'full' && (
              <>
                <label className="chk" style={{ alignSelf: 'flex-start' }}>
                  <CheckBox size={22} label="قابل تبدیل به رهن و اجاره" checked={f.convert} onChange={setConvert} />
                  قابل تبدیل به رهن و اجاره
                </label>
                {f.convert && <ConvertField f={f} officeRate={rentRate || DEFAULT_RENT_RATE} onChange={(p) => setF((x) => ({ ...x, ...p }))} />}
              </>
            )}
          </Section>
          )}

          {show('desc') && (
          <Section legend={`${no(5)}. توضیحات`}>
            <label className="lbl">
              درباره این ملک <span className="hint">نورگیری، وضعیت ساختمان، دسترسی‌ها</span>
              <textarea className="fld" rows={4} value={f.description} onChange={(e) => set('description')(e.target.value)} style={{ lineHeight: 1.9 }} />
            </label>
          </Section>
          )}

          {show('owner') && (
          <Section legend={`${no(6)}. مالک`} boxed>
            <span className="xs rw" style={{ gap: 6, color: 'var(--brass-text)' }}><Icon name="lock" size="s" />در حالت نمایش و برگه چاپی دیده نمی‌شود</span>
            <div style={grid(200)}>
              <label className="lbl">نام مالک<input className="fld" value={f.ownerName} onChange={(e) => set('ownerName')(e.target.value)} /></label>
              {phoneLocked ? (
                <label className="lbl">
                  شماره مالک
                  <input className="fld" value="" readOnly placeholder="فقط مدیر دفتر می‌بیند" aria-describedby="phone-locked" />
                  <span id="phone-locked" className="xs mute">شماره روی سرور دفتر محفوظ است و با ویرایش شما عوض نمی‌شود.</span>
                </label>
              ) : (
                <label className="lbl">
                  شماره مالک
                  <PhoneInput value={f.ownerPhone} onChange={set('ownerPhone')} aria-invalid={!!errs.ownerPhone} aria-describedby={errs.ownerPhone ? 'err-owner-phone' : ownerPhones ? undefined : 'phone-hidden'} />
                  <FieldError id="err-owner-phone" text={errs.ownerPhone} />
                  {!ownerPhones && <span id="phone-hidden" className="xs mute">بعد از ثبت، شماره فقط برای مدیر دفتر دیده می‌شود.</span>}
                </label>
              )}
              <label className="lbl">بهترین زمان تماس<input className="fld" value={f.ownerBestTime} onChange={(e) => set('ownerBestTime')(e.target.value)} placeholder="مثلاً عصرها" /></label>
            </div>
          </Section>
          )}

          {canSetPrivate && show('who') && (
            <Section legend={`${no(7)}. چه کسی ببیند؟`}>
              <VisibilityPick label="چه کسی این فایل را ببیند" value={f.private} onChange={set('private')} />
            </Section>
          )}

        </div>

        {/* دکمهٔ ثبت همیشه پایین فرم و زیر دست است، همان‌جا که چشم بعد از پر کردن فرم می‌رسد. */}
        <footer className="lf-foot">
          {steps.on ? (
            <div className="lf-foot-in stp-foot">
              {error && <span role="alert" className="tag bad">{error}</span>}
              <StepNav steps={steps} onNext={nextStep} done={<button type="submit" className="btn btn-p btn-lg lf-save"><Icon name="check" size="s" thick />{submitLabel}</button>} />
            </div>
          ) : (
          <div className="lf-foot-in">
            {error ? <span role="alert" className="tag bad">{error}</span> : <span className="xs mute lf-kbd"><span className="req" style={{ marginInlineStart: 0 }}>*</span> ضروری · ذخیره سریع: Ctrl+S</span>}
            <span className="sp" />
            <button type="submit" className="btn btn-p btn-lg lf-save"><Icon name="check" size="s" thick />{submitLabel}</button>
          </div>
          )}
        </footer>
      </form>
    </div>
  );
}
