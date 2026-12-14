import { useId } from 'react';
import { planArtInner } from '@kelid/ui';

/** تصویر سه‌بعدی پلن؛ خود نقش در packages/ui است تا سایت معرفی هم همان را نشان دهد. */
export function PlanArt({ seats }: { seats: number }) {
  // شناسهٔ یکتا تا گرادیان‌های چند کارت روی یک صفحه با هم قاطی نشوند
  const id = useId();
  return (
    <svg
      viewBox="0 0 64 64"
      width="100%"
      height="100%"
      aria-hidden="true"
      focusable="false"
      strokeLinecap="round"
      strokeLinejoin="round"
      // رشتهٔ ثابت خودمان است، نه ورودی کاربر
      dangerouslySetInnerHTML={{ __html: planArtInner(seats, id) }}
    />
  );
}
