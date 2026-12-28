import { PageSkeleton } from '../../../src/Skeleton';
import { useMemo, useRef, useState } from 'react';
import { Image, Pressable, View, type ScrollViewInstance } from 'react-native';
import { router } from 'expo-router';
import { filesPerPage, dealLabel, toFaDigits, type DealType, type KelidStore, type Listing } from '@kelid/core';
import { useQuery } from '../../../src/data';
import { Screen } from '../../../src/Screen';
import { FileCards, FileRow, ListingViewSwitch } from '../../../src/ListingCard';
import { FilePages } from '../../../src/FilePages';
import { PillSelect } from '../../../src/select';
import { Button, Icon, T } from '../../../src/ui';
import { dealColor, setPrefs, useColors, usePrefs } from '../../../src/theme';
import emptyFiles from '../../../../../packages/ui/src/art/empty-files-640.webp';

type DealFilter = 'all' | DealType;
type Scope = 'public' | 'private';
const listAll = (s: KelidStore) => s.listListings();
const inScope = (l: Listing, s: Scope) => (s === 'private') === !!l.private;

/** فایل‌ها (FilesPage وب روی گوشی): دو دکمهٔ کشویی معامله و دسترسی، کلید نما، و فهرست یا کارت‌ها. */
export default function Files() {
  const c = useColors();
  const all = useQuery('files', listAll);
  const [deal, setDeal] = useState<DealFilter>('all');
  const [scope, setScope] = useState<Scope>('public');
  const { filesView: view = 'cards' } = usePrefs();
  const [page, setPage] = useState(1);
  const scroll = useRef<ScrollViewInstance>(null);
  const scoped = useMemo(() => (all ?? []).filter((l) => inScope(l, scope)), [all, scope]);
  const list = useMemo(() => (deal === 'all' ? scoped : scoped.filter((l) => l.deal === deal)), [scoped, deal]);
  const pages = Math.max(1, Math.ceil(list.length / filesPerPage));
  // حذف یا همگام‌سازی ممکن است آخرین صفحه را خالی کند.
  if (page > pages && all) setPage(pages);
  const start = (page - 1) * filesPerPage;
  const visible = list.slice(start, start + filesPerPage);
  const changePage = (n: number) => {
    if (n === page) return;
    setPage(n);
    scroll.current?.scrollTo({ y: 0, animated: true });
  };
  const changeDeal = (value: DealFilter) => {
    if (value !== deal) setPage(1);
    setDeal(value);
  };
  const changeScope = (value: Scope) => {
    if (value !== scope) setPage(1);
    setScope(value);
  };
  const count = (d: DealFilter) => toFaDigits(scoped.filter((l) => d === 'all' || l.deal === d).length);
  const scopeCount = (s: Scope) => toFaDigits((all ?? []).filter((l) => inScope(l, s)).length);

  if (!all) return <PageSkeleton kind="files" />;
  return (
    <Screen
      scrollRef={scroll}
      title="فایل‌ها"
      sub={`${toFaDigits(list.length)} فایل`}
      flush
      gap={0}
      action={<ListingViewSwitch value={view} onChange={(filesView) => setPrefs({ filesView })} />}
    >
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 16,
          paddingBottom: 12,
          borderBottomWidth: 1,
          borderBottomColor: c.line,
        }}
      >
        <PillSelect<DealFilter>
          label="نوع معامله"
          value={deal}
          onChange={changeDeal}
          on={deal !== 'all'}
          options={(['all', 'sale', 'rent', 'full'] as DealFilter[]).map((d) => ({
            value: d,
            label: d === 'all' ? 'همه معامله‌ها' : dealLabel[d],
            hint: `${count(d)} فایل`,
            lead: d === 'all' ? undefined : <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: dealColor(c, d) }} />,
          }))}
        />
        <PillSelect<Scope>
          label="دسترسی فایل"
          value={scope}
          onChange={changeScope}
          on={scope !== 'public'}
          icon={<Icon name={scope === 'public' ? 'users' : 'lock'} size={16} color={scope === 'public' ? c.ink : c.priText} />}
          options={(['public', 'private'] as Scope[]).map((s) => ({
            value: s,
            label: s === 'public' ? 'عمومی' : 'خصوصی',
            hint: `${scopeCount(s)} فایل${s === 'public' ? ' · همکاران هم می‌بینند' : ' · فقط خودتان می‌بینید'}`,
            lead: <Icon name={s === 'public' ? 'users' : 'lock'} size={16} color={c.mute} />,
          }))}
        />
        <Pressable accessibilityLabel="پوشه‌ها" accessibilityRole="link" onPress={() => router.push('/folders')}
          style={{ marginStart: 'auto', padding: 8, minWidth: 40, alignItems: 'center' }}>
          <Icon name="folder" color={c.priText} />
        </Pressable>
      </View>

      {all.length === 0 && (
        <View style={{ paddingVertical: 64, paddingHorizontal: 16, alignItems: 'center', gap: 6 }}>
          <Image source={emptyFiles} style={{ width: 200, height: 200, borderRadius: 18, marginBottom: 12 }} />
          <T w="bold" size={17}>
            هنوز فایلی ثبت نشده
          </T>
          <T size={14} color={c.mute} style={{ textAlign: 'center' }}>
            هر ملکی که برای فروش، اجاره یا رهن کامل می‌گیرید اینجا ثبت کنید تا پلاک خودش را بگیرد.
          </T>
          <View style={{ marginTop: 10 }}>
            <Button title="ثبت اولین فایل" onPress={() => router.push('/add')} />
          </View>
        </View>
      )}
      {all.length > 0 && scoped.length === 0 && (
        <View style={{ paddingVertical: 64, paddingHorizontal: 16, alignItems: 'center', gap: 6 }}>
          <T w="bold" size={17}>
            {scope === 'private' ? 'فایل خصوصی ندارید' : 'فایل عمومی ندارید'}
          </T>
          <T size={14} color={c.mute} style={{ textAlign: 'center' }}>
            {scope === 'private' ? 'فایلی که موقع ثبت «خصوصی» شود فقط برای خودتان اینجا می‌آید.' : 'فایل‌های عمومی را همه همکاران دفتر می‌بینند.'}
          </T>
          <View style={{ marginTop: 10 }}>
            <Button
              kind="ghost"
              title={scope === 'private' ? 'فایل‌های عمومی' : 'فایل‌های خصوصی'}
              onPress={() => changeScope(scope === 'private' ? 'public' : 'private')}
            />
          </View>
        </View>
      )}
      {list.length === 0 && deal !== 'all' && scoped.length > 0 && (
        <View style={{ paddingVertical: 64, paddingHorizontal: 16, alignItems: 'center', gap: 6 }}>
          <T w="bold" size={17}>
            فایل {dealLabel[deal]} ندارید
          </T>
          <View style={{ marginTop: 10 }}>
            <Button kind="ghost" title="نمایش همه فایل‌ها" onPress={() => changeDeal('all')} />
          </View>
        </View>
      )}

      {view === 'list' && list.length > 0 && (
        <View style={{ paddingTop: 8, paddingHorizontal: 16, paddingBottom: 24 }}>
          {visible.map((l, i) => (
            <FileRow key={l.id} l={l} first={i === 0} />
          ))}
        </View>
      )}
      {view !== 'list' && list.length > 0 && <FileCards listings={visible} compact={view === 'grid'} />}
      <FilePages count={list.length} page={page} changePage={changePage} />
    </Screen>
  );
}
