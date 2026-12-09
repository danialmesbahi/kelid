import { useCallback } from 'react';
import { FlatList, Linking, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bestMatches, dealLabel, formatToman, toFaDigits, type Client, type KelidStore, type Listing } from '@kelid/core';
import { useQuery } from '../../src/data';
import { Header } from '../../src/Screen';
import { Card, Empty, Icon, T } from '../../src/ui';
import { useColors, type Colors } from '../../src/theme';

const load = async (s: KelidStore) => {
  const [clients, listings] = await Promise.all([s.listClients(), s.listListings()]);
  return { clients, listings };
};

const NONE: Listing[] = [];
const tempLabel: Record<Client['temperature'], string> = { hot: 'جدی', warm: 'معمولی', cold: 'دست نگه داشته' };
const tempColor = (c: Colors, t: Client['temperature']) => (t === 'hot' ? c.bad : t === 'warm' ? c.warn : c.faint);

function ClientRow({ cl, listings }: { cl: Client; listings: Listing[] }) {
  const c = useColors();
  const matches = bestMatches(listings, cl.need).length;
  const budget = cl.need.budgetMax ? `تا ${formatToman(cl.need.budgetMax, true)}` : '';
  return (
    <Card onPress={() => router.push(`/clients/${cl.id}`)} label={cl.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T w="bold" numberOfLines={1} style={{ flexShrink: 1 }}>
            {cl.name}
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: tempColor(c, cl.temperature) }} />
            <T size={12} color={c.mute}>
              {tempLabel[cl.temperature]}
            </T>
          </View>
        </View>
        <T size={13} color={c.ink2} numberOfLines={1}>
          {[dealLabel[cl.need.deal], cl.need.neighborhoods.join('، '), budget].filter(Boolean).join(' · ')}
        </T>
        {matches > 0 && (
          <T size={12.5} w="semibold" color={c.priText}>
            {toFaDigits(matches)} فایل جور
          </T>
        )}
      </View>
      {!!cl.phone && (
        <Pressable
          onPress={() => void Linking.openURL(`tel:${cl.phone}`)}
          accessibilityRole="button"
          accessibilityLabel={`تماس با ${cl.name}`}
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.priTint, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="phone" size={20} color={c.priText} />
        </Pressable>
      )}
    </Card>
  );
}

export default function Clients() {
  const c = useColors();
  const top = useSafeAreaInsets().top;
  const data = useQuery('clients', load);
  const listings = data?.listings ?? NONE;
  const renderItem = useCallback(({ item }: { item: Client }) => <ClientRow cl={item} listings={listings} />, [listings]);
  return (
    <FlatList
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={{ paddingTop: top + 12, paddingHorizontal: 16, paddingBottom: 32, gap: 10 }}
      data={data?.clients ?? []}
      keyExtractor={(cl) => cl.id}
      renderItem={renderItem}
      ListHeaderComponent={
        <Header
          title="مشتری‌ها"
          sub={data ? `${toFaDigits(data.clients.length)} مشتری` : ' '}
          action={
            <Pressable
              onPress={() => router.push('/clients/new')}
              accessibilityRole="button"
              accessibilityLabel="مشتری تازه"
              style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.pri, alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name="plus" size={22} color={c.priInk} thick />
            </Pressable>
          }
        />
      }
      ListEmptyComponent={data ? <Empty text="هنوز مشتری‌ای ثبت نشده است." /> : undefined}
    />
  );
}
