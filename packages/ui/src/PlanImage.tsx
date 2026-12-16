import type { PlanAppearance } from '@kelid/core/plans';
import { PLAN_STROKE, PLAN_VIEWBOX, planGlyph } from './planArt';

export function PlanArt({ plan }: { plan: PlanAppearance }) {
  const { kind, outline, shade, accent } = planGlyph(plan);
  return (
    <svg
      data-plan-icon={kind}
      viewBox={PLAN_VIEWBOX}
      width="100%"
      height="100%"
      aria-hidden="true"
      focusable="false"
      fill="none"
      strokeWidth={PLAN_STROKE}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={shade} fill="var(--pri-text)" fillOpacity={0.13} />
      <path d={outline} stroke="var(--pri-text)" />
      <path d={accent} stroke="var(--brass)" />
    </svg>
  );
}
