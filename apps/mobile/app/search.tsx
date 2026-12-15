import { SectionSkeleton } from '../src/Skeleton';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { filterListings, headlinePrice, listingPlace, listingTitle, normalizeForSearch, normalizePhone, toEnDigits, type KelidStore } from '@kelid/core';
import type { IconName } from '@kelid/ui/icons';
import { useQuery } from '../src/data';
import { Icon, Plaque, T } from '../src/ui';
import { font, useColors } from '../src/theme';
import { initial } from '../src/people';

const ACTIONS: Array<{ label: string; to: Href; icon: IconName }> = [
  { label: 'ثبت فایل جدید', to: '/add', icon: 'plus' },
  { label: 'ثبت مشتری جدید', to: '/clients/new', icon: 'user' },
  { label: 'شروع نمایش به مشتری', to: '/show', icon: 'show' },
  { label: 'تنظیمات و اشتراک', to: '/settings', icon: 'set' },
];

const load = async (s: KelidStore) => {
  const [listings, clients] = await Promise.all([s.listListings(), s.listClients()]);
  return { listings, clients };
};

/** جستجوی سراسری (CommandPalette وب روی گوشی): فایل‌ها، مشتری‌ها و کارها، همه روی همین دستگاه. */
export default function Search() {
  const c = useColors();
  const top = useSafeAreaInsets().top;
  const data = useQuery('search', load);
  const [q, setQ] = useState('');

  const res = useMemo(() => {
    if (!data) return null;
    const nq = normalizeForSearch(q);
    const digits = toEnDigits(q).replace(/\D/g, '');
    const phoneQ = digits.length >= 3 && digits.length * 2 > q.replace(/\s/g, '').length ? digits : '';
    return {
      files: filterListings(data.listings, { query: q }).slice(0, 5),
      clients: data.clients
        .filter(
          (cl) =>
            !nq ||
            normalizeForSearch(`${cl.name} ${cl.need.neighborhoods.join(' ')} ${normalizePhone(cl.phone)}`).includes(nq) ||
            (!!phoneQ && normalizePhone(cl.phone).includes(phoneQ)),
        )
        .slice(0, 3),
      actions: ACTIONS.filter((a) => !nq || normalizeForSearch(a.label).includes(nq)),
    };
  }, [data, q]);

  const open = (to: Href) => {
    router.back();
    router.push(to);
  };
  const group = (label: string) => (
    <T size={13} w="semibold" color={c.mute} style={{ paddingHorizontal: 12, paddingTop: 12, paddingBottom: 4 }}>
      {label}
    </T>
  );
  const row = (key: string, to: Href, body: ReactNode) => (
    <Pressable
      key={key}
      onPress={() => open(to)}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 52,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 12,
        backgroundColor: pressed ? c.sunk : 'transparent',
      })}
    >
      {body}
    </Pressable>
  );
  const empty = res && !res.files.length && !res.clients.length && !res.actions.length;

  return (
    <View style={{ flex: 1, backgroundColor: c.paper, paddingTop: top ? 0 : 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10 }}>
        <T w="bold" size={19} style={{ flex: 1 }} accessibilityRole="header">
          جستجو
        </T>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="بستن"
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.sunk, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="x" color={c.ink} />
        </Pressable>
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          height: 50,
          marginHorizontal: 16,
          paddingHorizontal: 14,
          borderRadius: 14,
          borderWidth: 1,
          borderColor: c.line2,
        }}
      >
        <Icon name="search" color={c.priText} />
        <TextInput
          value={q}
          onChangeText={setQ}
          autoFocus
          returnKeyType="search"
          placeholder="کد فایل، محله، نام مشتری یا یک کار"
          placeholderTextColor={c.faint}
          accessibilityLabel="جستجو"
          style={{ flex: 1, height: '100%', fontFamily: font.regular, fontSize: 16, color: c.ink, textAlign: 'right' }}
        />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 4, paddingBottom: 40 }}>
        {!data && <SectionSkeleton kind="results" />}
        {empty && (
          <T color={c.mute} style={{ textAlign: 'center', padding: 24 }}>
            چیزی پیدا نشد.
          </T>
        )}
        {!!res?.files.length && group('فایل‌ها')}
        {res?.files.map((l) =>
          row(
            l.id,
            `/files/${l.id}`,
            <>
              <Plaque value={l.plaque} deal={l.deal} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="semibold" numberOfLines={1}>
                  {listingTitle(l)}
                </T>
                <T size={13} color={c.mute} numberOfLines={1}>
                  {listingPlace(l)}
                </T>
              </View>
              <T w="semibold" size={14}>
                {headlinePrice(l)}
              </T>
            </>,
          ),
        )}
        {!!res?.clients.length && group('مشتری‌ها')}
        {res?.clients.map((cl) =>
          row(
            cl.id,
            `/clients/${cl.id}`,
            <>
              <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: c.sunk, alignItems: 'center', justifyContent: 'center' }}>
                <T w="bold" size={13}>
                  {initial(cl.name)}
                </T>
              </View>
              <View style={{ flex: 1 }}>
                <T w="semibold">{cl.name}</T>
                <T size={13} color={c.mute} numberOfLines={1}>
                  {cl.need.neighborhoods.join('، ')}
                </T>
              </View>
            </>,
          ),
        )}
        {!!res?.actions.length && group('کارها')}
        {res?.actions.map((a) =>
          row(
            String(a.to),
            a.to,
            <>
              <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: c.sunk, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={a.icon} size={16} color={c.ink} />
              </View>
              <T style={{ flex: 1 }}>{a.label}</T>
            </>,
          ),
        )}
      </ScrollView>
    </View>
  );
}
