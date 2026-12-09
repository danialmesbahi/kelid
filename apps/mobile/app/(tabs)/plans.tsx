import { useCallback, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { openBrowserAsync } from 'expo-web-browser';
import {
  DEFAULT_CATALOG,
  bestTerm,
  formatJalaliDay,
  formatToman,
  forSale,
  perMonthOf,
  priceOf,
  seatsFor,
  tehranDayKey,
  toFaDigits,
  type Plan,
} from '@kelid/core';
import { useAuth } from '../../src/auth/AuthContext';
import { authApi, errorText } from '../../src/auth/api';
import { useRemote } from '../../src/auth/useRemote';
import { Screen } from '../../src/Screen';
import { Button, Card, Empty, Icon, SectionTitle, Segmented, T } from '../../src/ui';
import { useColors } from '../../src/theme';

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
  const { withToken } = useAuth();
  const { data: b, error, reload } = useRemote(useCallback((t: string) => authApi.billing(t), []));
  const [planId, setPlanId] = useState<string>();
  const [termId, setTermId] = useState<string>();
  const [want, setWant] = useState<number>();
  const [busy, setBusy] = useState(false);

  if (error)
    return (
      <Screen stack title="اشتراک">
        <Empty text={error} />
      </Screen>
    );
  if (!b) return <View style={{ flex: 1, backgroundColor: c.bg }} />;

  const sale = forSale({ plans: b.plans, terms: b.terms ?? DEFAULT_CATALOG.terms });
  const current = b.plans.find((p) => p.id === b.plan);
  const fits = (p: Plan) => (p.extra?.max ?? p.seats) >= b.used;
  const plan = sale.plans.find((p) => p.id === (planId ?? b.plan)) ?? sale.plans.find(fits);
  const term = sale.terms.find((t) => t.id === termId) ?? bestTerm(sale.terms);
  const seats = plan ? seatsFor(plan, Math.max(b.used, want ?? (plan.id === b.plan ? b.seats : 0))) : 0;
  const amount = plan && term ? priceOf(plan, term, seats) : 0;
  const ends = formatJalaliDay(tehranDayKey(new Date(b.expiresAt)));
  const left = Math.ceil((Date.parse(b.expiresAt) - Date.now()) / 86_400_000);

  const pay = async () => {
    if (!plan || !term) return;
    setBusy(true);
    try {
      const r = await withToken((t) => authApi.checkout(t, plan.id, term.id, plan.extra ? seats : undefined));
      await openBrowserAsync(r.payUrl);
      await reload();
    } catch (e) {
      Alert.alert('پرداخت شروع نشد', errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen stack title="اشتراک" sub={current ? `پلن ${current.name}${b.trial ? ' (آزمایشی)' : ''}` : undefined}>
      <Card style={{ padding: 16, gap: 6 }}>
        <T w="bold" size={17} color={left <= 7 ? c.warn : c.ink}>
          {left > 0 ? `${toFaDigits(left)} روز مانده` : 'اشتراک تمام شده'}
        </T>
        <T color={c.mute}>{`اعتبار تا ${ends} · ${toFaDigits(b.used)} از ${toFaDigits(b.seats)} نفر`}</T>
      </Card>

      {!b.canPay ? (
        <Empty text="پرداخت آنلاین هنوز روشن نیست. برای تمدید با پشتیبانی بوملک تماس بگیرید." />
      ) : (
        <>
          <View>
            <SectionTitle>مدت</SectionTitle>
            <Segmented<string>
              value={term?.id ?? ''}
              onChange={setTermId}
              options={sale.terms.map((t) => ({ value: t.id, label: t.off || t.gift ? `${t.name} ✦` : t.name }))}
            />
            {term && (term.off > 0 || term.gift > 0) && (
              <T size={13} color={c.brassText} style={{ marginTop: 6 }}>
                {[term.off ? `${toFaDigits(term.off)}٪ تخفیف` : '', term.gift ? `${toFaDigits(term.gift)} ماه هدیه` : ''].filter(Boolean).join(' و ')}
              </T>
            )}
          </View>

          <View>
            <SectionTitle>پلن</SectionTitle>
            <View style={{ gap: 8 }}>
              {sale.plans.map((p) => {
                const on = p.id === plan?.id;
                const ok = fits(p);
                return (
                  <Pressable
                    key={p.id}
                    disabled={!ok}
                    onPress={() => (setPlanId(p.id), setWant(undefined))}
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
                      <Icon name={p.seats > 1 ? 'users' : 'user'} size={18} color={c.priText} />
                      <T w="bold" style={{ flex: 1 }}>
                        {p.name}
                        {p.id === b.plan ? ' · پلن فعلی' : ''}
                      </T>
                      {term && <T w="semibold">{`${formatToman(perMonthOf(p, term, seatsFor(p, b.used)), true)} در ماه`}</T>}
                    </View>
                    <T size={13} color={c.mute}>
                      {ok ? p.blurb : `دفتر شما ${toFaDigits(b.used)} نفر است؛ این پلن جا ندارد.`}
                    </T>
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
                onPress={() => setWant(seatsFor(plan, Math.max(b.used, seats - 1)))}
                disabled={seats <= Math.max(b.used, plan.seats)}
              />
              <T w="bold" size={17}>
                {toFaDigits(seats)}
              </T>
              <Button kind="ghost" title="+" onPress={() => setWant(seatsFor(plan, seats + 1))} disabled={seats >= plan.extra.max} />
            </Card>
          )}

          {plan && term && (
            <Card style={{ padding: 16, gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <T style={{ flex: 1 }} color={c.ink2}>
                  {`پلن ${plan.name}${plan.extra ? ` برای ${toFaDigits(seats)} نفر` : ''}، ${term.name}`}
                </T>
                <T w="bold" size={18}>
                  {formatToman(amount)}
                </T>
              </View>
              <Button title={busy ? 'در حال رفتن به درگاه…' : 'پرداخت'} icon="card" onPress={() => void pay()} disabled={busy} />
              <T size={12.5} color={c.mute}>
                پرداخت در درگاه بانکی باز می‌شود. بعد از پرداخت صفحه را ببندید تا اشتراک اینجا تازه شود.
              </T>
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
                    {formatJalaliDay(tehranDayKey(new Date(p.paidAt ?? p.createdAt)))}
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
