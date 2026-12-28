import { useFileOnly } from '../billing/LicenseUi';
import { memo, useCallback, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { Art, Cover, featureIcon, Icon, Plaque, Segmented } from '@kelid/ui';
import { filesPerPage, defaultListingTitle, bedroomsLabel, listingPlace, dealLabel, floorLabel, formatArea, headlinePrice, listingTitle, secondaryPrice, toFaDigits, bestMatches, type DealType, type Listing } from '@kelid/core';
import { useQuery } from '../data';
import { filesQuery } from '../queries';
import { PageSkeleton } from '../layout/PageSkeleton';
import { FullPhotoLayer } from '../photos/Gallery';
import { isVideoMime } from '../photos/video';
import { coverUrl, useCoverThumbs } from '../photos/photos';
import { useNarrow, usePhone } from '../layout/usePhone';
import { Select } from '../layout/Select';
import { FilePages } from '../layout/FilePages';
import { scrollBeforePageChange } from '../layout/ScrollMemory';
import { leaveLayer } from '../layout/useBackClose';
import { useFirstVisit } from '../layout/useFirstVisit';
import { ListingCardContent, ListingViewSwitch, statusLabel, useListingView } from '../layout/ListingCard';
import { inScope, type Scope } from '../layout/Visibility';

type DealFilter = 'all' | DealType;

export function FilesPage() {
  const [params, setParams] = useSearchParams();
  const scope: Scope = params.get('scope') === 'private' ? 'private' : 'public';
  const type = params.get('deal');
  const deal: DealFilter = type === 'sale' || type === 'rent' || type === 'full' ? type : 'all';
  const { view, changeView } = useListingView('kelid.files.view');
  const heading = useRef<HTMLHeadingElement>(null);
  const [selId, setSelId] = useState<string>();
  const navigate = useNavigate();
  const phone = usePhone();
  // آیپد عمودی هم مثل گوشی: لمس فایل صفحهٔ خودش را باز می‌کند، چون جای ستون کناری نیست
  const narrow = useNarrow();
  // روی گوشی پیش‌نمایش کناری جا ندارد؛ یک لمس مستقیم پرونده را باز می‌کند.
  const open = (id: string) => (narrow ? navigate(`/files/${id}`, { viewTransition: true }) : setSelId(id));
  // ردیف‌ها memo هستند؛ با دستگیرهٔ ثابت، انتخاب یک فایل فقط دو ردیف را دوباره می‌سازد نه همه را.
  const openRef = useRef(open);
  openRef.current = open;
  const onOpen = useCallback((id: string) => openRef.current(id), []);
  const onEnter = useCallback((id: string) => navigate(`/files/${id}`, { viewTransition: true }), [navigate]);

  const basic = useFileOnly();
  const data = useQuery(filesQuery.key, filesQuery.fn);
  const thumbs = useCoverThumbs();
  const all = data?.all ?? [];
  const scoped = all.filter((l) => inScope(l, scope));
  const list = scoped.filter((l) => deal === 'all' || l.deal === deal);
  const requested = Number(params.get('page'));
  const pages = Math.max(1, Math.ceil(list.length / filesPerPage));
  const page = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, pages) : 1;
  const visible = list.slice((page - 1) * filesPerPage, page * filesPerPage);
  const first = useFirstVisit('files');
  const previousFolder = params.get('folder');
  if (previousFolder && /^[\w-]+$/.test(previousFolder)) return <Navigate replace to={`/folders/${previousFolder}`} />;
  if (params.get('tab') === 'folders' || previousFolder) return <Navigate replace to="/folders" />;
  if (!data) return <PageSkeleton kind={view === 'list' ? 'files' : view === 'grid' ? 'fileGrid' : 'fileCards'} />;

  // Keep page and filters on the history entry that ScrollMemory restores.
  function change(nextPage: number, nextDeal: DealFilter, nextScope: Scope, fromSelect = false) {
    if (nextPage === page && nextDeal === deal && nextScope === scope) return;
    const next = new URLSearchParams(params);
    if (nextPage > 1) next.set('page', String(nextPage));
    else next.delete('page');
    if (nextDeal !== 'all') next.set('deal', nextDeal);
    else next.delete('deal');
    if (nextScope !== 'public') next.set('scope', nextScope);
    else next.delete('scope');
    // The phone picker already pushed a temporary history entry for Back.
    const sheet = phone && fromSelect;
    if (sheet) leaveLayer();
    const apply = () => {
      setSelId(undefined);
      setParams(next, { replace: sheet });
      if (!fromSelect) heading.current?.focus({ preventScroll: true });
    };
    if (nextDeal === deal && nextScope === scope) scrollBeforePageChange(apply);
    else {
      if (!fromSelect) window.scrollTo({ top: 0, behavior: 'instant' });
      apply();
    }
  }
  const setDeal = (value: DealFilter) => { if (value !== deal) change(1, value, scope, true); };
  const setScope = (value: Scope) => { if (value !== scope) change(1, deal, value, true); };
  const sel = visible.find((l) => l.id === selId) ?? visible[0];
  const count = (d: DealFilter) => toFaDigits(scoped.filter((l) => d === 'all' || l.deal === d).length);
  const scopeCount = (s: Scope) => toFaDigits(all.filter((l) => inScope(l, s)).length);
  const matchCount = !basic && sel ? data.clients.filter((c) => bestMatches([sel], c.need).length > 0).length : 0;

  const dealOption = (d: DealType) => (
    <>
      <span className={`plq s ${d === 'rent' ? 'r' : d === 'full' ? 'f' : ''}`} style={{ minWidth: 14, width: 14, height: 14, padding: 0, borderRadius: 3, boxShadow: 'none' }} />
      {dealLabel[d]} <span className="num faint" style={{ fontWeight: 500 }}>{count(d)}</span>
    </>
  );

  const viewSwitch = <ListingViewSwitch value={view} onChange={changeView} compact={narrow} />;

  return (
    <>
      <div className="hd fl-head" style={{ paddingBottom: 14 }}>
        <div className="col" style={{ gap: 2 }}>
          <h1 className="t1" ref={heading} tabIndex={-1}>فایل‌ها</h1>
          <span className="mute sm">{toFaDigits(list.length)} فایل</span>
        </div>
        <span className="sp" />
        {phone && <Link viewTransition className="btn btn-s fl-folders" to="/folders" aria-label="پوشه‌ها"><Icon name="folder" size="s" /><span>پوشه‌ها</span></Link>}
        {viewSwitch}
        {!phone && all.length > 0 && <Link viewTransition className="btn btn-p" to="/add"><Icon name="plus" size="s" thick />فایل جدید</Link>}
      </div>

      {/* گوشی: مثل منوهای iOS دو دکمهٔ کوچک کشویی در یک ردیف؛ گزینه‌ها با تعدادشان در برگهٔ پایین باز می‌شوند */}
      {phone ? (
        <div className="fl-bar">
          <Select<DealFilter>
            label="نوع معامله"
            className={`fl-pill${deal !== 'all' ? ' on' : ''}`}
            value={deal}
            onChange={setDeal}
            options={(['all', 'sale', 'rent', 'full'] as DealFilter[]).map((d) => ({
              value: d,
              label: d === 'all' ? 'همه معامله‌ها' : dealLabel[d],
              hint: `${count(d)} فایل`,
              lead: d === 'all' ? undefined : <span className={`fl-dot ${d}`} aria-hidden="true" />,
            }))}
          />
          <Select<Scope>
            label="دسترسی فایل"
            className={`fl-pill${scope !== 'public' ? ' on' : ''}`}
            value={scope}
            onChange={setScope}
            options={(['public', 'private'] as Scope[]).map((s) => ({
              value: s,
              label: s === 'public' ? 'عمومی' : 'خصوصی',
              hint: `${scopeCount(s)} فایل${s === 'public' ? ' · همکاران هم می‌بینند' : ' · فقط خودتان می‌بینید'}`,
              lead: <Icon name={s === 'public' ? 'users' : 'lock'} size="s" />,
            }))}
          />
        </div>
      ) : (
      <div className="rw fl-filters" style={{ flexWrap: 'wrap', gap: 8, padding: '0 28px 16px', borderBottom: '1px solid var(--line)' }}>
        <Segmented<Scope>
          label="فایل‌های عمومی یا خصوصی"
          value={scope}
          onChange={setScope}
          options={[
            { value: 'public', label: <><Icon name="users" size="s" />عمومی <span className="num faint" style={{ fontWeight: 500 }}>{scopeCount('public')}</span></> },
            { value: 'private', label: <><Icon name="lock" size="s" />خصوصی <span className="num faint" style={{ fontWeight: 500 }}>{scopeCount('private')}</span></> },
          ]}
        />
        <Segmented<DealFilter>
          label="نوع معامله"
          value={deal}
          onChange={setDeal}
          options={[
            { value: 'all', label: <>همه <span className="num faint" style={{ fontWeight: 500 }}>{count('all')}</span></> },
            { value: 'sale', label: dealOption('sale') },
            { value: 'rent', label: dealOption('rent') },
            { value: 'full', label: dealOption('full') },
          ]}
        />
      </div>
      )}
      <div style={{ flex: 1, display: 'flex', flexWrap: 'wrap', alignItems: 'stretch' }}>
        <section aria-label="نتایج" className="fl-res" style={{ flex: '999 1 520px', minWidth: 0 }}>
          {/* دفتر خالی راه ثبت اولین فایل را می‌خواهد؛ فیلتر بی‌نتیجه فقط راه برگشت به همه را. */}
          {list.length === 0 && data.all.length === 0 && (
            <div className="col" style={{ padding: '64px 16px', textAlign: 'center', gap: 6, alignItems: 'center' }}>
              <Art eager name="empty-files" sizes="200px" className="empty-art" />
              <span className="t2">هنوز فایلی ثبت نشده</span>
              <span className="mute sm">هر ملکی که برای فروش، اجاره یا رهن کامل می‌گیرید اینجا ثبت کنید تا پلاک خودش را بگیرد.</span>
              <Link viewTransition className="btn btn-p" to="/add" style={{ marginTop: 10 }}>ثبت اولین فایل</Link>
              <Link viewTransition className="btn btn-g" to="/import">ورود از جدول اکسل</Link>
            </div>
          )}
          {scoped.length === 0 && all.length > 0 && (
            <div className="col" style={{ padding: '64px 16px', textAlign: 'center', gap: 6, alignItems: 'center' }}>
              <span className="t2">{scope === 'private' ? 'فایل خصوصی ندارید' : 'فایل عمومی ندارید'}</span>
              <span className="mute sm">{scope === 'private' ? 'فایلی که موقع ثبت «خصوصی» شود فقط برای خودتان اینجا می‌آید.' : 'فایل‌های عمومی را همه همکاران دفتر می‌بینند.'}</span>
              <button type="button" className="btn btn-g" onClick={() => change(1, deal, scope === 'private' ? 'public' : 'private')} style={{ marginTop: 10 }}>{scope === 'private' ? 'فایل‌های عمومی' : 'فایل‌های خصوصی'}</button>
            </div>
          )}
          {list.length === 0 && deal !== 'all' && scoped.length > 0 && (
            <div className="col" style={{ padding: '64px 16px', textAlign: 'center', gap: 6, alignItems: 'center' }}>
              <span className="t2">فایل {dealLabel[deal]} ندارید</span>
              <button type="button" className="btn btn-g" onClick={() => change(1, 'all', scope)} style={{ marginTop: 10 }}>نمایش همه فایل‌ها</button>
            </div>
          )}

          {view === 'list' && list.length > 0 && (
            <div style={{ padding: '8px 16px 24px', overflowX: 'auto' }}>
              <div className={first ? 'stagger filelist' : 'filelist'}>
                {!phone && (
                  <div className="listgrid xs faint sb" style={{ padding: '10px 12px' }}>
                    <span>پلاک</span><span>ملک</span><span>متراژ</span><span>خواب</span><span>قیمت</span>
                  </div>
                )}
                {visible.map((l) => (
                  <FileRow key={l.id} l={l} selected={!narrow && l.id === sel?.id} cover={coverUrl(thumbs, l.id)} onOpen={onOpen} onEnter={onEnter} />
                ))}
              </div>
            </div>
          )}

          {view !== 'list' && visible.length > 0 && (
            <div className={`fgrid${view === 'grid' ? ' fgrid-small' : ''}${first ? ' stagger' : ''}`}>
              {visible.map((l) => (
                <FileCard key={l.id} l={l} selected={!narrow && l.id === sel?.id} cover={coverUrl(thumbs, l.id)} onOpen={onOpen} onEnter={onEnter} />
              ))}
            </div>
          )}
          <FilePages page={page} count={list.length} onChange={(n) => change(n, deal, scope)} />
        </section>

        {sel && !narrow && (
          <aside key={sel.id} aria-label="پیش‌نمایش فایل" className="enter" style={{ flex: '1 1 360px', minWidth: 0, maxWidth: '100%', borderRight: '1px solid var(--line)', background: 'var(--paper2)', borderRadius: '0 0 0 20px' }}>
            {/* پیش‌نمایش با اسکرول فهرست پایین می‌آید تا کنار فایل انتخاب‌شده بماند؛ در پنجرهٔ کوتاه خودش اسکرول می‌خورد تا دکمه‌ها از دست نروند. */}
            <div style={{ position: 'sticky', top: 0, maxHeight: 'calc(100dvh / var(--zoom, 1))', overflowY: 'auto', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', alignContent: 'start', padding: '20px 22px 26px', gap: 16 }}>
              <span className="vt-cover" style={{ display: 'block', borderRadius: 16, overflow: 'hidden', position: 'relative', viewTransitionName: `cover-${sel.id}` }}>
                <Cover kind={sel.kind} src={coverUrl(thumbs, sel.id)} sizes="420px" style={{ height: 200 }}>
                  <FullPhotoLayer photoId={isVideoMime(thumbs[sel.id]?.mime) ? undefined : thumbs[sel.id]?.photoId} />
                  <span className="cnt">{sel.photoCount ? `${toFaDigits(sel.photoCount)} عکس` : 'بدون عکس'}</span>
                </Cover>
              </span>
              <div className="rw" style={{ gap: 12, alignItems: 'flex-start' }}>
                <span className="col sp">
                  <span className="xs mute">{dealLabel[sel.deal]} · {sel.title && defaultListingTitle(sel) + ' · '}{listingPlace(sel)}</span>
                  <span style={{ fontSize: 20, fontWeight: 700, lineHeight: 1.5, overflowWrap: 'anywhere' }}>{listingTitle(sel)}</span>
                </span>
                <span style={{ viewTransitionName: `plaque-${sel.id}` }}><Plaque value={sel.plaque} deal={sel.deal} size="l" /></span>
              </div>
              <div className="col">
                <span className="big" style={{ fontSize: 30 }}>{headlinePrice(sel)} {sel.deal === 'sale' ? 'تومان' : ''}</span>
                <span className="sm mute">{secondaryPrice(sel)}</span>
              </div>
              <div className="facts" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', background: 'var(--paper)' }}>
                <div><small>متراژ</small><b>{formatArea(sel.area)} متر</b></div>
                <div><small>خواب</small><b>{bedroomsLabel(sel)}</b></div>
                <div><small>طبقه</small><b>{floorLabel(sel)}</b></div>
              </div>
              {sel.features.length > 0 && <ul className="fd-am sm">
                {sel.features.map((f) => <li className="rw" key={f}><Icon name={featureIcon(f) ?? 'check'} className="amenity-icon" />{f}</li>)}
              </ul>}
              {matchCount > 0 && (
                <Link viewTransition to="/clients" className="rw sm sb" style={{ gap: 10, padding: '12px 14px', borderRadius: 14, background: 'var(--pri-tint)', color: 'var(--pri-text)' }}>
                  <Icon name="user" />
                  <span className="sp">{toFaDigits(matchCount)} مشتری دنبال چنین فایلی‌اند</span>
                  <Icon name="chl" size="s" />
                </Link>
              )}
              <div className="rw" style={{ gap: 8 }}>
                <Link viewTransition className="btn btn-p sp" to={`/show?f=${sel.id}`}><Icon name="show" size="s" />نمایش به مشتری</Link>
                <Link viewTransition className="btn btn-s" to={`/files/${sel.id}`}>پرونده</Link>
              </div>
            </div>
          </aside>
        )}
      </div>
    </>
  );
}

type RowProps = { l: Listing; selected: boolean; cover: string | undefined; onOpen: (id: string) => void; onEnter: (id: string) => void };

const FileRow = memo(function FileRow({ l, selected, cover, onOpen, onEnter }: RowProps) {
  return (
    <button type="button" aria-pressed={selected} className={`listgrid hov ${selected ? 'sel' : ''}`}
      onClick={() => onOpen(l.id)} onDoubleClick={() => onEnter(l.id)}
      style={{ width: '100%', padding: '10px 12px', border: 0, borderTop: '1px solid var(--line)', borderRadius: 12, background: 'transparent', textAlign: 'right' }}>
      <span><Plaque value={l.plaque} deal={l.deal} /></span>
      <span className="rw" style={{ gap: 12, minWidth: 0 }}>
        <Cover kind={l.kind} src={cover} style={{ flex: '0 0 56px', height: 42, borderRadius: 8 }} />
        <span className="col" style={{ minWidth: 0, lineHeight: 1.5 }}>
          <span className="sb fl-t" title={l.title}>{listingTitle(l)}</span>
          <span className="xs mute">{l.title && defaultListingTitle(l) + ' · '}{listingPlace(l)}{statusLabel[l.status] ? ` · ${statusLabel[l.status]}` : ''}</span>
        </span>
      </span>
      <span className="num">{formatArea(l.area)} م</span>
      <span className="num">{bedroomsLabel(l)}</span>
      <span className="col" style={{ lineHeight: 1.5 }}>
        <span className="num b">{headlinePrice(l)}</span>
        <span className="xs mute">{secondaryPrice(l)}</span>
      </span>
    </button>
  );
});

const FileCard = memo(function FileCard({ l, selected, cover, onOpen, onEnter }: RowProps) {
  return (
    <button type="button" className={`pcard${selected ? ' on' : ''}`} aria-pressed={selected}
      onClick={() => onOpen(l.id)} onDoubleClick={() => onEnter(l.id)}>
      <ListingCardContent l={l} cover={cover} />
    </button>
  );
});
