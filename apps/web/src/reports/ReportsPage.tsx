import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Icon, Segmented } from '@kelid/ui';
import { formatToman, jalaliOf, JALALI_MONTHS, officeReport, toFaDigits, type DealType, type ReportPeriod } from '@kelid/core';
import { useQuery, useSlow } from '../data';
import { reportsQuery } from '../queries';
import { PageSkeleton } from '../layout/PageSkeleton';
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
const PERIOD_KEY = 'kelid.reportPeriod';

function savedPeriod(): ReportPeriod {
  try {
    const v = localStorage.getItem(PERIOD_KEY);
    return v === 'quarter' || v === 'year' ? v : 'month';
  } catch {
    return 'month';
  }
}

export function ReportsPage() {
  const data = useQuery(reportsQuery.key, reportsQuery.fn);
  const slow = useSlow(!data);
  const [period, setPeriodState] = useState<ReportPeriod>(savedPeriod);
  const r = useMemo(() => (data ? officeReport(data, period) : undefined), [data, period]);

  const setPeriod = (p: ReportPeriod) => {
    setPeriodState(p);
    try {
      localStorage.setItem(PERIOD_KEY, p);
    } catch {
      /* حافظهٔ مرورگر بسته است؛ فقط همین بار */
    }
  };

  if (!r) return slow ? <PageSkeleton /> : null;

  const stock = r.stock.sale + r.stock.rent + r.stock.full;
  const top = Math.max(...r.months.map((m) => m.income), 1);
  const pipe = [
    { label: 'در مذاکره', n: r.stages.talking },
    { label: 'بیعانه', n: r.stages.deposit },
    { label: 'امضا', n: r.stages.signed },
    { label: 'تمام شد', n: r.stages.done, ok: true },
  ];
  const pipeTop = Math.max(...pipe.map((p) => p.n), 1);
  const placeTop = Math.max(...r.places.map((p) => Math.max(p.listings, p.clients)), 1);
  const clients = r.clients.hot + r.clients.warm + r.clients.cold;

  return (
    <div className="rp-page">
      <div className="hd">
        <div className="col" style={{ gap: 4 }}>
          <span className="eb">گزارش دفتر</span>
          <h1 className="t1">کارنامهٔ دفتر</h1>
          <span className="mute sm">از {fromLabel(r.from)} تا امروز</span>
        </div>
        <span className="sp" />
        <Segmented<ReportPeriod> label="بازه" value={period} onChange={setPeriod} options={PERIODS} />
      </div>

      <div className="bd enter" style={{ paddingTop: 0 }}>
        <div className="rp-kpis stagger">
          <Kpi label="درآمد" value={r.income ? formatToman(r.income) : '—'} hint="کمیسیون معامله‌های تمام‌شده" gold />
          <Kpi label="معاملهٔ تمام‌شده" value={toFaDigits(r.closed)} />
          <Kpi label="فایل تازه" value={toFaDigits(r.newListings)} />
          <Kpi label="مشتری تازه" value={toFaDigits(r.newClients)} />
          <Kpi label="بازدید" value={toFaDigits(r.visits)} />
        </div>

        <div className="rp-grid">
          <section className="card rp-card rp-wide" aria-labelledby="rp-income">
            <h2 id="rp-income" className="t2">درآمد شش ماه اخیر</h2>
            {r.months.some((m) => m.income) ? (
              <div className="rp-bars" role="list">
                {r.months.map((m, i) => (
                  <div key={m.label} className={`rp-bar${i === r.months.length - 1 ? ' now' : ''}`} role="listitem" aria-label={`${m.label}: ${m.income ? formatToman(m.income) : 'بدون درآمد'}`}>
                    <span className="rp-bar-v num">{m.income ? formatToman(m.income, true) : ''}</span>
                    <span className="rp-bar-col"><span style={{ height: `${Math.max((m.income / top) * 100, m.income ? 4 : 0)}%` }} /></span>
                    <span className="rp-bar-l">{m.label}</span>
                    <span className="xs mute num">{m.closed ? `${toFaDigits(m.closed)} معامله` : ' '}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="rp-empty">هنوز معامله‌ای تمام نشده. وقتی معامله‌ای در «قراردادها» به «تمام شد» برسد، کمیسیونش اینجا می‌آید.</p>
            )}
          </section>

          <section className="card rp-card" aria-labelledby="rp-stock">
            <div className="rw">
              <h2 id="rp-stock" className="t2 sp">فایل‌های در جریان</h2>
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
              </>
            ) : (
              <p className="rp-empty">فایل فعالی ندارید.</p>
            )}
          </section>

          <section className="card rp-card" aria-labelledby="rp-pipe">
            <h2 id="rp-pipe" className="t2">خط معامله</h2>
            <ul className="rp-rows">
              {pipe.map((p) => (
                <li key={p.label}>
                  <span className="rp-row-l">{p.label}</span>
                  <span className="rp-track"><span className={p.ok ? 'ok' : ''} style={{ width: `${(p.n / pipeTop) * 100}%` }} /></span>
                  <span className="num rp-row-n">{toFaDigits(p.n)}</span>
                </li>
              ))}
            </ul>
            <span className="xs mute">
              «تمام شد» فقط در همین بازه است{r.stages.lost ? <> · {toFaDigits(r.stages.lost)} معامله در این بازه منصرف شد</> : null}.
            </span>
            <Link viewTransition to="/deals" className="lnk sm rp-go">دیدن قراردادها<Icon name="chl" size="s" /></Link>
          </section>

          <section className="card rp-card" aria-labelledby="rp-clients">
            <div className="rw">
              <h2 id="rp-clients" className="t2 sp">مشتری‌ها</h2>
              <span className="rp-big num">{toFaDigits(clients)}</span>
            </div>
            <div className="rp-temps">
              <span className="rp-temp hot"><b className="num">{toFaDigits(r.clients.hot)}</b>جدی و فوری</span>
              <span className="rp-temp warm"><b className="num">{toFaDigits(r.clients.warm)}</b>معمولی</span>
              <span className="rp-temp cold"><b className="num">{toFaDigits(r.clients.cold)}</b>دست نگه داشته</span>
            </div>
            <ul className="rp-facts">
              <li><span className="sp">منتظر خبر از شما</span><b className="num">{toFaDigits(r.clients.waiting)}</b></li>
              <li><span className="sp">مشتری فعال بی فایل مناسب</span><b className={`num${r.clients.noMatch ? ' rp-warn' : ''}`}>{toFaDigits(r.clients.noMatch)}</b></li>
            </ul>
            <Link viewTransition to="/clients" className="lnk sm rp-go">دیدن مشتری‌ها<Icon name="chl" size="s" /></Link>
          </section>

          <section className="card rp-card" aria-labelledby="rp-places">
            <h2 id="rp-places" className="t2">محله‌ها</h2>
            {r.places.length ? (
              <>
                <div className="rp-place-h xs mute"><span className="sp" /><span><i className="rp-dot sale" />فایل</span><span><i className="rp-dot want" />مشتری</span></div>
                <ul className="rp-places">
                  {r.places.map((p) => (
                    <li key={p.name}>
                      <span className="rp-place-n">
                        {p.name}
                        {p.clients > p.listings && <span className="rp-tag">فایل کم</span>}
                      </span>
                      <span className="rp-pair" aria-label={`${toFaDigits(p.listings)} فایل، ${toFaDigits(p.clients)} مشتری`}>
                        <span className="rp-track thin"><span style={{ width: `${(p.listings / placeTop) * 100}%` }} /></span>
                        <span className="num xs">{toFaDigits(p.listings)}</span>
                        <span className="rp-track thin want"><span style={{ width: `${(p.clients / placeTop) * 100}%` }} /></span>
                        <span className="num xs mute">{toFaDigits(p.clients)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="rp-empty">با ثبت فایل و مشتری، محله‌های پرکار اینجا دیده می‌شوند.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/** «۱ آبان ۱۴۰۵»؛ روز هفته برای آغاز بازه حرفی نمی‌زند. */
function fromLabel(key: string): string {
  const j = jalaliOf(key);
  return toFaDigits(`${j.d} ${JALALI_MONTHS[j.m - 1]} ${j.y}`);
}

function Kpi({ label, value, hint, gold }: { label: string; value: string; hint?: string; gold?: boolean }) {
  return (
    <div className={`rp-kpi card${gold ? ' gold' : ''}`} title={hint}>
      <span className="sm mute">{label}</span>
      <span className="num">{value}</span>
    </div>
  );
}
