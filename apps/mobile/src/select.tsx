import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Tap, Turn, Selection } from './motion';
import { Sheet } from './shell';
import { Icon, T } from './ui';
import { useColors } from './theme';

export type SelectOption<V extends string> = { value: V; label: string; hint?: string; lead?: ReactNode };

/**
 * دکمهٔ کشویی کوچک (fl-pill وب روی گوشی): مقدار فعلی با فلش، و گزینه‌ها با تعدادشان در برگهٔ پایین.
 * وقتی چیزی غیر از پیش‌فرض انتخاب شده، سبز کم‌رنگ می‌شود.
 */
export function PillSelect<V extends string>({
  label,
  value,
  options,
  onChange,
  icon,
  on,
}: {
  label: string;
  value: V;
  options: Array<SelectOption<V>>;
  onChange: (v: V) => void;
  icon?: ReactNode;
  on?: boolean;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const cur = options.find((o) => o.value === value);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${cur?.label ?? ''}`}
        hitSlop={{ top: 4, bottom: 4 }}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          height: 36,
          paddingRight: 12,
          paddingLeft: 6,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: on ? c.selLine : c.line2,
          backgroundColor: on ? c.sel : c.sunk,
        }}
      >
        {icon}
        <T size={14} w="semibold" color={on ? c.priText : c.ink}>
          {cur?.label}
        </T>
        <Turn open={open}><Icon name="down" size={18} color={on ? c.priText : c.ink} /></Turn>
      </Pressable>
      {open && (
        <Sheet title={label} onClose={() => setOpen(false)}>
          <View style={{ paddingHorizontal: 10 }}>
            {options.map((o, i) => {
              const sel = o.value === value;
              return (
                <Pressable
                  key={o.value}
                  onPress={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: sel }}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    minHeight: 64,
                    paddingVertical: 8,
                    paddingHorizontal: 10,
                    borderTopWidth: i ? 1 : 0,
                    borderTopColor: c.line,
                    borderRadius: 12,
                    backgroundColor: pressed ? c.sunk : 'transparent',
                  })}
                >
                  {o.lead}
                  <View style={{ flex: 1 }}>
                    <T size={16} w={sel ? 'bold' : 'regular'} color={sel ? c.priText : c.ink}>
                      {o.label}
                    </T>
                    {!!o.hint && (
                      <T size={13} color={c.mute}>
                        {o.hint}
                      </T>
                    )}
                  </View>
                  {sel && <Icon name="check" size={18} color={c.priText} />}
                </Pressable>
              );
            })}
          </View>
        </Sheet>
      )}
    </>
  );
}

/** دو دکمهٔ آیکونی کنار هم (Segmented وب با آیکون). */
export function IconSwitch<V extends string>({
  value,
  options,
  onChange,
}: {
  value: V;
  options: Array<{ value: V; icon: Parameters<typeof Icon>[0]['name']; label: string }>;
  onChange: (v: V) => void;
}) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: 2, padding: 3, borderRadius: 12, backgroundColor: c.sunk }} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Tap
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityLabel={o.label}
            accessibilityState={{ selected: on }}
            style={{
              width: 32,
              height: 30,
              borderRadius: 9,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 1,
              borderColor: 'transparent',
            }}
          >
            <Selection active={on} />
            <Icon name={o.icon} size={16} color={on ? c.ink : c.ink2} />
          </Tap>
        );
      })}
    </View>
  );
}
