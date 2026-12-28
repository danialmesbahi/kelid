import { isFileOnly } from '@kelid/core';
import { router } from 'expo-router';
import { SectionSkeleton } from './Skeleton';
import { useRef, useState } from 'react';
import { Keyboard, Linking, Platform, Pressable, TextInput, View } from 'react-native';
import { VOICE_MAX_SECONDS } from '@kelid/core/voice';
import { showMessage } from './messages';
import { useVoiceRecorder } from './useVoiceRecorder';
import { ProgressFill } from './motion';
import { remainingFree, type FillTickets, propertyDraftChips, dealLabel, formatArea, formatToman, toFaDigits, type ClientDraft, type ListingDraft, type VoiceDraft, type VoiceForm } from '@kelid/core';
import { mergeDrafts, ruleDraft } from '@kelid/core/voiceRules';
import { jalaliOf, tehranDayKey } from '@kelid/core/jalali';
import { ApiError, apiRequest } from '@kelid/core/client';
import { authApi } from './auth/api';
import { mobileLicense, useAuth } from './auth/AuthContext';
import { useQuery } from './data';
import { Icon, T } from './ui';
import { font, useColors } from './theme';

// در شبیه‌ساز بدون حساب، فقط سرور توسعهٔ روی همین مک کلید آوانگار را دارد.
const previewPort = __DEV__ ? process.env.EXPO_PUBLIC_KELID_MAC_VOICE_PORT : undefined;
const previewRoot = previewPort && /^\d{4,5}$/.test(previewPort) ? `http://127.0.0.1:${previewPort}` : null;
const TEXT_MAX = 4000;
const PHONE_CHIPS = 6;
const AD_LINK = /https?:\/\/(?:www\.)?(?:divar\.ir|sheypoor\.com)\/v\/\S+/i;
function VoiceTimer({ seconds }: { seconds: number }) {
  const c = useColors();
  const ending = VOICE_MAX_SECONDS - seconds <= 5;
  const color = ending ? c.warn : c.priText;
  const time = `${fa(seconds)} از ${fa(VOICE_MAX_SECONDS)} ثانیه`;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="زمان ضبط صدا"
      accessibilityValue={{ min: 0, max: VOICE_MAX_SECONDS, now: seconds, text: time }}
      style={{ minHeight: 96, padding: 14, gap: 14, justifyContent: 'center', backgroundColor: ending ? c.warnTint : c.priTint, borderRadius: 12 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="mic" size={18} color={color} />
          <T size={14} w="bold" color={color}>در حال ضبط</T>
        </View>
        <T size={14} w="bold" color={color}>{time}</T>
      </View>
      <View style={{ height: 7, borderRadius: 99, backgroundColor: c.line2, overflow: 'hidden' }}>
        <ProgressFill fraction={seconds / VOICE_MAX_SECONDS} color={color} />
      </View>
    </View>
  );
}

const KIND: Record<string, string> = { apartment: 'آپارتمان', villa: 'ویلایی', shop: 'مغازه', office: 'دفتر کار', land: 'زمین' };
const TEMP: Record<string, string> = { hot: 'جدی و فوری', warm: 'معمولی', cold: 'فعلاً دست نگه داشته' };
const fa = (n: number) => toFaDigits(n);
const toman = (n: number) => `${formatToman(n)} تومان`;

/** آنچه فهمیده شد، کوتاه (draftChips وب). */
function draftChips(form: VoiceForm, d: ListingDraft | ClientDraft): string[] {
  const out: string[] = [];
  const push = (v: string | false | undefined) => v && out.push(v);
  if (form === 'listing') {
    const l = d as ListingDraft;
    push(l.deal && dealLabel[l.deal]);
    push(l.kind && KIND[l.kind]);
    out.push(...propertyDraftChips(l.propertyDetails));
    push(l.neighborhood);
    push(l.street && (/^(خیابان|خ\.|بلوار|کوچه|میدان)/.test(l.street) ? l.street : `خیابان ${l.street}`));
    push(l.address && 'نشانی کامل');
    push(l.area !== undefined && `${formatArea(l.area)} متر`);
    push(l.bedrooms !== undefined && `${fa(l.bedrooms)} خواب`);
    push(l.floor !== undefined && (l.floor === 0 ? 'همکف' : `طبقه ${fa(l.floor)}`));
    push(l.floorsTotal !== undefined && `${fa(l.floorsTotal)} طبقه`);
    push(l.unit !== undefined && `واحد ${fa(l.unit)}`);
    push(l.yearBuilt !== undefined && `ساخت ${fa(l.yearBuilt)}`);
    l.features?.forEach((x) => push(x));
    push(l.total !== undefined && `قیمت ${toman(l.total)}`);
    push(l.deposit !== undefined && `ودیعه ${toman(l.deposit)}`);
    push(l.rent !== undefined && `اجاره ${toman(l.rent)}`);
    push(l.negotiable !== undefined && (l.negotiable ? 'قابل مذاکره' : 'قیمت مقطوع'));
    push(l.description && 'توضیحات');
    push(l.ownerName && `مالک: ${l.ownerName}`);
    push(l.ownerPhone && 'شماره مالک');
    push(l.ownerBestTime && `تماس ${l.ownerBestTime}`);
    push(l.status === 'reserved' && 'رزرو');
    push(l.private !== undefined && (l.private ? 'خصوصی' : 'عمومی'));
  } else {
    const c = d as ClientDraft;
    push(c.name);
    push(c.phone && 'شماره تماس');
    push(c.deal && (c.deal === 'sale' ? 'خرید' : dealLabel[c.deal]));
    c.kinds?.forEach((k) => push(KIND[k]));
    c.neighborhoods?.forEach((n) => push(n));
    push(
      c.areaMin !== undefined && c.areaMax !== undefined
        ? `${fa(c.areaMin)} تا ${fa(c.areaMax)} متر`
        : c.areaMin !== undefined
          ? `از ${fa(c.areaMin)} متر`
          : c.areaMax !== undefined && `تا ${fa(c.areaMax)} متر`,
    );
    push(c.bedroomsMin !== undefined && `حداقل ${fa(c.bedroomsMin)} خواب`);
    push(c.budget !== undefined && `تا ${toman(c.budget)}`);
    push(c.rent !== undefined && `اجاره تا ${toman(c.rent)}`);
    push(c.temperature && TEMP[c.temperature]);
    push(c.waiting && 'منتظر خبر');
    push(c.notes && 'یادداشت');
    push(c.private !== undefined && (c.private ? 'خصوصی' : 'عمومی'));
  }
  return out;
}

function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'upgrade_required') return 'برای استفاده از این قابلیت اشتراک را ارتقا دهید.';
    if (e.code === 'offline') return 'به سرور بوملک وصل نشد؛ اینترنت را بررسی کنید و دوباره امتحان کنید.';
    if (e.code === 'too_many') return 'کمی صبر کنید و دوباره امتحان کنید.';
    if (e.code === 'not_found') return 'این آگهی پیدا نشد؛ شاید حذف یا منقضی شده باشد.';
    if (e.code === 'bad_link') return 'این لینک آگهی دیوار یا شیپور نیست؛ لینک خود آگهی را از دکمه «اشتراک‌گذاری» کپی کنید.';
    if (e.code === 'not_property') return 'این آگهی درباره ملک نیست؛ فقط لینک آگهی‌های بخش «املاک» دیوار و شیپور خوانده می‌شود.';
    if (e.code === 'link_failed') return 'دریافت آگهی ممکن نشد. دوباره امتحان کنید یا متن آگهی را اینجا بچسبانید.';
    if (e.code === 'no_ai' || e.code === 'ai_failed') return 'آوانگار نتوانست صدا را به متن تبدیل کند. دوباره امتحان کنید.';
    if (e.code === 'bad_audio') return 'صدا درست ضبط نشد. دوباره بگویید.';
  }
  return 'پردازش نشد؛ دوباره امتحان کنید.';
}

type Phase = { s: 'idle' } | { s: 'work'; via: 'text' | 'link' | 'voice' } | { s: 'done'; chips: string[] } | { s: 'error'; text: string };

/**
 * دستیار پر کردن فرم (VoiceFill وب روی گوشی): لینک آگهی دیوار/شیپور، یا متن آزاد که فرم را پر می‌کند.
 * گفتار از آوانگار می‌آید. متن نوشته‌شده بدون سرور هم پردازش می‌شود.
 */
export function FillAssistant<F extends VoiceForm>({
  form,
  withLink = true,
  onDraft,
  tickets,
  onUndo,
}: {
  form: F;
  withLink?: boolean;
  tickets: { current: FillTickets };
  onDraft: (d: VoiceDraft<F>) => void;
  onUndo: () => void;
}) {
  const c = useColors();
  const { status, session, withToken } = useAuth();
  const available = (feature: 'links' | 'voice') => {
    const lic = mobileLicense(session);
    if (!lic?.freeLimits || remainingFree(lic.freeLimits, lic.used)[feature]) return true;
    showMessage('ارتقای اشتراک', 'سهمیه رایگان این قابلیت تمام شده است. از بخش اشتراک، پلن خود را ارتقا دهید.');
    return false;
  };
  const hoods = useQuery('voice-hoods', async (s) => [...new Set((await s.listListings()).map((l) => l.neighborhood).filter(Boolean))].slice(0, 40));
  const pending = useRef<FillTickets>({});
  const linkOn = form === 'listing' && withLink;
  const [phase, setPhase] = useState<Phase>({ s: 'idle' });
  const [text, setText] = useState('');
  const [link, setLink] = useState('');
  const [readUrl, setReadUrl] = useState('');
  const [filled, setFilled] = useState(false);
  const [allChips, setAllChips] = useState(false);
  const mic = useVoiceRecorder();
  const preview = status === 'off' && Platform.OS === 'ios' ? previewRoot : null;
  const canRecord = Platform.OS === 'ios' && (status === 'signedIn' || !!preview);
  const recording = mic.seconds !== null;
  const busy = phase.s === 'work' || recording || mic.preparing;

  const apply = (fields: VoiceDraft<F>) => {
    const chips = draftChips(form, fields);
    if (chips.length) {
      tickets.current = { ...tickets.current, ...pending.current };
      onDraft(fields);
      setFilled(true);
    }
    pending.current = {};
    setAllChips(false);
    setPhase({ s: 'done', chips });
  };

  const fillFrom = async (raw: string) => {
    const t = raw.trim().slice(0, TEXT_MAX);
    if (!t) return;
    const found = linkOn ? AD_LINK.exec(t)?.[0] : undefined;
    if (found) return fillFromLink(found, t.replace(found, '').trim());
    setPhase({ s: 'work', via: 'text' });
    // بی سرور یا بی اینترنت، قاعده‌های خود برنامه همین‌جا پر می‌کنند (مثل وب).
    const local = () => ruleDraft(form, t, hoods ?? [], jalaliOf(tehranDayKey()).y);
    try {
      if (status !== 'signedIn') return apply(local());
      const r = await withToken((tok) => authApi.textFill(tok, { form, text: t, hints: hoods ?? [] }));
      apply(mergeDrafts(form, r.fields, local(), t));
    } catch (e) {
      if (e instanceof ApiError && (e.code === 'offline' || e.code === 'no_ai' || e.code === 'ai_failed')) apply(local());
      else setPhase({ s: 'error', text: errorText(e) });
    }
  };

  const fillFromLink = async (url: string, rest: string) => {
    if (!available('links')) return;
    if (status !== 'signedIn') {
      setPhase({ s: 'error', text: 'خواندن لینک آگهی به اینترنت و حساب بوملک نیاز دارد؛ فعلاً متن آگهی را کپی کنید و اینجا بچسبانید.' });
      return;
    }
    setPhase({ s: 'work', via: 'link' });
    try {
      const r = await withToken((tok) => authApi.linkFill(tok, { url, hints: hoods ?? [] }));
      if (r.ticket) pending.current.links = r.ticket;
      setReadUrl(url);
      const all = rest ? `${r.transcript}\n${rest}`.slice(0, TEXT_MAX) : r.transcript;
      setText(all);
      if (rest) await fillFrom(all);
      else apply({ ...r.fields, ...(r.description ? { description: r.description } : {}) } as VoiceDraft<F>);
    } catch (e) {
      setPhase({ s: 'error', text: errorText(e) });
    }
  };

  const sendVoice = async (audio: string) => {
    setPhase({ s: 'work', via: 'voice' });
    try {
      const r: { ticket?: string; transcript: string; fields?: VoiceDraft<F> } = preview
        ? await apiRequest<{ transcript: string }>(preview, 'POST', '/voice', { audio }, undefined, 90_000)
        : await withToken((tok) => authApi.voiceFill(tok, { form, audio, hints: hoods ?? [] }));
      const said = r.transcript.trim();
      if (!said) return setPhase({ s: 'error', text: 'چیزی شنیده نشد. دوباره بگویید.' });
      if (r.ticket) pending.current.voice = r.ticket;
      const combined = [text.trim(), said].filter(Boolean).join('\n').slice(0, TEXT_MAX);
      setText(combined);
      if (r.fields && !text.trim()) apply(r.fields);
      else await fillFrom(combined);
    } catch (e) {
      setPhase({ s: 'error', text: errorText(e) });
    }
  };

  const speak = () => {
    if (!available('voice')) return;
    if (busy) return;
    if (!canRecord) {
      showMessage('ضبط صدا در دسترس نیست', 'برای استفاده از آوانگار، برنامه باید به سرور بوملک متصل باشد.');
      return;
    }
    Keyboard.dismiss();
    setPhase({ s: 'idle' });
    void mic.start(
      (audio) => void sendVoice(audio),
      (message, denied) => {
        if (denied) {
          showMessage('دسترسی میکروفون', message, [
            { text: 'فعلاً نه', style: 'cancel' },
            { text: 'تنظیمات', onPress: () => Linking.openSettings() },
          ]);
        } else setPhase({ s: 'error', text: message });
      },
    );
  };

  const readLink = () => {
    const url = link.trim();
    if (!url || url === readUrl || busy) return;
    void fillFromLink(url, '');
  };

  const btn = (kind: 'p' | 's', icon: 'spark' | 'mic' | 'download' | 'x' | 'check', title: string, onPress: () => void, disabled: boolean, flex = 1) => (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flex: flex || undefined,
        height: 44,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingHorizontal: 14,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: kind === 'p' ? 'transparent' : c.line2,
        backgroundColor: kind === 'p' ? c.pri : pressed ? c.sunk : c.paper,
        opacity: disabled ? 0.45 : pressed ? 0.92 : 1,
      })}
    >
      <Icon name={icon} size={16} color={kind === 'p' ? c.priInk : c.ink} />
      <T w="semibold" color={kind === 'p' ? c.priInk : c.ink}>
        {title}
      </T>
    </Pressable>
  );
  const input = {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.line2,
    backgroundColor: c.paper,
    color: c.ink,
    fontFamily: font.regular,
    fontSize: 15,
  } as const;
  if (isFileOnly(mobileLicense(session))) return (
    <Pressable accessibilityRole="button" style={{ padding: 14 }} onPress={() => router.push('/plans')}>
      <T color={c.priText}>{withLink ? 'ثبت با صدا و لینک' : 'دستیار هوشمند'} با اشتراک پرو</T>
    </Pressable>
  );
  const chips = phase.s === 'done' ? phase.chips : [];

  return (
    <View style={{ borderRadius: 18, borderWidth: 1, borderColor: c.line2, backgroundColor: c.paper }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 14, paddingHorizontal: 16 }}>
        <View style={{ width: 28, height: 28, borderRadius: 99, backgroundColor: c.priTint, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="spark" size={16} color={c.priText} />
        </View>
        <T w="bold">{form === 'listing' ? 'دستیار پر کردن فایل' : 'نیاز مشتری را بنویسید یا با صدا بگویید'}</T>
      </View>
      <View style={{ gap: 10, padding: 16, paddingTop: 12 }}>
        {linkOn && (
          <>
            <T size={14} w="bold">
              لینک آگهی دیوار یا شیپور
            </T>
            <TextInput
              value={link}
              editable={!busy}
              onChangeText={setLink}
              onSubmitEditing={readLink}
              placeholder="لینک آگهی را اینجا بچسبانید"
              placeholderTextColor={c.faint}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              accessibilityLabel="لینک آگهی دیوار یا شیپور"
              style={[input, { height: 46, paddingHorizontal: 14, textAlign: link ? 'left' : 'right', writingDirection: link ? 'ltr' : 'rtl' }]}
            />
            {btn(
              'p',
              'download',
              phase.s === 'work' && phase.via === 'link' ? 'در حال خواندن آگهی…' : 'خواندن آگهی',
              readLink,
              !link.trim() || link.trim() === readUrl || busy,
              0,
            )}
            <T size={13} color={c.mute}>
              بعد از خواندن آگهی، مشخصات و قیمت را در فرم بررسی کنید.
            </T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 2 }}>
              <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
              <T size={13} color={c.mute}>
                یا
              </T>
              <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
            </View>
            <T size={14} w="bold">
              مشخصات را بنویسید یا با صدا بگویید
            </T>
          </>
        )}
        {mic.seconds !== null ? (
          <VoiceTimer seconds={mic.seconds} />
        ) : (
          <TextInput
            value={text}
            onChangeText={(v) => {
              setText(v);
              if (phase.s === 'error' || (phase.s === 'done' && !phase.chips.length)) setPhase({ s: 'idle' });
            }}
            multiline
            maxLength={TEXT_MAX}
            editable={!busy}
            placeholder={
              form === 'listing'
                ? 'مثلاً: آپارتمان فروشی در سعادت‌آباد، ۱۲۰ متر، دو خواب، طبقه سوم، هشت و نیم میلیارد، مالک آقای رضایی'
                : 'مثلاً: خانم احمدی، دنبال رهن و اجاره در ونک، ۸۰ تا ۱۰۰ متر، تا ۵۰۰ میلیون ودیعه'
            }
            placeholderTextColor={c.faint}
            accessibilityLabel="متن برای پر کردن فرم"
            style={[
              input,
              { minHeight: 96, maxHeight: 220, paddingHorizontal: 14, paddingVertical: 10, lineHeight: 28, textAlign: 'right', textAlignVertical: 'top' },
            ]}
          />
        )}
        {recording ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {btn('s', 'x', 'لغو', () => void mic.finish('discard'), false)}
            {btn('p', 'check', 'پایان و ارسال', () => void mic.finish('send'), false)}
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {btn('s', 'mic', phase.s === 'work' && phase.via === 'voice' ? 'تبدیل صدا…' : mic.preparing ? 'آماده‌سازی…' : 'با صدا بگویید', speak, busy)}
            {btn(
              'p',
              'spark',
              phase.s === 'work' && phase.via === 'text' ? 'در حال خواندن متن…' : filled ? 'اصلاح فرم' : 'پر کردن فرم',
              () => void fillFrom(text),
              !text.trim() || busy,
            )}
          </View>
        )}
        <T size={13} color={c.mute} accessibilityLiveRegion="polite">
          {recording
            ? 'با پر شدن نوار، صدا به آوانگار ارسال می‌شود.'
            : phase.s === 'work' && phase.via === 'voice'
              ? 'آوانگار در حال تبدیل گفتار به متن است…'
              : 'برای پر کردن فرم با صدا، «با صدا بگویید» را بزنید. صدا در آوانگار پردازش می‌شود.'}
        </T>
      </View>
      {phase.s === 'work' && <SectionSkeleton kind="chips" />}
      {(phase.s === 'done' || phase.s === 'error') && (
        <View style={{ gap: 10, padding: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: c.line, alignItems: 'flex-start' }}>
          {chips.length > 0 ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name="check" size={16} color={c.priText} thick />
                <T size={14} w="bold">
                  {`${toFaDigits(chips.length)} مورد در فرم پر شد؛ یک نگاه بیندازید`}
                </T>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {(allChips ? chips : chips.slice(0, PHONE_CHIPS)).map((x, i) => (
                  <View key={i} style={{ height: 28, paddingHorizontal: 11, borderRadius: 99, backgroundColor: c.sunk, justifyContent: 'center' }}>
                    <T size={13} w="semibold" color={c.ink2}>
                      {x}
                    </T>
                  </View>
                ))}
                {!allChips && chips.length > PHONE_CHIPS && (
                  <Pressable
                    onPress={() => setAllChips(true)}
                    accessibilityRole="button"
                    style={{ height: 30, paddingHorizontal: 10, justifyContent: 'center' }}
                  >
                    <T size={13} w="semibold" color={c.priText}>{`${toFaDigits(chips.length - PHONE_CHIPS)} مورد دیگر`}</T>
                  </Pressable>
                )}
              </View>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'flex-start',
                  gap: 8,
                  alignSelf: 'stretch',
                  paddingVertical: 10,
                  paddingHorizontal: 12,
                  borderRadius: 12,
                  backgroundColor: c.warnTint,
                }}
              >
                <Icon name="warn" size={16} color={c.warn} />
                <T size={13} w="semibold" color={c.warn} style={{ flex: 1, lineHeight: 23 }}>
                  پر کردن خودکار ممکن است اشتباه کند؛ پیش از ثبت، فیلدها را یک بار نگاه کنید.
                </T>
              </View>
              <T size={13} color={c.mute}>
                چیزی اشتباه فهمیده شد؟ همان متن بالا را درست کنید و «اصلاح فرم» را بزنید.
              </T>
              {filled && (
                <Pressable
                  onPress={() => {
                    tickets.current = {};
                    pending.current = {};
                    onUndo();
                    setFilled(false);
                    setPhase({ s: 'idle' });
                  }}
                  accessibilityRole="button"
                >
                  <T size={13} color={c.priText} style={{ textDecorationLine: 'underline' }}>
                    برگرداندن فرم به قبل
                  </T>
                </Pressable>
              )}
            </>
          ) : (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'flex-start',
                gap: 10,
                alignSelf: 'stretch',
                paddingVertical: 12,
                paddingHorizontal: 14,
                borderRadius: 12,
                backgroundColor: c.warnTint,
              }}
            >
              <Icon name="warn" size={16} color={c.warn} />
              <View style={{ flex: 1, gap: 2 }}>
                <T size={14} w="bold">
                  {phase.s === 'error' ? phase.text : 'از این متن چیزی برای فرم فهمیده نشد'}
                </T>
                {phase.s !== 'error' && (
                  <T size={13} color={c.ink2}>
                    محله، متراژ، قیمت یا نام مالک را واضح‌تر بنویسید.
                  </T>
                )}
              </View>
            </View>
          )}
        </View>
      )}
    </View>
  );
}
