import { Redirect as ProRedirect } from 'expo-router';
import { useFileOnly } from '../../src/auth/AuthContext';
import { PageSkeleton } from '../../src/Skeleton';
import { useState, type ReactNode } from 'react';
import { Animated, KeyboardAvoidingView, Pressable, ScrollView, TextInput, View } from 'react-native';
import { showMessage } from '../../src/messages';
import { runAction } from '../../src/actions';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import {
  DEAL_STAGES,
  addDays,
  checklistFor,
  dealCommission,
  dealLabel,
  formatJalaliDay,
  formatToman,
  listingTitle,
  suggestedCommission,
  tehranDayKey,
  toFaDigits,
  type Client,
  type Deal,
  type DealStage,
  type KelidStore,
  type Listing,
  type NewDeal,
} from '@kelid/core';
import type { IconName } from '@kelid/ui/icons';
import { CheckIndicator, Tap, useMotionValue } from '../../src/motion';
import { useQuery, useStore } from '../../src/data';
import { Thumb } from '../../src/DealCard';
import { STAGE_LABEL, useMoveDeal } from '../../src/deals';
import { Label, amountText, mix, parseAmount } from '../../src/form';
import { Picker } from '../../src/Picker';
import { useToast } from '../../src/Toast';
import { Icon, Plaque, T } from '../../src/ui';
import { JalaliPicker } from '../../src/when';
import { font, useColors } from '../../src/theme';

const RingProgress = Animated.createAnimatedComponent(Circle);
const circumference = 2 * Math.PI * 21.5;

type Data = { deals: Deal[]; listings: Listing[]; clients: Client[] };
const load = async (s: KelidStore): Promise<Data> => {
  const [deals, listings, clients] = await Promise.all([s.listDeals(), s.listListings(), s.listClients()]);
  return { deals, listings, clients };
};

/** پروندهٔ یک معامله، تمام‌صفحه روی گوشی (DealPanel وب). هر تغییر همان لحظه ذخیره می‌شود؛ دکمهٔ ذخیره ندارد. */
export default function DealScreen() {
  return useFileOnly() ? <ProRedirect href="/plans" /> : <DealScreenContent />;
}

function DealScreenContent() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useQuery('deals', load);
  const d = data?.deals.find((x) => x.id === id);
  if (!data) return <PageSkeleton kind="deal" />;
  if (!d)
    return (
      <View style={{ flex: 1, backgroundColor: c.paper, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 }}>
        <T color={c.mute}>این معامله پیدا نشد.</T>
        <Pressable onPress={() => router.back()} accessibilityRole="button">
          <T w="semibold" color={c.priText}>
            بستن
          </T>
        </Pressable>
      </View>
    );
  return <DealPanel key={d.id} d={d} l={data.listings.find((x) => x.id === d.listingId)} clients={data.clients} />;
}

/** فیلد مبلغ: هنگام نوشتن جداکننده می‌گیرد، با بیرون رفتن ذخیره می‌شود؛ «تومان» داخل فیلد سمت چپ. */
function Money({ label, value, onSave }: { label: string; value?: number; onSave: (v: number | undefined) => void }) {
  const c = useColors();
  const [text, setText] = useState(amountText(value));
  const [last, setLast] = useState(value);
  if (value !== last) {
    setLast(value);
    setText(amountText(value));
  }
  return (
    <View style={{ gap: 7 }}>
      <Label text={label} />
      <View style={{ justifyContent: 'center' }}>
        <TextInput
          value={text}
          onChangeText={(v) => setText(amountText(parseAmount(v)))}
          onBlur={() => parseAmount(text) !== value && onSave(parseAmount(text))}
          keyboardType="number-pad"
          returnKeyType="done"
          accessibilityLabel={label}
          style={{
            height: 50,
            paddingStart: 14,
            paddingEnd: 54,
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
        <T size={12.5} color={c.mute} style={{ position: 'absolute', end: 14 }} pointerEvents="none">
          تومان
        </T>
      </View>
    </View>
  );
}

function DealPanel({ d, l, clients }: { d: Deal; l?: Listing; clients: Client[] }) {
  const c = useColors();
  const store = useStore();
  const toast = useToast();
  const moveDeal = useMoveDeal();
  const insets = useSafeAreaInsets();
  const [notes, setNotes] = useState(d.notes ?? '');
  const [picker, setPicker] = useState(false);
  const [undo, setUndo] = useState<{ run: () => Promise<boolean>; to: DealStage } | null>(null);
  const today = tehranDayKey();
  const items = l ? checklistFor(l.deal) : [];
  const doneCount = items.filter((i) => d.checklist.includes(i.id)).length;
  const lease = !!l && l.deal !== 'sale';
  const suggestion = l ? suggestedCommission(l.deal, d.price, d.rent) : 0;
  const stageIdx = DEAL_STAGES.findIndex((s) => s.id === d.stage);
  const cur = DEAL_STAGES[stageIdx];
  const ring = items.length ? doneCount / items.length : 0;
  const progress = useMotionValue(ring, 300, ring, false);
  const close = () => router.back();

  const save = (patch: Partial<NewDeal>) => void store.updateDeal(d.id, patch).catch(() => showMessage('ذخیره نشد', 'دوباره امتحان کنید.'));
  const move = (stage: DealStage) => {
    const from = d.stage;
    void moveDeal(d, l, stage, { quiet: true }).then((run) => run && setUndo({ run, to: from }));
  };
  const toggle = (id: string, on: boolean) => save({ checklist: on ? [...d.checklist, id] : d.checklist.filter((x) => x !== id) });
  const remove = () =>
    showMessage(
      'پرونده این معامله حذف شود؟',
      `${l ? `پرونده معامله ${listingTitle(l)} پاک می‌شود و در سابقه و گزارش‌ها نمی‌آید.` : 'پرونده این معامله پاک می‌شود.'} اگر فقط معامله انجام نشده، «معامله سر نگرفت» را بزنید.`,
      [
        { text: 'انصراف', style: 'cancel' },
        {
          text: 'بله، حذف شود',
          style: 'destructive',
          onPress: async () => {
            if (!(await runAction(() => store.archiveDeal(d.id), 'معامله حذف نشد'))) return;
            close();
            toast('معامله حذف شد', { label: 'برگرداندن', run: () => store.restoreDeal(d.id) });
          },
        },
      ],
    );

  const t3 = (text: string) => (
    <T size={15} w="bold">
      {text}
    </T>
  );
  const undoBtn = undo && (
    <Pressable
      onPress={async () => {
        if (await undo.run()) setUndo(null);
      }}
      accessibilityRole="button"
      style={{
        minHeight: 28,
        paddingHorizontal: 10,
        justifyContent: 'center',
        borderRadius: 99,
        backgroundColor: c.paper,
        borderWidth: 1,
        borderColor: c.line2,
      }}
    >
      <T size={12.5} w="bold">
        {`برگرداندن به «${STAGE_LABEL[undo.to]}»`}
      </T>
    </Pressable>
  );
  const pill = (icon: IconName, body: ReactNode, tone: { bg: string; fg: string }) => (
    <View
      accessibilityLiveRegion="polite"
      style={{
        alignSelf: 'center',
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 8,
        marginTop: -6,
        // <p> وب حاشیهٔ پایین پیش‌فرض دارد
        marginBottom: 12,
        paddingVertical: 6,
        paddingHorizontal: 14,
        borderRadius: 99,
        backgroundColor: tone.bg,
      }}
    >
      <Icon name={icon} size={14} thick={icon === 'check'} color={tone.fg} />
      <T size={12.5} color={tone.fg} style={{ textAlign: 'center', flexShrink: 1 }}>
        {body}
      </T>
      {undoBtn}
    </View>
  );
  const chip = (label: string, on: boolean, onPress: () => void, icon?: boolean) => (
    <View key={label} style={{ width: '25%', padding: 3 }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        style={({ pressed }) => ({
          height: 42,
          flexDirection: 'row',
          gap: 6,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 6,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: on ? 'transparent' : c.line2,
          backgroundColor: on ? c.priTint : pressed ? c.sunk : c.paper,
        })}
      >
        {icon && <Icon name="cal" size={16} color={on ? c.priText : c.ink2} />}
        <T size={14} w="semibold" color={on ? c.priText : c.ink2} numberOfLines={1}>
          {label}
        </T>
      </Pressable>
    </View>
  );
  const ftBtn = (label: string, icon: IconName, color: string, onPress: () => void) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flex: 1,
        height: 48,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingHorizontal: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: mix(color, c.paper, 0.42),
        backgroundColor: pressed ? mix(color, c.paper, 0.1) : 'transparent',
      })}
    >
      <Icon name={icon} size={16} color={color} />
      <T size={15} w="semibold" color={color} numberOfLines={1}>
        {label}
      </T>
    </Pressable>
  );

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.paper }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingTop: Math.max(14, insets.top),
          paddingBottom: 14,
          paddingStart: 16,
          paddingEnd: 12,
          borderBottomWidth: 1,
          borderColor: c.line,
        }}
      >
        <Thumb l={l} size={60} radius={14} />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {l && <Plaque value={l.plaque} deal={l.deal} small />}
            <T size={12.5} color={c.mute}>
              {l ? dealLabel[l.deal] : ''}
            </T>
          </View>
          <T size={17} w="bold" numberOfLines={1} accessibilityRole="header">
            {l ? listingTitle(l) : 'فایل حذف شده'}
          </T>
          {l && (
            <Pressable
              onPress={() => {
                router.back();
                router.push(`/files/${l.id}`);
              }}
              accessibilityRole="link"
              style={{ alignSelf: 'flex-start' }}
            >
              <T size={12.5} w="semibold" color={c.priText}>
                پرونده فایل
              </T>
            </Pressable>
          )}
        </View>
        <Pressable
          onPress={close}
          accessibilityRole="button"
          style={({ pressed }) => ({
            height: 40,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingStart: 14,
            paddingEnd: 12,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: c.line2,
            backgroundColor: pressed ? c.sunk : c.paper,
          })}
        >
          <Icon name="x" size={16} color={c.ink} />
          <T size={14} w="semibold">
            بستن
          </T>
        </Pressable>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 24, gap: 20 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row' }} accessibilityLabel="مرحله معامله">
          {DEAL_STAGES.map((s, i) => {
            const on = d.stage === s.id;
            const past = i < stageIdx;
            const last = i === DEAL_STAGES.length - 1;
            const dotBg = past ? c.pri : on && last ? c.brass : c.paper;
            const dotLine = past || on ? (on && last ? c.brass : c.pri) : c.line2;
            return (
              <Tap
                key={s.id}
                onPress={() => move(s.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={s.label}
                style={{ flex: 1, alignItems: 'center', gap: 7, paddingVertical: 2 }}
              >
                {/* هر خط فقط تا لبهٔ دایرهٔ خودش می‌رسد تا روی عدد مرحلهٔ کناری نیفتد. */}
                <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' }}>
                  <View style={{ flex: 1, height: 2, backgroundColor: i === 0 ? 'transparent' : past || on ? c.pri : c.line2 }} />
                  <View
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 18,
                      borderWidth: 2,
                      borderColor: dotLine,
                      backgroundColor: dotBg,
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: on ? `0 0 0 5px ${last ? mix(c.brass, c.paper, 0.22) : c.priTint}` : undefined,
                    }}
                  >
                    {past ? (
                      <Icon name="check" size={16} thick color={c.priInk} />
                    ) : (
                      <T size={14} w="bold" color={on ? (last ? c.priInk : c.priText) : c.mute}>
                        {toFaDigits(i + 1)}
                      </T>
                    )}
                  </View>
                  <View style={{ flex: 1, height: 2, backgroundColor: last ? 'transparent' : past ? c.pri : c.line2 }} />
                </View>
                <T size={13} w={on ? 'bold' : 'semibold'} color={on ? c.ink : c.mute}>
                  {s.label}
                </T>
              </Tap>
            );
          })}
        </View>
        {cur &&
          pill(
            'check',
            <>
              {'الان در مرحله '}
              <T size={12.5} w="bold" color={d.stage === 'done' ? c.brassText : c.priText}>{`«${cur.label}»`}</T>
              {` · ${cur.hint}`}
            </>,
            d.stage === 'done' ? { bg: mix(c.brass, c.paper, 0.14), fg: c.brassText } : { bg: c.priTint, fg: c.priText },
          )}
        {d.stage === 'lost' && pill('out', 'این معامله سر نگرفته؛ با زدن یکی از مرحله‌ها به جریان برمی‌گردد.', { bg: c.warnTint, fg: c.warn })}

        <Picker
          label="مشتری"
          value={d.clientId ?? ''}
          onChange={(v) => save({ clientId: v || undefined })}
          options={[{ value: '', label: 'بدون مشتری' }, ...clients.map((x) => ({ value: x.id, label: x.name, hint: toFaDigits(x.phone) }))]}
        />

        <View style={{ gap: 12 }}>
          <Money label={lease ? 'ودیعه' : 'قیمت توافقی'} value={d.price} onSave={(price) => save({ price })} />
          {l?.deal === 'rent' && <Money label="اجاره ماهانه" value={d.rent} onSave={(rent) => save({ rent })} />}
        </View>

        <View style={{ gap: 12, padding: 14, borderWidth: 1, borderColor: c.line, borderRadius: 18, backgroundColor: c.paper2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {t3('کمیسیون')}
            <View style={{ flex: 1 }} />
            <T size={21} w="bold" color={c.brassText}>
              {dealCommission(d) ? formatToman(dealCommission(d)) : '—'}
            </T>
          </View>
          <Money label={lease ? 'از مستأجر' : 'از خریدار'} value={d.commissionBuyer} onSave={(commissionBuyer) => save({ commissionBuyer })} />
          <Money label={lease ? 'از موجر' : 'از فروشنده'} value={d.commissionSeller} onSave={(commissionSeller) => save({ commissionSeller })} />
          {suggestion > 0 && (suggestion !== d.commissionBuyer || suggestion !== d.commissionSeller) && (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                paddingVertical: 8,
                paddingStart: 10,
                paddingEnd: 8,
                borderRadius: 12,
                backgroundColor: mix(c.brass, c.paper, 0.11),
              }}
            >
              <Icon name="spark" size={16} color={c.brass} />
              <T size={12.5} color={c.ink2} style={{ flex: 1, lineHeight: 20 }}>
                {'پیشنهاد: '}
                <T size={12.5} w="bold" color={c.ink2}>
                  {formatToman(suggestion)}
                </T>
                {' از هر طرف'}
                <T size={12.5} color={c.mute}>{` (${lease ? 'یک‌چهارم اجاره یک ماه' : 'نیم درصد قیمت'}؛ با تعرفه شهرتان تطبیق دهید)`}</T>
              </T>
              <Pressable
                onPress={() => save({ commissionBuyer: suggestion, commissionSeller: suggestion })}
                accessibilityRole="button"
                style={{
                  height: 34,
                  paddingHorizontal: 12,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: c.line2,
                  backgroundColor: c.paper,
                  justifyContent: 'center',
                }}
              >
                <T size={13.5} w="semibold">
                  اعمال
                </T>
              </Pressable>
            </View>
          )}
        </View>

        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {t3(l?.deal === 'sale' ? 'روز محضر' : 'روز امضا')}
            <View style={{ flex: 1 }} />
            <T size={14} w="bold">
              {d.dueDay ? formatJalaliDay(d.dueDay) : 'تعیین نشده'}
            </T>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -3 }}>
            {[
              { k: today, t: 'امروز' },
              { k: addDays(today, 1), t: 'فردا' },
              { k: addDays(today, 7), t: 'هفته بعد' },
            ].map((q) => chip(q.t, d.dueDay === q.k, () => save({ dueDay: q.k })))}
            {chip('تقویم', false, () => setPicker((v) => !v), true)}
            {!!d.dueDay && chip('بدون روز', false, () => save({ dueDay: undefined }))}
          </View>
          {picker && (
            <JalaliPicker
              value={d.dueDay ?? today}
              onChange={(k) => {
                save({ dueDay: k });
                setPicker(false);
              }}
            />
          )}
          {!!d.dueDay && (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: '/visit',
                  params: { listingId: d.listingId, clientId: d.clientId ?? '', day: d.dueDay, time: '10:00', kind: 'signing' },
                })
              }
              accessibilityRole="button"
              style={{ alignSelf: 'flex-start', paddingVertical: 4 }}
            >
              <T size={14} w="semibold" color={c.priText}>
                + ثبت قرار امضا در تقویم
              </T>
            </Pressable>
          )}
        </View>

        {items.length > 0 && (
          <View
            style={{
              gap: 4,
              paddingTop: 14,
              paddingHorizontal: 10,
              paddingBottom: 10,
              borderWidth: 1,
              borderColor: c.line,
              borderRadius: 20,
              backgroundColor: c.paper2,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4, paddingHorizontal: 6 }}>
              <View style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
                <Svg width={48} height={48} style={{ position: 'absolute' }}>
                  <Circle cx={24} cy={24} r={21.5} stroke={c.sunk} strokeWidth={5} fill={c.paper} />
                  <RingProgress
                    cx={24}
                    cy={24}
                    r={21.5}
                    stroke={c.pri}
                    strokeWidth={5}
                    fill="none"
                    strokeDasharray={[circumference, circumference]}
                    strokeDashoffset={progress.interpolate({ inputRange: [0, 1], outputRange: [circumference, 0] })}
                    transform="rotate(-90 24 24)"
                  />
                </Svg>
                <T size={11.5} w="bold">{`${toFaDigits(Math.round(ring * 100))}٪`}</T>
              </View>
              <View>
                {t3('چک‌لیست قرارداد')}
                <T size={12.5} color={c.mute}>
                  {`${toFaDigits(doneCount)} از ${toFaDigits(items.length)} آماده است`}
                </T>
              </View>
            </View>
            {items.map((it) => {
              const on = d.checklist.includes(it.id);
              return (
                <Pressable
                  key={it.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={it.label}
                  onPress={() => toggle(it.id, !on)}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    minHeight: 44,
                    paddingHorizontal: 10,
                    borderRadius: 12,
                    backgroundColor: pressed ? c.sunk : 'transparent',
                  })}
                >
                  <CheckIndicator checked={on} />
                  <T size={14} color={on ? c.mute : c.ink} style={on ? { textDecorationLine: 'line-through', textDecorationColor: c.line2 } : undefined}>
                    {it.label}
                  </T>
                </Pressable>
              );
            })}
          </View>
        )}

        <View style={{ gap: 7 }}>
          <Label text="یادداشت" />
          <TextInput
            value={notes}
            onChangeText={setNotes}
            onBlur={() => notes !== (d.notes ?? '') && save({ notes: notes.trim() || undefined })}
            multiline
            placeholder="شرط‌ها، قول‌ها، تاریخ تحویل…"
            placeholderTextColor={c.faint}
            accessibilityLabel="یادداشت"
            style={{
              minHeight: 96,
              paddingHorizontal: 14,
              paddingVertical: 12,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: c.line2,
              backgroundColor: c.paper,
              color: c.ink,
              fontFamily: font.regular,
              fontSize: 16,
              lineHeight: 28,
              textAlign: 'right',
              textAlignVertical: 'top',
            }}
          />
        </View>
      </ScrollView>

      <View style={{ gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: Math.max(12, insets.bottom), borderTopWidth: 1, borderColor: c.line }}>
        {d.stage !== 'done' && d.stage !== 'lost' && (
          <Pressable
            onPress={() => move(DEAL_STAGES[Math.min(stageIdx + 1, DEAL_STAGES.length - 1)]!.id)}
            accessibilityRole="button"
            style={({ pressed }) => ({
              height: 48,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              borderRadius: 12,
              backgroundColor: c.pri,
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <T size={15} w="semibold" color={c.priInk}>
              {stageIdx === DEAL_STAGES.length - 2 ? 'معامله تمام شد' : `رفتن به «${DEAL_STAGES[stageIdx + 1]?.label}»`}
            </T>
            <Icon name="chl" size={16} color={c.priInk} />
          </Pressable>
        )}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {d.stage !== 'lost' && ftBtn('معامله سر نگرفت', 'out', c.warn, () => move('lost'))}
          {ftBtn('حذف پرونده', 'trash', c.bad, remove)}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
