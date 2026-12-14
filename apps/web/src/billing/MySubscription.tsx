import { useState } from 'react';
import { Link } from 'react-router';
import { Icon, type IconName } from '@kelid/ui';
import { formatDate, formatGrouped, toFaDigits, type LicenseInfo, type Plan, type Term } from '@kelid/core';
import type { Billing } from '../auth/api';
import { getCatalog } from './catalog';
import { ReceiptsDialog } from './Receipts';
import { SeatAdd } from './SeatAdd';
import { phaseTag } from './useBilling';

const DAY = 86_400_000;
// حلقهٔ روزهای مانده: محیط دایره با شعاع ۵۲ در viewBox ۱۲۰.
const RING = 2 * Math.PI * 52;

/** امکانات مشترک همهٔ پلن‌ها؛ هر کدام با آیکون خودش تا فهرست خشک نباشد (خواست مهدی). */
export const FEATURES: Array<{ icon: IconName; text: string }> = [
  { icon: 'files', text: 'فایل، مشتری، بازدید و قرارداد بی‌شمار' },
  { icon: 'sync', text: 'همگام روی کامپیوتر، گوشی و مرورگر' },
  { icon: 'pc', text: 'کار کامل بدون اینترنت' },
  { icon: 'shield', text: 'پشتیبان امن روی سرور دفتر' },
  { icon: 'cam', text: 'عکس فایل‌ها با کیفیت کامل' },
  { icon: 'download', text: 'به‌روزرسانی رایگان' },
];

interface Props {
  /** پلن و نفرات فعلی دفتر. */
  mine: Plan;
  mineSeats: number;
  used: number;
  expiresAt: string;
  lic: LicenseInfo | null;
  billing: Billing | null;
  manager: boolean;
  first: boolean;
  /** تمدید یک‌ضربه‌ای همان پلن؛ null وقتی پلن دفتر دیگر فروخته نمی‌شود (فقط تغییر پلن). */
  /** early: اشتراک هنوز تمام نشده؛ تمدید فقط بعد از پایان است و دکمه‌اش نیست. */
  renew: { term: Term; amount: number; until: number; early: boolean; busy: boolean; canPay: boolean; run: () => void } | null;
}

/**
 * صفحهٔ اشتراک دفتری که خرید کرده: وضعیت اشتراک خودش، تمدید همان پلن با یک دکمه (مستقیم به درگاه)،
 * و راه ارتقا به فهرست پلن‌ها که ارزش روزهای مانده را از مبلغ کم می‌کند. پشتیبانی لازم نیست.
 */
export function MySubscription(p: Props) {
  const [receipts, setReceipts] = useState(false);
  const now = Date.now();
  const end = Date.parse(p.expiresAt);
  const last = p.billing?.payments[0];
  // اشتراک دستی رسید ندارد؛ تاریخ شروع را از روی تاریخ پایان نمی‌شود حدس زد.
  const receipt = last?.plan === p.mine.id && last.expiresAt && Date.parse(last.expiresAt) === end ? last : null;
  const lastTerm = getCatalog().terms.find((t) => t.id === receipt?.period);
  const start = receipt?.paidAt ? Date.parse(receipt.paidAt) : null;
  const daysLeft = p.lic?.daysLeft ?? Math.max(0, Math.ceil((end - now) / DAY));
  const total = start === null ? 0 : Math.max(DAY, end - start);
  const left = total ? Math.min(1, Math.max(0, (end - now) / total)) : 0;
  const elapsed = 1 - left;
  const totalDays = Math.round(total / DAY);
  const usedDays = start === null ? null : Math.min(totalDays, Math.max(0, Math.floor((now - start) / DAY)));
  const phase = p.lic?.phase ?? (daysLeft > 0 ? 'active' : 'expired');
  const tag = phaseTag[phase];
  const tone = phase === 'expired' || phase === 'suspended' ? 'bad' : phase === 'ending' ? 'warn' : '';
  const full = p.used >= p.mineSeats;
  const soon = phase === 'ending' || phase === 'expired';

  return (
    <div className={p.first ? 'bd enter pl-page' : 'bd pl-page'} style={{ paddingTop: 26 }}>
      <header className="col pl-head">
        <h1 className="t1">اشتراک دفتر شما</h1>
      </header>

      <section className={`card ms-hero${tone ? ` ${tone}` : ''}`} aria-label="وضعیت اشتراک">
        <div className="ms-ring" role="img" aria-label={daysLeft > 0 ? `${toFaDigits(daysLeft)} روز از اشتراک مانده` : 'اشتراک تمام شده'}>
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle className="ms-ring-track" cx="60" cy="60" r="52" />
            {start !== null && <circle className="ms-ring-fill" cx="60" cy="60" r="52" strokeDasharray={RING} strokeDashoffset={RING * (1 - left)} />}
          </svg>
          <span className="ms-ring-in">
            <b className="num">{toFaDigits(daysLeft)}</b>
            <span className="xs mute">{daysLeft > 0 ? 'روز مانده' : 'تمام شده'}</span>
          </span>
        </div>

        <div className="col ms-main">
          <span className="rw ms-title">
            <span className="t1">پلن {p.mine.name}</span>
            <span className={`tag ${tag.tone}`}>{tag.label}</span>
          </span>
          <span className="mute">
            {p.mineSeats > 1 ? `تا ${toFaDigits(p.mineSeats)} نفر` : 'یک نفر'}
            {receipt && (receipt.termName ?? lastTerm?.name) ? `، اشتراک ${receipt.termName ?? lastTerm?.name}` : ''}
          </span>
          {daysLeft > 0 && usedDays !== null && (
            <span className="xs mute">
              {toFaDigits(usedDays)} روز گذشته از {toFaDigits(totalDays)} روز
            </span>
          )}

          <div className="ms-line">
            {start !== null && (
              <span className="ms-track" aria-hidden="true">
                <span className="ms-done" style={{ width: `${elapsed * 100}%` }} />
                <span className="ms-now" style={{ insetInlineStart: `${elapsed * 100}%` }} />
              </span>
            )}
            <span className="ms-dates">
              {start !== null && (
                <span>
                  <span className="xs mute">شروع</span>
                  <b className="sm">{formatDate(new Date(start))}</b>
                </span>
              )}
              <span className="ms-end">
                <span className="xs mute">{daysLeft > 0 ? 'پایان اعتبار' : 'تمام شد در'}</span>
                <b className="sm">{formatDate(new Date(end))}</b>
              </span>
            </span>
          </div>
        </div>
      </section>

      <div className="ms-stats">
        <div className="card ms-stat">
          <span className="ms-stat-ic" aria-hidden="true">
            <Icon name="users" size="s" />
          </span>
          <span className="xs mute">همکاران دفتر</span>
          <b className="ms-seats">
            {toFaDigits(p.used)} از {toFaDigits(p.mineSeats)} نفر
            {p.manager && <SeatAdd />}
          </b>
          <span className="ms-meter" aria-hidden="true">
            <span className={full ? 'warn' : ''} style={{ width: `${Math.min(100, (p.used / p.mineSeats) * 100)}%` }} />
          </span>
        </div>
        <div className="card ms-stat">
          <span className="ms-stat-ic" aria-hidden="true">
            <Icon name="receipt" size="s" />
          </span>
          <span className="xs mute">{last ? 'آخرین پرداخت' : 'پرداخت اینترنتی'}</span>
          <b>{last ? `${formatGrouped(last.amount)} تومان` : p.billing ? 'بدون پرداخت' : 'نامشخص'}</b>
          {last?.paidAt && <span className="xs mute">{formatDate(new Date(last.paidAt))}</span>}
        </div>
        <button type="button" className="card ms-stat ms-link" onClick={() => setReceipts(true)}>
          <span className="ms-stat-ic" aria-hidden="true">
            <Icon name="doc" size="s" />
          </span>
          <span className="xs mute">رسیدها و تاریخچه</span>
          <b className="rw" style={{ gap: 4 }}>
            دیدن رسیدها
            <Icon name="chl" size="s" />
          </b>
        </button>
      </div>

      <section className="card ms-incl" aria-labelledby="ms-incl">
        <h2 id="ms-incl" className="sm sb">
          در اشتراک شما
        </h2>
        <ul className="pl-feat">
          {FEATURES.map((f) => (
            <li key={f.text}>
              <Icon name={f.icon} size="s" />
              {f.text}
            </li>
          ))}
        </ul>
      </section>

      <section className={`card ms-help${soon ? ' on' : ''}`} aria-labelledby="ms-help">
        <span className="ms-stat-ic" aria-hidden="true">
          <Icon name="gem" size="s" />
        </span>
        <div className="col" style={{ gap: 4, minWidth: 0 }}>
          <h2 id="ms-help" className="sm sb">
            {phase === 'expired' ? 'اشتراک تمام شده؛ تمدید کنید' : 'ارتقا یا تمدید'}
          </h2>
          <p className="xs mute" style={{ margin: 0 }}>
            {!p.manager
              ? 'تمدید و ارتقای پلن را مدیر دفتر انجام می‌دهد.'
              : p.renew?.early
                ? `برای ارتقا، ارزش روزهای مانده از مبلغ پلن تازه کم می‌شود. تمدید همین پلن بعد از پایان اشتراک (${formatDate(new Date(end))}) از همین‌جا باز می‌شود.`
                : p.renew
                ? `تمدید ${p.renew.term.name} پلن ${p.mine.name}: ${formatGrouped(p.renew.amount)} تومان، اعتبار تا ${formatDate(new Date(p.renew.until))}. برای ارتقا، ارزش روزهای مانده از مبلغ پلن تازه کم می‌شود.`
                : 'پلن فعلی دیگر فروخته نمی‌شود؛ یک پلن تازه انتخاب کنید. ارزش روزهای مانده از مبلغش کم می‌شود.'}
          </p>
        </div>
        {p.manager && (
          <span className="rw ms-acts">
            {p.renew && !p.renew.early && (
              <button type="button" className={soon ? 'btn btn-p' : 'btn btn-s'} disabled={p.renew.busy || !p.renew.canPay} onClick={p.renew.run}>
                <Icon name="card" size="s" />
                {p.renew.busy ? 'در حال رفتن به بانک…' : `تمدید ${p.renew.term.name}`}
              </button>
            )}
            <Link className={p.renew && !p.renew.early ? 'btn btn-g' : soon ? 'btn btn-p' : 'btn btn-s'} to="/plans?change=1" viewTransition>
              <Icon name="up" size="s" />
              ارتقا
            </Link>
          </span>
        )}
      </section>
      {receipts && <ReceiptsDialog payments={p.billing?.payments ?? []} onClose={() => setReceipts(false)} />}
    </div>
  );
}
