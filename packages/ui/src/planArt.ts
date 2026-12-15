import { planArtKind, type PlanAppearance, type PlanArtKind } from '../../core/src/plans';

type Glyph = {
  outline: string;
  shade: string;
  accent: string;
};

// روی شبکهٔ ۳۲ واحدی، سطح کم‌رنگ زیر خط اصلی است و فقط یک جزئیات با رنگ دوم می‌آید.
const glyphs: Record<PlanArtKind, Glyph> = {
  solo: {
    outline: 'M19 10a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0ZM4 26c0-4.3 4.1-7 9.5-7s9.5 2.7 9.5 7',
    shade: 'M4 26c0-4.3 4.1-7 9.5-7s9.5 2.7 9.5 7Z',
    accent: 'M24.5 10c.4 2.5 1.5 3.6 4 4-2.5.4-3.6 1.5-4 4-.4-2.5-1.5-3.6-4-4 2.5-.4 3.6-1.5 4-4Z',
  },
  office: {
    outline: 'M16.5 11a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM3 25.5c0-3.9 3.7-6.3 8.5-6.3s8.5 2.4 8.5 6.3',
    shade: 'M3 25.5c0-3.9 3.7-6.3 8.5-6.3s8.5 2.4 8.5 6.3Z',
    accent: 'M20.5 6.5a4.6 4.6 0 1 1 0 9.2M21 19.3c4.5.2 7.5 2.8 7.5 6.2',
  },
  large: {
    outline: 'M3 27h26M6 27V9.7c0-1.9.6-2.8 2.5-3.4l8-2.5C19 3 20 4 20 6.5V27M20 12l4.3 1.4C26.4 14 27 15 27 17v10M11 27v-5h4v5',
    shade: 'M20 12l4.3 1.4C26.4 14 27 15 27 17v10h-7Z',
    accent: 'M10.5 12l5-1.5M10.5 17l5-1.5',
  },
  home: {
    outline: 'M5 15.3c0-1.9.5-3 2-4.1l6-4.9q3-2.5 6 0l6 4.9c1.5 1.1 2 2.2 2 4.1V22q0 5-5 5H10q-5 0-5-5Z',
    shade: 'M5 16l11-8 11 8v-1q0-2-2-3.8l-6-4.9q-3-2.5-6 0l-6 4.9Q5 13 5 15Z',
    accent: 'M12.5 26v-5.5a3.5 3.5 0 0 1 7 0V26',
  },
  key: {
    outline: 'M14.3 12.1a7 7 0 1 1 5.6 5.6L16 21.6h-3.5v3.5L10 27.5H4.5V22Z',
    shade: 'M14.3 12.1 4.5 22v5.5L16.3 15.7Z',
    accent: 'M24 10.3a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 0 1 4.6 0Z',
  },
  crown: {
    outline: 'M7.1 21 4.2 10.8q-.6-2.5 1.6-1.2l5.1 3.1q1 .6 1.5-.5l2.7-6q.9-1.9 1.8 0l2.7 6q.5 1.1 1.5.5l5.1-3.1q2.2-1.3 1.6 1.2L24.9 21q-.5 1.7-2.3 1.7H9.4q-1.8 0-2.3-1.7ZM9 26.5h14',
    shade: 'M4.2 10.8 16 22.7h6.6q1.8 0 2.3-1.7l2.9-10.2-6.7 3L16 20 10.9 13.8Z',
    accent: 'M16 14.5 17.3 16.4 16 18.3 14.7 16.4Z',
  },
  gem: {
    outline: 'M4.5 15.2q-1.6-1.8-.3-3.7l3.4-4.7Q8.5 5.5 10 5.5h12q1.5 0 2.4 1.3l3.4 4.7q1.3 1.9-.3 3.7L18 26q-2 2.2-4 0ZM4 13.5h24M11 13.5 16 27l5-13.5',
    shade: 'M4 13.5h7L16 27ZM21 13.5h7L16 27Z',
    accent: 'M11 13 16 6l5 7',
  },
  towers: {
    outline: 'M3 27h26M5 27V15q0-3 3-3h4M12 27V7q0-3 3-3h3q3 0 3 3v20M21 16h3q3 0 3 3v8',
    shade: 'M5 27V15q0-3 3-3h4v15ZM21 16h3q3 0 3 3v8h-6Z',
    accent: 'M16.5 9v9',
  },
  pin: {
    outline: 'M26 13.6c0 5.5-5.1 10.6-8.2 13.1q-1.8 1.5-3.6 0C11.1 24.2 6 19.1 6 13.6a10 10 0 1 1 20 0Z',
    shade: 'M6 13.6c2 7.5 11 10.2 18 5q-1.5 4-6.2 8.1-1.8 1.5-3.6 0C11.1 24.2 6 19.1 6 13.6Z',
    accent: 'M19.8 13.5a3.8 3.8 0 1 1-7.6 0 3.8 3.8 0 0 1 7.6 0Z',
  },
  briefcase: {
    outline: 'M8.5 9h15q4.5 0 4.5 4.5v8Q28 26 23.5 26h-15Q4 26 4 21.5v-8Q4 9 8.5 9ZM11.5 9V7.5q0-3 3-3h3q3 0 3 3V9M4 15q3 2 8 2.4M28 15q-3 2-8 2.4',
    shade: 'M4 15q12 5.2 24 0v6.5Q28 26 23.5 26h-15Q4 26 4 21.5Z',
    accent: 'M16 16v4',
  },
  star: {
    outline: 'M14.2 5.8q1.8-3.6 3.6 0l2.5 5 5.6.9q4 .6 1.1 3.4L23 19l.9 5.5q.6 4-3 2.1L16 24l-4.9 2.6q-3.6 1.9-3-2.1L9 19l-4-3.9q-2.9-2.8 1.1-3.4l5.6-.9Z',
    shade: 'M9 19q9 2 18-3.9L23 19l.9 5.5q.6 4-3 2.1L16 24l-4.9 2.6q-3.6 1.9-3-2.1Z',
    accent: 'M10 14.8q4.8-.4 6-4.3',
  },
  shield: {
    outline: 'M6 10.5q0-2.3 2.2-3.2l6-2.6q1.8-.8 3.6 0l6 2.6q2.2.9 2.2 3.2v4.1c0 6.6-4.1 10.5-8.4 12.6q-1.6.8-3.2 0C10.1 25.1 6 21.2 6 14.6Z',
    shade: 'M6 11q2 10 16 12.7-2 2.5-4.4 3.5-1.6.8-3.2 0C10.1 25.1 6 21.2 6 14.6Z',
    accent: 'm11.8 15.7 2.9 2.9 5.8-6',
  },
  rocket: {
    outline: 'M9.7 16.5C12.6 8.7 19.8 4 26.3 4 27.5 4 28 4.5 28 5.7c0 6.5-4.7 13.7-12.5 16.6ZM12 12H9q-1.5 0-2.5 1.4L4 17l6 .2M20 20v3q0 1.5-1.4 2.5L15 28l-.2-6M21.8 12.5a2.3 2.3 0 1 1-4.6 0 2.3 2.3 0 0 1 4.6 0Z',
    shade: 'M12 19Q23 16 28 6q-1 11-12.5 16.3Z',
    accent: 'M8 21.5 4.5 25M10.5 24 8 26.5',
  },
  shop: {
    outline: 'M4 13.2 6.4 7q.7-1.8 2.7-1.8h13.8q2 0 2.7 1.8l2.4 6.2a4 4 0 0 1-8 0 4 4 0 0 1-8 0 4 4 0 0 1-8 0ZM6 17v6q0 4 4 4h12q4 0 4-4v-6M12 13.2l.9-7.7M20 13.2l-.9-7.7',
    shade: 'M4 13.2 6.4 7q.7-1.8 2.7-1.8H13l-1 8a4 4 0 0 1-8 0ZM19 5.2h3.9q2 0 2.7 1.8l2.4 6.2a4 4 0 0 1-8 0Z',
    accent: 'M13 22h6',
  },
  garden: {
    outline: 'M3 16 10 10q1.7-1.4 3.4 0l6.6 6M5 14.5V26h22M18.5 14.5V26M10 26v-6h3.5v6M25 26v-8',
    shade: 'M5 14.5 11.7 9l6.8 5.5V26H5Z',
    accent: 'M25 4c-2 0-4 7-4 10a4 4 0 1 0 8 0c0-3-2-10-4-10Z',
  },
};

export const PLAN_VIEWBOX = '0 0 32 32';
export const PLAN_STROKE = 1.85;

export function planGlyph(plan: PlanAppearance) {
  const kind = planArtKind(plan);
  return { kind, ...glyphs[kind] };
}

// خروجی ایستای لندینگ فقط از مسیرهای ثابت بالا ساخته می‌شود.
export function planArtSvg(plan: PlanAppearance): string {
  const { kind, outline, shade, accent } = planGlyph(plan);
  return (
    `<svg data-plan-icon="${kind}" class="plan-art" viewBox="${PLAN_VIEWBOX}" width="100%" height="100%" aria-hidden="true" focusable="false" fill="none" stroke-width="${PLAN_STROKE}" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="${shade}" fill="var(--pri-text)" fill-opacity=".13"/>` +
    `<path d="${outline}" stroke="var(--pri-text)"/>` +
    `<path d="${accent}" stroke="var(--brass)"/>` +
    '</svg>'
  );
}
