import { Redirect as ProRedirect } from 'expo-router';
import { useFileOnly } from '../src/auth/AuthContext';
import { SectionSkeleton } from '../src/Skeleton';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  DEAL_STAGES,
  dealLabel,
  formatJalaliDay,
  formatToman,
  listingPlace,
  listingTitle,
  normalizeForSearch,
  searchText,
  tehranDayKey,
  toFaDigits,
  type Deal,
  type DealStage,
  type DealType,
  type KelidStore,
} from '@kelid/core';
import { useQuery } from '../src/data';
import { DialogSheet } from '../src/dialog';
import { STAGE_LABEL } from '../src/deals';
import { Picker } from '../src/Picker';
import { Icon, Plaque, T } from '../src/ui';
import { font, useColors } from '../src/theme';

const load = async (s: KelidStore) => {
  const [deals, listings, clients] = await Promise.all([s.listDeals(), s.listListings(), s.listClients()]);
  return { deals, listings, clients };
};
const KINDS: DealType[] = ['sale', 'rent', 'full'];

/** همهٔ معامله‌ها در یک فهرست، با جستجو و فیلتر مرحله و نوع (AllDeals وب). */
export default function AllDealsScreen() {
  return useFileOnly() ? <ProRedirect href="/plans" /> : <AllDealsScreenContent />;
}

function AllDealsScreenContent() {
  const c = useColors();
  const params = useLocalSearchParams<{ stage?: string }>();
  const data = useQuery('deals', load);
  const [stage, setStage] = useState<DealStage | ''>((params.stage as DealStage | undefined) ?? '');
  const [kind, setKind] = useState<DealType | ''>('');
  const [q, setQ] = useState('');
  const close = () => router.back();

  const listings = new Map((data?.listings ?? []).map((l) => [l.id, l]));
  const clients = new Map((data?.clients ?? []).map((x) => [x.id, x]));
  const nq = normalizeForSearch(q);
  const matches = (d: Deal) => {
    if (!nq) return true;
    const l = listings.get(d.listingId);
    const cl = d.clientId ? clients.get(d.clientId) : undefined;
    return (l && searchText(l).includes(nq)) || (cl && normalizeForSearch(`${cl.name} ${cl.phone}`).includes(nq));
  };
  const base = (data?.deals ?? []).filter((d) => (!kind || listings.get(d.listingId)?.deal === kind) && matches(d));
  const found = base.filter((d) => !stage || d.stage === stage);
  const stages: Array<{ id: DealStage | ''; label: string }> = [{ id: '', label: 'همه مرحله‌ها' }, ...DEAL_STAGES, { id: 'lost', label: STAGE_LABEL.lost }];

  const tools = (
    <View style={{ gap: 10, paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderColor: c.line }}>
      <View style={{ justifyContent: 'center' }}>
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="فایل، محله، پلاک یا مشتری"
          placeholderTextColor={c.faint}
          accessibilityLabel="جستجو در معامله‌ها"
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
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Picker
            label="مرحله"
            bare
            value={stage}
            onChange={(v) => setStage(v as DealStage | '')}
            options={stages.map((s) => ({ value: s.id, label: s.label, hint: toFaDigits(s.id ? base.filter((d) => d.stage === s.id).length : base.length) }))}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Picker
            label="نوع"
            bare
            value={kind}
            onChange={(v) => setKind(v as DealType | '')}
            options={[{ value: '', label: 'همه نوع‌ها' }, ...KINDS.map((k) => ({ value: k, label: dealLabel[k] }))]}
          />
        </View>
      </View>
    </View>
  );

  return (
    <DialogSheet title="همه معامله‌ها" sub={data ? `${toFaDigits(found.length)} معامله` : undefined} onClose={close} tools={tools} full>
      {!data && <SectionSkeleton kind="results" />}
      <View style={{ marginTop: -12 }}>
        {found.map((d, i) => {
          const l = listings.get(d.listingId);
          const cl = d.clientId ? clients.get(d.clientId) : undefined;
          const day = tehranDayKey(new Date(d.closedAt ?? d.updatedAt));
          return (
            <Pressable
              key={d.id}
              onPress={() => router.push(`/deal/${d.id}`)}
              accessibilityRole="button"
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 16,
                paddingVertical: 14,
                paddingHorizontal: 4,
                borderBottomWidth: i < found.length - 1 ? 1 : 0,
                borderColor: c.line,
                backgroundColor: pressed ? c.sunk : 'transparent',
                opacity: d.stage === 'lost' ? 0.6 : 1,
              })}
            >
              <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                {l && <Plaque value={l.plaque} deal={l.deal} small />}
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <T size={14} w="semibold" numberOfLines={1}>
                    {l ? listingTitle(l) : 'فایل حذف شده'}
                  </T>
                  <T size={12.5} color={c.mute} numberOfLines={1}>
                    {[l && listingPlace(l), cl?.name ?? 'بدون مشتری'].filter(Boolean).join(' · ')}
                  </T>
                </View>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 3 }}>
                <T size={14}>{d.price ? formatToman(d.price) : '—'}</T>
                <T size={12.5} color={d.stage === 'done' ? c.brassText : c.mute} numberOfLines={1}>
                  {`${STAGE_LABEL[d.stage]} · ${formatJalaliDay(day).split(' ').slice(1).join(' ')}`}
                </T>
              </View>
            </Pressable>
          );
        })}
        {data && found.length === 0 && (
          <View
            style={{
              marginTop: 16,
              marginHorizontal: 6,
              paddingVertical: 14,
              paddingHorizontal: 12,
              borderWidth: 1.5,
              borderStyle: 'dashed',
              borderColor: c.line2,
              borderRadius: 14,
            }}
          >
            <T size={12.5} color={c.mute} style={{ textAlign: 'center' }}>
              معامله‌ای با این جستجو پیدا نشد.
            </T>
          </View>
        )}
      </View>
    </DialogSheet>
  );
}
