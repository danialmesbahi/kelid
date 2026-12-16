import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon, Segmented, type IconName } from '@kelid/ui';
import {
  formatJalaliDay, formatPlaque, formatToman, jalaliOf, JALALI_MONTHS, listingTitle, officeReport, toFaDigits,
  type DealType, type Listing, type OfficeReport, type PropertyKind, type ReportPeriod,
} from '@kelid/core';
import { useQuery } from '../data';
import { reportsQuery } from '../queries';
import { PageSkeleton } from '../layout/PageSkeleton';
import { useAuth, useMember } from '../auth/AuthContext';
import './reports.css';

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
const PERIOD_KEY = 'kelid.reportPeriod';

function savedPeriod(): ReportPeriod {
  try {
    const v = localStorage.getItem(PERIOD_KEY);
    return v === 'quarter' || v === 'year' ? v : 'month';
  } catch {
    return 'month';
  }
}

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

/** نام همکاران از سرور؛ فقط برای مدیر و فقط وقتی وارد حساب دفتر شده. یک بار در هر اجرای برنامه. */
let teamCache: { office: string; names: Map<string, string> } | undefined;
function useTeamNames(): Map<string, string> | undefined {
  const { status, api, session, withToken } = useAuth();
  const { manager } = useMember();
  const office = session?.office.id;
  const [team, setTeam] = useState(teamCache);
  const names = team?.office === office ? team?.names : undefined;
  useEffect(() => {
    if (!office || names || status !== 'signedIn' || !api || !manager) return;
    let live = true;
    withToken((t) => api.team(t)).then(
      (t) => {
        if (!live) return;
        teamCache = { office, names: new Map(t.members.map((m) => [m.id, m.name])) };
        setTeam(teamCache);
      },
      () => {
        /* بی‌اینترنت: بخش همکاران نشان داده نمی‌شود */
      },
    );
    return () => {
      live = false;
    };
  }, [office, names, status, api, manager, withToken]);
  return manager ? names : undefined;
}

export function ReportsPage() {
  const data = useQuery(reportsQuery.key, reportsQuery.fn);
  const [period, setPeriodState] = useState<ReportPeriod>(savedPeriod);
  const r = useMemo(() => (data ? officeReport(data, period) : undefined), [data, period]);
  const team = useTeamNames();
  const me = useAuth().session?.user.id;

  const setPeriod = (p: ReportPeriod) => {
    setPeriodState(p);
    try {
      localStorage.setItem(PERIOD_KEY, p);
    } catch {
      /* حافظهٔ مرورگر بسته است؛ فقط همین بار */
    }
  };

  if (!data || !r) return <PageSkeleton kind="reports" />;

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

  return (
    <div className="rp-page">
      <div className="hd rp-hd">
        <div className="col" style={{ gap: 4 }}>
          <h1 className="t1">گزارش‌ها</h1>
          <span className="mute sm">از {dayLabel(r.from)} تا امروز</span>
        </div>
        <span className="sp" />
        <div className="rp-tools">
          <Segmented<ReportPeriod> label="بازه گزارش" value={period} onChange={setPeriod} options={PERIODS} />
          <button type="button" className="btn btn-s rp-print" onClick={() => window.print()} aria-label="چاپ گزارش">
            <Icon name="print" size="s" />
            <span className="rp-print-l">چاپ</span>
          </button>
        </div>
      </div>

      <div className="bd enter rp-bd">
        <div className="rp-kpis stagger">
          <Kpi label="درآمد" value={r.income ? formatToman(r.income) : '—'} delta={<Delta now={r.income} before={r.prev.income} vs={vs} money />} gold />
          <Kpi label="معامله تمام‌شده" value={toFaDigits(r.closed)} delta={<Delta now={r.closed} before={r.prev.closed} vs={vs} />} />
          <Kpi label="فایل تازه" value={toFaDigits(r.newListings)} delta={<Delta now={r.newListings} before={r.prev.newListings} vs={vs} />} />
          <Kpi label="مشتری تازه" value={toFaDigits(r.newClients)} delta={<Delta now={r.newClients} before={r.prev.newClients} vs={vs} />} />
          <Kpi label="بازدید" value={toFaDigits(r.visits)} delta={<Delta now={r.visits} before={r.prev.visits} vs={vs} />} />
        </div>

        <div className="rp-grid">
          <MonthChart r={r} period={period} />

          <section className="card rp-card" aria-labelledby="rp-pipe">
            <h2 id="rp-pipe" className="t2">خط معامله</h2>
            <ul className="rp-rows">
              {pipe.map((p) => (
                <li key={p.label}>
                  <span className="rp-row-l">{p.label}</span>
                  <Track v={p.n / pipeTop} tone={p.ok ? 'ok' : undefined} />
                  <span className="num rp-row-n">{toFaDigits(p.n)}</span>
                </li>
              ))}
            </ul>
            <div className="rp-pills">
              <Pill label="موفقیت" value={r.winRate === null ? '—' : `${toFaDigits(r.winRate)}٪`} hint="از معامله‌هایی که در این بازه تمام یا منصرف شدند" />
              <Pill label="میانگین تا امضا" value={r.avgDays === null ? '—' : `${toFaDigits(r.avgDays)} روز`} hint="از شروع معامله تا «تمام شد»" />
              <Pill label="منصرف" value={toFaDigits(r.stages.lost)} />
            </div>
            <div className="rp-sub">
              <h3 className="sm rp-sub-h">امضاهای پیش رو</h3>
              {r.upcoming.length ? (
                <ul className="rp-facts">
                  {r.upcoming.map((u) => {
                    const l = listings.get(u.listingId);
                    return (
                      <li key={u.dealId}>
                        <Link viewTransition to={`/deals?d=${u.dealId}`} className="sp rp-ell rp-hover">{l ? listingTitle(l) : 'فایل پاک‌شده'}</Link>
                        <span className="xs mute">{formatJalaliDay(u.day)}</span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="rp-empty sm">قرار امضایی ثبت نشده. روز محضر را در خود معامله بنویسید تا اینجا و در تقویم بیاید.</p>
              )}
            </div>
            <Link viewTransition to="/deals" className="lnk sm rp-go">دیدن قراردادها<Icon name="chl" size="s" /></Link>
          </section>

          <section className="card rp-card" aria-labelledby="rp-stock">
            <div className="rp-card-h">
              <h2 id="rp-stock" className="t2">فایل‌های در جریان</h2>
              <span className="rp-big num">{toFaDigits(stock)}</span>
            </div>
            {stock ? (
              <>
                <div className="rp-stack" aria-hidden>
                  {DEALS.map((d) => r.stock[d.id] > 0 && <span key={d.id} className={d.id} style={{ flexGrow: r.stock[d.id] }} />)}
                </div>
                <ul className="rp-legend">
                  {DEALS.map((d) => (
                    <li key={d.id}>
                      <span className={`rp-dot ${d.id}`} />
                      <span className="sp">{d.label}</span>
                      <span className="num">{toFaDigits(r.stock[d.id])}</span>
                    </li>
                  ))}
                </ul>
                <div className="rp-chips" aria-label="نوع ملک">
                  {r.kinds.map((k) => <span key={k.kind} className="rp-chip">{KINDS[k.kind]} <b className="num">{toFaDigits(k.count)}</b></span>)}
                </div>
                <ul className="rp-facts">
                  <li><span className="sp">میانگین متراژ</span><b className="num">{r.averages.area === null ? '—' : `${toFaDigits(r.averages.area)} متر`}</b></li>
                  {r.averages.salePerMeter !== null && <li><span className="sp">میانگین قیمت هر متر (فروش)</span><b className="num">{formatToman(r.averages.salePerMeter)}</b></li>}
                  {r.averages.rent !== null && <li><span className="sp">میانگین اجاره ماهانه</span><b className="num">{formatToman(r.averages.rent)}</b></li>}
                  <li><span className="sp">فایل بی‌عکس</span><b className={`num${r.health.noPhoto ? ' rp-warn' : ''}`}>{toFaDigits(r.health.noPhoto)}</b></li>
                  <li><span className="sp">یک ماه بی‌تغییر (شاید باید با مالک تماس بگیرید)</span><b className={`num${r.health.stale ? ' rp-warn' : ''}`}>{toFaDigits(r.health.stale)}</b></li>
                </ul>
              </>
            ) : (
              <EmptyBox icon="files" text="فایل فعالی ندارید. با «فایل جدید» یا ورود از اکسل شروع کنید." />
            )}
            <Link viewTransition to="/files" className="lnk sm rp-go">دیدن فایل‌ها<Icon name="chl" size="s" /></Link>
          </section>

          <section className="card rp-card" aria-labelledby="rp-clients">
            <div className="rp-card-h">
              <h2 id="rp-clients" className="t2">مشتری‌ها</h2>
              <span className="rp-big num">{toFaDigits(clients)}</span>
            </div>
            <div className="rp-temps">
              <span className="rp-temp hot"><b className="num">{toFaDigits(r.clients.hot)}</b>جدی و فوری</span>
              <span className="rp-temp"><b className="num">{toFaDigits(r.clients.warm)}</b>معمولی</span>
              <span className="rp-temp"><b className="num">{toFaDigits(r.clients.cold)}</b>دست نگه داشته</span>
            </div>
            <ul className="rp-facts">
              <li><span className="sp">منتظر خبر از شما</span><b className={`num${r.clients.waiting ? ' rp-warn' : ''}`}>{toFaDigits(r.clients.waiting)}</b></li>
              <li><span className="sp">مشتری فعال بی فایل مناسب</span><b className={`num${r.clients.noMatch ? ' rp-warn' : ''}`}>{toFaDigits(r.clients.noMatch)}</b></li>
            </ul>
            <Link viewTransition to="/clients" className="lnk sm rp-go">دیدن مشتری‌ها<Icon name="chl" size="s" /></Link>
          </section>

          <section className="card rp-card" aria-labelledby="rp-visited">
            <h2 id="rp-visited" className="t2">پربازدیدترین فایل‌ها</h2>
            {r.topVisited.length ? (
              <ol className="rp-top">
                {r.topVisited.map((v) => {
                  const l = listings.get(v.listingId);
                  return (
                    <li key={v.listingId}>
                      {l ? (
                        <Link viewTransition to={`/files/${l.id}`} className="rp-top-n">
                          <span className={`rp-plq ${l.deal} num`}>{formatPlaque(l.plaque)}</span>
                          <span className="rp-ell">{listingTitle(l)}</span>
                        </Link>
                      ) : (
                        <span className="rp-top-n mute">فایل پاک‌شده</span>
                      )}
                      <Track v={v.visits / visitTop} />
                      <span className="num rp-row-n">{toFaDigits(v.visits)}</span>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <EmptyBox icon="eye" text="در این بازه بازدیدی ثبت نشده. بازدیدها را در «تقویم» با فایلشان ثبت کنید تا اینجا بیایند." />
            )}
            <ul className="rp-facts">
              <li><span className="sp">فایل فعالی که در این بازه بازدید نداشت</span><b className={`num${r.unvisited ? ' rp-warn' : ''}`}>{toFaDigits(r.unvisited)}</b></li>
            </ul>
            <Link viewTransition to="/calendar" className="lnk sm rp-go">ثبت بازدید در تقویم<Icon name="chl" size="s" /></Link>
          </section>

          <section className={`card rp-card${people.length ? '' : ' rp-wide-2'}`} aria-labelledby="rp-places">
            <div className="rp-card-h">
              <h2 id="rp-places" className="t2">محله‌ها</h2>
              {r.places.length > 0 && <span className="rp-key xs mute"><span><i className="rp-dot sale" />فایل</span><span><i className="rp-dot want" />مشتری</span></span>}
            </div>
            {r.places.length ? (
              <ul className="rp-places">
                {r.places.map((p) => (
                  <li key={p.name}>
                    <span className="rp-place-n">
                      <span className="rp-ell">{p.name}</span>
                      {p.clients > p.listings && <span className="rp-tag">فایل کم</span>}
                    </span>
                    <span className="rp-pair" aria-label={`${toFaDigits(p.listings)} فایل، ${toFaDigits(p.clients)} مشتری`}>
                      <Track v={p.listings / placeTop} tone="sale" thin />
                      <span className="num xs">{toFaDigits(p.listings)}</span>
                      <Track v={p.clients / placeTop} tone="want" thin />
                      <span className="num xs mute">{toFaDigits(p.clients)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyBox icon="pin" text="با ثبت فایل و مشتری، محله‌های پرکار و جاهایی که فایل کم دارید اینجا دیده می‌شوند." />
            )}
          </section>

          {people.length > 0 && (
            <section className="card rp-card" aria-labelledby="rp-team">
              <h2 id="rp-team" className="t2">همکاران</h2>
              <div className="rp-team" role="table" aria-labelledby="rp-team">
                <div className="rp-team-r rp-team-h xs mute" role="row">
                  <span role="columnheader">نام</span>
                  <span role="columnheader">فایل</span>
                  <span role="columnheader">مشتری</span>
                  <span role="columnheader" title="معامله‌های تمام‌شده روی فایل‌هایی که او ثبت کرده">معامله</span>
                </div>
                {people.map((m) => (
                  <div key={m.id} className="rp-team-r" role="row">
                    <span role="cell" className="rp-ell">{team!.get(m.id)}{m.id === me && <span className="xs mute"> (شما)</span>}</span>
                    <span role="cell" className="num">{toFaDigits(m.listings)}</span>
                    <span role="cell" className="num">{toFaDigits(m.clients)}</span>
                    <span role="cell" className="num">{toFaDigits(m.closed)}</span>
                  </div>
                ))}
              </div>
              <span className="xs mute">معامله به حساب کسی است که فایلش را ثبت کرده.</span>
            </section>
          )}
        </div>
      </div>
    </div>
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

/**
 * نمودار ماه‌ها؛ چهار سنجه با یک کلید. اگر درآمدی نیست، از اول «فایل تازه» را نشان می‌دهد تا جای نمودار خالی نماند،
 * و اگر سنجه‌ای هیچ عددی ندارد، قاب ماه‌ها با یک پیام وسطش می‌ماند (نه یک خط متن در جای خالی).
 */
function MonthChart({ r, period }: { r: OfficeReport; period: ReportPeriod }) {
  const first = (['income', 'newListings', 'visits', 'closed'] as const).find((k) => r.months.some((m) => m[k] > 0)) ?? 'income';
  const [picked, setMetric] = useState<Metric | null>(null);
  const metric = picked ?? first;
  const spec = METRICS.find((x) => x.value === metric)!;
  const values = r.months.map((m) => m[metric]);
  const top = Math.max(...values, 1);
  const total = values.reduce((a, b) => a + b, 0);
  const best = values.indexOf(Math.max(...values));
  const fmt = (n: number, short = false) => (metric === 'income' ? formatToman(n, short) : toFaDigits(n));
  const span = period === 'year' ? 'ماه‌های امسال' : 'شش ماه اخیر';

  return (
    <section className="card rp-card rp-wide" aria-labelledby="rp-income">
      <div className="rp-card-h">
        <div className="col rp-chart-t">
          <h2 id="rp-income" className="t2">{spec.label} {span}</h2>
          <div className="rp-metric"><Segmented<Metric> label="نمودار" value={metric} onChange={setMetric} options={METRICS} /></div>
        </div>
        <div className="rp-sums">
          {metric === 'income' ? (
            <>
              <span><span className="xs mute">کمیسیون در راه</span><b className="num">{r.pending ? formatToman(r.pending) : '—'}</b></span>
              <span><span className="xs mute">میانگین هر معامله</span><b className="num">{r.closed ? formatToman(Math.round(r.income / r.closed)) : '—'}</b></span>
            </>
          ) : (
            <>
              <span><span className="xs mute">جمع {span}</span><b className="num">{toFaDigits(total)} {spec.unit}</b></span>
              <span><span className="xs mute">پرکارترین ماه</span><b>{total ? r.months[best]!.label : '—'}</b></span>
            </>
          )}
        </div>
      </div>
      <div className="rp-plot">
        <ol className={`rp-bars${total ? '' : ' ghost'}`} style={{ '--n': r.months.length } as CSSProperties} aria-hidden={!total}>
          {r.months.map((m, i) => (
            <li key={`${m.label}${i}`} className={`rp-bar${i === r.months.length - 1 ? ' now' : ''}`} style={{ '--v': m[metric] / top } as CSSProperties}>
              <span className="rp-bar-v num">{m[metric] ? <><span className="rp-s">{fmt(m[metric], true)}</span><span className="rp-f">{fmt(m[metric])}</span></> : toFaDigits(0)}</span>
              <span className="rp-bar-col" aria-hidden><span /></span>
              <span className="rp-bar-l">{m.label}</span>
              <span className="rp-bar-n xs mute num">{metric === 'income' && m.closed ? `${toFaDigits(m.closed)} معامله` : ''}</span>
            </li>
          ))}
        </ol>
        {!total && (
          <p className="rp-plot-msg">
            <span>
              <Icon name="chart" />
              {EMPTY[metric]}
            </span>
          </p>
        )}
      </div>
    </section>
  );
}

/** جای خالی یک کارت: قاب نرم با نشانه و یک جمله، نه یک خط متن تنها در فضای سفید. */
function EmptyBox({ icon, text }: { icon: IconName; text: string }) {
  return (
    <div className="rp-emptybox">
      <span className="rp-emptybox-i"><Icon name={icon} /></span>
      <span>{text}</span>
    </div>
  );
}

function Kpi({ label, value, delta, gold }: { label: string; value: string; delta: ReactNode; gold?: boolean }) {
  return (
    <div className={`rp-kpi card${gold ? ' gold' : ''}`}>
      <span className="sm mute">{label}</span>
      <span className="rp-kpi-v num">{value}</span>
      {delta}
    </div>
  );
}

/** فرق با همان مدتِ دورهٔ قبل؛ بی‌داده هیچ نمی‌گوید تا عدد بی‌معنی نشان ندهد. */
function Delta({ now, before, vs, money }: { now: number; before: number; vs: string; money?: boolean }) {
  if (!now && !before) return <span className="rp-delta xs mute">در {vs} هم چیزی نبود</span>;
  const diff = now - before;
  if (!diff) return <span className="rp-delta xs mute">مثل {vs}</span>;
  const text = money ? formatToman(Math.abs(diff)) : toFaDigits(Math.abs(diff));
  return (
    <span className={`rp-delta xs ${diff > 0 ? 'up' : 'down'}`}>
      <span aria-hidden>{diff > 0 ? '▲' : '▼'}</span>
      {text} {diff > 0 ? 'بیشتر' : 'کمتر'} از {vs}
    </span>
  );
}

function Track({ v, tone, thin }: { v: number; tone?: 'ok' | 'sale' | 'want'; thin?: boolean }) {
  return (
    <span className={`rp-track${thin ? ' thin' : ''}${tone ? ` ${tone}` : ''}`} aria-hidden>
      <span style={{ '--v': v } as CSSProperties} />
    </span>
  );
}

function Pill({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <span className="rp-pill" title={hint}>
      <span className="xs mute">{label}</span>
      <b className="num">{value}</b>
    </span>
  );
}
