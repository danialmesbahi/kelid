import { useEffect, useRef, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, KeyboardAvoidingView, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, T } from './ui';
import { useColors } from './theme';

/**
 * پنجرهٔ وب روی گوشی (کلاس vd): برگه‌ای از پایین با سرتیتر و دکمهٔ بستن، بدنهٔ اسکرول‌شونده و پاورقی ثابت.
 * مسیرش در Stack ریشه transparentModal است تا صفحهٔ قبلی زیر لایهٔ تیره دیده شود.
 */
export function DialogSheet({
  title,
  sub,
  onClose,
  footer,
  tools,
  full,
  children,
}: {
  title: string;
  sub?: string;
  onClose: () => void;
  footer?: ReactNode;
  /** زیر سرتیتر و بیرون از اسکرول (جستجو و فیلترهای «همه معامله‌ها») */
  tools?: ReactNode;
  /** تمام‌قد، حتی وقتی محتوا کم است */
  full?: boolean;
  children: ReactNode;
}) {
  const c = useColors();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const fade = useRef(new Animated.Value(0)).current;
  const y = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      Animated.parallel([
        Animated.timing(fade, { toValue: 1, duration: reduce ? 0 : 180, useNativeDriver: true }),
        Animated.timing(y, { toValue: 0, duration: reduce ? 0 : 340, useNativeDriver: true }),
      ]).start();
    });
  }, [fade, y]);
  const tall = height - Math.max(24, insets.top);
  return (
    <View style={{ flex: 1 }}>
      <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.38)', opacity: fade }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="بستن" />
      </Animated.View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: 'flex-end' }} pointerEvents="box-none">
        <Animated.View
          accessibilityViewIsModal
          style={{
            ...(full ? { height: tall } : { maxHeight: tall }),
            backgroundColor: c.paper,
            borderTopLeftRadius: 22,
            borderTopRightRadius: 22,
            transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [0, 800] }) }],
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              paddingHorizontal: 16,
              paddingTop: 12,
              paddingBottom: 10,
              borderBottomWidth: 1,
              borderColor: c.line,
            }}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <T w="bold" size={19} accessibilityRole="header">
                {title}
              </T>
              {!!sub && (
                <T size={13} color={c.mute}>
                  {sub}
                </T>
              )}
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="بستن"
              style={({ pressed }) => ({
                width: 44,
                height: 44,
                borderRadius: 12,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pressed ? c.sunk : 'transparent',
              })}
            >
              <Icon name="x" color={c.ink} />
            </Pressable>
          </View>
          {tools}
          <ScrollView
            style={full ? { flex: 1 } : undefined}
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 20, gap: 18 }}
            keyboardShouldPersistTaps="handled"
            bounces={false}
          >
            {children}
          </ScrollView>
          {footer && (
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                gap: 8,
                paddingHorizontal: 16,
                paddingTop: 12,
                paddingBottom: Math.max(12, insets.bottom),
                borderTopWidth: 1,
                borderColor: c.line,
              }}
            >
              {footer}
            </View>
          )}
          {!footer && <View style={{ height: insets.bottom }} />}
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

/** دکمه‌های پاورقی پنجره روی گوشی: «انصراف» باریک و خاکستری، دکمهٔ اصلی پهن. */
export function SheetButtons({ label, onSubmit, onCancel, disabled }: { label: string; onSubmit: () => void; onCancel: () => void; disabled?: boolean }) {
  const c = useColors();
  return (
    <>
      <Pressable
        onPress={onCancel}
        accessibilityRole="button"
        style={({ pressed }) => ({
          height: 50,
          paddingHorizontal: 20,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? c.line : c.sunk,
        })}
      >
        <T size={16} w="semibold" color={c.ink2}>
          انصراف
        </T>
      </Pressable>
      <Pressable
        onPress={onSubmit}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        style={({ pressed }) => ({
          flex: 1,
          height: 50,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: c.pri,
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
        })}
      >
        <T size={16} w="semibold" color={c.priInk}>
          {label}
        </T>
      </Pressable>
    </>
  );
}
