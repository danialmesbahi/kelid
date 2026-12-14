import { useId } from 'react';

/** آیکون «فایل جدید» نوار بالای گوشی: برگهٔ فایل و نشان «+» روی هم، با برش دور نشان و سایه (خواستهٔ مهدی). رنگ‌ها از توکن‌ها. */
export function NewFileIcon() {
  const id = useId();
  return (
    <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-P`} x1="0" y1="0" x2=".7" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--paper)' }} />
          <stop offset="1" style={{ stopColor: 'var(--pri-tint)' }} />
        </linearGradient>
        <linearGradient id={`${id}-F`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--pri-tint)' }} />
          <stop offset="1" style={{ stopColor: 'var(--pri-text)' }} stopOpacity=".55" />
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
      <g mask={`url(#${id}-M)`} filter={`url(#${id}-S)`}>
        <path
          d="M9.5 3.5h9.2l6.8 6.8v15.2a3 3 0 0 1-3 3H9.5a3 3 0 0 1-3-3V6.5a3 3 0 0 1 3-3Z"
          fill={`url(#${id}-P)`}
          style={{ stroke: 'var(--pri-text)' }}
          strokeOpacity=".45"
          strokeWidth=".9"
        />
        <path d="M18.7 3.5v4.8a2 2 0 0 0 2 2h4.8Z" fill={`url(#${id}-F)`} />
        <path d="M11 14h10M11 17.5h10M14 21h7" style={{ stroke: 'var(--pri-text)' }} strokeOpacity=".5" strokeWidth="1.5" strokeLinecap="round" />
      </g>
      <g filter={`url(#${id}-S)`}>
        <circle cx="10" cy="22.5" r="7" fill={`url(#${id}-B)`} />
        <circle cx="10" cy="22.5" r="7" fill={`url(#${id}-G)`} />
        <path d="M10 19v7M6.5 22.5h7" style={{ stroke: 'var(--pri-ink)' }} strokeWidth="2.1" strokeLinecap="round" />
      </g>
    </svg>
  );
}
