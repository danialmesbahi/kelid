import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { addJalaliMonths, formatJalaliDay, jalaliMonthDays, tehranDayKey, type KelidStore } from '@kelid/core';
import { useQuery } from '../../src/data';
import { Screen } from '../../src/Screen';
import { MonthGrid } from '../../src/MonthGrid';
import { VisitRow } from '../../src/VisitRow';
import { Card, Empty, Icon, SectionTitle } from '../../src/ui';
import { useColors } from '../../src/theme';

/** تقویم ماه با نقطهٔ روزهای پرقرار، و برنامهٔ روز انتخاب‌شده. */
export default function Calendar() {
  const c = useColors();
  const [day, setDay] = useState(tehranDayKey());
  const [month, setMonth] = useState(day);
  const days = jalaliMonthDays(month);
  const from = new Date(`${days[0]}T00:00:00+03:30`).toISOString();
  const to = new Date(`${addJalaliMonths(month, 1)}T00:00:00+03:30`).toISOString();
  const load = useCallback((s: KelidStore) => s.listVisits(from, to), [from, to]);
  const visits = useQuery(`calendar:${from}`, load);
  const marks = new Set((visits ?? []).map((v) => tehranDayKey(new Date(v.startsAt))));
  const ofDay = (visits ?? []).filter((v) => tehranDayKey(new Date(v.startsAt)) === day);

  return (
    <Screen
      title="تقویم"
      action={
        <Pressable
          onPress={() => router.push({ pathname: '/visit', params: { day } })}
          accessibilityRole="button"
          accessibilityLabel="قرار تازه"
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.pri, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="plus" size={22} color={c.priInk} thick />
        </Pressable>
      }
    >
      <Card style={{ padding: 12 }}>
        <MonthGrid month={month} selected={day} marks={marks} onPick={setDay} onMonth={setMonth} />
      </Card>
      <View>
        <SectionTitle>{formatJalaliDay(day)}</SectionTitle>
        {visits && ofDay.length === 0 && <Empty text="برای این روز قراری نیست." />}
        <View style={{ gap: 8 }}>
          {ofDay.map((v) => (
            <VisitRow key={v.id} v={v} />
          ))}
        </View>
      </View>
    </Screen>
  );
}
