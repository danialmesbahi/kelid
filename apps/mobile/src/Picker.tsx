import { useState, type ReactNode } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { normalizeForSearch, toFaDigits } from '@kelid/core';
import { Label } from './form';
import { Sheet } from './shell';
import { Icon, T } from './ui';
import { font, useColors } from './theme';

export type PickOption = { value: string; label: string; hint?: string; lead?: ReactNode };

/** دکمهٔ فیلدمانند با فلش در مربع خاکستری (kp-trigger وب)؛ برای فهرست و ساعت. */
export function PickTrigger({
  text,
  faint,
  big,
  label,
  open,
  onPress,
}: {
  text: string;
  faint?: boolean;
  /** ساعت: درشت و پررنگ، وسط */
  big?: boolean;
  label: string;
  open: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${text}`}
      accessibilityState={{ expanded: open }}
      style={{
        height: 50,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 14,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: open ? c.priText : c.line2,
        backgroundColor: c.paper,
        boxShadow: open ? `0 0 0 4px ${c.priTint}` : undefined,
      }}
    >
      <T
        numberOfLines={1}
        size={big ? 18 : 16}
        w={big ? 'bold' : 'regular'}
        color={faint ? c.faint : c.ink}
        style={{ flex: 1, textAlign: big ? 'center' : undefined, letterSpacing: big ? 0.5 : undefined }}
      >
        {text}
      </T>
      <View
        style={{
          width: 28,
          height: 28,
          marginEnd: -6,
          borderRadius: 8,
          backgroundColor: c.sunk,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ rotate: open ? '180deg' : '0deg' }],
        }}
      >
        <Icon name="down" size={16} color={c.ink2} />
      </View>
    </Pressable>
  );
}

/** انتخاب از فهرست (Select وب روی گوشی): برگه‌ای از پایین؛ با بیش از ۷ گزینه جعبهٔ جستجو هم دارد. */
export function Picker({
  label,
  value,
  options,
  onChange,
  bare,
}: {
  label: string;
  value: string;
  options: PickOption[];
  onChange: (v: string) => void;
  /** بی برچسب بالای فیلد (فیلترها) */
  bare?: boolean;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const cur = options.find((o) => o.value === value);
  const searchable = options.length > 7;
  const nq = normalizeForSearch(q).trim();
  const shown = nq ? options.filter((o) => normalizeForSearch(`${o.label} ${o.hint ?? ''}`).includes(nq)) : options;
  const close = () => {
    setOpen(false);
    setQ('');
  };
  return (
    <View style={{ gap: 7 }}>
      {!bare && <Label text={label} />}
      <PickTrigger text={cur?.label ?? ''} label={label} open={open} onPress={() => setOpen(true)} />
      {open && (
        <Sheet
          title={label}
          tall={searchable}
          onClose={close}
          head={
            searchable && (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  marginHorizontal: 16,
                  marginBottom: 6,
                  height: 50,
                  paddingHorizontal: 14,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: c.line2,
                }}
              >
                <Icon name="search" size={16} color={c.mute} />
                <TextInput
                  value={q}
                  onChangeText={setQ}
                  placeholder="جستجو…"
                  placeholderTextColor={c.faint}
                  accessibilityLabel={`جستجو در ${label}`}
                  style={{ flex: 1, height: '100%', color: c.ink, fontFamily: font.regular, fontSize: 16, textAlign: 'right' }}
                />
              </View>
            )
          }
        >
          <View style={{ paddingHorizontal: 10, paddingTop: 4, paddingBottom: 12 }}>
            {shown.map((o, i) => {
              const on = o.value === value;
              return (
                <Pressable
                  key={o.value || '-'}
                  onPress={() => {
                    onChange(o.value);
                    close();
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    minHeight: 54,
                    paddingHorizontal: 8,
                    paddingVertical: 8,
                    borderTopWidth: i ? 1 : 0,
                    borderColor: c.line,
                    backgroundColor: pressed ? c.sunk : 'transparent',
                  })}
                >
                  {o.lead}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T size={16.5} w={on ? 'bold' : 'regular'} color={on ? c.priText : c.ink} numberOfLines={1}>
                      {o.label}
                    </T>
                    {!!o.hint && (
                      <T size={13} color={c.mute} numberOfLines={1}>
                        {o.hint}
                      </T>
                    )}
                  </View>
                  {on && <Icon name="check" size={16} thick color={c.priText} />}
                </Pressable>
              );
            })}
            {shown.length === 0 && (
              <T size={13} color={c.mute} style={{ textAlign: 'center', paddingVertical: 14 }}>
                {`چیزی با «${toFaDigits(q)}» پیدا نشد.`}
              </T>
            )}
          </View>
        </Sheet>
      )}
    </View>
  );
}
