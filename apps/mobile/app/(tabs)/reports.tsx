import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import {
  JALALI_MONTHS,
  addDays,
  addJalaliMonths,
  formatJalaliDay,
  formatPlaque,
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
  type OfficeReport,
  type PropertyKind,
  type ReportPeriod,
} from '@kelid/core';
import type { IconName } from '@kelid/ui/icons';
import { authApi } from '../../src/auth/api';
import { useAuth } from '../../src/auth/AuthContext';
import { useQuery } from '../../src/data';
import { mix } from '../../src/form';
import { Screen } from '../../src/Screen';
import { Icon, Segmented, T } from '../../src/ui';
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

/** «۱ آبان ۱۴۰۵»؛ روز هفته برای آغاز بازه حرفی نمی‌زند. */
function dayLabel(key: string): string {
  const j = jalaliOf(key);
  return toFaDigits(`${j.d} ${JALALI_MONTHS[j.m - 1]} ${j.y}`);
}

/** دورهٔ مقایسه به زبان آدم: «مهر»، «سه ماه قبل»، «پارسال». */
function prevLabel(period: ReportPeriod, from: string): string {
  if (period === 'month') return JALALI_MONTHS[(jalaliOf(from).m + 10) % 12]!;
  return period === 'quarter' ? 'سه ماه قبل' : 'پارسال';
}

// بازهٔ انتخاب‌شده تا بسته شدن برنامه می‌ماند (وب در حافظهٔ مرورگر نگه می‌دارد)
let savedPeriod: ReportPeriod = 'month';
// نام همکاران از سرور؛ فقط برای مدیر، یک بار در هر اجرا
let teamCache: Map<string, string> | undefined;

function useTeamNames(): Map<string, string> | undefined {
  const { status, session, withToken } = useAuth();
  const manager = !!session && session.user.role !== 'agent';
  const [names, setNames] = useState(teamCache);
  useEffect(() => {
    if (names || status !== 'signedIn' || !manager) return;
    let live = true;
    withToken((t) => authApi.team(t)).then(
      (t) => {
        teamCache = new Map(t.members.map((m) => [m.id, m.name]));
        if (live) setNames(teamCache);
      },
      () => {
        /* بی‌اینترنت: بخش همکاران نشان داده نمی‌شود */
      },
    );
    return () => {
      live = false;
    };
  }, [names, status, manager, withToken]);
  return manager ? names : undefined;
}

/** کارنامهٔ دفتر روی گوشی (ReportsPage وب، چیدمان باریک). */
export default function Reports() {
  const c = useColors();
  const data = useQuery('reports', load);
  const [period, setPeriodState] = useState<ReportPeriod>(savedPeriod);
  const r = useMemo(() => (data ? officeReport(data, period) : undefined), [data, period]);
  const team = useTeamNames();
  const me = useAuth().session?.user.id;
  const setPeriod = (p: ReportPeriod) => {
    savedPeriod = p;
    setPeriodState(p);
  };
  if (!data || !r) return <View style={{ flex: 1, backgroundColor: c.paper }} />;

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
  const placeTop = Math.max(...r.places.map((p) => Math.max(p.listings, p.clients)), 1);
  const clients = r.clients.hot + r.clients.warm + r.clients.cold;
  const visitTop = Math.max(...r.topVisited.map((v) => v.visits), 1);
  const people = team && team.size > 1 ? r.byMember.filter((m) => team.has(m.id)) : [];

  const sub = (
    <View style={{ gap: 14 }}>
      <T size={14} color={c.mute}>
        {`از ${dayLabel(r.from)} تا امروز`}
      </T>
    </View>
  );

  return (
    <Screen
      eyebrow="گزارش دفتر"
      title="کارنامه دفتر"
      sub={sub}
      headGap={4}
      gap={16}
      action={
        <View style={{ width: '100%', marginTop: 2 }}>
          <Segmented<ReportPeriod> value={period} onChange={setPeriod} options={PERIODS} dense />
        </View>
      }
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <Kpi label="درآمد" value={r.income ? formatToman(r.income) : '—'} delta={<Delta now={r.income} before={r.prev.income} vs={vs} money />} gold />
        <Kpi label="معامله تمام‌شده" value={toFaDigits(r.closed)} delta={<Delta now={r.closed} before={r.prev.closed} vs={vs} />} />
        <Kpi label="فایل تازه" value={toFaDigits(r.newListings)} delta={<Delta now={r.newListings} before={r.prev.newListings} vs={vs} />} />
        <Kpi label="مشتری تازه" value={toFaDigits(r.newClients)} delta={<Delta now={r.newClients} before={r.prev.newClients} vs={vs} />} />
        <Kpi label="بازدید" value={toFaDigits(r.visits)} delta={<Delta now={r.visits} before={r.prev.visits} vs={vs} />} />
      </View>

      <MonthChart r={r} period={period} />

      <RCard title="خط معامله">
        <View style={{ gap: 10 }}>
          {pipe.map((p) => (
            <View key={p.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <T size={14.5} style={{ width: 76 }}>
                {p.label}
              </T>
              <Track v={p.n / pipeTop} color={p.ok ? c.pri : undefined} />
              <T size={14.5} color={c.ink2} style={{ width: 32, textAlign: 'left' }}>
                {toFaDigits(p.n)}
              </T>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Pill label="موفقیت" value={r.winRate === null ? '—' : `${toFaDigits(r.winRate)}٪`} />
          <Pill label="میانگین تا امضا" value={r.avgDays === null ? '—' : `${toFaDigits(r.avgDays)} روز`} />
          <Pill label="منصرف" value={toFaDigits(r.stages.lost)} />
        </View>
        <View style={{ gap: 2 }}>
          <T size={14} w="bold" color={c.ink2} style={{ marginBottom: 2 }}>
            امضاهای پیش رو
          </T>
          {r.upcoming.length ? (
            r.upcoming.map((u) => {
              const l = listings.get(u.listingId);
              return (
                <Fact key={u.dealId} onPress={() => router.push(`/deal/${u.dealId}`)} label={l ? listingTitle(l) : 'فایل پاک‌شده'}>
                  <T size={12.5} color={c.mute}>
                    {formatJalaliDay(u.day)}
                  </T>
                </Fact>
              );
            })
          ) : (
            <T size={14} color={c.mute} style={{ lineHeight: 26 }}>
              قرار امضایی ثبت نشده. روز محضر را در خود معامله بنویسید تا اینجا و در تقویم بیاید.
            </T>
          )}
        </View>
        <Go text="دیدن قراردادها" to="/deals" />
      </RCard>

      <RCard title="فایل‌های در جریان" big={toFaDigits(stock)}>
        {stock ? (
          <>
            <View style={{ flexDirection: 'row', height: 14, borderRadius: 99, overflow: 'hidden', gap: 3 }}>
              {DEALS.map((d) => r.stock[d.id] > 0 && <View key={d.id} style={{ flexGrow: r.stock[d.id], minWidth: 6, backgroundColor: dealColor(c, d.id) }} />)}
            </View>
            <View style={{ gap: 8 }}>
              {DEALS.map((d) => (
                <View key={d.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: dealColor(c, d.id) }} />
                  <T size={14.5} style={{ flex: 1 }}>
                    {d.label}
                  </T>
                  <T size={14.5}>{toFaDigits(r.stock[d.id])}</T>
                </View>
              ))}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {r.kinds.map((k) => (
                <View
                  key={k.kind}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    paddingVertical: 3,
                    paddingHorizontal: 10,
                    borderRadius: 99,
                    backgroundColor: c.sunk,
                  }}
                >
                  <T size={13} color={c.ink2}>
                    {KINDS[k.kind]}
                  </T>
                  <T size={13} w="semibold">
                    {toFaDigits(k.count)}
                  </T>
                </View>
              ))}
            </View>
            <View>
              <Fact label="میانگین متراژ" value={r.averages.area === null ? '—' : `${toFaDigits(r.averages.area)} متر`} />
              {r.averages.salePerMeter !== null && <Fact label="میانگین قیمت هر متر (فروش)" value={formatToman(r.averages.salePerMeter)} />}
              {r.averages.rent !== null && <Fact label="میانگین اجاره ماهانه" value={formatToman(r.averages.rent)} />}
              <Fact label="فایل بی‌عکس" value={toFaDigits(r.health.noPhoto)} warn={r.health.noPhoto > 0} />
              <Fact label="یک ماه بی‌تغییر (شاید باید با مالک تماس بگیرید)" value={toFaDigits(r.health.stale)} warn={r.health.stale > 0} />
            </View>
          </>
        ) : (
          <EmptyBox icon="files" text="فایل فعالی ندارید. با «فایل جدید» یا ورود از اکسل شروع کنید." />
        )}
        <Go text="دیدن فایل‌ها" to="/files" />
      </RCard>

      <RCard title="مشتری‌ها" big={toFaDigits(clients)}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Temp n={r.clients.hot} label="جدی و فوری" hot />
          <Temp n={r.clients.warm} label="معمولی" />
          <Temp n={r.clients.cold} label="دست نگه داشته" />
        </View>
        <View>
          <Fact label="منتظر خبر از شما" value={toFaDigits(r.clients.waiting)} warn={r.clients.waiting > 0} />
          <Fact label="مشتری فعال بی فایل مناسب" value={toFaDigits(r.clients.noMatch)} warn={r.clients.noMatch > 0} />
        </View>
        <Go text="دیدن مشتری‌ها" to="/clients" />
      </RCard>

      <RCard title="پربازدیدترین فایل‌ها">
        {r.topVisited.length ? (
          <View style={{ gap: 10 }}>
            {r.topVisited.map((v) => {
              const l = listings.get(v.listingId);
              return (
                <View key={v.listingId} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {l ? (
                    <Pressable
                      onPress={() => router.push(`/files/${l.id}`)}
                      accessibilityRole="link"
                      style={{ flex: 1, minWidth: 0, minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 8 }}
                    >
                      <View style={{ paddingVertical: 1, paddingHorizontal: 7, borderRadius: 7, backgroundColor: dealColor(c, l.deal) }}>
                        <T size={12} w="bold" color="#FFFFFF">
                          {formatPlaque(l.plaque)}
                        </T>
                      </View>
                      <T size={14.5} numberOfLines={1} style={{ flexShrink: 1 }}>
                        {listingTitle(l)}
                      </T>
                    </Pressable>
                  ) : (
                    <T size={14.5} color={c.mute} style={{ flex: 1 }}>
                      فایل پاک‌شده
                    </T>
                  )}
                  <View style={{ width: 64 }}>
                    <Track v={v.visits / visitTop} />
                  </View>
                  <T size={14.5} color={c.ink2} style={{ width: 24, textAlign: 'left' }}>
                    {toFaDigits(v.visits)}
                  </T>
                </View>
              );
            })}
          </View>
        ) : (
          <EmptyBox icon="eye" text="در این بازه بازدیدی ثبت نشده. بازدیدها را در «تقویم» با فایلشان ثبت کنید تا اینجا بیایند." />
        )}
        <View>
          <Fact label="فایل فعالی که در این بازه بازدید نداشت" value={toFaDigits(r.unvisited)} warn={r.unvisited > 0} />
        </View>
        <Go text="ثبت بازدید در تقویم" to="/calendar" />
      </RCard>

      <RCard
        title="محله‌ها"
        extra={
          r.places.length > 0 && (
            <View style={{ flexDirection: 'row', gap: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: c.sale }} />
                <T size={12.5} color={c.mute}>
                  فایل
                </T>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: c.line2 }} />
                <T size={12.5} color={c.mute}>
                  مشتری
                </T>
              </View>
            </View>
          )
        }
      >
        {r.places.length ? (
          <View style={{ gap: 12 }}>
            {r.places.map((p) => (
              <View key={p.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <T size={14.5} numberOfLines={1} style={{ flexShrink: 1 }}>
                    {p.name}
                  </T>
                  {p.clients > p.listings && (
                    <View style={{ paddingVertical: 1, paddingHorizontal: 8, borderRadius: 99, backgroundColor: c.warnTint }}>
                      <T size={11.5} w="semibold" color={c.warn}>
                        فایل کم
                      </T>
                    </View>
                  )}
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 1 }} accessibilityLabel={`${toFaDigits(p.listings)} فایل، ${toFaDigits(p.clients)} مشتری`}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Track v={p.listings / placeTop} color={c.sale} thin />
                    <T size={12.5} style={{ width: 22, lineHeight: 17 }}>
                      {toFaDigits(p.listings)}
                    </T>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Track v={p.clients / placeTop} color={c.line2} thin />
                    <T size={12.5} color={c.mute} style={{ width: 22, lineHeight: 17 }}>
                      {toFaDigits(p.clients)}
                    </T>
                  </View>
                </View>
              </View>
            ))}
          </View>
        ) : (
          <EmptyBox icon="pin" text="با ثبت فایل و مشتری، محله‌های پرکار و جاهایی که فایل کم دارید اینجا دیده می‌شوند." />
        )}
      </RCard>

      {people.length > 0 && (
        <RCard title="همکاران">
          <View>
            {[{ id: '', head: true }, ...people.map((m) => ({ ...m, head: false }))].map((m, i) => {
              const row = 'listings' in m ? m : undefined;
              return (
                <View
                  key={m.id || 'h'}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    paddingTop: i ? 9 : 0,
                    paddingBottom: 9,
                    borderTopWidth: i ? 1 : 0,
                    borderColor: c.line,
                  }}
                >
                  <T size={m.head ? 12.5 : 14.5} color={m.head ? c.mute : c.ink} numberOfLines={1} style={{ flex: 1 }}>
                    {m.head ? 'نام' : team!.get(m.id)}
                    {!m.head && m.id === me && (
                      <T size={12.5} color={c.mute}>
                        {' (شما)'}
                      </T>
                    )}
                  </T>
                  {(row ? [row.listings, row.clients, row.closed].map(toFaDigits) : ['فایل', 'مشتری', 'معامله']).map((x, j) => (
                    <T key={j} size={m.head ? 12.5 : 14.5} color={m.head ? c.mute : c.ink} style={{ width: 44, textAlign: 'center' }}>
                      {x}
                    </T>
                  ))}
                </View>
              );
            })}
          </View>
          <T size={12.5} color={c.mute}>
            معامله به حساب کسی است که فایلش را ثبت کرده.
          </T>
        </RCard>
      )}
    </Screen>
  );
}

type Metric = 'income' | 'closed' | 'newListings' | 'visits';
const METRICS: Array<{ value: Metric; label: string; unit: string }> = [
  { value: 'income', label: 'درآمد', unit: '' },
  { value: 'closed', label: 'معامله', unit: 'معامله' },
  { value: 'newListings', label: 'فایل تازه', unit: 'فایل' },
  { value: 'visits', label: 'بازدید', unit: 'بازدید' },
];
const EMPTY: Record<Metric, string> = {
  income: 'هنوز معامله‌ای تمام نشده. وقتی معامله‌ای در «قراردادها» به «تمام شد» برسد، کمیسیونش اینجا می‌آید.',
  closed: 'در این ماه‌ها معامله‌ای تمام نشده.',
  newListings: 'در این ماه‌ها فایلی ثبت نشده.',
  visits: 'در این ماه‌ها بازدیدی ثبت نشده. بازدیدها را در «تقویم» ثبت کنید.',
};

/** نمودار ماه‌ها با چهار سنجه؛ روی گوشی هر ماه یک ردیف افقی است (rp-bars وب زیر ۷۲۰ پیکسل). */
function MonthChart({ r, period }: { r: OfficeReport; period: ReportPeriod }) {
  const c = useColors();
  const first = (['income', 'newListings', 'visits', 'closed'] as const).find((k) => r.months.some((m) => m[k] > 0)) ?? 'income';
  const [picked, setMetric] = useState<Metric | null>(null);
  const metric = picked ?? first;
  const spec = METRICS.find((x) => x.value === metric)!;
  const values = r.months.map((m) => m[metric]);
  const top = Math.max(...values, 1);
  const total = values.reduce((a, b) => a + b, 0);
  const best = values.indexOf(Math.max(...values));
  const fmt = (n: number) => (metric === 'income' ? formatToman(n) : toFaDigits(n));
  const span = period === 'year' ? 'ماه‌های امسال' : 'شش ماه اخیر';
  const sums: Array<[string, string]> =
    metric === 'income'
      ? [
          ['کمیسیون در راه', r.pending ? formatToman(r.pending) : '—'],
          ['میانگین هر معامله', r.closed ? formatToman(Math.round(r.income / r.closed)) : '—'],
        ]
      : [
          [`جمع ${span}`, `${toFaDigits(total)} ${spec.unit}`],
          ['پرکارترین ماه', total ? r.months[best]!.label : '—'],
        ];
  return (
    <RCard title={`${spec.label} ${span}`} titleExtra={<Segmented<Metric> small value={metric} onChange={setMetric} options={METRICS} />}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {sums.map(([label, value]) => (
          <View
            key={label}
            style={{
              flex: 1,
              minWidth: 0,
              paddingVertical: 6,
              paddingHorizontal: 12,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: c.line,
              backgroundColor: c.paper2,
            }}
          >
            <T size={12.5} color={c.mute} numberOfLines={1}>
              {label}
            </T>
            <T size={15} w="semibold" numberOfLines={1}>
              {value}
            </T>
          </View>
        ))}
      </View>
      {total > 0 ? (
        <View style={{ gap: 8 }}>
          {r.months.map((m, i) => {
            const now = i === r.months.length - 1;
            const v = m[metric];
            return (
              <View key={`${m.label}${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <T size={13.5} w="semibold" numberOfLines={1} style={{ width: 62 }}>
                  {m.label}
                </T>
                <View style={{ flex: 1, height: 12, borderRadius: 99, overflow: 'hidden', backgroundColor: c.sunk }}>
                  <View
                    style={{ width: `${(v / top) * 100}%`, height: '100%', borderRadius: 99, backgroundColor: now ? c.brass : mix(c.pri, c.paper, 0.45) }}
                  />
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T size={12.5} w={now ? 'semibold' : 'regular'} color={now ? c.brassText : c.mute}>
                    {v ? fmt(v) : toFaDigits(0)}
                  </T>
                  {metric === 'income' && m.closed > 0 && (
                    <T size={11} color={c.mute}>
                      {`${toFaDigits(m.closed)} معامله`}
                    </T>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      ) : (
        <View
          style={{
            alignSelf: 'center',
            marginTop: 4,
            paddingVertical: 14,
            paddingHorizontal: 20,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: c.line,
            backgroundColor: c.paper,
          }}
        >
          <T size={14} color={c.ink2} style={{ textAlign: 'center', lineHeight: 26 }}>
            {EMPTY[metric]}
          </T>
        </View>
      )}
    </RCard>
  );
}

function RCard({ title, big, extra, titleExtra, children }: { title: string; big?: string; extra?: ReactNode; titleExtra?: ReactNode; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: 12, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: c.line, backgroundColor: c.paper }} accessibilityRole="summary">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
          <T size={17} w="bold" accessibilityRole="header" style={{ lineHeight: 26 }}>
            {title}
          </T>
          {titleExtra}
        </View>
        {!!big && (
          <T size={26} w="light" style={{ lineHeight: 30 }}>
            {big}
          </T>
        )}
        {extra}
      </View>
      {children}
    </View>
  );
}

function Kpi({ label, value, delta, gold }: { label: string; value: string; delta: ReactNode; gold?: boolean }) {
  const c = useColors();
  return (
    <View
      style={{
        width: gold ? '100%' : undefined,
        flexGrow: 1,
        flexBasis: gold ? '100%' : '40%',
        minWidth: 0,
        gap: 2,
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: c.line,
        backgroundColor: c.paper,
        overflow: 'hidden',
      }}
    >
      {gold && (
        <Svg pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} width="100%" height="100%">
          <Defs>
            <LinearGradient id="kpiGold" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={mix(c.brass, c.paper, 0.1)} />
              <Stop offset="1" stopColor={c.paper} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#kpiGold)" />
        </Svg>
      )}
      <T size={14} color={c.mute}>
        {label}
      </T>
      <T size={21} w={gold ? 'semibold' : 'light'} color={gold ? c.brassText : c.ink} numberOfLines={1} style={{ lineHeight: 28 }}>
        {value}
      </T>
      {delta}
    </View>
  );
}

/** فرق با همان مدتِ دورهٔ قبل؛ بی‌داده هیچ نمی‌گوید تا عدد بی‌معنی نشان ندهد. */
function Delta({ now, before, vs, money }: { now: number; before: number; vs: string; money?: boolean }) {
  const c = useColors();
  if (!now && !before)
    return (
      <T size={12.5} color={c.mute} style={{ lineHeight: 20 }}>
        {`در ${vs} هم چیزی نبود`}
      </T>
    );
  const diff = now - before;
  if (!diff)
    return (
      <T size={12.5} color={c.mute} style={{ lineHeight: 20 }}>
        {`مثل ${vs}`}
      </T>
    );
  const text = money ? formatToman(Math.abs(diff)) : toFaDigits(Math.abs(diff));
  const color = diff > 0 ? c.ok : c.bad;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 20 }}>
      <T size={9} color={color}>
        {diff > 0 ? '▲' : '▼'}
      </T>
      <T size={12.5} color={color} numberOfLines={1} style={{ flexShrink: 1 }}>
        {`${text} ${diff > 0 ? 'بیشتر' : 'کمتر'} از ${vs}`}
      </T>
    </View>
  );
}

function Track({ v, color, thin }: { v: number; color?: string; thin?: boolean }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, height: thin ? 6 : 10, borderRadius: 99, overflow: 'hidden', backgroundColor: c.sunk }}>
      <View style={{ width: `${v * 100}%`, height: '100%', borderRadius: 99, backgroundColor: color ?? mix(c.pri, c.paper, 0.45) }} />
    </View>
  );
}

function Pill({ label, value }: { label: string; value: string }) {
  const c = useColors();
  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        gap: 1,
        paddingVertical: 8,
        paddingHorizontal: 10,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: c.line,
        backgroundColor: c.paper2,
      }}
    >
      <T size={12.5} color={c.mute} style={{ lineHeight: 19 }}>
        {label}
      </T>
      <T size={14.5} w="semibold" numberOfLines={1}>
        {value}
      </T>
    </View>
  );
}

function Temp({ n, label, hot }: { n: number; label: string; hot?: boolean }) {
  const c = useColors();
  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        gap: 2,
        paddingVertical: 8,
        paddingHorizontal: 10,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: hot ? 'transparent' : c.line,
        backgroundColor: hot ? c.priTint : c.paper2,
      }}
    >
      <T size={18} w={hot ? 'semibold' : 'regular'} color={hot ? c.priText : c.ink} style={{ lineHeight: 24 }}>
        {toFaDigits(n)}
      </T>
      <T size={12.5} color={c.mute} numberOfLines={1}>
        {label}
      </T>
    </View>
  );
}

/** یک سطر «برچسب ... عدد» با خط بالا (rp-facts وب). */
function Fact({ label, value, warn, onPress, children }: { label: string; value?: string; warn?: boolean; onPress?: () => void; children?: ReactNode }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'link' : undefined}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderTopWidth: 1, borderColor: c.line }}
    >
      <T size={14.5} numberOfLines={onPress ? 1 : undefined} style={{ flex: 1, lineHeight: 23 }}>
        {label}
      </T>
      {value !== undefined && (
        <T size={14.5} w="semibold" color={warn ? c.warn : c.ink}>
          {value}
        </T>
      )}
      {children}
    </Pressable>
  );
}

function Go({ text, to }: { text: string; to: Href }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => router.navigate(to)}
      accessibilityRole="link"
      style={{ alignSelf: 'flex-start', minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 4 }}
    >
      <T size={14} w="semibold" color={c.priText}>
        {text}
      </T>
      <Icon name="chl" size={14} color={c.priText} />
    </Pressable>
  );
}

function EmptyBox({ icon, text }: { icon: IconName; text: string }) {
  const c = useColors();
  return (
    <View
      style={{
        minHeight: 140,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        padding: 18,
        borderRadius: 14,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: c.line2,
        backgroundColor: c.paper2,
      }}
    >
      <View style={{ width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: c.priTint }}>
        <Icon name={icon} color={c.priText} />
      </View>
      <T size={14} color={c.mute} style={{ textAlign: 'center', lineHeight: 26 }}>
        {text}
      </T>
    </View>
  );
}
