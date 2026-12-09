import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T } from './ui';
import { radius, useColors } from './theme';

type Action = { label: string; run: () => void | Promise<void> };
type Toast = { id: number; text: string; action?: Action };
type Show = (text: string, action?: Action) => void;

const Ctx = createContext<Show>(() => {});

/** پیام کوتاه پایین صفحه؛ با «برگرداندن» برای حذف و بایگانی (خواست مالک، مثل وب). */
export function useToast(): Show {
  return useContext(Ctx);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const seq = useRef(0);
  const show = useCallback<Show>((text, action) => setToast({ id: ++seq.current, text, action }), []);
  return (
    <Ctx.Provider value={show}>
      {children}
      {toast && <ToastView key={toast.id} toast={toast} onDone={() => setToast((t) => (t?.id === toast.id ? null : t))} />}
    </Ctx.Provider>
  );
}

function ToastView({ toast, onDone }: { toast: Toast; onDone: () => void }) {
  const c = useColors();
  const bottom = useSafeAreaInsets().bottom;
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    const t = setTimeout(onDone, toast.action ? 6000 : 3000);
    return () => clearTimeout(t);
  }, [fade, onDone, toast.action]);
  return (
    <Animated.View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: 16,
        right: 16,
        bottom: bottom + 70,
        opacity: fade,
        transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
      }}
    >
      <View
        accessibilityLiveRegion="polite"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          backgroundColor: c.deep,
          borderRadius: radius.m,
          paddingHorizontal: 16,
          paddingVertical: 12,
        }}
      >
        <T color={c.deepInk} style={{ flex: 1 }}>
          {toast.text}
        </T>
        {toast.action && (
          <Pressable
            onPress={() => {
              void toast.action?.run();
              onDone();
            }}
            accessibilityRole="button"
            hitSlop={10}
          >
            <T w="bold" color={c.brass}>
              {toast.action.label}
            </T>
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
}
