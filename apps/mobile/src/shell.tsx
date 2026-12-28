import type { ReactNode, Ref } from 'react';
import { Animated, Modal, Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { router, Stack, useCanGoBack, usePathname, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { iconPaths, type IconName } from '@kelid/ui/icons';
import { useMotionValue } from './motion';
import { DefaultAvatar, NewFileIcon } from './art';
import { Icon, T } from './ui';
import { useColors } from './theme';

// قاب نسخهٔ گوشی وب (apps/web/src/layout/Shell.tsx و app.css زیر ۷۶۷px)، مثل اپ بانک بلو:
// نوار بالا با تصویر حساب و دکمه‌های کوچک، نوار پایین با پنج زبانه و «بخش‌ها» وسطش.

export const TABS = [
  { name: 'index', path: '/', icon: 'today', label: 'امروز', sf: { default: 'house', selected: 'house.fill' } },
  { name: 'files', path: '/files', icon: 'files', label: 'فایل‌ها', sf: { default: 'folder', selected: 'folder.fill' } },
  { name: '(menu)', path: '/menu', icon: 'grid', label: 'بخش‌ها', sf: { default: 'square.grid.2x2', selected: 'square.grid.2x2.fill' } },
  { name: 'clients', path: '/clients', icon: 'users', label: 'مشتری‌ها', sf: { default: 'person.2', selected: 'person.2.fill' } },
  { name: '(settings)', path: '/settings', icon: 'set', label: 'تنظیمات', sf: { default: 'gearshape', selected: 'gearshape.fill' } },
] as const;

/** بخش‌های اصلی؛ «برگشت» فقط بعد از رفتن به صفحهٔ تازه می‌آید (مثل وب). */
const SECTIONS = new Set<string>(TABS.map((tab) => tab.path));

/** صفحه‌های فرعی هر زبانه در همان زبانه باز می‌شوند تا سابقهٔ برگشت آن حفظ شود. */
export function TabStack() {
  const c = useColors();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.paper } }} />;
}

/** گزینهٔ فعال نسخهٔ توپُر آیکونش را نشان می‌دهد، اگر داشته باشد. */
function filled(icon: IconName): IconName {
  const on = `${icon}On`;
  return on in iconPaths ? (on as IconName) : icon;
}

export const TAB_BAR_HEIGHT = 68;

export function TabBar() {
  const c = useColors();
  const bottom = useSafeAreaInsets().bottom;
  const path = usePathname();
  // زبانهٔ روشن: تنظیمات خودش زبانه است؛ بقیهٔ بخش‌های بیرون از نوار زیر «بخش‌ها»
  const own = TABS.find((t) => t.path === path || path.startsWith(`${t.path}/`))?.path;
  const tab = path.startsWith('/account/') ? '/settings' : own ?? '/menu';
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        height: TAB_BAR_HEIGHT + bottom,
        paddingHorizontal: 6,
        paddingBottom: bottom,
        backgroundColor: c.paper,
        borderTopWidth: 1,
        borderTopColor: c.line,
      }}
    >
      {TABS.map((t) => {
        const on = t.path === tab;
        return (
          <Pressable
            key={t.path}
            onPress={() => router.navigate(t.path)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t.label}
            style={{ flex: 1, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 3, paddingTop: 4 }}
          >
            <Icon name={on ? filled(t.icon) : t.icon} color={on ? c.ink : c.mute} />
            <T size={13} w="semibold" color={on ? c.ink : c.mute} style={{ lineHeight: 19 }} numberOfLines={1}>
              {t.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** نوار بالای همهٔ صفحه‌ها (مثل بلو): تصویر حساب راست، «فایل جدید» و جستجو چپ. */
export function TopBar() {
  const c = useColors();
  const top = useSafeAreaInsets().top;
  const icon = (label: string, onPress: () => void, child: ReactNode) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.sunk : 'transparent' })}
    >
      {child}
    </Pressable>
  );
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 12,
        paddingTop: Math.max(10, top),
        paddingBottom: 10,
        backgroundColor: c.paper,
        borderBottomWidth: 1,
        borderBottomColor: c.line,
      }}
    >
      <Pressable
        onPress={() => router.navigate('/settings')}
        accessibilityRole="link"
        accessibilityLabel="حساب و تنظیمات"
        style={{ width: 42, height: 42, borderRadius: 21, overflow: 'hidden', borderWidth: 1, borderColor: c.line }}
      >
        <DefaultAvatar size={40} />
      </Pressable>
      <View style={{ flex: 1 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        {icon('ثبت فایل جدید', () => router.push('/add'), <NewFileIcon />)}
        {icon('جستجو', () => router.push('/search'), <Icon name="search" color={c.ink2} />)}
      </View>
    </View>
  );
}

/** برگهٔ پایین‌آمدنی گوشی (PhoneSheet وب): عنوان، دکمهٔ بستن گرد، و محتوا. */
export function Sheet({
  title,
  onClose,
  children,
  action,
  head,
  tall,
  scrollRef,
  stickyHeaderIndices,
}: {
  scrollRef?: Ref<ScrollViewInstance>;
  stickyHeaderIndices?: number[];
  /** تقریباً تمام‌قد (فهرست‌های بلند با جستجو، مثل kp-sheet.tall وب) */
  tall?: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  action?: ReactNode;
  /** بالای فهرست و بیرون از اسکرول (مثل جعبهٔ جستجوی Select وب) */
  head?: ReactNode;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const bottom = insets.bottom;
  const y = useMotionValue(0, 260, 1);
  const fade = useMotionValue(1, 180, 0);
  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.38)', opacity: fade }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="بستن" />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          ...(tall ? { top: insets.top + 10 } : { maxHeight: '78%' }),
          backgroundColor: c.paper,
          borderTopLeftRadius: 22,
          borderTopRightRadius: 22,
          paddingBottom: bottom,
          transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [0, 600] }) }],
        }}
      >
        <View style={{ width: 40, height: 5, marginTop: 8, alignSelf: 'center', borderRadius: 99, backgroundColor: c.line2 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 8 }}>
          <T w="bold" size={18} style={{ flex: 1 }} accessibilityRole="header">
            {title}
          </T>
          {action}
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="بستن"
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.sunk, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="x" size={16} color={c.ink} />
          </Pressable>
        </View>
        {head}
        <ScrollView ref={scrollRef} bounces={false} keyboardShouldPersistTaps="handled"
          stickyHeaderIndices={stickyHeaderIndices} automaticallyAdjustKeyboardInsets={!!scrollRef}>
          {children}
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

/**
 * دکمهٔ «برگشت» (btn-back وب): به صفحهٔ قبلی، یا اگر مستقیم آمده‌ایم به `to`.
 * exit: فرم تمام‌صفحه (FormExit وب)؛ بی صفحهٔ قبلی «بستن» با ضربدر می‌شود.
 */
export function BackButton({ to = '/', onPress, exit }: { to?: Href; onPress?: () => void; exit?: boolean }) {
  const c = useColors();
  const can = useCanGoBack();
  const close = exit && !can;
  return (
    <Pressable
      onPress={onPress ?? (() => (router.canGoBack() ? router.back() : router.navigate(to)))}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        height: 44,
        paddingLeft: 14,
        paddingRight: 16,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: c.line2,
        backgroundColor: pressed ? c.line : c.sunk,
      })}
    >
      <Icon name={close ? 'x' : 'back'} size={16} color={c.priText} />
      <T w="bold">{close ? 'بستن' : 'برگشت'}</T>
    </Pressable>
  );
}

/** «برگشت» بالای صفحه‌هایی که با زدن روی چیزی باز شده‌اند (TopBack وب). */
export function PageBack({ to = '/' }: { to?: Href }) {
  const path = usePathname();
  const can = useCanGoBack();
  // فقط وقتی از جای دیگری در برنامه آمده‌ایم؛ صفحه‌ای که مستقیم باز شده برگشت ندارد (مثل وب)
  if (SECTIONS.has(path) || !can) return null;
  return (
    <View style={{ flexDirection: 'row', paddingHorizontal: 16, paddingTop: 12, marginBottom: -6 }}>
      <BackButton to={to} />
    </View>
  );
}

/** سرصفحه (.hd وب روی گوشی): خط کوچک بالای عنوان، عنوان ۲۴، توضیح، و دکمهٔ کنار. */
export function PageHead({ eyebrow, title, sub, action, gap = 2 }: { eyebrow?: string; title: string; sub?: ReactNode; action?: ReactNode; gap?: number }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 12, paddingTop: 18, paddingHorizontal: 16, paddingBottom: 12 }}>
      <View style={{ flex: 1, minWidth: 180, gap }}>
        {!!eyebrow && <Eyebrow text={eyebrow} />}
        <T w="bold" size={24} style={{ lineHeight: 34 }} accessibilityRole="header">
          {title}
        </T>
        {typeof sub === 'string' ? (
          <T size={14} color={c.mute}>
            {sub}
          </T>
        ) : (
          sub
        )}
      </View>
      {action}
    </View>
  );
}

/** «— تقویم»: نوشتهٔ کوچک با خط برنجی کنارش (.eb وب). */
export function Eyebrow({ text }: { text: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ width: 16, height: 1, backgroundColor: c.brass }} />
      <T size={13} w="semibold" color={c.mute}>
        {text}
      </T>
    </View>
  );
}
