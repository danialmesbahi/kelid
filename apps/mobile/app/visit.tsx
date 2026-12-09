import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, KeyboardAvoidingView, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  addDays,
  formatJalaliDay,
  formatPlaque,
  listingTitle,
  tehranDayKey,
  tehranIso,
  tehranTimeOf,
  toFaDigits,
  type Client,
  type KelidStore,
  type Listing,
  type VisitKind,
} from '@kelid/core';
import { useQuery, useStore } from '../src/data';
import { Label } from '../src/form';
import { Picker } from '../src/Picker';
import { useToast } from '../src/Toast';
import { CheckBox, Icon, Plaque, Segmented, T } from '../src/ui';
import { JalaliPicker, TimePicker } from '../src/when';
import { font, useColors } from '../src/theme';

const KINDS: Array<{ value: VisitKind; label: string }> = [
  { value: 'visit', label: 'بازدید' },
  { value: 'call', label: 'تماس' },
  { value: 'signing', label: 'قرارداد' },
  { value: 'task', label: 'کار' },
];
const DURATIONS = [30, 60, 90, 120];

/** عنوان پیش‌فرض از نوع قرار و نام مشتری یا پلاک فایل؛ کاربر می‌تواند خودش بنویسد. */
function autoTitle(kind: VisitKind, client?: Client, listing?: Listing): string {
  const who = client?.name;
  const file = listing ? `فایل ${formatPlaque(listing.plaque)}` : '';
  if (kind === 'visit') return who ? `بازدید با ${who}` : file ? `بازدید ${file}` : '';
  if (kind === 'call') return who ? `تماس با ${who}` : file ? `تماس با مالک ${file}` : '';
  if (kind === 'signing') return who ? `امضای قرارداد با ${who}` : file ? `امضای قرارداد ${file}` : '';
  return '';
}

/** ساعت گرد بعدی به وقت تهران، برای قرار تازه. */
function defaultStart(): { day: string; time: string } {
  const [h = 9] = tehranTimeOf(new Date().toISOString()).split(':').map(Number);
  if (h >= 21) return { day: addDays(tehranDayKey(), 1), time: '09:00' };
  return { day: tehranDayKey(), time: `${String(h + 1).padStart(2, '0')}:00` };
}

type Params = { id?: string; day?: string; time?: string; listingId?: string; clientId?: string; kind?: VisitKind };

/** قرار تازه یا ویرایش قرار: برگه‌ای از پایین روی صفحهٔ قبلی (VisitDialog وب روی گوشی). */
export default function VisitScreen() {
  const c = useColors();
  const p = useLocalSearchParams<Params>();
  const load = useCallback(
    async (s: KelidStore) => {
      const [visit, listings, clients] = await Promise.all([p.id ? s.getVisit(p.id) : undefined, s.listListings(), s.listClients()]);
      return { visit: visit ?? null, listings, clients };
    },
    [p.id],
  );
  const data = useQuery(`visit-form:${p.id ?? 'new'}`, load);
  const fade = useRef(new Animated.Value(0)).current;
  const y = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      Animated.parallel([
        Animated.timing(fade, { toValue: 1, duration: reduce ? 0 : 180, useNativeDriver: true }),
        Animated.timing(y, { toValue: 0, duration: reduce ? 0 : 340, useNativeDriver: true }),
      ]).start();
    });
  }, [fade, y]);
  const close = () => router.back();
  const { height } = useWindowDimensions();
  const top = useSafeAreaInsets().top;
  return (
    <View style={{ flex: 1 }}>
      <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.38)', opacity: fade }}>
        <Pressable style={{ flex: 1 }} onPress={close} accessibilityLabel="بستن" />
      </Animated.View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }} pointerEvents="box-none">
        <Animated.View
          accessibilityViewIsModal
          style={{
            maxHeight: height - Math.max(24, top),
            backgroundColor: c.paper,
            borderTopLeftRadius: 22,
            borderTopRightRadius: 22,
            transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [0, 800] }) }],
          }}
        >
          {data ? <VisitForm key={data.visit?.id ?? 'new'} data={data} initial={p} onClose={close} /> : <View style={{ height: 420 }} />}
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

function VisitForm({
  data,
  initial,
  onClose,
}: {
  data: {
    visit: Awaited<ReturnType<KelidStore['getVisit']>> | null;
    listings: Listing[];
    clients: Client[];
  };
  initial: Params;
  onClose: () => void;
}) {
  const c = useColors();
  const store = useStore();
  const toast = useToast();
  const bottom = useSafeAreaInsets().bottom;
  const visit = data.visit;
  const [fresh] = useState(() => {
    const d = defaultStart();
    return initial.day ? { day: initial.day, time: initial.time ?? (initial.day === d.day ? d.time : '09:00') } : d;
  });
  const [kind, setKind] = useState<VisitKind>(visit?.kind ?? initial.kind ?? 'visit');
  const [title, setTitle] = useState(visit?.title ?? '');
  const [day, setDay] = useState(visit ? tehranDayKey(new Date(visit.startsAt)) : fresh.day);
  const [time, setTime] = useState(visit ? tehranTimeOf(visit.startsAt) : fresh.time);
  const [duration, setDuration] = useState(visit ? Math.max(15, Math.round((Date.parse(visit.endsAt) - Date.parse(visit.startsAt)) / 60_000)) : 60);
  const [listingId, setListingId] = useState(visit?.listingId ?? initial.listingId ?? '');
  const [clientId, setClientId] = useState(visit?.clientId ?? initial.clientId ?? '');
  const [done, setDone] = useState(visit?.done ?? false);
  const [error, setError] = useState('');
  const [calendarOpen, setCalendarOpen] = useState(false);
  const saving = useRef(false);

  const listing = data.listings.find((l) => l.id === listingId);
  const client = data.clients.find((x) => x.id === clientId);
  const suggested = autoTitle(kind, client, listing);
  const today = tehranDayKey();
  const quickDays = [
    { k: today, l: 'امروز' },
    { k: addDays(today, 1), l: 'فردا' },
    { k: addDays(today, 2), l: 'پس‌فردا' },
  ];
  const customDay = !quickDays.some((q) => q.k === day);

  const submit = async () => {
    const finalTitle = title.trim() || suggested;
    if (!finalTitle) return setError('یک عنوان کوتاه بنویسید.');
    if (saving.current) return;
    const startsAt = tehranIso(day, time);
    const input = {
      kind,
      title: finalTitle,
      startsAt,
      endsAt: new Date(Date.parse(startsAt) + duration * 60_000).toISOString(),
      listingId: listingId || undefined,
      clientId: clientId || undefined,
      done,
    };
    saving.current = true;
    try {
      if (visit) await store.updateVisit(visit.id, input);
      else await store.addVisit(input);
    } catch (err) {
      saving.current = false;
      setError(err instanceof Error ? err.message : 'ذخیره نشد؛ دوباره تلاش کنید.');
      return;
    }
    const when = day === today ? 'امروز' : day === addDays(today, 1) ? 'فردا' : formatJalaliDay(day);
    toast(`${finalTitle} · ${when} ساعت ${toFaDigits(time)} ${visit ? 'ذخیره شد' : 'ثبت شد'}`);
    onClose();
  };

  const chip = (label: string, on: boolean, onPress: () => void, icon?: boolean) => (
    <View key={label} style={{ width: '25%', paddingHorizontal: 3 }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        style={({ pressed }) => ({
          height: 42,
          flexDirection: 'row',
          gap: 6,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 6,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: on ? 'transparent' : c.line2,
          backgroundColor: on ? c.priTint : pressed ? c.sunk : c.paper,
        })}
      >
        {icon && <Icon name="cal" size={16} color={on ? c.priText : c.ink2} />}
        <T size={14} w="semibold" color={on ? c.priText : c.ink2} numberOfLines={1}>
          {label}
        </T>
      </Pressable>
    </View>
  );
  const head = (t: string) => (
    <T size={14} w="semibold" color={c.ink2}>
      {t}
    </T>
  );

  return (
    <>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingHorizontal: 16,
          paddingTop: 12,
          paddingBottom: 10,
          borderBottomWidth: 1,
          borderColor: c.line,
        }}
      >
        <T w="bold" size={19} style={{ flex: 1 }} accessibilityRole="header">
          {visit ? 'ویرایش قرار' : 'قرار تازه'}
        </T>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="بستن"
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? c.sunk : 'transparent',
          })}
        >
          <Icon name="x" color={c.ink} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 20, gap: 18 }}
        keyboardShouldPersistTaps="handled"
        bounces={false}
      >
        <Segmented<VisitKind> dense value={kind} onChange={setKind} options={KINDS} />

        <View style={{ gap: 7 }}>
          <Label text="عنوان" />
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder={suggested || 'مثلاً پیگیری سند'}
            placeholderTextColor={c.faint}
            accessibilityLabel="عنوان"
            returnKeyType="done"
            style={{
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
        </View>

        <Picker
          label="فایل"
          value={listingId}
          onChange={setListingId}
          options={[
            { value: '', label: 'بدون فایل' },
            ...data.listings.map((l) => ({
              value: l.id,
              label: listingTitle(l),
              hint: `${formatPlaque(l.plaque)} · ${l.neighborhood}`,
              lead: <Plaque value={l.plaque} deal={l.deal} small />,
            })),
          ]}
        />
        <Picker
          label="مشتری"
          value={clientId}
          onChange={setClientId}
          options={[{ value: '', label: 'بدون مشتری' }, ...data.clients.map((x) => ({ value: x.id, label: x.name, hint: toFaDigits(x.phone) }))]}
        />

        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {head('روز')}
            <View style={{ flex: 1 }} />
            <T size={14} w="bold" accessibilityLiveRegion="polite">
              {formatJalaliDay(day)}
            </T>
          </View>
          <View style={{ flexDirection: 'row', marginHorizontal: -3 }}>
            {quickDays.map((q) =>
              chip(q.l, day === q.k, () => {
                setDay(q.k);
                setCalendarOpen(false);
              }),
            )}
            {chip('تقویم', customDay, () => setCalendarOpen((o) => !o), true)}
          </View>
          {calendarOpen && (
            <JalaliPicker
              value={day}
              onChange={(k) => {
                setDay(k);
                setCalendarOpen(false);
              }}
            />
          )}
        </View>

        <View style={{ gap: 7 }}>
          {head('ساعت')}
          <TimePicker value={time} onChange={setTime} />
        </View>

        <View style={{ gap: 7 }}>
          {head('مدت')}
          <Segmented<string>
            dense
            value={String(duration)}
            onChange={(d) => setDuration(Number(d))}
            options={DURATIONS.map((d) => ({ value: String(d), label: d < 60 ? `${toFaDigits(d)} دقیقه` : `${toFaDigits(d / 60).replace('.', '٫')} ساعت` }))}
          />
        </View>

        {visit && (
          <Pressable onPress={() => setDone(!done)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <CheckBox checked={done} onChange={setDone} label="انجام شد" />
            <T size={14}>انجام شد</T>
          </Pressable>
        )}
      </ScrollView>

      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 8,
          paddingHorizontal: 16,
          paddingTop: 12,
          paddingBottom: Math.max(12, bottom),
          borderTopWidth: 1,
          borderColor: c.line,
        }}
      >
        {!!error && (
          <View accessibilityRole="alert" style={{ flexBasis: '100%', alignItems: 'center', paddingVertical: 6, borderRadius: 99, backgroundColor: c.badTint }}>
            <T size={13} w="semibold" color={c.bad}>
              {error}
            </T>
          </View>
        )}
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          style={({ pressed }) => ({
            height: 50,
            paddingHorizontal: 20,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? c.line : c.sunk,
          })}
        >
          <T size={16} w="semibold" color={c.ink2}>
            انصراف
          </T>
        </Pressable>
        <Pressable
          onPress={() => void submit()}
          accessibilityRole="button"
          style={({ pressed }) => ({
            flex: 1,
            height: 50,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: c.pri,
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <T size={16} w="semibold" color={c.priInk}>
            {visit ? 'ذخیره' : 'ثبت قرار'}
          </T>
        </Pressable>
      </View>
    </>
  );
}
