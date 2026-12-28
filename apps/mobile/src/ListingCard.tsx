import { memo } from 'react';
import { Image, View } from 'react-native';
import { router } from 'expo-router';
import {
  dealLabel,
  defaultListingTitle,
  floorLabel,
  formatArea,
  hasBedrooms,
  headlinePrice,
  kindLabel,
  listingPlace,
  listingTitle,
  secondaryPrice,
  toFaDigits,
  type Listing,
} from '@kelid/core';
import { Tap } from './motion';
import { useCoverUri } from './covers';
import { Cover, Icon, Plaque, T } from './ui';
import { dealColor, useColors, type ListingView } from './theme';
import { IconSwitch } from './select';

export function ListingViewSwitch({ value, onChange }: { value: ListingView; onChange: (v: ListingView) => void }) {
  return (
    <IconSwitch<ListingView>
      value={value}
      onChange={onChange}
      options={[
        { value: 'list', icon: 'list', label: 'فهرست' },
        { value: 'grid', icon: 'grid', label: 'شبکه‌ای' },
        { value: 'cards', icon: 'largeCard', label: 'کارت بزرگ' },
      ]}
    />
  );
}

export const statusLabel: Partial<Record<Listing['status'], string>> = { reserved: 'رزرو', negotiating: 'در مذاکره', closed: 'معامله شد' };

const open = (l: Listing) => router.push(`/files/${l.id}`);

/** ردیف فهرست فایل‌ها روی گوشی (listgrid وب): پلاک، عنوان و محله، و قیمت؛ با خط جداکننده. */
export const FileRow = memo(function FileRow({ l, first }: { l: Listing; first?: boolean }) {
  const c = useColors();
  const st = statusLabel[l.status];
  return (
    <Tap
      pressedScale={0.985}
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
        <T w="semibold" numberOfLines={2}>
          {listingTitle(l)}
        </T>
        {!!l.title && <T size={13} color={c.ink2} numberOfLines={1}>{defaultListingTitle(l)}</T>}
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
    </Tap>
  );
});

/** کارت فایل (pcard وب): عکس با پلاک و نوع معامله رویش، عنوان، محله، مشخصات و قیمت زیر خط‌چین. */
const FileCard = memo(function FileCard({ l, compact = false }: { l: Listing; compact?: boolean }) {
  const c = useColors();
  const cover = useCoverUri(l.id);
  const st = statusLabel[l.status];
  return (
    <Tap
      pressedScale={0.985}
      onPress={() => open(l)}
      accessibilityRole="button"
      accessibilityLabel={listingTitle(l)}
      style={{
        padding: compact ? 4 : 7,
        borderRadius: compact ? 18 : 26,
        backgroundColor: c.paper,
        borderWidth: 1,
        borderColor: c.line,
        shadowColor: '#121412',
        shadowOpacity: 0.1,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 8 },
      }}
    >
      <View style={{ aspectRatio: compact ? 1 : 5 / 4, borderRadius: compact ? 14 : 19, overflow: 'hidden', backgroundColor: c.sunk }}>
        {cover ? (
          <Image source={{ uri: cover }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
        ) : (
          <Cover kind={l.kind} style={{ flex: 1 }} />
        )}
        <View style={{ position: 'absolute', top: compact ? 6 : 10, right: compact ? 6 : 10, left: compact ? 6 : 10, flexDirection: 'row', flexWrap: 'wrap', rowGap: 4, alignItems: 'center', justifyContent: 'space-between' }}>
          <Plaque value={l.plaque} deal={l.deal} small={compact} />
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              height: 26,
              paddingRight: compact ? 6 : 10,
              paddingLeft: compact ? 6 : 11,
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
        {l.photoCount > 0 && !(compact && st) && (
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
      <View style={{ gap: 2, paddingTop: compact ? 7 : 12, paddingHorizontal: compact ? 5 : 9, paddingBottom: 6 }}>
        <T w="bold" size={compact ? 14 : 16.5} numberOfLines={1}>
          {listingTitle(l)}
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Icon name="pin" size={14} color={c.mute} />
          <T size={13} color={c.mute} numberOfLines={1} style={{ flexShrink: 1 }}>
            {l.neighborhood}
            {l.street ? `، ${l.street}` : ''}
          </T>
        </View>
        <T size={13} color={c.ink2} numberOfLines={compact ? 1 : undefined} style={{ marginTop: 2 }}>
          {!!l.title && kindLabel[l.kind] + ' · '}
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
            marginTop: compact ? 6 : 12,
            paddingTop: compact ? 6 : 12,
            borderTopWidth: 1,
            borderStyle: 'dashed',
            borderTopColor: c.line2,
          }}
        >
          <View style={{ minWidth: 0, flexShrink: 1 }}>
            <T w="bold" size={compact ? 14 : 19} numberOfLines={1} adjustsFontSizeToFit={compact} style={{ lineHeight: 25 }}>
              {headlinePrice(l)}
            </T>
            <T size={12} color={c.mute} numberOfLines={1}>
              {secondaryPrice(l)}
            </T>
          </View>
        </View>
      </View>
    </Tap>
  );
});

export function FileCards({ listings, inset = false, compact = false }: { listings: readonly Listing[]; inset?: boolean; compact?: boolean }) {
  if (compact) return (
    <View style={{ paddingHorizontal: inset ? 0 : 16, paddingTop: inset ? 0 : 16, paddingBottom: 20, gap: 12 }}>
      {listings.map((l, i) => i % 2 === 0 && (
        <View key={l.id} style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><FileCard l={l} compact /></View>
          <View style={{ flex: 1 }}>{listings[i + 1] && <FileCard l={listings[i + 1]!} compact />}</View>
        </View>
      ))}
    </View>
  );
  // «امروز» از هر طرف ۱۶ پیکسل فاصله دارد.
  return (
    <View style={{ paddingHorizontal: inset ? 8 : 24, paddingTop: inset ? 0 : 22, paddingBottom: 24, gap: 20 }}>
      {listings.map((l) => <FileCard key={l.id} l={l} />)}
    </View>
  );
}
