import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { formatPlaque, headlinePrice, listingTitle, matchListing, suggestedCommission, toFaDigits, type KelidStore } from '@kelid/core';
import { useQuery, useStore } from '../../../src/data';
import { Group } from '../../../src/form';
import { Picker } from '../../../src/Picker';
import { listingStatusFor } from '../../../src/deals';
import { useToast } from '../../../src/Toast';
import { Button, Card, T } from '../../../src/ui';
import { useColors } from '../../../src/theme';

const load = async (s: KelidStore) => {
  const [deals, listings, clients] = await Promise.all([s.listDeals(), s.listListings(), s.listClients()]);
  return { deals, listings, clients };
};

/** شروع معامله (NewDealDialog وب): فایل، مشتری (جورترها بالا)، مبلغ و کمیسیون از پیشنهاد پر می‌شود. */
export default function NewDeal() {
  const c = useColors();
  const store = useStore();
  const toast = useToast();
  const p = useLocalSearchParams<{ listingId?: string }>();
  const data = useQuery('deals', load);
  const [pick, setPick] = useState(p.listingId ?? '');
  const [clientId, setClientId] = useState('');
  const [busy, setBusy] = useState(false);
  if (!data) return <View style={{ flex: 1, backgroundColor: c.bg }} />;

  // فایلی که معاملهٔ بازی دارد دوباره نمی‌رود، مگر آن معامله سر نگرفته باشد.
  const taken = new Map(data.deals.filter((d) => d.stage !== 'lost').map((d) => [d.listingId, d.id]));
  const l = data.listings.find((x) => x.id === pick);
  const scored = l
    ? data.clients.map((cl) => ({ cl, score: matchListing(l, cl.need).score })).sort((a, b) => b.score - a.score)
    : data.clients.map((cl) => ({ cl, score: 0 }));
  const existing = l ? taken.get(l.id) : undefined;

  const submit = async () => {
    if (!l || existing || busy) return;
    setBusy(true);
    try {
      const price = l.deal === 'sale' ? l.price.total : l.price.deposit;
      const rent = l.deal === 'rent' ? l.price.monthlyRent : undefined;
      const fee = suggestedCommission(l.deal, price, rent) || undefined;
      const d = await store.addDeal({
        listingId: l.id,
        clientId: clientId || undefined,
        stage: 'talking',
        price,
        rent,
        commissionBuyer: fee,
        commissionSeller: fee,
        checklist: [],
      });
      const status = listingStatusFor('talking', l.status);
      if (status) await store.updateListing(l.id, { status });
      toast('معامله شروع شد');
      router.replace(`/deals/${d.id}`);
    } catch (e) {
      console.error(e);
      setBusy(false);
      Alert.alert('ذخیره نشد', 'دوباره امتحان کنید.');
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 22 }}
      keyboardShouldPersistTaps="handled"
    >
      <Group title="کدام فایل؟">
        <Picker
          label="فایل"
          value={pick}
          onChange={setPick}
          options={data.listings
            .filter((x) => x.status !== 'closed' || x.id === pick)
            .map((x) => ({ value: x.id, label: listingTitle(x), hint: `${formatPlaque(x.plaque)} · ${x.neighborhood} · ${headlinePrice(x, true)}` }))}
        />
        {existing && (
          <Card style={{ padding: 14, gap: 8 }}>
            <T color={c.ink2}>این فایل معاملهٔ باز دارد.</T>
            <Button title="باز کردن همان معامله" kind="ghost" onPress={() => router.replace(`/deals/${existing}`)} />
          </Card>
        )}
      </Group>
      <Group title="با کدام مشتری؟">
        <Picker
          label="مشتری"
          value={clientId}
          onChange={setClientId}
          options={[
            { value: '', label: 'بعداً' },
            ...scored.map(({ cl, score }) => ({
              value: cl.id,
              label: cl.name,
              hint: score >= 40 ? `${toFaDigits(score)}٪ جور` : toFaDigits(cl.phone),
            })),
          ]}
        />
        <T size={13} color={c.mute}>
          مبلغ و کمیسیون از قیمت فایل پر می‌شود و بعداً در پروندهٔ معامله عوض می‌شود.
        </T>
      </Group>
      <Button title={busy ? 'در حال ذخیره…' : 'شروع معامله'} icon="deal" onPress={() => void submit()} disabled={!l || !!existing || busy} />
    </ScrollView>
  );
}
