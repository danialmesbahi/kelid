import { useId } from 'react';

/** آیکون «مشتری جدید» در گوشی: آدمک و نشان «+» روی هم، با برش دور نشان و سایه؛ هم‌سبک آیکون «فایل جدید» (خواستهٔ مهدی). رنگ‌ها از توکن‌ها. */
export function NewClientIcon() {
  const id = useId();
  return (
    <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-P`} x1="0" y1="0" x2=".7" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--paper)' }} />
          <stop offset="1" style={{ stopColor: 'var(--pri-tint)' }} />
        </linearGradient>
        <linearGradient id={`${id}-B`} x1=".2" y1="0" x2=".8" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--pri-text)' }} />
          <stop offset="1" style={{ stopColor: 'var(--pri)' }} />
        </linearGradient>
        <radialGradient id={`${id}-G`} cx=".35" cy=".25" r=".7">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity=".55" />
          <stop offset=".6" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>
        <mask id={`${id}-M`}>
          <rect width="32" height="32" fill="#FFFFFF" />
          <circle cx="10" cy="22.5" r="9" fill="#000000" />
        </mask>
        <filter id={`${id}-S`} x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="1.2" stdDeviation="1.1" style={{ floodColor: 'var(--pri)' }} floodOpacity=".35" />
        </filter>
      </defs>
      <g mask={`url(#${id}-M)`} filter={`url(#${id}-S)`} style={{ stroke: 'var(--pri-text)' }} strokeOpacity=".45" strokeWidth=".9">
        <circle cx="18.5" cy="10.5" r="6" fill={`url(#${id}-P)`} />
        <path d="M7.5 28.5c0-6.6 4.9-11 11-11s11 4.4 11 11a1 1 0 0 1-1 1h-20a1 1 0 0 1-1-1Z" fill={`url(#${id}-P)`} />
      </g>
      <g filter={`url(#${id}-S)`}>
        <circle cx="10" cy="22.5" r="7" fill={`url(#${id}-B)`} />
        <circle cx="10" cy="22.5" r="7" fill={`url(#${id}-G)`} />
        <path d="M10 19v7M6.5 22.5h7" style={{ stroke: 'var(--pri-ink)' }} strokeWidth="2.1" strokeLinecap="round" />
      </g>
    </svg>
  );
}
