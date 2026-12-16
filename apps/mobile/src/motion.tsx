import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, useAnimatedValue, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useColors } from './theme';

// زمان و منحنی حرکت‌ها از motion.css؛ تنظیم سیستم برای همهٔ کنترل‌ها یک بار خوانده می‌شود.
const easeOut = Easing.bezier(0.2, 0.8, 0.2, 1);
const ReducedMotion = createContext(true);
export const useReducedMotion = () => useContext(ReducedMotion);

export function MotionProvider({ children }: { children: ReactNode }) {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let pending = true;
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => {
      pending = false;
      setReduced(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled().catch(() => true).then((value) => {
      if (pending) setReduced(value);
    });
    return () => {
      pending = false;
      sub.remove();
    };
  }, []);
  return <ReducedMotion.Provider value={reduced}>{children}</ReducedMotion.Provider>;
}

/** کنترل‌های از قبل انتخاب‌شده هنگام باز شدن صفحه دوباره تیک نمی‌خورند. */
export function useMotionValue(target: number, duration = 240, initial = target, native = true) {
  const reduced = useReducedMotion();
  const value = useAnimatedValue(reduced ? target : initial);
  const previous = useRef<number | null>(reduced ? target : initial);
  useEffect(() => {
    if (reduced) value.setValue(target);
    else if (previous.current !== target) {
      const animation = Animated.timing(value, { toValue: target, duration, easing: easeOut, useNativeDriver: native });
      previous.current = null;
      animation.start(({ finished }) => {
        if (finished) previous.current = target;
      });
      return () => animation.stop();
    }
    previous.current = target;
  }, [duration, native, reduced, target, value]);
  return value;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** بازخورد لمس بدون تغییر ابعاد چیدمان یا معطل کردن رویداد اصلی. */
export function Tap({ style, onPressIn, onPressOut, pressedScale = 0.96, ...props }: PressableProps & { pressedScale?: number }) {
  const [pressed, setPressed] = useState(false);
  const scale = useMotionValue(pressed ? pressedScale : 1, pressed ? 80 : 180);
  return (
    <AnimatedPressable
      {...props}
      onPressIn={(event) => {
        setPressed(true);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        onPressOut?.(event);
      }}
      style={[typeof style === 'function' ? style({ pressed }) : style, { transform: [{ scale }] }]}
    />
  );
}

/** زمینهٔ انتخاب از اندازهٔ واقعی گزینه پیروی می‌کند، حتی وقتی گزینه‌ها دو ردیف شده‌اند. */
export function Selection({ active }: { active: boolean }) {
  const c = useColors();
  const v = useMotionValue(active ? 1 : 0, 180);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: -1,
        bottom: -1,
        left: -1,
        right: -1,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: c.line,
        backgroundColor: c.paper,
        opacity: v,
        transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }],
      }}
    />
  );
}

export function Reveal({ children, style, pop = false }: { children: ReactNode; style?: StyleProp<ViewStyle>; pop?: boolean }) {
  const v = useMotionValue(1, pop ? 300 : 220, 0);
  const transform = pop
    ? [{ scale: v.interpolate({ inputRange: [0, 0.75, 1], outputRange: [0.6, 1.12, 1] }) }]
    : [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }];
  return <Animated.View style={[style, { transform, opacity: v }]}>{children}</Animated.View>;
}

export function Turn({ open, children }: { open: boolean; children: ReactNode }) {
  const v = useMotionValue(open ? 1 : 0);
  return <Animated.View style={{ transform: [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>{children}</Animated.View>;
}

export function ProgressFill({ fraction, color }: { fraction: number; color: string }) {
  const v = useMotionValue(fraction, 300, fraction, false);
  return (
    <Animated.View
      style={{ width: v.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }), height: '100%', borderRadius: 99, backgroundColor: color }}
    />
  );
}

const TickPath = Animated.createAnimatedComponent(Path);

/** مسیر تیکِ سیستم طراحی به‌تدریج رسم می‌شود. فاز خروج مسیر را برعکس طی می‌کند. */
export function CheckIndicator({ checked, size = 24 }: { checked: boolean; size?: number }) {
  const c = useColors();
  // تغییر طول خط SVG به درایور جاوااسکریپت نیاز دارد.
  const v = useMotionValue(checked ? 1 : 0, checked ? 260 : 150, Number(checked), false);
  const fill = v.interpolate({ inputRange: [0, 0.65], outputRange: [0, 1], extrapolate: 'clamp' });
  const scale = v.interpolate({ inputRange: [0, 0.22, 0.8, 1], outputRange: [1, 0.85, 1.1, 1] });
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        width: size,
        height: size,
        borderRadius: 7,
        borderWidth: 1.5,
        borderColor: fill.interpolate({ inputRange: [0, 1], outputRange: [c.line2, c.pri] }),
        backgroundColor: fill.interpolate({ inputRange: [0, 1], outputRange: [c.paper, c.pri] }),
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ scale }],
      }}
    >
      <Svg width={size - 8} height={size - 8} viewBox="0 0 20 20">
        <TickPath
          d="M3.5 10l4 4L16.5 5"
          stroke={c.priInk}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          strokeDasharray={[20, 20]}
          strokeDashoffset={v.interpolate({ inputRange: [0, 0.28, 1], outputRange: [20, 20, 0] })}
        />
      </Svg>
    </Animated.View>
  );
}
