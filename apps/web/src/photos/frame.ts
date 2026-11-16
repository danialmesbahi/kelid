import type { PhotoThumb } from '@kelid/core';

/** نسبت قاب از عکس کاور می‌آید، در بازهٔ استاندارد ۴:۵ (عمودی) تا ۱۶:۹ (افقی)، تا حاشیهٔ اضافه نماند. */
export function frameRatio(p: Pick<PhotoThumb, 'width' | 'height'> | undefined): number {
  if (!p?.width || !p.height) return 4 / 3;
  return Math.min(16 / 9, Math.max(4 / 5, p.width / p.height));
}
