import { useMemo, useState } from 'react';
import { Alert, Image, Linking, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import {
  dealLabel,
  floorLabel,
  formatArea,
  formatLongDate,
  formatTime,
  hasBedrooms,
  headlinePrice,
  listingPlace,
  listingTitle,
  secondaryPrice,
  tehranToday,
  toFaDigits,
  type Client,
  type KelidStore,
  type Listing,
  type Todo,
  type Visit,
} from '@kelid/core';
import { useAuth } from '../../src/auth/AuthContext';
import { useCoverUri } from '../../src/covers';
import { useQuery, useStore } from '../../src/data';
import { Screen } from '../../src/Screen';
import { useToast } from '../../src/Toast';
import { CheckBox, Cover, Icon, Plaque, T } from '../../src/ui';
import { font, useColors } from '../../src/theme';

function greeting(d: Date): string {
  const h = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Tehran' }).format(d));
  if (h < 12) return 'صبح بخیر';
  if (h < 17) return 'روز بخیر';
  return 'عصر بخیر';
}

/** «آقای کریمی» یا نام کوچک، مثل callName وب. */
function callName(userName: string): string {
  const w = userName.trim().split(/\s+/).filter(Boolean);
  if (w.length === 0) return '';
  return ['آقای', 'خانم', 'دکتر', 'مهندس'].includes(w[0]!) ? w.slice(0, 2).join(' ') : w[0]!;
}

const call = (phone: string) => void Linking.openURL(`tel:${phone}`);
const editVisit = (v?: Visit) => router.push(v ? { pathname: '/visit', params: { id: v.id } } : { pathname: '/visit', params: { day: tehranToday() } });

/** امروز (TodayPage وب روی گوشی): سلام، دو آمار، برنامهٔ امروز، کارهای امروز و تازه‌ترین فایل‌ها. */
export default function Today() {
  const c = useColors();
  const now = new Date();
  const day = tehranToday();
  const who = callName(useAuth().session?.user.name ?? '');
  const q = useMemo(() => {
    const start = new Date(`${day}T00:00:00+03:30`).toISOString();
    const end = new Date(new Date(start).getTime() + 86_400_000).toISOString();
    return async (s: KelidStore) => {
      const [visits, todos, listings, clients] = await Promise.all([s.listVisits(start, end), s.listTodos(), s.listListings(), s.listClients()]);
      return { visits, todos, listings, clients };
    };
  }, [day]);
  const data = useQuery(`today:${day}`, q);
  if (!data) return <View style={{ flex: 1, backgroundColor: c.paper }} />;
  const { visits, todos, listings, clients } = data;
  const byId = new Map(listings.map((l) => [l.id, l] as const));
  const next = visits.find((v) => !v.done && v.endsAt > now.toISOString());
  const left = todos.filter((t) => !t.done).length;
  const visitCount = visits.filter((v) => v.kind === 'visit').length;

  return (
    <Screen
      eyebrow={formatLongDate(now)}
      title={`${greeting(now)}${who ? `، ${who}` : ''}`}
      sub={
        <T size={15} color={c.mute}>
          امروز{' '}
          <T size={15} w="bold">
            {toFaDigits(visitCount)} بازدید
          </T>{' '}
          و{' '}
          <T size={15} w="bold">
            {toFaDigits(left)} کار مانده
          </T>{' '}
          دارید.
        </T>
      }
      gap={22}
      contentStyle={{ paddingTop: 0 }}
    >
      <View style={{ flexDirection: 'row', borderWidth: 1, borderColor: c.line, borderRadius: 14, marginTop: -2 }}>
        <Stat label="فایل فعال" value={toFaDigits(listings.length)} border />
        <Stat label="مشتری در جستجو" value={toFaDigits(clients.length)} />
      </View>
      <View style={{ gap: 16 }}>
        <Agenda visits={visits} next={next} byId={byId} clients={clients} now={now} />
        <Todos todos={todos} />
      </View>
      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <T w="bold" size={17}>
            تازه‌ترین فایل‌ها
          </T>
          <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
          {listings.length > 0 && (
            <Pressable onPress={() => router.navigate('/files')} accessibilityRole="link" style={{ minHeight: 44, justifyContent: 'center' }}>
              <T size={14} w="semibold" color={c.priText}>
                همه فایل‌ها
              </T>
            </Pressable>
          )}
        </View>
        {listings.length === 0 ? (
          <View style={{ gap: 12, padding: 18, paddingHorizontal: 20, borderWidth: 1, borderStyle: 'dashed', borderColor: c.line2, borderRadius: 16 }}>
            <T color={c.mute}>هنوز فایلی ثبت نکرده‌اید. اولین ملک را ثبت کنید تا اینجا دیده شود.</T>
            <Pressable
              onPress={() => router.push('/add')}
              accessibilityRole="button"
              style={{
                flexDirection: 'row',
                alignSelf: 'flex-start',
                alignItems: 'center',
                gap: 8,
                height: 44,
                paddingHorizontal: 18,
                borderRadius: 12,
                backgroundColor: c.pri,
              }}
            >
              <Icon name="plus" size={16} color={c.priInk} thick />
              <T w="semibold" color={c.priInk}>
                ثبت اولین فایل
              </T>
            </Pressable>
          </View>
        ) : (
          <Recent listings={listings.slice(0, 6)} />
        )}
      </View>
    </Screen>
  );
}

function Stat({ label, value, border }: { label: string; value: string; border?: boolean }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 20, borderLeftWidth: border ? 1 : 0, borderLeftColor: c.line }}>
      <T size={13} color={c.mute}>
        {label}
      </T>
      <T size={22} w="light" style={{ lineHeight: 32 }}>
        {value}
      </T>
    </View>
  );
}

function CardBox({ children }: { children: React.ReactNode }) {
  const c = useColors();
  return <View style={{ gap: 6, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: c.line, backgroundColor: c.paper }}>{children}</View>;
}

function CardHead({ title, count, action }: { title: string; count?: string; action?: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
      <T w="bold" size={18}>
        {title}
      </T>
      {!!count && (
        <View style={{ paddingVertical: 2, paddingHorizontal: 10, borderRadius: 99, backgroundColor: c.sunk }}>
          <T size={13} w="semibold" color={c.mute}>
            {count}
          </T>
        </View>
      )}
      <View style={{ flex: 1 }} />
      {action}
    </View>
  );
}

function Fold({ open, onToggle, text }: { open: boolean; onToggle: () => void; text: string }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        minHeight: 44,
        marginTop: 2,
        paddingHorizontal: 2,
        borderTopWidth: 1,
        borderTopColor: c.line,
      }}
    >
      <Icon name="check" size={16} color={c.priText} />
      <T size={14} w="semibold" color={c.mute} style={{ flex: 1 }}>
        {text}
      </T>
      <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
        <Icon name="down" size={16} color={c.mute} />
      </View>
    </Pressable>
  );
}

/** برنامهٔ امروز: قرار بعدی بزرگ با دکمه‌هایش، بقیه یک خط؛ قرارهای گذشته جمع می‌شوند. */
function Agenda({ visits, next, byId, clients, now }: { visits: Visit[]; next?: Visit; byId: Map<string, Listing>; clients: Client[]; now: Date }) {
  const c = useColors();
  const [showPast, setShowPast] = useState(false);
  const iso = now.toISOString();
  const past = visits.filter((v) => v.id !== next?.id && (v.done || v.endsAt <= iso));
  const later = visits.filter((v) => v.id !== next?.id && !past.includes(v));
  const clientOf = (v: Visit) => (v.clientId ? clients.find((x) => x.id === v.clientId) : undefined);
  const listingOf = (v: Visit) => (v.listingId ? byId.get(v.listingId) : undefined);
  const nl = next && listingOf(next);
  const nc = next && clientOf(next);

  return (
    <CardBox>
      <CardHead
        title="برنامه امروز"
        count={visits.length ? `${toFaDigits(visits.length)} قرار` : undefined}
        action={
          <Pressable
            onPress={() => editVisit()}
            accessibilityRole="button"
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              height: 40,
              paddingHorizontal: 12,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: c.line2,
              backgroundColor: pressed ? c.sunk : c.paper,
            })}
          >
            <Icon name="plus" size={16} color={c.ink} />
            <T w="semibold">قرار تازه</T>
          </Pressable>
        }
      />
      {visits.length === 0 && (
        <T color={c.mute} style={{ marginVertical: 4 }}>
          برای امروز قراری ثبت نشده.
        </T>
      )}
      {next && (
        <View style={{ gap: 12, padding: 14, borderRadius: 16, backgroundColor: c.sel, borderWidth: 1, borderColor: c.selLine }}>
          <Pressable
            onPress={() => editVisit(next)}
            accessibilityRole="button"
            accessibilityLabel={`ویرایش قرار: ${next.title}`}
            style={{ gap: 4, alignItems: 'flex-start' }}
          >
            <T size={13} w="bold" color={c.brassText}>
              قرار بعدی · ساعت {formatTime(next.startsAt)}
            </T>
            <T size={17} w="bold">
              {next.title}
            </T>
            {nl && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Plaque value={nl.plaque} deal={nl.deal} small />
                <T size={13} color={c.mute} numberOfLines={1}>
                  {listingPlace(nl)}
                </T>
              </View>
            )}
          </Pressable>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={() => router.push({ pathname: '/show', params: nl ? { ids: nl.id } : {} })}
              accessibilityRole="button"
              style={({ pressed }) => ({
                flex: 1,
                height: 46,
                borderRadius: 12,
                backgroundColor: c.pri,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                opacity: pressed ? 0.9 : 1,
              })}
            >
              <Icon name="show" size={16} color={c.priInk} />
              <T w="semibold" color={c.priInk}>
                آماده‌سازی نمایش
              </T>
            </Pressable>
            {!!nc?.phone && (
              <Pressable
                onPress={() => call(nc.phone)}
                accessibilityRole="button"
                accessibilityLabel={`تماس با ${nc.name}`}
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: c.line,
                  backgroundColor: c.paper,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="phone" size={16} color={c.ink} />
              </Pressable>
            )}
          </View>
        </View>
      )}
      {later.map((v) => (
        <AgendaRow key={v.id} v={v} listing={listingOf(v)} client={clientOf(v)} />
      ))}
      {past.length > 0 && (
        <>
          <Fold open={showPast} onToggle={() => setShowPast(!showPast)} text={`${toFaDigits(past.length)} قرار گذشته`} />
          {showPast && past.map((v) => <AgendaRow key={v.id} v={v} listing={listingOf(v)} client={clientOf(v)} faded />)}
        </>
      )}
    </CardBox>
  );
}

function AgendaRow({ v, listing, client, faded }: { v: Visit; listing?: Listing; client?: Client; faded?: boolean }) {
  const c = useColors();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 56,
        paddingVertical: 6,
        paddingHorizontal: 2,
        borderTopWidth: 1,
        borderTopColor: c.line,
        opacity: faded ? 0.55 : 1,
      }}
    >
      <View style={{ minWidth: 52, paddingVertical: 4, borderRadius: 10, backgroundColor: c.sunk, alignItems: 'center' }}>
        <T size={14} w="bold">
          {formatTime(v.startsAt)}
        </T>
      </View>
      <Pressable
        onPress={() => editVisit(v)}
        accessibilityRole="button"
        accessibilityLabel={`ویرایش قرار: ${v.title}`}
        style={{ flex: 1, minWidth: 0, gap: 2 }}
      >
        <T w="semibold" numberOfLines={1}>
          {v.title}
        </T>
        {listing && (
          <T size={13} color={c.mute} numberOfLines={1}>
            {listingPlace(listing)}
          </T>
        )}
      </Pressable>
      {!!client?.phone && !faded && (
        <Pressable
          onPress={() => call(client.phone)}
          accessibilityRole="button"
          accessibilityLabel={`تماس با ${client.name}`}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="phone" size={16} color={c.priText} />
        </Pressable>
      )}
    </View>
  );
}

/** کارهای امروز: کارهای مانده، کار تازه با یک دکمه، و انجام‌شده‌ها جمع‌شده. */
function Todos({ todos }: { todos: Todo[] }) {
  const c = useColors();
  const store = useStore();
  const toast = useToast();
  const [showDone, setShowDone] = useState(false);
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const open = todos.filter((t) => !t.done);
  const done = todos.filter((t) => t.done);

  const add = async () => {
    const title = text.trim();
    if (!title) return setAdding(false);
    await store.addTodo({ title });
    setText('');
  };
  const row = (t: Todo) => (
    <View
      key={t.id}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 52,
        paddingVertical: 4,
        paddingHorizontal: 2,
        borderTopWidth: 1,
        borderTopColor: c.line,
      }}
    >
      <CheckBox
        checked={t.done}
        label={`انجام شد: ${t.title}`}
        onChange={(v) => {
          void store.setTodoDone(t.id, v);
          if (v) toast('آفرین؛ یک کار کمتر', { label: 'برگرداندن', run: () => void store.setTodoDone(t.id, false) });
        }}
      />
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <T w={t.done ? 'medium' : 'semibold'} color={t.done ? c.mute : c.ink} style={t.done ? { textDecorationLine: 'line-through' } : undefined}>
          {t.title}
        </T>
        {!!t.detail && !t.done && (
          <T size={13} color={c.mute}>
            {t.detail}
          </T>
        )}
      </View>
      <Pressable
        onPress={() =>
          Alert.alert('این کار حذف شود؟', t.title, [
            { text: 'نه', style: 'cancel' },
            {
              text: 'بله، حذف شود',
              style: 'destructive',
              onPress: async () => {
                await store.deleteTodo(t.id);
                toast('کار حذف شد', { label: 'برگرداندن', run: () => void store.restoreTodo(t.id) });
              },
            },
          ])
        }
        accessibilityRole="button"
        accessibilityLabel={`حذف کار: ${t.title}`}
        style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name="x" size={16} color={c.faint} />
      </Pressable>
    </View>
  );

  return (
    <CardBox>
      <CardHead title="کارهای امروز" count={todos.length ? `${toFaDigits(open.length)} کار مانده` : undefined} />
      {todos.length > 0 && (
        <View style={{ height: 6, marginBottom: 4, borderRadius: 99, backgroundColor: c.sunk, overflow: 'hidden', flexDirection: 'row' }}>
          <View style={{ width: `${(done.length / todos.length) * 100}%`, backgroundColor: c.pri, borderRadius: 99 }} />
        </View>
      )}
      {open.length === 0 && todos.length > 0 && (
        <T color={c.mute} style={{ marginVertical: 4 }}>
          همه کارهای امروز انجام شد.
        </T>
      )}
      {open.map(row)}
      {adding ? (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
          <TextInput
            value={text}
            onChangeText={setText}
            onBlur={() => !text.trim() && setAdding(false)}
            onSubmitEditing={() => void add()}
            placeholder="مثلاً زنگ به آقای کریمی"
            placeholderTextColor={c.faint}
            returnKeyType="done"
            autoFocus
            accessibilityLabel="کار تازه"
            style={{
              flex: 1,
              height: 46,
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
            onPress={() => void add()}
            disabled={!text.trim()}
            accessibilityRole="button"
            style={{
              height: 46,
              paddingHorizontal: 18,
              borderRadius: 12,
              backgroundColor: c.pri,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: text.trim() ? 1 : 0.5,
            }}
          >
            <T w="semibold" color={c.priInk}>
              افزودن
            </T>
          </Pressable>
        </View>
      ) : (
        <Pressable
          onPress={() => setAdding(true)}
          accessibilityRole="button"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            height: 46,
            marginTop: 6,
            borderWidth: 1.5,
            borderStyle: 'dashed',
            borderColor: c.line2,
            borderRadius: 14,
          }}
        >
          <Icon name="plus" size={16} color={c.priText} />
          <T w="bold" color={c.priText}>
            کار تازه
          </T>
        </Pressable>
      )}
      {done.length > 0 && (
        <>
          <Fold open={showDone} onToggle={() => setShowDone(!showDone)} text={`${toFaDigits(done.length)} کار انجام شد`} />
          {showDone && done.map(row)}
        </>
      )}
    </CardBox>
  );
}

/** تازه‌ترین فایل‌ها: کارت‌های تیره با عکس تمام‌قد، افقی و با لغزش (hgrid وب روی گوشی). */
function Recent({ listings }: { listings: Listing[] }) {
  const w = useWindowDimensions().width;
  const cardW = Math.round((w - 32) * 0.84);
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={cardW + 12}
      decelerationRate="fast"
      style={{ marginHorizontal: -16 }}
      contentContainerStyle={{ gap: 12, paddingHorizontal: 16, paddingTop: 2, paddingBottom: 14 }}
    >
      {listings.map((l) => (
        <RecentCard key={l.id} l={l} width={cardW} />
      ))}
    </ScrollView>
  );
}

function RecentCard({ l, width }: { l: Listing; width: number }) {
  const c = useColors();
  const cover = useCoverUri(l.id);
  const facts = [
    `${formatArea(l.area)} متر`,
    hasBedrooms(l) && l.bedrooms > 0 ? `${toFaDigits(l.bedrooms)} خواب` : '',
    l.floor !== undefined ? `طبقه ${floorLabel(l)}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Pressable
      onPress={() => router.push(`/files/${l.id}`)}
      accessibilityRole="button"
      accessibilityLabel={listingTitle(l)}
      style={({ pressed }) => ({
        width,
        aspectRatio: 4 / 3.4,
        borderRadius: 22,
        overflow: 'hidden',
        backgroundColor: c.deep,
        transform: [{ scale: pressed ? 0.985 : 1 }],
      })}
    >
      {cover ? (
        <Image source={{ uri: cover }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      ) : (
        <Cover kind={l.kind} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      )}
      {/* سایهٔ تیرهٔ پایین تا نوشتهٔ سفید روی هر عکسی خوانده شود */}
      <Svg
        pointerEvents="none"
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '70%', width: '100%' }}
        preserveAspectRatio="none"
        viewBox="0 0 1 1"
      >
        <Defs>
          <LinearGradient id="shade" x1="0" y1="1" x2="0" y2="0">
            <Stop offset="0" stopColor="#0A0C0B" stopOpacity={0.94} />
            <Stop offset="0.45" stopColor="#0A0C0B" stopOpacity={0.7} />
            <Stop offset="1" stopColor="#0A0C0B" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="1" height="1" fill="url(#shade)" />
      </Svg>
      <View style={{ position: 'absolute', top: 12, right: 12, left: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Plaque value={l.plaque} deal={l.deal} />
        <View
          style={{
            height: 26,
            paddingHorizontal: 11,
            borderRadius: 99,
            justifyContent: 'center',
            backgroundColor: 'rgba(10,12,11,0.55)',
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.22)',
          }}
        >
          <T size={12.5} w="bold" color="#FFFFFF">
            {dealLabel[l.deal]}
          </T>
        </View>
      </View>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, gap: 3, paddingTop: 16, paddingHorizontal: 16, paddingBottom: 15 }}>
        <T w="bold" size={17} color="#FFFFFF">
          {listingTitle(l)}
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Icon name="pin" size={14} color="rgba(255,255,255,0.78)" />
          <T size={13} color="rgba(255,255,255,0.78)" numberOfLines={1}>
            {l.neighborhood}
            {l.street ? `، ${l.street}` : ''}
          </T>
        </View>
        <T size={13} color="rgba(255,255,255,0.9)" style={{ marginTop: 4 }}>
          {facts}
        </T>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            marginTop: 8,
            paddingTop: 10,
            borderTopWidth: 1,
            borderTopColor: 'rgba(255,255,255,0.16)',
          }}
        >
          <View style={{ flexShrink: 1 }}>
            <T w="bold" size={20} color="#FFFFFF" numberOfLines={1} style={{ lineHeight: 26 }}>
              {headlinePrice(l)}
            </T>
            <T size={12} color="rgba(255,255,255,0.7)" numberOfLines={1}>
              {secondaryPrice(l)}
            </T>
          </View>
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: 'rgba(255,255,255,0.14)',
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.24)',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="chl" size={16} color="#FFFFFF" />
          </View>
        </View>
      </View>
    </Pressable>
  );
}
