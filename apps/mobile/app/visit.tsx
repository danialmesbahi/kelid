import { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import {
  addDays,
  formatJalaliDay,
  formatPlaque,
  listingTitle,
  tehranDayKey,
  tehranIso,
  tehranTimeOf,
  toFaDigits,
  type KelidStore,
  type VisitKind,
} from '@kelid/core';
import { useQuery, useStore } from '../src/data';
import { Field, Group, Label, Row, SwitchRow } from '../src/form';
import { MonthGrid } from '../src/MonthGrid';
import { Picker } from '../src/Picker';
import { VISIT_KINDS } from '../src/VisitRow';
import { useToast } from '../src/Toast';
import { Button, Segmented, T } from '../src/ui';
import { useColors } from '../src/theme';

const DURATIONS = [30, 60, 90, 120];
const HOURS = Array.from({ length: 15 }, (_, i) => i + 8);
const MINUTES = ['00', '15', '30', '45'];

function suggest(kind: VisitKind, who: string, file: string): string {
  if (kind === 'visit') return who ? `بازدید با ${who}` : file ? `بازدید ${file}` : '';
  if (kind === 'call') return who ? `تماس با ${who}` : file ? `تماس با مالک ${file}` : '';
  if (kind === 'signing') return who ? `امضای قرارداد با ${who}` : file ? `امضای قرارداد ${file}` : '';
  return '';
}

/** قرار تازه یا ویرایش قرار (مثل VisitDialog وب). */
export default function VisitScreen() {
  const c = useColors();
  const p = useLocalSearchParams<{ id?: string; day?: string; listingId?: string; clientId?: string; kind?: VisitKind }>();
  const store = useStore();
  const toast = useToast();
  const load = useCallback(
    async (s: KelidStore) => {
      const [visit, listings, clients] = await Promise.all([p.id ? s.getVisit(p.id) : undefined, s.listListings(), s.listClients()]);
      return { visit: visit ?? null, listings, clients };
    },
    [p.id],
  );
  const data = useQuery(`visit-form:${p.id ?? 'new'}`, load);
  if (!data) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  return <VisitForm key={data.visit?.id ?? 'new'} data={data} initial={p} store={store} toast={toast} />;
}

function VisitForm({
  data,
  initial,
  store,
  toast,
}: {
  data: {
    visit: Awaited<ReturnType<KelidStore['getVisit']>> | null;
    listings: Awaited<ReturnType<KelidStore['listListings']>>;
    clients: Awaited<ReturnType<KelidStore['listClients']>>;
  };
  initial: { day?: string; listingId?: string; clientId?: string; kind?: VisitKind };
  store: KelidStore;
  toast: ReturnType<typeof useToast>;
}) {
  const c = useColors();
  const v = data.visit;
  const [kind, setKind] = useState<VisitKind>(v?.kind ?? initial.kind ?? 'visit');
  const [title, setTitle] = useState(v?.title ?? '');
  const [listingId, setListingId] = useState(v?.listingId ?? initial.listingId ?? '');
  const [clientId, setClientId] = useState(v?.clientId ?? initial.clientId ?? '');
  const [day, setDay] = useState(v ? tehranDayKey(new Date(v.startsAt)) : (initial.day ?? tehranDayKey()));
  const [month, setMonth] = useState(day);
  const start = v ? tehranTimeOf(v.startsAt) : '10:00';
  const [hour, setHour] = useState(Number(start.slice(0, 2)));
  const [minute, setMinute] = useState(MINUTES.includes(start.slice(3)) ? start.slice(3) : '00');
  const [duration, setDuration] = useState(v ? Math.max(15, Math.round((Date.parse(v.endsAt) - Date.parse(v.startsAt)) / 60_000)) : 60);
  const [done, setDone] = useState(v?.done ?? false);
  const [saving, setSaving] = useState(false);

  const l = data.listings.find((x) => x.id === listingId);
  const who = data.clients.find((x) => x.id === clientId)?.name ?? '';
  const suggested = suggest(kind, who, l ? `فایل ${formatPlaque(l.plaque)}` : '');
  const today = tehranDayKey();

  const save = async () => {
    const finalTitle = title.trim() || suggested;
    if (!finalTitle) return Alert.alert('عنوان قرار', 'یک عنوان بنویسید یا فایل یا مشتری را انتخاب کنید.');
    const startsAt = tehranIso(day, `${String(hour).padStart(2, '0')}:${minute}`);
    const input = {
      kind,
      title: finalTitle,
      startsAt,
      endsAt: new Date(Date.parse(startsAt) + duration * 60_000).toISOString(),
      listingId: listingId || undefined,
      clientId: clientId || undefined,
      done,
    };
    setSaving(true);
    try {
      if (v) await store.updateVisit(v.id, input);
      else await store.addVisit(input);
      router.back();
      toast(v ? 'قرار ذخیره شد' : `قرار ${formatJalaliDay(day)} ثبت شد`);
    } catch (e) {
      console.error(e);
      setSaving(false);
      Alert.alert('ذخیره نشد', 'دوباره امتحان کنید.');
    }
  };

  const chip = (on: boolean) => ({
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: on ? c.selLine : c.line,
    backgroundColor: on ? c.sel : c.paper,
  });

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ title: v ? 'ویرایش قرار' : 'قرار تازه' }} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 22 }} keyboardShouldPersistTaps="handled">
        <Group title="قرار">
          <Segmented<VisitKind> value={kind} onChange={setKind} options={VISIT_KINDS} />
          <Field label="عنوان" value={title} onChange={setTitle} hint={suggested || 'مثلاً پیگیری سند'} />
          <Row>
            <Picker
              label="فایل"
              value={listingId}
              onChange={setListingId}
              options={[
                { value: '', label: 'بدون فایل' },
                ...data.listings.map((x) => ({ value: x.id, label: listingTitle(x), hint: `${formatPlaque(x.plaque)} · ${x.neighborhood}` })),
              ]}
            />
            <Picker
              label="مشتری"
              value={clientId}
              onChange={setClientId}
              options={[{ value: '', label: 'بدون مشتری' }, ...data.clients.map((x) => ({ value: x.id, label: x.name, hint: toFaDigits(x.phone) }))]}
            />
          </Row>
        </Group>

        <Group title={`روز: ${formatJalaliDay(day)}`}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[
              [today, 'امروز'],
              [addDays(today, 1), 'فردا'],
              [addDays(today, 2), 'پس‌فردا'],
            ].map(([k, label]) => (
              <Pressable key={k} onPress={() => (setDay(k!), setMonth(k!))} accessibilityRole="button" style={chip(day === k)}>
                <T size={14} color={day === k ? c.priText : c.ink2}>
                  {label}
                </T>
              </Pressable>
            ))}
          </View>
          <MonthGrid month={month} selected={day} onPick={setDay} onMonth={setMonth} />
        </Group>

        <Group title="ساعت">
          <Label text={`شروع: ${toFaDigits(`${hour}:${minute}`)}`} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {HOURS.map((h) => (
              <Pressable key={h} onPress={() => setHour(h)} accessibilityRole="button" style={chip(hour === h)}>
                <T size={14} color={hour === h ? c.priText : c.ink2}>
                  {toFaDigits(h)}
                </T>
              </Pressable>
            ))}
          </ScrollView>
          <Segmented<string> value={minute} onChange={setMinute} options={MINUTES.map((m) => ({ value: m, label: `:${toFaDigits(m)}` }))} />
          <Segmented<string>
            value={String(duration)}
            onChange={(d) => setDuration(Number(d))}
            options={DURATIONS.map((d) => ({ value: String(d), label: d < 60 ? `${toFaDigits(d)} دقیقه` : `${toFaDigits(d / 60)} ساعت` }))}
          />
        </Group>

        {v && <SwitchRow label="انجام شد" value={done} onChange={setDone} />}
        <Button title={saving ? 'در حال ذخیره…' : v ? 'ذخیره' : 'ثبت قرار'} icon="check" onPress={() => void save()} disabled={saving} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
