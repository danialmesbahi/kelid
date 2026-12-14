import { useState } from 'react';
import { Image, View } from 'react-native';
import { router } from 'expo-router';
import { dealLabel, toFaDigits, type DealType, type KelidStore, type Listing } from '@kelid/core';
import { useQuery } from '../../src/data';
import { Screen } from '../../src/Screen';
import { FileCard, FileRow } from '../../src/ListingCard';
import { IconSwitch, PillSelect } from '../../src/select';
import { Button, Icon, T } from '../../src/ui';
import { dealColor, useColors } from '../../src/theme';
import emptyFiles from '../../../../packages/ui/src/art/empty-files-640.webp';

type DealFilter = 'all' | DealType;
type Scope = 'public' | 'private';
type ViewMode = 'list' | 'cards';
const listAll = (s: KelidStore) => s.listListings();
const inScope = (l: Listing, s: Scope) => (s === 'private') === !!l.private;

/** فایل‌ها (FilesPage وب روی گوشی): دو دکمهٔ کشویی معامله و دسترسی، کلید نما، و فهرست یا کارت‌ها. */
export default function Files() {
  const c = useColors();
  const all = useQuery('files', listAll);
  const [deal, setDeal] = useState<DealFilter>('all');
  const [scope, setScope] = useState<Scope>('public');
  const [view, setView] = useState<ViewMode>('list');
  const scoped = (all ?? []).filter((l) => inScope(l, scope));
  const list = scoped.filter((l) => deal === 'all' || l.deal === deal);
  const count = (d: DealFilter) => toFaDigits(scoped.filter((l) => d === 'all' || l.deal === d).length);
  const scopeCount = (s: Scope) => toFaDigits((all ?? []).filter((l) => inScope(l, s)).length);

  return (
    <Screen title="فایل‌ها" sub={`${toFaDigits(list.length)} فایل`} flush gap={0}>
      <View
        style={{
          flexDirection: 'row',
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
          onChange={setDeal}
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
          onChange={setScope}
          on={scope !== 'public'}
          icon={<Icon name={scope === 'public' ? 'users' : 'lock'} size={16} color={scope === 'public' ? c.ink : c.priText} />}
          options={(['public', 'private'] as Scope[]).map((s) => ({
            value: s,
            label: s === 'public' ? 'عمومی' : 'خصوصی',
            hint: `${scopeCount(s)} فایل${s === 'public' ? ' · همکاران هم می‌بینند' : ' · فقط خودتان می‌بینید'}`,
            lead: <Icon name={s === 'public' ? 'users' : 'lock'} size={16} color={c.mute} />,
          }))}
        />
        <View style={{ flex: 1 }} />
        <IconSwitch<ViewMode>
          value={view}
          onChange={setView}
          options={[
            { value: 'list', icon: 'list', label: 'فهرست' },
            { value: 'cards', icon: 'grid', label: 'کارت' },
          ]}
        />
      </View>

      {all && all.length === 0 && (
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
      {all && all.length > 0 && scoped.length === 0 && (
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
              onPress={() => setScope(scope === 'private' ? 'public' : 'private')}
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
            <Button kind="ghost" title="نمایش همه فایل‌ها" onPress={() => setDeal('all')} />
          </View>
        </View>
      )}

      {view === 'list' && list.length > 0 && (
        <View style={{ paddingTop: 8, paddingHorizontal: 16, paddingBottom: 24 }}>
          {list.map((l, i) => (
            <FileRow key={l.id} l={l} first={i === 0} />
          ))}
        </View>
      )}
      {view === 'cards' && list.length > 0 && (
        <View style={{ padding: 24, paddingTop: 22, gap: 20 }}>
          {list.map((l) => (
            <FileCard key={l.id} l={l} />
          ))}
        </View>
      )}
    </Screen>
  );
}
