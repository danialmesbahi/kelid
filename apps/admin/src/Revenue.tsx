import { useState, type CSSProperties } from 'react';
import { formatDate, formatGrouped, formatToman, toFaDigits } from '@kelid/core';
import { Icon, Skeleton } from '@kelid/ui';
import type { RevenueDay } from './api';
import { Dialog } from './ui';

const dateText = (day: string) => formatDate(new Date(day + 'T12:00:00Z'));
const total = (days: RevenueDay[]) => days.reduce((sum, d) => sum + d.revenue, 0);
const count = (days: RevenueDay[]) => days.reduce((sum, d) => sum + d.count, 0);

function Bars({ days, focus }: { days: RevenueDay[]; focus?: number }) {
  const max = Math.max(1, ...days.map((d) => d.revenue));
  return (
    <span className="revenue-bars" dir="ltr" aria-hidden="true">
      {days.map((d, i) => (
        <span key={d.day} className={i === focus ? 'selected' : ''}>
          <i style={{ height: d.revenue ? `max(2px, ${(d.revenue / max) * 100}%)` : '0' }} />
        </span>
      ))}
    </span>
  );
}

export function RevenueCard({ days, slow }: { days?: RevenueDay[]; slow: boolean }) {
  const [open, setOpen] = useState(false);
  const amount = total(days ?? []);
  return (
    <>
      <button
        type="button"
        className="deep ad-stat ad-money"
        aria-label="نمودار درآمد ۳۰ روز اخیر"
        aria-haspopup="dialog"
        disabled={!days?.length}
        onClick={() => setOpen(true)}
      >
        <span className="rw sm">
          درآمد ۳۰ روز اخیر
          <Icon name="expand" size="s" />
        </span>
        <span className="ad-stat-n">
          {days ? (
            <>
              {formatToman(amount)} <span className="xs">تومان</span>
            </>
          ) : (
            slow && <Skeleton w="85%" h={24} />
          )}
        </span>
        {days &&
          (count(days) ? (
            <Bars days={days} />
          ) : (
            <span className="xs rw revenue-zero">
              <Icon name="chart" size="s" />
              مشاهدهٔ نمودار
            </span>
          ))}
      </button>
      {open && days?.length ? (
        <Dialog title="نمودار درآمد" onClose={() => setOpen(false)} wide>
          <div className="ad-dlg-bd">
            <RevenuePanel days={days} />
          </div>
        </Dialog>
      ) : null}
    </>
  );
}

export function RevenuePanel({ days }: { days: RevenueDay[] }) {
  const [period, setPeriod] = useState(30);
  const [selected, setSelected] = useState<string>();
  const series = days.slice(-period);
  const last = series.length - 1;
  const active = series.findIndex((d) => d.day === selected);
  const index = active < 0 ? last : active;
  const current = series[index];
  if (!current) return null;
  const peak = Math.max(...series.map((d) => d.revenue));
  const payments = count(series);
  const label = `${dateText(current.day)}، ${formatGrouped(current.revenue)} تومان، ${toFaDigits(current.count)} پرداخت موفق`;
  return (
    <section className="revenue-panel" aria-label="درآمد روزانه">
      <div className="rw revenue-top">
        <div className="col">
          <span className="sm mute">درآمد {toFaDigits(period)} روز اخیر</span>
          <strong className="t2">
            {formatGrouped(total(series))} <span className="sm">تومان</span>
          </strong>
          <span className="xs mute">{toFaDigits(payments)} پرداخت موفق</span>
        </div>
        <div className="seg" role="group" aria-label="بازهٔ درآمد">
          {[7, 30].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={period === n}
              onClick={() => {
                setPeriod(n);
                setSelected(undefined);
              }}
            >
              {toFaDigits(n)} روز
            </button>
          ))}
        </div>
      </div>
      <div className="revenue-plot" dir="ltr">
        <span className="xs mute revenue-peak" dir="rtl">
          {peak ? formatToman(peak) + ' تومان' : '۰'}
        </span>
        <Bars days={series} focus={index} />
        {!payments && (
          <span className="sm mute revenue-empty" dir="rtl">
            در این بازه پرداخت موفقی ثبت نشده است.
          </span>
        )}
        <input
          type="range"
          style={{ '--day-width': `${100 / series.length}%` } as CSSProperties}
          min={0}
          max={last}
          value={index}
          aria-label="روز درآمد"
          aria-valuetext={label}
          onChange={(e) => setSelected(series[e.currentTarget.valueAsNumber]?.day)}
          onPointerMove={(e) => {
            if (e.pointerType !== 'mouse' || e.buttons) return;
            const box = e.currentTarget.getBoundingClientRect();
            const hovered = Math.floor(((e.clientX - box.left) * series.length) / box.width);
            if (hovered >= 0 && hovered <= last) setSelected(series[hovered]!.day);
          }}
        />
      </div>
      <div className="rw revenue-axis xs mute" dir="ltr">
        <span dir="rtl">{dateText(series[0]!.day)}</span>
        <span dir="rtl">امروز</span>
      </div>
      <div className="soft revenue-detail">
        <button className="ib ghost" type="button" aria-label="روز بعد" disabled={index === last} onClick={() => setSelected(series[index + 1]?.day)}>
          <Icon name="chr" size="s" />
        </button>
        <div className="col">
          <b className="sm">{dateText(current.day)}</b>
          <span className="xs mute">{toFaDigits(current.count)} پرداخت موفق</span>
        </div>
        <strong className="sm">{formatGrouped(current.revenue)} تومان</strong>
        <button className="ib ghost" type="button" aria-label="روز قبل" disabled={index === 0} onClick={() => setSelected(series[index - 1]?.day)}>
          <Icon name="chl" size="s" />
        </button>
      </div>
    </section>
  );
}
