import { useId, useState, type CSSProperties } from 'react';
import { formatDate, formatGrouped, formatToman, toFaDigits } from '@kelid/core';
import { Icon } from '@kelid/ui';
import type { RevenueDay } from './api';

const dateText = (day: string) => formatDate(new Date(day + 'T12:00:00Z'));
const axisDate = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { day: 'numeric', month: 'long', timeZone: 'Asia/Tehran' });
const preference = 'kelid.admin.revenue.chart';
type Kind = 'line' | 'bar';

function readKind(): Kind {
  try {
    return localStorage.getItem(preference) === 'bar' ? 'bar' : 'line';
  } catch {
    return 'line';
  }
}

function ChartIcon({ kind }: { kind: Kind }) {
  if (kind === 'bar') return <Icon name="chart" size="s" />;
  return (
    <svg className="ic s" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 3v18h18M6 15l5-6 4 3 6-8" />
    </svg>
  );
}

// فاصلهٔ خطوط راهنما را به یک عدد خوانا گرد می‌کنیم.
function tickSize(peak: number) {
  const raw = Math.max(peak / 3, 1);
  const unit = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10].find((n) => n * unit >= raw) ?? 10) * unit;
}

// شیب در قله‌ها و کف‌ها صفر است؛ منحنی بین دو روز از محدودهٔ همان دو مبلغ بیرون نمی‌رود.
function curve(ys: number[]) {
  const slope = ys.map((y, i) => {
    const left = y - (ys[i - 1] ?? y);
    const right = (ys[i + 1] ?? y) - y;
    return left * right > 0 ? (2 * left * right) / (left + right) : 0;
  });
  let path = `M.5 ${ys[0]}`;
  for (let i = 1; i < ys.length; i++) {
    const x = i + 0.5;
    path += ` C${x - 2 / 3} ${ys[i - 1]! + slope[i - 1]! / 3} ${x - 1 / 3} ${ys[i]! - slope[i]! / 3} ${x} ${ys[i]}`;
  }
  return path;
}

function Series({ values, kind, index }: { values: number[]; kind: Kind; index: number }) {
  const gradient = useId();
  if (kind === 'bar')
    return (
      <div className="revenue-bars" aria-hidden="true">
        {values.map((height, i) => (
          <span key={i} className={i === index ? 'selected' : ''}>
            <i style={{ height: height ? `max(2px, ${height}%)` : '0' }} />
          </span>
        ))}
      </div>
    );
  const line = curve(values.map((h) => 100 - h));
  return (
    <svg className="revenue-line" viewBox={`0 0 ${values.length} 100`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".28" />
          <stop offset=".65" stopColor="currentColor" stopOpacity=".09" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
        </linearGradient>
      </defs>
      <path d={`${line} V100 H.5 Z`} fill={`url(#${gradient})`} />
      <path d={line} fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function RevenuePanel({ days }: { days: RevenueDay[] }) {
  const [period, setPeriod] = useState(30);
  const [kind, setKind] = useState<Kind>(readKind);
  const [selected, setSelected] = useState<string>();
  const series = days.slice(-period);
  const last = series.length - 1;
  const active = series.findIndex((d) => d.day === selected);
  const index = active < 0 ? last : active;
  const current = series[index];
  if (!current) return null;
  const peak = Math.max(...series.map((d) => d.revenue));
  const payments = series.reduce((sum, d) => sum + d.count, 0);
  const total = series.reduce((sum, d) => sum + d.revenue, 0);
  const tick = tickSize(peak);
  const values = series.map((d) => (d.revenue * 100) / (3 * tick));
  const x = (i: number) => `${((i + 0.5) * 100) / series.length}%`;
  const amount = `${formatGrouped(current.revenue)} تومان`;
  const ticks = Array.from({ length: 5 }, (_, i) => Math.round((i * last) / 4));
  return (
    <section className="revenue-panel" aria-label="درآمد روزانه">
      <div className="revenue-top">
        <div className="col revenue-summary">
          <div className="rw sm mute">
            درآمد {toFaDigits(period)} روز اخیر
            <span className="tag xs">{toFaDigits(payments)} پرداخت موفق</span>
          </div>
          <strong className="num">
            {formatGrouped(total)} <span className="sm mute">تومان</span>
          </strong>
        </div>
        <div className="rw revenue-options">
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
          <div className="seg" role="group" aria-label="نوع نمودار">
            {(['line', 'bar'] as const).map((mode) => {
              const text = mode === 'line' ? 'خطی' : 'ستونی';
              return (
                <button
                  type="button"
                  key={mode}
                  aria-label={text}
                  title={text}
                  aria-pressed={kind === mode}
                  onClick={() => {
                    setKind(mode);
                    try {
                      localStorage.setItem(preference, mode);
                    } catch {
                      /* انتخاب همین صفحه حفظ می‌شود */
                    }
                  }}
                >
                  <ChartIcon kind={mode} />
                  <span>{text}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className="revenue-grid" dir="ltr">
        <div className="revenue-scale xs mute" aria-hidden="true">
          {peak > 0 &&
            [3, 2, 1, 0].map((n) => (
              <span key={n} dir="rtl">
                {formatToman(n * tick)}
              </span>
            ))}
        </div>
        <div
          className="revenue-plot"
          style={{ '--day-width': `${100 / series.length}%`, '--day-x': x(index), '--day-y': `${values[index]}%` } as CSSProperties}
        >
          <div className="revenue-rules" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </div>
          <Series values={values} kind={kind} index={index} />
          <span className="revenue-cross" aria-hidden="true" />
          <span className="revenue-point" aria-hidden="true" />
          {payments ? (
            <span dir="rtl" className={`revenue-value num xs${values[index]! > 60 ? ' below' : ''}`}>
              {amount}
            </span>
          ) : (
            <span className="revenue-empty sm mute" dir="rtl">
              <ChartIcon kind={kind} />
              در این بازه پرداخت موفقی ثبت نشده است.
            </span>
          )}
          <input
            type="range"
            min={0}
            max={last}
            value={index}
            aria-label="روز درآمد"
            aria-valuetext={`${dateText(current.day)}، ${amount}، ${toFaDigits(current.count)} پرداخت موفق`}
            onChange={(e) => setSelected(series[e.currentTarget.valueAsNumber]?.day)}
            onPointerMove={(e) => {
              if (e.pointerType !== 'mouse' || e.buttons) return;
              const box = e.currentTarget.getBoundingClientRect();
              const hovered = Math.floor(((e.clientX - box.left) * series.length) / box.width);
              if (hovered >= 0 && hovered <= last) setSelected(series[hovered]!.day);
            }}
          />
        </div>
        <div className="revenue-axis xs mute" aria-hidden="true">
          {ticks.map((i) => (
            <span dir="rtl" key={i} style={{ left: i > 0 && i < last ? x(i) : undefined }}>
              {i === last ? 'امروز' : axisDate.format(new Date(series[i]!.day + 'T12:00:00Z'))}
            </span>
          ))}
        </div>
      </div>
      <div className="revenue-detail">
        <button className="ib" type="button" aria-label="روز بعد" disabled={index === last} onClick={() => setSelected(series[index + 1]?.day)}>
          <Icon name="chr" size="s" />
        </button>
        <div className="revenue-selected">
          <div className="rw">
            <b className="sm">{dateText(current.day)}</b>
            <span className="xs mute">{toFaDigits(current.count)} پرداخت موفق</span>
          </div>
          <strong className="sm num">{amount}</strong>
        </div>
        <button className="ib" type="button" aria-label="روز قبل" disabled={index === 0} onClick={() => setSelected(series[index - 1]?.day)}>
          <Icon name="chl" size="s" />
        </button>
      </div>
    </section>
  );
}
