import type { ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { iconPaths, type IconName } from '@kelid/ui/icons';
import { formatPlaque, type DealType, type PropertyKind } from '@kelid/core';
import { TEXT_ZOOM, dealColor, font, radius, useColors, usePrefs } from './theme';
import coverApartment from '../../../packages/ui/src/art/covers/cover-apartment-640.webp';
import coverVilla from '../../../packages/ui/src/art/covers/cover-villa-640.webp';
import coverShop from '../../../packages/ui/src/art/covers/cover-shop-640.webp';
import coverOffice from '../../../packages/ui/src/art/covers/cover-office-640.webp';
import coverLand from '../../../packages/ui/src/art/covers/cover-land-640.webp';

type Weight = 'light' | 'regular' | 'medium' | 'semibold' | 'bold';

/** متن برنامه: همیشه وزیرمتن و رنگ متن پوسته. */
export function T({
  w = 'regular',
  size = 15,
  color,
  style,
  ...rest
}: TextProps & { w?: Weight; size?: number; color?: string; style?: StyleProp<TextStyle> }) {
  const c = useColors();
  const z = TEXT_ZOOM[usePrefs().textSize];
  const flat = StyleSheet.flatten(style);
  // اندازهٔ نوشته از تنظیمات؛ ارتفاع سطرِ دستی هم هم‌پای آن بزرگ می‌شود
  const zoomed =
    z === 1 || !flat
      ? style
      : [style, { ...(flat.lineHeight ? { lineHeight: flat.lineHeight * z } : {}), ...(flat.fontSize ? { fontSize: flat.fontSize * z } : {}) }];
  return (
    <Text
      {...rest}
      style={[{ fontFamily: font[w], fontSize: size * z, lineHeight: Math.round(size * z * 1.6), color: color ?? c.ink, writingDirection: 'rtl' }, zoomed]}
    />
  );
}

/** آیکون خطی سیستم طراحی (همان مسیرهای وب). */
export function Icon({ name, size = 20, color, thick = false }: { name: IconName; size?: number; color?: string; thick?: boolean }) {
  const c = useColors();
  const stroke = color ?? c.ink;
  // scale(1.2) گروه بیرونی همان کادر ۲۰×۲۰ است؛ بدون transform، چون SvgXml روی وب از آن ویژگی نادرست transform-origin می‌سازد
  const body = iconPaths[name].replaceAll('currentColor', stroke);
  const scaled = body.startsWith('<g transform="scale(1.2)"');
  const inner = scaled ? body.replace(' transform="scale(1.2)"', '') : body;
  const xml = `<svg viewBox="0 0 ${scaled ? 20 : 24} ${scaled ? 20 : 24}" fill="none" stroke="${stroke}" stroke-width="${thick ? 2.2 : 1.75}" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  // key: react-native-svg ویژگی‌های حذف‌شده (مثل fill نسخهٔ پر) را روی گره قبلی جا می‌گذارد؛ با عوض شدن آیکون از نو ساخته شود
  return <SvgXml key={name} xml={xml} width={size} height={size} />;
}

/** پلاک فایل — سبز فروش، خردلی اجاره، آبی رهن کامل. */
export function Plaque({ value, deal, small = false, large = false }: { value: number | null; deal: DealType; small?: boolean; large?: boolean }) {
  const c = useColors();
  return (
    <View style={[s.plq, small && s.plqS, large && s.plqL, { backgroundColor: dealColor(c, deal) }]}>
      <Text style={{ fontFamily: font.bold, fontSize: large ? 22 : small ? 12.5 : 14, color: '#FFFFFF', fontVariant: ['tabular-nums'] }}>
        {formatPlaque(value)}
      </Text>
    </View>
  );
}

const covers: Record<PropertyKind, number> = {
  apartment: coverApartment,
  villa: coverVilla,
  shop: coverShop,
  office: coverOffice,
  land: coverLand,
};

/** عکس پیش‌فرض نوع ملک تا وقتی عکس واقعی نیامده. */
export function Cover({ kind, style }: { kind: PropertyKind; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <View style={[{ backgroundColor: c.sunk, overflow: 'hidden' }, style]}>
      <Image source={covers[kind]} style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]} resizeMode="cover" />
    </View>
  );
}

export function Card({ children, style, onPress, label }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; label?: string }) {
  const c = useColors();
  const base = [s.card, { backgroundColor: c.paper, borderColor: c.line }, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [base, pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}
    >
      {children}
    </Pressable>
  );
}

export function Button({
  title,
  onPress,
  kind = 'pri',
  icon,
  disabled,
}: {
  title: string;
  onPress: () => void;
  kind?: 'pri' | 'ghost';
  icon?: IconName;
  disabled?: boolean;
}) {
  const c = useColors();
  const pri = kind === 'pri';
  const fg = pri ? c.priInk : c.ink;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        s.btn,
        { backgroundColor: pri ? c.pri : c.paper, borderColor: pri ? c.pri : c.line2, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
      ]}
    >
      {icon && <Icon name={icon} size={18} color={fg} />}
      <T w="semibold" color={fg}>
        {title}
      </T>
    </Pressable>
  );
}

/** گزینه‌های کنار هم (مثل Segmented وب). */
export function Segmented<V extends string>({
  value,
  options,
  onChange,
  tight,
  dense,
  small,
  fit,
  stack,
}: {
  /** ستون‌های برابر، آیکون بالای نوشته (set-seg وب روی گوشی: بخش‌های تنظیمات، پوسته، اندازهٔ نوشته) */
  stack?: boolean;
  /** به اندازهٔ محتوا، با شکستن به سطر بعد اگر جا نشد */
  fit?: boolean;
  /** کوچک و به اندازهٔ محتوا (انتخاب سنجهٔ نمودار گزارش) */
  small?: boolean;
  /** ستون‌های برابر با فاصلهٔ کم (برگهٔ قرار روی گوشی) تا برچسب بلند بریده نشود */
  dense?: boolean;
  value: V;
  options: Array<{ value: V; label: string; icon?: IconName; iconSize?: number }>;
  onChange: (v: V) => void;
  /** گزینه‌های زیاد در یک ردیف (نوع ملک): فاصلهٔ کمتر تا هیچ‌کدام دو خط نشود */
  tight?: boolean;
}) {
  const c = useColors();
  return (
    <View style={[s.seg, { backgroundColor: c.sunk }, (small || fit) && { alignSelf: 'flex-start' }, fit && { flexWrap: 'wrap' }]} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[
              s.segItem,
              tight && { flex: undefined, flexGrow: 1, flexBasis: 'auto', paddingHorizontal: 8 },
              dense && { paddingHorizontal: 4 },
              small && { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', height: 32, paddingHorizontal: 12 },
              fit && { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', flexDirection: 'row', gap: 6 },
              stack && { flexDirection: 'column', gap: 4, height: undefined, minHeight: 58, paddingVertical: 7, paddingHorizontal: 4 },
              on && { backgroundColor: c.paper, borderColor: c.line, shadowOpacity: 0.08 },
            ]}
          >
            {o.icon && <Icon name={o.icon} size={o.iconSize ?? 16} color={on ? c.ink : c.ink2} />}
            <T
              size={small || stack ? 13.5 : 14.5}
              w={on ? 'bold' : stack ? 'regular' : 'medium'}
              color={on ? c.ink : c.ink2}
              numberOfLines={stack ? 2 : 1}
              style={stack ? { textAlign: 'center', lineHeight: 18 } : undefined}
            >
              {o.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SectionTitle({ children, extra }: { children: ReactNode; extra?: ReactNode }) {
  return (
    <View style={s.secT}>
      <T w="bold" size={17}>
        {children}
      </T>
      {extra}
    </View>
  );
}

export function Empty({ text }: { text: string }) {
  const c = useColors();
  return (
    <View style={[s.empty, { borderColor: c.line2 }]}>
      <T color={c.mute} style={{ textAlign: 'center' }}>
        {text}
      </T>
    </View>
  );
}

const s = StyleSheet.create({
  plq: {
    minWidth: 50,
    height: 28,
    paddingHorizontal: 9,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  plqS: { minWidth: 40, height: 22, paddingHorizontal: 6, borderRadius: 6 },
  plqL: { height: 44, minWidth: 78, borderRadius: 12, paddingHorizontal: 14 },
  card: { borderRadius: radius.l, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 50,
    paddingHorizontal: 18,
    borderRadius: radius.m,
    borderWidth: 1,
  },
  seg: { flexDirection: 'row', padding: 3, borderRadius: 12, gap: 2 },
  segItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: 'transparent',
    shadowColor: '#000',
    shadowOpacity: 0,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  secT: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  empty: { padding: 24, borderRadius: radius.l, borderWidth: 1, borderStyle: 'dashed', alignItems: 'center' },
});

/** چک‌باکس گرد‌گوشه (CheckBox وب). */
export function CheckBox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => onChange(!checked)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      hitSlop={10}
      style={{
        width: 24,
        height: 24,
        borderRadius: 7,
        borderWidth: 1.5,
        borderColor: checked ? c.pri : c.line2,
        backgroundColor: checked ? c.pri : c.paper,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {checked && <Icon name="check" size={16} color={c.priInk} thick />}
    </Pressable>
  );
}
