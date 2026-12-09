import { useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView } from 'react-native';
import {
  featuresFor,
  hasSpec,
  KIND_FEATURES,
  toEnDigits,
  type DealType,
  type Listing,
  type ListingStatus,
  type NewListing,
  type PropertyKind,
} from '@kelid/core';
import { phoneDigits } from './auth/api';
import { Chips, Field, Group, MoneyField, Row, SwitchRow, amountText, numText, parseAmount, parseDecimal, parseNum } from './form';
import { Button, Segmented } from './ui';
import { useColors } from './theme';

export type ListingFields = Omit<NewListing, 'cover' | 'photoCount'>;

const KINDS: Array<{ value: PropertyKind; label: string }> = [
  { value: 'apartment', label: 'آپارتمان' },
  { value: 'villa', label: 'ویلایی' },
  { value: 'shop', label: 'مغازه' },
  { value: 'office', label: 'دفتر' },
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

function toState(l?: Listing): State {
  return {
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

type Errors = Partial<Record<'neighborhood' | 'area' | 'ownerPhone', string>>;

function check(f: State): Errors {
  const out: Errors = {};
  if (!f.neighborhood.trim()) out.neighborhood = 'محله ملک را بنویسید.';
  if (!parseDecimal(f.area)) out.area = 'متراژ را بنویسید.';
  if (f.ownerPhone && !/^0\d{10}$/.test(toEnDigits(f.ownerPhone))) out.ownerPhone = 'شماره مالک باید ۱۱ رقم باشد و با ۰ شروع شود.';
  return out;
}

function toFields(f: State, l?: Listing): ListingFields {
  const only = (spec: Parameters<typeof hasSpec>[1], v: string) => (hasSpec(f.kind, spec) ? parseNum(v) : undefined);
  const price =
    f.deal === 'sale'
      ? { total: parseAmount(f.total) }
      : { deposit: parseAmount(f.deposit), ...(f.deal === 'rent' ? { monthlyRent: parseAmount(f.rent) } : {}) };
  return {
    deal: f.deal,
    kind: f.kind,
    status: f.status,
    city: l?.city,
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

/** فرم ثبت و ویرایش فایل؛ همان فیلدها و قاعده‌های فرم وب. */
export function ListingForm({
  listing,
  submitLabel,
  onSubmit,
}: {
  listing?: Listing;
  submitLabel: string;
  onSubmit: (fields: ListingFields) => Promise<void>;
}) {
  const c = useColors();
  const [f, setF] = useState<State>(() => toState(listing));
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const set =
    <K extends keyof State>(k: K) =>
    (v: State[K]) => {
      setF((p) => ({ ...p, [k]: v }));
      if (k in errors) setErrors((e) => ({ ...e, [k]: undefined }));
    };
  const toggleFeature = (x: string) => set('features')(f.features.includes(x) ? f.features.filter((y) => y !== x) : [...f.features, x]);

  const save = async () => {
    const e = check(f);
    setErrors(e);
    if (Object.values(e).some(Boolean)) {
      Alert.alert('چند چیز مانده', Object.values(e).filter(Boolean).join('\n'));
      return;
    }
    setSaving(true);
    try {
      await onSubmit(toFields(f, listing));
    } catch (err) {
      console.error(err);
      setSaving(false);
      Alert.alert('ذخیره نشد', 'دوباره امتحان کنید.');
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 22 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <Group title="معامله و نوع ملک">
          <Segmented<DealType>
            value={f.deal}
            onChange={set('deal')}
            options={[
              { value: 'sale', label: 'فروش' },
              { value: 'rent', label: 'رهن و اجاره' },
              { value: 'full', label: 'رهن کامل' },
            ]}
          />
          <Segmented<PropertyKind> value={f.kind} onChange={set('kind')} options={KINDS} />
          {listing && <Segmented<ListingStatus> value={f.status} onChange={set('status')} options={statusOptions(f.deal, listing.status)} />}
        </Group>

        <Group title="جای ملک">
          <Row>
            <Field label="محله" req value={f.neighborhood} onChange={set('neighborhood')} error={errors.neighborhood} />
            <Field label="خیابان" value={f.street} onChange={set('street')} />
          </Row>
          <Field label="نشانی کامل" note="فقط برای دفتر؛ به مشتری نشان داده نمی‌شود." value={f.address} onChange={set('address')} />
        </Group>

        <Group title="مشخصات">
          <Row>
            <Field label="متراژ" req value={f.area} onChange={set('area')} keyboard="decimal-pad" hint="متر" error={errors.area} />
            {hasSpec(f.kind, 'bedrooms') && <Field label="خواب" value={f.bedrooms} onChange={set('bedrooms')} keyboard="number-pad" />}
          </Row>
          {(hasSpec(f.kind, 'floor') || hasSpec(f.kind, 'floorsTotal')) && (
            <Row>
              {hasSpec(f.kind, 'floor') && <Field label="طبقه" value={f.floor} onChange={set('floor')} keyboard="number-pad" hint="۰ = همکف" />}
              {hasSpec(f.kind, 'floorsTotal') && <Field label="تعداد طبقات" value={f.floorsTotal} onChange={set('floorsTotal')} keyboard="number-pad" />}
            </Row>
          )}
          {(hasSpec(f.kind, 'unit') || hasSpec(f.kind, 'yearBuilt')) && (
            <Row>
              {hasSpec(f.kind, 'unit') && <Field label="واحد" value={f.unit} onChange={set('unit')} keyboard="number-pad" />}
              {hasSpec(f.kind, 'yearBuilt') && <Field label="سال ساخت" value={f.yearBuilt} onChange={set('yearBuilt')} keyboard="number-pad" hint="۱۴۰۰" />}
            </Row>
          )}
          <Chips value={f.features} options={KIND_FEATURES[f.kind].map((x) => ({ value: x, label: x }))} onToggle={toggleFeature} />
        </Group>

        <Group title="قیمت">
          {f.deal === 'sale' ? (
            <MoneyField label="قیمت کل" value={f.total} onChange={set('total')} />
          ) : (
            <>
              <MoneyField label={f.deal === 'rent' ? 'ودیعه' : 'مبلغ رهن'} value={f.deposit} onChange={set('deposit')} />
              {f.deal === 'rent' && <MoneyField label="اجارهٔ ماهانه" value={f.rent} onChange={set('rent')} />}
            </>
          )}
          <SwitchRow label="قابل مذاکره" value={f.negotiable} onChange={set('negotiable')} />
        </Group>

        <Group title="مالک">
          <Row>
            <Field label="نام مالک" value={f.ownerName} onChange={set('ownerName')} />
            <Field
              label="شماره مالک"
              value={f.ownerPhone}
              onChange={(v) => set('ownerPhone')(phoneDigits(v))}
              keyboard="phone-pad"
              hint="09…"
              error={errors.ownerPhone}
            />
          </Row>
          <Field label="بهترین زمان تماس" value={f.ownerBestTime} onChange={set('ownerBestTime')} hint="مثلاً عصرها" />
        </Group>

        <Group title="توضیحات">
          <Field label="توضیحات" value={f.description} onChange={set('description')} multiline />
          <SwitchRow label="خصوصی" note="فقط خودتان این فایل را می‌بینید." value={f.private} onChange={set('private')} />
        </Group>

        <Button title={saving ? 'در حال ذخیره…' : submitLabel} icon="check" onPress={() => void save()} disabled={saving} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
