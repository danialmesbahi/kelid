import { useFieldFocus } from './useFieldFocus';
import type { FillTickets } from '@kelid/core';
import { useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { showMessage } from './messages';
import { showFailure } from './actions';
import { router } from 'expo-router';
import {
  PROPERTY_FIELDS,
  PROPERTY_GROUPS,
  areaLabel,
  defaultListingTitle,
  detailInputs, fillDetailInputs,
  detailLabel,
  detailOptions,
  kindLabel,
  parsePropertyInputs,
  type PropertyInputs,
  type PropertyKey,
  buildingAge,
  buildingAgeLabel,
  featuresFor,
  formatToman,
  hasSpec,
  KIND_FEATURES,
  listingPriceErrors,
  maxListingTitle,
  normalizeListingTitle,
  pricePerMeter,
  toEnDigits,
  type DealType,
  type Listing,
  type ListingDraft,
  type ListingStatus,
  type NewListing,
  type NewPhoto,
  type Price,
  type PropertyKind,
} from '@kelid/core';
import { featureIcon, type IconName } from '@kelid/ui/icons';
import { phoneDigits } from './auth/api';
import { canSeeOwnerPhone, useAuth } from './auth/AuthContext';
import { FillAssistant } from './fill';
import { CheckRow, Field, FormPage, MoneyField, OptionCards, Section, amountText, numText, parseAmount, parseDecimal, parseNum } from './form';
import { Picker } from './Picker';
import { ListingPhotos, PhotoPick } from './photos';
import { Icon, Segmented, T } from './ui';
import { dealColor, font, useColors, usePrefs } from './theme';

export type ListingFields = Omit<NewListing, 'cover' | 'photoCount'>;

const KINDS: Array<{ value: PropertyKind; label: string }> = [
  { value: 'apartment', label: 'آپارتمان' },
  { value: 'villa', label: 'ویلایی' },
  { value: 'shop', label: 'مغازه' },
  { value: 'office', label: 'دفتر کار' },
  { value: 'land', label: 'زمین' },
];

/** وضعیت‌هایی که مشاور دستی عوض می‌کند (مثل وب)؛ بایگانی دکمهٔ جدا دارد. */
export function statusOptions(deal: DealType, current?: ListingStatus): Array<{ value: ListingStatus; label: string }> {
  return [
    { value: 'active', label: 'موجود' },
    { value: 'reserved', label: 'رزرو' },
    ...(current === 'negotiating' ? [{ value: 'negotiating' as const, label: 'در مذاکره' }] : []),
    { value: 'closed', label: deal === 'sale' ? 'فروخته شد' : 'اجاره رفت' },
  ];
}

type State = {
  title: string;
  city: string;
  deal: DealType;
  kind: PropertyKind;
  status: ListingStatus;
  neighborhood: string;
  street: string;
  address: string;
  area: string;
  bedrooms: string;
  floor: string;
  floorsTotal: string;
  unit: string;
  yearBuilt: string;
  details: PropertyInputs;
  features: string[];
  total: string;
  deposit: string;
  rent: string;
  negotiable: boolean;
  description: string;
  ownerName: string;
  ownerPhone: string;
  ownerBestTime: string;
  private: boolean;
};

function toState(l?: Listing, officeCity = ''): State {
  return {
    title: l?.title ?? '',
    city: l?.city ?? officeCity,
    deal: l?.deal ?? 'sale',
    kind: l?.kind ?? 'apartment',
    status: l?.status ?? 'active',
    neighborhood: l?.neighborhood ?? '',
    street: l?.street ?? '',
    address: l?.address ?? '',
    area: numText(l?.area),
    bedrooms: l?.bedrooms ? String(l.bedrooms) : '',
    floor: numText(l?.floor),
    floorsTotal: numText(l?.floorsTotal),
    unit: numText(l?.unit),
    yearBuilt: numText(l?.yearBuilt),
    details: detailInputs(l?.propertyDetails),
    features: l?.features ?? [],
    total: amountText(l?.price.total),
    deposit: amountText(l?.price.deposit),
    rent: amountText(l?.price.monthlyRent),
    negotiable: l?.negotiable ?? false,
    description: l?.description ?? '',
    ownerName: l?.owner.name === '—' ? '' : (l?.owner.name ?? ''),
    ownerPhone: phoneDigits(l?.owner.phone ?? ''),
    ownerBestTime: l?.owner.bestTime ?? '',
    private: l?.private ?? false,
  };
}

function priceOf(f: State): Price {
  return f.deal === 'sale'
    ? { total: parseAmount(f.total) }
    : { deposit: parseAmount(f.deposit), ...(f.deal === 'rent' ? { monthlyRent: parseAmount(f.rent) } : {}) };
}

type Errors = Partial<Record<'neighborhood' | 'area' | 'ownerPhone' | keyof Price | PropertyKey, string>>;

function check(f: State): Errors {
  const out: Errors = listingPriceErrors(f.deal, priceOf(f));
  if (!f.neighborhood.trim()) out.neighborhood = 'محله ملک را بنویسید.';
  if (!parseDecimal(f.area)) out.area = 'متراژ را بنویسید.';
  if (f.ownerPhone && !/^0\d{10}$/.test(toEnDigits(f.ownerPhone))) out.ownerPhone = 'شماره مالک باید ۱۱ رقم باشد و با ۰ شروع شود؛ مثلاً ۰۹۱۲۳۴۵۶۷۸۹.';
  return { ...out, ...parsePropertyInputs(f.kind, f.details).errors };
}

function toFields(f: State, l?: Listing): ListingFields {
  const only = (spec: Parameters<typeof hasSpec>[1], v: string) => (hasSpec(f.kind, spec) ? parseNum(v) : undefined);
  const price = priceOf(f);
  return {
    title: normalizeListingTitle(f.title),
    deal: f.deal,
    kind: f.kind,
    status: f.status,
    city: f.city.trim() || undefined,
    neighborhood: f.neighborhood.trim(),
    street: f.street.trim(),
    address: f.address.trim() || undefined,
    location: l?.location,
    area: parseDecimal(f.area) ?? 0,
    bedrooms: only('bedrooms', f.bedrooms) ?? 0,
    floor: only('floor', f.floor),
    floorsTotal: only('floorsTotal', f.floorsTotal),
    unit: only('unit', f.unit),
    yearBuilt: only('yearBuilt', f.yearBuilt),
    propertyDetails: parsePropertyInputs(f.kind, f.details).details,
    features: featuresFor(f.kind, f.features, l?.kind === f.kind ? l.features : []),
    price,
    // تبدیل رهن و اجاره فعلاً فقط در وب و ویندوز تنظیم می‌شود؛ اینجا دست نمی‌خورد.
    convertRate: f.deal === 'full' ? l?.convertRate : undefined,
    negotiable: f.negotiable,
    description: f.description.trim() || undefined,
    owner: { name: f.ownerName.trim() || '—', phone: toEnDigits(f.ownerPhone), ...(f.ownerBestTime.trim() ? { bestTime: f.ownerBestTime.trim() } : {}) },
    private: f.private || undefined,
  };
}

/** فقط آنچه در متن آمده روی فرم می‌نشیند (withDraft وب)؛ توضیح تازه به توضیح قبلی اضافه می‌شود. */
function withDraft(f: State, d: ListingDraft): State {
  const n = { ...f };
  if (d.deal) n.deal = d.deal;
  if (d.kind) n.kind = d.kind;
  n.details = fillDetailInputs(n.details, n.kind, d.propertyDetails);
  for (const k of ['neighborhood', 'street', 'address', 'ownerName', 'ownerBestTime'] as const) if (d[k]) n[k] = d[k];
  for (const k of ['area', 'bedrooms', 'floor', 'floorsTotal', 'unit', 'yearBuilt'] as const) if (d[k] !== undefined) n[k] = numText(d[k]);
  const extra: string[] = [];
  const list = KIND_FEATURES[n.kind];
  for (const x of d.features ?? []) {
    if (!list.includes(x)) extra.push(x);
    else if (!n.features.includes(x)) n.features = [...n.features, x];
  }
  if (d.total) n.total = amountText(d.total);
  if (d.deposit) n.deposit = amountText(d.deposit);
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

const DEALS: Array<{ value: DealType; icon: IconName; label: string; hint: string }> = [
  { value: 'sale', icon: 'dealSale', label: 'فروش', hint: 'انتقال سند به خریدار' },
  { value: 'rent', icon: 'dealRent', label: 'رهن و اجاره', hint: 'ودیعه و اجاره ماهانه' },
  { value: 'full', icon: 'dealFull', label: 'رهن کامل', hint: 'فقط ودیعه، بی اجاره' },
];

/**
 * فرم ثبت و ویرایش فایل (ListingForm وب روی گوشی): تمام‌صفحه با سرِ «برگشت | عنوان»، دستیار پر کردن بالای فرم،
 * بخش‌های شماره‌دار و دکمهٔ ثبتِ همیشه پایین.
 */
export function ListingForm({
  listing,
  title,
  submitLabel,
  onSubmit,
}: {
  listing?: Listing;
  title: string;
  submitLabel: string;
  onSubmit: (fields: ListingFields, photos: NewPhoto[]) => Promise<void>;
}) {
  const tickets = useRef<FillTickets>({});
  const c = useColors();
  const { session } = useAuth();
  const prefs = usePrefs();
  const phoneLocked = !!listing && !canSeeOwnerPhone(session);
  const city = session?.office.city ?? prefs.city;
  const [f, setF] = useState<State>(() => toState(listing, city));
  const [beforeFill, setBeforeFill] = useState<State | null>(null);
  const { scrollRef, field, focus } = useFieldFocus<keyof Errors>();
  const [showErrors, setShowErrors] = useState(false);
  const validation = check(phoneLocked ? { ...f, ownerPhone: '' } : f);
  const errors = showErrors ? validation : {};
  const [saving, setSaving] = useState(false);
  const [photos, setPhotos] = useState<NewPhoto[]>([]);
  const { main, more } = PROPERTY_GROUPS[f.kind];
  const [expanded, setExpanded] = useState(() => !!listing && PROPERTY_GROUPS[listing.kind].more.some((key) => !!listing.propertyDetails?.[key]));
  const [custom, setCustom] = useState('');
  const [stackFeatures, setStackFeatures] = useState(false);
  const set =
    <K extends keyof State>(k: K) =>
    (v: State[K]) => {
      setF((p) => ({ ...p, [k]: v }));
    };
  const keep = listing && listing.kind === f.kind ? listing.features : [];
  const kindFeatures = KIND_FEATURES[f.kind];
  const allFeatures = [...kindFeatures, ...featuresFor(f.kind, f.features, keep).filter((x) => !kindFeatures.includes(x))];
  const addCustom = () => {
    const v = custom.trim();
    if (v && !f.features.includes(v)) set('features')([...f.features, v]);
    setCustom('');
  };
  const yb = parseNum(f.yearBuilt);
  const age = yb ? buildingAge(yb) : undefined;
  const total = parseAmount(f.total);
  const area = parseDecimal(f.area);
  const perMeter = total && area ? pricePerMeter(total, area) : undefined;
  const no = (i: number) => `${['۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸'][i]}.`;

  const save = async () => {
    if (saving) return;
    setShowErrors(true);
    if (validation.neighborhood) return focus('neighborhood');
    if (validation.area) return focus('area');
    for (const key of main) if (validation[key]) return focus(key);
    if (validation.total) return focus('total');
    if (validation.deposit) return focus('deposit');
    if (validation.monthlyRent) return focus('monthlyRent');
    if (validation.ownerPhone) return focus('ownerPhone');
    setSaving(true);
    try {
      const fields = toFields(f, listing);
      if (phoneLocked && listing) fields.owner.phone = listing.owner.phone;
      await onSubmit({ ...fields, fillTickets: tickets.current }, photos);
    } catch (error) {
      setSaving(false);
      showFailure(error, 'ذخیره نشد');
    }
  };
  const back = () => (router.canGoBack() ? router.back() : router.navigate('/files'));
  const leave = () => {
    const dirty = JSON.stringify(f) !== JSON.stringify(toState(listing, city)) || photos.length > 0;
    if (!dirty) return back();
    showMessage('تغییرات ذخیره نشده', 'اگر بیرون بروید، آنچه نوشته‌اید پاک می‌شود.', [
      { text: 'ماندن', style: 'cancel' },
      { text: 'بیرون رفتن', style: 'destructive', onPress: back },
    ]);
  };
  const spec = (k: 'bedrooms' | 'floor' | 'floorsTotal' | 'unit', label: string, max: number) =>
    hasSpec(f.kind, k) && (
      <View key={k} style={{ width: '50%', paddingHorizontal: 7 }}>
        <Field label={label} value={f[k]} onChange={(v) => set(k)(toEnDigits(v).replace(/\D/g, '').slice(0, max))} keyboard="number-pad" />
      </View>
    );

  return (
    <FormPage scrollRef={scrollRef} title={title} onBack={leave} submitLabel={submitLabel} saving={saving} onSave={() => void save()}>
      <FillAssistant tickets={tickets}
        form="listing"
        withLink={!listing}
        onDraft={(d) => {
          setBeforeFill((b) => b ?? f);
          if (PROPERTY_GROUPS[d.kind ?? f.kind].more.some(key => d.propertyDetails?.[key] !== undefined)) setExpanded(true);
          setF((x) => withDraft(x, d));
        }}
        onUndo={() => {
          if (beforeFill) setF(current => ({ ...beforeFill, title: current.title }));
          setBeforeFill(null);
        }}
      />

      <Section legend={`${no(0)} عکس و ویدیوی ملک${listing ? '' : ' (اختیاری)'}`}>
        {listing ? <ListingPhotos listingId={listing.id} kind={listing.kind} bare /> : <PhotoPick photos={photos} onChange={setPhotos} />}
      </Section>

      <Section legend={`${no(1)} این ملک برای چیست؟`}>
        <Field label="عنوان فایل" tag="(اختیاری)" value={f.title} onChange={set('title')} maxLength={maxListingTitle}
          hint={area ? defaultListingTitle({ kind: f.kind, area }) : 'مثلاً آپارتمان نورگیر ونک'} note="در نمایش و ارسال به مشتری هم دیده می‌شود." />
        <OptionCards<DealType> label="نوع معامله" value={f.deal} onChange={set('deal')} options={DEALS.map((d) => ({ ...d, color: dealColor(c, d.value) }))} />
        <View style={{ gap: 12 }}>
          <T size={14} w="semibold" color={c.ink2}>
            نوع ملک
          </T>
          <Segmented<PropertyKind> value={f.kind} onChange={set('kind')} options={KINDS} tight />
        </View>
        {listing && (
          <View style={{ gap: 12 }}>
            <T size={14} w="semibold" color={c.ink2}>
              وضعیت
            </T>
            <Segmented<ListingStatus> value={f.status} onChange={set('status')} options={statusOptions(f.deal, listing.status)} />
          </View>
        )}
      </Section>

      <Section legend={`${no(2)} کجاست؟`}>
        <Field label="شهر" value={f.city} onChange={set('city')} hint="مثلاً تهران" />
        <Field inputRef={field('neighborhood')} label="محله" req value={f.neighborhood} onChange={set('neighborhood')} hint="نام محله را بنویسید" error={errors.neighborhood} />
        <Field label="خیابان" value={f.street} onChange={set('street')} hint="خیابان یا کوچه" />
        <Field label="نشانی کامل" tag="فقط برای دفتر؛ به مشتری نشان داده نمی‌شود" value={f.address} onChange={set('address')} />
      </Section>

      <Section legend={`${no(3)} مشخصات`}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -7, rowGap: 14 }}>
          <View style={{ width: '50%', paddingHorizontal: 7 }}>
            <Field
              inputRef={field('area')}
              label={areaLabel(f.kind)}
              req
              value={f.area}
              onChange={(v) => set('area')(toEnDigits(v).replace(/[^\d.]/g, ''))}
              keyboard="decimal-pad"
              error={errors.area}
            />
          </View>
          {spec('bedrooms', 'خواب', 2)}
          {spec('floor', 'طبقه', 3)}
          {spec('floorsTotal', 'تعداد طبقات', 3)}
          {spec('unit', 'واحد', 4)}
          {hasSpec(f.kind, 'yearBuilt') && (
            <View style={{ width: '50%', paddingHorizontal: 7 }}>
              <Field
                label="سال ساخت"
                value={f.yearBuilt}
                onChange={(v) => set('yearBuilt')(toEnDigits(v).replace(/\D/g, '').slice(0, 4))}
                keyboard="number-pad"
                hint="مثلاً 1398"
                note={age !== undefined ? buildingAgeLabel(age) : undefined}
              />
            </View>
          )}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -7, rowGap: 14 }}>
          {(expanded ? [...main, ...more] : main).map((key) => {
            const def = PROPERTY_FIELDS[key];
            const label = detailLabel(key);
            const value = f.details[key] ?? '';
            const update = (v: string) => set('details')({ ...f.details, [key]: v });
            return (
              <View key={key} style={{ width: '50%', paddingHorizontal: 7 }}>
                {'options' in def ? (
                  <Picker label={label} value={value} options={detailOptions(def.options)} onChange={update} />
                ) : (
                  <Field inputRef={field(key)} label={label} value={value} error={errors[key]}
                    keyboard={def.unit ? 'decimal-pad' : 'number-pad'}
                    onChange={(v) => update(def.unit ? toEnDigits(v).replace(/[٫/,،]/g, '.').replace(/[^\d.]/g, '') : toEnDigits(v).replace(/\D/g, '').slice(0, 3))} />
                )}
              </View>
            );
          })}
        </View>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)} style={{ paddingVertical: 10 }}>
          <T w="semibold" color={c.priText}>{expanded ? 'جزئیات کمتر' : 'جزئیات بیشتر'} {kindLabel[f.kind]}</T>
        </Pressable>
        <View onLayout={(e) => setStackFeatures(e.nativeEvent.layout.width < 308)}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4, rowGap: 8 }}>
            {allFeatures.map((x) => (
              <View key={x} style={{ width: stackFeatures ? '100%' : '50%', paddingHorizontal: 4 }}>
                <CheckRow
                  label={x}
                  icon={featureIcon(x)}
                  value={f.features.includes(x)}
                  style={{ paddingHorizontal: 7, gap: 6 }}
                  onChange={(on) => set('features')(on ? [...f.features, x] : f.features.filter((y) => y !== x))}
                />
              </View>
            ))}
          </View>
        </View>
        <View style={{ flexDirection: stackFeatures ? 'column' : 'row', gap: 8 }}>
          <TextInput
            value={custom}
            onChangeText={setCustom}
            onSubmitEditing={addCustom}
            placeholder="امکان دیگر، مثلاً شومینه"
            placeholderTextColor={c.faint}
            accessibilityLabel="افزودن امکان دیگر"
            style={{
              flex: stackFeatures ? undefined : 1,
              height: 50,
              paddingHorizontal: 14,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: c.line2,
              backgroundColor: c.paper,
              color: c.ink,
              fontFamily: font.regular,
              fontSize: 16,
              textAlign: 'right',
            }}
          />
          <Pressable
            onPress={addCustom}
            disabled={!custom.trim()}
            accessibilityRole="button"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              height: 50,
              paddingHorizontal: 16,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: c.line2,
              opacity: custom.trim() ? 1 : 0.45,
            }}
          >
            <Icon name="plus" size={16} color={c.ink} />
            <T w="semibold">افزودن</T>
          </Pressable>
        </View>
      </Section>

      <Section legend={`${no(4)} قیمت`}>
        {f.deal === 'sale' && (
          <>
            <MoneyField inputRef={field('total')} label="قیمت کل (تومان)" req error={errors.total} value={f.total} onChange={set('total')} example="8,500,000,000" />
            <Field
              label="قیمت هر متر (تومان)"
              tag="خودکار"
              value={amountText(perMeter)}
              onChange={() => {}}
              readOnly
              big
              hint="از قیمت کل و متراژ"
              note={perMeter ? `${formatToman(perMeter)} تومان` : ' '}
            />
          </>
        )}
        {f.deal === 'rent' && (
          <>
            <MoneyField inputRef={field('deposit')} label="ودیعه (تومان)" req error={errors.deposit} value={f.deposit} onChange={set('deposit')} example="500,000,000" />
            <MoneyField inputRef={field('monthlyRent')} label="اجاره ماهانه (تومان)" req error={errors.monthlyRent} value={f.rent} onChange={set('rent')} example="25,000,000" />
          </>
        )}
        {f.deal === 'full' && <MoneyField inputRef={field('deposit')} label="مبلغ رهن کامل (تومان)" req error={errors.deposit} value={f.deposit} onChange={set('deposit')} example="2,000,000,000" />}
        <View style={{ alignItems: 'flex-start' }}>
          <CheckRow label="قیمت قابل مذاکره است" value={f.negotiable} onChange={set('negotiable')} />
        </View>
      </Section>

      <Section legend={`${no(5)} توضیحات`}>
        <Field label="درباره این ملک" tag="نورگیری، وضعیت ساختمان، دسترسی‌ها" value={f.description} onChange={set('description')} multiline />
      </Section>

      <Section legend={`${no(6)} مالک`} boxed>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -4 }}>
          <Icon name="lock" size={16} color={c.brassText} />
          <T size={13} color={c.brassText}>
            در حالت نمایش و برگه چاپی دیده نمی‌شود
          </T>
        </View>
        <Field label="نام مالک" value={f.ownerName} onChange={set('ownerName')} />
        {phoneLocked ? (
          <T size={13} color={c.mute}>برای تماس با مالک با مدیر دفتر هماهنگ کنید.</T>
        ) : (
          <Field
            inputRef={field('ownerPhone')}
            label="شماره مالک"
            value={f.ownerPhone}
            onChange={(v) => set('ownerPhone')(phoneDigits(v))}
            keyboard="phone-pad"
            hint="0912 345 6789"
            error={errors.ownerPhone}
          />
        )}
        <Field label="بهترین زمان تماس" value={f.ownerBestTime} onChange={set('ownerBestTime')} hint="مثلاً عصرها" />
      </Section>

      <Section legend={`${no(7)} چه کسی ببیند؟`}>
        <OptionCards<'public' | 'private'>
          label="چه کسی این فایل را ببیند"
          value={f.private ? 'private' : 'public'}
          onChange={(v) => set('private')(v === 'private')}
          options={[
            { value: 'public', icon: 'users', label: 'عمومی', hint: 'همه همکاران دفتر می‌بینند', color: c.pri },
            { value: 'private', icon: 'lock', label: 'خصوصی', hint: 'فقط خودتان می‌بینید', color: c.pri },
          ]}
        />
      </Section>
    </FormPage>
  );
}
