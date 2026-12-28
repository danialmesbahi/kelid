import { Redirect as ProRedirect } from 'expo-router';
import { useFileOnly } from '../src/auth/AuthContext';
import { SectionSkeleton } from '../src/Skeleton';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { showFailure } from '../src/actions';
import { router, useLocalSearchParams } from 'expo-router';
import {
  headlinePrice,
  listingPlace,
  listingTitle,
  matchListing,
  normalizeForSearch,
  searchText,
  suggestedCommission,
  toFaDigits,
  type KelidStore,
} from '@kelid/core';
import { useQuery, useStore } from '../src/data';
import { DialogSheet, SheetButtons } from '../src/dialog';
import { listingStatusFor } from '../src/deals';
import { Label } from '../src/form';
import { initial } from '../src/people';
import { Picker } from '../src/Picker';
import { useToast } from '../src/Toast';
import { Icon, Plaque, T } from '../src/ui';
import { font, useColors } from '../src/theme';

const load = async (s: KelidStore) => {
  const [deals, listings, clients] = await Promise.all([s.listDeals(), s.listListings(), s.listClients()]);
  return { deals, listings, clients };
};

/**
 * شروع معامله (NewDealDialog وب): فایل را پیدا کنید، مشتری را انتخاب کنید (مشتری‌هایی که با فایل جورند بالا می‌آیند).
 * مبلغ از قیمت فایل و کمیسیون از پیشنهاد پر می‌شود و بعداً در پروندهٔ معامله عوض می‌شود.
 */
export default function NewDealScreen() {
  return useFileOnly() ? <ProRedirect href="/plans" /> : <NewDealScreenContent />;
}

function NewDealScreenContent() {
  const c = useColors();
  const store = useStore();
  const toast = useToast();
  const params = useLocalSearchParams<{ listingId?: string }>();
  const data = useQuery('deals', load);
  const [q, setQ] = useState('');
  const [pick, setPick] = useState(params.listingId ?? '');
  const [clientId, setClientId] = useState('');
  const busy = useRef(false);
  const { height } = useWindowDimensions();
  const close = () => router.back();

  const taken = new Map((data?.deals ?? []).filter((d) => d.stage !== 'lost').map((d) => [d.listingId, d.id]));
  const nq = normalizeForSearch(q);
  const options = (data?.listings ?? []).filter((l) => l.status !== 'closed' && (!nq || searchText(l).includes(nq))).slice(0, 40);
  const l = data?.listings.find((x) => x.id === pick);
  const matches = l
    ? (data?.clients ?? [])
        .map((cl) => ({ cl, score: matchListing(l, cl.need).score }))
        .filter((m) => m.score >= 40)
        .sort((a, b) => b.score - a.score)
        .slice(0, 4)
    : [];
  const ok = !!l && !taken.has(l.id);

  const submit = async () => {
    if (!l || taken.has(l.id) || busy.current) return;
    busy.current = true;
    const price = l.deal === 'sale' ? l.price.total : l.price.deposit;
    const rent = l.deal === 'rent' ? l.price.monthlyRent : undefined;
    const fee = suggestedCommission(l.deal, price, rent) || undefined;
    let deal;
    try {
      deal = await store.addDeal({
        listingId: l.id,
        clientId: clientId || undefined,
        stage: 'talking',
        price,
        rent,
        commissionBuyer: fee,
        commissionSeller: fee,
        checklist: [],
      }, listingStatusFor('talking', l.status));
    } catch (error) {
      busy.current = false;
      showFailure(error, 'معامله ثبت نشد');
      return;
    }
    toast('معامله شروع شد');
    router.replace(`/deal/${deal.id}`);
  };

  const smallBtn = (label: string, onPress: () => void, filled?: boolean) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        height: 36,
        paddingHorizontal: filled ? 12 : 10,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: filled ? 1 : 0,
        borderColor: c.line2,
        backgroundColor: pressed ? c.sunk : filled ? c.paper : 'transparent',
      })}
    >
      <T size={14} w="semibold" color={filled ? c.ink : c.ink2}>
        {label}
      </T>
    </Pressable>
  );

  return (
    <DialogSheet
      title="معامله تازه"
      onClose={close}
      footer={<SheetButtons label="شروع معامله" onSubmit={() => void submit()} onCancel={close} disabled={!ok} />}
    >
      {!data ? (
        <SectionSkeleton kind="form" />
      ) : !l ? (
        <>
          <View style={{ gap: 7 }}>
            <Label text="کدام فایل؟" />
            <View style={{ justifyContent: 'center' }}>
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder="عنوان، پلاک، محله یا خیابان"
                placeholderTextColor={c.faint}
                accessibilityLabel="کدام فایل؟"
                style={{
                  height: 50,
                  paddingStart: 40,
                  paddingEnd: 14,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: c.line2,
                  backgroundColor: c.paper,
                  color: c.ink,
                  fontFamily: font.regular,
                  fontSize: 16,
                  textAlign: 'right',
                }}
              />
              <View style={{ position: 'absolute', start: 14 }} pointerEvents="none">
                <Icon name="search" size={16} color={c.mute} />
              </View>
            </View>
          </View>
          <ScrollView
            style={{ maxHeight: Math.min(360, height * 0.46), borderWidth: 1, borderColor: c.line, borderRadius: 16 }}
            contentContainerStyle={{ padding: 4 }}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            accessibilityLabel="فایل‌ها"
          >
            {options.map((x) => {
              const busyFile = taken.has(x.id);
              return (
                <Pressable
                  key={x.id}
                  onPress={() => setPick(x.id)}
                  accessibilityRole="button"
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    padding: 10,
                    borderRadius: 12,
                    backgroundColor: pressed ? c.sunk : 'transparent',
                    opacity: busyFile ? 0.6 : 1,
                  })}
                >
                  <Plaque value={x.plaque} deal={x.deal} small />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T size={14} w="semibold" numberOfLines={1}>
                      {listingTitle(x)}
                    </T>
                    <T size={12.5} color={c.mute} numberOfLines={1}>
                      {listingPlace(x)}
                    </T>
                  </View>
                  <T size={12.5} color={c.mute}>
                    {headlinePrice(x)}
                  </T>
                  {busyFile && (
                    <View style={{ height: 22, paddingHorizontal: 8, borderRadius: 99, justifyContent: 'center', backgroundColor: c.warnTint }}>
                      <T size={12} w="semibold" color={c.warn}>
                        در قراردادها
                      </T>
                    </View>
                  )}
                </Pressable>
              );
            })}
            {options.length === 0 && (
              <T size={13} color={c.mute} style={{ padding: 12 }}>
                فایلی پیدا نشد.
              </T>
            )}
          </ScrollView>
        </>
      ) : (
        <>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              padding: 12,
              borderWidth: 1,
              borderColor: c.line,
              borderRadius: 16,
              backgroundColor: c.paper2,
            }}
          >
            <Plaque value={l.plaque} deal={l.deal} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T w="semibold" numberOfLines={1}>
                {listingTitle(l)}
              </T>
              <T size={12.5} color={c.mute} numberOfLines={1}>
                {`${listingPlace(l)} · ${headlinePrice(l)}`}
              </T>
            </View>
            {smallBtn('عوض کردن', () => setPick(''))}
          </View>
          {taken.has(l.id) && (
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 10,
                paddingVertical: 12,
                paddingHorizontal: 14,
                borderRadius: 14,
                backgroundColor: c.warnTint,
              }}
            >
              <T size={14} w="semibold" color={c.warn} style={{ flex: 1, minWidth: 180 }}>
                این فایل قبلاً در قراردادها هست و دوباره اضافه نمی‌شود.
              </T>
              {smallBtn('دیدن معامله', () => router.replace(`/deal/${taken.get(l.id) ?? ''}`), true)}
            </View>
          )}
          {ok && matches.length > 0 && (
            <View style={{ gap: 8 }}>
              <T size={14} w="semibold" color={c.ink2}>
                مشتری‌هایی که با این فایل جورند
              </T>
              <View style={{ gap: 8 }}>
                {matches.map(({ cl, score }) => {
                  const on = clientId === cl.id;
                  return (
                    <Pressable
                      key={cl.id}
                      onPress={() => setClientId(on ? '' : cl.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 10,
                        paddingVertical: 8,
                        paddingHorizontal: 10,
                        borderRadius: 14,
                        borderWidth: on ? 2 : 1,
                        borderColor: on ? c.priText : c.line2,
                        backgroundColor: on ? c.priTint : c.paper,
                      }}
                    >
                      <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: c.sunk }}>
                        <T size={14} w="bold">
                          {initial(cl.name)}
                        </T>
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <T size={14} w="semibold" numberOfLines={1}>
                          {cl.name}
                        </T>
                        <T size={12.5} color={c.priText}>
                          {`${toFaDigits(score)}٪ جور`}
                        </T>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
          {ok && (
            <Picker
              label="مشتری"
              value={clientId}
              onChange={setClientId}
              options={[{ value: '', label: 'بعداً انتخاب می‌کنم' }, ...data.clients.map((x) => ({ value: x.id, label: x.name, hint: toFaDigits(x.phone) }))]}
            />
          )}
          {ok && (
            <T size={13} color={c.mute} style={{ lineHeight: 22 }}>
              مبلغ از قیمت فایل و کمیسیون از تعرفه پیشنهادی پر می‌شود؛ در پرونده معامله عوضشان کنید.
            </T>
          )}
        </>
      )}
    </DialogSheet>
  );
}
