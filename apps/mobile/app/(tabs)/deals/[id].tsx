import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Pressable, ScrollView, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import {
  DEAL_STAGES,
  addDays,
  checklistFor,
  dealCommission,
  formatJalaliDay,
  formatToman,
  listingPlace,
  listingTitle,
  suggestedCommission,
  tehranDayKey,
  toFaDigits,
  type Client,
  type Deal,
  type DealPatch,
  type DealStage,
  type KelidStore,
  type Listing,
} from '@kelid/core';
import { useQuery, useStore } from '../../../src/data';
import { Field, Group, MoneyField, amountText, parseAmount } from '../../../src/form';
import { MonthGrid } from '../../../src/MonthGrid';
import { Picker } from '../../../src/Picker';
import { STAGE_LABEL, useMoveDeal } from '../../../src/deals';
import { useToast } from '../../../src/Toast';
import { Button, Card, Icon, Plaque, T } from '../../../src/ui';
import { useColors } from '../../../src/theme';

type Data = { deal: Deal | null; listings: Listing[]; clients: Client[] };

/** پروندهٔ یک معامله (DealPanel وب): مرحله، مبلغ و کمیسیون، روز محضر، چک‌لیست قرارداد و یادداشت. */
export default function DealScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useQuery(`deal:${id}`, async (s: KelidStore): Promise<Data> => {
    const [deals, listings, clients] = await Promise.all([s.listDeals(), s.listListings(), s.listClients()]);
    return { deal: deals.find((d) => d.id === id) ?? null, listings, clients };
  });
  if (!data) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  if (!data.deal)
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <T color={c.mute}>این معامله پیدا نشد.</T>
      </View>
    );
  return <DealView key={data.deal.id} d={data.deal} data={data} />;
}

function DealView({ d, data }: { d: Deal; data: Data }) {
  const c = useColors();
  const store = useStore();
  const toast = useToast();
  const move = useMoveDeal();
  const l = data.listings.find((x) => x.id === d.listingId);
  const cl = d.clientId ? data.clients.find((x) => x.id === d.clientId) : undefined;
  const type = l?.deal ?? 'sale';
  const [price, setPrice] = useState(amountText(d.price));
  const [rent, setRent] = useState(amountText(d.rent));
  const [buyer, setBuyer] = useState(amountText(d.commissionBuyer));
  const [seller, setSeller] = useState(amountText(d.commissionSeller));
  const [notes, setNotes] = useState(d.notes ?? '');
  const [picker, setPicker] = useState(false);
  const [month, setMonth] = useState(d.dueDay ?? tehranDayKey());
  const today = tehranDayKey();

  const save = (patch: DealPatch) => store.updateDeal(d.id, patch).catch(() => Alert.alert('ذخیره نشد', 'دوباره امتحان کنید.'));
  const fields: DealPatch = {
    price: parseAmount(price),
    rent: type === 'rent' ? parseAmount(rent) : undefined,
    commissionBuyer: parseAmount(buyer),
    commissionSeller: parseAmount(seller),
    notes: notes.trim() || undefined,
  };
  const dirty = (Object.keys(fields) as Array<keyof DealPatch>).some((k) => fields[k] !== d[k as keyof Deal]);
  const fee = suggestedCommission(type, parseAmount(price), parseAmount(rent));

  const stageChip = (stage: DealStage, label: string) => {
    const on = d.stage === stage;
    return (
      <Pressable
        key={stage}
        onPress={() => void move(d, l, stage)}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        style={{
          paddingHorizontal: 14,
          paddingVertical: 8,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: on ? c.selLine : c.line,
          backgroundColor: on ? c.sel : c.paper,
        }}
      >
        <T size={14} w={on ? 'semibold' : 'regular'} color={on ? c.priText : c.ink2}>
          {label}
        </T>
      </Pressable>
    );
  };

  const remove = () =>
    Alert.alert('این معامله حذف شود؟', 'فایل و مشتری سر جایشان می‌مانند.', [
      { text: 'نه', style: 'cancel' },
      {
        text: 'حذف',
        style: 'destructive',
        onPress: async () => {
          await store.archiveDeal(d.id);
          router.back();
          toast('معامله حذف شد', { label: 'برگرداندن', run: () => void store.restoreDeal(d.id) });
        },
      },
    ]);

  const done = new Set(d.checklist);
  const steps = checklistFor(type);

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ title: STAGE_LABEL[d.stage] }} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 22 }} keyboardShouldPersistTaps="handled">
        {l && (
          <Card
            onPress={() => router.push(`/files/${l.id}`)}
            label={listingTitle(l)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}
          >
            <Plaque value={l.plaque} deal={l.deal} small />
            <View style={{ flex: 1 }}>
              <T w="semibold" numberOfLines={1}>
                {listingTitle(l)}
              </T>
              <T size={13} color={c.mute} numberOfLines={1}>
                {listingPlace(l)}
              </T>
            </View>
            <Icon name="chl" size={18} color={c.faint} />
          </Card>
        )}

        <Group title="مشتری">
          {cl ? (
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 }}>
              <Pressable onPress={() => router.push(`/clients/${cl.id}`)} accessibilityRole="link" style={{ flex: 1 }}>
                <T w="semibold">{cl.name}</T>
                {!!cl.phone && (
                  <T size={13} color={c.mute}>
                    {toFaDigits(cl.phone)}
                  </T>
                )}
              </Pressable>
              {!!cl.phone && (
                <Pressable
                  onPress={() => void Linking.openURL(`tel:${cl.phone}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`تماس با ${cl.name}`}
                  style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.priTint, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Icon name="phone" size={18} color={c.priText} />
                </Pressable>
              )}
            </Card>
          ) : (
            <Picker
              label="انتخاب مشتری"
              value=""
              onChange={(v) => v && void save({ clientId: v })}
              options={data.clients.map((x) => ({ value: x.id, label: x.name, hint: toFaDigits(x.phone) }))}
            />
          )}
        </Group>

        <Group title="مرحله">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {DEAL_STAGES.map((s) => stageChip(s.id, s.label))}
            {stageChip('lost', STAGE_LABEL.lost)}
          </View>
          <T size={13} color={c.mute}>
            {d.stage === 'lost' ? 'این معامله از خط بیرون رفته؛ با زدن یک مرحله برمی‌گردد.' : DEAL_STAGES.find((s) => s.id === d.stage)?.hint}
          </T>
        </Group>

        <Group title="مبلغ و کمیسیون">
          <MoneyField label={type === 'sale' ? 'قیمت توافقی' : 'ودیعه'} value={price} onChange={setPrice} />
          {type === 'rent' && <MoneyField label="اجارهٔ ماهانه" value={rent} onChange={setRent} />}
          <MoneyField label={type === 'sale' ? 'کمیسیون از خریدار' : 'کمیسیون از مستأجر'} value={buyer} onChange={setBuyer} />
          <MoneyField label={type === 'sale' ? 'کمیسیون از فروشنده' : 'کمیسیون از موجر'} value={seller} onChange={setSeller} />
          {!!fee && (
            <Pressable onPress={() => (setBuyer(amountText(fee)), setSeller(amountText(fee)))} accessibilityRole="button">
              <T size={13} color={c.priText}>
                پیشنهاد: از هر طرف {formatToman(fee)} (بزنید تا پر شود)
              </T>
            </Pressable>
          )}
          <T size={14} color={c.ink2}>
            جمع کمیسیون: {formatToman(dealCommission({ commissionBuyer: parseAmount(buyer), commissionSeller: parseAmount(seller) }))}
          </T>
          <Field label="یادداشت" value={notes} onChange={setNotes} multiline hint="شرایط پرداخت، قول‌ها…" />
          {dirty && <Button title="ذخیره" icon="check" onPress={() => void save(fields).then(() => toast('ذخیره شد'))} />}
        </Group>

        <Group title={`روز محضر: ${d.dueDay ? formatJalaliDay(d.dueDay) : 'تعیین نشده'}`}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[
              [today, 'امروز'],
              [addDays(today, 1), 'فردا'],
              [addDays(today, 7), 'هفتهٔ بعد'],
            ].map(([k, label]) => (
              <Button key={k} title={label!} kind={d.dueDay === k ? 'pri' : 'ghost'} onPress={() => void save({ dueDay: k })} />
            ))}
            <Button title={picker ? 'بستن تقویم' : 'روز دیگر'} kind="ghost" icon="cal" onPress={() => setPicker(!picker)} />
          </View>
          {picker && (
            <Card style={{ padding: 12 }}>
              <MonthGrid
                month={month}
                selected={d.dueDay ?? ''}
                onPick={(k) => {
                  setPicker(false);
                  void save({ dueDay: k });
                }}
                onMonth={setMonth}
              />
            </Card>
          )}
          {d.dueDay && (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button
                title="قرار امضا در تقویم"
                kind="ghost"
                icon="plus"
                onPress={() =>
                  router.push({ pathname: '/visit', params: { kind: 'signing', day: d.dueDay, listingId: d.listingId, clientId: d.clientId ?? '' } })
                }
              />
              <Button title="بدون روز" kind="ghost" onPress={() => void save({ dueDay: undefined })} />
            </View>
          )}
        </Group>

        <Group title={`چک‌لیست قرارداد · ${toFaDigits(steps.filter((s) => done.has(s.id)).length)} از ${toFaDigits(steps.length)}`}>
          <Card>
            {steps.map((s, i) => {
              const on = done.has(s.id);
              return (
                <Pressable
                  key={s.id}
                  onPress={() => void save({ checklist: on ? d.checklist.filter((x) => x !== s.id) : [...d.checklist, s.id] })}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderTopWidth: i ? 1 : 0, borderColor: c.line }}
                >
                  <View
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 7,
                      borderWidth: 1.5,
                      borderColor: on ? c.pri : c.line,
                      backgroundColor: on ? c.pri : 'transparent',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {on && <Icon name="check" size={16} color={c.priInk} thick />}
                  </View>
                  <T style={{ flex: 1 }} color={on ? c.mute : c.ink}>
                    {s.label}
                  </T>
                </Pressable>
              );
            })}
          </Card>
        </Group>

        <Button title="حذف معامله" kind="ghost" icon="trash" onPress={remove} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
