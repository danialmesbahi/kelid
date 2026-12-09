import { Image, Pressable, View } from 'react-native';
import {
  addDays,
  checklistFor,
  dealCommission,
  formatJalaliDay,
  formatToman,
  listingPlace,
  listingTitle,
  tehranDayKey,
  toFaDigits,
  type Client,
  type Deal,
  type Listing,
} from '@kelid/core';
import { useCoverUri } from './covers';
import { STAGE_LABEL } from './deals';
import { initial } from './people';
import { Cover, Icon, Plaque, T } from './ui';
import { mix } from './form';
import { useColors } from './theme';

/** «امروز»، «فردا»، «دیروز» یا تاریخ (dayName وب). */
export function dayName(key: string, today = tehranDayKey()): string {
  if (key === today) return 'امروز';
  if (key === addDays(today, 1)) return 'فردا';
  if (key === addDays(today, -1)) return 'دیروز';
  return formatJalaliDay(key);
}

/** عکس اول فایل در قاب مربع گرد؛ بی‌عکس، تصویر پیش‌فرض نوع ملک. */
export function Thumb({ l, size, radius }: { l?: Listing; size: number; radius: number }) {
  const c = useColors();
  const uri = useCoverUri(l?.id ?? '');
  const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
  return (
    <View style={{ width: size, height: size, borderRadius: radius, overflow: 'hidden', backgroundColor: c.sunk }}>
      {l && (uri ? <Image source={{ uri }} style={fill} /> : <Cover kind={l.kind} style={fill} />)}
    </View>
  );
}

/** کارت معامله (DealCard وب): عکس و پلاک و مبلغ، مشتری و کمیسیون، پیشرفت چک‌لیست و روز محضر. */
export function DealCard({ d, l, cl, onPress }: { d: Deal; l?: Listing; cl?: Client; onPress: () => void }) {
  const c = useColors();
  const items = l ? checklistFor(l.deal) : [];
  const doneItems = items.filter((i) => d.checklist.includes(i.id)).length;
  const pct = items.length ? doneItems / items.length : 0;
  const commission = dealCommission(d);
  const today = tehranDayKey();
  const due = d.dueDay && d.stage !== 'done' ? d.dueDay : undefined;
  const isDone = d.stage === 'done';
  const dueText = due ? (dayName(due, today) === formatJalaliDay(due) ? formatJalaliDay(due).split(' ').slice(1).join(' ') : dayName(due, today)) : '';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${l ? listingTitle(l) : 'فایل'}، ${cl?.name ?? 'بدون مشتری'}، ${STAGE_LABEL[d.stage]}`}
      style={({ pressed }) => ({
        gap: 10,
        padding: 10,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: c.line,
        backgroundColor: c.paper,
        overflow: 'hidden',
        shadowColor: '#121412',
        shadowOpacity: 0.1,
        shadowRadius: 11,
        shadowOffset: { width: 0, height: 6 },
        transform: [{ scale: pressed ? 0.985 : 1 }],
      })}
    >
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Thumb l={l} size={66} radius={12} />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {l && <Plaque value={l.plaque} deal={l.deal} small />}
            <View style={{ flex: 1 }} />
            {!!d.price && (
              <T size={13} w="bold" numberOfLines={1}>
                {formatToman(d.price)}
              </T>
            )}
          </View>
          <T size={14.5} w="bold" numberOfLines={1} style={{ lineHeight: 21 }}>
            {l ? listingTitle(l) : 'فایل حذف شده'}
          </T>
          <T size={12.5} color={c.mute} numberOfLines={1}>
            {l ? listingPlace(l) : ''}
          </T>
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 10, borderTopWidth: 1, borderStyle: 'dashed', borderColor: c.line2 }}>
        <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: c.sunk }}>
          <T size={13} w="bold">
            {cl ? initial(cl.name) : '؟'}
          </T>
        </View>
        <T size={14} w="semibold" numberOfLines={1} style={{ flex: 1 }}>
          {cl?.name ?? 'بدون مشتری'}
        </T>
        {commission > 0 && (
          <View style={{ paddingVertical: 2, paddingHorizontal: 9, borderRadius: 99, backgroundColor: mix(c.brass, c.paper, 0.13) }}>
            <T size={12.5} w="bold" color={c.brassText}>
              {formatToman(commission)}
            </T>
          </View>
        )}
      </View>
      {items.length > 0 && !isDone && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1, height: 5, borderRadius: 99, overflow: 'hidden', backgroundColor: c.sunk }}>
            <View style={{ width: `${pct * 100}%`, height: '100%', borderRadius: 99, backgroundColor: c.pri }} />
          </View>
          <T size={12.5} color={c.mute}>
            {`${toFaDigits(doneItems)}/${toFaDigits(items.length)}`}
          </T>
          {due && (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                height: 24,
                paddingHorizontal: 8,
                borderRadius: 99,
                backgroundColor: due <= today ? c.warnTint : c.sunk,
              }}
            >
              <Icon name="cal" size={14} color={due <= today ? c.warn : c.ink2} />
              <T size={12.5} w="semibold" color={due <= today ? c.warn : c.ink2}>
                {dueText}
              </T>
            </View>
          )}
        </View>
      )}
      {isDone && (
        <View
          style={{
            alignSelf: 'flex-end',
            marginTop: 4,
            marginBottom: 10,
            paddingVertical: 2,
            paddingHorizontal: 10,
            borderWidth: 2,
            borderColor: c.brass,
            borderRadius: 9,
            transform: [{ rotate: '-8deg' }],
          }}
        >
          <T size={13} w="bold" color={c.brassText}>
            {l?.deal === 'sale' ? 'فروخته شد' : 'اجاره رفت'}
          </T>
        </View>
      )}
    </Pressable>
  );
}
