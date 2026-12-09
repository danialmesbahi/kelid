import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import {
  DEAL_STAGES,
  dealCommission,
  formatJalaliDay,
  formatToman,
  listingTitle,
  toFaDigits,
  type Client,
  type Deal,
  type KelidStore,
  type Listing,
} from '@kelid/core';
import { useQuery } from '../../../src/data';
import { Screen } from '../../../src/Screen';
import { STAGE_LABEL } from '../../../src/deals';
import { Card, Empty, Icon, Plaque, SectionTitle, Segmented, T } from '../../../src/ui';
import { useColors } from '../../../src/theme';

const load = async (s: KelidStore) => {
  const [deals, listings, clients] = await Promise.all([s.listDeals(), s.listListings(), s.listClients()]);
  return { deals, listings, clients };
};

type Filter = 'open' | 'done' | 'lost';

function DealRow({ d, l, cl }: { d: Deal; l?: Listing; cl?: Client }) {
  const c = useColors();
  const fee = dealCommission(d);
  return (
    <Card
      onPress={() => router.push(`/deals/${d.id}`)}
      label={l ? listingTitle(l) : 'معامله'}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}
    >
      {l && <Plaque value={l.plaque} deal={l.deal} small />}
      <View style={{ flex: 1, gap: 2 }}>
        <T w="semibold" numberOfLines={1}>
          {l ? listingTitle(l) : 'فایل پاک‌شده'}
        </T>
        <T size={13} color={c.mute} numberOfLines={1}>
          {[cl?.name, d.dueDay ? `محضر ${formatJalaliDay(d.dueDay)}` : '', d.stage === 'lost' ? STAGE_LABEL.lost : ''].filter(Boolean).join(' · ') ||
            'بدون مشتری'}
        </T>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        {!!d.price && <T w="bold">{formatToman(d.price, true)}</T>}
        {!!fee && (
          <T size={12} color={c.priText}>
            کمیسیون {formatToman(fee, true)}
          </T>
        )}
      </View>
    </Card>
  );
}

/** قراردادها: معامله‌های در جریان به ترتیب مرحله، تمام‌شده و سرنگرفته (همان DealsPage وب، یک‌ستونه). */
export default function Deals() {
  const c = useColors();
  const data = useQuery('deals', load);
  const [filter, setFilter] = useState<Filter>('open');
  const deals = data?.deals ?? [];
  const byId = <T extends { id: string }>(xs: T[] | undefined) => new Map((xs ?? []).map((x) => [x.id, x]));
  const listings = byId(data?.listings);
  const clients = byId(data?.clients);
  const open = deals.filter((d) => d.stage !== 'done' && d.stage !== 'lost');
  const done = deals.filter((d) => d.stage === 'done').sort((a, b) => (b.closedAt ?? '').localeCompare(a.closedAt ?? ''));
  const lost = deals.filter((d) => d.stage === 'lost');
  const pending = open.reduce((n, d) => n + dealCommission(d), 0);
  const earned = done.reduce((n, d) => n + dealCommission(d), 0);
  const row = (d: Deal) => <DealRow key={d.id} d={d} l={listings.get(d.listingId)} cl={d.clientId ? clients.get(d.clientId) : undefined} />;

  return (
    <Screen
      stack
      title="قراردادها"
      sub={data ? `${toFaDigits(open.length)} معامله در جریان` : undefined}
      action={
        <Pressable
          onPress={() => router.push('/deals/new')}
          accessibilityRole="button"
          accessibilityLabel="معامله تازه"
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.pri, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="plus" size={22} color={c.priInk} thick />
        </Pressable>
      }
    >
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Card style={{ flex: 1, padding: 14, gap: 4 }}>
          <T size={13} color={c.mute}>
            کمیسیون در راه
          </T>
          <T w="bold" size={17}>
            {formatToman(pending, true)}
          </T>
        </Card>
        <Card style={{ flex: 1, padding: 14, gap: 4 }}>
          <T size={13} color={c.mute}>
            کمیسیون گرفته‌شده
          </T>
          <T w="bold" size={17} color={c.priText}>
            {formatToman(earned, true)}
          </T>
        </Card>
      </View>

      <Segmented<Filter>
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'open', label: 'در جریان' },
          { value: 'done', label: 'تمام شد' },
          { value: 'lost', label: 'سر نگرفت' },
        ]}
      />

      {data && filter === 'open' && open.length === 0 && <Empty text="معامله‌ای در جریان نیست. از صفحهٔ یک فایل «شروع معامله» را بزنید." />}
      {filter === 'open' &&
        DEAL_STAGES.filter((s) => s.id !== 'done').map((s) => {
          const list = open.filter((d) => d.stage === s.id);
          if (!list.length) return null;
          return (
            <View key={s.id}>
              <SectionTitle extra={<T color={c.mute}>{toFaDigits(list.length)}</T>}>{s.label}</SectionTitle>
              <View style={{ gap: 8 }}>{list.map(row)}</View>
            </View>
          );
        })}
      {filter === 'done' && (data && done.length === 0 ? <Empty text="هنوز معامله‌ای تمام نشده." /> : <View style={{ gap: 8 }}>{done.map(row)}</View>)}
      {filter === 'lost' && (data && lost.length === 0 ? <Empty text="معاملهٔ سرنگرفته‌ای نیست." /> : <View style={{ gap: 8 }}>{lost.map(row)}</View>)}
    </Screen>
  );
}
