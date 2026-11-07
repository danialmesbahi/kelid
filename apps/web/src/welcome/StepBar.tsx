import { toFaDigits } from '@kelid/core';

/** خط پیشرفت ثبت‌نام و آشنایی: کاربر می‌بیند کجای کار است و چند قدم مانده. */
export function StepBar({ at, total, label }: { at: number; total: number; label: string }) {
  const n = Math.min(total, Math.max(1, at + 1));
  return (
    <div className="wl-prog" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={n} aria-valuetext={`قدم ${toFaDigits(n)} از ${toFaDigits(total)}: ${label}`}>
      <span className="wl-prog-t">
        <b>{label}</b>
        <span>قدم {toFaDigits(n)} از {toFaDigits(total)}</span>
      </span>
      <span className="wl-prog-bar" aria-hidden="true">
        <i style={{ width: `${(n / total) * 100}%` }} />
      </span>
    </div>
  );
}
