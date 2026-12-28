import { formatPlanText, freeFeatures, includedFeatures, isPlus, type Plan } from '../../core/src/plans';
import type { IconName } from './icons';

// The admin can replace any line of copy. Unknown features still get a checkmark.
function featureIcon(text: string): IconName {
  if (text.includes('آفلاین')) return 'cloud';
  if (text.includes('هوش مصنوعی')) return 'spark';
  if (text.includes('تطبیق')) return 'search';
  if (text.includes('تقویم')) return 'cal';
  if (text.includes('همکاران')) return 'users';
  if (text.includes('مدیریت مشتری')) return 'user';
  if (text.includes('پوشه')) return 'folder';
  if (text.includes('فایل')) return 'files';
  return 'check';
}

export function featuredPlan(plans: Plan[]) {
  return plans.find(p => p.badge) ?? plans.find(p => isPlus(p.id));
}

export function planCardDetails(plan: Plan) {
  const features = [...(plan.freeLimits ? freeFeatures(plan.freeLimits) : []), ...includedFeatures(plan)];
  // Align the default file and folder allowances across the three tiers.
  const files = features.indexOf('مدیریت فایل نامحدود و مشتری‌ها');
  if (files > 0) features.unshift(...features.splice(files, 1));
  const capacity = plan.extra
    ? `${plan.seats} نفر پایه، تا ${plan.extra.max} نفر`
    : plan.seats > 1 ? `تا ${plan.seats} نفر` : 'یک نفر';
  return {
    capacity: formatPlanText(capacity),
    features: features.map(text => ({ text: formatPlanText(text), icon: featureIcon(text) })),
  };
}
