import { useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router';
import {
  dealLabel, defaultListingTitle, filterFolder, headlinePrice, initialFolderFilter, listingPlace, listingsInFolder, listingTitle, newId,
  secondaryPrice, toFaDigits, unfiled, type FolderFilter, type Listing, type ListingFolder,
} from '@kelid/core';
import { Cover, Icon, Plaque } from '@kelid/ui';
import { useQuery, useStore } from '../data';
import { FilePages } from '../layout/FilePages';
import { statusLabel } from '../layout/ListingCard';
import { FolderCollection, FolderImage, ListingFolders } from '../layout/ListingFolders';
import { PageSkeleton } from '../layout/PageSkeleton';
import { scrollBeforePageChange } from '../layout/ScrollMemory';
import { Select } from '../layout/Select';
import { useMyId } from '../layout/Visibility';
import { coverUrl, useCoverThumbs } from '../photos/photos';
import { filesQuery } from '../queries';
import { useSyncStatus } from '../sync/state';

export function FoldersPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const me = useMyId();
  const data = useQuery(filesQuery.key, filesQuery.fn);
  const folders = useMemo(() => data?.folders.filter(f => f.createdBy === me), [data, me]);
  const [editing, setEditing] = useState<ListingFolder | 'addFiles'>();
  if (!data || !folders) return <PageSkeleton kind={id ? 'folderContents' : 'folders'} />;
  const folder = folders.find(f => f.id === id);
  const target = editing === 'addFiles' ? folder : editing;
  // Never treat an obsolete or inaccessible folder as the full listing collection.
  if (id && !folder && id !== unfiled) return <MissingFolder />;
  return (
    <>
      {id ? (
        <FolderContents key={id} folder={folder} members={listingsInFolder(data.all, folders, id)} onEdit={setEditing} onAdd={() => setEditing('addFiles')} />
      ) : (
        <>
          <div className="hd folder-library-head">
            <div className="col sp">
              <h1 className="t1">پوشه‌ها</h1>
              <span className="mute sm">{toFaDigits(folders.length)} پوشه شخصی</span>
            </div>
            <button className="btn btn-p" onClick={() => setEditing({ id: newId(), name: '', listingIds: [], createdBy: me })}>
              <Icon name="plus" size="s" thick />پوشه جدید
            </button>
          </div>
          <FolderCollection listings={data.all} folders={folders} onEdit={setEditing}
            onOpen={folderId => navigate('/folders/' + folderId, { state: { fromLibrary: true }, viewTransition: true })} />
        </>
      )}
      {target && <ListingFolders folders={folders} listings={data.all} initialFolder={target}
        addOnly={editing === 'addFiles'} onClose={() => setEditing(undefined)} />}
    </>
  );
}

// A temporary tab starts with an empty local store, even for valid folder links.
function MissingFolder() {
  const sync = useSyncStatus();
  if (sync && !sync.lastSync && (sync.phase === 'idle' || sync.phase === 'syncing')) {
    return <PageSkeleton kind="folderContents" />;
  }
  return <Navigate replace to="/folders" />;
}

// Only remember the last opened folder in this office, in memory. A sheet adds its
// own history entry, so changing a filter must not replace the current URL.
const lastView = new WeakMap<ReturnType<typeof useStore>, { key: string; filter: FolderFilter }>();

function FolderContents({ folder, members, onEdit, onAdd }: {
  folder?: ListingFolder; members: Listing[]; onEdit: (folder: ListingFolder) => void; onAdd: () => void;
}) {
  const navigate = useNavigate();
  const { state, key } = useLocation();
  const store = useStore();
  const [filter, setFilter] = useState(() => {
    const saved = lastView.get(store);
    return saved?.key === key ? saved.filter : initialFolderFilter;
  });
  const heading = useRef<HTMLHeadingElement>(null);
  const thumbs = useCoverThumbs();
  const { publicCount, privateCount, scope, deals, count, page, visible } = filterFolder(members, filter);
  const title = folder?.name ?? 'بدون پوشه';
  const back = () => state?.fromLibrary ? navigate(-1) : navigate('/folders', { replace: true });
  function update(change: Partial<FolderFilter>) {
    const next = { ...filter, page: 1, ...change };
    lastView.set(store, { key, filter: next });
    setFilter(next);
  }

  return (
    <section className="folder-contents" aria-labelledby="folder-title">
      <div className="folder-controls">
        <button className="btn btn-back" aria-label="بازگشت به پوشه‌ها" onClick={back}>
          <Icon name="back" size="s" />پوشه‌ها
        </button>
        {folder && <>
          <button className="btn btn-g" aria-label={'ویرایش پوشه ' + title} onClick={() => onEdit(folder)}>
            <Icon name="edit" size="s" />ویرایش پوشه
          </button>
          <button className="btn btn-p" aria-haspopup="dialog" onClick={onAdd}>
            <Icon name="plus" size="s" thick />افزودن فایل به پوشه
          </button>
        </>}
      </div>
      <div className="folder-banner">
        <div className="folder-heading">
          <FolderImage color={folder?.color} />
          <div className="col">
            <h1 className="t1" id="folder-title" tabIndex={-1} ref={heading}>{title}</h1>
            <span className="sm mute">{toFaDigits(members.length)} فایل{privateCount > 0 && publicCount > 0 && ` · ${toFaDigits(privateCount)} خصوصی`}</span>
          </div>
        </div>
        {!!members.length && <div className="folder-tools-row">
          <div className="folder-file-search">
            <Icon name="search" size="s" />
            <input className="fld" type="search" value={filter.query} aria-label="جستجو در این پوشه"
              placeholder="جستجو در این پوشه" onChange={e => update({ query: e.target.value })} />
          </div>
          {(deals.length > 1 || filter.deal !== 'all') && (
            <Select<FolderFilter['deal']> label="نوع معامله" value={filter.deal} onChange={deal => update({ deal })}
              className={'fl-pill' + (filter.deal === 'all' ? '' : ' on')}
              options={[{ value: 'all', label: 'همه معامله‌ها' }, ...deals.map(d => ({ value: d, label: dealLabel[d] }))]} />
          )}
          {publicCount > 0 && privateCount > 0 && (
            <Select<FolderFilter['scope']> label="دسترسی فایل" value={scope} onChange={next => update({ scope: next, deal: 'all' })}
              className={'fl-pill' + (scope === 'private' ? ' on' : '')}
              options={[
                { value: 'public', label: 'عمومی', hint: toFaDigits(publicCount) + ' فایل', lead: <Icon name="users" size="s" /> },
                { value: 'private', label: 'خصوصی', hint: toFaDigits(privateCount) + ' فایل', lead: <Icon name="lock" size="s" /> },
              ]} />
          )}
        </div>}
      </div>
      {visible.length > 0 ? (
        <>
          <div className="folder-items">
            {visible.map(l => <FolderItem key={l.id} listing={l} cover={coverUrl(thumbs, l.id)} />)}
          </div>
          <FilePages count={count} page={page} onChange={next => scrollBeforePageChange(() => {
            update({ page: next });
            heading.current?.focus({ preventScroll: true });
          })} />
        </>
      ) : members.length ? (
        <div className="folder-empty">
          <p role="status">فایلی با این مشخصات پیدا نشد.</p>
          <button className="btn btn-s" onClick={() => update({ deal: 'all', query: '' })}>پاک کردن فیلترها</button>
        </div>
      ) : (
        <div className="folder-empty">
          <p className="t2">{folder ? 'این پوشه خالی است' : 'همه فایل‌ها در پوشه هستند'}</p>
        </div>
      )}
    </section>
  );
}

function FolderItem({ listing: l, cover }: { listing: Listing; cover?: string }) {
  const place = listingPlace(l);
  return (
    <Link className="folder-item" viewTransition to={'/files/' + l.id}>
      <Cover className="folder-item-image" kind={l.kind} src={cover} sizes="120px" />
      <span className="folder-item-body">
        <span className="folder-item-labels xs">
          <Plaque value={l.plaque} deal={l.deal} size="s" />
          {dealLabel[l.deal]}
          {l.private && <span className="rw" aria-label="خصوصی" role="img"><Icon name="lock" size="s" /></span>}
          {statusLabel[l.status] && <span>{statusLabel[l.status]}</span>}
        </span>
        <strong title={l.title}>{listingTitle(l)}</strong>
        {l.title && <span className="xs mute">{defaultListingTitle(l)}</span>}
        {place && <span className="folder-item-place sm mute"><Icon name="pin" size="s" /><span>{place}</span></span>}
        <span className="folder-price sm">
          <b>{headlinePrice(l)}{l.deal === 'sale' && ' تومان'}</b>
          {l.deal === 'rent' && <b>{secondaryPrice(l)}</b>}
        </span>
      </span>
      <Icon className="folder-item-arrow" name="chl" size="s" />
    </Link>
  );
}
