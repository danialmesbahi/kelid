import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { Cover, Icon, Plaque } from '@kelid/ui';
import {
  checklistFor, dealCommission, formatJalaliDay, formatToman, jalaliOf, listingTitle, tehranDayKey, toFaDigits,
  type Client, type Deal, type DealStage, type Listing,
  listingPlace,
} from '@kelid/core';
import { useQuery, useSlow } from '../data';
import { dealsQuery } from '../queries';
import { PageSkeleton } from '../layout/PageSkeleton';
import { canGoBack } from '../layout/useGoBack';
import { usePhone, useTablet } from '../layout/usePhone';
import { coverUrl, useCoverThumbs } from '../photos/photos';
import { dayName } from '../calendar/time';
import { STAGES, STAGE_LABEL, useMoveDeal } from './actions';
import { DealPanel } from './DealPanel';
import { NewDealDialog } from './NewDeal';
import { AllDeals } from './AllDeals';
import './deals.css';

type Live = Exclude<DealStage, 'lost'>;

const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
// هر ستون فقط تازه‌ترین‌ها را نشان می‌دهد؛ بقیه در «همه» با جستجو و فیلتر پیدا می‌شوند.
const LIMIT = 8;
const HINT_KEY = 'kelid.dealDragHint';

export function DealsPage() {
  const data = useQuery(dealsQuery.key, dealsQuery.fn);
  const slow = useSlow(!data);
  const phone = usePhone();
  // تبلت: کشیدن کارت با انگشت کار نمی‌کند و چهار ستون جا نمی‌شود؛ زبانهٔ مرحله و شبکهٔ کارت‌ها
  const tablet = useTablet();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Live>('talking');
  // کارتی که تازه به «تمام شد» رسیده مهر می‌خورد
  const [stamped, setStamped] = useState<string | null>(null);
  // کارتی که در پنجرهٔ معامله مرحله‌اش عوض شد، بعد از بستن پنجره در جای تازه‌اش یک لحظه می‌درخشد تا معلوم باشد کجا رفت.
  const [flash, setFlash] = useState<string | null>(null);
  // مرحلهٔ معامله وقتی پنجره‌اش باز شد؛ با بستن پنجره اگر عوض شده بود، کارت در جای تازه‌اش نشان داده می‌شود.
  const panelFrom = useRef<{ id: string; stage: DealStage } | null>(null);
  const move = useMoveDeal();
  const thumbs = useCoverThumbs();
  const openId = params.get('d');
  const allFor = params.get('all');
  const newFor = params.get('new');

  const location = useLocation();
  const navigate = useNavigate();
  // باز شدن پنجره (معامله، همه، معاملهٔ تازه) یک قدم در تاریخچه است تا دکمه/حرکت «برگشت» گوشی فقط پنجره را ببندد،
  // نه اینکه از قراردادها بیرون برود. بستنِ پنجره‌ای که خودمان باز کردیم همان یک قدم را برمی‌گردد.
  const pushed = !!(location.state as { dl?: boolean } | null)?.dl;
  const setParam = (k: string, v: string | null) => {
    const opening = v !== null && params.get(k) === null;
    if (v === null && pushed && canGoBack()) {
      void navigate(-1);
      return;
    }
    setParams((p) => {
      const n = new URLSearchParams(p);
      if (v === null) n.delete(k);
      else n.set(k, v);
      return n;
    }, { replace: !opening, state: opening ? { dl: true } : location.state });
  };

  if (!data) return slow ? <PageSkeleton /> : null;

  const listings = new Map(data.listings.map((l) => [l.id, l]));
  const clients = new Map(data.clients.map((c) => [c.id, c]));
  const live = data.deals.filter((d) => d.stage !== 'lost');
  const lost = data.deals.filter((d) => d.stage === 'lost');
  const open = data.deals.find((d) => d.id === openId);
  const inProgress = live.filter((d) => d.stage !== 'done');
  const month = jalaliOf(tehranDayKey());
  const earned = live.filter((d) => d.stage === 'done' && d.closedAt && (() => { const j = jalaliOf(tehranDayKey(new Date(d.closedAt))); return j.y === month.y && j.m === month.m; })()).reduce((s, d) => s + dealCommission(d), 0);
  const coming = inProgress.reduce((s, d) => s + dealCommission(d), 0);

  const onMove = async (d: Deal, stage: DealStage) => {
    await move(d, listings.get(d.listingId), stage);
    if (stage === 'done') setStamped(d.id);
  };

  // از پنجره: بی‌اعلان (پنجره خودش نشان می‌دهد)، و مهر و درخشش تا بسته شدن پنجره صبر می‌کنند وگرنه پشتش دیده نمی‌شوند.
  const panelMove = (d: Deal, stage: DealStage) => {
    if (panelFrom.current?.id !== d.id) panelFrom.current = { id: d.id, stage: d.stage };
    return move(d, listings.get(d.listingId), stage, { quiet: true });
  };

  const closePanel = () => {
    setParam('d', null);
    const from = panelFrom.current;
    panelFrom.current = null;
    if (!open || !from || from.id !== open.id || open.stage === from.stage || open.stage === 'lost') return;
    const { id, stage } = open;
    if (stage === 'done') setStamped(id);
    if (phone || tablet) setTab(stage);
    setFlash(id);
    setTimeout(() => setFlash((f) => (f === id ? null : f)), 1800);
    requestAnimationFrame(() => document.querySelector('.dl-flash')?.scrollIntoView({ block: 'nearest' }));
  };

  const allLink = (stage: DealStage, n: number) => (
    <button type="button" className="dl-more" onClick={() => setParam('all', stage)}>
      <span className="sp">همه {toFaDigits(n)} معامله</span>
      <Icon name="chl" size="s" />
    </button>
  );

  const card = (d: Deal) => (
    <DealCard
      key={d.id}
      d={d}
      l={listings.get(d.listingId)}
      c={d.clientId ? clients.get(d.clientId) : undefined}
      cover={coverUrl(thumbs, d.listingId)}
      stamped={stamped === d.id}
      flash={flash === d.id}
      onOpen={() => setParam('d', d.id)}
    />
  );

  return (
    <div className="dlpage">
      <div className="hd dl-hd">
        <div className="col" style={{ gap: 4 }}>
          {/* عنوان هم‌نام منو؛ برچسب بالای عنوان تکرار همین بود */}
          <h1 className="t1">قراردادها</h1>
          <div className="dl-sum">
            <span className="mute sm">
              {inProgress.length ? <><b style={{ color: 'var(--ink)' }}>{toFaDigits(inProgress.length)} معامله</b> در جریان است.</> : 'معامله در جریانی ندارید.'}
            </span>
            {/* سابقهٔ معامله‌های سر نگرفته کنار همین شمارش؛ پایین تخته گم می‌شد و مثل یک پیوند تنها شناور بود */}
            {lost.length > 0 && (
              <button type="button" className="tag dl-lost" onClick={() => setParam('all', 'lost')}>
                {toFaDigits(lost.length)} سر نگرفته
                <Icon name="chl" size="s" />
              </button>
            )}
          </div>
        </div>
        <span className="sp" />
        {/* سمت چپ: دکمهٔ اصلی بالا، آمار زیرش */}
        <div className="dl-act">
          <button type="button" className="btn btn-p dl-new" onClick={() => setParam('new', '')}>
            <Icon name="plus" size="s" thick />
            معامله تازه
          </button>
          <div className="dl-stats">
            <Stat label="کمیسیون در راه" value={coming ? formatToman(coming) : '—'} />
            <Stat label={`درآمد ${MONTHS[month.m - 1]}`} value={earned ? formatToman(earned) : '—'} gold />
          </div>
        </div>
      </div>

      {phone || tablet ? (
        <div className={`bd${tablet ? ' dl-tab' : ''}`} style={{ paddingTop: 0 }}>
          <div className="dl-tabs" role="tablist" aria-label="مرحله‌ها">
            {STAGES.map((s, i) => {
              const mine = live.filter((d) => d.stage === s.id);
              return (
                <button key={s.id} type="button" role="tab" aria-selected={tab === s.id} onClick={() => setTab(s.id)}>
                  {tablet ? (
                    <>
                      <span className="dl-step num">{toFaDigits(i + 1)}</span>
                      <span className="dl-tab-l">{s.label} <span className="mute num">{toFaDigits(mine.length)}</span></span>
                    </>
                  ) : (
                    <>
                      {s.label}
                      <span className="num">{toFaDigits(mine.length)}</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
          <div key={tab} className={`stagger ${tablet ? 'dl-tgrid' : 'col'}`} style={tablet ? undefined : { gap: 12 }}>
            {live.filter((d) => d.stage === tab).slice(0, LIMIT).map(card)}
            {!live.some((d) => d.stage === tab) && <Empty stage={tab} />}
            {live.filter((d) => d.stage === tab).length > LIMIT && allLink(tab, live.filter((d) => d.stage === tab).length)}
          </div>
        </div>
      ) : (
        <Board deals={live} onMove={onMove} render={card} more={allLink} />
      )}

      {allFor !== null && (
        <AllDeals
          data={data}
          stage={allFor as DealStage | ''}
          covered={!!open}
          onStage={(st) => setParam('all', st)}
          onOpen={(id) => setParam('d', id)}
          onClose={() => setParam('all', null)}
        />
      )}

      {open && (
        <DealPanel
          d={open}
          l={listings.get(open.listingId)}
          clients={data.clients}
          onMove={(stage) => panelMove(open, stage)}
          onClose={closePanel}
        />
      )}
      {newFor !== null && (
        <NewDealDialog
          data={data}
          listingId={newFor || undefined}
          onClose={() => setParam('new', null)}
          onCreated={(id) => setParams((p) => { const n = new URLSearchParams(p); n.delete('new'); n.set('d', id); return n; }, { replace: true, state: location.state })}
        />
      )}
    </div>
  );
}

function Stat({ label, value, gold }: { label: string; value: string; gold?: boolean }) {
  return (
    <span className={`dl-stat${gold ? ' gold' : ''}`}>
      <span className="xs mute">{label}</span>
      <span className="num">{value}</span>
    </span>
  );
}

function Empty({ stage }: { stage: Live }) {
  const text: Record<Live, string> = {
    talking: 'معامله‌ای در مذاکره نیست. از «معامله تازه» شروع کنید.',
    deposit: 'هنوز بیعانه‌ای گرفته نشده.',
    signed: 'قرارداد امضاشده‌ای در راه نیست.',
    done: 'معامله تمام‌شده‌ای نیست.',
  };
  return <p className="dl-empty xs mute">{text[stage]}</p>;
}

/** ستون‌های خط معامله؛ کارت با موس به ستون دیگر کشیده می‌شود. */
function Board({ deals, onMove, render, more }: { deals: Deal[]; onMove: (d: Deal, s: DealStage) => Promise<void> | void; render: (d: Deal) => ReactNode; more: (s: DealStage, n: number) => ReactNode }) {
  // ghost: کپی کارت در دست، بیرون از ستون؛ ستون‌ها اسکرول داخلی دارند و کارت اصلی بیرون از ستون بریده می‌شد.
  const g = useRef<{ d: Deal; x0: number; y0: number; x: number; y: number; cols: Array<{ id: Live; r: DOMRect }>; moved: boolean; el: HTMLElement; ghost?: HTMLElement } | null>(null);
  // state فقط وقتی عوض می‌شود که ستون زیر موس عوض شود؛ جابه‌جایی خود کارت مستقیم روی DOM است تا هر حرکت موس کل تابلو را رندر نکند.
  const [drag, setDrag] = useState<{ id: string; to: Live } | null>(null);
  const dragRef = useRef(drag);
  // کارت رهاشده همان لحظه در ستون تازه می‌نشیند، بی آنکه منتظر ذخیره بماند و یک لحظه به جای قبلی‌اش بپرد.
  const [moved, setMoved] = useState<Record<string, Live>>({});
  // جایی که کارت رها شد؛ بعد از رندر، کارت از همان‌جا نرم به جای تازه‌اش سُر می‌خورد.
  const flip = useRef<{ id: string; x: number; y: number; rot: number } | null>(null);
  const frame = useRef(0);
  const boardRef = useRef<HTMLDivElement>(null);
  const swallow = useRef(false);
  // فاصلهٔ بالای تخته تا بالای صفحه را اندازه می‌گیرد تا ستونِ پر درست تا پایین پنجره برسد و پایینش هیچ‌وقت بیرون نزند.
  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const measure = () => board.style.setProperty('--dl-top', `${Math.round(board.getBoundingClientRect().top + window.scrollY)}px`);
    measure();
    const ro = new ResizeObserver(measure);
    if (board.parentElement) ro.observe(board.parentElement);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  // تا کاربر یک بار کارتی را نکشیده، یک کارت تکان می‌خورد و یک خط راهنما هست که بفهمد کارت‌ها کشیدنی‌اند.
  const [hint, setHint] = useState(() => {
    try {
      return localStorage.getItem(HINT_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const learned = () => {
    if (!hint) return;
    setHint(false);
    try {
      localStorage.setItem(HINT_KEY, '1');
    } catch {
      // حافظهٔ مرورگر در دسترس نیست؛ فقط در همین اجرا پنهان می‌ماند
    }
  };

  useEffect(() => {
    // کلیکی که پایان کشیدن است کارت را باز نکند
    const stop = (e: MouseEvent) => {
      if (!swallow.current) return;
      swallow.current = false;
      e.stopPropagation();
      e.preventDefault();
    };
    window.addEventListener('click', stop, true);
    return () => {
      window.removeEventListener('click', stop, true);
      cancelAnimationFrame(frame.current);
      g.current?.ghost?.remove();
    };
  }, []);

  // وقتی دادهٔ ذخیره‌شده به جای تازه رسید، جای موقت لازم نیست.
  useEffect(() => {
    setMoved((m) => {
      const done = Object.keys(m).filter((id) => deals.find((d) => d.id === id)?.stage === m[id] || !deals.some((d) => d.id === id));
      if (!done.length) return m;
      const next = { ...m };
      for (const id of done) delete next[id];
      return next;
    });
  }, [deals]);

  useLayoutEffect(() => {
    const f = flip.current;
    if (!f) return;
    flip.current = null;
    const el = boardRef.current?.querySelector<HTMLElement>(`[data-deal="${f.id}"]`);
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = el.getBoundingClientRect();
    const dx = f.x - (r.left + r.width / 2);
    const dy = f.y - (r.top + r.height / 2);
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    el.animate([{ transform: `translate(${dx}px, ${dy}px) rotate(${f.rot}deg)` }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  });

  const stageOf = (d: Deal) => moved[d.id] ?? (d.stage as Live);

  // کشیدن نیمه‌کاره (رها شده بیرون صفحه یا لغو شده) بی‌صدا برمی‌گردد و هیچ معامله‌ای جابه‌جا نمی‌شود
  const reset = () => {
    const s = g.current;
    g.current = null;
    cancelAnimationFrame(frame.current);
    if (!s?.moved) return;
    s.ghost?.remove();
    dragRef.current = null;
    setDrag(null);
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    reset();
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-deal]');
    if (!el || e.button !== 0 || e.pointerType === 'touch') return;
    const d = deals.find((x) => x.id === el.dataset.deal);
    if (!d) return;
    const cols = [...(boardRef.current?.querySelectorAll<HTMLElement>('[data-stage]') ?? [])].map((c) => ({ id: c.dataset.stage as Live, r: c.getBoundingClientRect() }));
    g.current = { d, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, cols, moved: false, el };
  };
  const rot = (s: { x: number; x0: number }) => (s.x > s.x0 ? 1.5 : -1.5);
  // هر فریم یک بار: موس می‌تواند در هر فریم چند رویداد بفرستد
  const paint = () => {
    const s = g.current;
    if (!s) return;
    if (!s.ghost) return;
    s.ghost.style.transform = `translate3d(${s.x - s.x0}px, ${s.y - s.y0}px, 0) rotate(${rot(s)}deg)`;
    const hit = s.cols.find((c) => s.x >= c.r.left && s.x <= c.r.right);
    const to = hit?.id ?? stageOf(s.d);
    if (dragRef.current?.id !== s.d.id || dragRef.current.to !== to) {
      dragRef.current = { id: s.d.id, to };
      setDrag(dragRef.current);
    }
  };
  const moveP = (e: PointerEvent<HTMLDivElement>) => {
    const s = g.current;
    if (!s) return;
    if (e.buttons === 0) return reset();
    s.x = e.clientX;
    s.y = e.clientY;
    if (!s.moved && Math.hypot(s.x - s.x0, s.y - s.y0) < 6) return;
    if (!s.moved) {
      s.el.setPointerCapture?.(e.pointerId);
      const r = s.el.getBoundingClientRect();
      const ghost = s.el.cloneNode(true) as HTMLElement;
      ghost.className = 'dl-ghost';
      ghost.setAttribute('aria-hidden', 'true');
      Object.assign(ghost.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px` });
      document.body.appendChild(ghost);
      s.ghost = ghost;
    }
    s.moved = true;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(paint);
  };
  const up = () => {
    const s = g.current;
    g.current = null;
    cancelAnimationFrame(frame.current);
    if (!s?.moved) return;
    // جای فعلی کارت (با جابه‌جایی) پیش از برداشتن آن، برای سُر خوردن به جای تازه
    const r = (s.ghost ?? s.el).getBoundingClientRect();
    flip.current = { id: s.d.id, x: r.left + r.width / 2, y: r.top + r.height / 2, rot: rot(s) };
    s.ghost?.remove();
    swallow.current = true;
    setTimeout(() => (swallow.current = false), 0);
    const last = dragRef.current;
    if (last && last.to !== stageOf(s.d)) {
      learned();
      const id = s.d.id;
      setMoved((m) => ({ ...m, [id]: last.to }));
      // ذخیره نشد (مثلاً اشتراک تمام شده): کارت به جای واقعی‌اش برمی‌گردد
      void Promise.resolve(onMove(s.d, last.to)).catch(() =>
        setMoved((m) => {
          const next = { ...m };
          delete next[id];
          return next;
        }),
      );
    }
    dragRef.current = null;
    setDrag(null);
  };

  // کارتی که تکان می‌خورد: اولین کارتی که هنوز مرحلهٔ بعدی دارد
  const nudge = hint && !drag ? deals.find((d) => stageOf(d) !== 'done')?.id : undefined;

  return (
    <>
    {hint && deals.length > 0 && (
      <p className="dl-hint xs">
        <Icon name="fwd" size="s" />
        <span className="sp">کارت هر معامله را با موس بگیرید و در ستون بعدی رها کنید تا مرحله‌اش عوض شود.</span>
        <button type="button" className="ib ghost" aria-label="بستن راهنما" onClick={learned}><Icon name="x" size="s" /></button>
      </p>
    )}
    <div className={`dl-board${drag ? ' dragging' : ''}`} ref={boardRef} onPointerDown={down} onPointerMove={moveP} onPointerUp={up} onPointerCancel={reset}>
      {STAGES.map((s, i) => {
        const mine = deals.filter((d) => stageOf(d) === s.id);
        const sum = mine.reduce((t, d) => t + dealCommission(d), 0);
        return (
          <section key={s.id} data-stage={s.id} className={`dl-col${drag?.to === s.id ? ' drop' : ''}${s.id === 'done' ? ' done' : ''}`} aria-label={s.label}>
            <header className="dl-col-hd">
              <span className="dl-step num">{toFaDigits(i + 1)}</span>
              <span className="col" style={{ minWidth: 0 }}>
                <span className="b">{s.label} <span className="mute num" style={{ fontWeight: 500 }}>{toFaDigits(mine.length)}</span></span>
                <span className="xs faint">{sum ? `کمیسیون ${formatToman(sum)}` : s.hint}</span>
              </span>
            </header>
            <div className="dl-col-bd">
              {/* کارتی که همین الان رها شده حتی اگر از سقف بیرون بیفتد دیده می‌شود */}
              {mine.filter((d, j) => j < LIMIT || moved[d.id]).map((d) => (
                <div key={d.id} data-deal={d.id} className={drag?.id === d.id ? 'dl-drag' : d.id === nudge ? 'dl-nudge' : undefined}>
                  {render(d)}
                </div>
              ))}
              {mine.length === 0 && <Empty stage={s.id} />}
            </div>
            {mine.length > LIMIT && more(s.id, mine.length)}
          </section>
        );
      })}
    </div>
    </>
  );
}

function DealCard({ d, l, c, cover, stamped, flash, onOpen }: { d: Deal; l?: Listing; c?: Client; cover?: string; stamped: boolean; flash: boolean; onOpen: () => void }) {
  const items = l ? checklistFor(l.deal) : [];
  const doneItems = items.filter((i) => d.checklist.includes(i.id)).length;
  const pct = items.length ? doneItems / items.length : 0;
  const commission = dealCommission(d);
  const today = tehranDayKey();
  const due = d.dueDay && d.stage !== 'done' ? d.dueDay : undefined;
  return (
    <button type="button" className={`dl-card${d.stage === 'done' ? ' is-done' : ''}${flash ? ' dl-flash' : ''}`} onClick={onOpen} aria-label={`${l ? listingTitle(l) : 'فایل'}، ${c?.name ?? 'بدون مشتری'}، ${STAGE_LABEL[d.stage]}`}>
      <span className="dl-grip" aria-hidden="true" />
      <span className="dl-card-top">
        <span className="dl-thumb">{l && <Cover kind={l.kind} src={cover} />}</span>
        <span className="col" style={{ minWidth: 0, gap: 3, flex: 1 }}>
          <span className="rw" style={{ gap: 6 }}>
            {l && <Plaque value={l.plaque} deal={l.deal} size="s" />}
            {d.price ? <span className="dl-price num">{formatToman(d.price)}</span> : null}
          </span>
          <span className="dl-title">{l ? listingTitle(l) : 'فایل حذف شده'}</span>
          <span className="xs mute dl-ell">{l ? listingPlace(l) : ''}</span>
        </span>
      </span>
      <span className="dl-card-mid">
        <span className="av dl-av" aria-hidden="true">{c ? c.name.replace(/^(آقای|خانم|خانوادهٔ?)\s*/, '').slice(0, 1) : '؟'}</span>
        <span className="sm sb dl-ell" style={{ flex: 1 }}>{c?.name ?? 'بدون مشتری'}</span>
        {commission > 0 && <span className="dl-comm num" title="کمیسیون دو طرف">{formatToman(commission)}</span>}
      </span>
      {items.length > 0 && (
        <span className="dl-card-ft">
          <span className="dl-prog" aria-hidden="true"><span style={{ width: `${pct * 100}%` }} /></span>
          <span className="xs mute num">{toFaDigits(doneItems)}/{toFaDigits(items.length)}</span>
          {due && <span className={`dl-due xs${due <= today ? ' soon' : ''}`}><Icon name="cal" size="s" />{dayName(due, today) === formatJalaliDay(due) ? formatJalaliDay(due).split(' ').slice(1).join(' ') : dayName(due, today)}</span>}
        </span>
      )}
      {d.stage === 'done' && <span className={`dl-stamp${stamped ? ' stamp' : ''}`} aria-hidden="true">{l?.deal === 'sale' ? 'فروخته شد' : 'اجاره رفت'}</span>}
    </button>
  );
}
