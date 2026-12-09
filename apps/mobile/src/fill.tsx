import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View, type TextInputInstance } from 'react-native';
import { dealLabel, formatArea, formatToman, toFaDigits, type ClientDraft, type ListingDraft, type VoiceDraft, type VoiceForm } from '@kelid/core';
import { mergeDrafts, ruleDraft } from '@kelid/core/voiceRules';
import { jalaliOf, tehranDayKey } from '@kelid/core/jalali';
import { ApiError } from '@kelid/core/client';
import { authApi } from './auth/api';
import { useAuth } from './auth/AuthContext';
import { useQuery } from './data';
import { Icon, T } from './ui';
import { font, useColors } from './theme';

const TEXT_MAX = 4000;
const PHONE_CHIPS = 6;
const AD_LINK = /https?:\/\/(?:www\.)?(?:divar\.ir|sheypoor\.com)\/v\/\S+/i;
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
    if (e.code === 'offline') return 'به سرور بوملک وصل نشد؛ اینترنت را بررسی کنید و دوباره امتحان کنید.';
    if (e.code === 'too_many') return 'کمی صبر کنید و دوباره امتحان کنید.';
    if (e.code === 'not_found') return 'این آگهی پیدا نشد؛ شاید حذف یا منقضی شده باشد.';
    if (e.code === 'bad_link') return 'این لینک آگهی دیوار یا شیپور نیست؛ لینک خود آگهی را از دکمه «اشتراک‌گذاری» کپی کنید.';
    if (e.code === 'not_property') return 'این آگهی درباره ملک نیست؛ فقط لینک آگهی‌های بخش «املاک» دیوار و شیپور خوانده می‌شود.';
    if (e.code === 'link_failed')
      return 'سایت آگهی جواب نداد. اگر فیلترشکن (VPN) روشن است خاموشش کنید و دوباره بزنید؛ یا متن آگهی را کپی کنید و اینجا بچسبانید.';
  }
  return 'پردازش نشد؛ دوباره امتحان کنید.';
}

type Phase = { s: 'idle' } | { s: 'work'; via: 'text' | 'link' } | { s: 'done'; chips: string[] } | { s: 'error'; text: string };

/**
 * دستیار پر کردن فرم (VoiceFill وب روی گوشی): لینک آگهی دیوار/شیپور، یا متن آزاد که فرم را پر می‌کند.
 * «با صدا بگویید» همان میکروفون صفحه‌کلید آیفون است که فارسی را خوب می‌نویسد؛ متن نوشته‌شده همین‌جا خوانده می‌شود.
 */
export function FillAssistant<F extends VoiceForm>({
  form,
  withLink = true,
  onDraft,
  onUndo,
}: {
  form: F;
  withLink?: boolean;
  onDraft: (d: VoiceDraft<F>) => void;
  onUndo: () => void;
}) {
  const c = useColors();
  const { status, withToken } = useAuth();
  const hoods = useQuery('voice-hoods', async (s) => [...new Set((await s.listListings()).map((l) => l.neighborhood).filter(Boolean))].slice(0, 40));
  const linkOn = form === 'listing' && withLink;
  const [phase, setPhase] = useState<Phase>({ s: 'idle' });
  const [text, setText] = useState('');
  const [link, setLink] = useState('');
  const [readUrl, setReadUrl] = useState('');
  const [filled, setFilled] = useState(false);
  const [allChips, setAllChips] = useState(false);
  const [micTip, setMicTip] = useState(false);
  const box = useRef<TextInputInstance>(null);
  const busy = phase.s === 'work';

  const apply = (fields: VoiceDraft<F>) => {
    const chips = draftChips(form, fields);
    if (chips.length) {
      onDraft(fields);
      setFilled(true);
    }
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
      apply(mergeDrafts(form, r.fields, local()));
    } catch (e) {
      if (e instanceof ApiError && (e.code === 'offline' || e.code === 'no_ai' || e.code === 'ai_failed')) apply(local());
      else setPhase({ s: 'error', text: errorText(e) });
    }
  };

  const fillFromLink = async (url: string, rest: string) => {
    if (status !== 'signedIn') {
      setPhase({ s: 'error', text: 'خواندن لینک آگهی به اینترنت و حساب بوملک نیاز دارد؛ فعلاً متن آگهی را کپی کنید و اینجا بچسبانید.' });
      return;
    }
    setPhase({ s: 'work', via: 'link' });
    try {
      const r = await withToken((tok) => authApi.linkFill(tok, { url, hints: hoods ?? [] }));
      setReadUrl(url);
      const all = rest ? `${r.transcript}\n${rest}`.slice(0, TEXT_MAX) : r.transcript;
      setText(all);
      if (rest) await fillFrom(all);
      else apply({ ...r.fields, ...(r.description ? { description: r.description } : {}) } as VoiceDraft<F>);
    } catch (e) {
      setPhase({ s: 'error', text: errorText(e) });
    }
  };

  const readLink = () => {
    const url = link.trim();
    if (!url || url === readUrl || busy) return;
    void fillFromLink(url, '');
  };

  const btn = (kind: 'p' | 's', icon: 'spark' | 'mic' | 'download', title: string, onPress: () => void, disabled: boolean, flex = 1) => (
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
      {busy && ((icon === 'spark' && phase.s === 'work' && phase.via === 'text') || (icon === 'download' && phase.s === 'work' && phase.via === 'link')) ? (
        <ActivityIndicator size="small" color={kind === 'p' ? c.priInk : c.ink} />
      ) : (
        <Icon name={icon} size={16} color={kind === 'p' ? c.priInk : c.ink} />
      )}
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
              مشخصات، قیمت و توضیحات آگهی خودکار در فرم می‌نشینند. فیلترشکن (VPN) باید خاموش باشد.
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
        <TextInput
          ref={box}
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
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {btn(
            's',
            'mic',
            'با صدا بگویید',
            () => {
              setMicTip(true);
              box.current?.focus();
            },
            busy,
          )}
          {btn(
            'p',
            'spark',
            phase.s === 'work' && phase.via === 'text' ? 'در حال خواندن متن…' : filled ? 'اصلاح فرم' : 'پر کردن فرم',
            () => void fillFrom(text),
            !text.trim() || busy,
          )}
        </View>
        <T size={13} color={micTip ? c.priText : c.mute}>
          {micTip
            ? 'روی دکمهٔ میکروفون صفحه‌کلید آیفون بزنید و بگویید؛ بعد «پر کردن فرم» را بزنید.'
            : linkOn
              ? 'متن آگهی دیوار یا پیام واتساپ را هم می‌توانید اینجا بچسبانید.'
              : form === 'listing'
                ? 'هر چه باید عوض شود را بنویسید یا بگویید؛ بقیهٔ فایل دست نمی‌خورد.'
                : 'پیام واتساپ مشتری را هم می‌توانید اینجا بچسبانید.'}
        </T>
      </View>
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
