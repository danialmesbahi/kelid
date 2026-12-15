import { PageSkeleton } from '../../../../src/Skeleton';
import { useCallback } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { changedFields, formatPlaque, type KelidStore } from '@kelid/core';
import { useQuery, useStore } from '../../../../src/data';
import { ListingForm } from '../../../../src/ListingForm';
import { useToast } from '../../../../src/Toast';
import { Empty } from '../../../../src/ui';
import { useColors } from '../../../../src/theme';

/** ویرایش با همان فرم ثبت؛ فقط فیلدهای عوض‌شده ذخیره می‌شوند تا همگام‌سازی فیلدبه‌فیلد ادغام کند. */
export default function EditListing() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const toast = useToast();
  const load = useCallback(async (s: KelidStore) => (await s.getListing(id)) ?? null, [id]);
  const l = useQuery(`listing:${id}`, load);
  if (l === undefined) return <PageSkeleton kind="form" fullScreen />;
  if (l === null)
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, padding: 16 }}>
        <Empty text="این فایل پیدا نشد." />
      </View>
    );
  return (
    <ListingForm
      key={l.id}
      listing={l}
      title={`ویرایش فایل ${formatPlaque(l.plaque)}`}
      submitLabel="ذخیره تغییرات"
      onSubmit={async (fields) => {
        const patch = changedFields(l, { ...l, ...fields });
        if (Object.keys(patch).length) await store.updateListing(l.id, patch);
        router.back();
        toast('تغییرات ذخیره شد');
      }}
    />
  );
}
