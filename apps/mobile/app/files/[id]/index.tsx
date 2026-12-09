import { useCallback } from 'react';
import { Alert, Image, Linking, Pressable, ScrollView, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { dealLabel, formatPlaque, headlinePrice, listingFacts, listingPlace, listingTitle, secondaryPrice, type KelidStore } from '@kelid/core';
import { useQuery, useStore } from '../../../src/data';
import { useToast } from '../../../src/Toast';
import { ListingPhotos } from '../../../src/photos';
import { shareListing } from '../../../src/share';
import { useAuth } from '../../../src/auth/AuthContext';
import { useCoverUri } from '../../../src/covers';
import { Button, Card, Cover, Empty, Icon, Plaque, SectionTitle, T } from '../../../src/ui';
import { dealColor, useColors } from '../../../src/theme';

export default function FileDetail() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  // null یعنی پیدا نشد؛ undefined یعنی هنوز در حال خواندن.
  const load = useCallback(async (s: KelidStore) => (await s.getListing(id)) ?? null, [id]);
  const l = useQuery(`listing:${id}`, load);
  const store = useStore();
  const toast = useToast();
  const cover = useCoverUri(id);
  const officeName = useAuth().session?.office.name ?? '';

  if (!l) return <View style={{ flex: 1, backgroundColor: c.bg, padding: 16 }}>{l === null && <Empty text="این فایل پیدا نشد." />}</View>;
  const facts = listingFacts(l);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 20 }}>
      <Stack.Screen
        options={{
          title: listingTitle(l),
          headerRight: () => (
            <Pressable onPress={() => router.push(`/files/${l.id}/edit`)} accessibilityRole="button" accessibilityLabel="ویرایش فایل" hitSlop={10}>
              <Icon name="edit" size={22} color={c.priText} />
            </Pressable>
          ),
        }}
      />
      {cover ? (
        <Image source={{ uri: cover }} style={{ height: 230, borderRadius: 20, backgroundColor: c.sunk }} />
      ) : (
        <Cover kind={l.kind} style={{ height: 230, borderRadius: 20 }} />
      )}

      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Plaque value={l.plaque} deal={l.deal} />
          <T w="semibold" color={dealColor(c, l.deal)}>
            {dealLabel[l.deal]}
          </T>
        </View>
        <T w="bold" size={24} style={{ lineHeight: 36 }}>
          {listingTitle(l)}
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Icon name="pin" size={16} color={c.mute} />
          <T color={c.mute}>{listingPlace(l)}</T>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Button title="نمایش به مشتری" icon="show" onPress={() => router.push({ pathname: '/show', params: { ids: l.id } })} />
        </View>
        <View style={{ flex: 1 }}>
          <Button kind="ghost" title="فرستادن" icon="send" onPress={() => void shareListing(l, officeName)} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Button kind="ghost" title="قرار بازدید" icon="cal" onPress={() => router.push({ pathname: '/visit', params: { listingId: l.id } })} />
        </View>
        {l.status !== 'closed' && (
          <View style={{ flex: 1 }}>
            <Button kind="ghost" title="شروع معامله" icon="deal" onPress={() => router.push({ pathname: '/deals/new', params: { listingId: l.id } })} />
          </View>
        )}
      </View>

      <Card style={{ padding: 16, gap: 2 }}>
        <T w="bold" size={22}>
          {headlinePrice(l)}
        </T>
        <T color={c.mute}>
          {secondaryPrice(l)}
          {l.negotiable ? ' · قابل مذاکره' : ''}
        </T>
      </Card>

      <View>
        <SectionTitle>عکس‌ها</SectionTitle>
        <ListingPhotos listingId={l.id} />
      </View>

      <View>
        <SectionTitle>مشخصات</SectionTitle>
        <Card style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {facts.map(([k, v], i) => (
            <View key={k} style={{ width: '50%', padding: 14, borderColor: c.line, borderTopWidth: i > 1 ? 1 : 0 }}>
              <T size={13} color={c.mute}>
                {k}
              </T>
              <T w="semibold">{v}</T>
            </View>
          ))}
        </Card>
      </View>

      {l.features.length > 0 && (
        <View>
          <SectionTitle>امکانات</SectionTitle>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {l.features.map((f) => (
              <View
                key={f}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  backgroundColor: c.paper,
                  borderColor: c.line,
                  borderWidth: 1,
                  borderRadius: 999,
                  paddingHorizontal: 12,
                  paddingVertical: 4,
                }}
              >
                <Icon name="check" size={14} color={c.ok} />
                <T size={14}>{f}</T>
              </View>
            ))}
          </View>
        </View>
      )}

      {!!l.description && (
        <View>
          <SectionTitle>توضیحات</SectionTitle>
          <T color={c.ink2}>{l.description}</T>
        </View>
      )}

      <View>
        <SectionTitle>مالک</SectionTitle>
        <Card style={{ padding: 16, gap: 12 }}>
          <View>
            <T w="bold">{l.owner.name || 'بدون نام'}</T>
            {!!l.owner.bestTime && (
              <T size={13} color={c.mute}>
                بهترین زمان تماس: {l.owner.bestTime}
              </T>
            )}
          </View>
          {!!l.owner.phone && (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Button title="تماس" icon="phone" onPress={() => void Linking.openURL(`tel:${l.owner.phone}`)} />
              </View>
              <View style={{ flex: 1 }}>
                <Button kind="ghost" title="پیامک" icon="msg" onPress={() => void Linking.openURL(`sms:${l.owner.phone}`)} />
              </View>
            </View>
          )}
        </Card>
      </View>

      <Button
        kind="ghost"
        icon="trash"
        title="بایگانی فایل"
        onPress={() =>
          Alert.alert(`بایگانی فایل ${formatPlaque(l.plaque)}`, 'فایل از فهرست‌ها برداشته می‌شود و می‌شود برش گرداند.', [
            { text: 'انصراف', style: 'cancel' },
            {
              text: 'بایگانی',
              style: 'destructive',
              onPress: () =>
                void store.archiveListing(l.id).then(() => {
                  router.back();
                  toast(`فایل ${formatPlaque(l.plaque)} بایگانی شد`, { label: 'برگرداندن', run: () => store.restoreListing(l.id) });
                }),
            },
          ])
        }
      />
    </ScrollView>
  );
}
