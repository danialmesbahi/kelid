import { PageSkeleton } from '../../../../src/Skeleton';
import { useCallback } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { KelidStore } from '@kelid/core';
import { useQuery, useStore } from '../../../../src/data';
import { ClientForm } from '../../../../src/ClientForm';
import { useToast } from '../../../../src/Toast';
import { Empty } from '../../../../src/ui';
import { useColors } from '../../../../src/theme';

export default function EditClient() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useStore();
  const toast = useToast();
  const load = useCallback(async (s: KelidStore) => (await s.getClient(id)) ?? null, [id]);
  const cl = useQuery(`client:${id}`, load);
  if (cl === undefined) return <PageSkeleton kind="form" fullScreen />;
  if (cl === null)
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, padding: 16 }}>
        <Empty text="این مشتری پیدا نشد." />
      </View>
    );
  return (
    <ClientForm
      key={cl.id}
      client={cl}
      onSubmit={async (_input, edited) => {
        await store.updateClient(cl.id, edited);
        router.back();
        toast('تغییرات ذخیره شد');
      }}
    />
  );
}
