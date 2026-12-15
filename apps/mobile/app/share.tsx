import { SectionSkeleton } from '../src/Skeleton';
import { useCallback } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { shareText } from '../src/actions';
import { router, useLocalSearchParams } from 'expo-router';
import { listingShareText, listingTitle, type KelidStore } from '@kelid/core';
import { canSeeOwnerPhone, useAuth } from '../src/auth/AuthContext';
import { useQuery } from '../src/data';
import { DialogSheet } from '../src/dialog';
import { Icon, T } from '../src/ui';
import { useColors, usePrefs } from '../src/theme';

/**
 * ارسال فایل برای مشتری (ShareDialog وب): متن کامل دسته‌بندی‌شده، همان چیزی که فرستاده می‌شود.
 * پنجرهٔ اشتراک آیفون کپی را هم دارد.
 */
export default function ShareScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const prefs = usePrefs();
  const load = useCallback(async (s: KelidStore) => (await s.getListing(id)) ?? null, [id]);
  const l = useQuery(`share:${id}`, load);
  const close = () => router.back();
  const maxH = Math.min(useWindowDimensions().height * 0.56, 520);
  const shared = l && !canSeeOwnerPhone(session) ? { ...l, owner: { ...l.owner, phone: '' } } : l;
  const text = shared ? listingShareText(shared, session?.office.name ?? prefs.officeName, session?.office.city ?? prefs.city) : '';
  const send = () => {
    if (!l) return;
    void shareText(text, listingTitle(l));
  };
  return (
    <DialogSheet
      title="ارسال فایل برای مشتری"
      onClose={close}
      footer={
        <Pressable
          onPress={send}
          disabled={!l}
          accessibilityRole="button"
          style={({ pressed }) => ({
            flex: 1,
            height: 50,
            borderRadius: 12,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            backgroundColor: c.pri,
            opacity: !l ? 0.5 : pressed ? 0.85 : 1,
          })}
        >
          <Icon name="send" size={16} color={c.priInk} />
          <T size={16} w="semibold" color={c.priInk}>
            ارسال متن
          </T>
        </Pressable>
      }
    >
      <ScrollView
        nestedScrollEnabled
        style={{ maxHeight: maxH, borderRadius: 16, backgroundColor: c.sunk, borderWidth: 1, borderColor: c.line }}
        contentContainerStyle={{ paddingVertical: 16, paddingHorizontal: 18 }}
      >
        {l === undefined && <SectionSkeleton kind="text" />}
        <T selectable style={{ lineHeight: 28 }}>
          {l === null ? 'این فایل پیدا نشد.' : text}
        </T>
      </ScrollView>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icon name="lock" size={14} color={c.mute} />
        <T size={13} color={c.mute} style={{ flex: 1 }}>
          مشخصات فایل{shared?.owner.phone ? ' همراه شماره مالک' : ''}، بدون نشانی دقیق.
        </T>
      </View>
    </DialogSheet>
  );
}
