import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import {
  JALALI_MONTHS,
  addDays,
  addJalaliMonths,
  formatJalaliDay,
  formatToman,
  jalaliOf,
  listingTitle,
  officeReport,
  tehranDayKey,
  tehranIso,
  toFaDigits,
  type DealType,
  type KelidStore,
  type Listing,
  type PropertyKind,
  type ReportPeriod,
} from '@kelid/core';
import { useQuery } from '../../src/data';
import { Screen } from '../../src/Screen';
import { Card, Plaque, SectionTitle, Segmented, T } from '../../src/ui';
import { dealColor, useColors } from '../../src/theme';

const PERIODS: Array<{ value: ReportPeriod; label: string }> = [
  { value: 'month', label: 'این ماه' },
  { value: 'quarter', label: 'سه ماه' },
  { value: 'year', label: 'امسال' },
];
const DEALS: Array<{ id: DealType; label: string }> = [
  { id: 'sale', label: 'فروش' },
  { id: 'rent', label: 'رهن و اجاره' },
  { id: 'full', label: 'رهن کامل' },
];
const KINDS: Record<PropertyKind, string> = { apartment: 'آپارتمان', villa: 'ویلایی', shop: 'مغازه', office: 'دفتر کار', land: 'زمین' };

// همان reportsQuery وب: قرارهای یک سال گذشته بس است
const load = async (s: KelidStore) => {
  const today = tehranDayKey();
  const [listings, clients, deals, visits] = await Promise.all([
    s.listListings(),
    s.listClients(),
    s.listDeals(),
    s.listVisits(tehranIso(addJalaliMonths(today, -12), '00:00'), tehranIso(addDays(today, 1), '00:00')),
  ]);
  return { listings, clients, deals, visits };
};

function prevLabel(period: ReportPeriod, from: string): string {
  if (period === 'month') return JALALI_MONTHS[(jalaliOf(from).m + 10) % 12]!;
  return period === 'quarter' ? 'سه ماه قبل' : 'پارسال';
}

function Delta({ now, before, vs, money }: { now: number; before: number; vs: string; money?: boolean }) {
  const c = useColors();
  if (!now && !before) return <T size={12} color={c.faint}>{`در ${vs} هم چیزی نبود`}</T>;
  const diff = now - before;
  if (!diff) return <T size={12} color={c.faint}>{`مثل ${vs}`}</T>;
  const text = money ? formatToman(Math.abs(diff), true) : toFaDigits(Math.abs(diff));
  return (
    <T size={12} color={diff > 0 ? c.ok : c.bad}>
      {`${diff > 0 ? '▲' : '▼'} ${text} ${diff > 0 ? 'بیشتر' : 'کمتر'} از ${vs}`}
    </T>
  );
}

function Kpi({ label, value, delta, gold }: { label: string; value: string; delta: ReactNode; gold?: boolean }) {
  const c = useColors();
  return (
    <Card style={{ flexGrow: 1, flexBasis: '45%', padding: 14, gap: 4 }}>
      <T size={13} color={c.mute}>
        {label}
      </T>
      <T w="bold" size={20} color={gold ? c.brassText : c.ink}>
        {value}
      </T>
      {delta}
    </Card>
  );
}

/** نوار افقی ساده؛ v بین ۰ و ۱. */
function Bar({ v, color }: { v: number; color?: string }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: c.sunk, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(v, 0.02) * 100}%`, height: '100%', borderRadius: 4, backgroundColor: color ?? c.pri }} />
    </View>
  );
}

function Fact({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
      <T size={14} color={c.ink2} style={{ flex: 1 }}>
        {label}
      </T>
      <T w="bold" color={warn ? c.warn : c.ink}>
        {value}
      </T>
    </View>
  );
}

/** کارنامهٔ دفتر (ReportsPage وب)، یک‌ستونه برای گوشی. همه از دادهٔ خود دستگاه حساب می‌شود. */
export default function Reports() {
  const c = useColors();
  const data = useQuery('reports', load);
  const [period, setPeriod] = useState<ReportPeriod>('month');
  const r = useMemo(() => (data ? officeReport(data, period) : undefined), [data, period]);
  if (!data || !r) return <View style={{ flex: 1, backgroundColor: c.bg }} />;

  const listings = new Map<string, Listing>(data.listings.map((l) => [l.id, l]));
  const vs = prevLabel(period, r.from);
  const stock = r.stock.sale + r.stock.rent + r.stock.full;
  const pipe = [
    { label: 'در مذاکره', n: r.stages.talking },
    { label: 'بیعانه', n: r.stages.deposit },
    { label: 'امضا', n: r.stages.signed },
    { label: 'تمام شد', n: r.stages.done, ok: true },
  ];
  const pipeTop = Math.max(...pipe.map((p) => p.n), 1);
  const monthTop = Math.max(...r.months.map((m) => m.income), 1);
  const visitTop = Math.max(...r.topVisited.map((v) => v.visits), 1);
  const placeTop = Math.max(...r.places.map((p) => Math.max(p.listings, p.clients)), 1);

  return (
    <Screen stack title="کارنامهٔ دفتر" sub={`از ${formatJalaliDay(r.from)} تا امروز`}>
      <Segmented<ReportPeriod> value={period} onChange={setPeriod} options={PERIODS} />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Kpi label="درآمد" value={r.income ? formatToman(r.income, true) : '—'} delta={<Delta now={r.income} before={r.prev.income} vs={vs} money />} gold />
        <Kpi label="معامله تمام‌شده" value={toFaDigits(r.closed)} delta={<Delta now={r.closed} before={r.prev.closed} vs={vs} />} />
        <Kpi label="فایل تازه" value={toFaDigits(r.newListings)} delta={<Delta now={r.newListings} before={r.prev.newListings} vs={vs} />} />
        <Kpi label="مشتری تازه" value={toFaDigits(r.newClients)} delta={<Delta now={r.newClients} before={r.prev.newClients} vs={vs} />} />
        <Kpi label="بازدید" value={toFaDigits(r.visits)} delta={<Delta now={r.visits} before={r.prev.visits} vs={vs} />} />
        <Kpi
          label="کمیسیون در راه"
          value={r.pending ? formatToman(r.pending, true) : '—'}
          delta={
            <T size={12} color={c.faint}>
              معامله‌های باز
            </T>
          }
        />
      </View>

      <View>
        <SectionTitle>درآمد ماه‌ها</SectionTitle>
        <Card style={{ padding: 14, gap: 10 }}>
          {r.months.map((m) => (
            <View key={m.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <T size={13} color={c.mute} style={{ width: 64 }}>
                {m.label}
              </T>
              <Bar v={m.income / monthTop} color={c.brass} />
              <T size={13} style={{ width: 92 }}>
                {m.income ? formatToman(m.income, true) : '—'}
              </T>
            </View>
          ))}
        </Card>
      </View>

      <View>
        <SectionTitle>خط معامله</SectionTitle>
        <Card style={{ padding: 14, gap: 10 }}>
          {pipe.map((p) => (
            <View key={p.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <T size={14} style={{ width: 72 }}>
                {p.label}
              </T>
              <Bar v={p.n / pipeTop} color={p.ok ? c.ok : undefined} />
              <T w="bold" style={{ width: 28 }}>
                {toFaDigits(p.n)}
              </T>
            </View>
          ))}
          <View style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 6 }}>
            <Fact label="موفقیت" value={r.winRate === null ? '—' : `${toFaDigits(r.winRate)}٪`} />
            <Fact label="میانگین تا امضا" value={r.avgDays === null ? '—' : `${toFaDigits(r.avgDays)} روز`} />
            <Fact label="سر نگرفت" value={toFaDigits(r.stages.lost)} />
          </View>
          {r.upcoming.length > 0 && (
            <View style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 6 }}>
              <T w="semibold" size={13} color={c.mute}>
                امضاهای پیش رو
              </T>
              {r.upcoming.map((u) => {
                const l = listings.get(u.listingId);
                return (
                  <Card
                    key={u.dealId}
                    onPress={() => router.push(`/deals/${u.dealId}`)}
                    label={l ? listingTitle(l) : 'معامله'}
                    style={{ borderWidth: 0, flexDirection: 'row', paddingVertical: 6 }}
                  >
                    <T size={14} numberOfLines={1} style={{ flex: 1 }}>
                      {l ? listingTitle(l) : 'فایل پاک‌شده'}
                    </T>
                    <T size={13} color={c.mute}>
                      {formatJalaliDay(u.day)}
                    </T>
                  </Card>
                );
              })}
            </View>
          )}
        </Card>
      </View>

      <View>
        <SectionTitle extra={<T w="bold">{toFaDigits(stock)}</T>}>فایل‌های در جریان</SectionTitle>
        <Card style={{ padding: 14, gap: 10 }}>
          {stock > 0 && (
            <View style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', gap: 2 }}>
              {DEALS.map((d) => r.stock[d.id] > 0 && <View key={d.id} style={{ flexGrow: r.stock[d.id], backgroundColor: dealColor(c, d.id) }} />)}
            </View>
          )}
          {DEALS.map((d) => (
            <View key={d.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dealColor(c, d.id) }} />
              <T size={14} style={{ flex: 1 }}>
                {d.label}
              </T>
              <T w="bold">{toFaDigits(r.stock[d.id])}</T>
            </View>
          ))}
          {r.kinds.length > 0 && (
            <T size={13} color={c.mute}>
              {r.kinds.map((k) => `${KINDS[k.kind]} ${toFaDigits(k.count)}`).join(' · ')}
            </T>
          )}
          <View style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 6 }}>
            <Fact label="میانگین متراژ" value={r.averages.area === null ? '—' : `${toFaDigits(r.averages.area)} متر`} />
            {r.averages.salePerMeter !== null && <Fact label="میانگین قیمت هر متر (فروش)" value={formatToman(r.averages.salePerMeter, true)} />}
            {r.averages.rent !== null && <Fact label="میانگین اجارهٔ ماهانه" value={formatToman(r.averages.rent, true)} />}
            <Fact label="فایل بی‌عکس" value={toFaDigits(r.health.noPhoto)} warn={!!r.health.noPhoto} />
            <Fact label="یک ماه بی‌تغییر" value={toFaDigits(r.health.stale)} warn={!!r.health.stale} />
          </View>
        </Card>
      </View>

      <View>
        <SectionTitle extra={<T w="bold">{toFaDigits(r.clients.hot + r.clients.warm + r.clients.cold)}</T>}>مشتری‌ها</SectionTitle>
        <Card style={{ padding: 14 }}>
          <Fact label="جدی و فوری" value={toFaDigits(r.clients.hot)} />
          <Fact label="معمولی" value={toFaDigits(r.clients.warm)} />
          <Fact label="دست نگه داشته" value={toFaDigits(r.clients.cold)} />
          <Fact label="منتظر خبر از شما" value={toFaDigits(r.clients.waiting)} warn={!!r.clients.waiting} />
          <Fact label="مشتری فعال بی فایل مناسب" value={toFaDigits(r.clients.noMatch)} warn={!!r.clients.noMatch} />
        </Card>
      </View>

      <View>
        <SectionTitle>پربازدیدترین فایل‌ها</SectionTitle>
        <Card style={{ padding: 14, gap: 10 }}>
          {r.topVisited.length === 0 && (
            <T size={14} color={c.mute}>
              در این بازه بازدیدی ثبت نشده. بازدیدها را در تقویم با فایلشان ثبت کنید.
            </T>
          )}
          {r.topVisited.map((v) => {
            const l = listings.get(v.listingId);
            return (
              <View key={v.listingId} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {l && <Plaque value={l.plaque} deal={l.deal} small />}
                <T size={14} numberOfLines={1} style={{ flex: 1 }} onPress={l ? () => router.push(`/files/${l.id}`) : undefined}>
                  {l ? listingTitle(l) : 'فایل پاک‌شده'}
                </T>
                <View style={{ width: 70 }}>
                  <Bar v={v.visits / visitTop} />
                </View>
                <T w="bold" style={{ width: 24 }}>
                  {toFaDigits(v.visits)}
                </T>
              </View>
            );
          })}
          <Fact label="فایل فعال بی‌بازدید در این بازه" value={toFaDigits(r.unvisited)} warn={!!r.unvisited} />
        </Card>
      </View>

      {r.places.length > 0 && (
        <View>
          <SectionTitle>محله‌ها</SectionTitle>
          <Card style={{ padding: 14, gap: 10 }}>
            {r.places.map((p) => (
              <View key={p.name} style={{ gap: 4 }}>
                <T size={14} w="semibold">
                  {p.name}
                </T>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <T size={12} color={c.mute} style={{ width: 56 }}>
                    {`فایل ${toFaDigits(p.listings)}`}
                  </T>
                  <Bar v={p.listings / placeTop} color={c.sale} />
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <T size={12} color={c.mute} style={{ width: 56 }}>
                    {`مشتری ${toFaDigits(p.clients)}`}
                  </T>
                  <Bar v={p.clients / placeTop} color={c.brass} />
                </View>
              </View>
            ))}
          </Card>
        </View>
      )}
    </Screen>
  );
}
