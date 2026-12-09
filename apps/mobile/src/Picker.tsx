import { useState } from 'react';
import { FlatList, Modal, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { normalizeForSearch } from '@kelid/core';
import { Label } from './form';
import { Icon, T } from './ui';
import { font, radius, useColors } from './theme';

export type PickOption = { value: string; label: string; hint?: string };

/** انتخاب از فهرست بلند (فایل یا مشتری) با جستجو، در یک برگهٔ پایین‌آمدنی. */
export function Picker({ label, value, options, onChange }: { label: string; value: string; options: PickOption[]; onChange: (v: string) => void }) {
  const c = useColors();
  const bottom = useSafeAreaInsets().bottom;
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const cur = options.find((o) => o.value === value);
  const nq = normalizeForSearch(q).trim();
  const shown = nq ? options.filter((o) => normalizeForSearch(`${o.label} ${o.hint ?? ''}`).includes(nq)) : options;
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <Label text={label} />
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${cur?.label ?? ''}`}
        style={{
          minHeight: 48,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 14,
          borderRadius: radius.m,
          borderWidth: 1,
          borderColor: c.line2,
          backgroundColor: c.paper,
        }}
      >
        <T numberOfLines={1} style={{ flex: 1 }} color={cur?.value ? c.ink : c.faint}>
          {cur?.label ?? ''}
        </T>
        <Icon name="down" size={16} color={c.mute} />
      </Pressable>
      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 10 }}>
            <T w="bold" size={17} style={{ flex: 1 }}>
              {label}
            </T>
            <Pressable onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="بستن" hitSlop={10}>
              <Icon name="x" color={c.mute} />
            </Pressable>
          </View>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="جستجو"
            placeholderTextColor={c.faint}
            style={{
              margin: 16,
              height: 44,
              paddingHorizontal: 14,
              borderRadius: radius.m,
              borderWidth: 1,
              borderColor: c.line,
              backgroundColor: c.paper,
              color: c.ink,
              fontFamily: font.regular,
              fontSize: 16,
              textAlign: 'right',
            }}
          />
          <FlatList
            data={shown}
            keyExtractor={(o) => o.value || '-'}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: bottom + 16 }}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  onChange(item.value);
                  setOpen(false);
                  setQ('');
                }}
                accessibilityRole="button"
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 16,
                  paddingVertical: 12,
                  gap: 10,
                  backgroundColor: pressed ? c.sunk : 'transparent',
                  borderBottomWidth: 1,
                  borderColor: c.line,
                })}
              >
                <View style={{ flex: 1 }}>
                  <T w={item.value === value ? 'bold' : 'regular'}>{item.label}</T>
                  {!!item.hint && (
                    <T size={13} color={c.mute}>
                      {item.hint}
                    </T>
                  )}
                </View>
                {item.value === value && <Icon name="check" size={18} color={c.priText} />}
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </View>
  );
}
