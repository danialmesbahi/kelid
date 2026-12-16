import { hasRole } from '@kelid/core/vendorAccess';
import { useAuth } from '../auth';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useOutletContext, useSearchParams } from 'react-router';
import { takeOfficeSearch } from '../cleanPath';
import { Icon, Skeleton } from '@kelid/ui';
import { formatGrouped, toFaDigits } from '@kelid/core';
import type { OfficeFilter, Stats } from '../api';
import { useFlash } from '../live';
import { LoadState } from '../Loading';
import { ago, dateText, Filter, leftText, Phone, statusTag, toListTop, useEnter, useLoad, useNames } from '../ui';

const FILTERS: Array<{ value: OfficeFilter | ''; label: string }> = [
  { value: '', label: 'همه' },
  { value: 'active', label: 'فعال' },
  { value: 'trial', label: 'آزمایشی' },
  { value: 'ending', label: 'رو به پایان' },
  { value: 'expired', label: 'تمام شده' },
  { value: 'suspended', label: 'معلق' },
  { value: 'pilot', label: 'بتا' },
];

/** وضعیت در نشانی می‌ماند و جستجو با برگشت از جزئیات دفتر بازیابی می‌شود. */
export function Offices() {
  const [params, setParams] = useSearchParams();
  const { key } = useLocation();
  const [q, setQuery] = useOutletContext<[string, (v: string) => void]>();
  const status = FILTERS.find((f) => f.value === params.get('s'))?.value ?? '';
  const [text, setText] = useState(q);
  const search = useRef<HTMLInputElement>(null);
  const tools = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = takeOfficeSearch();
    if (previous === undefined) return;
    setText(previous);
    setQuery(previous);
  }, [key, setQuery]);

  // تایپ کردن جستجو را با کمی مکث می‌فرستد، نه با هر حرف.
  useEffect(() => {
    if (text === q) return;
    const t = setTimeout(() => {
      toListTop(tools.current);
      setQuery(text.trim() ? text : '');
    }, 250);
    return () => clearTimeout(t);
  }, [text, q, setQuery]);

  // «/» یا Ctrl+K: رفتن به جستجو.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[aria-modal="true"]')) return;
      const typing = (e.target as HTMLElement).closest('input, textarea');
      if ((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'k' || e.key === 'ن'))) {
        e.preventDefault();
        search.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const stats = useLoad('stats', (a, t) => a.stats(t));
  const listKey = `offices:${status}:${q.trim()}`;
  const list = useLoad(listKey, (a, t) => a.offices(t, q, status || null), undefined, true);
  const enter = useEnter(listKey);
  const flash = useFlash();
  const names = useNames();
  const { admin } = useAuth();
  const showPayments = admin && hasRole(admin, 'payments');
  const setStatus = (s: OfficeFilter | '') => (
    toListTop(tools.current),
    setParams((p) => (s ? p.set('s', s) : p.delete('s'), p), { replace: true, preventScrollReset: true })
  );

  return (
    <>
      <header className="hd">
        <div className="col" style={{ gap: 4 }}>
          <span className="eb">مدیریت اشتراک</span>
          <h1 className="t1">دفترها</h1>
          <span className="mute sm ad-sub">برای مدیریت اشتراک یا ثبت یادداشت، دفتر را انتخاب کنید.</span>
        </div>
      </header>
      <div className="bd ad-office-overview">
        <StatsRow stats={stats.data} slow={stats.slow} failed={!!stats.error} reload={stats.reload} status={status} onPick={setStatus} />

        <section className="col" style={{ gap: 14 }} aria-label="فهرست دفترها">
          <div className="ad-tools ad-office-tools" ref={tools}>
            <div className="ad-search">
              <Icon name="search" size="s" />
              <input
                ref={search}
                className="fld"
                type="search"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="نام دفتر یا شماره موبایل"
                aria-label="جستجوی دفتر"
              />
              {text ? (
                <button
                  type="button"
                  className="ib ghost ad-clear"
                  aria-label="پاک کردن جستجو"
                  onClick={() => {
                    setText('');
                    search.current?.focus();
                  }}
                >
                  <Icon name="x" size="s" />
                </button>
              ) : (
                <kbd className="kbd">/</kbd>
              )}
            </div>
            <Filter label="وضعیت" options={FILTERS.map((f) => ({ ...f, count: countOf(stats.data, f.value) }))} value={status} onChange={setStatus} />
          </div>

          {!list.data ? (
            <LoadState load={list} kind="offices" />
          ) : list.data.length === 0 ? (
            <div className="card ad-empty">
              <Icon name="search" size="l" />
              <span>{q || status ? 'دفتری با این جستجو یا وضعیت پیدا نشد.' : 'هنوز هیچ دفتری ثبت‌نام نکرده است.'}</span>
            </div>
          ) : (
            <div className={`card ad-table${list.stale ? ' ad-stale' : ''}`} aria-busy={list.pending} inert={list.stale}>
              <div className="ad-row ad-head" aria-hidden="true">
                <span>دفتر</span>
                <span>وضعیت</span>
                <span>پلن و همکاران</span>
                <span>اعتبار</span>
                <span>آخرین فعالیت</span>
                {showPayments && <span>پرداخت‌ها</span>}
              </div>
              <div className={enter}>
                {list.data.map((o) => {
                  const tag = statusTag[o.status];
                  return (
                    <Link key={o.id} to={`/offices/${o.id}`} viewTransition className={`ad-row ad-orow hov${flash.has(o.id) ? ' ad-flash' : ''}`}>
                      <span className="col ad-cell-main">
                        <span className="rw" style={{ gap: 6, minWidth: 0 }}>
                          <span className="b ad-ell">{o.name}</span>
                          {o.pilot && <span className="ad-pilot">بتا</span>}
                        </span>
                        <span className="xs mute ad-ell">
                          {o.manager ? (
                            <>
                              {o.manager.name}، <Phone value={o.manager.phone} />
                            </>
                          ) : (
                            'بی مدیر'
                          )}
                        </span>
                      </span>
                      <span>
                        <span className={`tag ${tag.tone}`}>{tag.label}</span>
                      </span>
                      <span className="col">
                        <span className="sm sb">{o.trial ? `آزمایشی (${names.plan(o.plan)})` : names.plan(o.plan)}</span>
                        <span className="xs mute">
                          {toFaDigits(o.members)} از {toFaDigits(o.seats)} نفر
                        </span>
                      </span>
                      <span className="col">
                        <span className="sm">{dateText(o.expiresAt)}</span>
                        <span className={`xs ${o.status === 'expired' ? 'ad-bad' : o.status === 'ending' ? 'ad-warn' : 'mute'}`}>{leftText(o.expiresAt)}</span>
                      </span>
                      <span className="sm mute">
                        {ago(o.lastSeenAt)}
                      </span>
                      {showPayments && <span className="sm num">
                        {o.paidTotal ? (
                          <>
                            {formatGrouped(o.paidTotal)} <span className="xs mute">تومان</span>
                          </>
                        ) : (
                          <span className="mute">بی پرداخت</span>
                        )}
                      </span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
          {!list.stale && list.data && list.data.length > 0 && (
            <span className="xs mute">
              {toFaDigits(list.data.length)} دفتر{list.data.length >= 300 ? '؛ برای دیدن بقیه جستجو کنید' : ''}
            </span>
          )}
        </section>
      </div>
    </>
  );
}

/** تعداد هر وضعیت از آمار بالای صفحه، برای برگهٔ فیلتر گوشی (که کاشی‌های آمار را ندارد). */
function countOf(s: Stats | undefined, f: OfficeFilter | ''): number | undefined {
  if (!s) return undefined;
  const map: Partial<Record<OfficeFilter | '', number>> = {
    '': s.offices,
    active: s.active,
    trial: s.trial,
    ending: s.ending,
    expired: s.expired,
    suspended: s.suspended,
    pilot: s.pilot,
  };
  return map[f];
}

function StatsRow({ stats, status, onPick, slow, failed, reload }: {
  stats: Stats | undefined;
  status: OfficeFilter | '';
  onPick: (s: OfficeFilter | '') => void;
  slow: boolean;
  failed: boolean;
  reload: () => void;
}) {
  const { admin } = useAuth();
  if (!stats && failed) {
    return (
      <div className="ad-note ad-stats-error" role="alert">
        <span className="sp">آمار دفترها بارگذاری نشد.</span>
        <button type="button" className="btn btn-s" onClick={reload}>تلاش دوباره</button>
      </div>
    );
  }
  const items: Array<{ key: OfficeFilter | ''; label: string; value: number | undefined; sub?: string; tone?: string }> = [
    { key: '', label: 'همه دفترها', value: stats?.offices, sub: stats ? `${toFaDigits(stats.fresh)} تازه در ۳۰ روز` : undefined },
    { key: 'active', label: 'اشتراک فعال', value: stats?.active, tone: 'ok' },
    { key: 'trial', label: 'آزمایشی', value: stats?.trial },
    { key: 'ending', label: 'رو به پایان', value: stats?.ending, sub: 'کمتر از ۷ روز', tone: 'warn' },
    { key: 'expired', label: 'تمام شده', value: stats?.expired, tone: 'bad' },
    { key: 'suspended', label: 'معلق', value: stats?.suspended, tone: 'bad' },
    { key: 'pilot', label: 'بتا', value: stats?.pilot },
  ];
  return (
    <div className="ad-stats" aria-busy={!stats} aria-label="آمار دفترها" role="group">
      {items.map((it) => (
        <button
          key={it.key}
          type="button"
          className={`card ad-stat${status === it.key ? ' on' : ''}`}
          aria-pressed={status === it.key}
          onClick={() => onPick(it.key)}
        >
          <span className="sm mute">{it.label}</span>
          <span className={`ad-stat-n ${it.tone ? `ad-${it.tone}` : ''}`}>
            {it.value !== undefined ? toFaDigits(it.value) : slow && <Skeleton w={48} h={28} />}
          </span>
          <span className="xs mute">{it.sub ?? ' '}</span>
        </button>
      ))}
      {admin && hasRole(admin, 'payments') && <div className="deep ad-stat ad-money">
        <span className="sm">درآمد ۳۰ روز اخیر (تومان)</span>
        <span className="ad-stat-n">{stats ? formatGrouped(stats.revenue30) : slow && <Skeleton w="85%" h={28} />}</span>
        <span className="xs">{stats ? `${toFaDigits(stats.payments30)} پرداخت موفق` : ' '}</span>
      </div>}
    </div>
  );
}
