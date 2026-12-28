import { useId } from 'react';

export type SectionName = 'folder' | 'calendar' | 'deals' | 'reports' | 'plan' | 'support';

// رنگ رویهٔ هر نگاره؛ همه از توکن‌ها تا حالت تیره هم درست باشد
const enamel = {
  folder: ['var(--pri)', 'var(--full)'],
  calendar: ['var(--pri)', 'var(--full)'],
  deals: ['var(--brass)', 'var(--pri)'],
  reports: ['var(--pri-text)', 'var(--pri)'],
  plan: ['var(--pri)', 'var(--full)'],
  support: ['var(--full)', 'var(--pri)'],
} as const;

/** نگاره‌های رنگی و چندلایهٔ کاشی‌های «بخش‌ها» در گوشی. */
export function SectionArt({ name }: { name: SectionName }) {
  const instance = useId();
  const prefix = `section-${name}-${instance}`;
  const face = `url(#${prefix}-face)`;
  const [start, end] = enamel[name];

  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true" focusable="false" strokeLinecap="round" strokeLinejoin="round">
      <defs>
        <linearGradient id={`${prefix}-face`} x1="15%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" style={{ stopColor: start }} />
          <stop offset="100%" style={{ stopColor: end }} />
        </linearGradient>
        <radialGradient id={`${prefix}-shadow`}>
          <stop offset="0%" style={{ stopColor: 'var(--ink)' }} stopOpacity=".19" />
          <stop offset="100%" style={{ stopColor: 'var(--ink)' }} stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse cx="32" cy="54" rx="25" ry="5" fill={`url(#${prefix}-shadow)`} />

      {name === 'folder' && (
        <g transform="rotate(-7 32 32)">
          <path d="M9 45V17q0-5 5-5h10l6 6h18q5 0 5 5v22q0 5-5 5H14q-5 0-5-5Z" fill="var(--brass)" />
          <rect x="14" y="20" width="35" height="24" rx="3" fill="var(--deep-ink)" />
          <path d="M11 24h42q4 0 3.5 4l-3 18q-.8 5-6 5H16q-5 0-6-5L7.5 28Q7 24 11 24Z" fill={face} />
          <path d="M12 31q-1-4 3-4h17" fill="none" stroke="var(--paper)" strokeWidth="2" opacity=".4" />
          <path d="m24 37 8-7 8 7m-14-1v8h4v-5h4v5h4v-8" fill="none" stroke="var(--brass)" strokeWidth="2.6" />
        </g>
      )}

      {name === 'calendar' && (
        <g transform="rotate(-7 32 32)">
          <rect x="12" y="16" width="42" height="36" rx="7" fill="var(--line2)" />
          <rect x="10" y="13" width="42" height="36" rx="7" fill="var(--paper2)" />
          <path d="M17 13h28a7 7 0 0 1 7 7v6H10v-6a7 7 0 0 1 7-7Z" fill={face} />
          <path d="M14 21q0-5 5-5h21" fill="none" stroke="var(--paper)" strokeOpacity=".38" strokeWidth="2" />
          <path d="M21 10v8m20-8v8" stroke="var(--brass)" strokeWidth="4.5" />
          <path d="M17 31h6v4h-6zm10 0h6v4h-6zm-10 8h6v4h-6zm10 0h6v4h-6z" fill="var(--pri-text)" opacity=".65" />
          <rect x="36" y="31" width="11" height="12" rx="3.5" fill="var(--brass)" />
          <path d="m39 37 2 2 3.5-4" fill="none" stroke="var(--paper)" strokeWidth="2" />
        </g>
      )}

      {name === 'deals' && (
        <>
          <rect x="13" y="12" width="31" height="39" rx="5" transform="rotate(-12 28 32)" fill="var(--pri)" />
          <g transform="rotate(4 31 31)">
            <path d="M19 9h18l9 9v28q0 5-5 5H19q-5 0-5-5V14q0-5 5-5Z" fill="var(--paper2)" stroke="var(--line2)" strokeWidth="1.5" />
            <path d="M36 9v6q0 4 4 4h6Z" fill="var(--line2)" />
            <path d="M21 22h10" stroke="var(--pri-text)" strokeWidth="3.5" />
            <path d="M21 29h16m-16 5h12" stroke="var(--line2)" strokeWidth="2.5" />
            <path d="M21 43q7-9 6-4t7 0" fill="none" stroke="var(--pri-text)" strokeWidth="2" />
          </g>
          <g transform="rotate(36 45 32)">
            <rect x="41" y="12" width="9" height="26" rx="4" fill={face} />
            <path d="M43.5 17v13" stroke="var(--paper)" strokeOpacity=".55" strokeWidth="1.8" />
            <path d="M41 35h9v4l-4.5 8-4.5-8Z" fill="var(--brass)" />
            <path d="m43.6 44 1.9-5 1.9 5-1.9 3Z" fill="var(--ink)" />
          </g>
        </>
      )}

      {name === 'reports' && (
        <>
          <path d="m6 46 30-12 22 8v4L28 58 6 50Z" fill="var(--line2)" />
          <path d="m6 46 30-12 22 8-30 12Z" fill="var(--paper2)" />
          <path d="m36 16 8-4 9 3-8 4Z" fill="var(--brass)" />
          <path d="m36 16 9 3v24l-9-3Z" fill="var(--full)" />
          <path d="m45 19 8-4v24l-8 4Z" fill="var(--full)" />
          <path d="m36 16 9 3v24l-9-3Z" fill="var(--paper)" opacity=".18" />
          <path d="m23 28 8-4 9 3-8 4Z" fill="var(--pri-tint)" />
          <path d="m23 28 9 3v17l-9-3Z" fill={face} />
          <path d="m32 31 8-4v17l-8 4Z" fill="var(--pri)" />
          <path d="m11 39 8-4 9 3-8 4Z" fill="var(--brass)" />
          <path d="m11 39 9 3v10l-9-3Z" fill="var(--brass)" />
          <path d="m20 42 8-4v10l-8 4Z" fill="var(--brass)" />
          <path d="m11 39 8-4 9 3-8 4Z" fill="var(--paper)" opacity=".42" />
          <path d="m20 42 8-4v10l-8 4Z" fill="var(--ink)" opacity=".17" />
        </>
      )}

      {name === 'plan' && (
        <>
          <rect x="12" y="15" width="41" height="30" rx="6" transform="rotate(9 32 30)" fill="var(--brass)" />
          <g transform="rotate(-9 32 34)">
            <path d="M15 20h34q6 0 6 6v5a4 4 0 0 0 0 8v5q0 6-6 6H15q-6 0-6-6v-5a4 4 0 0 0 0-8v-5q0-6 6-6Z" fill={face} />
            <path d="M13 27q0-4 4-4h18" fill="none" stroke="var(--paper)" strokeWidth="2" opacity=".42" />
            <path d="M42 24v3m0 5v3m0 5v5" stroke="var(--pri-tint)" strokeWidth="2" opacity=".72" />
            <path d="m17 30 6 4 4-7 4 7 6-4-3 11H20Z" fill="var(--brass)" />
            <path d="M21 44h12" stroke="var(--brass)" strokeWidth="2.5" />
            <path d="m24.5 34.5 2.5-4" stroke="var(--paper2)" strokeWidth="1.8" opacity=".64" />
          </g>
        </>
      )}

      {name === 'support' && (
        <>
          <path d="M34 25h12q11 0 11 11v4q0 6-4 9l2 7-11-5H34q-10 0-10-10v-5q0-11 10-11Z" fill="var(--brass)" />
          <path d="M21 13h14q13 0 13 13v4q0 13-13 13h-9l-14 8 2-10q-7-3-7-12v-3q0-13 14-13Z" fill={face} />
          <path d="M12 24q1-8 11-8h7" fill="none" stroke="var(--paper2)" strokeWidth="2.5" opacity=".48" />
          <g fill="var(--paper)">
            <circle cx="18" cy="28" r="2.6" />
            <circle cx="27" cy="28" r="2.6" />
            <circle cx="36" cy="28" r="2.6" />
          </g>
        </>
      )}
    </svg>
  );
}
