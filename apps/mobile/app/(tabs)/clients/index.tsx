import { PageSkeleton } from '../../../src/Skeleton';
import { memo, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { NewClientIcon } from '../../../src/art';
import { toFaDigits, type Client, type KelidStore } from '@kelid/core';
import { useQuery } from '../../../src/data';
import { initial, needSummary } from '../../../src/people';
import { Screen } from '../../../src/Screen';
import { PillSelect } from '../../../src/select';
import { Button, Icon, T } from '../../../src/ui';
import { dealColor, useColors } from '../../../src/theme';
import emptyClients from '../../../../../packages/ui/src/art/empty-clients-640.webp';

type Kind = 'all' | 'buy' | 'rent';
type Scope = 'public' | 'private';
const listAll = (s: KelidStore) => s.listClients();
const inScope = (cl: Client, s: Scope) => (s === 'private') === !!cl.private;
const ofKind = (cl: Client, k: Kind) => k === 'all' || (k === 'buy' ? cl.need.deal === 'sale' : cl.need.deal !== 'sale');

/** مشتری‌ها (ClientsPage وب روی گوشی): عنوان، دو دکمهٔ کشویی و «+»، و فهرست ردیفی با دایرهٔ حرف اول. */
export default function Clients() {
  const c = useColors();
  const all = useQuery('clients', listAll);
  const [kind, setKind] = useState<Kind>('all');
  const [scope, setScope] = useState<Scope>('public');
  const scoped = (all ?? []).filter((cl) => inScope(cl, scope));
  const list = scoped.filter((cl) => ofKind(cl, kind));
  const waiting = (all ?? []).filter((cl) => cl.waitingForNews).length;

  if (!all) return <PageSkeleton kind="clients" />;
  return (
    <Screen title="مشتری‌ها" sub={`${toFaDigits(list.length)} مشتری${waiting > 0 ? ` · ${toFaDigits(waiting)} نفر منتظر خبر` : ''}`} flush gap={0}>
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
        <PillSelect<Kind>
          label="نوع درخواست"
          value={kind}
          onChange={setKind}
          on={kind !== 'all'}
          options={(['all', 'buy', 'rent'] as Kind[]).map((k) => ({
            value: k,
            label: k === 'all' ? 'همه درخواست‌ها' : k === 'buy' ? 'خرید' : 'اجاره و رهن',
            hint: `${toFaDigits(scoped.filter((cl) => ofKind(cl, k)).length)} مشتری`,
            lead:
              k === 'all' ? undefined : (
                <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: dealColor(c, k === 'buy' ? 'sale' : 'rent') }} />
              ),
          }))}
        />
        <PillSelect<Scope>
          label="دسترسی مشتری"
          value={scope}
          onChange={setScope}
          on={scope !== 'public'}
          icon={<Icon name={scope === 'public' ? 'users' : 'lock'} size={16} color={scope === 'public' ? c.ink : c.priText} />}
          options={(['public', 'private'] as Scope[]).map((s) => ({
            value: s,
            label: s === 'public' ? 'عمومی' : 'خصوصی',
            hint: `${toFaDigits((all ?? []).filter((cl) => inScope(cl, s)).length)} مشتری${s === 'public' ? ' · همکاران هم می‌بینند' : ' · فقط خودتان می‌بینید'}`,
            lead: <Icon name={s === 'public' ? 'users' : 'lock'} size={16} color={c.mute} />,
          }))}
        />
        <View style={{ flex: 1 }} />
        {/* «مشتری جدید» ته ردیف فیلترها؛ آیکون آدمک و «+» تا معلوم باشد چه می‌کند (fl-new وب) */}
        <Pressable
          onPress={() => router.push('/clients/new')}
          accessibilityRole="button"
          accessibilityLabel="مشتری جدید"
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            marginVertical: -4,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? c.sunk : 'transparent',
          })}
        >
          <NewClientIcon />
        </Pressable>
      </View>

      {all && all.length === 0 && (
        <View style={{ paddingVertical: 64, paddingHorizontal: 16, alignItems: 'center', gap: 6 }}>
          <Image source={emptyClients} style={{ width: 200, height: 200, borderRadius: 18, marginBottom: 12 }} />
          <T w="bold" size={17}>
            هنوز مشتری‌ای ثبت نشده
          </T>
          <T size={14} color={c.mute} style={{ textAlign: 'center' }}>
            نیاز هر خریدار یا مستأجر را ثبت کنید تا فایل‌های مناسب خودشان پیدا شوند.
          </T>
          <View style={{ marginTop: 10 }}>
            <Button title="ثبت اولین مشتری" onPress={() => router.push('/clients/new')} />
          </View>
        </View>
      )}
      {all && all.length > 0 && scoped.length === 0 && (
        <View style={{ paddingVertical: 64, paddingHorizontal: 16, alignItems: 'center', gap: 6 }}>
          <T w="bold" size={17}>
            {scope === 'private' ? 'مشتری خصوصی ندارید' : 'مشتری عمومی ندارید'}
          </T>
          <T size={14} color={c.mute} style={{ textAlign: 'center' }}>
            {scope === 'private' ? 'مشتری‌ای که موقع ثبت «خصوصی» شود فقط برای خودتان اینجا می‌آید.' : 'مشتری‌های عمومی را همه همکاران دفتر می‌بینند.'}
          </T>
          <View style={{ marginTop: 10 }}>
            <Button
              kind="ghost"
              title={scope === 'private' ? 'مشتری‌های عمومی' : 'مشتری‌های خصوصی'}
              onPress={() => setScope(scope === 'private' ? 'public' : 'private')}
            />
          </View>
        </View>
      )}
      {scoped.length > 0 && list.length === 0 && (
        <View style={{ paddingVertical: 64, paddingHorizontal: 16, alignItems: 'center', gap: 6 }}>
          <T w="bold" size={17}>
            {kind === 'buy' ? 'مشتری خرید ندارید' : 'مشتری اجاره ندارید'}
          </T>
          <View style={{ marginTop: 10 }}>
            <Button kind="ghost" title="نمایش همه مشتری‌ها" onPress={() => setKind('all')} />
          </View>
        </View>
      )}

      {list.length > 0 && (
        <View style={{ paddingHorizontal: 16, paddingBottom: 24 }}>
          {list.map((cl, i) => (
            <ClientRow key={cl.id} cl={cl} first={i === 0} />
          ))}
        </View>
      )}
    </Screen>
  );
}

const ClientRow = memo(function ClientRow({ cl, first }: { cl: Client; first: boolean }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => router.push(`/clients/${cl.id}`)}
      accessibilityRole="button"
      accessibilityLabel={cl.name}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        paddingVertical: 12,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: c.line,
        backgroundColor: pressed ? c.sunk : 'transparent',
      })}
    >
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.sunk, alignItems: 'center', justifyContent: 'center' }}>
        <T w="bold">{initial(cl.name)}</T>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T w="semibold" numberOfLines={1} style={{ lineHeight: 24 }}>
          {cl.name}
        </T>
        <T size={13} color={c.mute} numberOfLines={1} style={{ lineHeight: 19.5 }}>
          {needSummary(cl)}
        </T>
      </View>
      {cl.waitingForNews && <View accessibilityLabel="منتظر خبر" style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.brass }} />}
    </Pressable>
  );
});
