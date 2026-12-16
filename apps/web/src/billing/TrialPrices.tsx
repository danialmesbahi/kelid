import { forSale, formatGrouped, perMonthOf, toFaDigits, type Plan } from '@kelid/core';
import { PlanArt } from '@kelid/ui';
import { useCatalog } from './catalog';
import './billing.css';

function seatsText(p: Plan): string {
  if (p.seats <= 1) return 'یک نفر';
  return p.extra ? `${toFaDigits(p.seats)} نفر و بیشتر` : `تا ${toFaDigits(p.seats)} نفر`;
}

/** قیمت‌های عمومی برای مقایسه، بدون تغییر پلن دفتر. */
export function TrialPrices() {
  const { plans, terms } = forSale(useCatalog());
  if (!plans.length || !terms.length) return <p className="sm mute">قیمت‌ها فعلاً در دسترس نیستند.</p>;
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
            <b>از {formatGrouped(Math.min(...terms.map((t) => perMonthOf(p, t))))}</b>
            <span className="xs mute">تومان در ماه</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
