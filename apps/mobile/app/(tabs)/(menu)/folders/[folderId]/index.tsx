import { useRef, useState } from 'react';
import { Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import {
  dealLabel, defaultListingTitle, filterFolder, headlinePrice, initialFolderFilter, listingPlace, listingsInFolder, listingTitle,
  secondaryPrice, toFaDigits, unfiled, type FolderFilter, type Listing,
} from '@kelid/core';
import { useQuery } from '../../../../../src/data';
import { Thumb } from '../../../../../src/DealCard';
import { FilePages } from '../../../../../src/FilePages';
import { Field } from '../../../../../src/form';
import { statusLabel } from '../../../../../src/ListingCard';
import { FolderImage, ListingFolders, useMyFolders } from '../../../../../src/ListingFolders';
import { Tap } from '../../../../../src/motion';
import { PillSelect } from '../../../../../src/select';
import { PageSkeleton } from '../../../../../src/Skeleton';
import { useColors } from '../../../../../src/theme';
import { Button, Icon, Plaque, T } from '../../../../../src/ui';

const row = { flexDirection: 'row', alignItems: 'center', gap: 8 } as const;

export default function FolderContents() {
  const { folderId } = useLocalSearchParams<{ folderId: string }>();
  const c = useColors();
  const scroll = useRef<ScrollViewInstance>(null);
  const folders = useMyFolders();
  const listings = useQuery('files', s => s.listListings());
  const [editor, setEditor] = useState<'edit' | 'add'>();
  const [filter, setFilter] = useState(initialFolderFilter);
  if (!folders || !listings) return <PageSkeleton kind="folderContents" />;
  const folder = folders.find(f => f.id === folderId);
  if (!folder && folderId !== unfiled) return <Redirect href="/folders" />;
  const members = listingsInFolder(listings, folders, folderId);
  const { count, privateCount, publicCount, deals, scope, visible, page } = filterFolder(members, filter);
  const update = (change: Partial<FolderFilter>) => setFilter(prev => ({ ...prev, page: 1, ...change }));

  return (
    <ScrollView ref={scroll} automaticallyAdjustKeyboardInsets contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 14 }}>
      <View style={[row, { justifyContent: 'space-between' }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="بازگشت به پوشه‌ها"
          style={[row, { minHeight: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: c.sunk }]}
          onPress={() => router.dismissTo('/folders')}>
          <Icon name="back" size={17} color={c.priText} />
          <T w="semibold">پوشه‌ها</T>
        </Pressable>
        {folder && <Pressable accessibilityRole="button" accessibilityLabel={'ویرایش پوشه ' + folder.name} onPress={() => setEditor('edit')}
          style={[row, { minHeight: 44, paddingHorizontal: 6 }]}>
          <Icon name="edit" size={16} color={c.priText} />
          <T w="semibold" color={c.priText}>ویرایش پوشه</T>
        </Pressable>}
      </View>
      <View style={row}>
        <FolderImage color={folder?.color} width={84} />
        <View style={{ flex: 1 }}>
          <T accessibilityRole="header" w="bold" size={22}>{folder?.name ?? 'بدون پوشه'}</T>
          <T size={14} color={c.mute}>{toFaDigits(members.length)} فایل{privateCount > 0 && publicCount > 0 && ` · ${toFaDigits(privateCount)} خصوصی`}</T>
        </View>
      </View>
      {folder && <Button title="افزودن فایل به پوشه" icon="plus" onPress={() => setEditor('add')} />}
      {editor && folder && <ListingFolders listings={listings} folders={folders} initialFolder={folder}
        addOnly={editor === 'add'} onClose={() => setEditor(undefined)} />}
      {members.length > 0 && <>
        <Field label="جستجو در این پوشه" hint="عنوان، پلاک یا محله" value={filter.query} onChange={query => update({ query })} />
        {(deals.length > 1 || filter.deal !== 'all' || !!(privateCount && publicCount)) &&
          <View style={[row, { flexWrap: 'wrap' }]}>
            {(deals.length > 1 || filter.deal !== 'all') &&
              <PillSelect<FolderFilter['deal']> label="نوع معامله" value={filter.deal} on={filter.deal !== 'all'}
                onChange={deal => update({ deal })}
                options={[{ value: 'all', label: 'همه معامله‌ها' }, ...deals.map(d => ({ value: d, label: dealLabel[d] }))]} />}
            {publicCount > 0 && privateCount > 0 &&
              <PillSelect<FolderFilter['scope']> label="دسترسی فایل" value={scope} on={scope === 'private'}
                onChange={next => update({ scope: next, deal: 'all' })}
                icon={<Icon name={scope === 'private' ? 'lock' : 'users'} size={16} />}
                options={[
                  { value: 'public', label: 'عمومی', hint: toFaDigits(publicCount) + ' فایل' },
                  { value: 'private', label: 'خصوصی', hint: toFaDigits(privateCount) + ' فایل' },
                ]} />}
          </View>}
      </>}
      {visible.map(l => <FolderItem key={l.id} listing={l} folderId={folderId} />)}
      {!visible.length && <View style={{ alignItems: 'center', paddingVertical: 32, gap: 12 }}>
        <T w="bold">{members.length ? 'فایلی با این مشخصات پیدا نشد.' : folder ? 'این پوشه خالی است' : 'همه فایل‌ها در پوشه هستند'}</T>
        {!!members.length && <Button title="پاک کردن فیلترها" kind="ghost" onPress={() => update({ query: '', deal: 'all' })} />}
      </View>}
      <FilePages page={page} count={count} changePage={n => {
        if (page === n) return;
        update({ page: n });
        scroll.current?.scrollTo({ y: 0, animated: true });
      }} />
    </ScrollView>
  );
}

function FolderItem({ listing: l, folderId }: { listing: Listing; folderId: string }) {
  const c = useColors();
  const place = listingPlace(l);
  return (
    <Tap accessibilityRole="link" onPress={() => router.push(`/folders/${folderId}/${l.id}`)} pressedScale={0.985}
      style={[row, { borderRadius: 18, borderWidth: 1, borderColor: c.line, backgroundColor: c.paper2, padding: 10 }]}>
      <Thumb l={l} size={84} radius={12} />
      <View style={{ flex: 1, gap: 4 }}>
        <View style={[row, { flexWrap: 'wrap' }]}>
          <Plaque value={l.plaque} deal={l.deal} small />
          <T size={13}>{dealLabel[l.deal]}</T>
          {l.private && <Icon name="lock" size={15} color={c.mute} />}
          {!!statusLabel[l.status] && <T size={12} color={c.mute}>{statusLabel[l.status]}</T>}
        </View>
        <T w="bold" size={16} numberOfLines={2}>{listingTitle(l)}</T>
        {!!l.title && <T size={13} color={c.ink2} numberOfLines={1}>{defaultListingTitle(l)}</T>}
        {!!place && <View style={[row, { gap: 4 }]}>
          <Icon name="pin" size={15} color={c.mute} />
          <T style={{ flex: 1 }} numberOfLines={1} color={c.mute} size={13}>{place}</T>
        </View>}
        <View style={[row, { flexWrap: 'wrap', rowGap: 0 }]}>
          <T w="bold" color={c.priText} size={14}>{headlinePrice(l)}{l.deal === 'sale' && ' تومان'}</T>
          {l.deal === 'rent' && <T w="bold" color={c.priText} size={14}>{secondaryPrice(l)}</T>}
        </View>
      </View>
      <Icon name="chl" color={c.mute} size={16} />
    </Tap>
  );
}
