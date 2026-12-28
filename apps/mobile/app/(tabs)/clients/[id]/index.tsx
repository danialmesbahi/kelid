import { useFileOnly } from '../../../../src/auth/AuthContext';
import { PageSkeleton } from '../../../../src/Skeleton';
import { useCallback, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { showMessage } from '../../../../src/messages';
import { callPhone, runAction, sendSms } from '../../../../src/actions';
import { SafeAreaView } from 'react-native-screens/experimental';
import { router, useCanGoBack, useLocalSearchParams } from 'expo-router';
import { bestMatches, describeMatch, listingTitle, toFaDigits, type KelidStore, type Listing } from '@kelid/core';
import type { IconName } from '@kelid/ui/icons';
import { Reveal } from '../../../../src/motion';
import { useQuery, useStore } from '../../../../src/data';
import { areaText, budgetText, initial, needDeal, needSummary } from '../../../../src/people';
import { BackButton } from '../../../../src/shell';
import { useToast } from '../../../../src/Toast';
import { CheckBox, Empty, Icon, Plaque, T } from '../../../../src/ui';
import { useColors } from '../../../../src/theme';

/** پروفایل مشتری (نمای گوشیِ ClientsPage وب): سرِ پروفایل، «دنبال چه می‌گردد»، یادداشت و فایل‌های مناسب برای نمایش. */
export default function ClientDetail() {
  const c = useColors();
  const canBack = useCanGoBack();
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const toast = useToast();
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const load = useCallback(
    async (s: KelidStore) => {
      const [cl, listings] = await Promise.all([s.getClient(id), s.listListings()]);
      return { cl: cl ?? null, listings };
    },
    [id],
  );
  const basic = useFileOnly();
  const data = useQuery(`client-detail:${id}`, load);
  if (!data) return <PageSkeleton kind="profile" />;
  const cur = data.cl;
  if (!cur)
    return (
      <View style={{ flex: 1, backgroundColor: c.paper, padding: 16 }}>
        <Empty text="این مشتری پیدا نشد." />
      </View>
    );
  const matches = basic ? [] : bestMatches(data.listings, cur.need).slice(0, 5);
  const pickedIds = matches.filter((m) => picked[m.listing.id]).map((m) => m.listing.id);
  const remove = () =>
    showMessage(`${cur.name} حذف شود؟`, 'این مشتری از فهرست مشتری‌ها برداشته و بایگانی می‌شود.', [
      { text: 'نه', style: 'cancel' },
      {
        text: 'بله، حذف شود',
        style: 'destructive',
        onPress: async () => {
          if (!(await runAction(() => store.archiveClient(cur.id), 'مشتری بایگانی نشد'))) return;
          router.back();
          toast(`${cur.name} بایگانی شد`, { label: 'برگرداندن', run: () => store.restoreClient(cur.id) });
        },
      },
    ]);

  const showBar = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 16,
        marginTop: 4,
        backgroundColor: c.deep,
        ...(pickedIds.length ? { shadowColor: '#0C0D0C', shadowOpacity: 0.55, shadowRadius: 15, shadowOffset: { width: 0, height: 12 } } : null),
      }}
    >
      <T size={14} color={c.deepInk} style={{ flex: 1 }}>
        {pickedIds.length ? `${toFaDigits(pickedIds.length)} فایل برای نمایش به ${cur.name} آماده است` : 'فایل‌هایی را که می‌خواهید نشان دهید تیک بزنید'}
      </T>
      <Pressable
        onPress={() => router.push({ pathname: '/show', params: { ids: (pickedIds.length ? pickedIds : matches.map((m) => m.listing.id)).join(',') } })}
        accessibilityRole="button"
        style={({ pressed }) => ({
          height: 42,
          paddingHorizontal: 16,
          borderRadius: 12,
          backgroundColor: c.deepInk,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? 0.9 : 1,
        })}
      >
        <T w="semibold" color={c.deep}>
          {pickedIds.length ? `نمایش ${toFaDigits(pickedIds.length)} فایل` : 'نمایش همه'}
        </T>
      </Pressable>
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        style={{ flex: 1, backgroundColor: c.paper }}
        contentContainerStyle={{ paddingBottom: pickedIds.length ? 110 : 36 }}
      >
        <View style={{ paddingHorizontal: 30, paddingTop: 24, gap: 24 }}>
          {/* مثل پروندهٔ فایل: برگشت با ویرایش و حذف در یک ردیف؛ تماس و پیامک کنار نام می‌مانند */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {canBack && <BackButton to="/clients" />}
            <View style={{ flex: 1 }} />
            <IconBtn icon="trash" label={`حذف ${cur.name}`} onPress={remove} ghost />
            <Pressable
              onPress={() => router.push(`/clients/${cur.id}/edit`)}
              accessibilityRole="button"
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                height: 44,
                paddingHorizontal: 18,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: c.line2,
                backgroundColor: pressed ? c.sunk : c.paper,
              })}
            >
              <Icon name="edit" size={16} color={c.ink} />
              <T w="semibold">ویرایش</T>
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14 }}>
            <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' }}>
              <T w="bold" size={20} color={c.paper}>
                {initial(cur.name)}
              </T>
            </View>
            <View style={{ flexGrow: 1, flexBasis: 220, minWidth: 0 }}>
              <T w="bold" size={24} style={{ lineHeight: 35 }}>
                {cur.name}
              </T>
              <T size={14} color={c.mute}>
                {needSummary(cur)}
              </T>
            </View>
            {!!cur.phone && <IconBtn icon="phone" label={`تماس با ${cur.name}`} onPress={() => void callPhone(cur.phone)} />}
            {!!cur.phone && <IconBtn icon="msg" label={`پیامک به ${cur.name}`} onPress={() => void sendSms(cur.phone)} />}
            {/* بازدید کار خود مشتری است، کنار تماس و پیامک؛ نه سرِ فهرست فایل‌ها */}
            <Pressable
              onPress={() => router.push({ pathname: '/visit', params: { clientId: cur.id, ...(pickedIds[0] ? { listingId: pickedIds[0] } : {}) } })}
              accessibilityRole="button"
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                height: 44,
                paddingHorizontal: 14,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: c.line2,
                backgroundColor: pressed ? c.sunk : c.paper,
              })}
            >
              <Icon name="cal" size={16} color={c.ink} />
              <T w="semibold">ثبت بازدید</T>
            </Pressable>
          </View>

          <View style={{ gap: 10 }}>
            <T w="bold" size={15}>
              دنبال چه می‌گردد
            </T>
            <View style={{ borderWidth: 1, borderColor: c.line, borderRadius: 14, overflow: 'hidden', flexDirection: 'row', flexWrap: 'wrap' }}>
              <Fact label="معامله" value={needDeal[cur.need.deal]} />
              <Fact label="محله‌ها" value={cur.need.neighborhoods.join('، ') || 'فرقی ندارد'} small last />
              <Fact label="متراژ" value={areaText(cur)} top />
              <Fact label="بودجه" value={budgetText(cur)} small={!!cur.need.rentMax} top last />
            </View>
          </View>

          {!!cur.notes && (
            <View
              style={{ gap: 4, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 18, borderWidth: 1, borderColor: c.line, backgroundColor: c.paper2 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="lock" size={16} color={c.ink} />
                <T w="bold" size={15}>
                  یادداشت دفتر
                </T>
              </View>
              <T size={14} color={c.ink2} style={{ lineHeight: 27 }}>
                {cur.notes}
              </T>
            </View>
          )}

          {!basic && <View style={{ gap: 10 }}>
            <T w="bold" size={15}>
              فایل‌های مناسب
            </T>
            {matches.length === 0 && <T color={c.mute}>فعلاً فایلی با این نیاز جور نیست. با ثبت فایل تازه خبرتان می‌کنیم.</T>}
            {matches.map((m) => (
              <MatchRow
                key={m.listing.id}
                l={m.listing}
                score={m.score}
                text={`${m.listing.neighborhood ? `${m.listing.neighborhood} · ` : ''}${describeMatch(m)}`}
                on={!!picked[m.listing.id]}
                onChange={(v) => setPicked((p) => ({ ...p, [m.listing.id]: v }))}
              />
            ))}
            {matches.length > 0 && !pickedIds.length && showBar}
          </View>}
        </View>
      </ScrollView>
      {/* وقتی فایلی تیک خورده، «نمایش» پایین صفحه می‌چسبد تا دنبالش نگردند (cl-showbar.on وب) */}
      {pickedIds.length > 0 && (
        <SafeAreaView edges={{ bottom: true }} pointerEvents="box-none" style={{ position: 'absolute', left: 30, right: 30, bottom: 12 }}>
          <Reveal>{showBar}</Reveal>
        </SafeAreaView>
      )}
    </View>
  );
}

function IconBtn({ icon, label, onPress, ghost }: { icon: IconName; label: string; onPress: () => void; ghost?: boolean }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: ghost ? 'transparent' : c.line,
        backgroundColor: pressed ? c.sunk : ghost ? 'transparent' : c.paper,
        alignItems: 'center',
        justifyContent: 'center',
      })}
    >
      <Icon name={icon} size={20} color={c.ink} />
    </Pressable>
  );
}

/** یک خانهٔ جدول «facts» وب؛ روی گوشی دوتایی. */
function Fact({ label, value, small, top, last }: { label: string; value: ReactNode; small?: boolean; top?: boolean; last?: boolean }) {
  const c = useColors();
  return (
    <View style={{ width: '50%', paddingVertical: 12, paddingHorizontal: 16, borderLeftWidth: last ? 0 : 1, borderTopWidth: top ? 1 : 0, borderColor: c.line }}>
      <T size={13} color={c.mute}>
        {label}
      </T>
      <T w="semibold" size={small ? 15 : 17}>
        {value}
      </T>
    </View>
  );
}

function MatchRow({ l, score, text, on, onChange }: { l: Listing; score: number; text: string; on: boolean; onChange: (v: boolean) => void }) {
  const c = useColors();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        padding: 12,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: on ? c.selLine : c.line,
        backgroundColor: on ? c.sel : c.paper,
      }}
    >
      <CheckBox checked={on} label="افزودن به نمایش" onChange={onChange} />
      <Pressable onPress={() => router.push(`/files/${l.id}`)} accessibilityRole="link" style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Plaque value={l.plaque} deal={l.deal} small />
          <T w="semibold" style={{ flexShrink: 1 }}>
            {listingTitle(l)}
          </T>
        </View>
        <T size={12.5} color={c.mute}>
          {text}
        </T>
      </Pressable>
      <T size={20} w="light" color={c.priText}>
        {toFaDigits(score)}٪
      </T>
    </View>
  );
}
