import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, TextInput, View } from 'react-native';
import { normalizeForSearch, normalizePhone, type Client, type ClientTemperature, type DealType, type NewClient, type PropertyKind } from '@kelid/core';
import { phoneDigits } from './auth/api';
import { Chips, Field, Group, Label, MoneyField, Row, SwitchRow, amountText, numText, parseAmount, parseNum } from './form';
import { Button, Icon, Segmented, T } from './ui';
import { font, radius, useColors } from './theme';

const KINDS: Array<{ value: PropertyKind; label: string }> = [
  { value: 'apartment', label: 'آپارتمان' },
  { value: 'villa', label: 'ویلایی' },
  { value: 'shop', label: 'مغازه' },
  { value: 'office', label: 'دفتر کار' },
  { value: 'land', label: 'زمین' },
];

export const TEMPS: Array<{ value: ClientTemperature; label: string }> = [
  { value: 'hot', label: 'جدی و فوری' },
  { value: 'warm', label: 'معمولی' },
  { value: 'cold', label: 'دست نگه داشته' },
];

type State = {
  name: string;
  phone: string;
  deal: DealType;
  kinds: PropertyKind[];
  neighborhoods: string[];
  areaMin: string;
  areaMax: string;
  bedroomsMin: string;
  budget: string;
  rent: string;
  temperature: ClientTemperature;
  waiting: boolean;
  notes: string;
  private: boolean;
};

function toState(c?: Client): State {
  return {
    name: c?.name ?? '',
    phone: phoneDigits(c?.phone ?? ''),
    deal: c?.need.deal ?? 'sale',
    kinds: c?.need.kinds ?? ['apartment'],
    neighborhoods: c?.need.neighborhoods ?? [],
    areaMin: numText(c?.need.areaMin),
    areaMax: numText(c?.need.areaMax),
    bedroomsMin: numText(c?.need.bedroomsMin),
    budget: amountText(c?.need.budgetMax),
    rent: amountText(c?.need.rentMax),
    temperature: c?.temperature ?? 'warm',
    waiting: c?.waitingForNews ?? false,
    notes: c?.notes ?? '',
    private: c?.private ?? false,
  };
}

const phoneOk = (p: string) => !p.trim() || /^0\d{10}$/.test(normalizePhone(p));

/** فرم ثبت و ویرایش مشتری؛ همان قاعده‌های فرم وب. */
export function ClientForm({ client, submitLabel, onSubmit }: { client?: Client; submitLabel: string; onSubmit: (c: NewClient) => Promise<void> }) {
  const c = useColors();
  const [f, setF] = useState<State>(() => toState(client));
  const [hood, setHood] = useState('');
  const [saving, setSaving] = useState(false);
  const set =
    <K extends keyof State>(k: K) =>
    (v: State[K]) =>
      setF((p) => ({ ...p, [k]: v }));

  const addHood = () => {
    const v = hood.trim();
    if (v && !f.neighborhoods.some((x) => normalizeForSearch(x) === normalizeForSearch(v))) set('neighborhoods')([...f.neighborhoods, v]);
    setHood('');
  };

  const save = async () => {
    if (!f.name.trim()) return Alert.alert('نام مشتری', 'نام مشتری را بنویسید.');
    if (!phoneOk(f.phone)) return Alert.alert('شماره', 'شماره باید ۱۱ رقم باشد و با ۰ شروع شود.');
    const hoods = hood.trim() ? [...f.neighborhoods, hood.trim()] : f.neighborhoods;
    setSaving(true);
    try {
      await onSubmit({
        name: f.name.trim(),
        phone: normalizePhone(f.phone),
        temperature: f.temperature,
        waitingForNews: f.waiting,
        notes: f.notes.trim() || undefined,
        private: f.private,
        need: {
          deal: f.deal,
          kinds: f.kinds,
          neighborhoods: hoods,
          areaMin: parseNum(f.areaMin),
          areaMax: parseNum(f.areaMax),
          bedroomsMin: parseNum(f.bedroomsMin),
          budgetMax: parseAmount(f.budget),
          rentMax: f.deal === 'rent' ? parseAmount(f.rent) : undefined,
        },
      });
    } catch (err) {
      console.error(err);
      setSaving(false);
      Alert.alert('ذخیره نشد', 'دوباره امتحان کنید.');
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 22 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <Group title="مشتری">
          <Row>
            <Field label="نام" req value={f.name} onChange={set('name')} />
            <Field label="موبایل" value={f.phone} onChange={(v) => set('phone')(phoneDigits(v))} keyboard="phone-pad" hint="09…" />
          </Row>
          <Segmented<ClientTemperature> value={f.temperature} onChange={set('temperature')} options={TEMPS} />
          <SwitchRow label="منتظر خبر از شماست" value={f.waiting} onChange={set('waiting')} />
        </Group>

        <Group title="دنبال چه می‌گردد">
          <Segmented<DealType>
            value={f.deal}
            onChange={set('deal')}
            options={[
              { value: 'sale', label: 'خرید' },
              { value: 'rent', label: 'رهن و اجاره' },
              { value: 'full', label: 'رهن کامل' },
            ]}
          />
          <Chips value={f.kinds} options={KINDS} onToggle={(k) => set('kinds')(f.kinds.includes(k) ? f.kinds.filter((x) => x !== k) : [...f.kinds, k])} />
          <View style={{ gap: 6 }}>
            <Label text="محله‌ها" />
            {f.neighborhoods.length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {f.neighborhoods.map((n) => (
                  <Pressable
                    key={n}
                    onPress={() => set('neighborhoods')(f.neighborhoods.filter((x) => x !== n))}
                    accessibilityRole="button"
                    accessibilityLabel={`حذف ${n}`}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                      borderRadius: 999,
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      backgroundColor: c.sel,
                      borderWidth: 1,
                      borderColor: c.selLine,
                    }}
                  >
                    <T size={14} color={c.priText}>
                      {n}
                    </T>
                    <Icon name="x" size={14} color={c.priText} />
                  </Pressable>
                ))}
              </View>
            )}
            <TextInput
              value={hood}
              onChangeText={setHood}
              onSubmitEditing={addHood}
              blurOnSubmit={false}
              returnKeyType="done"
              placeholder={f.neighborhoods.length ? 'محله دیگر' : 'نام محله و زدن «تأیید»'}
              placeholderTextColor={c.faint}
              accessibilityLabel="افزودن محله"
              style={{
                height: 48,
                paddingHorizontal: 14,
                borderRadius: radius.m,
                borderWidth: 1,
                borderColor: c.line2,
                backgroundColor: c.paper,
                color: c.ink,
                fontFamily: font.regular,
                fontSize: 16,
                textAlign: 'right',
              }}
            />
          </View>
          <Row>
            <Field label="متراژ از" value={f.areaMin} onChange={set('areaMin')} keyboard="number-pad" />
            <Field label="تا" value={f.areaMax} onChange={set('areaMax')} keyboard="number-pad" />
            <Field label="حداقل خواب" value={f.bedroomsMin} onChange={set('bedroomsMin')} keyboard="number-pad" />
          </Row>
          <MoneyField
            label={f.deal === 'sale' ? 'حداکثر قیمت' : f.deal === 'rent' ? 'حداکثر ودیعه' : 'حداکثر مبلغ رهن'}
            value={f.budget}
            onChange={set('budget')}
          />
          {f.deal === 'rent' && <MoneyField label="حداکثر اجارهٔ ماهانه" value={f.rent} onChange={set('rent')} />}
        </Group>

        <Group title="یادداشت">
          <Field label="یادداشت داخلی" value={f.notes} onChange={set('notes')} multiline />
          <SwitchRow label="خصوصی" note="فقط خودتان این مشتری را می‌بینید." value={f.private} onChange={set('private')} />
        </Group>

        <Button title={saving ? 'در حال ذخیره…' : submitLabel} icon="check" onPress={() => void save()} disabled={saving} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
