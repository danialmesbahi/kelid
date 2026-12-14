import { memo, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, View, useWindowDimensions, type HostInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  JALALI_MONTHS,
  WEEKDAYS_SHORT,
  addJalaliMonths,
  formatJalaliDay,
  jalaliMonthDays,
  jalaliOf,
  tehranDayKey,
  toFaDigits,
  weekdayIndex,
} from '@kelid/core';
import { PickTrigger } from './Picker';
import { Icon, T } from './ui';
import { useColors } from './theme';

const CELL = `${100 / 7}%` as const;

/** تقویم شمسی جمع‌وجور برای انتخاب روز (JalaliPicker وب، اندازهٔ گوشی). */
export const JalaliPicker = memo(function JalaliPicker({ value, onChange }: { value: string; onChange: (key: string) => void }) {
  const c = useColors();
  const [month, setMonth] = useState(value);
  const today = tehranDayKey();
  const days = jalaliMonthDays(month);
  const first = days[0]!;
  const { y, m } = jalaliOf(first);

  useEffect(() => {
    if (!jalaliMonthDays(month).includes(value)) setMonth(value);
    // فقط وقتی روز از بیرون عوض شود
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const nav = (step: number, icon: 'chr' | 'chl', label: string) => (
    <Pressable
      onPress={() => setMonth(addJalaliMonths(month, step))}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? c.sunk : 'transparent',
      })}
    >
      <Icon name={icon} size={16} color={c.ink} />
    </Pressable>
  );

  return (
    <View style={{ gap: 8, padding: 8, borderWidth: 1, borderColor: c.line, borderRadius: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {nav(-1, 'chr', 'ماه قبل')}
        <T w="bold" style={{ flex: 1, textAlign: 'center' }} accessibilityLiveRegion="polite">
          {`${JALALI_MONTHS[m - 1]} ${toFaDigits(y)}`}
        </T>
        {nav(1, 'chl', 'ماه بعد')}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 2 }}>
        {WEEKDAYS_SHORT.map((w) => (
          <T key={w} size={12.5} color={c.faint} style={{ width: CELL, textAlign: 'center', paddingVertical: 2 }}>
            {w}
          </T>
        ))}
        {Array.from({ length: weekdayIndex(first) }, (_, i) => (
          <View key={`e${i}`} style={{ width: CELL }} />
        ))}
        {days.map((k) => {
          const on = k === value;
          const isToday = k === today;
          return (
            <View key={k} style={{ width: CELL, paddingHorizontal: 1 }}>
              <Pressable
                onPress={() => onChange(k)}
                accessibilityRole="button"
                accessibilityLabel={formatJalaliDay(k)}
                accessibilityState={{ selected: on }}
                style={{
                  height: 44,
                  borderRadius: 10,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: on ? c.pri : 'transparent',
                  borderWidth: isToday && !on ? 1.5 : 0,
                  borderColor: c.priText,
                }}
              >
                <T size={14} w={isToday || on ? 'bold' : 'medium'} color={on ? c.priInk : k < today ? c.faint : c.ink}>
                  {toFaDigits(jalaliOf(k).d)}
                </T>
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
});

const ROWS: Array<{ label: string; hours: number[] }> = [
  { label: 'صبح', hours: [7, 8, 9, 10, 11, 12] },
  { label: 'بعدازظهر', hours: [13, 14, 15, 16, 17, 18] },
  { label: 'شب', hours: [19, 20, 21, 22, 23, 6] },
];
const MINUTES = ['00', '15', '30', '45'];
const pad = (n: number) => String(n).padStart(2, '0');

/** دکمهٔ چیپ ساعت (kp-chip وب). */
function Chip({ text, on, onPress }: { text: string; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={{
        flex: 1,
        height: 44,
        borderRadius: 11,
        borderWidth: 1,
        borderColor: on ? c.pri : c.line,
        backgroundColor: on ? c.pri : c.paper,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: c.pri,
        shadowOpacity: on ? 0.35 : 0,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 6 },
      }}
    >
      <T size={16} w="semibold" color={on ? c.priInk : c.ink}>
        {text}
      </T>
    </Pressable>
  );
}

type Place = { top?: number; bottom?: number; left: number; width: number; max: number };

/**
 * انتخاب ساعت با دکمه‌های درشت (TimePicker وب): کارتی شناور بالای یا زیر فیلد، اول ساعت بعد دقیقه؛
 * با زدن دقیقه بسته می‌شود. ساعت‌های کم‌کاربرد نیمه‌شب با «ساعت‌های دیگر» می‌آیند.
 */
export function TimePicker({ value, onChange, label = 'ساعت' }: { value: string; onChange: (hhmm: string) => void; label?: string }) {
  const c = useColors();
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const anchor = useRef<HostInstance>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [late, setLate] = useState(false);
  const h = Number(value.slice(0, 2));
  const m = value.slice(3, 5);
  const minutes = MINUTES.includes(m) ? MINUTES : [...MINUTES, m].sort();
  const rows = late || h < 6 ? [...ROWS, { label: 'نیمه‌شب', hours: [0, 1, 2, 3, 4, 5] }] : ROWS;
  // مثل usePopoverPlace وب: اگر پایین جا نباشد و بالا بیشتر باشد، کارت بالای فیلد باز می‌شود
  const show = () =>
    anchor.current?.measureInWindow((x, y, w, hh) => {
      const below = win.height - insets.bottom - (y + hh) - 12;
      const above = y - insets.top - 12;
      const up = below < 420 && above > below;
      const width = Math.min(Math.max(w, 340), win.width - 16);
      const left = Math.min(Math.max(8, x + w - width), win.width - width - 8);
      setPlace(up ? { bottom: win.height - y + 6, left, width, max: above - 6 } : { top: y + hh + 6, left, width, max: below - 6 });
    });
  const close = () => setPlace(null);
  const sec = (t: string) => (
    <T size={13} w="bold" color={c.mute}>
      {t}
    </T>
  );
  return (
    <>
      <View ref={anchor} collapsable={false}>
        <PickTrigger text={toFaDigits(value)} big label={label} open={!!place} onPress={() => (place ? close() : show())} />
      </View>
      <Modal transparent visible={!!place} animationType="fade" onRequestClose={close}>
        <Pressable style={{ flex: 1 }} onPress={close} accessibilityLabel="بستن" />
        {place && (
          <View
            accessibilityViewIsModal
            accessibilityLabel={`انتخاب ${label}`}
            style={{
              position: 'absolute',
              top: place.top,
              bottom: place.bottom,
              left: place.left,
              width: place.width,
              maxHeight: place.max,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: c.line,
              backgroundColor: c.paper,
              shadowColor: '#121412',
              shadowOpacity: 0.3,
              shadowRadius: 24,
              shadowOffset: { width: 0, height: 18 },
            }}
          >
            <ScrollView bounces={false} contentContainerStyle={{ padding: 14, paddingBottom: 16, gap: 8 }}>
              {sec('ساعت')}
              {rows.map((r) => (
                <View key={r.label} style={{ gap: 4 }}>
                  <T size={13} color={c.faint}>
                    {r.label}
                  </T>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {r.hours.map((x) => (
                      <Chip key={x} text={toFaDigits(x)} on={x === h} onPress={() => onChange(`${pad(x)}:${m}`)} />
                    ))}
                  </View>
                </View>
              ))}
              {!late && h >= 6 && (
                <Pressable
                  onPress={() => setLate(true)}
                  accessibilityRole="button"
                  style={{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }}
                >
                  <T size={13} w="semibold" color={c.priText}>
                    ساعت‌های دیگر
                  </T>
                </Pressable>
              )}
              {sec('دقیقه')}
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {minutes.map((x) => (
                  <Chip
                    key={x}
                    text={toFaDigits(`${pad(h)}:${x}`)}
                    on={x === m}
                    onPress={() => {
                      onChange(`${pad(h)}:${x}`);
                      close();
                    }}
                  />
                ))}
              </View>
            </ScrollView>
          </View>
        )}
      </Modal>
    </>
  );
}
