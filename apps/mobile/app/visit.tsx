import { Redirect as ProRedirect } from 'expo-router';
import { useFileOnly } from '../src/auth/AuthContext';
import { SectionSkeleton } from '../src/Skeleton';
import { useFieldFocus } from '../src/useFieldFocus';
import { useCallback, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  addDays,
  defaultListingTitle,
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
import { CheckIndicator } from '../src/motion';
import { useQuery, useStore } from '../src/data';
import { DialogSheet, SheetButtons } from '../src/dialog';
import { Label } from '../src/form';
import { Picker } from '../src/Picker';
import { useToast } from '../src/Toast';
import { Icon, Plaque, Segmented, T } from '../src/ui';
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
  return useFileOnly() ? <ProRedirect href="/plans" /> : <VisitScreenContent />;
}

function VisitScreenContent() {
  const p = useLocalSearchParams<Params>();
  const load = useCallback(
    async (s: KelidStore) => {
      const [visit, listings, clients] = await Promise.all([p.id ? s.getVisit(p.id) : undefined, s.listListings(), s.listClients()]);
      return { visit: visit ?? null, listings, clients };
    },
    [p.id],
  );
  const data = useQuery(`visit-form:${p.id ?? 'new'}`, load);
  const close = () => router.back();
  if (!data)
    return (
      <DialogSheet title={p.id ? 'ویرایش قرار' : 'قرار تازه'} onClose={close}>
        <SectionSkeleton kind="form" />
      </DialogSheet>
    );
  return <VisitForm key={data.visit?.id ?? 'new'} data={data} initial={p} onClose={close} />;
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
  const { scrollRef, field, focus } = useFieldFocus<'title'>();
  const [missingTitle, setMissingTitle] = useState(false);
  const [error, setError] = useState('');
  const [calendarOpen, setCalendarOpen] = useState(false);
  const saving = useRef(false);

  const listing = data.listings.find((l) => l.id === listingId);
  const client = data.clients.find((x) => x.id === clientId);
  const suggested = autoTitle(kind, client, listing);
  const titleError = missingTitle && !suggested && !title.trim();
  const today = tehranDayKey();
  const quickDays = [
    { k: today, l: 'امروز' },
    { k: addDays(today, 1), l: 'فردا' },
    { k: addDays(today, 2), l: 'پس‌فردا' },
  ];
  const customDay = !quickDays.some((q) => q.k === day);

  const submit = async () => {
    const finalTitle = title.trim() || suggested;
    if (!finalTitle) {
      setError('');
      setMissingTitle(true);
      return focus('title');
    }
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
    } catch {
      saving.current = false;
      setError('ذخیره نشد؛ دوباره تلاش کنید.');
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
    <DialogSheet
      scrollRef={scrollRef}
      title={visit ? 'ویرایش قرار' : 'قرار تازه'}
      onClose={onClose}
      footer={
        <>
          {!!error && (
            <View
              accessibilityRole="alert"
              style={{ flexBasis: '100%', alignItems: 'center', paddingVertical: 6, borderRadius: 99, backgroundColor: c.badTint }}
            >
              <T size={13} w="semibold" color={c.bad}>
                {error}
              </T>
            </View>
          )}
          <SheetButtons label={visit ? 'ذخیره' : 'ثبت قرار'} onSubmit={() => void submit()} onCancel={onClose} />
        </>
      }
    >
      <Segmented<VisitKind> dense value={kind} onChange={setKind} options={KINDS} />

      <View style={{ gap: 7 }}>
        <Label text="عنوان" req={!suggested} />
        <TextInput
          ref={field('title')}
          value={title}
          onChangeText={(v) => { setTitle(v); if (v.trim()) setMissingTitle(false); }}
          placeholder={suggested || 'مثلاً پیگیری سند'}
          placeholderTextColor={c.faint}
          accessibilityLabel="عنوان"
          returnKeyType="done"
          style={{
            height: 50,
            paddingHorizontal: 14,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: titleError ? c.bad : c.line2,
            backgroundColor: c.paper,
            color: c.ink,
            fontFamily: font.regular,
            fontSize: 16,
            textAlign: 'right',
          }}
        />
        {titleError && <T size={13} color={c.bad} accessibilityRole="alert">یک عنوان کوتاه بنویسید.</T>}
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
            hint: [formatPlaque(l.plaque), l.title && defaultListingTitle(l), l.neighborhood].filter(Boolean).join(' · '),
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
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: done }} onPress={() => setDone(!done)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <CheckIndicator checked={done} />
          <T size={14}>انجام شد</T>
        </Pressable>
      )}
    </DialogSheet>
  );
}
