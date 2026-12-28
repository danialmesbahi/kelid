import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { Icon, Skeleton } from '@kelid/ui';
import { formatGrouped } from '@kelid/core';
import { magazineTime, magPageSize, magPath, topics, type MagPage, type MagSort, type MagStage } from '@kelid/core/mag';
import { magAccess } from '@kelid/core/vendorAccess';
import { useAuth } from '../auth';
import { Choice, useAnchoredPopover } from '../Choice';
import { errorText, useLoad, useSlow, useToast } from '../ui';
import './mag.css';
import './list.css';

const site = import.meta.env.DEV ? import.meta.env.VITE_MAG_SITE_URL || 'http://localhost:5175' : location.origin.replace('://admin.', '://');
const stages = { all: 'همه', live: 'منتشرشده', draft: 'پیش‌نویس', scheduled: 'زمان‌بندی‌شده' };
type MagRow = MagPage['items'][number];
const orders: { value: MagSort; label: string }[] = [
  { value: 'newest', label: 'تازه‌ترین' },
  { value: 'oldest', label: 'قدیمی‌ترین' },
  { value: 'views', label: 'پربازدیدترین' },
];
const emptyText = {
  all: 'برای نوشتن اولین مقاله روی «مطلب جدید» بزنید.',
  live: 'هنوز مطلبی منتشر نشده.',
  draft: 'پیش‌نویسی ندارید.',
  scheduled: 'مطلبی برای انتشار زمان‌بندی نشده.',
};
const clock = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

// The public media URL intentionally returns 404 for drafts. Fetch only visible covers
// through the current editor's session, and release their blobs when a row goes away.
function Cover({ post }: { post: MagRow }) {
  const { call } = useAuth();
  const box = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState('');
  const [loading, setLoading] = useState(false);
  const slow = useSlow(loading);
  useEffect(() => {
    if (!post.cover || !box.current) return;
    let active = true;
    let url = '';
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting || !active) return;
        observer.disconnect();
        setLoading(true);
        void call((api, token) => api.magCover(token, post.id))
          .then((blob) => {
            if (!active) return;
            url = URL.createObjectURL(blob);
            setSrc(url);
          })
          .catch(() => {
            if (active) setLoading(false);
          });
      },
      { rootMargin: '120px' },
    );
    observer.observe(box.current);
    return () => {
      active = false;
      observer.disconnect();
      if (url) URL.revokeObjectURL(url);
    };
  }, [post.id, post.cover, call]);
  return (
    <span className="mag-cover" ref={box} aria-hidden="true">
      {slow && <Skeleton h="100%" />}
      {src ? (
        <img
          src={src}
          alt=""
          decoding="async"
          onLoad={() => setLoading(false)}
          onError={() => {
            setLoading(false);
            setSrc('');
          }}
        />
      ) : (
        !loading && <Icon name="doc" />
      )}
    </span>
  );
}

function Actions({ post, live }: { post: MagRow; live: boolean }) {
  const { id, trigger, menu, open } = useAnchoredPopover(live ? 248 : 160, 250);
  const toast = useToast();
  const url = site + magPath(post.slug);
  const { search } = useLocation();
  function close() {
    menu.current?.hidePopover();
    trigger.current?.focus({ preventScroll: true });
  }
  async function copy() {
    close();
    try {
      await navigator.clipboard.writeText(url);
      toast('لینک مطلب کپی شد.');
    } catch {
      toast('لینک کپی نشد. از «مشاهده در سایت» استفاده کنید.');
    }
  }
  return (
    <div className="mag-actions">
      <button
        className="mag-more"
        type="button"
        title="گزینه‌های مطلب"
        ref={trigger}
        aria-label={'گزینه‌های ' + post.title}
        aria-expanded={open}
        aria-controls={id}
        popoverTarget={id}
      >
        <Icon name="more" />
      </button>
      <div id={id} ref={menu} popover="auto" role="group" aria-label="عملیات مطلب" className="ad-dropdown mag-options">
        <Link to={'/mag/' + post.id + search} onClick={close}>
          <Icon name="edit" size="s" />
          ویرایش مطلب
        </Link>
        {live && (
          <>
            <a href={url} target="_blank" rel="noopener" onClick={close}>
              <Icon name="eye" size="s" />
              مشاهده در سایت
            </a>
            <button type="button" onClick={() => void copy()}>
              <svg className="ic s" viewBox="0 0 24 24" aria-hidden="true">
                <rect x="8" y="8" width="12" height="13" rx="3" />
                <path d="M15 5a3 3 0 0 0-3-2H6a3 3 0 0 0-3 3v7a3 3 0 0 0 2 3" />
              </svg>
              کپی لینک
            </button>
          </>
        )}
        {open && (
          <div className="mag-details">
            <b>{post.author}</b>
            {post.publishAt && (
              <span>
                انتشار <time dateTime={post.publishAt}>{magazineTime(post.publishAt, true)}</time>
              </span>
            )}
            <span>
              ویرایش <time dateTime={post.updatedAt}>{magazineTime(post.updatedAt, true)}</time>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function LoadingRows({ showAuthor }: { showAuthor: boolean }) {
  return Array.from({ length: 6 }, (_, i) => (
    <tr key={i} className="mag-row ad-placeholder" aria-hidden="true">
      <th className="mag-article">
        <div className="mag-name">
          <span className="mag-cover">
            <Skeleton h="100%" />
          </span>
          <span className="col sp">
            <Skeleton w={i % 2 ? '65%' : '86%'} h={17} />
            <Skeleton w="38%" h={12} />
          </span>
        </div>
      </th>
      {showAuthor && (
        <td className="mag-author">
          <Skeleton w="70%" h={14} />
        </td>
      )}
      <td className="mag-state">
        <Skeleton w={72} h={14} />
      </td>
      <td className="mag-date">
        <Skeleton w={80} h={14} />
      </td>
      <td className="mag-views">
        <Skeleton w={38} h={14} />
      </td>
      <td className="mag-end">
        <Skeleton w={32} h={12} />
      </td>
    </tr>
  ));
}

function Article({ post, showAuthor }: { post: MagRow; showAuthor: boolean }) {
  const state = post.stage;
  const { search } = useLocation();
  const date = post.publishAt;
  return (
    <tr className="mag-row">
      <th scope="row" className="mag-article">
        <Link className="mag-name" to={'/mag/' + post.id + search} aria-label={'ویرایش ' + post.title}>
          <Cover key={post.cover} post={post} />
          <span className="mag-caption">
            <b>{post.title}</b>
            <span>{topics[post.category]}</span>
          </span>
        </Link>
      </th>
      {showAuthor && <td className="mag-author">{post.author}</td>}
      <td className="mag-state">
        <span data-stage={state}>{stages[state]}</span>
      </td>
      <td className="mag-date">
        {date ? (
          <time dateTime={date} title={magazineTime(date, true)}>
            {magazineTime(date)}
            {state === 'scheduled' && <small>{clock.format(new Date(date))}</small>}
          </time>
        ) : (
          <span>—</span>
        )}
      </td>
      <td className="mag-views">
        <span aria-label={formatGrouped(post.views) + ' بازدید'}>
          <Icon name="eye" size="s" />
          {formatGrouped(post.views)}
        </span>
      </td>
      <td className="mag-end">
        <Actions post={post} live={state === 'live'} />
      </td>
    </tr>
  );
}

function Pages({ count, page, onChange }: { count: number; page: number; onChange: (n: number) => void }) {
  const pages = Math.ceil(count / magPageSize);
  if (pages < 2) return null;
  const start = (page - 1) * magPageSize;
  const numbers = [1, page - 1, page, page + 1, pages].filter((n, i, all) => n > 0 && n <= pages && all.indexOf(n) === i);
  return (
    <nav className="mag-pages" aria-label="صفحه‌بندی مطالب">
      <span role="status">
        {formatGrouped(start + 1)} تا {formatGrouped(Math.min(start + magPageSize, count))} از {formatGrouped(count)} مطلب
      </span>
      <div>
        <button type="button" disabled={page === 1} aria-label="صفحه قبل" onClick={() => onChange(page - 1)}>
          <Icon name="chr" size="s" />
        </button>
        {numbers.map((n, i) => (
          <span key={n}>
            {i > 0 && numbers[i - 1]! < n - 1 && <span aria-hidden="true">…</span>}
            <button type="button" aria-label={'صفحه ' + formatGrouped(n)} aria-current={page === n ? 'page' : undefined} onClick={() => onChange(n)}>
              {formatGrouped(n)}
            </button>
          </span>
        ))}
        <button type="button" disabled={page === pages} aria-label="صفحه بعد" onClick={() => onChange(page + 1)}>
          <Icon name="chl" size="s" />
        </button>
      </div>
    </nav>
  );
}

function StatusUnderline({ filter }: { filter: MagStage }) {
  const line = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const indicator = line.current!;
    const tabs = indicator.parentElement!;
    const active = tabs.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')!;
    function align() {
      indicator.style.transform = `translateX(${active.offsetLeft}px)`;
      indicator.style.width = `${active.offsetWidth}px`;
    }
    align();
    // Font loading and new counts can shift a tab without resizing the whole row.
    const observer = new ResizeObserver(align);
    observer.observe(tabs);
    tabs.querySelectorAll('button').forEach((button) => observer.observe(button));
    return () => observer.disconnect();
  }, [filter]);
  return <span ref={line} className="mag-underline" aria-hidden="true" />;
}

export function Magazine() {
  const { admin } = useAuth();
  const role = magAccess(admin!);
  const manager = role === 'magManager';
  const [params, setParams] = useSearchParams();
  const initial = (params.get('q') ?? '').slice(0, 160);
  const [query, search] = useState(initial);
  const filter = (Object.keys(stages) as MagStage[]).find((s) => s === params.get('status')) ?? 'all';
  const sort = orders.find((o) => o.value === params.get('sort'))?.value ?? 'newest';
  const rawPage = params.get('page') ?? '';
  const page = /^[1-9]\d{0,8}$/.test(rawPage) ? Number(rawPage) : 1;
  const request = { page, sort, status: filter, q: initial.trim() };
  const key = `mag-list-${admin!.id}-${role}-${JSON.stringify(request)}`;
  const { data, error, reload, pending, stale, slow } = useLoad(key, (a, t) => a.magList(t, request), 'mag', true);
  const tools = useRef<HTMLDivElement>(null);
  const change = useCallback(
    (next: Partial<typeof request>) => {
      const state = { sort, status: filter, page: 1, q: query.trim(), ...next };
      const result = new URLSearchParams();
      if (state.status !== 'all') result.set('status', state.status);
      if (state.sort !== 'newest') result.set('sort', state.sort);
      if (state.q) result.set('q', state.q);
      if (state.page !== 1) result.set('page', String(state.page));
      setParams(result, { replace: true, preventScrollReset: true });
      if (next.page) {
        tools.current?.focus({ preventScroll: true });
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    },
    [sort, filter, query, setParams],
  );
  useEffect(() => {
    if (query.trim() === request.q) return;
    const timer = setTimeout(() => change({ q: query.trim() }), query ? 230 : 0);
    return () => clearTimeout(timer);
  }, [query, request.q, change]);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const tick = setInterval(() => {
      if (!document.hidden) reload();
    }, 30000);
    window.addEventListener('focus', reload);
    return () => {
      clearInterval(tick);
      window.removeEventListener('focus', reload);
    };
  }, [reload]);
  const items = data?.items ?? [];
  const needle = request.q;
  const empty = needle ? 'مطلبی با این جستجو پیدا نشد.' : emptyText[filter];
  const current = data?.page;
  useEffect(() => {
    if (current && !pending && !stale && current !== page && query.trim() === request.q) {
      const next = new URLSearchParams(params);
      if (current === 1) next.delete('page');
      else next.set('page', String(current));
      setParams(next, { replace: true, preventScrollReset: true });
    }
  }, [current, page, pending, stale, query, request.q, params, setParams]);
  return (
    <>
      <header className="hd mag-hd mag-head">
        <div className="mag-title sp">
          <h1 className="t1">بومگ</h1>
          <span title="مجموع بازدید">
            <Icon name="eye" size="s" />
            {slow ? <Skeleton w={28} h={14} /> : data ? formatGrouped(data.totalViews) : '–'} بازدید
          </span>
        </div>
        <a className="btn btn-s mag-open" href={site + '/mag/'} target="_blank" rel="noopener" aria-label="مشاهده مجله" title="مشاهده مجله">
          <Icon name="eye" size="s" />
          <span>مشاهده مجله</span>
        </a>
        <Link to="/mag/new" className="btn btn-p">
          <Icon name="plus" size="s" />
          مطلب جدید
        </Link>
      </header>
      <div className="bd mag-panel">
        <div className="mag-tools" ref={tools} tabIndex={-1}>
          <div className="mag-tabs" role="group" aria-label="وضعیت مطالب">
            {(Object.keys(stages) as MagStage[]).map((key) => (
              <button type="button" key={key} onClick={() => change({ status: key })} aria-pressed={filter === key}>
                {key === 'all' ? (manager ? 'همه مطالب' : 'مطالب من') : stages[key]}
                <span>{slow ? <Skeleton w={16} h={14} r={5} /> : data ? formatGrouped(data.counts[key]) : '–'}</span>
              </button>
            ))}
            <StatusUnderline filter={filter} />
          </div>
          <div className="mag-filters">
            <div className="mag-find">
              <Icon name="search" size="s" />
              <input
                ref={input}
                className="fld"
                type="search"
                maxLength={160}
                placeholder="جستجو در مطالب"
                aria-label="جستجو در مطالب"
                value={query}
                onChange={(e) => search(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') search('');
                }}
              />
              {query && (
                <button
                  type="button"
                  aria-label="پاک کردن جستجو"
                  onClick={() => {
                    search('');
                    input.current?.focus();
                  }}
                >
                  <Icon name="x" size="s" />
                </button>
              )}
            </div>
            <Choice label="مرتب‌سازی" value={sort} options={orders} onChange={(sort) => change({ sort })} />
          </div>
        </div>
        {!!error && (
          <p role="alert">
            {errorText(error)}{' '}
            <button className="btn btn-g" onClick={reload}>
              تلاش دوباره
            </button>
          </p>
        )}
        {items.length || slow ? (
          <>
            <table className="mag-table" aria-busy={slow} aria-label={manager ? 'همه مطالب بومگ' : 'مطالب من در بومگ'}>
              <thead>
                <tr>
                  <th scope="col">مطلب</th>
                  {manager && (
                    <th scope="col" className="mag-author">
                      نویسنده
                    </th>
                  )}
                  <th scope="col" className="mag-state">
                    وضعیت
                  </th>
                  <th scope="col" className="mag-date">
                    تاریخ انتشار
                  </th>
                  <th scope="col" className="mag-views">
                    بازدید
                  </th>
                  <th scope="col" className="mag-end" aria-label="گزینه‌های مطلب" />
                </tr>
              </thead>
              <tbody>
                {slow && <LoadingRows showAuthor={manager} />}
                {items.map((post) => (
                  <Article key={post.id} post={post} showAuthor={manager} />
                ))}
              </tbody>
            </table>
            {data && <Pages page={data.page} count={data.counts[filter]} onChange={(page) => change({ page })} />}
          </>
        ) : (
          !error &&
          !pending && (
            <div className="mag-none mute" role="status">
              <Icon name={needle ? 'search' : 'doc'} size="l" />
              {empty}
              {(needle || filter !== 'all') && (
                <button
                  className="btn btn-s"
                  type="button"
                  onClick={() => {
                    search('');
                    change({ status: 'all', q: '' });
                  }}
                >
                  نمایش همه مطالب
                </button>
              )}
            </div>
          )
        )}
      </div>
    </>
  );
}
