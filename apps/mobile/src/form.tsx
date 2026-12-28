import type { ReactNode, Ref } from 'react';
import { KeyboardAvoidingView, ScrollView, Switch, TextInput, View, type KeyboardTypeOptions, type TextInputInstance, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatToman, toEnDigits } from '@kelid/core';
import type { IconName } from '@kelid/ui/icons';
import { CheckIndicator, Reveal, Tap } from './motion';
import { BackButton } from './shell';
import { Icon, T } from './ui';
import { font, useColors } from './theme';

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

export function Label({ text, req, tag }: { text: string; req?: boolean; tag?: string }) {
  const c = useColors();
  return (
    <T size={14} w="semibold" color={c.ink2} style={{ lineHeight: 22 }}>
      {text}
      {req && (
        <T w="bold" size={14} color={c.bad} style={{ lineHeight: 22 }}>
          {' *'}
        </T>
      )}
      {!!tag && (
        <T size={13} color={c.mute} style={{ lineHeight: 22 }}>
          {`  ${tag}`}
        </T>
      )}
    </T>
  );
}

export function Field({
  inputRef,
  label,
  value,
  onChange,
  keyboard = 'default',
  multiline = false,
  maxLength,
  hint,
  req,
  error,
  note,
  secure,
  tag,
  big,
  readOnly,
}: {
  inputRef?: Ref<TextInputInstance>;
  tag?: string;
  big?: boolean;
  readOnly?: boolean;
  label: string;
  value: string;
  onChange: (v: string) => void;
  keyboard?: KeyboardTypeOptions;
  multiline?: boolean;
  maxLength?: number;
  hint?: string;
  req?: boolean;
  error?: string;
  note?: string;
  secure?: boolean;
}) {
  const c = useColors();
  return (
    <View style={{ flex: 1, gap: 7 }}>
      <Label text={label} req={req} tag={tag} />
      <TextInput
        ref={inputRef}
        accessibilityHint={error}
        value={value}
        editable={!readOnly}
        onChangeText={onChange}
        keyboardType={keyboard}
        multiline={multiline}
        maxLength={maxLength}
        secureTextEntry={secure}
        placeholder={hint}
        placeholderTextColor={c.faint}
        accessibilityLabel={label}
        style={{
          minHeight: multiline ? 120 : 50,
          paddingHorizontal: 14,
          paddingVertical: multiline ? 12 : 0,
          borderRadius: 12,
          borderWidth: 1,
          borderStyle: readOnly ? 'dashed' : 'solid',
          borderColor: error ? c.bad : c.line2,
          backgroundColor: readOnly ? c.sunk : c.paper,
          color: readOnly ? c.ink2 : c.ink,
          fontFamily: font.regular,
          fontSize: big ? 19 : 16,
          lineHeight: multiline ? 30 : undefined,
          textAlign: 'right',
          textAlignVertical: multiline ? 'top' : 'center',
        }}
      />
      {!!(error || note) && (
        <T size={13} accessibilityRole={error ? "alert" : undefined} accessibilityLiveRegion="polite" w={error ? "medium" : "regular"} color={error ? c.bad : c.mute}>
          {error ?? note}
        </T>
      )}
    </View>
  );
}

/** مبلغ به تومان؛ جداکنندهٔ هزارگان همان وقت نوشتن، و زیرش به حروف («۲۸٫۵ میلیارد»). */
export function MoneyField({
  inputRef,
  error,
  label,
  value,
  onChange,
  req,
  example,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  req?: boolean;
  inputRef?: Ref<TextInputInstance>;
  error?: string;
  example?: string;
}) {
  const n = parseAmount(value);
  return (
    <Field
      inputRef={inputRef}
      error={error}
      label={label}
      value={value}
      onChange={(v) => onChange(onlyAmount(v))}
      keyboard="number-pad"
      hint={example ? `مثلاً ${example}` : 'تومان'}
      req={req}
      big
      note={n ? `${formatToman(n)} تومان` : ' '}
    />
  );
}

/** بخش شماره‌دار فرم (fieldset وب): عنوان ۱۷ پررنگ؛ `boxed` با زمینهٔ کاغذی و قاب. */
export function Section({ legend, children, boxed }: { legend: string; children: ReactNode; boxed?: boolean }) {
  const c = useColors();
  return (
    <View style={[{ gap: 14 }, boxed && { padding: 18, borderRadius: 18, backgroundColor: c.paper2, borderWidth: 1, borderColor: c.line }]}>
      <T w="bold" size={17}>
        {legend}
      </T>
      {children}
    </View>
  );
}

/** چک‌باکس با نوشته در یک قاب (chk وب). */
export function CheckRow({ label, icon, value, onChange, style }: { label: string; icon?: IconName; value: boolean; onChange: (v: boolean) => void; style?: object }) {
  const c = useColors();
  return (
    <Tap
      onPress={() => onChange(!value)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14, borderWidth: 1, borderColor: c.line, borderRadius: 12 },
        icon && value && { backgroundColor: c.priTint, borderColor: c.priText },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={22} color={c.priText} /> : <CheckIndicator checked={value} size={22} />}
      <T style={{ flexShrink: 1, flexGrow: icon ? 1 : 0 }}>{label}</T>
      {icon && <CheckIndicator checked={value} size={19} />}
    </Tap>
  );
}

/** دو رنگ را با هم می‌آمیزد (color-mix وب)؛ p سهم رنگ اول از ۰ تا ۱. */
export function mix(a: string, b: string, p: number): string {
  const h = (x: string) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
  const [x, y] = [h(a), h(b)];
  return `#${x
    .map((v, i) =>
      Math.round(v * p + y[i]! * (1 - p))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** کارت‌های انتخاب بزرگ با آیکون (dealopt وب)؛ رنگ هر کارت رنگ خودش (پلاک یا اصلی). */
export function OptionCards<V extends string | boolean>({
  value,
  options,
  onChange,
  label,
}: {
  value: V;
  options: Array<{ value: V; icon: IconName; label: string; hint: string; color: string }>;
  onChange: (v: V) => void;
  label: string;
}) {
  const c = useColors();
  return (
    <View accessibilityLabel={label} style={{ gap: 8 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Tap
            key={String(o.value)}
            onPress={() => onChange(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              minHeight: 72,
              paddingVertical: 10,
              paddingHorizontal: 14,
              borderRadius: 16,
              borderWidth: on ? 2 : 1,
              borderColor: on ? o.color : c.line2,
              backgroundColor: on ? mix(o.color, c.paper, 0.07) : c.paper,
            }}
          >
            <View
              style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                backgroundColor: on ? o.color : mix(o.color, c.paper, 0.12),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name={o.icon} size={28} color={on ? '#FFFFFF' : mix(o.color, c.ink, 0.78)} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T w="bold" size={16}>
                {o.label}
              </T>
              <T size={13} color={c.mute}>
                {o.hint}
              </T>
            </View>
            {on && (
              <Reveal
                pop
                style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: o.color, alignItems: 'center', justifyContent: 'center', marginLeft: 2 }}
              >
                <Icon name="check" size={14} color="#FFFFFF" thick />
              </Reveal>
            )}
          </Tap>
        );
      })}
    </View>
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
          <Tap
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
            {on && <Reveal pop><Icon name="check" size={14} color={c.priText} /></Reveal>}
            <T size={14} w={on ? 'semibold' : 'regular'} color={on ? c.priText : c.ink2}>
              {o.label}
            </T>
          </Tap>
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

/**
 * قاب فرم تمام‌صفحه (lf-page وب روی گوشی): سرِ «برگشت | عنوان»، محتوای پیمایشی با فاصلهٔ ۳۶ بین بخش‌ها،
 * و دکمهٔ ثبت پهن که همیشه پایین و زیر دست است.
 */
export function FormPage({
  scrollRef,
  title,
  onBack,
  submitLabel,
  saving,
  onSave,
  children,
}: {
  title: string;
  onBack: () => void;
  scrollRef?: Ref<ScrollViewInstance>;
  submitLabel: string;
  saving: boolean;
  onSave: () => void;
  children: ReactNode;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          paddingTop: Math.max(12, insets.top),
          paddingBottom: 10,
          paddingHorizontal: 12,
          borderBottomWidth: 1,
          borderBottomColor: c.line,
          backgroundColor: c.paper,
        }}
      >
        <BackButton onPress={onBack} exit />
        <View style={{ flex: 1, paddingRight: 14, borderRightWidth: 1, borderRightColor: c.line2 }}>
          <T numberOfLines={1} size={20} w="bold" style={{ lineHeight: 30 }}>
            {title}
          </T>
        </View>
      </View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={{ paddingTop: 28, paddingHorizontal: 20, paddingBottom: 40, gap: 36 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {children}
        </ScrollView>
        <View
          style={{
            paddingTop: 12,
            paddingHorizontal: 12,
            paddingBottom: 12 + insets.bottom,
            borderTopWidth: 1,
            borderTopColor: c.line,
            backgroundColor: c.paper,
          }}
        >
          <Tap
            onPress={onSave}
            disabled={saving}
            accessibilityRole="button"
            style={({ pressed }) => ({
              height: 54,
              borderRadius: 14,
              backgroundColor: c.pri,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              opacity: saving ? 0.6 : pressed ? 0.92 : 1,
            })}
          >
            <Icon name="check" size={16} color={c.priInk} thick />
            <T w="semibold" size={16} color={c.priInk}>
              {saving ? 'در حال ذخیره…' : submitLabel}
            </T>
          </Tap>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
