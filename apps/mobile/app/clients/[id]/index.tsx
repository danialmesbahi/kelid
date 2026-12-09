import { useCallback } from 'react';
import { Alert, Linking, Pressable, ScrollView, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { bestMatches, dealLabel, describeMatch, formatArea, formatToman, toFaDigits, type KelidStore } from '@kelid/core';
import { useQuery, useStore } from '../../../src/data';
import { ListingRow } from '../../../src/ListingCard';
import { TEMPS } from '../../../src/ClientForm';
import { useToast } from '../../../src/Toast';
import { Button, Card, Empty, Icon, SectionTitle, T } from '../../../src/ui';
import { useColors } from '../../../src/theme';

/** پروندهٔ مشتری: خواسته‌اش، تماس، و فایل‌هایی که با آن جورند. */
export default function ClientDetail() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const toast = useToast();
  const load = useCallback(
    async (s: KelidStore) => {
      const [cl, listings] = await Promise.all([s.getClient(id), s.listListings()]);
      return { cl: cl ?? null, listings };
    },
    [id],
  );
  const data = useQuery(`client-detail:${id}`, load);
  if (!data) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  const cl = data.cl;
  if (!cl)
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, padding: 16 }}>
        <Empty text="این مشتری پیدا نشد." />
      </View>
    );
  const n = cl.need;
  const matches = bestMatches(data.listings, n);
  const need = [
    dealLabel[n.deal],
    n.neighborhoods.length ? n.neighborhoods.join('، ') : '',
    n.areaMin || n.areaMax ? `${n.areaMin ? formatArea(n.areaMin) : '…'} تا ${n.areaMax ? formatArea(n.areaMax) : '…'} متر` : '',
    n.bedroomsMin ? `دست‌کم ${toFaDigits(n.bedroomsMin)} خواب` : '',
    n.budgetMax ? `تا ${formatToman(n.budgetMax)}` : '',
    n.rentMax ? `اجاره تا ${formatToman(n.rentMax)}` : '',
  ].filter(Boolean);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 20 }}>
      <Stack.Screen
        options={{
          title: cl.name,
          headerRight: () => (
            <Pressable onPress={() => router.push(`/clients/${cl.id}/edit`)} accessibilityRole="button" accessibilityLabel="ویرایش مشتری" hitSlop={10}>
              <Icon name="edit" size={22} color={c.priText} />
            </Pressable>
          ),
        }}
      />
      <View style={{ gap: 4 }}>
        <T w="bold" size={26} style={{ lineHeight: 38 }}>
          {cl.name}
        </T>
        <T color={c.mute}>
          {TEMPS.find((t) => t.value === cl.temperature)?.label}
          {cl.waitingForNews ? ' · منتظر خبر از شماست' : ''}
        </T>
      </View>

      {!!cl.phone && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Button title="تماس" icon="phone" onPress={() => void Linking.openURL(`tel:${cl.phone}`)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button kind="ghost" title="پیامک" icon="msg" onPress={() => void Linking.openURL(`sms:${cl.phone}`)} />
          </View>
        </View>
      )}

      <View>
        <SectionTitle>دنبال چه می‌گردد</SectionTitle>
        <Card style={{ padding: 16, gap: 4 }}>
          {need.map((x) => (
            <T key={x}>{x}</T>
          ))}
        </Card>
      </View>

      {!!cl.notes && (
        <View>
          <SectionTitle>یادداشت</SectionTitle>
          <T color={c.ink2}>{cl.notes}</T>
        </View>
      )}

      <View>
        <SectionTitle
          extra={
            matches.length > 0 ? (
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: '/show',
                    params: {
                      ids: matches
                        .slice(0, 10)
                        .map((m) => m.listing.id)
                        .join(','),
                    },
                  })
                }
                accessibilityRole="button"
                style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
              >
                <Icon name="show" size={16} color={c.priText} />
                <T size={14} w="semibold" color={c.priText}>
                  نمایش به مشتری
                </T>
              </Pressable>
            ) : undefined
          }
        >
          فایل‌های جور {matches.length > 0 && `(${toFaDigits(matches.length)})`}
        </SectionTitle>
        {matches.length === 0 && <Empty text="فعلاً فایلی با خواستهٔ این مشتری جور نیست." />}
        <View style={{ gap: 10 }}>
          {matches.slice(0, 20).map((m) => (
            <View key={m.listing.id} style={{ gap: 4 }}>
              <ListingRow l={m.listing} />
              <T size={12.5} color={c.priText} style={{ paddingHorizontal: 6 }}>
                {describeMatch(m)}
              </T>
            </View>
          ))}
        </View>
      </View>

      <Button kind="ghost" title="قرار با این مشتری" icon="cal" onPress={() => router.push({ pathname: '/visit', params: { clientId: cl.id } })} />
      <Button
        kind="ghost"
        icon="trash"
        title="حذف مشتری"
        onPress={() =>
          Alert.alert(`حذف ${cl.name}`, 'مشتری از فهرست برداشته می‌شود و می‌شود برش گرداند.', [
            { text: 'انصراف', style: 'cancel' },
            {
              text: 'حذف',
              style: 'destructive',
              onPress: () =>
                void store.archiveClient(cl.id).then(() => {
                  router.back();
                  toast(`${cl.name} حذف شد`, { label: 'برگرداندن', run: () => store.restoreClient(cl.id) });
                }),
            },
          ])
        }
      />
    </ScrollView>
  );
}
