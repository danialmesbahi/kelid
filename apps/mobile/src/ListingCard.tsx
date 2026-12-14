import { memo } from 'react';
import { Image, Pressable, View } from 'react-native';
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
import { useCoverUri } from './covers';
import { Cover, Icon, Plaque, T } from './ui';
import { dealColor, useColors } from './theme';

export const statusLabel: Partial<Record<Listing['status'], string>> = { reserved: 'رزرو', negotiating: 'در مذاکره', closed: 'معامله شد' };

const open = (l: Listing) => router.push(`/files/${l.id}`);

/** ردیف فهرست فایل‌ها روی گوشی (listgrid وب): پلاک، عنوان و محله، و قیمت؛ با خط جداکننده. */
export const FileRow = memo(function FileRow({ l, first }: { l: Listing; first?: boolean }) {
  const c = useColors();
  const st = statusLabel[l.status];
  return (
    <Pressable
      onPress={() => open(l)}
      accessibilityRole="button"
      accessibilityLabel={listingTitle(l)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 12,
        paddingHorizontal: 6,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: c.line,
        backgroundColor: pressed ? c.sunk : 'transparent',
      })}
    >
      <View style={{ width: 56, alignItems: 'flex-start' }}>
        <Plaque value={l.plaque} deal={l.deal} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        {/* روی گوشی عنوان می‌شکند تا متراژ، مهم‌ترین بخش آن، بریده نشود (fl-t وب) */}
        <T w="semibold">
          {listingTitle(l)}
        </T>
        <T size={13} color={c.mute} numberOfLines={1}>
          {listingPlace(l)}
          {st ? ` · ${st}` : ''}
        </T>
      </View>
      <View style={{ alignItems: 'flex-start', maxWidth: '45%' }}>
        <T w="bold" numberOfLines={1}>
          {headlinePrice(l)}
        </T>
        <T size={13} color={c.mute} numberOfLines={1}>
          {secondaryPrice(l)}
        </T>
      </View>
    </Pressable>
  );
});

/** کارت فایل (pcard وب): عکس با پلاک و نوع معامله رویش، عنوان، محله، مشخصات و قیمت زیر خط‌چین. */
export const FileCard = memo(function FileCard({ l, go = false }: { l: Listing; go?: boolean }) {
  const c = useColors();
  const cover = useCoverUri(l.id);
  const st = statusLabel[l.status];
  return (
    <Pressable
      onPress={() => open(l)}
      accessibilityRole="button"
      accessibilityLabel={listingTitle(l)}
      style={({ pressed }) => ({
        padding: 7,
        borderRadius: 26,
        backgroundColor: c.paper,
        borderWidth: 1,
        borderColor: c.line,
        shadowColor: '#121412',
        shadowOpacity: 0.1,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 8 },
        transform: [{ scale: pressed ? 0.985 : 1 }],
      })}
    >
      <View style={{ aspectRatio: 5 / 4, borderRadius: 19, overflow: 'hidden', backgroundColor: c.sunk }}>
        {cover ? (
          <Image source={{ uri: cover }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        ) : (
          <Cover kind={l.kind} style={{ flex: 1 }} />
        )}
        <View style={{ position: 'absolute', top: 10, right: 10, left: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Plaque value={l.plaque} deal={l.deal} />
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              height: 26,
              paddingRight: 10,
              paddingLeft: 11,
              borderRadius: 99,
              backgroundColor: 'rgba(255,255,255,0.92)',
            }}
          >
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dealColor(c, l.deal) }} />
            <T size={12.5} w="bold" color="#121412">
              {dealLabel[l.deal]}
            </T>
          </View>
        </View>
        {!!st && (
          <View
            style={{
              position: 'absolute',
              bottom: 10,
              right: 10,
              height: 24,
              justifyContent: 'center',
              paddingHorizontal: 10,
              borderRadius: 99,
              backgroundColor: c.warnTint,
            }}
          >
            <T size={12} w="bold" color={c.warn}>
              {st}
            </T>
          </View>
        )}
        {l.photoCount > 0 && (
          <View
            style={{
              position: 'absolute',
              bottom: 10,
              left: 10,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              height: 24,
              paddingHorizontal: 9,
              borderRadius: 8,
              backgroundColor: 'rgba(18,20,18,0.62)',
            }}
          >
            <Icon name="cam" size={14} color="#FFFFFF" />
            <T size={12} color="#FFFFFF">
              {toFaDigits(l.photoCount)}
            </T>
          </View>
        )}
      </View>
      <View style={{ gap: 2, paddingTop: 12, paddingHorizontal: 9, paddingBottom: 6 }}>
        <T w="bold" size={16.5} numberOfLines={1}>
          {listingTitle(l)}
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Icon name="pin" size={14} color={c.mute} />
          <T size={13} color={c.mute} numberOfLines={1} style={{ flexShrink: 1 }}>
            {l.neighborhood}
            {l.street ? `، ${l.street}` : ''}
          </T>
        </View>
        <T size={13} color={c.ink2} style={{ marginTop: 2 }}>
          <T size={13} w="bold" color={c.ink2}>
            {formatArea(l.area)}
          </T>{' '}
          متر
          {hasBedrooms(l) && l.bedrooms > 0 && (
            <>
              {' · '}
              <T size={13} w="bold" color={c.ink2}>
                {toFaDigits(l.bedrooms)}
              </T>{' '}
              خواب
            </>
          )}
          {l.floor !== undefined && (
            <>
              {' · طبقه '}
              <T size={13} w="bold" color={c.ink2}>
                {floorLabel(l)}
              </T>
            </>
          )}
        </T>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginTop: 12,
            paddingTop: 12,
            borderTopWidth: 1,
            borderStyle: 'dashed',
            borderTopColor: c.line2,
          }}
        >
          <View style={{ minWidth: 0, flexShrink: 1 }}>
            <T w="bold" size={19} numberOfLines={1} style={{ lineHeight: 25 }}>
              {headlinePrice(l)}
            </T>
            <T size={12} color={c.mute} numberOfLines={1}>
              {secondaryPrice(l)}
            </T>
          </View>
          {go && (
            <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: c.sunk, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="chl" size={16} color={c.ink2} />
            </View>
          )}
        </View>
      </View>
    </Pressable>
  );
});
