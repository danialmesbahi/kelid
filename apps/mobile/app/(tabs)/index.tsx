import { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { formatLongDate, formatTime, tehranToday, type KelidStore } from '@kelid/core';
import { useQuery, useStore } from '../../src/data';
import { Screen } from '../../src/Screen';
import { ListingRow } from '../../src/ListingCard';
import { Button, Card, Empty, Icon, SectionTitle, T } from '../../src/ui';
import { useColors } from '../../src/theme';

function greeting(d: Date): string {
  const h = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Tehran' }).format(d));
  if (h < 12) return 'صبح بخیر';
  if (h < 17) return 'روز بخیر';
  return 'عصر بخیر';
}

export default function Today() {
  const c = useColors();
  const store = useStore();
  const now = new Date();
  // کلید با روز عوض می‌شود تا بعد از نیمه‌شب برنامهٔ تازه بیاید.
  const day = tehranToday();
  const q = useMemo(() => {
    const start = new Date(`${day}T00:00:00+03:30`).toISOString();
    const end = new Date(new Date(start).getTime() + 86_400_000).toISOString();
    return async (s: KelidStore) => {
      const [visits, todos, listings] = await Promise.all([s.listVisits(start, end), s.listTodos(), s.listListings()]);
      return { visits, todos, listings };
    };
  }, [day]);
  const data = useQuery(`today:${day}`, q);
  const todos = data?.todos.filter((t) => !t.done) ?? [];

  return (
    <Screen title={greeting(now)} sub={formatLongDate(now)}>
      <Button title="ثبت فایل تازه" icon="plus" onPress={() => router.push('/add')} />

      <View>
        <SectionTitle>برنامه امروز</SectionTitle>
        {data && data.visits.length === 0 && <Empty text="برای امروز قراری ثبت نشده است." />}
        <View style={{ gap: 8 }}>
          {data?.visits.map((v) => (
            <Card key={v.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
              <View style={{ backgroundColor: c.priTint, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 }}>
                <T w="bold" color={c.priText}>
                  {formatTime(v.startsAt)}
                </T>
              </View>
              <T w="medium" style={{ flex: 1, textDecorationLine: v.done ? 'line-through' : 'none' }} numberOfLines={2}>
                {v.title}
              </T>
            </Card>
          ))}
        </View>
      </View>

      <View>
        <SectionTitle>کارهای امروز</SectionTitle>
        {data && todos.length === 0 && <Empty text="کاری باقی نمانده است." />}
        <View style={{ gap: 8 }}>
          {todos.map((t) => (
            <Card key={t.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
              <Pressable
                onPress={() => void store.setTodoDone(t.id, true)}
                accessibilityRole="checkbox"
                accessibilityLabel={`انجام شد: ${t.title}`}
                hitSlop={10}
                style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 1.5, borderColor: c.line2 }}
              />
              <View style={{ flex: 1 }}>
                <T w="medium">{t.title}</T>
                {!!t.detail && (
                  <T size={13} color={c.mute}>
                    {t.detail}
                  </T>
                )}
              </View>
            </Card>
          ))}
        </View>
      </View>

      <View>
        <SectionTitle
          extra={
            <Pressable onPress={() => router.navigate('/files')} accessibilityRole="link" style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
              <T size={14} w="semibold" color={c.priText}>
                همه
              </T>
              <Icon name="chl" size={16} color={c.priText} />
            </Pressable>
          }
        >
          تازه‌ترین فایل‌ها
        </SectionTitle>
        <View style={{ gap: 10 }}>
          {data?.listings.slice(0, 3).map((l) => (
            <ListingRow key={l.id} l={l} />
          ))}
        </View>
      </View>
    </Screen>
  );
}
