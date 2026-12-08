import { useId } from 'react';

/** تصویر پیش‌فرض حساب در نوار بالای گوشی، به جای حرف اول اسم (طراحی با Codex، خواستهٔ مهدی). رنگ‌ها از توکن‌ها. */
export function DefaultAvatar() {
  const id = useId();
  const clipId = `${id}-circle`;
  const lightId = `${id}-light`;

  return (
    <svg width="100%" height="100%" viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <clipPath id={clipId}>
          <circle cx="32" cy="32" r="32" />
        </clipPath>
        <radialGradient id={lightId} cx="50%" cy="50%" r="51%" fx="29%" fy="22%">
          <stop offset="0%" style={{ stopColor: 'var(--paper)' }} stopOpacity={0.46} />
          <stop offset="76%" style={{ stopColor: 'var(--full)' }} stopOpacity={0} />
          <stop offset="100%" style={{ stopColor: 'var(--full)' }} stopOpacity={0.28} />
        </radialGradient>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect width="64" height="64" fill="var(--pri-tint)" />
        <path d="M7 65c1-10 6-18 16-21l9-3 9 3c10 3 15 11 16 21Z" fill="var(--pri)" />
        <path d="M9 65c10-2 18-7 23-15 3 6 10 12 21 15Z" fill="var(--full)" opacity={0.36} />
        <path d="M26 34h12v9c0 4-3 7-6 7s-6-3-6-7Z" fill="var(--brass)" opacity={0.82} />
        <path d="M32 12c8 0 13 5 13 13 0 9-6 16-13 16s-13-7-13-16c0-8 5-13 13-13Z" fill="var(--brass)" />
        <rect width="64" height="64" fill={`url(#${lightId})`} />
      </g>
    </svg>
  );
}
