import { useId } from 'react';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, LinearGradient, Mask, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useColors } from './theme';

// نگاره‌های نوار بالا و «بخش‌ها»ی نسخهٔ گوشی وب (DefaultAvatar، NewFileIcon و SectionArt در apps/web)؛ رنگ‌ها از توکن‌ها.

/** شناسهٔ یکتا برای گرادیان‌ها؛ «:» در url(#…) دردسر دارد. */
function useSvgId(): string {
  return useId().replace(/[^a-zA-Z0-9_-]/g, '');
}

/** تصویر پیش‌فرض حساب در نوار بالا، به جای حرف اول اسم. */
export function DefaultAvatar({ size = 42 }: { size?: number }) {
  const c = useColors();
  const id = useSvgId();
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Defs>
        <ClipPath id={`${id}c`}>
          <Circle cx="32" cy="32" r="32" />
        </ClipPath>
        <LinearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={c.priText} />
          <Stop offset="1" stopColor={c.priText} stopOpacity={0.7} />
        </LinearGradient>
      </Defs>
      <G clipPath={`url(#${id}c)`}>
        <Rect width="64" height="64" fill={c.priTint} />
        <Circle cx="32" cy="25" r="11" fill={`url(#${id}b)`} />
        <Path d="M11 64c0-13 9.4-22 21-22s21 9 21 22Z" fill={`url(#${id}b)`} />
      </G>
    </Svg>
  );
}

/** آیکون «فایل جدید»: برگهٔ فایل و نشان «+» روی هم، با برش دور نشان. */
export function NewFileIcon({ size = 32 }: { size?: number }) {
  const c = useColors();
  const id = useSvgId();
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Defs>
        <LinearGradient id={`${id}P`} x1="0" y1="0" x2="0.7" y2="1">
          <Stop offset="0" stopColor={c.paper} />
          <Stop offset="1" stopColor={c.priTint} />
        </LinearGradient>
        <LinearGradient id={`${id}F`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={c.priTint} />
          <Stop offset="1" stopColor={c.priText} stopOpacity={0.55} />
        </LinearGradient>
        <LinearGradient id={`${id}B`} x1="0.2" y1="0" x2="0.8" y2="1">
          <Stop offset="0" stopColor={c.priText} />
          <Stop offset="1" stopColor={c.pri} />
        </LinearGradient>
        <RadialGradient id={`${id}G`} cx="0.35" cy="0.25" r="0.7">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.55} />
          <Stop offset="0.6" stopColor="#FFFFFF" stopOpacity={0} />
        </RadialGradient>
        <Mask id={`${id}M`} x="0" y="0" width="32" height="32" maskUnits="userSpaceOnUse">
          <Rect width="32" height="32" fill="#FFFFFF" />
          <Circle cx="10" cy="22.5" r="9" fill="#000000" />
        </Mask>
      </Defs>
      <G mask={`url(#${id}M)`}>
        <Path
          d="M9.5 3.5h9.2l6.8 6.8v15.2a3 3 0 0 1-3 3H9.5a3 3 0 0 1-3-3V6.5a3 3 0 0 1 3-3Z"
          fill={`url(#${id}P)`}
          stroke={c.priText}
          strokeOpacity={0.45}
          strokeWidth={0.9}
        />
        <Path d="M18.7 3.5v4.8a2 2 0 0 0 2 2h4.8Z" fill={`url(#${id}F)`} />
        <Path d="M11 14h10M11 17.5h10M14 21h7" stroke={c.priText} strokeOpacity={0.5} strokeWidth={1.5} strokeLinecap="round" />
      </G>
      <Circle cx="10" cy="22.5" r="7" fill={`url(#${id}B)`} />
      <Circle cx="10" cy="22.5" r="7" fill={`url(#${id}G)`} />
      <Path d="M10 19v7M6.5 22.5h7" stroke={c.priInk} strokeWidth={2.1} strokeLinecap="round" />
    </Svg>
  );
}

/** آیکون «مشتری جدید»: آدمک و نشان «+» روی هم؛ هم‌سبک «فایل جدید». */
export function NewClientIcon({ size = 32 }: { size?: number }) {
  const c = useColors();
  const id = useSvgId();
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Defs>
        <LinearGradient id={`${id}P`} x1="0" y1="0" x2="0.7" y2="1">
          <Stop offset="0" stopColor={c.paper} />
          <Stop offset="1" stopColor={c.priTint} />
        </LinearGradient>
        <LinearGradient id={`${id}B`} x1="0.2" y1="0" x2="0.8" y2="1">
          <Stop offset="0" stopColor={c.priText} />
          <Stop offset="1" stopColor={c.pri} />
        </LinearGradient>
        <RadialGradient id={`${id}G`} cx="0.35" cy="0.25" r="0.7">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.55} />
          <Stop offset="0.6" stopColor="#FFFFFF" stopOpacity={0} />
        </RadialGradient>
        <Mask id={`${id}M`} x="0" y="0" width="32" height="32" maskUnits="userSpaceOnUse">
          <Rect width="32" height="32" fill="#FFFFFF" />
          <Circle cx="10" cy="22.5" r="9" fill="#000000" />
        </Mask>
      </Defs>
      <G mask={`url(#${id}M)`} stroke={c.priText} strokeOpacity={0.45} strokeWidth={0.9}>
        <Circle cx="18.5" cy="10.5" r="6" fill={`url(#${id}P)`} />
        <Path d="M7.5 28.5c0-6.6 4.9-11 11-11s11 4.4 11 11a1 1 0 0 1-1 1h-20a1 1 0 0 1-1-1Z" fill={`url(#${id}P)`} />
      </G>
      <Circle cx="10" cy="22.5" r="7" fill={`url(#${id}B)`} />
      <Circle cx="10" cy="22.5" r="7" fill={`url(#${id}G)`} />
      <Path d="M10 19v7M6.5 22.5h7" stroke={c.priInk} strokeWidth={2.1} strokeLinecap="round" />
    </Svg>
  );
}

export type SectionName = 'folder' | 'calendar' | 'deals' | 'reports' | 'plan' | 'support';

/** نگاره‌های رنگی کاشی‌های «بخش‌ها» (SectionArt وب). */
export function SectionArt({ name, size = 52 }: { name: SectionName; size?: number }) {
  const c = useColors();
  const id = useSvgId();
  const enamel: Record<SectionName, [string, string]> = {
    folder: [c.pri, c.full],
    calendar: [c.pri, c.full],
    deals: [c.brass, c.pri],
    reports: [c.priText, c.pri],
    plan: [c.pri, c.full],
    support: [c.full, c.pri],
  };
  const [start, end] = enamel[name];
  const face = `url(#${id}face)`;
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" strokeLinecap="round" strokeLinejoin="round">
      <Defs>
        <LinearGradient id={`${id}face`} x1="15%" y1="0%" x2="85%" y2="100%">
          <Stop offset="0" stopColor={start} />
          <Stop offset="1" stopColor={end} />
        </LinearGradient>
        <RadialGradient id={`${id}shadow`}>
          <Stop offset="0" stopColor={c.ink} stopOpacity={0.19} />
          <Stop offset="1" stopColor={c.ink} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx="32" cy="54" rx="25" ry="5" fill={`url(#${id}shadow)`} />

      {name === 'folder' && (
        <G transform="rotate(-7 32 32)">
          <Path d="M9 45V17q0-5 5-5h10l6 6h18q5 0 5 5v22q0 5-5 5H14q-5 0-5-5Z" fill={c.brass} />
          <Rect x="14" y="20" width="35" height="24" rx="3" fill={c.deepInk} />
          <Path d="M11 24h42q4 0 3.5 4l-3 18q-.8 5-6 5H16q-5 0-6-5L7.5 28Q7 24 11 24Z" fill={face} />
          <Path d="M12 31q-1-4 3-4h17" fill="none" stroke={c.paper} strokeWidth="2" opacity=".4" />
          <Path d="m24 37 8-7 8 7m-14-1v8h4v-5h4v5h4v-8" fill="none" stroke={c.brass} strokeWidth="2.6" />
        </G>
      )}

      {name === 'calendar' && (
        <G transform="rotate(-7 32 32)">
          <Rect x="12" y="16" width="42" height="36" rx="7" fill={c.line2} />
          <Rect x="10" y="13" width="42" height="36" rx="7" fill={c.paper2} />
          <Path d="M17 13h28a7 7 0 0 1 7 7v6H10v-6a7 7 0 0 1 7-7Z" fill={face} />
          <Path d="M14 21q0-5 5-5h21" fill="none" stroke={c.paper} strokeOpacity={0.38} strokeWidth={2} />
          <Path d="M21 10v8m20-8v8" stroke={c.brass} strokeWidth={4.5} />
          <Path d="M17 31h6v4h-6zm10 0h6v4h-6zm-10 8h6v4h-6zm10 0h6v4h-6z" fill={c.priText} opacity={0.65} />
          <Rect x="36" y="31" width="11" height="12" rx="3.5" fill={c.brass} />
          <Path d="m39 37 2 2 3.5-4" fill="none" stroke={c.paper} strokeWidth={2} />
        </G>
      )}

      {name === 'deals' && (
        <>
          <Rect x="13" y="12" width="31" height="39" rx="5" transform="rotate(-12 28 32)" fill={c.pri} />
          <G transform="rotate(4 31 31)">
            <Path d="M19 9h18l9 9v28q0 5-5 5H19q-5 0-5-5V14q0-5 5-5Z" fill={c.paper2} stroke={c.line2} strokeWidth={1.5} />
            <Path d="M36 9v6q0 4 4 4h6Z" fill={c.line2} />
            <Path d="M21 22h10" stroke={c.priText} strokeWidth={3.5} />
            <Path d="M21 29h16m-16 5h12" stroke={c.line2} strokeWidth={2.5} />
            <Path d="M21 43q7-9 6-4t7 0" fill="none" stroke={c.priText} strokeWidth={2} />
          </G>
          <G transform="rotate(36 45 32)">
            <Rect x="41" y="12" width="9" height="26" rx="4" fill={face} />
            <Path d="M43.5 17v13" stroke={c.paper} strokeOpacity={0.55} strokeWidth={1.8} />
            <Path d="M41 35h9v4l-4.5 8-4.5-8Z" fill={c.brass} />
            <Path d="m43.6 44 1.9-5 1.9 5-1.9 3Z" fill={c.ink} />
          </G>
        </>
      )}

      {name === 'reports' && (
        <>
          <Path d="m6 46 30-12 22 8v4L28 58 6 50Z" fill={c.line2} />
          <Path d="m6 46 30-12 22 8-30 12Z" fill={c.paper2} />
          <Path d="m36 16 8-4 9 3-8 4Z" fill={c.brass} />
          <Path d="m36 16 9 3v24l-9-3Z" fill={c.full} />
          <Path d="m45 19 8-4v24l-8 4Z" fill={c.full} />
          <Path d="m36 16 9 3v24l-9-3Z" fill={c.paper} opacity={0.18} />
          <Path d="m23 28 8-4 9 3-8 4Z" fill={c.priTint} />
          <Path d="m23 28 9 3v17l-9-3Z" fill={face} />
          <Path d="m32 31 8-4v17l-8 4Z" fill={c.pri} />
          <Path d="m11 39 8-4 9 3-8 4Z" fill={c.brass} />
          <Path d="m11 39 9 3v10l-9-3Z" fill={c.brass} />
          <Path d="m20 42 8-4v10l-8 4Z" fill={c.brass} />
          <Path d="m11 39 8-4 9 3-8 4Z" fill={c.paper} opacity={0.42} />
          <Path d="m20 42 8-4v10l-8 4Z" fill={c.ink} opacity={0.17} />
        </>
      )}

      {name === 'plan' && (
        <>
          <Rect x="12" y="15" width="41" height="30" rx="6" transform="rotate(9 32 30)" fill={c.brass} />
          <G transform="rotate(-9 32 34)">
            <Path d="M15 20h34q6 0 6 6v5a4 4 0 0 0 0 8v5q0 6-6 6H15q-6 0-6-6v-5a4 4 0 0 0 0-8v-5q0-6 6-6Z" fill={face} />
            <Path d="M13 27q0-4 4-4h18" fill="none" stroke={c.paper} strokeWidth={2} opacity={0.42} />
            <Path d="M42 24v3m0 5v3m0 5v5" stroke={c.priTint} strokeWidth={2} opacity={0.72} />
            <Path d="m17 30 6 4 4-7 4 7 6-4-3 11H20Z" fill={c.brass} />
            <Path d="M21 44h12" stroke={c.brass} strokeWidth={2.5} />
            <Path d="m24.5 34.5 2.5-4" stroke={c.paper2} strokeWidth={1.8} opacity={0.64} />
          </G>
        </>
      )}

      {name === 'support' && (
        <>
          <Path d="M34 25h12q11 0 11 11v4q0 6-4 9l2 7-11-5H34q-10 0-10-10v-5q0-11 10-11Z" fill={c.brass} />
          <Path d="M21 13h14q13 0 13 13v4q0 13-13 13h-9l-14 8 2-10q-7-3-7-12v-3q0-13 14-13Z" fill={face} />
          <Path d="M12 24q1-8 11-8h7" fill="none" stroke={c.paper2} strokeWidth={2.5} opacity={0.48} />
          <G fill={c.paper}>
            <Circle cx="18" cy="28" r="2.6" />
            <Circle cx="27" cy="28" r="2.6" />
            <Circle cx="36" cy="28" r="2.6" />
          </G>
        </>
      )}
    </Svg>
  );
}
