import { forSale, formatGrouped, priceOf, formatPlanText, toFaDigits, type Plan } from '@kelid/core';
import { PlanArt } from '@kelid/ui';
import { useCatalog } from './catalog';
import './billing.css';

function seatsText(p: Plan): string {
  if (p.seats <= 1) return 'یک نفر';
  return p.extra ? `${toFaDigits(p.seats)} تا ${toFaDigits(p.extra.max)} نفر` : `تا ${toFaDigits(p.seats)} نفر`;
}

/** قیمت‌های عمومی برای مقایسه، بدون تغییر پلن دفتر. */
export function TrialPrices() {
  const { plans, terms } = forSale(useCatalog());
  if (!plans.length || !terms.length) return <p className="sm mute">قیمت‌ها فعلاً در دسترس نیستند.</p>;
  const term = terms.find(t => t.months === 1) ?? terms[0]!;
  return (
    <ul className="trial-prices" aria-label="قیمت پلن‌ها بعد از دوره رایگان">
      {plans.map((p) => (
        <li key={p.id}>
          <span className="trial-plan-art" aria-hidden="true">
            <PlanArt plan={p} />
          </span>
          <span className="col">
            <b>{toFaDigits(p.name)}</b>
            <span className="xs mute">{seatsText(p)}</span>
          </span>
          <span className="col trial-plan-price">
            {p.freeLimits ? <><b>رایگان</b><span className="xs mute">تا {toFaDigits(p.freeLimits.files)} فایل</span></> : <>
            <b>{formatGrouped(priceOf(p, term))}</b>
            <span className="xs mute">{term.months === 1 ? 'تومان در ماه' : `تومان ${formatPlanText(term.name)}`}</span></>}
          </span>
        </li>
      ))}
    </ul>
  );
}
