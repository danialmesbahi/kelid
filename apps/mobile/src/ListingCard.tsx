import { memo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useCoverUri } from './covers';
import { router } from 'expo-router';
import {
  dealLabel,
  floorLabel,
  formatArea,
  hasBedrooms,
  headlinePrice,
  listingPlace,
  listingTitle,
  secondaryPrice,
  toFaDigits,
  type Listing,
} from '@kelid/core';
import { Card, Cover, Icon, Plaque, T } from './ui';
import { dealColor, useColors } from './theme';

const statusLabel: Partial<Record<Listing['status'], string>> = { reserved: 'رزرو', negotiating: 'در مذاکره', closed: 'معامله شد' };

/** ردیف فایل: عکس کوچک کنار جزئیات، مثل نمای فهرست وب روی گوشی. */
export const ListingRow = memo(function ListingRow({ l }: { l: Listing }) {
  const c = useColors();
  const facts = [
    `${formatArea(l.area)} متر`,
    hasBedrooms(l) && l.bedrooms > 0 ? `${toFaDigits(l.bedrooms)} خواب` : '',
    l.floor !== undefined ? `طبقه ${floorLabel(l)}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const badge = statusLabel[l.status];
  const cover = useCoverUri(l.id);
  return (
    <Card onPress={() => router.push(`/files/${l.id}`)} label={listingTitle(l)} style={s.row}>
      {cover ? <Image source={{ uri: cover }} style={[s.ph, { backgroundColor: c.sunk }]} /> : <Cover kind={l.kind} style={s.ph} />}
      <View style={s.bd}>
        <View style={s.tags}>
          <Plaque value={l.plaque} deal={l.deal} small />
          <T size={12.5} w="semibold" color={dealColor(c, l.deal)}>
            {dealLabel[l.deal]}
          </T>
          {badge && (
            <View style={[s.badge, { backgroundColor: c.warnTint }]}>
              <T size={11.5} w="semibold" color={c.warn}>
                {badge}
              </T>
            </View>
          )}
        </View>
        <T w="bold" numberOfLines={1}>
          {listingTitle(l)}
        </T>
        <View style={s.loc}>
          <Icon name="pin" size={14} color={c.mute} />
          <T size={13} color={c.mute} numberOfLines={1} style={{ flexShrink: 1 }}>
            {listingPlace(l)}
          </T>
        </View>
        <T size={13} color={c.ink2} numberOfLines={1}>
          {facts}
        </T>
        <View style={s.ft}>
          <T w="bold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>
            {headlinePrice(l)}
          </T>
          <T size={12} color={c.mute} numberOfLines={1} style={{ flexShrink: 1 }}>
            {secondaryPrice(l)}
          </T>
        </View>
      </View>
    </Card>
  );
});

const s = StyleSheet.create({
  row: { flexDirection: 'row', padding: 10, gap: 12 },
  ph: { width: 104, borderRadius: 14, minHeight: 118 },
  bd: { flex: 1, gap: 2, minWidth: 0 },
  tags: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  badge: { paddingHorizontal: 7, borderRadius: 6 },
  loc: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ft: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 4 },
});
