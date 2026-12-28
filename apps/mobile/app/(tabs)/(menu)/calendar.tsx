import { Redirect as ProRedirect } from 'expo-router';
import { useFileOnly } from '../../../src/auth/AuthContext';
import { PageSkeleton } from '../../../src/Skeleton';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { callPhone } from '../../../src/actions';
import { router } from 'expo-router';
import {
  JALALI_MONTHS,
  addDays,
  addJalaliMonths,
  formatJalaliDay,
  formatTime,
  jalaliMonthDays,
  jalaliOf,
  listingPlace,
  tehranDayKey,
  toFaDigits,
  weekStart,
  weekdayIndex,
  type Client,
  type KelidStore,
  type Listing,
  type Visit,
  type VisitKind,
} from '@kelid/core';
import type { IconName } from '@kelid/ui/icons';
import { useQuery } from '../../../src/data';
import { Screen } from '../../../src/Screen';
import { Icon, Plaque, T } from '../../../src/ui';
import { useColors } from '../../../src/theme';

const WEEK_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
export const KIND: Record<VisitKind, { label: string; icon: IconName }> = {
  visit: { label: 'بازدید', icon: 'key' },
  call: { label: 'تماس', icon: 'phone' },
  signing: { label: 'قرارداد', icon: 'doc' },
  task: { label: 'کار', icon: 'check' },
};

/** خانه‌های جدول ماه: از شنبهٔ هفتهٔ اول تا جمعهٔ هفتهٔ آخر. */
function monthCells(key: string): string[] {
  const days = jalaliMonthDays(key);
  const from = weekStart(days[0]!);
  const to = addDays(weekStart(days.at(-1)!), 7);
  const n = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
  return Array.from({ length: n }, (_, i) => addDays(from, i));
}

function dayName(key: string, today: string): string {
  if (key === today) return 'امروز';
  if (key === addDays(today, 1)) return 'فردا';
  if (key === addDays(today, -1)) return 'دیروز';
  return formatJalaliDay(key);
}

/** «۳ بازدید و ۱ تماس» */
function summary(list: Visit[]): string {
  const order: VisitKind[] = ['visit', 'call', 'signing', 'task'];
  const parts = order
    .map((k) => [k, list.filter((v) => v.kind === k).length] as const)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${toFaDigits(n)} ${KIND[k].label}`);
  if (parts.length === 0) return '';
  return parts.length === 1 ? parts[0]! : `${parts.slice(0, -1).join('، ')} و ${parts.at(-1)}`;
}

const tehranAt = (key: string) => new Date(`${key}T00:00:00+03:30`).toISOString();

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

const newVisit = (day: string) => router.push({ pathname: '/visit', params: { day } });

/** تقویم (CalendarPage وب روی گوشی): ماه در یک کارت، برنامهٔ روز انتخاب‌شده زیرش با خط «اکنون». */
export default function Calendar() {
  return useFileOnly() ? <ProRedirect href="/plans" /> : <CalendarContent />;
}

function CalendarContent() {
  const c = useColors();
  const now = useNow();
  const today = tehranDayKey(new Date(now));
  const [picked, setPicked] = useState<string>();
  const day = picked ?? today;
  const cells = monthCells(day);
  const from = cells[0]!;
  const span = cells.length;
  const load = useCallback(
    async (s: KelidStore) => {
      const [visits, listings, clients] = await Promise.all([s.listVisits(tehranAt(from), tehranAt(addDays(from, span))), s.listListings(), s.listClients()]);
      return { visits, listings, clients };
    },
    [from, span],
  );
  const data = useQuery(`calendar:${from}:${span}`, load);
  const [shown, setShown] = useState(data);
  if (data && data !== shown) setShown(data);
  const view = data ?? shown;
  const ix = useMemo(() => {
    const byDay = new Map<string, Visit[]>();
    for (const v of [...(view?.visits ?? [])].sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
      const k = tehranDayKey(new Date(v.startsAt));
      byDay.set(k, [...(byDay.get(k) ?? []), v]);
    }
    return { byDay, listings: new Map((view?.listings ?? []).map((l) => [l.id, l] as const)), clients: new Map((view?.clients ?? []).map((x) => [x.id, x] as const)) };
  }, [view]);
  const pick = useCallback((k: string) => setPicked(k === tehranDayKey() ? undefined : k), []);
  if (!view) return <PageSkeleton kind="calendar" />;

  const list = ix.byDay.get(day) ?? [];
  const sum = summary(list);
  const next = list.length === 0 ? cells.find((k) => k > day && (ix.byDay.get(k)?.length ?? 0) > 0) : undefined;
  const j = jalaliOf(day);
  const nowIso = new Date(now).toISOString();
  const nowAt = day === today ? list.findIndex((v) => v.startsAt > nowIso) : -1;
  const label = dayName(day, today);

  return (
    <Screen
      title="تقویم"
      sub={
        <View style={{ gap: 2 }}>
          <T w="semibold" size={15}>
            {label === formatJalaliDay(day) ? label : `${label}، ${formatJalaliDay(day)}`}
          </T>
          <T size={13.5} color={c.mute}>
            {sum ? `${day === today ? 'امروز' : 'این روز'} ${sum} دارید.` : 'قراری ثبت نشده.'}
          </T>
        </View>
      }
      action={
        <Pressable
          onPress={() => newVisit(day)}
          accessibilityRole="button"
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            height: 46,
            paddingHorizontal: 18,
            borderRadius: 12,
            backgroundColor: c.pri,
            opacity: pressed ? 0.92 : 1,
            shadowColor: c.pri,
            shadowOpacity: 0.3,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 4 },
          })}
        >
          <Icon name="plus" size={16} color={c.priInk} thick />
          <T w="semibold" color={c.priInk}>
            قرار تازه
          </T>
        </Pressable>
      }
    >
      <View style={{ gap: 10, paddingTop: 12, paddingHorizontal: 10, paddingBottom: 10, borderRadius: 18, borderWidth: 1, borderColor: c.line, backgroundColor: c.paper }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Pressable onPress={() => pick(addJalaliMonths(day, -1))} accessibilityRole="button" accessibilityLabel="ماه قبل" style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="chr" color={c.ink} />
          </Pressable>
          <T w="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>
            {JALALI_MONTHS[j.m - 1]} {toFaDigits(j.y)}
          </T>
          <Pressable onPress={() => pick(addJalaliMonths(day, 1))} accessibilityRole="button" accessibilityLabel="ماه بعد" style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="chl" color={c.ink} />
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {WEEK_SHORT.map((w, i) => (
            <T key={w} size={13} w="semibold" color={i === 6 ? c.bad : c.mute} style={{ flex: 1, textAlign: 'center' }}>
              {w}
            </T>
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 4 }}>
          {cells.map((k) => (
            <DayCell key={k} k={k} n={ix.byDay.get(k)?.length ?? 0} out={jalaliOf(k).m !== j.m} today={k === today} on={k === day} onPick={pick} />
          ))}
        </View>
        {day !== today && (
          <Pressable onPress={() => pick(today)} accessibilityRole="button" style={{ alignSelf: 'center', minHeight: 40, justifyContent: 'center', paddingHorizontal: 10 }}>
            <T size={14} w="semibold" color={c.priText}>
              برگشت به امروز
            </T>
          </Pressable>
        )}
      </View>

      <View style={{ paddingVertical: 4, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: c.line, backgroundColor: c.paper }}>
        {list.length === 0 ? (
          <View style={{ alignItems: 'center', justifyContent: 'center', gap: 12, minHeight: 200, paddingVertical: 20 }}>
            <View style={{ width: 64, height: 64, borderRadius: 20, backgroundColor: c.priTint, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="cal" size={28} color={c.priText} />
            </View>
            <T w="bold" size={16}>
              {day === today ? 'امروز قراری ندارید' : 'برای این روز قراری ندارید'}
            </T>
            <Pressable
              onPress={() => newVisit(day)}
              accessibilityRole="button"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 18, borderRadius: 12, borderWidth: 1, borderColor: c.line2 }}
            >
              <Icon name="plus" size={16} color={c.ink} />
              <T w="semibold">ثبت قرار برای این روز</T>
            </Pressable>
            {next && (
              <Pressable onPress={() => pick(next)} accessibilityRole="button" style={{ minHeight: 40, justifyContent: 'center' }}>
                <T size={14} w="semibold" color={c.priText}>
                  قرار بعدی: {dayName(next, today)}
                </T>
              </Pressable>
            )}
          </View>
        ) : (
          list.map((v, i) => (
            <View key={v.id}>
              {i === nowAt && <NowLine />}
              <Row v={v} first={i === 0} past={v.done || v.endsAt < nowIso} l={v.listingId ? ix.listings.get(v.listingId) : undefined} cl={v.clientId ? ix.clients.get(v.clientId) : undefined} />
            </View>
          ))
        )}
        {nowAt === -1 && day === today && list.length > 0 && <NowLine />}
      </View>
    </Screen>
  );
}

function Row({ v, first, past, l, cl }: { v: Visit; first: boolean; past: boolean; l?: Listing; cl?: Client }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderTopWidth: first ? 0 : 1, borderTopColor: c.line, opacity: past ? 0.55 : 1 }}>
      <T size={16} w="bold" style={{ width: 50 }}>
        {formatTime(v.startsAt)}
      </T>
      <Pressable
        onPress={() => router.push({ pathname: '/visit', params: { id: v.id } })}
        accessibilityRole="button"
        accessibilityLabel={`${KIND[v.kind].label}: ${v.title}، ساعت ${formatTime(v.startsAt)}. برای ویرایش بزنید`}
        style={({ pressed }) => ({ flex: 1, minWidth: 0, gap: 6, paddingVertical: 6, paddingHorizontal: 10, marginVertical: -6, marginHorizontal: -10, borderRadius: 12, backgroundColor: pressed ? c.sunk : 'transparent' })}
      >
        <T w="bold" size={16.5} style={{ lineHeight: 25 }}>
          {v.title}
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name={KIND[v.kind].icon} size={16} color={c.priText} />
            <T size={13} w="semibold" color={c.priText}>
              {KIND[v.kind].label}
            </T>
          </View>
          {l && <Plaque value={l.plaque} deal={l.deal} small />}
          <T size={13} color={c.mute}>
            {l ? listingPlace(l) : cl ? cl.name : ''}
            {v.done ? ' · انجام شد' : ''}
          </T>
        </View>
      </Pressable>
      {!!cl?.phone && (
        <Pressable
          onPress={() => void callPhone(cl.phone)}
          accessibilityRole="button"
          accessibilityLabel={`تماس با ${cl.name}`}
          style={{ width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="phone" size={16} color={c.ink} />
        </Pressable>
      )}
    </View>
  );
}

const DayCell = memo(function DayCell({ k, n, out, today, on, onPick }: { k: string; n: number; out: boolean; today: boolean; on: boolean; onPick: (k: string) => void }) {
  const c = useColors();
  const fri = weekdayIndex(k) === 6;
  return (
    <View style={{ width: `${100 / 7}%`, paddingHorizontal: 2 }}>
      <Pressable
        onPress={() => onPick(k)}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        accessibilityLabel={`${formatJalaliDay(k)}${n ? `، ${toFaDigits(n)} قرار` : ''}`}
        style={({ pressed }) => ({
          height: 44,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: on ? c.pri : pressed ? c.sunk : 'transparent',
          borderWidth: today && !on ? 2 : 0,
          borderColor: c.pri,
        })}
      >
        <T size={16} w={on || today ? 'bold' : 'regular'} color={on ? c.priInk : out ? c.faint : fri ? c.bad : c.ink}>
          {toFaDigits(jalaliOf(k).d)}
        </T>
        {n > 0 && (
          <View style={{ position: 'absolute', bottom: 4, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 3 }}>
            {Array.from({ length: Math.min(3, n) }, (_, i) => (
              <View key={i} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: on ? c.priInk : c.brass }} />
            ))}
          </View>
        )}
      </Pressable>
    </View>
  );
});

function NowLine() {
  const c = useColors();
  return (
    <View accessibilityElementsHidden style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 }}>
      <T size={13} w="bold" color={c.brassText} style={{ width: 50 }}>
        اکنون
      </T>
      <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: c.brass }} />
      <View style={{ flex: 1, height: 1, backgroundColor: c.brass }} />
    </View>
  );
}
