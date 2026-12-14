import { useId } from 'react';

/** تصویر پیش‌فرض حساب در نوار بالای گوشی، به جای حرف اول اسم (خواستهٔ مهدی). ساده و آرام، هم‌خانوادهٔ کاشی‌های آیکون برنامه؛ رنگ‌ها از توکن‌ها. */
export function DefaultAvatar() {
  const id = useId();
  const clipId = `${id}-c`;
  const bodyId = `${id}-b`;

  return (
    <svg width="100%" height="100%" viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <clipPath id={clipId}>
          <circle cx="32" cy="32" r="32" />
        </clipPath>
        <linearGradient id={bodyId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" style={{ stopColor: 'var(--pri-text)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--pri-text)' }} stopOpacity={0.7} />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect width="64" height="64" fill="var(--pri-tint)" />
        <circle cx="32" cy="25" r="11" fill={`url(#${bodyId})`} />
        <path d="M11 64c0-13 9.4-22 21-22s21 9 21 22Z" fill={`url(#${bodyId})`} />
      </g>
    </svg>
  );
}
