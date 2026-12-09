import { Pressable, View } from 'react-native';
import { JALALI_MONTHS, WEEKDAYS_SHORT, addJalaliMonths, jalaliMonthDays, jalaliOf, tehranDayKey, toFaDigits, weekdayIndex } from '@kelid/core';
import { Icon, T } from './ui';
import { useColors } from './theme';

/** ماه جلالی؛ شنبه اول هفته. `marks` روزهایی که قرار دارند (نقطهٔ کوچک). */
export function MonthGrid({
  month,
  selected,
  marks,
  onPick,
  onMonth,
}: {
  month: string;
  selected: string;
  marks?: ReadonlySet<string>;
  onPick: (day: string) => void;
  onMonth: (month: string) => void;
}) {
  const c = useColors();
  const days = jalaliMonthDays(month);
  const first = days[0]!;
  const { y, m } = jalaliOf(first);
  const today = tehranDayKey();
  const cells: Array<string | null> = [...Array<null>(weekdayIndex(first)).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Pressable
          onPress={() => onMonth(addJalaliMonths(first, -1))}
          accessibilityRole="button"
          accessibilityLabel="ماه قبل"
          hitSlop={10}
          style={{ padding: 6 }}
        >
          <Icon name="chr" color={c.priText} />
        </Pressable>
        <T w="bold" size={17} style={{ flex: 1, textAlign: 'center' }}>
          {JALALI_MONTHS[m - 1]} {toFaDigits(y)}
        </T>
        <Pressable
          onPress={() => onMonth(addJalaliMonths(first, 1))}
          accessibilityRole="button"
          accessibilityLabel="ماه بعد"
          hitSlop={10}
          style={{ padding: 6 }}
        >
          <Icon name="chl" color={c.priText} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {WEEKDAYS_SHORT.map((w) => (
          <T key={w} size={12.5} color={c.faint} style={{ flex: 1, textAlign: 'center' }}>
            {w}
          </T>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, r) => (
        <View key={r} style={{ flexDirection: 'row' }}>
          {cells.slice(r * 7, r * 7 + 7).map((k, i) => {
            if (!k) return <View key={i} style={{ flex: 1, height: 44 }} />;
            const on = k === selected;
            const isToday = k === today;
            return (
              <Pressable
                key={k}
                onPress={() => onPick(k)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={{ flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' }}
              >
                <View
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 19,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: on ? c.pri : 'transparent',
                    borderWidth: isToday && !on ? 1.5 : 0,
                    borderColor: c.priText,
                  }}
                >
                  <T w={on || isToday ? 'bold' : 'regular'} color={on ? c.priInk : c.ink}>
                    {toFaDigits(jalaliOf(k).d)}
                  </T>
                </View>
                {marks?.has(k) && (
                  <View style={{ position: 'absolute', bottom: 2, width: 5, height: 5, borderRadius: 3, backgroundColor: on ? c.priText : c.brass }} />
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
