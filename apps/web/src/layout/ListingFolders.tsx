import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { dealLabel, defaultListingTitle, filesPerPage, folderAddOptions, folderPageItems, folderFilePage, folderPageFromText, formatPlaque, listingFolderOptions, maxFolderName, maxFolderSize, listingPlace, listingTitle, newId, normalizeForSearch, searchText, toFaDigits, type Listing, type ListingFolder } from '@kelid/core';
import { CheckBox, Cover, Icon, Plaque } from '@kelid/ui';
import { defaultFolderColor, folderTint, folderColors, folderCheckColor } from '@kelid/ui/folderArt';
import folderImage from '../../../../packages/ui/src/art/folders/property-folder.webp';
import { useStorageInfo, useStore } from '../data';
import { coverUrl, useCoverThumbs } from '../photos/photos';
import { flushTemporaryWrites } from '../sync/state';
import { useBackClose } from './useBackClose';
import { focusInvalid } from './Steps';
import { useToast } from './Toasts';
import { useMyId } from './Visibility';
import { writeError } from './useWrite';
import './folders.css';

export function FolderImage({ color }: { color?: string }) {
  const id = useId();
  return (
    <span className="folder-art" aria-hidden="true">
      <svg width="0" height="0" style={{ position: 'absolute' }}>
        <defs>
          <filter id={id} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={folderTint(color).join(' ')} />
            <feComposite in2="SourceGraphic" operator="atop" />
          </filter>
        </defs>
      </svg>
      <img src={folderImage} alt="" draggable={false} style={{ filter: `url(#${id})` }} />
    </span>
  );
}

function FolderPalette({ color, onChange, children }: {
  color: string; onChange: (color: string) => void; children: ReactNode;
}) {
  const custom = !folderColors.some(option => option.value === color);
  const check = <Icon name="check" size="s" thick />;
  return (
    <div className="folder-palette">
      <div className="folder-preview" style={{ color }}>
        <FolderImage key={custom ? 'custom' : color} color={color} />
      </div>
      {children}
      <div className="folder-swatches" role="group" aria-label="رنگ پوشه">
        {folderColors.map(option => (
          <button key={option.value} type="button" aria-label={option.name} aria-pressed={color === option.value}
            title={option.name} onClick={() => onChange(option.value)}>
            <span style={{ background: option.value }}>{color === option.value && check}</span>
          </button>
        ))}
        <label className="custom-color" title="رنگ دلخواه">
          <span style={custom ? { background: color, color: folderCheckColor(color) } : undefined}>
            {custom ? check : <Icon name="plus" size="s" thick />}
          </span>
          <input aria-label="رنگ دلخواه" type="color" value={color} onChange={e => onChange(e.target.value)} />
        </label>
      </div>
    </div>
  );
}

type Props = {
  folders: ListingFolder[];
  listings: Listing[];
  file?: Listing;
  initialFolder?: ListingFolder;
  addOnly?: boolean;
  onDeleted?: () => void;
  onClose: () => void;
};

export function ListingFolders({ folders, listings, file, initialFolder, addOnly = false, onDeleted, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<ListingFolder | null>(initialFolder ?? null);
  const me = useMyId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const store = useStore();
  const { persistent } = useStorageInfo();
  const toast = useToast();
  useBackClose(onClose);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  // The local insert is visible before a temporary tab gets its sync acknowledgement.
  // Keep a new folder in creation mode for the entire save.
  const [existing] = useState(() => !!initialFolder && folders.some(f => f.id === initialFolder.id));
  const edit = (item: ListingFolder | null) => {
    setError('');
    setConfirmDelete(false);
    setDraft(item);
  };
  async function save(folder: ListingFolder, remove = false) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (remove) await store.deleteFolder(folder.id);
      else await store.saveFolder(folder);
      if (!persistent && !(await flushTemporaryWrites())) {
        toast('تغییر پوشه هنوز همگام نشده. تا پایان همگام‌سازی، صفحه را نبندید و رفرش نکنید.', undefined, 'warn');
      } else if (addOnly) {
        toast('فایل‌های انتخاب‌شده به پوشه اضافه شدند');
      } else toast(remove ? 'پوشه حذف شد. فایل‌ها باقی ماندند.' : file ? (folder.listingIds.includes(file.id) ? 'فایل به پوشه اضافه شد' : 'فایل از پوشه خارج شد') : existing ? 'تغییرات پوشه ذخیره شد' : 'پوشه ساخته شد');
      if (remove) onDeleted?.();
      onClose();
    } catch (e) {
      setError(writeError(e));
      setBusy(false);
    }
  }

  const toggle = (f: ListingFolder, id: string) => {
    const listingIds = f.listingIds.includes(id) ? f.listingIds.filter((x) => x !== id) : [...f.listingIds, id];
    if (listingIds.length > maxFolderSize) return setError('این پوشه پر است.');
    void save({ ...f, listingIds });
  };
  const title = addOnly ? 'افزودن فایل به پوشه' : confirmDelete ? 'حذف پوشه' : !draft ? 'پوشه‌های این فایل' : existing ? 'ویرایش پوشه' : 'پوشه جدید';
  return (
    <dialog className="folders" ref={dialog} aria-labelledby="folders-title" aria-modal="true"
      onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}
      onClick={(e) => { if (e.target === dialog.current && !busy) onClose(); }}
      onKeyDown={(e) => e.stopPropagation()}>
      <div className="folders-panel" aria-busy={busy}>
        <div className="rw folders-head">
          {draft && file && <button className="ib ghost" aria-label="بازگشت به پوشه‌ها" disabled={busy} onClick={() => edit(null)}><Icon name="back" /></button>}
          <h2 id="folders-title" className="t2 sp">{title}</h2>
          <button className="ib ghost" aria-label="بستن" disabled={busy} onClick={onClose}><Icon name="x" /></button>
        </div>
        {file && !draft && (
          <>
            <div className="folders-scroll folder-choices">
              {!folders.length && <p className="folders-note mute sm">برای دسته‌بندی این ملک، اولین پوشه را بسازید.</p>}
              {folders.map((folder) => {
                const active = folder.listingIds.includes(file.id);
                return (
                  <button key={folder.id} className="folder-pick" disabled={busy} aria-pressed={active} onClick={() => toggle(folder, file.id)}>
                    <FolderImage color={folder.color} />
                    <span className="sb">{folder.name}</span>
                    <span className="folder-mark" aria-hidden="true"><Icon name={active ? 'check' : 'plus'} size="s" thick /></span>
                  </button>
                );
              })}
            </div>
            <div className="folders-actions">
              <button className={folders.length ? 'btn btn-s sp' : 'btn btn-p sp'} disabled={busy} onClick={() => edit({ id: newId(), name: '', listingIds: [file.id], createdBy: me })}>
                <Icon name="plus" size="s" />پوشه جدید
              </button>
            </div>
          </>
        )}
        {draft && (
          <FolderEditor folder={addOnly && initialFolder ? initialFolder : draft} folders={folders} listings={listings}
            busy={busy} onSave={save} addOnly={addOnly} selectFiles={!file && listings.length > 0} hidden={confirmDelete}
            onDelete={existing && !addOnly ? () => setConfirmDelete(true) : undefined} />
        )}
        {confirmDelete && draft && (
          <>
            <p className="folders-note">پوشه «{draft.name}» حذف شود؟ فایل‌های داخلش در «فایل‌ها» باقی می‌مانند.</p>
            <div className="folders-actions">
              <button className="btn btn-s sp" disabled={busy} onClick={() => setConfirmDelete(false)}>انصراف</button>
              <button className="btn folder-danger sp" disabled={busy} onClick={() => void save(draft, true)}>حذف پوشه</button>
            </div>
          </>
        )}
        {error && <p className="folders-note sm" role="alert">{error}</p>}
      </div>
    </dialog>
  );
}

function FolderFiles({ files, selected, toggle }: {
  files: Listing[];
  selected: Set<string>;
  toggle: (id: string, checked: boolean) => void;
}) {
  const thumbs = useCoverThumbs();
  return files.map(file => {
    const checked = selected.has(file.id);
    const place = listingPlace(file);
    const title = listingTitle(file);
    return (
      <label className="folder-file" key={file.id} data-selected={checked}>
        <Cover className="folder-file-cover" kind={file.kind} src={coverUrl(thumbs, file.id)} sizes="56px" />
        <span className="folder-file-info">
          <span className="folder-file-title sb">
            <span title={file.title}>{title}</span>
            <Plaque value={file.plaque} deal={file.deal} size="s" />
          </span>
          {file.title && <span className="xs mute">{defaultListingTitle(file)}</span>}
          <span className="folder-file-meta xs mute">
            {file.private && <Icon name="lock" size="s" />}
            <span>{dealLabel[file.deal]}</span>
            {place && <span className="folder-file-place" title={place}>{place}</span>}
          </span>
        </span>
        <CheckBox checked={checked} label={[`پلاک ${formatPlaque(file.plaque)}`, title, dealLabel[file.deal], place, file.private && 'خصوصی'].filter(Boolean).join('، ')}
          onChange={value => toggle(file.id, value)} />
      </label>
    );
  });
}

function FolderPickerPages({ page, pages, onChange }: {
  page: number; pages: number; onChange: (page: number) => void;
}) {
  const items = folderPageItems(page, pages);
  const [jump, setJump] = useState<string>();
  const current = useRef<HTMLButtonElement>(null);
  const target = jump === undefined ? undefined : folderPageFromText(jump, pages);
  const closeJump = (next?: number) => {
    setJump(undefined);
    if (next) onChange(next);
    requestAnimationFrame(() => current.current?.focus({ preventScroll: true }));
  };
  return (
    <nav className="folder-pages" aria-label="صفحه‌بندی انتخاب فایل">
      {jump === undefined ? (
        <>
          <button type="button" className="ib ghost" aria-label="صفحه قبلی" disabled={page === 1} onClick={() => onChange(page - 1)}>
            <Icon name="chr" />
          </button>
          <div className="folder-page-numbers num">
            <span className="folder-page-active" aria-hidden="true" style={{
              width: 100 / items.length + '%', transform: `translateX(${-100 * items.indexOf(page)}%)`,
            }} />
            {items.map((n, i) => n === null ? (
              <button type="button" key={'gap' + i} className="folder-page-more" title="پرش به صفحه" aria-label="پرش به صفحه"
                onClick={() => setJump('')}>…</button>
            ) : (
              <button type="button" key={n} aria-label={'صفحه ' + toFaDigits(n)}
                ref={n === page ? current : undefined} aria-current={n === page ? 'page' : undefined}
                onClick={() => onChange(n)}>{toFaDigits(n)}</button>
            ))}
          </div>
          <button type="button" className="ib ghost" aria-label="صفحه بعدی" disabled={page === pages} onClick={() => onChange(page + 1)}>
            <Icon name="chl" />
          </button>
        </>
      ) : (
        <div className="folder-page-jump rw sm" onKeyDown={e => {
          if (e.key === 'Escape') {
            e.preventDefault();
            closeJump();
          }
        }}>
          <button type="button" className="ib ghost" aria-label="انصراف از پرش" onClick={() => closeJump()}><Icon name="x" size="s" /></button>
          <input autoFocus className="fld num" aria-label="شماره صفحه" inputMode="numeric" enterKeyHint="go" autoComplete="off"
            value={jump} placeholder={toFaDigits(page)} aria-invalid={jump !== '' && !target}
            onChange={e => setJump(toFaDigits(e.target.value))}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (target) closeJump(target);
                else e.currentTarget.select();
              }
            }} />
          <span>از {toFaDigits(pages)}</span>
          <button type="button" className="btn btn-s" disabled={!target} onClick={() => closeJump(target)}>برو</button>
        </div>
      )}
    </nav>
  );
}

function FolderEditor({ folder, folders, listings: all, busy, selectFiles, addOnly, hidden, onSave, onDelete }: {
  folder: ListingFolder; folders: ListingFolder[]; listings: Listing[]; busy: boolean; selectFiles: boolean; addOnly: boolean; hidden: boolean;
  onSave: (next: ListingFolder) => void; onDelete?: () => void;
}) {
  const additions = useMemo(() => addOnly ? folderAddOptions(all, folder) : null, [addOnly, all, folder]);
  const listings = additions?.available ?? all;
  const [name, setName] = useState(folder.name);
  const [color, setColor] = useState(folder.color?.toLowerCase() ?? defaultFolderColor);
  const [query, setQuery] = useState('');
  const [requestedPage, setPage] = useState(1);
  const inputs = useRef<HTMLDivElement>(null);
  const showPage = (next: number) => {
    setPage(next);
    // On short screens the folder fields share the available space with the results.
    if (inputs.current) inputs.current.scrollTop = inputs.current.scrollHeight;
  };
  const [selected, setSelected] = useState(() => new Set<string>(addOnly ? [] : folder.listingIds));
  const [showRequired, setShowRequired] = useState(false);
  const nameId = useId();
  const errorId = useId();
  const normalizedName = normalizeForSearch(name);
  const duplicate = !addOnly && !!normalizedName && folders.some(f => f.id !== folder.id && normalizeForSearch(f.name) === normalizedName);
  const count = useMemo(() => listings.reduce((n, l) => n + Number(selected.has(l.id)), 0), [listings, selected]);
  const items = useMemo(() => {
    // Keep initial members at the top without moving a row under the user's finger on every tap.
    const rows = listings.map(l => ({ l, text: searchText(l) }));
    if (addOnly) return rows;
    const initial = new Set(folder.listingIds);
    return rows.sort((a, b) => Number(initial.has(b.l.id)) - Number(initial.has(a.l.id)));
  }, [listings, folder, addOnly]);
  const search = normalizeForSearch(query).trim();
  const matches = useMemo(() => search ? items.filter(item => item.text.includes(search)) : items, [items, search]);
  const { page, pages, visible } = folderFilePage(matches, requestedPage);
  const nameError = duplicate ? 'این نام قبلاً استفاده شده.' : showRequired && !normalizedName ? 'نام پوشه را وارد کنید.' : '';
  const tooMany = (addOnly ? folder.listingIds.length + count : selected.size) > maxFolderSize;
  const disabled = busy || duplicate || tooMany || (addOnly && !count);
  if (addOnly && !listings.length) {
    return <p className="folders-note mute" role="status">{all.length ? 'همهٔ فایل‌ها در این پوشه هستند.' : 'هنوز فایلی ثبت نکرده‌اید.'}</p>;
  }
  return (
    <form className={selectFiles && listings.length > filesPerPage ? 'folders-form paged' : 'folders-form'} hidden={hidden} onSubmit={(e) => {
      e.preventDefault();
      if (disabled) return;
      if (additions) {
        onSave(additions.withSelection(selected));
        return;
      }
      if (!normalizedName) {
        const form = e.currentTarget;
        setShowRequired(true);
        requestAnimationFrame(() => focusInvalid(form));
        return;
      }
      onSave({ ...folder, color, name: name.trim(), listingIds: [...selected] });
    }}>
      <div className="folders-inputs" ref={inputs} inert={busy}>
        <div className="folders-fields">
          {!addOnly && <FolderPalette color={color} onChange={setColor}>
            <div className="folder-name-field col sm">
              <label htmlFor={nameId} className="sb">نام پوشه <span aria-hidden="true">*</span></label>
              <input id={nameId} className="fld" maxLength={maxFolderName} value={name} placeholder="مثلاً بازدیدهای هفته"
                aria-required="true" aria-invalid={!!nameError} aria-describedby={nameError ? errorId : undefined}
                onChange={e => setName(e.target.value)} />
              {nameError && <span id={errorId} role="alert">{nameError}</span>}
            </div>
          </FolderPalette>}
          {tooMany && <span role="alert" className="sm">هر پوشه تا ۵٬۰۰۰ فایل جا دارد.</span>}
          {!listings.length && <span className="mute sm">بعداً هم می‌توانید فایل به این پوشه اضافه کنید.</span>}
          {selectFiles && <>
            <div className="rw sm folder-files-head">
              <span className="sp sb">{addOnly ? folder.name : <>انتخاب فایل‌ها <span className="mute xs">({toFaDigits(matches.length)})</span></>}</span>
              <span className="folder-count xs" data-active={count > 0} role="status">{toFaDigits(count)} انتخاب شده</span>
            </div>
            <div className="folder-file-search">
              <Icon name="search" size="s" />
              <input className="fld" type="search" aria-label="جستجوی فایل" placeholder="عنوان، پلاک یا محله" value={query}
                onChange={e => { setQuery(e.target.value); setPage(1); }}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.currentTarget.blur();
                  }
                }} />
            </div>
          </>}
        </div>
        {selectFiles && <div className="folders-scroll" key={`${page}:${search}`}>
          <FolderFiles files={visible.map(item => item.l)} selected={selected} toggle={(id, checked) => {
            setSelected(current => {
              const next = new Set(current);
              if (checked) next.add(id);
              else next.delete(id);
              return next;
            });
          }} />
          {!matches.length && <p className="mute sm folders-note">فایلی پیدا نشد</p>}
        </div>}
      </div>
      {selectFiles && pages > 1 && (
        <div className="folder-pages-bar" inert={busy}>
          <FolderPickerPages key={search} page={page} pages={pages} onChange={showPage} />
        </div>
      )}
      <div className="folders-actions">
        {onDelete && <button type="button" className="ib" aria-label="حذف پوشه" disabled={busy} onClick={onDelete}><Icon name="trash" size="s" /></button>}
        <button className="btn btn-p sp" type="submit" disabled={disabled}>
          {busy ? 'در حال ذخیره…' : <><Icon name="check" size="s" />{addOnly ? 'افزودن به پوشه' : 'ذخیره پوشه'}</>}
        </button>
      </div>
    </form>
  );
}

export function FolderCollection({ listings, folders, onOpen, onEdit }: {
  listings: Listing[];
  folders: ListingFolder[];
  onOpen: (id: string) => void;
  onEdit: (folder: ListingFolder) => void;
}) {
  const [query, setQuery] = useState('');
  const { entries, unassigned } = useMemo(() => listingFolderOptions(listings, folders), [listings, folders]);
  const canSearch = folders.length > 6;
  const search = canSearch ? normalizeForSearch(query).trim() : '';
  const matches = entries.filter(({ folder }) => normalizeForSearch(folder.name).includes(search));
  return (
    <div className="folder-library">
      <div className="folder-tools">
        <span className="rw sm mute"><Icon name="lock" size="s" />پوشه‌ها فقط برای شما قابل مشاهده‌اند.</span>
        {canSearch && <input className="fld" type="search" aria-label="جستجو در پوشه‌ها" placeholder="جستجو در پوشه‌ها" value={query} onChange={e => setQuery(e.target.value)} />}
      </div>
      {matches.length > 0 ? (
        <div className="folder-grid">
          {matches.map(({ folder, count }) => (
            <article key={folder.id} className="folder-tile">
              <button className="folder-open" onClick={() => onOpen(folder.id)}>
                <FolderImage color={folder.color} />
                <span className="folder-name sb">{folder.name}</span>
                <span className="folder-size mute">{toFaDigits(count)} فایل</span>
              </button>
              <button className="ib ghost folder-edit" aria-label={`ویرایش پوشه ${folder.name}`} onClick={() => onEdit(folder)}>
                <Icon name="edit" size="s" />
              </button>
            </article>
          ))}
        </div>
      ) : search ? (
        <p className="folders-note mute" role="status">پوشه‌ای با این نام پیدا نشد.</p>
      ) : (
        <div className="folder-empty">
          <FolderImage />
          <h2 className="t2">هنوز پوشه‌ای نساخته‌اید</h2>
          <p className="mute sm">با «پوشه جدید» فایل‌های مرتبط را کنار هم بگذارید. هر فایل می‌تواند در چند پوشه باشد.</p>
        </div>
      )}
      {!search && unassigned.count > 0 && (
        <button className="folder-unfiled rw" onClick={() => onOpen(unassigned.id)}>
          <Icon name="files" />
          <span className="sp sb">{unassigned.name}</span>
          <span className="mute sm">{toFaDigits(unassigned.count)} فایل</span>
          <Icon name="chl" size="s" />
        </button>
      )}
    </div>
  );
}
