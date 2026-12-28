import { useEffect, useState, type ReactNode } from 'react';
import { Animated, View, useAnimatedValue } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useReducedMotion } from './motion';
import { radius, useColors } from './theme';

type Page = 'today' | 'files' | 'folderContents' | 'folders' | 'clients' | 'detail' | 'profile' | 'deal' | 'calendar' | 'reports' | 'deals' | 'plans' | 'form';
type Section = 'results' | 'form' | 'media' | 'block' | 'chips' | 'text';
const row = { flexDirection: 'row', alignItems: 'center', gap: 12 } as const;

// فقط هنگام انتظار نصب می‌شود؛ برای پاسخ سریع یا دادهٔ محلی چشمک نمی‌زند.
function useSlow() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 120);
    return () => clearTimeout(timer);
  }, []);
  return slow;
}

// همهٔ قطعات یک بخش با یک انیمیشن بومی روشن و تیره می‌شوند.
function Pulse({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const opacity = useAnimatedValue(1);
  useEffect(() => {
    if (reduced) {
      opacity.setValue(1);
      return;
    }
    const fade = (toValue: number) => Animated.timing(opacity, { toValue, duration: 720, useNativeDriver: true, isInteraction: false });
    const loop = Animated.loop(Animated.sequence([fade(0.48), fade(1)]));
    loop.start();
    return () => loop.stop();
  }, [opacity, reduced]);
  return (
    <Animated.View accessible accessibilityLabel="در حال بارگذاری" accessibilityState={{ busy: true }} pointerEvents="none" style={{ opacity, gap: 18 }}>
      {children}
    </Animated.View>
  );
}

function Bar({ w = '100%', h = 14, round = false }: { w?: number | `${number}%`; h?: number; round?: boolean }) {
  const c = useColors();
  return <View style={{ width: w, height: h, borderRadius: round ? h / 2 : radius.s, backgroundColor: c.line }} />;
}

function Rows({ count, kind }: { count: number; kind?: 'files' | 'clients' }) {
  return (
    <View style={{ gap: 24 }}>
      {Array.from({ length: count }, (_, i) => (
        <View style={row} key={i}>
          {kind === 'files' ? <Bar w="24%" h={76} /> : kind === 'clients' ? <Bar w={44} h={44} round /> : <Bar w={32} h={32} />}
          <View style={{ flex: 1, gap: 10 }}>
            <Bar w={i % 2 ? '76%' : '64%'} h={16} />
            <Bar w={i % 2 ? '52%' : '66%'} h={11} />
            {kind === 'files' && <Bar w="42%" h={12} />}
          </View>
          <Bar w="18%" h={18} />
        </View>
      ))}
    </View>
  );
}

function Pair({ height }: { height: number }) {
  return (
    <View style={row}>
      {[0, 1].map((i) => (
        <View key={i} style={{ flex: 1 }}>
          <Bar h={height} />
        </View>
      ))}
    </View>
  );
}

function Fields() {
  return (
    <>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ gap: 10 }}>
          <Bar w="28%" />
          <Bar h={46} />
        </View>
      ))}
    </>
  );
}

function Body({ kind }: { kind: Page }) {
  switch (kind) {
    case 'folderContents':
      return (
        <>
          <Bar h={44} />
          {[0, 1, 2, 3].map(i => <Bar key={i} h={136} />)}
        </>
      );
    case 'folders':
      return (
        <>
          <Pair height={44} />
          <Bar w="56%" h={16} />
          <Pair height={216} />
          <Pair height={216} />
        </>
      );
    case 'files':
    case 'clients':
      return (
        <>
          <View style={row}>
            <Bar w="28%" h={38} round />
            <Bar w="26%" h={38} round />
            <Bar w="22%" h={38} round />
          </View>
          <Rows count={7} kind={kind} />
        </>
      );
    case 'calendar':
      return (
        <>
          <View style={{ gap: 6 }}>
            {[0, 1, 2, 3, 4].map((week) => (
              <View key={week} style={{ flexDirection: 'row', gap: 6 }}>
                {Array.from({ length: 7 }, (_, day) => (
                  <View key={day} style={{ flex: 1 }}>
                    <Bar h={40} />
                  </View>
                ))}
              </View>
            ))}
          </View>
          <Rows count={3} />
        </>
      );
    case 'reports':
      return (
        <>
          <Pair height={98} />
          <Pair height={98} />
          <Bar w="36%" h={20} />
          <View style={{ ...row, alignItems: 'flex-end', gap: 8 }}>
            {[48, 76, 62, 120, 108, 91, 142, 79, 112, 87, 125, 156].map((h) => (
              <View key={h} style={{ flex: 1 }}>
                <Bar h={h} />
              </View>
            ))}
          </View>
        </>
      );
    case 'today':
      return (
        <>
          <Pair height={62} />
          <Bar w="32%" h={20} />
          <Pair height={58} />
          <Bar w="34%" h={20} />
          <Rows count={3} />
          <Bar w="38%" h={20} />
          <Rows count={3} />
        </>
      );
    case 'deal':
    case 'detail':
    case 'profile':
      return (
        <>
          {kind === 'profile' ? <Bar w={64} h={64} round /> : kind === 'deal' ? <Bar h={70} /> : <Bar h={216} />}
          <Bar w="65%" h={21} />
          <Bar w="40%" />
          <Pair height={64} />
          <Rows count={3} />
        </>
      );
    case 'form':
      return (
        <>
          <Bar h={128} />
          <Fields />
        </>
      );
    case 'deals':
      return (
        <>
          <Pair height={94} />
          <Bar h={40} />
          <Bar h={136} />
          <Bar h={136} />
        </>
      );
    case 'plans':
      return (
        <>
          <Bar h={92} />
          <Bar h={196} />
          <Bar h={196} />
        </>
      );
  }
}

export function PageSkeleton({ kind, fullScreen = false }: { kind: Page; fullScreen?: boolean }) {
  const c = useColors();
  const slow = useSlow();
  const page = (
    <View style={{ flex: 1, backgroundColor: c.paper, overflow: 'hidden', paddingHorizontal: 16, paddingTop: 20 }}>
      {slow && (
        <Pulse>
          <View style={row}>
            <View style={{ flex: 1, gap: 10 }}>
              <Bar w="54%" h={26} />
              <Bar w="72%" h={12} />
            </View>
            <Bar w="24%" h={40} />
          </View>
          <Body kind={kind} />
        </Pulse>
      )}
    </View>
  );
  return fullScreen ? <SafeAreaView style={{ flex: 1, backgroundColor: c.paper }}>{page}</SafeAreaView> : page;
}

export function SectionSkeleton({ kind, height = 176 }: { kind: Section; height?: number }) {
  const slow = useSlow();
  if (!slow) return null;
  return (
    <Pulse>
      {kind === 'form' && <Fields />}
      {kind === 'results' && <Rows count={4} />}
      {kind === 'block' && <Bar h={64} />}
      {kind === 'media' && <Bar h={height} />}
      {kind === 'text' && (
        <>
          <Bar w="70%" />
          <Bar />
          <Bar w="86%" />
          <Bar w="55%" />
        </>
      )}
      {kind === 'chips' && (
        <View style={{ ...row, padding: 16 }}>
          <Bar w="28%" h={28} round />
          <Bar w="20%" h={28} round />
          <Bar w="24%" h={28} round />
        </View>
      )}
    </Pulse>
  );
}
