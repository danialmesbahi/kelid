import { useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { formatLongDate, tehranToday, type KelidStore } from '@kelid/core';
import { useQuery, useStore } from '../../src/data';
import { Screen } from '../../src/Screen';
import { ListingRow } from '../../src/ListingCard';
import { Button, Card, Empty, Icon, SectionTitle, T } from '../../src/ui';
import { font, radius, useColors } from '../../src/theme';
import { VisitRow } from '../../src/VisitRow';
import { useToast } from '../../src/Toast';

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
  const toast = useToast();
  const [newTodo, setNewTodo] = useState('');
  const addTodo = () => {
    const title = newTodo.trim();
    if (!title) return;
    setNewTodo('');
    void store.addTodo({ title });
  };
  const finish = (id: string, title: string) =>
    void store.setTodoDone(id, true).then(() => toast(`«${title}» انجام شد`, { label: 'برگرداندن', run: () => store.setTodoDone(id, false) }));

  return (
    <Screen title={greeting(now)} sub={formatLongDate(now)}>
      <Button title="ثبت فایل تازه" icon="plus" onPress={() => router.push('/add')} />

      <View>
        <SectionTitle
          extra={
            <Pressable
              onPress={() => router.push({ pathname: '/visit', params: { day } })}
              accessibilityRole="button"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
            >
              <Icon name="plus" size={16} color={c.priText} />
              <T size={14} w="semibold" color={c.priText}>
                قرار تازه
              </T>
            </Pressable>
          }
        >
          برنامه امروز
        </SectionTitle>
        {data && data.visits.length === 0 && <Empty text="برای امروز قراری ثبت نشده است." />}
        <View style={{ gap: 8 }}>
          {data?.visits.map((v) => (
            <VisitRow key={v.id} v={v} />
          ))}
        </View>
      </View>

      <View>
        <SectionTitle>کارهای امروز</SectionTitle>
        <View style={{ gap: 8 }}>
          <TextInput
            value={newTodo}
            onChangeText={setNewTodo}
            onSubmitEditing={addTodo}
            returnKeyType="done"
            placeholder="کار تازه و زدن «تأیید»"
            placeholderTextColor={c.faint}
            accessibilityLabel="کار تازه"
            style={{
              height: 48,
              paddingHorizontal: 14,
              borderRadius: radius.m,
              borderWidth: 1,
              borderColor: c.line,
              backgroundColor: c.paper,
              color: c.ink,
              fontFamily: font.regular,
              fontSize: 16,
              textAlign: 'right',
            }}
          />
          {todos.map((t) => (
            <Card key={t.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
              <Pressable
                onPress={() => finish(t.id, t.title)}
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
