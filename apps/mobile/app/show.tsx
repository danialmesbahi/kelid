import { featureIcon } from '@kelid/ui/icons';
import { PageSkeleton, SectionSkeleton } from '../src/Skeleton';
import { useCallback, useState } from 'react';
import { Image, Pressable, ScrollView, StatusBar, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dealLabel, defaultListingTitle, headlinePrice, listingFacts, listingTitle, secondaryPrice, toFaDigits, type KelidStore } from '@kelid/core';
import { useQuery } from '../src/data';
import { dataUri } from '../src/photos';
import { Button, Cover, Icon, T } from '../src/ui';
import { dealColor, radius, useColors } from '../src/theme';

/**
 * نمایش فایل‌ها به مشتری روی گوشی: عکس بزرگ و مشخصات، بدون مالک و نشانی. ورق زدن بین فایل‌ها با دکمه‌ها.
 * `ids`: فایل‌های انتخاب‌شده با ویرگول؛ نبودنش یعنی پنج فایل تازه.
 */
export default function ShowScreen() {
  const c = useColors();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { ids = '' } = useLocalSearchParams<{ ids?: string }>();
  const load = useCallback(
    async (s: KelidStore) => {
      const all = await s.listListings();
      const want = ids.split(',').filter(Boolean);
      return want.length ? want.map((id) => all.find((l) => l.id === id)).filter((l) => l !== undefined) : all.slice(0, 5);
    },
    [ids],
  );
  const list = useQuery(`show:${ids}`, load);
  const [i, setI] = useState(0);
  const p = list?.[i];
  const loadPhotos = useCallback((s: KelidStore) => (p ? s.listPhotos(p.id) : Promise.resolve([])), [p]);
  const photos = useQuery(`photos:${p?.id ?? ''}`, loadPhotos);
  if (!list) return <PageSkeleton kind="detail" fullScreen />;
  if (!p)
    return (
      <View style={{ flex: 1, backgroundColor: c.paper, justifyContent: 'center', alignItems: 'center', gap: 16 }}>
        <T>فایلی برای نمایش نیست.</T>
        <Button title="برگشت" onPress={() => router.canGoBack() ? router.back() : router.replace('/files')} />
      </View>
    );
  const n = list.length;
  const h = Math.round(width * 0.75);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar hidden />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 96 }}>
        {!photos ? (
          <View style={{ height: h }}><SectionSkeleton kind="media" height={h} /></View>
        ) : photos.length > 0 ? (
          <ScrollView key={p.id} horizontal pagingEnabled showsHorizontalScrollIndicator={false}>
            {photos.map((ph) => (
              <Image key={ph.id} source={{ uri: dataUri(ph.mime, ph.thumb) }} style={{ width, height: h, backgroundColor: c.sunk }} />
            ))}
          </ScrollView>
        ) : (
          <Cover kind={p.kind} style={{ width, height: h }} />
        )}
        <View style={{ padding: 20, gap: 14 }}>
          <T w="semibold" color={dealColor(c, p.deal)}>
            {dealLabel[p.deal]} · {!!p.title && defaultListingTitle(p) + ' · '}{p.neighborhood}
          </T>
          <T w="bold" size={26} style={{ lineHeight: 38 }}>
            {listingTitle(p)}
          </T>
          <View>
            <T w="bold" size={22}>
              {headlinePrice(p)}
              {p.deal === 'sale' ? ' تومان' : ''}
            </T>
            <T color={c.mute}>{secondaryPrice(p)}</T>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', backgroundColor: c.paper, borderRadius: radius.l, borderWidth: 1, borderColor: c.line }}>
            {listingFacts(p).map(([k, v]) => (
              <View key={k} style={{ width: '50%', padding: 14 }}>
                <T size={13} color={c.mute}>
                  {k}
                </T>
                <T w="semibold">{v}</T>
              </View>
            ))}
          </View>
          {p.features.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {p.features.map((f) => (
                <View
                  key={f}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: c.line,
                    paddingHorizontal: 12,
                    paddingVertical: 4,
                    backgroundColor: c.paper,
                  }}
                >
                  <Icon name={featureIcon(f) ?? 'check'} size={20} color={c.priText} />
                  <T size={14}>{f}</T>
                </View>
              ))}
            </View>
          )}
          {!!p.description?.trim() && <T color={c.ink2}>{p.description}</T>}
        </View>
      </ScrollView>

      <View style={{ position: 'absolute', top: insets.top + 8, left: 16 }}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="بستن"
          style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="x" color="#FFFFFF" />
        </Pressable>
      </View>

      {n > 1 && (
        <View
          style={{
            position: 'absolute',
            left: 16,
            right: 16,
            bottom: insets.bottom + 16,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            backgroundColor: c.deep,
            borderRadius: radius.l,
            padding: 8,
          }}
        >
          <Pressable onPress={() => setI((i + n - 1) % n)} accessibilityRole="button" accessibilityLabel="فایل قبلی" style={{ padding: 10 }}>
            <Icon name="chr" color={c.deepInk} />
          </Pressable>
          <T color={c.deepInk} style={{ flex: 1, textAlign: 'center' }}>
            {toFaDigits(i + 1)} از {toFaDigits(n)}
          </T>
          <Pressable onPress={() => setI((i + 1) % n)} accessibilityRole="button" accessibilityLabel="فایل بعدی" style={{ padding: 10 }}>
            <Icon name="chl" color={c.deepInk} />
          </Pressable>
        </View>
      )}
    </View>
  );
}
