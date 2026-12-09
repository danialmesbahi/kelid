import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Modal, Pressable, ScrollView, View, AccessibilityInfo } from 'react-native';
import { router, usePathname, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { iconPaths, type IconName } from '@kelid/ui/icons';
import { useAuth } from './auth/AuthContext';
import { Logo } from './logo';
import { Icon, T } from './ui';
import { useColors } from './theme';

// قاب نسخهٔ گوشی وب (apps/web/src/layout/Shell.tsx و app.css زیر ۷۶۷px): نوار بالا با «منو» و جستجو،
// نوار پایین با چهار بخش و دکمهٔ + وسطش، و برگهٔ منو برای بقیهٔ بخش‌ها.

export const TABS: Array<{ to: Href; path: string; icon: IconName; label: string }> = [
  { to: '/', path: '/', icon: 'today', label: 'امروز' },
  { to: '/files', path: '/files', icon: 'files', label: 'فایل‌ها' },
  { to: '/clients', path: '/clients', icon: 'users', label: 'مشتری‌ها' },
  { to: '/calendar', path: '/calendar', icon: 'cal', label: 'تقویم' },
];

/** بخش‌هایی که از منو یا نوار پایین باز می‌شوند؛ «برگشت» فقط بعد از رفتن به صفحهٔ تازه می‌آید (مثل وب). */
const SECTIONS = new Set(['/', '/files', '/clients', '/calendar', '/deals', '/reports', '/settings', '/plans']);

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
  const tab = TABS.filter((t) => (t.path === '/' ? path === '/' : path.startsWith(t.path))).pop()?.path;
  // فرم‌های تمام‌صفحه نوار پایین ندارند؛ دکمهٔ ثبت جایش است
  if (path === '/add' || path === '/clients/new' || /\/edit$/.test(path)) return null;
  const item = (t: (typeof TABS)[number]) => {
    const on = t.path === tab;
    return (
      <Pressable
        key={t.path}
        onPress={() => router.navigate(t.to)}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        accessibilityLabel={t.label}
        style={{ flex: 1, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 3, paddingTop: 4 }}
      >
        <Icon name={on ? filled(t.icon) : t.icon} color={on ? c.ink : c.mute} />
        <T size={12} w="semibold" color={on ? c.ink : c.mute} style={{ lineHeight: 18 }}>
          {t.label}
        </T>
      </Pressable>
    );
  };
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
      {TABS.slice(0, 2).map(item)}
      <Pressable
        onPress={() => router.push('/add')}
        accessibilityRole="button"
        accessibilityLabel="ثبت فایل جدید"
        style={({ pressed }) => ({
          width: 56,
          height: 56,
          marginTop: -16,
          marginHorizontal: 6,
          borderRadius: 18,
          backgroundColor: c.pri,
          alignItems: 'center',
          justifyContent: 'center',
          shadowColor: c.pri,
          shadowOpacity: 0.5,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 10 },
          transform: [{ scale: pressed ? 0.96 : 1 }],
        })}
      >
        <Icon name="plus" size={28} color={c.priInk} thick />
      </Pressable>
      {TABS.slice(2).map(item)}
    </View>
  );
}

/** نوار بالای همهٔ صفحه‌ها: «منو» با نوشته (نه فقط آیکون) و جعبهٔ جستجو. */
export function TopBar() {
  const c = useColors();
  const top = useSafeAreaInsets().top;
  const [more, setMore] = useState(false);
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
        onPress={() => setMore(true)}
        accessibilityRole="button"
        accessibilityLabel="منو"
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          height: 44,
          paddingHorizontal: 14,
          borderRadius: 99,
          borderWidth: 1,
          borderColor: c.line2,
          backgroundColor: pressed ? c.sunk : c.paper,
        })}
      >
        <Icon name="grid" size={16} color={c.priText} />
        <T w="bold" size={15}>
          منو
        </T>
      </Pressable>
      <Pressable
        onPress={() => router.push('/search')}
        accessibilityRole="search"
        accessibilityLabel="جستجو"
        style={{
          flexGrow: 1,
          flexShrink: 1,
          flexBasis: 218,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          height: 44,
          paddingHorizontal: 14,
          borderRadius: 12,
          backgroundColor: c.sunk,
        }}
      >
        <Icon name="search" color={c.mute} />
        <T size={15} color={c.mute} numberOfLines={1} style={{ flex: 1 }}>
          جستجوی فایل، مشتری و کار
        </T>
      </Pressable>
      {/* مثل وب: فضای اضافه بین جعبهٔ جستجو و لبه پخش می‌شود */}
      <View style={{ flexGrow: 1, flexBasis: 0 }} />
      {more && <MoreSheet onClose={() => setMore(false)} />}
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
}: {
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
  const y = useRef(new Animated.Value(1)).current;
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      const d = reduce ? 0 : 260;
      Animated.parallel([
        Animated.timing(y, { toValue: 0, duration: d, useNativeDriver: true }),
        Animated.timing(fade, { toValue: 1, duration: d, useNativeDriver: true }),
      ]).start();
    });
  }, [y, fade]);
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
        <ScrollView bounces={false} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

/** منوی گوشی: بخش‌هایی که در نوار پایین جا نشده‌اند، هر کدام با یک خط توضیح. */
export function MoreSheet({ onClose }: { onClose: () => void }) {
  const c = useColors();
  const { session } = useAuth();
  const path = usePathname();
  const items: Array<{ to: Href; icon: IconName; label: string; hint: string }> = [
    { to: '/deals', icon: 'deal', label: 'قراردادها', hint: 'امضاها، کمیسیون و پرداخت‌ها' },
    { to: '/reports', icon: 'chart', label: 'گزارش‌ها', hint: 'درآمد، معامله‌ها و محله‌های پرکار' },
    ...(session ? [{ to: '/plans' as Href, icon: 'card' as const, label: 'اشتراک', hint: 'پلن دفتر و تمدید' }] : []),
    { to: '/settings', icon: 'set', label: 'تنظیمات', hint: 'دفتر، همکاران، نوشته و رنگ صفحه' },
  ];
  return (
    <Sheet title="منو" onClose={onClose}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          marginHorizontal: 16,
          marginTop: 2,
          marginBottom: 10,
          paddingVertical: 12,
          paddingHorizontal: 14,
          borderRadius: 16,
          backgroundColor: c.paper2,
          borderWidth: 1,
          borderColor: c.line,
        }}
      >
        <Logo size={40} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T w="bold" numberOfLines={1}>
            {session?.office.name || 'دفتر املاک'}
          </T>
          {!!session?.user.name && (
            <T size={13} color={c.mute} numberOfLines={1}>
              {session.user.name}
            </T>
          )}
        </View>
      </View>
      <View style={{ paddingHorizontal: 10 }}>
        {items.map((n, i) => {
          const on = path.startsWith(String(n.to));
          return (
            <Pressable
              key={n.label}
              onPress={() => {
                onClose();
                router.navigate(n.to);
              }}
              accessibilityRole="link"
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                minHeight: 62,
                paddingVertical: 8,
                paddingHorizontal: 8,
                borderRadius: 14,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: c.line,
                backgroundColor: pressed ? c.sunk : 'transparent',
              })}
            >
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: c.priTint, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={n.icon} color={c.priText} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T w="bold" size={16} color={on ? c.priText : c.ink}>
                  {n.label}
                </T>
                <T size={13} color={c.mute}>
                  {n.hint}
                </T>
              </View>
              <Icon name="chl" size={16} color={c.faint} />
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

/** دکمهٔ «برگشت» (btn-back وب): به صفحهٔ قبلی، یا اگر مستقیم آمده‌ایم به `to`. */
export function BackButton({ to = '/', onPress }: { to?: Href; onPress?: () => void }) {
  const c = useColors();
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
      <Icon name="back" size={16} color={c.priText} />
      <T w="bold">برگشت</T>
    </Pressable>
  );
}

/** «برگشت» بالای صفحه‌هایی که با زدن روی چیزی باز شده‌اند (TopBack وب). */
export function PageBack({ to = '/' }: { to?: Href }) {
  const path = usePathname();
  if (SECTIONS.has(path)) return null;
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
