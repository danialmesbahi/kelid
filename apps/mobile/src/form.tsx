import type { ReactNode } from 'react';
import { Pressable, Switch, TextInput, View, type KeyboardTypeOptions } from 'react-native';
import { formatToman, toEnDigits } from '@kelid/core';
import { Icon, T } from './ui';
import { font, radius, useColors } from './theme';

const groupFmt = new Intl.NumberFormat('en-US');

/** «28,000,000,000» داخل فیلد؛ در فیلدها رقم انگلیسی است (مثل وب). */
export const amountText = (n?: number) => (n ? groupFmt.format(n) : '');
export const onlyAmount = (s: string) => {
  const d = toEnDigits(s).replace(/\D/g, '').replace(/^0+/, '').slice(0, 15);
  return d ? amountText(Number(d)) : '';
};
export const parseAmount = (s: string): number | undefined => {
  const n = Number(toEnDigits(s).replace(/[^\d]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};
export const parseNum = (s: string): number | undefined => {
  const d = toEnDigits(s).replace(/[^\d]/g, '');
  return d ? Number(d) : undefined;
};
/** متراژ اعشار دارد («85.5»). */
export const parseDecimal = (s: string): number | undefined => {
  const n = Number(
    toEnDigits(s)
      .replace(/[٫/,،]/g, '.')
      .replace(/[^\d.]/g, ''),
  );
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined;
};
export const numText = (n?: number) => (n === undefined ? '' : String(n));

export function Label({ text, req }: { text: string; req?: boolean }) {
  const c = useColors();
  return (
    <T size={14} w="semibold" color={c.ink2}>
      {text}
      {req && <T color={c.bad}> *</T>}
    </T>
  );
}

export function Field({
  label,
  value,
  onChange,
  keyboard = 'default',
  multiline = false,
  hint,
  req,
  error,
  note,
  secure,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  keyboard?: KeyboardTypeOptions;
  multiline?: boolean;
  hint?: string;
  req?: boolean;
  error?: string;
  note?: string;
  secure?: boolean;
}) {
  const c = useColors();
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <Label text={label} req={req} />
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType={keyboard}
        multiline={multiline}
        secureTextEntry={secure}
        placeholder={hint}
        placeholderTextColor={c.faint}
        accessibilityLabel={label}
        style={{
          minHeight: multiline ? 96 : 48,
          paddingHorizontal: 14,
          paddingVertical: multiline ? 12 : 0,
          borderRadius: radius.m,
          borderWidth: 1,
          borderColor: error ? c.bad : c.line2,
          backgroundColor: c.paper,
          color: c.ink,
          fontFamily: font.regular,
          fontSize: 16,
          textAlign: 'right',
          textAlignVertical: multiline ? 'top' : 'center',
        }}
      />
      {!!(error || note) && (
        <T size={12.5} color={error ? c.bad : c.mute}>
          {error ?? note}
        </T>
      )}
    </View>
  );
}

/** مبلغ به تومان؛ جداکنندهٔ هزارگان همان وقت نوشتن، و زیرش به حروف («۲۸٫۵ میلیارد»). */
export function MoneyField({ label, value, onChange, req }: { label: string; value: string; onChange: (v: string) => void; req?: boolean }) {
  const n = parseAmount(value);
  return (
    <Field
      label={label}
      value={value}
      onChange={(v) => onChange(onlyAmount(v))}
      keyboard="number-pad"
      hint="تومان"
      req={req}
      note={n ? `${formatToman(n)} تومان` : undefined}
    />
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', gap: 10 }}>{children}</View>;
}

export function Chips<V extends string>({
  value,
  options,
  onToggle,
}: {
  value: readonly V[];
  options: ReadonlyArray<{ value: V; label: string }>;
  onToggle: (v: V) => void;
}) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <Pressable
            key={o.value}
            onPress={() => onToggle(o.value)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              borderRadius: 999,
              borderWidth: 1,
              paddingHorizontal: 12,
              paddingVertical: 6,
              backgroundColor: on ? c.sel : c.paper,
              borderColor: on ? c.selLine : c.line,
            }}
          >
            {on && <Icon name="check" size={14} color={c.priText} />}
            <T size={14} w={on ? 'semibold' : 'regular'} color={on ? c.priText : c.ink2}>
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SwitchRow({ label, note, value, onChange }: { label: string; note?: string; value: boolean; onChange: (v: boolean) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <T w="medium">{label}</T>
        {!!note && (
          <T size={13} color={c.mute}>
            {note}
          </T>
        )}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: c.pri }} accessibilityLabel={label} />
    </View>
  );
}

/** گروه فیلدها با عنوان کوچک. */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: 12 }}>
      <T w="bold" size={13} color={c.mute}>
        {title}
      </T>
      {children}
    </View>
  );
}
