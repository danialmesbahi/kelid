import { PageSkeleton } from '../../../src/Skeleton';
import { useCallback, useEffect, useState } from 'react';
import Svg, { Path } from 'react-native-svg';
import { PLAN_STROKE, PLAN_VIEWBOX, planGlyph } from '@kelid/ui/planArt';
import { planCardDetails, featuredPlan } from '@kelid/ui/planCard';
import { onLiveBilling } from '../../../src/sync';
import { AppState, Pressable, View } from 'react-native';
import { showMessage } from '../../../src/messages';
import { openBrowserAsync } from 'expo-web-browser';
import {
  DEFAULT_CATALOG, purchaseOptions, TRIAL_PURCHASE_NOTE,
  availableAudiences, audienceFor, type Audience,
  giftText, effectiveSaving, type Term,
  type Plan,
  bestTerm,
  extraPerMonthOf,
  extraSeatTotal,
  formatDate,
  formatGrouped,
  formatPlanText,
  formatToman,
  forSale,
  priceOf,
  isDowngrade,
  isEarlyRenewal,
  quoteOf,
  seatsFor,
  toFaDigits,
} from '@kelid/core';
import { ApiError } from '@kelid/core/client';
import { useAuth } from '../../../src/auth/AuthContext';
import { authApi, errorText } from '../../../src/auth/api';
import { useRemote } from '../../../src/auth/useRemote';
import { Screen } from '../../../src/Screen';
import { Button, Card, Empty, Icon, SectionTitle, Segmented, T } from '../../../src/ui';
import { useColors } from '../../../src/theme';

function PlanImage({ plan }: { plan: Plan }) {
  const c = useColors();
  const { outline, shade, accent } = planGlyph(plan);
  return (
    <Svg viewBox={PLAN_VIEWBOX} width={18} height={18} fill="none" strokeWidth={PLAN_STROKE} strokeLinecap="round" strokeLinejoin="round">
      <Path d={shade} fill={c.priText} fillOpacity={0.13} />
      <Path d={outline} stroke={c.ink2} />
      <Path d={accent} stroke={c.ink2} />
    </Svg>
  );
}

type OfferProps = {
  plan: Plan;
  seats: number;
  featured?: boolean;
  term: Term;
  alternative?: Term;
  status?: string;
  choose?: () => void;
};

function OfferCard({ plan, term, alternative, seats, featured, status, choose }: OfferProps) {
  const c = useColors();
  const { features, capacity } = planCardDetails(plan);
  const badge = plan.badge || (featured ? 'پیشنهادی' : null);
  const name = formatPlanText(plan.name);
  const action = `انتخاب ${name}`;
  const accent = featured ? c.priText : c.ink;
  const gift = giftText(term);
  return (
    <Card style={{ borderRadius: 22, padding: 20, borderColor: featured ? c.priText : c.line2, backgroundColor: featured ? c.sel : c.paper }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
        <T size={22} w="bold">{name}</T>
        {badge && (
          <View style={{ borderRadius: 16, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: c.priTint }}>
            <T size={12} color={c.priText} w="semibold">{formatPlanText(badge)}</T>
          </View>
        )}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginVertical: 6 }}>
        <T w="bold" size={31}>{formatGrouped(priceOf(plan, term, seats))}</T>
        <T size={12} color={c.mute}>تومان{'\n'}{term.months === 1 ? 'در ماه' : formatPlanText(term.name)}</T>
      </View>
      {!!plan.blurb && <T size={14} color={c.ink2}>{formatPlanText(plan.blurb)}</T>}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !choose }}
        disabled={!choose}
        onPress={choose}
        style={({ pressed }) => ({
          marginVertical: 16, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8,
          minHeight: 44, borderRadius: 32, opacity: pressed ? .85 : 1,
          borderWidth: 1, borderColor: choose ? accent : c.line2, backgroundColor: choose ? accent : 'transparent',
        })}
      >
        <T w="semibold" size={14} color={choose ? c.paper : c.mute} style={{ textAlign: 'center' }}>{status ?? action}</T>
      </Pressable>
      <View style={{ gap: 11 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <PlanImage plan={plan} />
          <T size={14} style={{ flex: 1 }}>{capacity}</T>
        </View>
        {features.map(({ icon, text }, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
            <View style={{ marginTop: 2 }}><Icon name={icon} size={18} color={c.ink2} /></View>
            <T size={14} style={{ flex: 1 }}>{text}</T>
          </View>
        ))}
      </View>
      {(plan.extra || gift || (alternative && alternative !== term)) && (
        <View style={{ marginTop: 20, paddingTop: 12, borderTopWidth: 1, borderColor: featured ? c.selLine : c.line, gap: 4 }}>
          {plan.extra && <T size={13} color={c.mute}>هر نفر اضافه ماهی {formatGrouped(extraPerMonthOf(plan))} تومان</T>}
          {gift ? <T size={13} color={c.priText}>{gift}</T> : alternative && alternative !== term && (
            <T size={13} color={c.mute}>{formatPlanText(alternative.name)} {formatGrouped(priceOf(plan, alternative, seats))} تومان</T>
          )}
        </View>
      )}
    </Card>
  );
}

/** اشتراک دفتر (PlansPage وب). بی سرور، مثل وب فقط می‌گوید این نسخه اشتراک لازم ندارد. */
export default function Plans() {
  const c = useColors();
  const { status } = useAuth();
  if (status === 'off')
    return (
      <Screen title="اشتراک">
        <Card style={{ alignItems: 'center', gap: 8, paddingVertical: 48, paddingHorizontal: 20 }}>
          <Icon name="gem" size={24} color={c.ink2} />
          <T w="bold" size={17} color={c.ink2} style={{ textAlign: 'center' }}>
            این نسخه اشتراک لازم ندارد
          </T>
          <T color={c.mute} style={{ textAlign: 'center', lineHeight: 25 }}>
            بوملک فقط روی همین دستگاه کار می‌کند و همه امکاناتش باز است.
          </T>
        </Card>
      </Screen>
    );
  return <PlansLive />;
}

/** اشتراک با سرور: وضعیت فعلی، انتخاب پلن و مدت، پرداخت در مرورگر و برگشت. */
function PlansLive() {
  const c = useColors();
  const { withToken, session } = useAuth();
  const { data: b, error, reload } = useRemote(useCallback((t: string) => authApi.billing(t), []));
  useEffect(() => {
    const refresh = () => void reload();
    const stop = onLiveBilling(refresh);
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') refresh(); });
    return () => {
      stop();
      sub.remove();
    };
  }, [reload]);
  const [chosen, setChosen] = useState<Audience>();
  const [pick, setPick] = useState<{ id: string; seats: number; addSeats?: boolean }>();
  const [termId, setTermId] = useState('month');
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);

  if (!b && error)
    return (
      <Screen stack title="اشتراک">
        <Empty text={error} />
        <Button title="تلاش دوباره" onPress={() => void reload()} />
      </Screen>
    );
  if (!b) return <PageSkeleton kind="plans" />;

  const sale = forSale({ plans: b.plans, terms: b.terms ?? DEFAULT_CATALOG.terms });
  const current = b.plans.find((p) => p.id === b.plan);
  const now = Date.now();
  const ends = formatDate(new Date(b.expiresAt));
  const left = Math.ceil((Date.parse(b.expiresAt) - now) / 86_400_000);
  const { plans: offers, seatPlan, paidSeats } = purchaseOptions(sale.plans, b, current, now);
  const groups = availableAudiences(offers);
  const target = audienceFor(Math.max(b.used, paidSeats));
  const group = groups.find(g => g.id === chosen) ?? groups.find(g => g.id === target) ?? groups[0];
  const active = paidSeats > 0;
  const locked = active ? b.period : null;
  const best = bestTerm(sale.terms);
  const term = locked
    ? sale.terms.find((t) => t.id === locked)
    : sale.terms.find((t) => t.id === termId) ?? best;
  const option = (p: Plan) => {
    const min = Math.max(p.seats, b.used, paidSeats + (p === seatPlan ? 1 : 0));
    const seats = seatsFor(p, Math.max(min, pick?.id === p.id ? pick.seats : 0));
    const ok = seats >= min && !isDowngrade(b, current, p, now, seats) && !isEarlyRenewal(b, p, now, seats);
    return { plan: p, seats, min, ok };
  };
  const choices = offers.filter(p => audienceFor(p.seats) === group?.id).map(option);
  const singleOffer = choices.length === 1 ? choices[0] : undefined;
  const add = seatPlan && option(seatPlan);
  const featured = featuredPlan(choices.map(c => c.plan));
  const selected = pick?.addSeats && add?.ok && pick.id === add.plan.id ? add
    : choices.find(p => p.ok && p.plan.id === pick?.id) ?? choices.find(p => p.ok) ?? (add?.ok ? add : undefined);
  const plan = selected?.plan;
  const seats = selected?.seats ?? 0;
  const quote = plan && term ? quoteOf(b, plan, term, now, b.dayValue ?? 0, seats) : undefined;
  const stage = plan && pick?.id === plan.id && !!pick.addSeats === (plan === seatPlan) && term ? step : 0;
  const canPay = !!quote && quote.price > 0 && b.canPay;

  const pay = async () => {
    if (!plan || !term || !quote || !canPay || busy) return;
    setBusy(true);
    try {
      const r = await withToken((t) => authApi.checkout(t, plan.id, term.id, quote.amount, plan.extra ? seats : undefined));
      if (r.payUrl) await openBrowserAsync(r.payUrl);
      else showMessage('پلن تازه با اعتبار اشتراک قبلی فعال شد', undefined, undefined, 'success');
      await reload();
      setStep(0);
      setPick(undefined);
    } catch (e) {
      showMessage('خرید انجام نشد', errorText(e), [{ text: 'باشه' }]);
      if (e instanceof ApiError && e.code !== 'offline') await reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen key={stage} stack title={[active ? 'ارتقای اشتراک' : 'انتخاب اشتراک', 'مدت و نفرات', 'تأیید و پرداخت'][stage]!} sub={b.trial && left > 0 ? 'دوره آزمایشی' : undefined}>
      {stage > 0 && <Button kind="ghost" title={stage === 1 ? 'برگشت به انتخاب پلن' : 'تغییر مدت و نفرات'} disabled={busy} onPress={() => setStep(stage - 1)} />}
      {stage === 0 && <>
      <Card style={{ padding: 16, gap: 6 }}>
        <T w="bold" size={17} color={b.plan !== 'free' && left <= 7 ? c.warn : c.ink}>
          {b.plan === 'free' ? 'بدون انقضا' : left > 0 ? `${toFaDigits(left)} روز مانده` : 'اشتراک تمام شده'}
        </T>
        <T color={c.mute}>{b.plan === 'free' ? 'تک‌نفره' : `اعتبار تا ${ends} · ${toFaDigits(b.used)} از ${toFaDigits(b.seats)} نفر`}</T>
      </Card>

      {groups.length > 1 && group && (
        <Segmented<Audience> value={group.id} onChange={id => { setChosen(id); setPick(undefined); }}
          options={groups.map(g => ({ value: g.id, label: g.label }))} />
      )}
      {group?.id === 'org' && (
        <T color={c.mute}>
          {singleOffer && singleOffer.seats > singleOffer.plan.seats
            ? `قیمت برای ${toFaDigits(singleOffer.seats)} نفر است. نفرات اضافه تخفیف ندارند.`
            : `حداقل خرید ${toFaDigits(Math.min(...choices.map(p => p.plan.seats)))} نفر است. نفر اضافه با نرخ کامل محاسبه می‌شود.`}
        </T>
      )}
      </>}
      {b.suspended ? (
        <Empty text="اشتراک دفتر معلق است. با پشتیبانی بوملک تماس بگیرید." />
      ) : session?.user.role === 'agent' ? (
        <Empty text="خرید اشتراک با مدیر دفتر است." />
      ) : !term || !selected ? (
        <Empty text={active ? 'در حال حاضر امکان ارتقا ندارید. پس از پایان اشتراک می‌توانید آن را تمدید کنید.' : 'پلن مناسبی برای خرید در دسترس نیست.'} />
      ) : (
        <>
          {stage === 0 && (
            <View style={{ gap: 16 }}>
              {!offers.length && <T color={c.mute}>در حال حاضر پلن بالاتری برای ارتقا وجود ندارد.</T>}
              {choices.map(({ plan: p, ok, seats: count }) => (
                <OfferCard
                  key={p.id} plan={p}
                  term={term} alternative={best} seats={count} featured={featured === p && ok}
                  status={ok ? undefined : count < b.used ? `ظرفیت برای ${toFaDigits(b.used)} نفر کافی نیست` : 'پس از پایان اشتراک قابل انتخاب است'}
                  choose={ok ? () => { setPick({ id: p.id, seats: count }); setStep(1); } : undefined}
                />
              ))}
              {add?.ok && (
                <Button title="افزایش نفرات" kind="ghost" onPress={() => { setPick({ id: add.plan.id, seats: add.seats, addSeats: true }); setStep(1); }} />
              )}
            </View>
          )}
          {stage === 1 && <>
          <View>
            <SectionTitle>{formatPlanText(selected.plan.name)}</SectionTitle>
            {locked ? (
              <T>{`${formatPlanText(term.name)} · ارتقا با مدت اشتراک فعلی انجام می‌شود.`}</T>
            ) : (
              <Segmented<string>
                fit={sale.terms.length > 3 || sale.terms.some((t) => t.name.length > 10)}
                value={term.id}
                onChange={setTermId}
                options={sale.terms.map((t) => ({ value: t.id, label: formatPlanText(t.off || t.gift ? `${t.name} ✦` : t.name) }))}
              />
            )}
            {(term.off > 0 || term.gift > 0) && (
              <T size={13} color={c.brassText} style={{ marginTop: 6 }}>
                {[term.off ? `${toFaDigits(effectiveSaving(selected.plan, term))}٪ تخفیف روی مبلغ پایه` : '', term.gift ? `${toFaDigits(term.gift)} ماه هدیه` : ''].filter(Boolean).join(' و ')}
              </T>
            )}
          </View>

          {plan?.extra && (
            <Card style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <T style={{ flex: 1 }}>تعداد نفر</T>
              <Button
                kind="ghost"
                title="−"
                onPress={() => setPick({ ...pick, id: plan.id, seats: seats - 1 })}
                disabled={seats <= selected.min}
              />
              <T w="bold" size={17}>
                {toFaDigits(seats)}
              </T>
              <Button kind="ghost" title="+" onPress={() => setPick({ ...pick, id: plan.id, seats: seats + 1 })} disabled={seats >= plan.extra.max} />
            </Card>
          )}


            {b.trial && left > 0 && <T size={13} color={c.ink2}>{TRIAL_PURCHASE_NOTE}</T>}
            {quote && <T w="bold">{formatGrouped(quote.amount)} تومان</T>}
            <Button title="ادامه و بررسی سفارش" onPress={() => setStep(2)} />
          </>}
          {stage === 2 && plan && quote && (
            <Card style={{ padding: 16, gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <T style={{ flex: 1 }} color={c.ink2}>
                  {`پلن ${formatPlanText(plan.name)}${plan.extra ? ` برای ${toFaDigits(seats)} نفر` : ''}، ${formatPlanText(term.name)}`}
                </T>
                <T w="bold" size={18}>
                  {`${formatGrouped(quote.amount)} تومان`}
                </T>
              </View>
              {seats > plan.seats && (
                <T size={13} color={c.ink2}>
                  {`هزینه ${toFaDigits(seats - plan.seats)} نفر اضافه بدون تخفیف، ${formatGrouped(extraSeatTotal(plan, term, seats))} تومان`}
                </T>
              )}
              {b.trial && left > 0 && <T size={13} color={c.ink2}>{TRIAL_PURCHASE_NOTE}</T>}
              {quote.credit > 0 && (
                <T size={13} color={c.ink2}>
                  {`اعتبار ${toFaDigits(quote.daysLeft)} روز باقی‌مانده ${formatGrouped(quote.credit)} تومان است. پلن تازه تا ${formatDate(new Date(quote.until))} اعتبار دارد.`}
                </T>
              )}
              <Button title={busy ? 'در حال ثبت…' : quote.amount ? 'پرداخت' : 'فعال‌سازی با اعتبار'} icon="card" onPress={() => void pay()} disabled={busy || !canPay} />
              {canPay ? (
                <T size={12.5} color={c.mute}>
                  {quote.amount ? 'بعد از پرداخت، صفحه بانک را ببندید تا اشتراک اینجا تازه شود.' : 'پرداختی لازم نیست. اعتبار اضافه به روزهای اشتراک تبدیل می‌شود.'}
                </T>
              ) : (
                <T color={c.mute}>پرداخت آنلاین در دسترس نیست. با پشتیبانی بوملک تماس بگیرید.</T>
              )}
            </Card>
          )}
        </>
      )}

      {stage === 0 && b.payments.length > 0 && (
        <View>
          <SectionTitle>پرداخت‌ها</SectionTitle>
          <Card>
            {b.payments.slice(0, 10).map((p, i) => (
              <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 14, borderTopWidth: i ? 1 : 0, borderColor: c.line }}>
                <View style={{ flex: 1 }}>
                  <T size={14}>{[p.planName, p.termName].filter(Boolean).join(' · ') || 'خرید اشتراک'}</T>
                  <T size={12.5} color={c.mute}>
                    {formatDate(new Date(p.paidAt ?? p.createdAt))}
                  </T>
                </View>
                <T w="semibold" color={p.status === 'paid' ? c.ink : c.faint}>
                  {p.status === 'paid' ? formatToman(p.amount, true) : p.status === 'pending' ? 'در انتظار' : 'ناموفق'}
                </T>
              </View>
            ))}
          </Card>
        </View>
      )}
    </Screen>
  );
}
