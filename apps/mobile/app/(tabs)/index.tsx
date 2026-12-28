import { useFileOnly } from '../../src/auth/AuthContext';
import { PageSkeleton } from '../../src/Skeleton';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, TextInput, useWindowDimensions, View } from 'react-native';
import { showMessage } from '../../src/messages';
import { callPhone, runAction } from '../../src/actions';
import { router } from 'expo-router';
import {
  dashboardFolders,
  formatArea,
  formatLongDate,
  formatTime,
  headlinePrice,
  listingPlace,
  listingTitle,
  tehranToday,
  toFaDigits,
  type Client,
  type KelidStore,
  type Listing,
  type Todo,
  type Visit,
} from '@kelid/core';
import { ProgressFill, Reveal, Tap, Turn, useReducedMotion } from '../../src/motion';
import { useAuth } from '../../src/auth/AuthContext';
import { useCoverUri } from '../../src/covers';
import { useQuery, useStore } from '../../src/data';
import { FolderImage, useMyFolders } from '../../src/ListingFolders';
import { Screen } from '../../src/Screen';
import { useToast } from '../../src/Toast';
import { CheckBox, Cover, Icon, Plaque, T } from '../../src/ui';
import { FileCards, ListingViewSwitch } from '../../src/ListingCard';
import { font, setPrefs, useColors, usePrefs } from '../../src/theme';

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

const editVisit = (v?: Visit) => router.push(v ? { pathname: '/visit', params: { id: v.id } } : { pathname: '/visit', params: { day: tehranToday() } });

/** امروز (TodayPage وب روی گوشی): سلام، دو آمار، برنامهٔ امروز، کارهای امروز و تازه‌ترین فایل‌ها. */
export default function Today() {
  const basic = useFileOnly();
  const c = useColors();
  const { width } = useWindowDimensions();
  const compact = width <= 332;
  const now = new Date();
  const day = tehranToday();
  const { userName: prefName, recentView = 'cards' } = usePrefs();
  const who = callName(useAuth().session?.user.name ?? prefName);
  const q = useMemo(() => {
    const start = new Date(`${day}T00:00:00+03:30`).toISOString();
    const end = new Date(new Date(start).getTime() + 86_400_000).toISOString();
    return async (s: KelidStore) => {
      const [visits, todos, listings, clients] = await Promise.all([s.listVisits(start, end), s.listTodos(), s.listListings(), s.listClients()]);
      return { visits, todos, listings, clients };
    };
  }, [day]);
  const data = useQuery(`today:${day}`, q);
  const folders = useMyFolders();
  if (!data || !folders) return <PageSkeleton kind="today" />;
  const { visits, todos, listings, clients } = data;
  const shortcuts = dashboardFolders(listings, folders, 2);
  const byId = new Map(listings.map((l) => [l.id, l] as const));
  const next = visits.find((v) => !v.done && v.endsAt > now.toISOString());
  const left = todos.filter((t) => !t.done).length;
  const visitCount = visits.filter((v) => v.kind === 'visit').length;

  return (
    <Screen
      eyebrow={formatLongDate(now)}
      title={`${greeting(now)}${who ? `، ${who}` : ''}`}
      sub={!basic &&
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
      <View style={{ gap: 2 }}>
        <Pressable onPress={() => router.push('/folders')} accessibilityRole="link"
          style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', minHeight: 44, gap: 8 }}>
          {!compact && !shortcuts.length && <FolderImage width={42} />}
          <T w="bold" size={17}>پوشه‌های من</T>
          <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <T w="semibold" size={13} color={c.priText}>{shortcuts.length ? `مشاهده همه (${toFaDigits(folders.length)})` : 'دسته‌بندی فایل‌ها'}</T>
            <Icon name="chl" size={16} color={c.priText} />
          </View>
        </Pressable>
        {!!shortcuts.length && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {shortcuts.map(({ folder, count }, i) => (
              <Tap key={folder.id} accessibilityRole="link" onPress={() => router.push('/folders/' + folder.id)}
                style={{ flex: 1, maxWidth: 296, paddingVertical: 6, paddingStart: i ? 10 : 0,
                  flexDirection: compact ? 'column' : 'row', gap: compact ? 4 : 8, alignItems: 'center' }}>
                {i > 0 && <View style={{ position: 'absolute', start: 0, width: 1, height: 42, backgroundColor: c.line }} />}
                <FolderImage width={compact ? 60 : Math.min(68, Math.round((width - 32) * .16))} color={folder.color} />
                <View style={{ flexShrink: 1, gap: 3, alignItems: compact ? 'center' : 'flex-start' }}>
                  <T size={14} w="bold" numberOfLines={2} style={{ textAlign: compact ? 'center' : 'auto' }}>{folder.name}</T>
                  <T size={13} color={c.mute}>{toFaDigits(count)} فایل</T>
                </View>
              </Tap>
            ))}
          </View>
        )}
      </View>
      {!basic && <View style={{ gap: 16 }}>
        <Agenda visits={visits} next={next} byId={byId} clients={clients} now={now} />
        <Todos todos={todos} />
      </View>}
      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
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
        {listings.length > 0 && (
          <View style={{ alignSelf: 'flex-start' }}>
            <ListingViewSwitch value={recentView} onChange={(value) => setPrefs({ recentView: value })} />
          </View>
        )}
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
        ) : recentView !== 'list' ? (
          <FileCards listings={listings.slice(0, 4)} inset compact={recentView === 'grid'} />
        ) : (
          <Recent listings={listings.slice(0, 4)} />
        )}
      </View>
    </Screen>
  );
}

function Stat({ label, value, border }: { label: string; value: string; border?: boolean }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, paddingVertical: 10, paddingHorizontal: 20, borderEndWidth: border ? 1 : 0, borderEndColor: c.line }}>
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
      <Turn open={open}>
        <Icon name="down" size={16} color={c.mute} />
      </Turn>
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
          {/* دکمهٔ اصلی همان کار قرار است: با فایل، نمایش همان ملک؛ بی‌فایل، زنگ زدن (مثل وب) */}
          {nl ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable
                onPress={() => router.push({ pathname: '/show', params: { ids: nl.id } })}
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
                  onPress={() => void callPhone(nc.phone)}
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
          ) : nc?.phone ? (
            <Pressable
              onPress={() => void callPhone(nc.phone)}
              accessibilityRole="button"
              style={({ pressed }) => ({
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
              <Icon name="phone" size={16} color={c.priInk} />
              <T w="semibold" color={c.priInk}>
                تماس با {nc.name}
              </T>
            </Pressable>
          ) : null}
        </View>
      )}
      {later.map((v) => (
        <AgendaRow key={v.id} v={v} listing={listingOf(v)} client={clientOf(v)} />
      ))}
      {past.length > 0 && (
        <>
          <Fold open={showPast} onToggle={() => setShowPast(!showPast)} text={`${toFaDigits(past.length)} قرار گذشته`} />
          {showPast && (
            <Reveal>
              {past.map((v) => <AgendaRow key={v.id} v={v} listing={listingOf(v)} client={clientOf(v)} faded />)}
            </Reveal>
          )}
        </>
      )}
      {/* تقویم روی گوشی در «بخش‌ها»ست؛ راه کوتاه به قرارهای فردا و روزهای بعد همین‌جاست */}
      <Pressable
        onPress={() => router.push('/calendar')}
        accessibilityRole="link"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, marginTop: 2, paddingHorizontal: 2, borderTopWidth: 1, borderTopColor: c.line }}
      >
        <Icon name="cal" size={16} color={c.priText} />
        <T size={14} w="semibold" style={{ flex: 1 }}>
          تقویم کامل
        </T>
        <Icon name="chl" size={16} color={c.ink} />
      </Pressable>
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
          onPress={() => void callPhone(client.phone)}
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
  const reduced = useReducedMotion();
  // تیک و شمارنده همان لحظه عوض می‌شوند؛ ردیف بعد از رسم تیک بین دو گروه می‌رود.
  const [settled, setSettled] = useState(todos);
  useEffect(() => {
    if (settled === todos) return;
    if (reduced) return setSettled(todos);
    const timer = setTimeout(() => setSettled(todos), 360);
    return () => clearTimeout(timer);
  }, [todos, settled, reduced]);
  const doneIds = new Set((reduced ? todos : settled).filter((t) => t.done).map((t) => t.id));
  const open = todos.filter((t) => !doneIds.has(t.id));
  const done = todos.filter((t) => t.done);
  const groupedDone = todos.filter((t) => doneIds.has(t.id));

  const saving = useRef(false);
  const add = async () => {
    const title = text.trim();
    if (!title) return setAdding(false);
    if (saving.current) return;
    saving.current = true;
    const saved = await runAction(() => store.addTodo({ title }), 'کار ثبت نشد');
    saving.current = false;
    if (saved) setText((current) => current === text ? '' : current);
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
        onChange={async (v) => {
          if (!(await runAction(() => store.setTodoDone(t.id, v), 'وضعیت کار تغییر نکرد'))) return;
          if (v) toast('آفرین؛ یک کار کمتر', { label: 'برگرداندن', run: () => store.setTodoDone(t.id, false) });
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
          showMessage('این کار حذف شود؟', t.title, [
            { text: 'نه', style: 'cancel' },
            {
              text: 'بله، حذف شود',
              style: 'destructive',
              onPress: async () => {
                if (!(await runAction(() => store.deleteTodo(t.id), 'کار حذف نشد'))) return;
                toast('کار حذف شد', { label: 'برگرداندن', run: () => store.restoreTodo(t.id) });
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
      <CardHead title="کارهای امروز" count={todos.length ? `${toFaDigits(todos.length - done.length)} کار مانده` : undefined} />
      {todos.length > 0 && (
        <View style={{ height: 6, marginBottom: 4, borderRadius: 99, backgroundColor: c.sunk, overflow: 'hidden', flexDirection: 'row' }}>
          <ProgressFill fraction={done.length / todos.length} color={c.pri} />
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
        <Tap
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
        </Tap>
      )}
      {groupedDone.length > 0 && (
        <>
          <Fold open={showDone} onToggle={() => setShowDone(!showDone)} text={`${toFaDigits(groupedDone.length)} کار انجام شد`} />
          {showDone && <Reveal>{groupedDone.map(row)}</Reveal>}
        </>
      )}
    </CardBox>
  );
}

/** تازه‌ترین فایل‌ها روی گوشی (td-files وب): ردیف‌های جمع‌وجور زیر هم در یک کارت. */
function Recent({ listings }: { listings: Listing[] }) {
  const c = useColors();
  return (
    <View style={{ paddingVertical: 4, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: c.line, backgroundColor: c.paper }}>
      {listings.map((l, i) => (
        <RecentRow key={l.id} l={l} first={i === 0} />
      ))}
    </View>
  );
}

/** یک ردیف: عکس کوچک، عنوان و جا، پلاک و متراژ، و قیمت. */
function RecentRow({ l, first }: { l: Listing; first: boolean }) {
  const c = useColors();
  const cover = useCoverUri(l.id);
  return (
    <Pressable
      onPress={() => router.push(`/files/${l.id}`)}
      accessibilityRole="link"
      accessibilityLabel={listingTitle(l)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 76,
        paddingVertical: 10,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: c.line,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={{ width: 60, height: 56, borderRadius: 12, overflow: 'hidden' }}>
        {cover ? <Image source={{ uri: cover }} style={{ width: '100%', height: '100%' }} /> : <Cover kind={l.kind} style={{ width: '100%', height: '100%' }} />}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T w="bold" numberOfLines={1}>
          {listingTitle(l)}
        </T>
        <T size={13} color={c.mute} numberOfLines={1}>
          {listingPlace(l)}
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Plaque value={l.plaque} deal={l.deal} small />
          <T size={13} color={c.mute} numberOfLines={1}>
            {formatArea(l.area)} متر
          </T>
        </View>
      </View>
      <T w="bold" size={14} numberOfLines={2} style={{ maxWidth: '38%' }}>
        {headlinePrice(l)}
      </T>
    </Pressable>
  );
}
