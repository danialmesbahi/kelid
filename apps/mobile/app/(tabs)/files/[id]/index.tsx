import { useFileOnly } from '../../../../src/auth/AuthContext';
import { featureIcon } from '@kelid/ui/icons';
import { PageSkeleton } from '../../../../src/Skeleton';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { showMessage } from '../../../../src/messages';
import { callPhone, runAction } from '../../../../src/actions';
import { router, useLocalSearchParams } from 'expo-router';
import {
  dealLabel,
  defaultListingTitle,
  headlinePrice,
  listingFacts,
  listingPlace,
  listingTitle,
  matchListing,
  secondaryPrice,
  toFaDigits,
  type KelidStore,
  type ListingStatus,
} from '@kelid/core';
import type { IconName } from '@kelid/ui/icons';
import { canSeeOwnerPhone, useAuth } from '../../../../src/auth/AuthContext';
import { BackButton } from '../../../../src/shell';
import { useQuery, useStore } from '../../../../src/data';
import { statusOptions } from '../../../../src/ListingForm';
import { initial } from '../../../../src/people';
import { ListingPhotos } from '../../../../src/photos';
import { useToast } from '../../../../src/Toast';
import { Empty, Icon, Plaque, Segmented, T } from '../../../../src/ui';
import { ListingFolders, useMyFolders } from '../../../../src/ListingFolders';
import { useColors } from '../../../../src/theme';

/** پروندهٔ فایل (FileDetailPage وب روی گوشی): برگشت/حذف/ویرایش، پلاک و عنوان، وضعیت، دکمه‌ها، عکس‌ها، مشخصات، قیمت، مالک و مشتری‌های مناسب. */
export default function FileDetail() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(async (s: KelidStore) => ({ l: (await s.getListing(id)) ?? null, clients: await s.listClients() }), [id]);
  const basic = useFileOnly();
  const data = useQuery(`file:${id}`, load);
  const store = useStore();
  const toast = useToast();
  const { session } = useAuth();
  // بدون حساب (فقط همین گوشی) یا مدیر/کسی که اجازه دارد، شمارهٔ مالک را می‌بیند
  const ownerPhones = canSeeOwnerPhone(session);
  const [showFolders, setShowFolders] = useState(false);
  const folders = useMyFolders();
  const [showPhone, setShowPhone] = useState(false);

  if (!data) return <PageSkeleton kind="detail" />;
  const l = data.l;
  if (!l)
    return (
      <View style={{ flex: 1, backgroundColor: c.paper, padding: 16 }}>
        <Empty text="این فایل پیدا نشد." />
      </View>
    );
  const facts = listingFacts(l, true);
  const matches = basic ? [] : data.clients
    .map((cl) => ({ cl, m: matchListing(l, cl.need) }))
    .filter((x) => x.m.score >= 60)
    .sort((a, b) => b.m.score - a.m.score);
  const remove = () =>
    showMessage('این فایل حذف شود؟', `فایل ${listingTitle(l)} از فهرست فایل‌ها برداشته و بایگانی می‌شود.`, [
      { text: 'نه', style: 'cancel' },
      {
        text: 'بله، حذف شود',
        style: 'destructive',
        onPress: async () => {
          if (!(await runAction(() => store.archiveListing(l.id), 'فایل بایگانی نشد'))) return;
          router.back();
          toast(`فایل ${listingTitle(l)} بایگانی شد`, { label: 'برگرداندن', run: () => store.restoreListing(l.id) });
        },
      },
    ]);
  const setStatus = async (status: ListingStatus) => {
    const prev = l.status;
    if (status === prev) return;
    if (!(await runAction(() => store.updateListing(l.id, { status }), 'وضعیت فایل تغییر نکرد'))) return;
    const label = statusOptions(l.deal, status).find((o) => o.value === status)?.label ?? '';
    toast(`وضعیت فایل: ${label}`, { label: 'برگرداندن', run: () => store.updateListing(l.id, { status: prev }) });
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: c.paper }}
      contentContainerStyle={{ paddingTop: 22, paddingHorizontal: 16, paddingBottom: 32, gap: 22 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <BackButton to="/files" />
        <View style={{ flex: 1 }} />
        {showFolders && folders && <ListingFolders file={l} folders={folders} listings={[l]} onClose={() => setShowFolders(false)} />}
        <Pressable accessibilityRole="button" accessibilityLabel="پوشه‌های این فایل" disabled={!folders}
          onPress={() => setShowFolders(true)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="folder" color={folders?.some((f) => f.listingIds.includes(l.id)) ? c.priText : c.ink} />
        </Pressable>
        <Pressable
          onPress={remove}
          accessibilityRole="button"
          accessibilityLabel="حذف فایل"
          style={{ width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="trash" size={20} color={c.ink} />
        </Pressable>
        <Pressable
          onPress={() => router.push(`/files/${l.id}/edit`)}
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

      <View style={{ gap: 18 }}>
        <View style={{ alignItems: 'flex-start' }}>
          <Plaque value={l.plaque} deal={l.deal} large />
        </View>
        <View style={{ gap: 2, marginTop: -4 }}>
          <T w="bold" size={24} style={{ lineHeight: 34 }}>
            {listingTitle(l)}
          </T>
          {!!l.title && <T w="medium" color={c.ink2}>{defaultListingTitle(l)}</T>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="pin" size={16} color={c.mute} />
              <T color={c.mute}>{listingPlace(l)}</T>
            </View>
            <T color={c.mute}>{dealLabel[l.deal]}</T>
          </View>
        </View>
        <Segmented<ListingStatus> value={l.status} options={statusOptions(l.deal, l.status)} onChange={(v) => void setStatus(v)} />
      </View>

      {/* یک دکمهٔ اصلی پهن و سه کار دیگر کنار هم */}
      <View style={{ gap: 8 }}>
        <Pressable
          onPress={() => router.push({ pathname: '/show', params: { ids: l.id } })}
          accessibilityRole="button"
          style={({ pressed }) => ({
            height: 54,
            borderRadius: 14,
            backgroundColor: c.pri,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            opacity: pressed ? 0.92 : 1,
            shadowColor: c.pri,
            shadowOpacity: 0.3,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 6 },
          })}
        >
          <Icon name="show" size={16} color={c.priInk} />
          <T w="semibold" size={16} color={c.priInk}>
            نمایش به مشتری
          </T>
        </Pressable>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Act icon="send" label="ارسال فایل" onPress={() => router.push({ pathname: '/share', params: { id: l.id } })} />
          <Act icon="cal" label="ثبت بازدید" onPress={() => router.push({ pathname: '/visit', params: { listingId: l.id } })} />
          <Act icon="deal" label="شروع معامله" onPress={() => router.push({ pathname: '/new-deal', params: { listingId: l.id } })} />
        </View>
      </View>

      <ListingPhotos listingId={l.id} kind={l.kind} />

      <View style={{ gap: 12 }}>
        <T w="bold" size={17}>
          مشخصات
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', borderWidth: 1, borderColor: c.line, borderRadius: 14, overflow: 'hidden' }}>
          {facts.map(([k, v], i) => (
            <View
              key={k}
              style={{
                // تعداد فرد: آخری تمام عرض، تا خط‌ها نیمه‌کاره نمانند
                width: i === facts.length - 1 && i % 2 === 0 ? '100%' : '50%',
                paddingVertical: 12,
                paddingHorizontal: 16,
                borderColor: c.line,
                borderLeftWidth: i % 2 === 0 && i !== facts.length - 1 ? 1 : 0,
                borderTopWidth: i > 1 ? 1 : 0,
              }}
            >
              <T size={13} color={c.mute}>
                {k}
              </T>
              <T w="semibold" size={17}>
                {v}
              </T>
            </View>
          ))}
        </View>
      </View>

      {l.features.length > 0 && (
        <View style={{ gap: 12 }}>
          <T w="bold" size={17}>
            امکانات
          </T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 10 }}>
            {l.features.map((f) => (
              <View key={f} style={{ width: '50%', flexDirection: 'row', alignItems: 'center', gap: 7, paddingLeft: 8 }}>
                <Icon name={featureIcon(f) ?? 'check'} size={22} color={c.priText} />
                <T style={{ flexShrink: 1 }}>{f}</T>
              </View>
            ))}
          </View>
        </View>
      )}

      <View style={{ gap: 10 }}>
        <T w="bold" size={17}>
          درباره این ملک
        </T>
        <T size={16} color={c.mute} style={{ lineHeight: 32 }}>
          {l.description ?? 'توضیحی ثبت نشده. نورگیری، وضعیت ساختمان و دسترسی‌ها را اینجا بنویسید.'}
        </T>
      </View>

      <View style={{ gap: 12 }}>
        <T w="bold" size={17}>
          {l.deal === 'sale' ? 'قیمت کل' : l.deal === 'rent' ? 'ودیعه و اجاره' : 'رهن کامل'}
        </T>
        <View style={{ gap: 4, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: c.line }}>
          <T size={36} w="light" style={{ lineHeight: 47 }}>
            {headlinePrice(l)}
          </T>
          <T color={c.mute}>
            {secondaryPrice(l)}
            {l.negotiable ? ' · قابل مذاکره' : ''}
          </T>
        </View>
      </View>

      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T w="bold" size={17}>
            مالک
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="lock" size={16} color={c.brass} />
            <T size={13} color={c.brass}>
              فقط برای دفتر
            </T>
          </View>
        </View>
        <View
          style={{ gap: 12, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: c.deepLine, backgroundColor: c.deep }}
        >
          <T w="bold" size={18} color={c.deepInk}>
            {l.owner.name}
          </T>
          {ownerPhones && l.owner.phone ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable
                onPress={() => void callPhone(l.owner.phone)}
                accessibilityRole="button"
                style={{
                  flex: 1,
                  height: 44,
                  borderRadius: 12,
                  backgroundColor: c.deepInk,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                <Icon name="phone" size={16} color={c.deep} />
                <T w="semibold" color={c.deep}>
                  تماس
                </T>
              </Pressable>
              <Pressable
                onPress={() => setShowPhone((v) => !v)}
                accessibilityRole="button"
                style={{ flex: 1, height: 44, borderRadius: 12, borderWidth: 1, borderColor: c.deepLine, alignItems: 'center', justifyContent: 'center' }}
              >
                <T w="semibold" color={c.deepInk}>
                  {showPhone ? toFaDigits(l.owner.phone) : 'نمایش شماره'}
                </T>
              </Pressable>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name={ownerPhones ? 'phone' : 'lock'} size={16} color={c.deepMute} />
              <T size={14} color={c.deepMute} style={{ flex: 1, lineHeight: 25 }}>
                {ownerPhones ? 'شماره‌ای ثبت نشده است.' : 'شماره مالک را مدیر دفتر دارد؛ برای تماس با او هماهنگ کنید.'}
              </T>
            </View>
          )}
        </View>
      </View>

      {matches.length > 0 && (
        <View style={{ gap: 12 }}>
          <T w="bold" size={17}>
            مشتری‌های مناسب
          </T>
          <View style={{ padding: 8, gap: 2, borderRadius: 14, borderWidth: 1, borderColor: c.line }}>
            {matches.map(({ cl, m }) => (
              <Pressable
                key={cl.id}
                onPress={() => router.push(`/clients/${cl.id}`)}
                accessibilityRole="link"
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 14,
                  padding: 8,
                  borderRadius: 14,
                  backgroundColor: pressed ? c.sunk : 'transparent',
                })}
              >
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.sunk, alignItems: 'center', justifyContent: 'center' }}>
                  <T w="bold">{initial(cl.name)}</T>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T w="semibold" style={{ lineHeight: 24 }}>
                    {cl.name}
                  </T>
                  <T size={13} color={c.mute} style={{ lineHeight: 19.5 }}>
                    {m.reasons.join('، ')} جور است
                  </T>
                </View>
                <T w="bold" color={c.priText}>
                  {toFaDigits(m.score)}٪
                </T>
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </ScrollView>
  );
}

function Act({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 74,
        paddingVertical: 10,
        paddingHorizontal: 4,
        gap: 6,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 14,
        borderWidth: 1,
        borderColor: c.line2,
        backgroundColor: pressed ? c.sunk : c.paper,
      })}
    >
      <Icon name={icon} size={20} color={c.priText} />
      <T w="semibold" size={14}>
        {label}
      </T>
    </Pressable>
  );
}
