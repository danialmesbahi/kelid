import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { DEAL_STAGES, dealCommission, formatToman, jalaliOf, tehranDayKey, toFaDigits, type DealStage, type KelidStore } from '@kelid/core';
import { useQuery } from '../../../src/data';
import { DealCard } from '../../../src/DealCard';
import { mix } from '../../../src/form';
import { Screen } from '../../../src/Screen';
import { Icon, T } from '../../../src/ui';
import { useColors } from '../../../src/theme';

const load = async (s: KelidStore) => {
  const [deals, listings, clients] = await Promise.all([s.listDeals(), s.listListings(), s.listClients()]);
  return { deals, listings, clients };
};

type Live = Exclude<DealStage, 'lost'>;
const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
const LIMIT = 8;
const EMPTY: Record<Live, string> = {
  talking: 'معامله‌ای در مذاکره نیست. از «معامله تازه» شروع کنید.',
  deposit: 'هنوز بیعانه‌ای گرفته نشده.',
  signed: 'قرارداد امضاشده‌ای در راه نیست.',
  done: 'معامله تمام‌شده‌ای نیست.',
};

const openAll = (stage: DealStage | '') => router.push({ pathname: '/all-deals', params: { stage } });

/** خط معامله‌ها روی گوشی (DealsPage وب): زبانه‌های مرحله و کارت‌های همان مرحله. */
export default function Deals() {
  const c = useColors();
  const data = useQuery('deals', load);
  const [tab, setTab] = useState<Live>('talking');
  if (!data) return <View style={{ flex: 1, backgroundColor: c.paper }} />;

  const listings = new Map(data.listings.map((l) => [l.id, l]));
  const clients = new Map(data.clients.map((x) => [x.id, x]));
  const live = data.deals.filter((d) => d.stage !== 'lost');
  const lost = data.deals.filter((d) => d.stage === 'lost');
  const inProgress = live.filter((d) => d.stage !== 'done');
  const month = jalaliOf(tehranDayKey());
  const earned = live
    .filter((d) => {
      if (d.stage !== 'done' || !d.closedAt) return false;
      const j = jalaliOf(tehranDayKey(new Date(d.closedAt)));
      return j.y === month.y && j.m === month.m;
    })
    .reduce((s, d) => s + dealCommission(d), 0);
  const coming = inProgress.reduce((s, d) => s + dealCommission(d), 0);
  const mine = live.filter((d) => d.stage === tab);

  const sum = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: 6, columnGap: 10 }}>
      <T size={14} color={c.mute}>
        {inProgress.length ? (
          <>
            <T size={14} w="bold">
              {`${toFaDigits(inProgress.length)} معامله`}
            </T>
            {' در جریان است.'}
          </>
        ) : (
          'معامله در جریانی ندارید.'
        )}
      </T>
      {lost.length > 0 && (
        <Pressable
          onPress={() => openAll('lost')}
          accessibilityRole="button"
          hitSlop={7}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 2, height: 30, paddingStart: 10, paddingEnd: 6, borderRadius: 99, backgroundColor: c.sunk }}
        >
          <T size={12.5} w="semibold" color={c.ink2}>
            {`${toFaDigits(lost.length)} سر نگرفته`}
          </T>
          <Icon name="chl" size={14} color={c.ink2} />
        </Pressable>
      )}
    </View>
  );

  const stat = (label: string, value: string, gold?: boolean) => (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        gap: 2,
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderStartWidth: gold ? 1 : 0,
        borderColor: c.line,
      }}
    >
      {gold && (
        <Svg pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} width="100%" height="100%">
          <Defs>
            <LinearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={mix(c.brass, c.paper, 0.1)} />
              <Stop offset="1" stopColor={c.paper} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#gold)" />
        </Svg>
      )}
      <T size={12.5} color={c.mute}>
        {label}
      </T>
      <T size={19} w={gold ? 'semibold' : 'light'} color={gold ? c.brassText : c.ink} numberOfLines={1} style={{ lineHeight: 26 }}>
        {value}
      </T>
    </View>
  );

  const action = (
    <>
      <Pressable
        onPress={() => router.push('/new-deal')}
        accessibilityRole="button"
        style={({ pressed }) => ({
          alignSelf: 'flex-start',
          marginTop: 20,
          height: 44,
          paddingHorizontal: 16,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          borderRadius: 12,
          backgroundColor: c.pri,
          opacity: pressed ? 0.85 : 1,
          shadowColor: c.pri,
          shadowOpacity: 0.35,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 8 },
        })}
      >
        <Icon name="plus" size={16} thick color={c.priInk} />
        <T size={15} w="semibold" color={c.priInk}>
          معامله تازه
        </T>
      </Pressable>
      <View
        style={{ width: '100%', flexDirection: 'row', borderWidth: 1, borderColor: c.line, borderRadius: 16, backgroundColor: c.paper, overflow: 'hidden' }}
      >
        {stat('کمیسیون در راه', coming ? formatToman(coming) : '—')}
        {stat(`درآمد ${MONTHS[month.m - 1]}`, earned ? formatToman(earned) : '—', true)}
      </View>
    </>
  );

  return (
    <Screen eyebrow="قراردادها" title="خط معامله‌ها" sub={sum} action={action} gap={22} headGap={4}>
      <View style={{ flexDirection: 'row', gap: 5, paddingTop: 2, paddingBottom: 6 }} accessibilityRole="tablist" accessibilityLabel="مرحله‌ها">
        {DEAL_STAGES.map((s) => {
          const on = tab === s.id;
          const n = live.filter((d) => d.stage === s.id).length;
          return (
            <Pressable
              key={s.id}
              onPress={() => setTab(s.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={{
                flex: 1,
                minWidth: 0,
                height: 42,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 5,
                paddingHorizontal: 4,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: on ? 'transparent' : c.line2,
                backgroundColor: on ? c.ink : c.paper,
              }}
            >
              <T size={13.5} w="semibold" color={on ? c.paper : c.ink2} numberOfLines={1}>
                {s.label}
              </T>
              <View
                style={{
                  minWidth: 20,
                  height: 20,
                  paddingHorizontal: 5,
                  borderRadius: 99,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: on ? 'rgba(255,255,255,0.18)' : c.sunk,
                }}
              >
                <T size={12.5} w="semibold" color={on ? c.paper : c.ink2}>
                  {toFaDigits(n)}
                </T>
              </View>
            </Pressable>
          );
        })}
      </View>
      <View key={tab} style={{ gap: 12 }}>
        {mine.slice(0, LIMIT).map((d) => (
          <DealCard
            key={d.id}
            d={d}
            l={listings.get(d.listingId)}
            cl={d.clientId ? clients.get(d.clientId) : undefined}
            onPress={() => router.push(`/deal/${d.id}`)}
          />
        ))}
        {mine.length === 0 && (
          <View
            style={{
              marginVertical: 4,
              marginHorizontal: 6,
              paddingVertical: 14,
              paddingHorizontal: 12,
              borderWidth: 1.5,
              borderStyle: 'dashed',
              borderColor: c.line2,
              borderRadius: 14,
            }}
          >
            <T size={12.5} color={c.mute} style={{ textAlign: 'center', lineHeight: 21 }}>
              {EMPTY[tab]}
            </T>
          </View>
        )}
        {mine.length > LIMIT && (
          <Pressable
            onPress={() => openAll(tab)}
            accessibilityRole="button"
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              paddingVertical: 10,
              paddingHorizontal: 12,
              borderWidth: 1,
              borderColor: c.line,
              borderRadius: 14,
              backgroundColor: pressed ? c.sunk : c.paper,
            })}
          >
            <T size={13} w="semibold" color={c.ink2} style={{ flex: 1 }}>
              {`همه ${toFaDigits(mine.length)} معامله`}
            </T>
            <Icon name="chl" size={14} color={c.ink2} />
          </Pressable>
        )}
      </View>
    </Screen>
  );
}
