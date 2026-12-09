import { useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, TextInput, View, type KeyboardTypeOptions } from 'react-native';
import { router } from 'expo-router';
import { hasSpec, toEnDigits, type DealType, type NewListing, type PropertyKind } from '@kelid/core';
import { useStore } from '../src/data';
import { Button, Segmented, T } from '../src/ui';
import { font, radius, useColors } from '../src/theme';

const KINDS: Array<{ value: PropertyKind; label: string }> = [
  { value: 'apartment', label: 'آپارتمان' },
  { value: 'villa', label: 'ویلایی' },
  { value: 'shop', label: 'مغازه' },
  { value: 'office', label: 'دفتر' },
  { value: 'land', label: 'زمین' },
];

/** عدد از ورودی؛ رقم فارسی و جداکنندهٔ هزارگان پذیرفته می‌شود. */
const num = (s: string): number | undefined => {
  const d = toEnDigits(s).replace(/\D/g, '');
  return d ? Number(d) : undefined;
};
/** مبلغ به میلیون تومان وارد می‌شود؛ مشاورها قیمت را همین‌طور می‌گویند. */
const million = (s: string) => {
  const t = toEnDigits(s)
    .replace(/[٫/,،]/g, '.')
    .replace(/[^\d.]/g, '');
  const n = Number(t);
  return t && Number.isFinite(n) ? Math.round(n * 1_000_000) : undefined;
};

function Field({
  label,
  value,
  onChange,
  keyboard = 'default',
  multiline = false,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  keyboard?: KeyboardTypeOptions;
  multiline?: boolean;
  hint?: string;
}) {
  const c = useColors();
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <T size={14} w="semibold" color={c.ink2}>
        {label}
      </T>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType={keyboard}
        multiline={multiline}
        placeholder={hint}
        placeholderTextColor={c.faint}
        accessibilityLabel={label}
        style={{
          minHeight: multiline ? 96 : 48,
          paddingHorizontal: 14,
          paddingVertical: multiline ? 12 : 0,
          borderRadius: radius.m,
          borderWidth: 1,
          borderColor: c.line2,
          backgroundColor: c.paper,
          color: c.ink,
          fontFamily: font.regular,
          fontSize: 16,
          textAlign: 'right',
          textAlignVertical: multiline ? 'top' : 'center',
        }}
      />
    </View>
  );
}

export default function AddListing() {
  const c = useColors();
  const store = useStore();
  const [deal, setDeal] = useState<DealType>('sale');
  const [kind, setKind] = useState<PropertyKind>('apartment');
  const [f, setF] = useState({
    neighborhood: '',
    street: '',
    area: '',
    bedrooms: '',
    floor: '',
    total: '',
    deposit: '',
    rent: '',
    owner: '',
    phone: '',
    description: '',
  });
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  const save = async () => {
    const area = num(f.area);
    if (!f.neighborhood.trim() || !area) {
      Alert.alert('چند چیز مانده', 'محله و متراژ را بنویسید.');
      return;
    }
    const input: NewListing = {
      deal,
      kind,
      status: 'active',
      neighborhood: f.neighborhood.trim(),
      street: f.street.trim(),
      area,
      bedrooms: hasSpec(kind, 'bedrooms') ? (num(f.bedrooms) ?? 0) : 0,
      floor: hasSpec(kind, 'floor') ? num(f.floor) : undefined,
      features: [],
      price: deal === 'sale' ? { total: million(f.total) } : { deposit: million(f.deposit), monthlyRent: deal === 'rent' ? million(f.rent) : undefined },
      negotiable: false,
      description: f.description.trim() || undefined,
      owner: { name: f.owner.trim(), phone: toEnDigits(f.phone).replace(/\D/g, '') },
      cover: (['f', 'g', 'i', 'j'] as const)[Math.floor(Math.random() * 4)]!,
      photoCount: 0,
    };
    setSaving(true);
    try {
      const l = await store.addListing(input);
      router.replace(`/files/${l.id}`);
    } catch (err) {
      console.error(err);
      setSaving(false);
      Alert.alert('ذخیره نشد', 'دوباره امتحان کنید.');
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Segmented<DealType>
          value={deal}
          onChange={setDeal}
          options={[
            { value: 'sale', label: 'فروش' },
            { value: 'rent', label: 'رهن و اجاره' },
            { value: 'full', label: 'رهن کامل' },
          ]}
        />
        <Segmented<PropertyKind> value={kind} onChange={setKind} options={KINDS} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Field label="محله" value={f.neighborhood} onChange={set('neighborhood')} />
          <Field label="خیابان" value={f.street} onChange={set('street')} />
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Field label="متراژ" value={f.area} onChange={set('area')} keyboard="number-pad" hint="متر" />
          {hasSpec(kind, 'bedrooms') && <Field label="خواب" value={f.bedrooms} onChange={set('bedrooms')} keyboard="number-pad" />}
          {hasSpec(kind, 'floor') && <Field label="طبقه" value={f.floor} onChange={set('floor')} keyboard="number-pad" />}
        </View>
        {deal === 'sale' ? (
          <Field label="قیمت کل (میلیون تومان)" value={f.total} onChange={set('total')} keyboard="decimal-pad" />
        ) : (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Field label={deal === 'rent' ? 'ودیعه (میلیون تومان)' : 'رهن (میلیون تومان)'} value={f.deposit} onChange={set('deposit')} keyboard="decimal-pad" />
            {deal === 'rent' && <Field label="اجاره (میلیون تومان)" value={f.rent} onChange={set('rent')} keyboard="decimal-pad" />}
          </View>
        )}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Field label="نام مالک" value={f.owner} onChange={set('owner')} />
          <Field label="موبایل مالک" value={f.phone} onChange={set('phone')} keyboard="phone-pad" hint="۰۹۱۲…" />
        </View>
        <Field label="توضیحات" value={f.description} onChange={set('description')} multiline />
        <Button title={saving ? 'در حال ذخیره…' : 'ثبت فایل'} icon="check" onPress={() => void save()} disabled={saving} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
