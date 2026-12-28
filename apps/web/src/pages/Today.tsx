import { useFileOnly } from '../billing/LicenseUi';
import { useWrite } from '../layout/useWrite';
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useViewTransitionState } from 'react-router';
import { CheckBox, Cover, Icon, Plaque } from '@kelid/ui';
import { dashboardFolders, formatArea, kindLabel, headlinePrice, listingTitle, listingPlace, formatLongDate, formatTime, toFaDigits, type Client, type Listing, type Todo, type Visit } from '@kelid/core';
import { useQuery, useStore } from '../data';
import { todayQuery } from '../queries';
import { useFirstVisit } from '../layout/useFirstVisit';
import { ListingCardContent, ListingViewSwitch, useListingView } from '../layout/ListingCard';
import { PageSkeleton } from '../layout/PageSkeleton';
import { useToast } from '../layout/Toasts';
import { useConfirm } from '../layout/ConfirmDialog';
import { CallLink } from '../layout/CallLink';
import { VisitDialog } from '../visits/VisitDialog';
import { coverUrl, useCoverThumbs } from '../photos/photos';
import { usePrefsContext } from '../App';
import { callName } from '../prefs';
import { FolderImage } from '../layout/ListingFolders';
import { useMyId } from '../layout/Visibility';
import { usePhone } from '../layout/usePhone';
import { PhoneSheet } from '../layout/Select';


function greeting(d: Date): string {
  const h = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Tehran' }).format(d));
  if (h < 12) return 'صبح بخیر';
  if (h < 17) return 'روز بخیر';
  return 'عصر بخیر';
}

export function TodayPage() {
  const store = useStore();
  const toast = useToast();
  const write = useWrite();
  const saving = useRef(false);
  const [confirm, confirmDialog] = useConfirm();
  const [dialog, setDialog] = useState<{ visit?: Visit } | null>(null);
  const [newTodo, setNewTodo] = useState('');
  const now = new Date();
  const today = todayQuery();
  const basic = useFileOnly();
  const data = useQuery(today.key, today.fn);
  const first = useFirstVisit('today');
  const thumbs = useCoverThumbs();
  const who = callName(usePrefsContext().userName);
  const phone = usePhone();
  const me = useMyId();
  const { view, changeView } = useListingView('kelid.today.recentView');

  const agendaRef = useRef<HTMLElement>(null);
  const tasksRef = useRef<HTMLElement>(null);
  const desktopReady = !phone && !!data;
  useLayoutEffect(() => {
    const agenda = agendaRef.current;
    const tasks = tasksRef.current;
    if (!desktopReady || !agenda || !tasks) return;
    // فقط سقف ارتفاع را از کارها بگیر تا برنامهٔ خلوت در قد طبیعی خودش بماند.
    const observer = new ResizeObserver(([entry]) => {
      const height = entry?.borderBoxSize?.[0]?.blockSize ?? tasks.offsetHeight;
      agenda.style.maxHeight = `${height}px`;
    });
    observer.observe(tasks, { box: 'border-box' });
    return () => observer.disconnect();
  }, [desktopReady]);

  if (!data) return <PageSkeleton kind="today" />;
  const { visits, todos, listings, clients } = data;
  const byId = new Map(listings.map((l) => [l.id, l] as const));
  const nextVisit = visits.find((v) => !v.done && v.endsAt > now.toISOString());
  const left = todos.filter((t) => !t.done).length;
  const visitCount = visits.filter((v) => v.kind === 'visit').length;
  const folders = data.folders.filter(f => f.createdBy === me);
  const shortcuts = dashboardFolders(listings, folders, phone ? 2 : 4);
  const recent = listings.slice(0, phone ? 4 : 6);

  const addTodo = async (e: FormEvent) => {
    e.preventDefault();
    const title = newTodo.trim();
    if (!title) return;
    if (saving.current) return;
    saving.current = true;
    const saved = await write(() => store.addTodo({ title }));
    saving.current = false;
    if (saved) setNewTodo((current) => current === newTodo ? '' : current);
  };

  return (
    <>
      <div className={first ? 'hd enter' : 'hd'}>
        <div className="col" style={{ gap: 4 }}>
          <span className="eb">{formatLongDate(now)}</span>
          <h1 className="t1">{greeting(now)}{who ? `، ${who}` : ''}</h1>
          {!basic && <span className="mute">
            امروز <b style={{ color: 'var(--ink)' }}>{toFaDigits(visitCount)} بازدید</b> و <b style={{ color: 'var(--ink)' }}>{toFaDigits(left)} کار مانده</b> دارید.
          </span>}
        </div>
        <span className="sp" />
        <div className="rw td-stats" style={{ border: '1px solid var(--line)', borderRadius: 14 }}>
          <Stat label="فایل فعال" value={toFaDigits(listings.length)} border />
          <Stat label="مشتری در جستجو" value={toFaDigits(clients.length)} />
        </div>
        {/* بی‌فایل، دکمهٔ «ثبت اولین فایل» پایین صفحه تنها دکمهٔ اصلی است */}
        {!phone && listings.length > 0 && <Link viewTransition className="btn btn-p" to="/add"><Icon name="plus" size="s" thick />فایل جدید</Link>}
      </div>

      <div className={first ? 'bd enter' : 'bd'}>
        <section className="today-folders" aria-label="پوشه‌های من">
          <h2 className="t2">
            <Link to="/folders" viewTransition className="today-library">
              {!folders.length && <FolderImage />}
              پوشه‌های من
              <span className="sp hr" />
              <span className="rw sm lnk">
                {folders.length ? `مشاهده همه (${toFaDigits(folders.length)})` : 'دسته‌بندی فایل‌ها'}
                <Icon name="chl" size="s" />
              </span>
            </Link>
          </h2>
          {!!shortcuts.length && (
            <div className="today-shortcuts">
              {shortcuts.map(({ folder, count }) => (
                <Link key={folder.id} viewTransition className="today-folder" to={'/folders/' + folder.id}>
                  <FolderImage color={folder.color} />
                  <span className="col sp">
                    <b title={folder.name}>{folder.name}</b>
                    <span className="xs mute">{toFaDigits(count)} فایل</span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
        {!basic && (phone ? (
          <div className="col" style={{ gap: 16 }}>
            <PhoneAgenda visits={visits} next={nextVisit} byId={byId} clients={clients} now={now} onNew={() => setDialog({})} onEdit={(v) => setDialog({ visit: v })} />
            <PhoneTodos todos={todos} />
          </div>
        ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
          <section ref={agendaRef} aria-labelledby="ag" className="card col td-agenda" style={{ flex: '1 1 420px', minWidth: 0, padding: '20px 22px' }}>
            <div className="rw" style={{ gap: 10, marginBottom: 8 }}>
              <h2 id="ag" className="t2" style={{ whiteSpace: 'nowrap' }}>برنامه امروز</h2>
              <span className="sp" />
              <button type="button" className="btn btn-s" onClick={() => setDialog({})} style={{ height: 38, padding: '0 12px' }}>
                <Icon name="plus" size="s" />
                بازدید جدید
              </button>
              <Link viewTransition className="lnk sm ag-cal" to="/calendar" style={{ minHeight: 44, display: 'flex', alignItems: 'center' }}>تقویم کامل</Link>
            </div>
            {visits.length === 0 && <p className="mute">برای امروز قراری ثبت نشده.</p>}
            {visits.length > 0 && (
              <div className="td-agenda-list">
                {visits.map((v) => (
                  <AgendaRow key={v.id} v={v} listing={v.listingId ? byId.get(v.listingId) : undefined} client={v.clientId ? clients.find((c) => c.id === v.clientId) : undefined} isNext={v.id === nextVisit?.id} showNow={v.id === nextVisit?.id} onEdit={() => setDialog({ visit: v })} />
                ))}
              </div>
            )}
          </section>

          <section ref={tasksRef} aria-labelledby="td" className="card col" style={{ flex: '1 1 340px', minWidth: 0, padding: '20px 22px', gap: 6 }}>
            <div className="rw" style={{ gap: 10, marginBottom: 6 }}>
              <h2 id="td" className="t2">کارهای امروز</h2>
              <span className="sp" />
              <span className="xs mute num">{toFaDigits(todos.length - left)} از {toFaDigits(todos.length)} انجام شد</span>
            </div>
            {/* فهرست بلند داخل خودش اسکرول می‌شود تا کارت تا پایین صفحه کش نیاید */}
            <div className="td-list">
            {todos.map((t) => (
              <div key={t.id} className="row hov" style={{ alignItems: 'flex-start', padding: '10px 6px', borderTop: '1px solid var(--line)', borderRadius: 0 }}>
                <span style={{ marginTop: 2 }}>
                  <CheckBox checked={t.done} label={`انجام شد: ${t.title}`} onChange={async (v) => {
                    if (await write(() => store.setTodoDone(t.id, v)) && v) toast('آفرین؛ یک کار کمتر', { label: 'برگرداندن', run: () => void write(() => store.setTodoDone(t.id, false)) });
                  }} />
                </span>
                <span className="col" style={{ flex: 1, minWidth: 0, opacity: t.done ? 0.55 : 1, transition: 'opacity .25s ease' }}>
                  <span className="sb" style={{ textDecoration: t.done ? 'line-through' : 'none' }}>{t.title}</span>
                  {t.detail && <span className="xs mute">{t.detail}</span>}
                </span>
                <button
                  type="button"
                  className="ib ghost"
                  aria-label={`حذف کار: ${t.title}`}
                  style={{ width: 36, height: 36 }}
                  onClick={async () => {
                    if (!(await confirm({ title: 'این کار حذف شود؟', text: t.title, yes: 'بله، حذف شود', danger: true }))) return;
                    if (!(await write(() => store.deleteTodo(t.id)))) return;
                    toast('کار حذف شد', { label: 'برگرداندن', run: () => void write(() => store.restoreTodo(t.id)) });
                  }}
                >
                  <Icon name="x" size="s" />
                </button>
              </div>
            ))}
            </div>
            <form onSubmit={addTodo} className="rw" style={{ gap: 8, paddingTop: 10, borderTop: '1px solid var(--line)' }}>
              <input className="fld" value={newTodo} onChange={(e) => setNewTodo(e.target.value)} placeholder="کار تازه را بنویسید و Enter بزنید" aria-label="کار تازه" style={{ height: 44, flex: 1 }} />
              <button type="submit" className="ib" aria-label="افزودن کار" disabled={!newTodo.trim()}><Icon name="plus" size="s" /></button>
            </form>
          </section>
        </div>
        ))}

        <section aria-labelledby="nf" className="col td-recent" style={{ gap: 12 }}>
          <div className="rw td-recent-head">
            <h2 id="nf" className="t2">تازه‌ترین فایل‌ها</h2>
            <span className="sp" style={{ height: 1, background: 'var(--line)' }} />
            {recent.length > 0 && <Link viewTransition className="lnk sm" to="/files" style={{ minHeight: 44, display: 'flex', alignItems: 'center' }}>همه فایل‌ها</Link>}
          </div>
          {recent.length > 0 && (
            <ListingViewSwitch label="نمایش تازه‌ترین فایل‌ها" value={view} onChange={changeView} compact />
          )}
          {/* دفتر تازه: به جای جای خالی، قدم بعدی را نشان بده. */}
          {recent.length === 0 ? (
            <div className="rw" style={{ gap: 12, flexWrap: 'wrap', padding: '18px 20px', border: '1px dashed var(--line2)', borderRadius: 16 }}>
              <span className="mute sp" style={{ minWidth: 200 }}>هنوز فایلی ثبت نکرده‌اید. اولین ملک را ثبت کنید تا اینجا دیده شود.</span>
              <Link viewTransition className="btn btn-p" to="/add"><Icon name="plus" size="s" thick />ثبت اولین فایل</Link>
            </div>
          ) : view === 'list' ? (
            <div className={first ? 'card td-files stagger' : 'card td-files'}>
              {recent.map((l) => <RecentRow key={l.id} l={l} cover={coverUrl(thumbs, l.id)} />)}
            </div>
          ) : (
            <div className={`fgrid${view === 'grid' ? ' fgrid-small' : ''}${first ? ' stagger' : ''}`}>
              {recent.map((l) => <RecentCard key={l.id} l={l} cover={coverUrl(thumbs, l.id)} />)}
            </div>
          )}
        </section>
      </div>
      {!basic && dialog && <VisitDialog visit={dialog.visit} onClose={() => setDialog(null)} />}
      {/* بیرون از شاخهٔ گوشی/کامپیوتر تا با تغییر اندازهٔ پنجره پرسش نیمه‌کاره پنهان نماند */}
      {confirmDialog}
    </>
  );
}

/**
 * برنامهٔ امروز روی گوشی: قرار بعدی بزرگ و با دکمه‌هایش، بقیه یک خط ساده؛ قرارهای گذشته جمع می‌شوند تا صفحه شلوغ نشود.
 */
function PhoneAgenda({ visits, next, byId, clients, now, onNew, onEdit }: {
  visits: Visit[]; next?: Visit; byId: Map<string, Listing>; clients: Client[]; now: Date; onNew: () => void; onEdit: (v: Visit) => void;
}) {
  const [showPast, setShowPast] = useState(false);
  const iso = now.toISOString();
  const past = visits.filter((v) => v.id !== next?.id && (v.done || v.endsAt <= iso));
  const later = visits.filter((v) => v.id !== next?.id && !past.includes(v));
  const clientOf = (v: Visit) => (v.clientId ? clients.find((c) => c.id === v.clientId) : undefined);
  const listingOf = (v: Visit) => (v.listingId ? byId.get(v.listingId) : undefined);

  return (
    <section aria-labelledby="ag" className="card tp-card tp-agenda">
      <div className="tp-hd">
        <h2 id="ag" className="t2">برنامه امروز</h2>
        {visits.length > 0 && <span className="tp-count num">{toFaDigits(visits.length)} قرار</span>}
        <span className="sp" />
        <button type="button" className="btn btn-s tp-add" onClick={onNew}><Icon name="plus" size="s" />قرار تازه</button>
      </div>
      <div className="tp-agenda-list">
        {visits.length === 0 && <p className="mute tp-empty">برای امروز قراری ثبت نشده.</p>}
        {next && (() => {
          const l = listingOf(next);
          const c = clientOf(next);
          return (
            <div className="tp-next">
              <button type="button" className="tp-next-main" onClick={() => onEdit(next)} aria-label={`ویرایش قرار: ${next.title}`}>
                <span className="tp-next-when num">قرار بعدی · ساعت {formatTime(next.startsAt)}</span>
                <span className="tp-next-t">{next.title}</span>
                {l && <span className="tp-place xs mute"><Plaque value={l.plaque} deal={l.deal} size="s" />{listingPlace(l)}</span>}
              </button>
              <div className="tp-next-act">
                {/* دکمهٔ اصلی همان کار قرار است: با فایل، نمایش همان ملک؛ بی‌فایل (مثل تماس)، زنگ زدن؛ نه نمایش پنج فایل تصادفی */}
                {l ? (
                  <>
                    <Link viewTransition className="btn btn-p" to={`/show?f=${l.id}`}><Icon name="show" size="s" />آماده‌سازی نمایش</Link>
                    {c?.phone && <CallLink className="ib" phone={c.phone} label={`تماس با ${c.name}`}><Icon name="phone" size="s" /></CallLink>}
                  </>
                ) : c?.phone ? (
                  <CallLink className="btn btn-p" phone={c.phone} label={`تماس با ${c.name}`}><Icon name="phone" size="s" />تماس با {c.name}</CallLink>
                ) : null}
              </div>
            </div>
          );
        })()}
        {later.map((v) => <PhoneVisit key={v.id} v={v} listing={listingOf(v)} client={clientOf(v)} onEdit={() => onEdit(v)} />)}
        {past.length > 0 && (
          <>
            <button type="button" className="tp-fold" aria-expanded={showPast} onClick={() => setShowPast((x) => !x)}>
              <Icon name="check" size="s" />
              {toFaDigits(past.length)} قرار گذشته
              <span className="sp" />
              <Icon name="down" size="s" className={showPast ? 'tp-up' : undefined} />
            </button>
            {showPast && past.map((v) => <PhoneVisit key={v.id} v={v} listing={listingOf(v)} client={clientOf(v)} onEdit={() => onEdit(v)} faded />)}
          </>
        )}
      </div>
      {/* تقویم روی گوشی در منوست؛ راه کوتاه به قرارهای فردا و روزهای بعد همین‌جاست */}
      <Link viewTransition className="tp-fold" to="/calendar">
        <Icon name="cal" size="s" />
        تقویم کامل
        <span className="sp" />
        <Icon name="chl" size="s" />
      </Link>
    </section>
  );
}

function PhoneVisit({ v, listing, client, onEdit, faded }: { v: Visit; listing?: Listing; client?: Client; onEdit: () => void; faded?: boolean }) {
  return (
    <div className={`tp-row${faded ? ' faded' : ''}`}>
      <span className="tp-time num">{formatTime(v.startsAt)}</span>
      <button type="button" className="tp-row-main" onClick={onEdit} aria-label={`ویرایش قرار: ${v.title}`}>
        <span className="tp-row-t">{v.title}</span>
        {listing && <span className="tp-place xs mute">{listingPlace(listing)}</span>}
      </button>
      {client?.phone && !faded && <CallLink className="ib ghost tp-call" phone={client.phone} label={`تماس با ${client.name}`}><Icon name="phone" size="s" /></CallLink>}
    </div>
  );
}

const PHONE_TODO_PREVIEW = 3;
function PhoneTodos({ todos }: { todos: Todo[] }) {
  const store = useStore();
  const toast = useToast();
  const write = useWrite();
  const saving = useRef(false);
  const [confirm, confirmDialog] = useConfirm();
  const [showAll, setShowAll] = useState(false);
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const open = todos.filter((t) => !t.done);
  const done = todos.filter((t) => t.done);
  const preview = open.slice(0, PHONE_TODO_PREVIEW);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const title = text.trim();
    if (!title) return setAdding(false);
    if (saving.current) return;
    saving.current = true;
    const saved = await write(() => store.addTodo({ title }));
    saving.current = false;
    if (saved) {
      setText((current) => current === text ? '' : current);
      if (open.length >= PHONE_TODO_PREVIEW) toast('کار به فهرست اضافه شد');
    }
  };
  const row = (t: Todo) => (
    <div key={t.id} className={`tp-todo${t.done ? ' done' : ''}`}>
      <CheckBox checked={t.done} label={`انجام شد: ${t.title}`} onChange={async (v) => {
                    if (await write(() => store.setTodoDone(t.id, v)) && v) toast('آفرین؛ یک کار کمتر', { label: 'برگرداندن', run: () => void write(() => store.setTodoDone(t.id, false)) });
                  }} />
      <span className="tp-todo-t">
        <span>{t.title}</span>
        {t.detail && !t.done && <span className="xs mute">{t.detail}</span>}
      </span>
      <button
        type="button"
        className="ib ghost tp-del"
        aria-label={`حذف کار: ${t.title}`}
        onClick={async () => {
          if (!(await confirm({ title: 'این کار حذف شود؟', text: t.title, yes: 'بله، حذف شود', danger: true }))) return;
          if (!(await write(() => store.deleteTodo(t.id)))) return;
          toast('کار حذف شد', { label: 'برگرداندن', run: () => void write(() => store.restoreTodo(t.id)) });
        }}
      >
        <Icon name="x" size="s" />
      </button>
    </div>
  );

  return (
    <section aria-labelledby="td" className="card tp-card">
      {confirmDialog}
      <div className="tp-hd">
        <h2 id="td" className="t2">کارهای امروز</h2>
        {todos.length > 0 && <span className="tp-count num">{toFaDigits(open.length)} کار مانده</span>}
      </div>
      {todos.length > 0 && <span className="bar tp-bar" aria-hidden="true"><span style={{ width: `${(done.length / todos.length) * 100}%` }} /></span>}
      {open.length === 0 && todos.length > 0 && <p className="mute tp-empty">همه کارهای امروز انجام شد.</p>}
      {preview.map(row)}
      {todos.length > preview.length && (
        <button type="button" className="tp-fold tp-all" aria-haspopup="dialog" onClick={() => setShowAll(true)}>
          مشاهده همه کارها
          <Icon name="chl" size="s" />
        </button>
      )}
      {adding ? (
        <form onSubmit={add} className="tp-new">
          {/* کاربر خودش «کار تازه» را زد؛ صفحه‌کلید همین‌جا باز شود */}
          <input className="fld" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => !text.trim() && setAdding(false)} placeholder="مثلاً زنگ به آقای کریمی" aria-label="کار تازه" enterKeyHint="done" autoFocus />
          <button type="submit" className="btn btn-p" disabled={!text.trim()}>افزودن</button>
        </form>
      ) : (
        <button type="button" className="tp-addrow" onClick={() => setAdding(true)}><Icon name="plus" size="s" />کار تازه</button>
      )}
      {showAll && (
        <PhoneSheet label="همه کارهای امروز" onClose={() => setShowAll(false)} onKeyDown={(e) => {
          if (e.key === 'Escape') setShowAll(false);
        }}>
          <div className="kp-list tp-all-todos">
            {open.length > 0 && <h3 className="xs mute">{toFaDigits(open.length)} کار مانده</h3>}
            {open.map(row)}
            {done.length > 0 && <h3 className="xs mute">{toFaDigits(done.length)} کار انجام‌شده</h3>}
            {done.map(row)}
            {todos.length === 0 && <p className="mute tp-empty">کاری برای امروز ثبت نشده.</p>}
          </div>
        </PhoneSheet>
      )}
    </section>
  );
}

function Stat({ label, value, border }: { label: string; value: string; border?: boolean }) {
  return (
    <span className="col" style={{ padding: '10px 20px', borderLeft: border ? '1px solid var(--line)' : undefined }}>
      <span className="xs mute">{label}</span>
      <span className="num" style={{ fontSize: 22, fontWeight: 300 }}>{value}</span>
    </span>
  );
}

function AgendaRow({ v, listing, client, isNext, showNow, onEdit }: { v: Visit; listing?: Listing; client?: Client; isNext: boolean; showNow: boolean; onEdit: () => void }) {
  return (
    <div>
      {showNow && (
        <div className="rw" style={{ gap: 12, padding: '2px 0 6px' }}>
          <span className="num xs b" style={{ width: 52, color: 'var(--brass-text)' }}>اکنون</span>
          <span style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--brass)' }} />
          <span className="sp" style={{ height: 1, background: 'var(--brass)' }} />
        </div>
      )}
      <div className={`row ${isNext ? 'sel' : ''}`} style={{ padding: '12px 8px', opacity: v.done ? 0.5 : 1 }}>
        <span className="num sb" style={{ width: 52 }}>{formatTime(v.startsAt)}</span>
        <button type="button" onClick={onEdit} aria-label={`ویرایش قرار: ${v.title}`} className="col" style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', padding: 0, textAlign: 'right' }}>
          <span className="sb">{v.title}</span>
          <span className="xs mute rw" style={{ gap: 8, flexWrap: 'wrap' }}>
            {listing && <Plaque value={listing.plaque} deal={listing.deal} size="s" />}
            {listing ? listingPlace(listing) : v.done ? 'انجام شد' : ''}
          </span>
        </button>
        {isNext && listing && (
          <Link viewTransition className="btn btn-p" to={`/show?f=${listing.id}`} style={{ height: 40, padding: '0 14px' }}>
            <Icon name="show" size="s" />
            آماده‌سازی نمایش
          </Link>
        )}
        {/* تماس با مشتریِ همین قرار؛ قرار بدون مشتری دکمه‌ای ندارد که کاری نکند. */}
        {client?.phone && (
          <CallLink className="ib" phone={client.phone} label={`تماس با ${client.name}`} style={{ width: 40, height: 40 }}>
            <Icon name="phone" size="s" />
          </CallLink>
        )}
      </div>
    </div>
  );
}

/** یک ردیف «تازه‌ترین فایل‌ها» روی گوشی: عکس کوچک، عنوان و جا، پلاک و متراژ، و قیمت. */
function RecentRow({ l, cover }: { l: Listing; cover: string | undefined }) {
  return (
    <Link viewTransition className="td-frow" to={`/files/${l.id}`}>
      <Cover kind={l.kind} src={cover} className="td-fcov" />
      <span className="col" style={{ minWidth: 0, flex: 1, gap: 2 }}>
        <b className="td-ft">{listingTitle(l)}</b>
        <span className="xs mute td-ft">{listingPlace(l)}</span>
        <span className="rw xs mute" style={{ gap: 6 }}><Plaque value={l.plaque} deal={l.deal} size="s" /><span className="num">{l.title && kindLabel[l.kind] + ' '}{formatArea(l.area)} متر</span></span>
      </span>
      <b className="num td-fp">{headlinePrice(l)}</b>
    </Link>
  );
}

function RecentCard({ l, cover }: { l: Listing; cover: string | undefined }) {
  const to = `/files/${l.id}`;
  // فقط عکسِ کارتی که باز می‌شود نام انتقال می‌گیرد؛ بقیهٔ کارت‌ها جزو صفحه می‌مانند و نمی‌پرند.
  const flying = useViewTransitionState(to);
  return (
    <Link viewTransition className="pcard" to={to}>
      <ListingCardContent l={l} cover={cover} flyName={flying ? `cover-${l.id}` : undefined} />
    </Link>
  );
}
