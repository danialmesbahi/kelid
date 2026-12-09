import { useCallback } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { dealLabel, headlinePrice, listingFacts, listingPlace, listingTitle, secondaryPrice, type KelidStore } from '@kelid/core';
import { useQuery } from '../../src/data';
import { Button, Card, Cover, Empty, Icon, Plaque, SectionTitle, T } from '../../src/ui';
import { dealColor, useColors } from '../../src/theme';

export default function FileDetail() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  // null یعنی پیدا نشد؛ undefined یعنی هنوز در حال خواندن.
  const load = useCallback(async (s: KelidStore) => (await s.getListing(id)) ?? null, [id]);
  const l = useQuery(`listing:${id}`, load);

  if (!l) return <View style={{ flex: 1, backgroundColor: c.bg, padding: 16 }}>{l === null && <Empty text="این فایل پیدا نشد." />}</View>;
  const facts = listingFacts(l);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 20 }}>
      <Stack.Screen options={{ title: listingTitle(l) }} />
      <Cover kind={l.kind} style={{ height: 230, borderRadius: 20 }} />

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
    </ScrollView>
  );
}
