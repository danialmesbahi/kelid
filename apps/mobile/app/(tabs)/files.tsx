import { useCallback, useState } from 'react';
import { FlatList, Pressable, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { normalizeForSearch, toFaDigits, type DealType, type KelidStore, type Listing } from '@kelid/core';
import { useQuery } from '../../src/data';
import { Header } from '../../src/Screen';
import { ListingRow } from '../../src/ListingCard';
import { Empty, Icon, Segmented } from '../../src/ui';
import { font, radius, useColors } from '../../src/theme';

type DealFilter = 'all' | DealType;
const listAll = (s: KelidStore) => s.listListings();

/** جستجو روی همان متنی که مشاور می‌بیند؛ ی/ک عربی و فاصلهٔ مجازی یکسان می‌شوند. */
function matches(l: Listing, q: string): boolean {
  if (!q) return true;
  const hay = normalizeForSearch([l.neighborhood, l.street, l.owner.name, l.owner.phone, l.description ?? '', String(l.plaque ?? '')].join(' '));
  return q.split(' ').every((w) => hay.includes(w));
}

export default function Files() {
  const c = useColors();
  const top = useSafeAreaInsets().top;
  const [deal, setDeal] = useState<DealFilter>('all');
  const [query, setQuery] = useState('');
  const all = useQuery('files', listAll);
  const q = normalizeForSearch(query).trim();
  const shown = all?.filter((l) => (deal === 'all' || l.deal === deal) && matches(l, q));
  const renderItem = useCallback(({ item }: { item: Listing }) => <ListingRow l={item} />, []);

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={{ paddingTop: top + 12, paddingHorizontal: 16, paddingBottom: 32, gap: 10 }}
      keyboardDismissMode="on-drag"
      data={shown ?? []}
      keyExtractor={(l) => l.id}
      renderItem={renderItem}
      ListEmptyComponent={shown ? <Empty text={all?.length ? 'فایلی با این جستجو پیدا نشد.' : 'هنوز فایلی ثبت نشده است.'} /> : undefined}
      ListHeaderComponent={
        <View style={{ gap: 14, marginBottom: 6 }}>
          <Header
            title="فایل‌ها"
            sub={all ? `${toFaDigits(all.length)} فایل` : ' '}
            action={
              <Pressable
                onPress={() => router.push('/add')}
                accessibilityRole="button"
                accessibilityLabel="فایل تازه"
                style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.pri, alignItems: 'center', justifyContent: 'center' }}
              >
                <Icon name="plus" size={22} color={c.priInk} thick />
              </Pressable>
            }
          />
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              backgroundColor: c.paper,
              borderColor: c.line,
              borderWidth: 1,
              borderRadius: radius.m,
              paddingHorizontal: 12,
            }}
          >
            <Icon name="search" size={18} color={c.faint} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="محله، خیابان، مالک یا پلاک"
              placeholderTextColor={c.faint}
              returnKeyType="search"
              clearButtonMode="while-editing"
              style={{ flex: 1, height: 46, fontFamily: font.regular, fontSize: 15, color: c.ink, textAlign: 'right' }}
            />
          </View>
          <Segmented<DealFilter>
            value={deal}
            onChange={setDeal}
            options={[
              { value: 'all', label: 'همه' },
              { value: 'sale', label: 'فروش' },
              { value: 'rent', label: 'اجاره' },
              { value: 'full', label: 'رهن کامل' },
            ]}
          />
        </View>
      }
    />
  );
}
