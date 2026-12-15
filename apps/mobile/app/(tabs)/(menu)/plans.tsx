import { PageSkeleton } from '../../../src/Skeleton';
import { useCallback, useEffect, useState } from 'react';
import Svg, { Path } from 'react-native-svg';
import { PLAN_STROKE, PLAN_VIEWBOX, planGlyph } from '@kelid/ui/planArt';
import { onLiveBilling } from '../../../src/sync';
import { AppState, Pressable, View } from 'react-native';
import { showMessage } from '../../../src/messages';
import { openBrowserAsync } from 'expo-web-browser';
import {
  DEFAULT_CATALOG,
  type Plan,
  bestTerm,
  extraPerMonthOf,
  formatDate,
  formatGrouped,
  formatPlanText,
  formatToman,
  forSale,
  perMonthOf,
  planFeatures,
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
    <Svg viewBox={PLAN_VIEWBOX} width={40} height={40} fill="none" strokeWidth={PLAN_STROKE} strokeLinecap="round" strokeLinejoin="round">
      <Path d={shade} fill={c.priText} fillOpacity={0.13} />
      <Path d={outline} stroke={c.priText} />
      <Path d={accent} stroke={c.brass} />
    </Svg>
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
  const [pick, setPick] = useState<{ id: string; seats: number }>();
  const [termId, setTermId] = useState<string>();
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
  const active = !b.trial && left > 0;
  const locked = active ? b.period : null;
  const term = locked
    ? sale.terms.find((t) => t.id === locked)
    : sale.terms.find((t) => t.id === termId) ?? bestTerm(sale.terms);
  const choices = sale.plans.map((p) => {
    // افزایش نفرات پلن فعلی ارتقاست؛ همان تعداد تا پایان دوره تمدید نمی‌شود.
    const mine = p.id === b.plan;
    const min = Math.max(p.seats, b.used, active && mine ? b.seats + 1 : 0);
    const requested = pick?.id === p.id ? pick.seats : undefined;
    const seats = seatsFor(p, Math.max(min, requested ?? (mine ? b.seats : 0)));
    const ok = seats >= b.used && !isDowngrade(b, current, p, now, seats) && !isEarlyRenewal(b, p, now, seats);
    return { plan: p, seats, min, ok };
  });
  const selected = choices.find((p) => p.ok && p.plan.id === (pick?.id ?? b.plan)) ?? choices.find((p) => p.ok);
  const plan = selected?.plan;
  const seats = selected?.seats ?? 0;
  const quote = plan && term ? quoteOf(b, plan, term, now, b.dayValue ?? 0, seats) : undefined;
  const canPay = !!quote && quote.price > 0 && (b.canPay || quote.amount === 0);

  const pay = async () => {
    if (!plan || !term || !quote || !canPay || busy) return;
    setBusy(true);
    try {
      const r = await withToken((t) => authApi.checkout(t, plan.id, term.id, quote.amount, plan.extra ? seats : undefined));
      if (r.payUrl) await openBrowserAsync(r.payUrl);
      else showMessage('پلن تازه با اعتبار اشتراک قبلی فعال شد', undefined, undefined, 'success');
      await reload();
    } catch (e) {
      showMessage('خرید انجام نشد', errorText(e), [{ text: 'باشه' }]);
      if (e instanceof ApiError && e.code !== 'offline') await reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen stack title="اشتراک" sub={current ? `پلن ${formatPlanText(current.name)}${b.trial ? ' (آزمایشی)' : ''}` : undefined}>
      <Card style={{ padding: 16, gap: 6 }}>
        <T w="bold" size={17} color={left <= 7 ? c.warn : c.ink}>
          {left > 0 ? `${toFaDigits(left)} روز مانده` : 'اشتراک تمام شده'}
        </T>
        <T color={c.mute}>{`اعتبار تا ${ends} · ${toFaDigits(b.used)} از ${toFaDigits(b.seats)} نفر`}</T>
      </Card>

      {b.suspended ? (
        <Empty text="اشتراک دفتر معلق است. با پشتیبانی بوملک تماس بگیرید." />
      ) : session?.user.role === 'agent' ? (
        <Empty text="خرید اشتراک با مدیر دفتر است." />
      ) : !term || !selected ? (
        <Empty text={active ? 'در حال حاضر امکان ارتقا ندارید. پس از پایان اشتراک می‌توانید آن را تمدید کنید.' : 'پلن مناسبی برای خرید در دسترس نیست.'} />
      ) : (
        <>
          <View>
            <SectionTitle>مدت</SectionTitle>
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
                {[term.off ? `${toFaDigits(term.off)}٪ تخفیف` : '', term.gift ? `${toFaDigits(term.gift)} ماه هدیه` : ''].filter(Boolean).join(' و ')}
              </T>
            )}
          </View>

          <View>
            <SectionTitle>پلن</SectionTitle>
            <View style={{ gap: 8 }}>
              {choices.map(({ plan: p, ok, seats: count }) => {
                const on = p.id === plan?.id;
                return (
                  <Pressable
                    key={p.id}
                    disabled={!ok}
                    onPress={() => setPick({ id: p.id, seats: count })}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on, disabled: !ok }}
                    style={{
                      padding: 14,
                      gap: 4,
                      borderRadius: 16,
                      borderWidth: on ? 2 : 1,
                      borderColor: on ? c.pri : c.line,
                      backgroundColor: on ? c.sel : c.paper,
                      opacity: ok ? 1 : 0.5,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <PlanImage plan={p} />
                      <T w="bold" style={{ flex: 1 }}>
                        {formatPlanText(p.name)}
                        {p.id === b.plan ? ' · پلن فعلی' : ''}
                      </T>
                    </View>
                    <T size={13} color={c.mute}>
                      {ok ? formatPlanText(p.blurb) : count < b.used ? `دفتر شما ${toFaDigits(b.used)} نفر است؛ این پلن جا ندارد.` : 'پس از پایان اشتراک قابل انتخاب است.'}
                    </T>
                    {p.badge && <T size={13} w="bold" color={c.brassText}>{formatPlanText(p.badge)}</T>}
                    <T size={13} color={c.ink2}>
                      {toFaDigits(p.seats)} نفر{p.extra && `، هر نفر اضافه ماهی ${formatGrouped(extraPerMonthOf(p, term))} تومان، تا ${toFaDigits(p.extra.max)} نفر`}
                    </T>
                    <T size={16} w="bold">{`${formatGrouped(perMonthOf(p, term, count))} تومان در ماه`}</T>
                    {on && planFeatures(p).map((f, i) => (
                      <T key={i} size={13} color={c.priText}>✓ {formatPlanText(f)}</T>
                    ))}
                  </Pressable>
                );
              })}
            </View>
          </View>

          {plan?.extra && (
            <Card style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <T style={{ flex: 1 }}>تعداد نفر</T>
              <Button
                kind="ghost"
                title="−"
                onPress={() => setPick({ id: plan.id, seats: seats - 1 })}
                disabled={seats <= selected.min}
              />
              <T w="bold" size={17}>
                {toFaDigits(seats)}
              </T>
              <Button kind="ghost" title="+" onPress={() => setPick({ id: plan.id, seats: seats + 1 })} disabled={seats >= plan.extra.max} />
            </Card>
          )}

          {plan && quote && (
            <Card style={{ padding: 16, gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <T style={{ flex: 1 }} color={c.ink2}>
                  {`پلن ${formatPlanText(plan.name)}${plan.extra ? ` برای ${toFaDigits(seats)} نفر` : ''}، ${formatPlanText(term.name)}`}
                </T>
                <T w="bold" size={18}>
                  {`${formatGrouped(quote.amount)} تومان`}
                </T>
              </View>
              {quote.credit > 0 && (
                <T size={13} color={c.ink2}>
                  {`اعتبار ${toFaDigits(quote.daysLeft)} روز باقی‌مانده ${formatGrouped(quote.credit)} تومان است. پلن تازه تا ${formatDate(new Date(quote.until))} اعتبار دارد.`}
                </T>
              )}
              {canPay ? (
                <>
                  <Button title={busy ? 'در حال ثبت…' : quote.amount ? 'پرداخت' : 'فعال‌سازی با اعتبار'} icon="card" onPress={() => void pay()} disabled={busy} />
                  <T size={12.5} color={c.mute}>
                    {quote.amount ? 'بعد از پرداخت، صفحه بانک را ببندید تا اشتراک اینجا تازه شود.' : 'پرداختی لازم نیست. اعتبار اضافه به روزهای اشتراک تبدیل می‌شود.'}
                  </T>
                </>
              ) : (
                <T color={c.mute}>پرداخت آنلاین در دسترس نیست. با پشتیبانی بوملک تماس بگیرید.</T>
              )}
            </Card>
          )}
        </>
      )}

      {b.payments.length > 0 && (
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
