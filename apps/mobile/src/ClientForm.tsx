import { useState } from 'react';
import { Alert, Pressable, Switch, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import {
  normalizeForSearch,
  normalizePhone,
  type Client,
  type ClientDraft,
  type ClientTemperature,
  type DealType,
  type NewClient,
  type PropertyKind,
} from '@kelid/core';
import type { IconName } from '@kelid/ui/icons';
import { phoneDigits } from './auth/api';
import { useQuery } from './data';
import { FillAssistant } from './fill';
import { Field, FormPage, MoneyField, OptionCards, Section, amountText, mix, numText, parseAmount, parseNum } from './form';
import { Icon, Segmented, T } from './ui';
import { dealColor, font, useColors } from './theme';

const KINDS: Array<{ value: PropertyKind; label: string; icon: IconName }> = [
  { value: 'apartment', label: 'آپارتمان', icon: 'kindApartment' },
  { value: 'villa', label: 'ویلایی', icon: 'kindVilla' },
  { value: 'shop', label: 'مغازه', icon: 'kindShop' },
  { value: 'office', label: 'دفتر کار', icon: 'kindOffice' },
  { value: 'land', label: 'زمین', icon: 'kindLand' },
];

const DEALS: Array<{ value: DealType; icon: IconName; label: string; hint: string }> = [
  { value: 'sale', icon: 'dealSale', label: 'خرید', hint: 'دنبال ملک برای خرید' },
  { value: 'rent', icon: 'dealRent', label: 'رهن و اجاره', hint: 'ودیعه و اجاره ماهانه' },
  { value: 'full', icon: 'dealFull', label: 'رهن کامل', hint: 'فقط ودیعه، بی اجاره' },
];

export const TEMPS: Array<{ value: ClientTemperature; label: string }> = [
  { value: 'hot', label: 'جدی و فوری' },
  { value: 'warm', label: 'معمولی' },
  { value: 'cold', label: 'فعلاً دست نگه داشته' },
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

/** فقط آنچه در متن آمده روی فرم می‌نشیند؛ محله‌های تازه کنار محله‌های قبلی می‌آیند (withDraft وب). */
function withDraft(f: State, d: ClientDraft): State {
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
const PHONE_MSG = 'شماره باید ۱۱ رقم باشد و با ۰ شروع شود؛ مثلاً ۰۹۱۲۳۴۵۶۷۸۹.';

/** فرم ثبت و ویرایش مشتری (ClientForm وب روی گوشی): همان بخش‌های شماره‌دار و دکمهٔ ثبتِ پایین. */
export function ClientForm({ client, onSubmit }: { client?: Client; onSubmit: (c: NewClient) => Promise<void> }) {
  const c = useColors();
  const [f, setF] = useState<State>(() => toState(client));
  const [beforeFill, setBeforeFill] = useState<State | null>(null);
  const [hood, setHood] = useState('');
  const [saving, setSaving] = useState(false);
  const [nameErr, setNameErr] = useState(false);
  const [phoneErr, setPhoneErr] = useState(false);
  const known = useQuery('client-form', async (s) => ({
    clients: await s.listClients(),
    hoods: [...new Set((await s.listListings()).map((l) => l.neighborhood).filter(Boolean))],
  }));
  const set =
    <K extends keyof State>(k: K) =>
    (v: State[K]) =>
      setF((p) => ({ ...p, [k]: v }));
  const addHood = (v0: string) => {
    const v = v0.trim();
    if (v && !f.neighborhoods.some((x) => normalizeForSearch(x) === normalizeForSearch(v))) set('neighborhoods')([...f.neighborhoods, v]);
    setHood('');
  };
  const picked = new Set(f.neighborhoods.map(normalizeForSearch));
  const suggestions = (known?.hoods ?? [])
    .filter((h) => !picked.has(normalizeForSearch(h)) && (!hood.trim() || normalizeForSearch(h).includes(normalizeForSearch(hood))))
    .slice(0, 8);
  const phoneNorm = normalizePhone(f.phone);
  const duplicate = phoneNorm.length === 11 ? known?.clients.find((x) => x.id !== client?.id && normalizePhone(x.phone) === phoneNorm) : undefined;

  const save = async () => {
    if (saving) return;
    const badName = !f.name.trim();
    const badPhone = !phoneOk(f.phone);
    setNameErr(badName);
    setPhoneErr(badPhone);
    if (badName || badPhone) return Alert.alert(badName ? NAME_MSG : 'شماره درست نیست.', badName ? '' : PHONE_MSG);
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
  const back = () => (router.canGoBack() ? router.back() : router.navigate('/clients'));
  const leave = () => {
    if (JSON.stringify(f) === JSON.stringify(toState(client)) && !hood.trim()) return back();
    Alert.alert('تغییرات ذخیره نشده', 'اگر بیرون بروید، آنچه نوشته‌اید پاک می‌شود.', [
      { text: 'ماندن', style: 'cancel' },
      { text: 'بیرون رفتن', style: 'destructive', onPress: back },
    ]);
  };
  const third = (label: string, k: 'areaMin' | 'areaMax' | 'bedroomsMin', max: number) => (
    <View style={{ width: '33.33%', paddingHorizontal: 7 }}>
      <Field label={label} value={f[k]} onChange={(v) => set(k)(v.replace(/\D/g, '').slice(0, max))} keyboard="number-pad" />
    </View>
  );

  return (
    <FormPage
      title={client ? `ویرایش ${client.name}` : 'مشتری جدید'}
      onBack={leave}
      submitLabel={client ? 'ذخیره تغییرات' : 'ثبت مشتری'}
      saving={saving}
      onSave={() => void save()}
    >
      {!client && (
        <FillAssistant
          form="client"
          onDraft={(d) => {
            setBeforeFill((b) => b ?? f);
            setF((x) => withDraft(x, d));
            if (d.name) setNameErr(false);
          }}
          onUndo={() => {
            if (beforeFill) setF(beforeFill);
            setBeforeFill(null);
          }}
        />
      )}

      <Section legend="۱. چه کسی است؟">
        <Field
          label="نام"
          req
          value={f.name}
          onChange={(v) => {
            set('name')(v);
            if (nameErr) setNameErr(false);
          }}
          hint="مثلاً آقای کریمی"
          error={nameErr ? NAME_MSG : undefined}
        />
        <Field
          label="شماره تماس"
          value={f.phone}
          onChange={(v) => {
            const d = phoneDigits(v);
            set('phone')(d);
            if (phoneErr && phoneOk(d)) setPhoneErr(false);
          }}
          keyboard="phone-pad"
          hint="0912 345 6789"
          error={phoneErr ? PHONE_MSG : undefined}
        />
        {duplicate && (
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 10,
              paddingVertical: 10,
              paddingHorizontal: 14,
              borderRadius: 12,
              backgroundColor: c.warnTint,
            }}
          >
            <Icon name="warn" size={16} color={c.warn} />
            <T size={14} w="semibold" color={c.warn} style={{ flex: 1 }}>
              این شماره برای «{duplicate.name}» ثبت شده است.
            </T>
            <Pressable onPress={() => router.push(`/clients/${duplicate.id}`)} accessibilityRole="link">
              <T size={14} w="semibold" color={c.priText}>
                باز کردن پرونده او
              </T>
            </Pressable>
          </View>
        )}
      </Section>

      <Section legend="۲. دنبال چه می‌گردد؟">
        <OptionCards<DealType> label="نوع معامله" value={f.deal} onChange={set('deal')} options={DEALS.map((d) => ({ ...d, color: dealColor(c, d.value) }))} />
        <T size={14} w="semibold" color={c.ink2}>
          نوع ملک{' '}
          <T size={13} color={c.mute}>
            هیچ‌کدام = فرقی ندارد
          </T>
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4, rowGap: 8 }}>
          {KINDS.map((k) => {
            const on = f.kinds.includes(k.value);
            return (
              <View key={k.value} style={{ width: '33.33%', paddingHorizontal: 4 }}>
                <Pressable
                  onPress={() => set('kinds')(on ? f.kinds.filter((x) => x !== k.value) : [...f.kinds, k.value])}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={k.label}
                  style={{
                    alignItems: 'center',
                    gap: 8,
                    paddingTop: 14,
                    paddingBottom: 12,
                    paddingHorizontal: 6,
                    borderRadius: 16,
                    borderWidth: on ? 2 : 1,
                    borderColor: on ? c.pri : c.line2,
                    backgroundColor: on ? mix(c.pri, c.paper, 0.07) : c.paper,
                  }}
                >
                  {on && (
                    <View
                      style={{
                        position: 'absolute',
                        top: 6,
                        left: 6,
                        width: 20,
                        height: 20,
                        borderRadius: 10,
                        backgroundColor: c.pri,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Icon name="check" size={12} color={c.priInk} thick />
                    </View>
                  )}
                  <View
                    style={{ width: 44, height: 44, borderRadius: 13, backgroundColor: on ? c.pri : c.sunk, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Icon name={k.icon} size={24} color={on ? c.priInk : c.ink2} />
                  </View>
                  <T size={14} w={on ? 'semibold' : 'regular'}>
                    {k.label}
                  </T>
                </Pressable>
              </View>
            );
          })}
        </View>
      </Section>

      <Section legend="۳. کجا؟">
        {f.neighborhoods.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {f.neighborhoods.map((n) => (
              <View
                key={n}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 2,
                  height: 28,
                  paddingRight: 11,
                  paddingLeft: 4,
                  borderRadius: 99,
                  backgroundColor: c.priTint,
                }}
              >
                <T size={14} w="semibold" color={c.priText}>
                  {n}
                </T>
                <Pressable
                  onPress={() => set('neighborhoods')(f.neighborhoods.filter((x) => x !== n))}
                  accessibilityRole="button"
                  accessibilityLabel={`حذف ${n}`}
                  hitSlop={8}
                  style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Icon name="x" size={14} color={c.priText} />
                </Pressable>
              </View>
            ))}
          </View>
        )}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            value={hood}
            onChangeText={setHood}
            onSubmitEditing={() => addHood(hood)}
            placeholder={f.neighborhoods.length ? 'محله دیگر' : 'نام محله؛ اگر فرقی ندارد خالی بگذارید'}
            placeholderTextColor={c.faint}
            accessibilityLabel="افزودن محله"
            style={{
              flex: 1,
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
            onPress={() => addHood(hood)}
            disabled={!hood.trim()}
            accessibilityRole="button"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              height: 50,
              paddingHorizontal: 16,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: c.line2,
              opacity: hood.trim() ? 1 : 0.45,
            }}
          >
            <Icon name="plus" size={16} color={c.ink} />
            <T w="semibold">افزودن</T>
          </Pressable>
        </View>
        {suggestions.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            <T size={13} color={c.mute}>
              از فایل‌های شما:
            </T>
            {suggestions.map((n) => (
              <Pressable
                key={n}
                onPress={() => addHood(n)}
                accessibilityRole="button"
                style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 28, paddingHorizontal: 11, borderRadius: 99, backgroundColor: c.sunk }}
              >
                <Icon name="plus" size={14} color={c.ink2} />
                <T size={13} w="semibold" color={c.ink2}>
                  {n}
                </T>
              </Pressable>
            ))}
          </View>
        )}
      </Section>

      <Section legend="۴. اندازه">
        <View style={{ flexDirection: 'row', marginHorizontal: -7 }}>
          {third('متراژ از', 'areaMin', 6)}
          {third('متراژ تا', 'areaMax', 6)}
          {third('حداقل خواب', 'bedroomsMin', 2)}
        </View>
      </Section>

      <Section legend="۵. بودجه">
        {f.deal === 'sale' && <MoneyField label="حداکثر قیمت (تومان)" value={f.budget} onChange={set('budget')} example="8,500,000,000" />}
        {f.deal === 'rent' && (
          <>
            <MoneyField label="حداکثر ودیعه (تومان)" value={f.budget} onChange={set('budget')} example="500,000,000" />
            <MoneyField label="حداکثر اجاره ماهانه (تومان)" value={f.rent} onChange={set('rent')} example="25,000,000" />
          </>
        )}
        {f.deal === 'full' && <MoneyField label="حداکثر مبلغ رهن (تومان)" value={f.budget} onChange={set('budget')} example="2,000,000,000" />}
      </Section>

      <Section legend="۶. پیگیری">
        <View style={{ gap: 12 }}>
          <T size={14} w="semibold" color={c.ink2}>
            چقدر جدی است؟
          </T>
          <Segmented<ClientTemperature> value={f.temperature} onChange={set('temperature')} options={TEMPS} tight />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Switch value={f.waiting} onValueChange={set('waiting')} trackColor={{ true: c.pri }} accessibilityLabel="منتظر خبر از شماست" />
          <T size={14} style={{ flex: 1 }}>
            منتظر خبر از شماست{'  '}
            <T size={13} color={c.mute}>
              بالای فهرست مشتری‌ها می‌آید
            </T>
          </T>
        </View>
        <Field label="یادداشت" tag="فقط برای دفتر" value={f.notes} onChange={set('notes')} multiline />
      </Section>

      <Section legend="۷. چه کسی ببیند؟">
        <OptionCards<'public' | 'private'>
          label="چه کسی این مشتری را ببیند"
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
