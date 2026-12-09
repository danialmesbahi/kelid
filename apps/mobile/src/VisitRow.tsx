import { View } from 'react-native';
import { router } from 'expo-router';
import { formatTime, type Visit, type VisitKind } from '@kelid/core';
import { Card, T } from './ui';
import { useColors } from './theme';

export const VISIT_KINDS: Array<{ value: VisitKind; label: string }> = [
  { value: 'visit', label: 'بازدید' },
  { value: 'call', label: 'تماس' },
  { value: 'signing', label: 'قرارداد' },
  { value: 'task', label: 'کار' },
];

export function VisitRow({ v }: { v: Visit }) {
  const c = useColors();
  return (
    <Card
      onPress={() => router.push({ pathname: '/visit', params: { id: v.id } })}
      label={v.title}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}
    >
      <View style={{ backgroundColor: v.done ? c.sunk : c.priTint, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 }}>
        <T w="bold" color={v.done ? c.mute : c.priText}>
          {formatTime(v.startsAt)}
        </T>
      </View>
      <View style={{ flex: 1 }}>
        <T w="medium" numberOfLines={2} style={{ textDecorationLine: v.done ? 'line-through' : 'none', color: v.done ? c.mute : c.ink }}>
          {v.title}
        </T>
        <T size={12.5} color={c.mute}>
          {VISIT_KINDS.find((k) => k.value === v.kind)?.label}
        </T>
      </View>
    </Card>
  );
}
