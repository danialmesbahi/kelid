import type { ReactNode } from 'react';
import {
  effectiveSaving, formatGrouped, formatPlanText, giftText,
  isPlus, monthlyOf, priceOf, toFaDigits, type Plan, type Term,
} from '@kelid/core';
import { planCardDetails } from '@kelid/ui/planCard';
import { Icon, PlanArt } from '@kelid/ui';

type PlanCardProps = {
  plan: Plan;
  term: Term;
  alternative?: Term;
  seats: number;
  selected?: boolean;
  locked?: boolean;
  featured?: boolean;
  children?: ReactNode;
};

export function PlanCard(props: PlanCardProps) {
  const { plan, term, selected, locked, featured, children } = props;
  const tier = isPlus(plan.id) ? 'plus' : 'pro';
  const { capacity, features } = planCardDetails(plan);
  const badge = plan.badge || (featured ? 'پیشنهادی' : null);
  const saving = effectiveSaving(plan, term);
  const alternative = props.alternative !== term ? props.alternative : undefined;
  const gift = giftText(term);

  return (
    <article className={`pl-card pl-${tier}${selected ? ' on' : ''}${locked ? ' off' : ''}${featured ? ' best' : ''}`} aria-label={formatPlanText(plan.name)}>
      <header className="pl-name">
        <h2>{formatPlanText(plan.name)}</h2>
        {badge && <span className="pl-ribbon">{formatPlanText(badge)}</span>}
      </header>
      <div className="pl-price">
        <div className="pl-big">
          <b className="num">{formatGrouped(priceOf(plan, term, props.seats))}</b>
          <span className="sm mute">تومان <span>{term.months === 1 ? 'در ماه' : formatPlanText(term.name)}</span></span>
        </div>
        {!!saving && (
          <span className="pl-was">
            <s className="num">{formatGrouped(monthlyOf(plan, props.seats) * term.months)}</s>
            <span className="pl-save">{toFaDigits(saving)}٪ {props.seats > plan.seats ? 'تخفیف پایه' : 'ارزان‌تر'}</span>
          </span>
        )}
      </div>
      <p className="pl-blurb">{formatPlanText(plan.blurb)}</p>
      <div className="pl-action">{children}</div>
      <ul className="pl-included">
        <li className="pl-feature"><span className="pl-capacity"><PlanArt plan={plan} /></span>{capacity}</li>
        {features.map(({ icon, text }, i) => (
          <li className="pl-feature" key={i}>
            <Icon name={icon} />
            <span>{text}</span>
          </li>
        ))}
      </ul>
      <footer className="pl-bill sm mute">
        {gift ? (
          <span className="pl-giftline"><Icon name="gem" size="s" />{toFaDigits(term.months)} ماه + {gift}</span>
        ) : alternative ? (
          <span>{formatPlanText(alternative.name)} <b className="num">{formatGrouped(priceOf(plan, alternative, props.seats))}</b> تومان</span>
        ) : null}
      </footer>
    </article>
  );
}
