import { useId } from 'react';

// آدمک سه‌بعدی ساده: سایهٔ جابه‌جاشده زیر هر شکل، و یک خط روشن برای برجستگی
function Bust({ face }: { face: string }) {
  const shoulders = 'M-16 23c0-8 7-13 16-13s16 5 16 13v1q0 3-4 3h-24q-4 0-4-3Z';

  return (
    <>
      <path d={shoulders} transform="translate(1.5 2)" fill="var(--line2)" />
      <path d={shoulders} fill={face} />
      <path d="M-12 21q1-6 9-8" fill="none" stroke="var(--paper)" strokeWidth="2" opacity=".42" />
      <circle cx="1.2" cy="1.5" r="8.5" fill="var(--line2)" />
      <circle r="8.5" fill={face} />
      <path d="M-5.5-1.5q.8-4 5-4.5" fill="none" stroke="var(--paper)" strokeWidth="1.8" opacity=".5" />
    </>
  );
}

/** تصویر سه‌بعدی هر پلن بر اساس تعداد نفرات؛ رنگ‌ها از توکن‌ها می‌آیند تا حالت تیره هم درست باشد. */
export function PlanArt({ seats }: { seats: number }) {
  // شناسهٔ یکتا تا گرادیان‌های چند کارت روی یک صفحه با هم قاطی نشوند
  const instance = useId();
  const plan = seats <= 1 ? 'solo' : seats <= 5 ? 'office' : 'large';
  const prefix = `plan-${plan}-${instance}`;
  const face = `url(#${prefix}-face)`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width="100%"
      height="100%"
      aria-hidden="true"
      focusable="false"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <linearGradient id={`${prefix}-face`} x1="15%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" style={{ stopColor: 'var(--pri)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--full)' }} />
        </linearGradient>
        <radialGradient id={`${prefix}-shadow`}>
          <stop offset="0%" style={{ stopColor: 'var(--ink)' }} stopOpacity=".19" />
          <stop offset="100%" style={{ stopColor: 'var(--ink)' }} stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse cx="32" cy="54" rx="25" ry="5" fill={`url(#${prefix}-shadow)`} />

      {plan === 'solo' && (
        <>
          <g transform="translate(31 20) scale(1.13)">
            <Bust face={face} />
          </g>
          {/* لبهٔ روشن، نشان برنجی را از روی لباس جدا می‌کند */}
          <path d="m41 36 6 2v4q0 4-6 7-6-3-6-7v-4Z" fill="var(--brass)" stroke="var(--paper2)" strokeWidth="1.5" />
          <path d="m38.5 42 1.8 1.8 3.3-3.6" fill="none" stroke="var(--paper)" strokeWidth="2" />
        </>
      )}

      {plan === 'office' && (
        <>
          {/* سرهای کناری بیرون از شانه‌های نفر جلو می‌مانند تا هر سه نفر دیده شوند */}
          <g transform="translate(15 21) scale(.7)">
            <Bust face="var(--brass)" />
          </g>
          <g transform="translate(48 21) scale(.7)">
            <Bust face="var(--full)" />
          </g>
          <g transform="translate(32 26)">
            <Bust face={face} />
          </g>
        </>
      )}

      {plan === 'large' && (
        <>
          <path d="m11 15 15-7 26 6-15 7Z" fill="var(--paper2)" stroke="var(--line2)" strokeWidth="1.5" />
          <path d="m37 21 15-7v33l-15 7Z" fill="var(--pri)" />
          <path d="m37 21 15-7v33l-15 7Z" fill="var(--ink)" opacity=".16" />

          {/* پنجره‌ها و در با شیب نما رسم می‌شوند تا عمق ساختمان در اندازهٔ کوچک هم پیدا باشد */}
          <g transform="matrix(1 .23 0 1 11 15)">
            <rect width="26" height="33" fill={face} />
            <path d="M3 3h19" stroke="var(--paper)" strokeWidth="2" opacity=".45" />
            <g fill="var(--brass)">
              <rect x="4" y="7" width="7" height="5" rx="1" />
              <rect x="15" y="7" width="7" height="5" rx="1" />
              <rect x="4" y="16" width="7" height="5" rx="1" />
              <rect x="15" y="16" width="7" height="5" rx="1" />
            </g>
            <path d="M9 33v-7q0-1 1-1h6q1 0 1 1v7Z" fill="var(--paper2)" />
          </g>
          <path d="m41 25 7-3v5l-7 3Zm0 9 7-3v5l-7 3Z" fill="var(--brass)" />

          <g transform="translate(50 41) scale(.47)">
            <Bust face="var(--pri-text)" />
          </g>
        </>
      )}
    </svg>
  );
}
