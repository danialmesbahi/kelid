import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@kelid/ui';
import { formatGrouped, toFaDigits } from '@kelid/core';
import type { Receipt } from '../auth/api';
import { useBackClose } from '../layout/useBackClose';
import { useCatalog } from './catalog';
import { planName, untilText } from './useBilling';

/** فهرست رسید پرداخت‌ها؛ هم در تنظیمات و هم در پنجرهٔ «رسیدها» از صفحهٔ اشتراک. */
export function ReceiptList({ payments }: { payments: Receipt[] }) {
  const catalog = useCatalog();
  return (
    <ul className="sub-list">
      {payments.map((p) => (
        <li key={p.id}>
          <span className="col" style={{ minWidth: 0 }}>
            <span className="sb">
              پلن {p.planName ?? planName(p.plan)}، {p.termName ?? catalog.terms.find((t) => t.id === p.period)?.name ?? ''}
            </span>
            <span className="xs mute">
              {p.paidAt ? untilText(p.paidAt) : ''}
              {p.amount === 0 && (p.credit ? '، با اعتبار پلن قبلی' : '، با کد تخفیف ۱۰۰٪')}
              {p.refId ? (
                <>
                  ، کد پیگیری <span className="pl-ref">{toFaDigits(p.refId)}</span>
                </>
              ) : null}
            </span>
          </span>
          <span className="num">
            {formatGrouped(p.amount)} <span className="xs mute">تومان</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** دیدن رسیدها کار کوچکی است: پنجره روی همین صفحه باز می‌شود، نه رفتن به تنظیمات (خواست مهدی) */
export function ReceiptsDialog({ payments, onClose }: { payments: Receipt[]; onClose: () => void }) {
  useBackClose(onClose);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus();
    };
  }, [onClose]);

  return createPortal(
    <div className="overlay vd-ov" onMouseDown={onClose}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="rc-title" tabIndex={-1} className="vd pop" onMouseDown={(e) => e.stopPropagation()}>
        <div className="vd-hd rw" style={{ gap: 10 }}>
          <h2 id="rc-title" className="t2 sp">
            رسید پرداخت‌ها
          </h2>
          <button type="button" className="ib ghost" aria-label="بستن" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="vd-bd col">
          {payments.length > 0 ? <ReceiptList payments={payments} /> : <p className="sm mute">هنوز پرداختی ثبت نشده است؛ اشتراک این دفتر را پشتیبانی ثبت کرده.</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
