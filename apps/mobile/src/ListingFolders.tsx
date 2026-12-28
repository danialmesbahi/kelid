import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Keyboard, Pressable, TextInput, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, FeColorMatrix, FeComposite, Filter, Image } from 'react-native-svg';
import folderImage from '../../../packages/ui/src/art/folders/property-folder.webp';
import { defaultFolderColor, folderTint, folderColors, folderCheckColor } from '@kelid/ui/folderArt';
import {
  dealLabel, defaultListingTitle, folderAddOptions, folderFilePage, folderPageFromText, formatPlaque, isFolderColor, listingFolderOptions, listingPlace, listingTitle, maxFolderName, maxFolderSize, newId,
  normalizeForSearch, searchText, toFaDigits, type Listing, type ListingFolder,
} from '@kelid/core';
import { runAction } from './actions';
import { useAuth } from './auth/AuthContext';
import { useQuery, useStore } from './data';
import { Thumb } from './DealCard';
import { FilePageStrip } from './FilePages';
import { Field } from './form';
import { CheckIndicator, useReducedMotion } from './motion';
import { Sheet } from './shell';
import { font, useColors } from './theme';
import { useFieldFocus } from './useFieldFocus';
import { Button, Icon, Plaque, T } from './ui';

export function useMyFolders() {
  const me = useAuth().session?.user.id;
  const all = useQuery('folders', (s) => s.listFolders());
  return useMemo(() => all?.filter((f) => f.createdBy === me), [all, me]);
}

type Props = {
  listings: Listing[];
  folders: ListingFolder[];
  initialFolder?: ListingFolder;
  addOnly?: boolean;
  file?: Listing;
  onDeleted?: () => void;
  onClose: () => void;
};

export function ListingFolders({ listings: all, folders, initialFolder, addOnly = false, file, onDeleted, onClose }: Props) {
  const c = useColors();
  const me = useAuth().session?.user.id;
  const store = useStore();
  const additions = useMemo(() => addOnly && initialFolder ? folderAddOptions(all, initialFolder) : null, [addOnly, all, initialFolder]);
  const listings = additions?.available ?? all;
  const [draft, setDraft] = useState(() => addOnly && initialFolder ? { ...initialFolder, listingIds: [] } : initialFolder);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [requestedPage, setPage] = useState(1);
  const [missingName, setMissingName] = useState(false);
  const { field, focus, scrollRef } = useFieldFocus<'name'>();
  const searchTop = useRef(0);
  const reduced = useReducedMotion();
  const [error, setError] = useState('');
  const selected = useMemo(() => new Set(draft?.listingIds), [draft?.listingIds]);
  const count = additions ? listings.reduce((n, l) => n + Number(selected.has(l.id)), 0) : selected.size;
  const selecting = !!draft && !file && !removing && listings.length > 0;
  const matches = useMemo(() => {
    if (!selecting) return [];
    const term = normalizeForSearch(search).trim();
    return term ? listings.filter((l) => searchText(l).includes(term)) : listings;
  }, [search, listings, selecting]);
  const { page, pages, visible } = folderFilePage(matches, requestedPage);
  const showPage = (next: number) => {
    setPage(next);
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: searchTop.current, animated: !reduced }));
  };
  const edit = (folder?: ListingFolder) => {
    setDraft(folder);
    setRemoving(false);
    setPage(1);
    setMissingName(false);
    setSearch('');
    setError('');
  };
  const save = async (folder: ListingFolder) => {
    if (busy) return;
    if (!removing && draft && !normalizeForSearch(folder.name)) {
      setMissingName(true);
      focus('name');
      return;
    }
    if (!removing && folder.listingIds.length > maxFolderSize) return setError('این پوشه پر است.');
    setBusy(true);
    const ok = await runAction(() => removing ? store.deleteFolder(folder.id) : store.saveFolder(folder), 'تغییرات پوشه ذخیره نشد');
    setBusy(false);
    if (ok) {
      if (removing) onDeleted?.();
      onClose();
    }
  };
  const existing = draft && folders.find((f) => f.id === draft.id);
  const name = draft?.name.trim() ?? '';
  const color = draft?.color?.toLowerCase() ?? defaultFolderColor;
  const normalizedName = normalizeForSearch(name);
  const duplicate = !!draft && !!normalizedName && folders.some((f) => f.id !== draft.id && normalizeForSearch(f.name) === normalizedName);
  const nameError = missingName ? 'نام پوشه را وارد کنید.' : duplicate ? 'این نام قبلاً استفاده شده.' : undefined;
  const row = { flexDirection: 'row', alignItems: 'center', minHeight: 52, gap: 8 } as const;
  const title = additions ? 'افزودن فایل به پوشه' : removing ? 'حذف پوشه' : existing ? 'ویرایش پوشه' : draft ? 'پوشه جدید' : 'پوشه‌های این فایل';
  // Keep search and paging pinned once the folder fields have scrolled away.
  return (
    <Sheet title={title} tall={selecting} scrollRef={scrollRef} stickyHeaderIndices={selecting ? [1] : undefined} onClose={() => {
      if (busy) return;
      if (removing) setRemoving(false);
      else if (draft && file) edit();
      else onClose();
    }} action={additions ? selecting && (
      <Button title="افزودن" disabled={busy || !count} onPress={() => void save(additions.withSelection(selected))} />
    ) : draft && !removing && (
      <Button title="ذخیره" disabled={busy || duplicate || (!!normalizedName && !isFolderColor(color))} onPress={() => void save({ ...draft, name, color })} />
    )}>
      <View style={{ padding: 16, gap: 8 }}>
        {!!error && <T color={c.warn}>{error}</T>}
        {additions ? (
          selecting ? <T w="semibold" numberOfLines={2}>{initialFolder?.name}</T>
            : <T color={c.mute}>{all.length ? 'همهٔ فایل‌ها در این پوشه هستند.' : 'هنوز فایلی ثبت نکرده‌اید.'}</T>
        ) : removing && draft ? (
          <>
            <T>پوشه «{existing?.name}» حذف شود؟ فایل‌های داخل آن باقی می‌مانند.</T>
            <Button title="حذف پوشه" disabled={busy} onPress={() => void save(draft)} />
            <Button title="انصراف" kind="ghost" disabled={busy} onPress={() => setRemoving(false)} />
          </>
        ) : draft ? (
          <>
            <FolderPalette color={color} onChange={value => setDraft({ ...draft, color: value })}>
              <View style={row}>
                <Field label="نام پوشه" hint="مثلاً بازدیدهای هفته" req inputRef={field('name')} value={draft.name} error={nameError}
                  onChange={(value) => {
                    const next = value.slice(0, maxFolderName);
                    if (normalizeForSearch(next)) setMissingName(false);
                    setDraft({ ...draft, name: next });
                  }} />
                {existing && <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel="حذف پوشه" hitSlop={12} onPress={() => setRemoving(true)}><Icon name="trash" color={c.warn} /></Pressable>}
              </View>
            </FolderPalette>
            {!listings.length && <T size={13} color={c.mute}>بعداً هم می‌توانید فایل به این پوشه اضافه کنید.</T>}
          </>
        ) : file && (
          <>
            {!folders.length && <T style={{ textAlign: 'center' }} color={c.mute}>برای دسته‌بندی این ملک، اولین پوشه را بسازید.</T>}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 }}>
              {folders.map(folder => {
                const active = folder.listingIds.includes(file.id);
                return (
                  <Pressable key={folder.id} accessibilityRole="button" accessibilityState={{ selected: active }}
                    disabled={busy} style={({ pressed }) => ({
                      width: folders.length === 1 ? '100%' : '48%', alignItems: 'center', gap: 10,
                      paddingHorizontal: 10, paddingTop: 32, paddingBottom: 14, borderWidth: 1, borderRadius: 16,
                      borderColor: active ? c.pri : c.line, backgroundColor: active || pressed ? c.sel : c.paper2,
                    })}
                    onPress={() => {
                      const listingIds = active ? folder.listingIds.filter((id) => id !== file.id) : [...folder.listingIds, file.id];
                      void save({ ...folder, listingIds });
                    }}>
                    <FolderImage width={84} color={folder.color} />
                    <T w="semibold" style={{ textAlign: 'center' }}>{folder.name}</T>
                    <View style={{
                      position: 'absolute', top: 10, end: 10, width: 22, height: 22, borderRadius: 11,
                      alignItems: 'center', justifyContent: 'center', borderWidth: 1,
                      borderColor: active ? c.priText : c.line2, backgroundColor: active ? c.priText : c.paper,
                    }}>
                      <Icon name={active ? 'check' : 'plus'} size={16} thick color={active ? c.paper : c.mute} />
                    </View>
                  </Pressable>
                );
              })}
            </View>
            <Button title="پوشه جدید" kind={folders.length ? 'ghost' : 'pri'} icon="plus" disabled={busy}
              onPress={() => edit({ id: newId(), name: '', listingIds: [file.id], createdBy: me })} />
          </>
        )}
      </View>
      {selecting && (
        <View onLayout={e => { searchTop.current = e.nativeEvent.layout.y; }}
          style={{ paddingHorizontal: 16, paddingVertical: 8, gap: 6, backgroundColor: c.paper }}>
          <View style={row}>
            <Field label={'انتخاب فایل‌ها · ' + toFaDigits(count)} hint="عنوان، پلاک یا محله" value={search}
              onChange={(q) => { setSearch(q); showPage(1); }} />
          </View>
          {pages > 1 && <FolderPager key={search} page={page} pages={pages} onChange={showPage} />}
        </View>
      )}
      {selecting && draft && <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 8 }}>
        {visible.map(l => {
          const checked = selected.has(l.id);
          const title = listingTitle(l);
          const place = listingPlace(l);
          return (
            <Pressable key={l.id} accessibilityRole="checkbox" accessibilityState={{ checked }} disabled={busy}
              accessibilityLabel={[`پلاک ${formatPlaque(l.plaque)}`, title, dealLabel[l.deal], place, l.private && 'خصوصی'].filter(Boolean).join('، ')}
              style={({ pressed }) => [row, {
                borderWidth: 1, borderRadius: 16, padding: 9, paddingEnd: 14, gap: 10,
                borderColor: checked ? c.pri : c.line, backgroundColor: checked || pressed ? c.sel : c.paper2,
              }]}
              onPress={() => {
                const next = new Set(selected);
                if (checked) next.delete(l.id);
                else next.add(l.id);
                setDraft({ ...draft, listingIds: [...next] });
                setError('');
              }}>
              <Thumb l={l} size={56} radius={11} />
              <View style={{ flex: 1, gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <T w="semibold" numberOfLines={2} style={{ flexShrink: 1 }}>{title}</T>
                  <Plaque value={l.plaque} deal={l.deal} small />
                </View>
                {!!l.title && <T size={13} color={c.ink2} numberOfLines={1}>{defaultListingTitle(l)}</T>}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {l.private && <Icon name="lock" size={15} color={c.mute} />}
                  <T numberOfLines={1} style={{ flex: 1 }} color={c.mute} size={13}>
                    {dealLabel[l.deal]}{place && ' · ' + place}
                  </T>
                </View>
              </View>
              <CheckIndicator checked={checked} size={22} />
            </Pressable>
          );
        })}
        {matches.length === 0 && <T color={c.mute}>فایلی پیدا نشد.</T>}
      </View>}
    </Sheet>
  );
}

function FolderPager({ page, pages, onChange }: { page: number; pages: number; onChange: (page: number) => void }) {
  const c = useColors();
  const [entry, setEntry] = useState<string | null>(null);
  const go = (next: number) => {
    Keyboard.dismiss();
    setEntry(null);
    onChange(next);
  };
  if (entry === null) {
    return <FilePageStrip page={page} pages={pages} changePage={go} onJump={() => setEntry(toFaDigits(page))} />;
  }
  const target = folderPageFromText(entry, pages);
  const invalid = !!entry && !target;
  const button = { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <View style={{ alignSelf: 'center', width: '100%', maxWidth: 334 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <T size={14} color={c.mute} numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1 }}>صفحه</T>
        <TextInput accessibilityLabel="شماره صفحه" keyboardType="number-pad" returnKeyType="go" autoFocus selectTextOnFocus
          value={toFaDigits(entry)} onChangeText={setEntry} onSubmitEditing={() => target && go(target)}
          style={{ width: 60, height: 44, padding: 0, borderRadius: 12, fontSize: 16, textAlign: 'center', fontFamily: font.bold,
            backgroundColor: c.sunk, color: c.ink, borderWidth: 1, borderColor: invalid ? c.bad : c.priText }} />
        <T size={14} color={c.mute} numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1 }}>از {toFaDigits(pages)}</T>
        <Pressable accessibilityRole="button" accessibilityLabel="رفتن به صفحه" disabled={!target}
          onPress={() => target && go(target)} style={[button, { borderRadius: 12, backgroundColor: c.pri, opacity: target ? 1 : 0.5 }]}>
          <T w="bold" color={c.priInk} size={14}>برو</T>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="انصراف" onPress={() => setEntry(null)} style={button}>
          <Icon name="x" color={c.mute} />
        </Pressable>
      </View>
      {invalid && <T color={c.bad} size={13} accessibilityRole="alert">شماره صفحه باید بین ۱ و {toFaDigits(pages)} باشد.</T>}
    </View>
  );
}

export function FolderImage({ color, width }: { color?: string; width: number }) {
  return (
    <Svg width={width} height={width * 0.8} viewBox="0 0 200 160">
      <Defs>
        <Filter id="cover">
          <FeColorMatrix type="matrix" values={folderTint(color)} />
          <FeComposite in2="SourceGraphic" operator="atop" />
        </Filter>
      </Defs>
      <Image href={folderImage} width={200} height={160} filter="url(#cover)" />
    </Svg>
  );
}

function FolderPalette({ color, onChange, children }: {
  color: string; onChange: (value: string) => void; children: ReactNode;
}) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const narrow = width < 360;
  const size = narrow ? 72 : Math.min(112, Math.round((width - 32) * 0.27));
  const custom = !folderColors.some(option => option.value === color);
  const tint = isFolderColor(color) ? color : defaultFolderColor;
  const swatches = (
    <View style={{ flexDirection: 'row', maxWidth: 308, width: '100%' }}>
      {[...folderColors, { name: 'رنگ دلخواه', value: '' }].map(option => {
        const active = option.value ? option.value === color : custom;
        const fill = option.value || (custom && isFolderColor(color) ? color : '');
        return (
          <Pressable key={option.name} accessibilityRole="button" accessibilityLabel={option.name} accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value || (custom ? color : ''))}
            style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{
              width: active ? 26 : 23, height: active ? 26 : 23, borderRadius: 8,
              alignItems: 'center', justifyContent: 'center', backgroundColor: fill || c.paper,
              borderWidth: fill ? 0 : 1.5, borderColor: active ? c.priText : c.line2,
            }}>
              {fill ? active && <Icon name="check" size={16} thick color={folderCheckColor(fill)} />
                : <Icon name="plus" size={16} thick color={c.priText} />}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: narrow ? 12 : 16 }}>
        <View style={{
          width: size, height: size, borderRadius: size * 0.24, backgroundColor: tint + '1c',
          alignItems: 'center', justifyContent: 'center',
        }}>
          <FolderImage color={tint} width={size * 0.9} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          {children}
          {!narrow && swatches}
        </View>
      </View>
      {narrow && swatches}
      {custom && <View style={{ flexDirection: 'row' }}>
        <Field label="کد رنگ دلخواه" hint="#45ab96" value={color}
          onChange={value => {
            const hex = value.replace(/[^a-fA-F0-9]/g, '').slice(0, 6);
            onChange(hex ? '#' + hex.toLowerCase() : '');
          }} />
      </View>}
    </View>
  );
}

export function FolderCollection({ listings, folders, onOpen, onEdit }: {
  listings: Listing[];
  folders: ListingFolder[];
  onOpen: (id: string) => void;
  onEdit: (folder: ListingFolder) => void;
}) {
  const c = useColors();
  const [query, setQuery] = useState('');
  const [width, setWidth] = useState(0);
  const { entries, unassigned } = useMemo(() => listingFolderOptions(listings, folders), [listings, folders]);
  const canSearch = folders.length > 6;
  const search = canSearch ? normalizeForSearch(query).trim() : '';
  const matches = entries.filter(({ folder }) => normalizeForSearch(folder.name).includes(search));
  const columns = width >= 750 ? 3 : width < 316 || (matches.length === 1 && width <= 448) ? 1 : 2;
  const cardWidth = Math.floor((width - (columns - 1) * 12) / columns);
  const imageWidth = width ? Math.min(156, Math.floor((cardWidth - 22) * 0.82)) : 120;
  const row = { flexDirection: 'row', gap: 8, alignItems: 'center' } as const;
  return (
    <View style={{ padding: 16, gap: 16 }}>
      <View style={row}>
        <Icon name="lock" size={16} color={c.mute} />
        <T size={13} color={c.mute} style={{ flex: 1 }}>پوشه‌ها فقط برای شما قابل مشاهده‌اند.</T>
      </View>
      {canSearch && <View style={row}><Field label="جستجو در پوشه‌ها" value={query} onChange={setQuery} /></View>}
      {matches.length ? (
        <View onLayout={e => setWidth(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {matches.map(({ folder, count }) => (
            <View key={folder.id} style={{ width: width ? cardWidth : '100%',
              borderWidth: 1, borderColor: c.line, borderRadius: 20, backgroundColor: c.paper2 }}>
              <Pressable accessibilityRole="button" onPress={() => onOpen(folder.id)}
                style={{ flex: 1, alignItems: 'center', gap: 3, paddingHorizontal: 10, paddingTop: 36, paddingBottom: 16 }}>
                <FolderImage width={imageWidth} color={folder.color} />
                <T w="semibold" size={18} style={{ marginTop: 10, textAlign: 'center' }}>{folder.name}</T>
                <T w="medium" color={c.mute} size={14}>{toFaDigits(count)} فایل</T>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={'ویرایش پوشه ' + folder.name}
                onPress={() => onEdit(folder)} style={{ position: 'absolute', top: 4, end: 4, padding: 13 }}>
                <Icon name="edit" size={18} color={c.mute} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : search ? <T color={c.mute}>پوشه‌ای با این نام پیدا نشد.</T> : (
        <View style={{ alignItems: 'center', gap: 10, paddingVertical: 32 }}>
          <FolderImage width={112} />
          <T w="bold" size={17}>هنوز پوشه‌ای نساخته‌اید</T>
          <T color={c.mute} size={14} style={{ textAlign: 'center' }}>با «پوشه جدید» فایل‌های مرتبط را کنار هم بگذارید. هر فایل می‌تواند در چند پوشه باشد.</T>
        </View>
      )}
      {!search && unassigned.count > 0 && (
        <Pressable accessibilityRole="button" onPress={() => onOpen(unassigned.id)}
          style={[row, { padding: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: c.line2, borderRadius: 16 }]}>
          <Icon name="files" color={c.mute} />
          <T style={{ flex: 1 }} w="semibold">{unassigned.name}</T>
          <T color={c.mute} size={13}>{toFaDigits(unassigned.count)} فایل</T>
          <Icon name="chl" size={16} color={c.mute} />
        </Pressable>
      )}
    </View>
  );
}
