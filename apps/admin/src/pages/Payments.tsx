import { OfficeLink } from '../ui';
import { useRef } from 'react';
import { useSearchParams } from 'react-router';
import { Icon, Skeleton } from '@kelid/ui';
import { formatGrouped, toFaDigits } from '@kelid/core';
import type { PaymentStatus } from '../api';
import { useFlash } from '../live';
import { RevenuePanel } from '../Revenue';
import { LoadState } from '../Loading';
import { dateText, Filter, payTag, toListTop, useEnter, useLoad, useNames } from '../ui';

const FILTERS: Array<{ value: PaymentStatus | ''; label: string }> = [
  { value: '', label: 'همه' },
  { value: 'paid', label: 'موفق' },
  { value: 'pending', label: 'در انتظار بانک' },
  { value: 'failed', label: 'ناموفق' },
  { value: 'canceled', label: 'لغو شده' },
];

/** همه پرداخت‌های درگاه، تازه‌ترین بالا؛ برای پیگیری با بانک کد پیگیری و کارت هم هست. */
export function Payments() {
  const [params, setParams] = useSearchParams();
  const tools = useRef<HTMLDivElement>(null);
  const status = FILTERS.find((f) => f.value === params.get('s'))?.value ?? '';
  const list = useLoad(`payments:${status}`, (a, t) => a.payments(t, status || null), undefined, true);
  const enter = useEnter(`payments:${status}`);
  const flash = useFlash();
  const names = useNames();
  const stats = useLoad('stats', (a, t) => a.stats(t));
  const paid = list.data?.filter((p) => p.status === 'paid') ?? [];

  return (
    <>
      <header className="hd">
        <div className="col" style={{ gap: 4 }}>
          <span className="eb">امور مالی</span>
          <h1 className="t1">پرداخت‌ها</h1>
          <span className="mute sm vendor-sub">پرداخت‌های درگاه از همه دفترها؛ تمدیدهای دستی در سابقه هر دفتر است.</span>
        </div>
      </header>
      <div className="bd">
        {stats.data?.revenueDays ? (
          <div className="card vendor-card"><RevenuePanel days={stats.data.revenueDays} /></div>
        ) : stats.error && !list.error ? (
          <div className="vendor-note vendor-stats-error" role="alert">
            <span className="sp">نمودار درآمد بارگذاری نشد.</span>
            <button type="button" className="btn btn-s" onClick={stats.reload}>تلاش دوباره</button>
          </div>
        ) : stats.slow && <Skeleton w="100%" h={320} />}
        <div className="vendor-tools" ref={tools}>
          <Filter
            label="وضعیت"
            options={FILTERS}
            value={status}
            onChange={(v) => (toListTop(tools.current), setParams((p) => (v ? p.set('s', v) : p.delete('s'), p), { replace: true, preventScrollReset: true }))}
          />
          {!list.stale && list.data && paid.length > 0 && (
            <span className="sm mute">
              {toFaDigits(paid.length)} پرداخت موفق، جمعاً <span className="b num">{formatGrouped(paid.reduce((s, p) => s + p.amount, 0))}</span> تومان
            </span>
          )}
        </div>

        {!list.data ? (
          <LoadState load={list} kind="payments" />
        ) : list.data.length === 0 ? (
          <div className="card vendor-empty">
            <Icon name="receipt" size="l" />
            <span>{status ? 'پرداختی با این وضعیت نیست.' : 'هنوز پرداختی انجام نشده است.'}</span>
          </div>
        ) : (
          <div className={`card vendor-table${list.stale ? ' vendor-stale' : ''}`} aria-busy={list.pending} inert={list.stale}>
            <div className="vendor-row vendor-prow vendor-head" aria-hidden="true">
              <span>دفتر</span>
              <span>پلن</span>
              <span>مبلغ</span>
              <span>وضعیت</span>
              <span>تاریخ و پیگیری</span>
            </div>
            <div className={enter}>
              {list.data.map((p) => (
                <OfficeLink key={p.id} to={`/offices/${p.office.id}`} className={`vendor-row vendor-prow hov${flash.has(p.office.id) ? ' vendor-flash' : ''}`}>
                  <span className="b vendor-ell vendor-cell-main">{p.office.name}</span>
                  <span className="sm">
                    {names.plan(p.plan)}، {names.term(p.period)}
                  </span>
                  <span className="sm num b">
                    {formatGrouped(p.amount)} <span className="xs mute">تومان</span>
                  </span>
                  <span>
                    <span className={`tag ${payTag[p.status].tone}`}>{payTag[p.status].label}</span>
                  </span>
                  <span className="col">
                    <span className="sm">{dateText(p.paidAt ?? p.createdAt)}</span>
                    <span className="xs mute num">{p.refId ? `کد پیگیری ${toFaDigits(p.refId)}` : p.gateway === 'dev' ? 'درگاه آزمایشی' : p.gateway === 'discount' ? 'با کد تخفیف ۱۰۰٪' : p.gateway === 'credit' ? 'با اعتبار پلن قبلی' : 'بی کد پیگیری'}</span>
                  </span>
                </OfficeLink>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
