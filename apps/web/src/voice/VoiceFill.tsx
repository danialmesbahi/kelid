import { isFileOnly } from '@kelid/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon, Skeleton } from '@kelid/ui';
import { remainingFree, type FillTickets, propertyDraftChips, dealLabel, formatArea, formatToman, normalizeForSearch, toFaDigits, type ClientDraft, type ListingDraft, type VoiceDraft, type VoiceForm } from '@kelid/core';
import { mergeDrafts, ruleDraft } from '@kelid/core/voiceRules';
import { VOICE_MAX_SECONDS } from '@kelid/core/voice';
import { jalaliOf, tehranDayKey } from '@kelid/core/jalali';
import { useNavigate } from 'react-router';
import { useToast } from '../layout/Toasts';
import { useLicense, currentFreeLimits } from '../billing/license';
import { useAuth } from '../auth/AuthContext';
import { ApiError, type VoiceFill as Filled } from '../auth/api';
import type { DraftHandle } from './revert';
import { useQuery, useSlow } from '../data';
import { loadCities, type CityRef } from '../places/places';
import { useCityPlaces, useOfficeCity } from '../places/hooks';
import { usePhone } from '../layout/usePhone';
import { toWav16k } from './wav';
import './voice.css';

// دکمهٔ «با صدا بگویید»: مشاور مشخصات را یک‌نفس می‌گوید، سرور بوملک با هوش مصنوعی گفته را به فیلدها
// تبدیل می‌کند و فرم پر می‌شود. فقط فیلدهایی که گفته شده عوض می‌شوند و یک دکمه همه را برمی‌گرداند.
// «چسباندن متن» همین کار را با متن کپی‌شده (آگهی دیوار، پیام واتساپ) می‌کند؛ بی سرور و بی اینترنت هم
// قاعده‌های خود برنامه فیلدها را پر می‌کنند.

const MIMES = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm'];

const KIND: Record<string, string> = { apartment: 'آپارتمان', villa: 'ویلایی', shop: 'مغازه', office: 'دفتر کار', land: 'زمین' };
const TEMP: Record<string, string> = { hot: 'جدی و فوری', warm: 'معمولی', cold: 'فعلاً دست نگه داشته' };
const fa = (n: number) => toFaDigits(n);
const toman = (n: number) => `${formatToman(n)} تومان`;

/** آنچه فهمیده شد، کوتاه و خوانا، تا کاربر یک نگاه بفهمد چه چیزی پر شد. */
export function draftChips(form: VoiceForm, d: ListingDraft | ClientDraft): string[] {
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
    push(l.ownerPhone && `شماره مالک`);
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
    push(c.areaMin !== undefined && c.areaMax !== undefined ? `${fa(c.areaMin)} تا ${fa(c.areaMax)} متر` : c.areaMin !== undefined ? `از ${fa(c.areaMin)} متر` : c.areaMax !== undefined && `تا ${fa(c.areaMax)} متر`);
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

type Phase =
  | { s: 'idle' }
  | { s: 'rec'; sec: number }
  | { s: 'work'; via: 'voice' | 'text' | 'link' }
  | { s: 'done'; chips: string[] }
  | { s: 'error'; text: string };

function errorText(e: unknown): string {
  if (e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) return 'اجازه میکروفون داده نشد. از تنظیمات مرورگر اجازه دهید و دوباره بزنید.';
  if (e instanceof DOMException && e.name === 'NotFoundError') return 'میکروفونی به این دستگاه وصل نیست.';
  if (e instanceof ApiError) {
    // خطای شبکه با اینترنت وصل یعنی سرور بوملک در دسترس نبود یا جواب دیر آمد.
    if (e.code === 'offline') return navigator.onLine ? 'به سرور بوملک وصل نشد؛ چند لحظه دیگر دوباره امتحان کنید.' : 'اینترنت وصل نیست؛ برای پر کردن با صدا اینترنت لازم است.';
    if (e.code === 'upgrade_required') return 'برای استفاده از این قابلیت اشتراک را ارتقا دهید.';
    if (e.code === 'no_ai') return 'پر کردن با صدا هنوز روی سرور بوملک روشن نشده است.';
    if (e.code === 'too_many') return 'کمی صبر کنید و دوباره امتحان کنید.';
    if (e.code === 'bad_audio') return 'صدا درست ضبط نشد؛ دوباره بگویید.';
    if (e.code === 'not_found') return 'این آگهی پیدا نشد؛ شاید حذف یا منقضی شده باشد.';
    if (e.code === 'bad_link') return 'این لینک آگهی دیوار یا شیپور نیست؛ لینک خود آگهی را از دکمه «اشتراک‌گذاری» کپی کنید.';
    if (e.code === 'not_property') return 'این آگهی درباره ملک نیست؛ فقط لینک آگهی‌های بخش «املاک» دیوار و شیپور خوانده می‌شود.';
    if (e.code === 'link_failed') return 'دریافت آگهی ممکن نشد. دوباره امتحان کنید یا متن آگهی را اینجا بچسبانید.';
  }
  return 'پردازش نشد؛ دوباره امتحان کنید.';
}

// لینک آگهی دیوار یا شیپور در متن؛ فقط برای فرم فایل.
const AD_LINK = /https?:\/\/(?:www\.)?(?:divar\.ir|sheypoor\.com)\/v\/\S+/i;

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error ?? new Error('read failed'));
    r.readAsDataURL(blob);
  });

interface Live {
  rec: MediaRecorder;
  stream: MediaStream;
  ctx?: AudioContext;
  raf: number;
  timer: number;
  deadline: number;
  cancelled: boolean;
  /** بلندترین صدا تا این‌جا (۰ تا ۱۲۸)؛ undefined یعنی سطح صدا اندازه‌گیری نشد. */
  peak?: number;
}

// ضبطی که کوتاه‌تر از این یا تقریباً بی‌صدا باشد، لمس اشتباهی است و به سرور فرستاده نمی‌شود.
const MIN_MS = 1000;
const MIN_PEAK = 2;

/** «منطقهٔ تهران»: نام شهر محله نیست، مگر اینکه در شهر دفتر محله‌ای به همین نام باشد. */
function withoutCities<F extends VoiceForm>(form: F, d: VoiceDraft<F>, cities: CityRef[] | undefined, places: string[]): VoiceDraft<F> {
  if (!cities?.length) return d;
  const local = new Set(places.map(normalizeForSearch));
  const names = new Set(cities.map((c) => normalizeForSearch(c.name)));
  const isCity = (n: string) => !local.has(normalizeForSearch(n)) && names.has(normalizeForSearch(n.replace(/^(شهر|منطقه)\s+/, '')));
  if (form === 'listing') {
    const l = d as ListingDraft;
    return (l.neighborhood && isCity(l.neighborhood) ? { ...l, neighborhood: undefined } : l) as VoiceDraft<F>;
  }
  const c = d as ClientDraft;
  const kept = c.neighborhoods?.filter((n) => !isCity(n));
  return (kept && kept.length !== c.neighborhoods?.length ? { ...c, neighborhoods: kept.length ? kept : undefined } : c) as VoiceDraft<F>;
}

const PHONE_CHIPS = 5;

// متن طولانی‌تر از این (چند آگهی با هم) به سرور نمی‌رود؛ همان سقف سرور.
const TEXT_MAX = 4000;

const supported = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

/**
 * دستیار بالای فرم: یک خانهٔ متن که مشاور در آن می‌نویسد، متن آگهی می‌چسباند یا با صدا می‌گوید (گفته همین‌جا نوشته می‌شود).
 * اگر چیزی اشتباه فهمیده شد، همین متن را درست می‌کند و «اصلاح فرم» فیلدها را دوباره پر می‌کند.
 * onDraft پیش‌نویس را روی فرم می‌نشاند (یا با prev، پیش‌نویس قبلی را با آن عوض می‌کند) و دستهٔ برگرداندن می‌دهد.
 * صدا فقط با سرور بوملک هست؛ متن همیشه.
 * withLink: خانهٔ «لینک آگهی دیوار یا شیپور»؛ فقط در ثبت فایل تازه. در ویرایش، فایل از قبل پر است و فقط متن و صدا لازم است (خواستهٔ مدیر).
 */
export function VoiceFill<F extends VoiceForm>({ form, onDraft, tickets, withLink = true }: { form: F; tickets: { current: FillTickets }; onDraft: (d: VoiceDraft<F>, prev?: DraftHandle<VoiceDraft<F>>) => DraftHandle<VoiceDraft<F>>; withLink?: boolean }) {
  const navigate = useNavigate();
  const toast = useToast();
  const lic = useLicense();
  const limits = lic?.freeLimits && remainingFree(lic.freeLimits, lic.used);
  const voiceLocked = !!limits && !limits.voice;
  const linksLocked = !!limits && !limits.links;
  const pending = useRef<FillTickets>({});
  const upgrade = (feature: string) => toast(`برای ${feature} اشتراک را ارتقا دهید.`, { label: 'ارتقا', run: () => navigate('/plans') });
  const linkOn = form === 'listing' && withLink;
  const { status, api, withToken } = useAuth();
  const hoods = useQuery('voice-hoods', async (s) => [...new Set((await s.listListings()).map((l) => l.neighborhood).filter(Boolean))].slice(0, 40));
  // محله‌های شهر دفتر، تا محله‌ای که هنوز در فایل‌ها نیامده هم شناخته شود.
  const cityData = useCityPlaces(useOfficeCity().city);
  const places = cityData ? [...cityData.hoods, ...cityData.zones.map((z) => z.name)] : [];
  const cities = loadCities();
  const [phase, setPhase] = useState<Phase>({ s: 'idle' });
  const [text, setText] = useState('');
  // روی گوشی فقط چند مورد اول دیده می‌شود تا کارت شلوغ نشود؛ بقیه با یک لمس.
  const phone = usePhone();
  const [allChips, setAllChips] = useState(false);
  // برگرداندن فرم به حالت پیش از اولین پر کردن، نه فقط آخرین اصلاح.
  const undo = useRef<DraftHandle<VoiceDraft<F>> | null>(null);
  // لینک دیوار در خانهٔ جدای خودش؛ توضیحات خود آگهی هم نگه داشته می‌شود تا با اصلاح متن عوض نشود.
  const [link, setLink] = useState('');
  // لینکی که همین الان خوانده شد؛ تا لینک عوض نشده، دکمهٔ خواندن کاری ندارد.
  const [readUrl, setReadUrl] = useState('');
  const linkDesc = useRef('');
  const live = useRef<Live | null>(null);
  const requesting = useRef(false);
  const bars = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const mounted = useRef(true);

  const release = () => {
    const l = live.current;
    if (!l) return;
    live.current = null;
    cancelAnimationFrame(l.raf);
    clearInterval(l.timer);
    clearTimeout(l.deadline);
    l.stream.getTracks().forEach((t) => t.stop());
    void l.ctx?.close().catch(() => {});
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (live.current) live.current.cancelled = true;
      if (live.current?.rec.state === 'recording') live.current.rec.stop();
      release();
    };
  }, []);

  const apply = (r: Filled<F>, source: string) => {
    if (!mounted.current) return;
    let fields = withoutCities(form, r.fields, cities, places);
    // توضیحات فایل = متن توضیحات آگهی دیوار، تا وقتی آن متن هنوز در جعبه هست (با اصلاح بقیهٔ متن هم می‌ماند).
    if (form === 'listing' && linkDesc.current && source.includes(linkDesc.current)) fields = { ...fields, description: linkDesc.current };
    const chips = draftChips(form, fields);
    if (chips.length) tickets.current = { ...tickets.current, ...pending.current };
    pending.current = {};
    // اصلاح متن جای پیش‌نویس قبلی را می‌گیرد، تا «پارکینگ ندارد» تیک قبلی را بردارد و محلهٔ اصلاح‌شده
    // کنار محلهٔ اشتباه نماند؛ چیزی که کاربر دستی در فرم نوشته و متن درباره‌اش عوض نشده، می‌ماند.
    if (undo.current) undo.current = onDraft(fields, undo.current);
    else if (chips.length) undo.current = onDraft(fields);
    setAllChips(false);
    // متن بلند بعد از پر شدن از اول دیده شود، نه از ته.
    if (box.current) box.current.scrollTop = 0;
    setPhase({ s: 'done', chips });
  };

  const send = async (blob: Blob) => {
    if (blob.size < 1000) {
      setPhase({ s: 'error', text: 'صدایی ضبط نشد؛ کمی طولانی‌تر بگویید.' });
      return;
    }
    setPhase({ s: 'work', via: 'voice' });
    try {
      // فایل خام ممکن است بیش از سقف سرویس یا در قالب ناسازگار باشد.
      const wav = await toWav16k(blob).catch(() => null);
      if (!mounted.current) return;
      if (!wav) return setPhase({ s: 'error', text: 'مرورگر نتوانست صدا را آماده کند. دوباره ضبط کنید یا متن را بنویسید.' });
      const audio = await toBase64(wav);
      if (!mounted.current) return;
      const r = await withToken((t) => api!.voiceFill(t, { form, audio, mime: 'audio/wav', hints: hoods ?? [], places }));
      if (!mounted.current) return;
      // گفته به متن اضافه می‌شود تا اگر کلمه‌ای اشتباه شنیده شد، همان‌جا درست شود.
      const said = r.transcript.trim();
      const before = text.trim();
      if (!said) return setPhase({ s: 'error', text: 'چیزی شنیده نشد؛ دوباره بگویید.' });
      if (r.ticket) pending.current.voice = r.ticket;
      if (!before) {
        setText(said);
        return apply(r, said);
      }
      // متن قبلی هم بود (شاید هنوز پر نشده یا دست‌کاری شده): کل متن یک‌جا دوباره خوانده می‌شود، نه فقط تکهٔ تازه.
      const next = `${before}\n${said}`.slice(0, TEXT_MAX);
      setText(next);
      await fillFrom(next);
    } catch (e) {
      if (mounted.current) setPhase({ s: 'error', text: errorText(e) });
    }
  };

  const sendText = () => {
    if (phase.s !== 'work' && phase.s !== 'rec') void fillFrom(text);
  };

  const fillFrom = async (raw: string) => {
    const t = raw.trim().slice(0, TEXT_MAX);
    if (!t) return;
    const link = linkOn ? AD_LINK.exec(t)?.[0] : undefined;
    if (link) return fillFromLink(link, t.replace(link, '').trim());
    setPhase({ s: 'work', via: 'text' });
    // بی سرور، بی اینترنت یا وقتی هوش مصنوعی روی سرور روشن نیست، قاعده‌های خود برنامه همین‌جا پر می‌کنند.
    const local = (): Filled<F> => ({ transcript: t, fields: ruleDraft(form, t, [...(hoods ?? []), ...places], jalaliOf(tehranDayKey()).y) });
    try {
      if (status !== 'signedIn' || !api) return apply(local(), t);
      const r = await withToken((tok) => api.textFill(tok, { form, text: t, hints: hoods ?? [], places }));
      // اگر سرور چیزی نفهمید، قاعده‌های خود برنامه هم یک بار امتحان می‌کنند تا متن معقول بی‌نتیجه نماند.
      apply({ ...r, fields: mergeDrafts(form, r.fields, local().fields, t) }, t);
    } catch (e) {
      if (!mounted.current) return;
      if (e instanceof ApiError && (e.code === 'offline' || e.code === 'no_ai' || e.code === 'ai_failed')) apply(local(), t);
      else setPhase({ s: 'error', text: errorText(e) });
    }
  };

  // لینک دیوار یا شیپور: سرور آگهی را می‌خواند و متنش جای لینک در جعبه می‌نشیند تا کاربر ببیند و اگر لازم شد درستش کند.
  const fillFromLink = async (url: string, rest: string) => {
    const access = currentFreeLimits();
    const provider = /sheypoor\.com/i.test(url) ? 'sheypoor' : 'divar';
    if (access && !access.links) return upgrade('خواندن لینک ' + (provider === 'divar' ? 'دیوار' : 'شیپور'));
    if (status !== 'signedIn' || !api) {
      setPhase({ s: 'error', text: 'خواندن لینک آگهی به اینترنت و حساب بوملک نیاز دارد؛ فعلاً متن آگهی را کپی کنید و اینجا بچسبانید.' });
      return;
    }
    setPhase({ s: 'work', via: 'link' });
    try {
      const r = await withToken((tok) => api.linkFill(tok, { url, hints: hoods ?? [], places }));
      if (!mounted.current) return;
      if (r.ticket) pending.current.links = r.ticket;
      linkDesc.current = r.description;
      setReadUrl(url);
      // چیزی که کاربر کنار لینک نوشته (مثلاً اسم مالک) هم با متن آگهی خوانده می‌شود.
      const all = rest ? `${r.transcript}\n${rest}`.slice(0, TEXT_MAX) : r.transcript;
      setText(all);
      if (rest) await fillFrom(all);
      // لینک فقط در فرم فایل خوانده می‌شود، پس F همین‌جا همان listing است.
      else apply(r as unknown as Filled<F>, all);
    } catch (e) {
      if (!mounted.current) return;
      if (e instanceof ApiError && e.code === 'offline' && !navigator.onLine) setPhase({ s: 'error', text: 'اینترنت وصل نیست؛ برای خواندن لینک آگهی اینترنت لازم است.' });
      else setPhase({ s: 'error', text: errorText(e) });
    }
  };

  const readLink = () => {
    if (linksLocked) return upgrade('خواندن لینک آگهی');
    const url = link.trim();
    if (!url || url === readUrl || busy || rec) return;
    if (!AD_LINK.test(url)) return setPhase({ s: 'error', text: errorText(new ApiError('bad_link')) });
    void fillFromLink(url, '');
  };

  // دکمه و پایان مهلت هر دو منتظر آخرین قطعه صدا در onstop می‌مانند.
  const stop = useCallback((cancel = false) => {
    const l = live.current;
    if (!l || l.rec.state !== 'recording') return;
    l.cancelled = cancel;
    clearInterval(l.timer);
    clearTimeout(l.deadline);
    setPhase(cancel ? { s: 'idle' } : { s: 'work', via: 'voice' });
    l.rec.stop();
  }, []);

  const start = async () => {
    const access = currentFreeLimits();
    if (access && !access.voice) return upgrade('ثبت با صدا');
    if (live.current || requesting.current) return;
    requesting.current = true;
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
      if (!mounted.current || document.hidden) return stream.getTracks().forEach((t) => t.stop());
      const mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
      const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32_000 });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onerror = () => {
        if (live.current?.rec !== rec) return;
        release();
        setPhase({ s: 'error', text: 'ضبط صدا قطع شد. دوباره امتحان کنید.' });
      };
      rec.onstop = () => {
        if (live.current?.rec !== rec) return;
        const cancelled = live.current?.cancelled ?? true;
        const peak = live.current?.peak;
        release();
        const type = rec.mimeType || mime || 'audio/webm';
        if (cancelled || !mounted.current) return;
        if (performance.now() - begun < MIN_MS || (peak !== undefined && peak < MIN_PEAK)) setPhase({ s: 'error', text: 'صدایی شنیده نشد؛ دکمه را بزنید و بلندتر بگویید.' });
        else void send(new Blob(chunks, { type }));
      };
      const l: Live = { rec, stream, raf: 0, timer: 0, deadline: 0, cancelled: false };
      live.current = l;
      // میله‌های صدا مستقیم با CSS variable جابه‌جا می‌شوند، بی رندر دوبارهٔ React در هر فریم.
      try {
        const ctx = new AudioContext();
        l.ctx = ctx;
        const an = ctx.createAnalyser();
        an.fftSize = 256;
        ctx.createMediaStreamSource(stream).connect(an);
        const buf = new Uint8Array(an.frequencyBinCount);
        const tick = () => {
          an.getByteTimeDomainData(buf);
          let peak = 0;
          for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
          if (ctx.state === 'running') l.peak = Math.max(l.peak ?? 0, peak);
          bars.current?.style.setProperty('--lvl', String(Math.min(1, peak / 64)));
          l.raf = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        // بی نمایش سطح صدا هم ضبط کار می‌کند.
      }
      const begun = performance.now();
      rec.start(1000);
      l.deadline = window.setTimeout(() => {
        if (live.current === l) stop(document.hidden);
      }, VOICE_MAX_SECONDS * 1000);
      l.timer = window.setInterval(() => {
        const sec = Math.min(VOICE_MAX_SECONDS, Math.floor((performance.now() - begun) / 1000));
        setPhase((p) => (p.s === 'rec' && p.sec !== sec ? { s: 'rec', sec } : p));
      }, 250);
      setPhase({ s: 'rec', sec: 0 });
    } catch (e) {
      if (!live.current) stream?.getTracks().forEach((track) => track.stop());
      release();
      if (mounted.current) setPhase({ s: 'error', text: errorText(e) });
    } finally {
      requesting.current = false;
    }
  };

  // صدا با خروج از صفحه یا لغو کاربر فرستاده نشود.
  useEffect(() => {
    if (phase.s !== 'rec') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      stop(true);
    };
    const onHide = () => { if (document.hidden) stop(true); };
    onHide();
    window.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [phase.s, stop]);

  const canTalk = status === 'signedIn' && !!api && supported();
  const rec = phase.s === 'rec';
  const duration = rec ? `${toFaDigits(phase.sec)} از ${toFaDigits(VOICE_MAX_SECONDS)} ثانیه` : '';
  const busy = phase.s === 'work';
  const slow = useSlow(busy);
  const canFill = !!text.trim() && !busy && !rec;
  // دکمهٔ صدا همیشه دیده می‌شود؛ اگر کار نمی‌کند، زیرش می‌گوییم چرا.
  const micNote = voiceLocked || canTalk ? null : !supported() ? 'این مرورگر ضبط صدا را پشتیبانی نمی‌کند؛ متن را بنویسید یا بچسبانید.' : 'گفتن با صدا به اینترنت و ورود به حساب بوملک نیاز دارد؛ فعلاً متن را بنویسید یا بچسبانید.';

  const restore = () => {
    tickets.current = {};
    pending.current = {};
    undo.current?.undo();
    undo.current = null;
    setPhase({ s: 'idle' });
  };

  if (isFileOnly(lic)) return (
    <button type="button" className="btn btn-s" onClick={() => navigate('/plans?change=1')}>
      <Icon name="lock" size="s" />{withLink ? 'ثبت با صدا و لینک' : 'دستیار هوشمند'} با اشتراک پرو
    </button>
  );

  const empty = phase.s === 'done' && !phase.chips.length;

  return (
    <section className={`vf ${rec ? 'on' : ''}`}>
      <div className="vf-head">
        <span className="vf-badge" aria-hidden="true"><Icon name="spark" size="s" /></span>
        {form === 'listing' ? (
          <span className="b">دستیار پر کردن فایل</span>
        ) : (
          <label className="b" htmlFor={`vf-${form}`}>نیاز مشتری را بنویسید یا با صدا بگویید</label>
        )}
      </div>
      {linkOn && (
        <>
          <div className="vf-link">
            <label className="sm b" htmlFor="vf-link">لینک آگهی دیوار یا شیپور</label>
            <div className="vf-linkrow">
              <input
                id="vf-link"
                className="fld vf-linkin"
                dir="ltr"
                type="url"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                placeholder="لینک آگهی را اینجا بچسبانید"
                value={link}
                readOnly={busy || rec}
                onChange={(e) => setLink(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    readLink();
                  }
                }}
              />
              <button type="button" className="btn btn-p vf-linkgo" disabled={(!linksLocked && (!link.trim() || link.trim() === readUrl)) || busy || rec} onClick={readLink}>
                <Icon name={linksLocked ? "lock" : "download"} size="s" />
                {busy && phase.via === 'link' ? 'در حال خواندن…' : 'خواندن آگهی'}
              </button>
            </div>
            <span className="xs mute">بعد از خواندن آگهی، مشخصات و قیمت را در فرم بررسی کنید.</span>
          </div>
          <div className="vf-or" aria-hidden="true"><span className="xs mute">یا</span></div>
        </>
      )}
      <div className={`vf-text ${busy ? 'busy' : ''}`}>
        {form === 'listing' && <label className="sm b" htmlFor={`vf-${form}`}>مشخصات را بنویسید یا با صدا بگویید</label>}
        <textarea
          ref={box}
          id={`vf-${form}`}
          className="vf-input"
          hidden={rec}
          // فقط وقتی جعبه با لینک شروع می‌شود چپ‌به‌راست؛ متن فارسی و راهنمای خالی راست‌به‌چپ می‌مانند.
          dir={/^\s*https?:\/\//i.test(text) ? 'ltr' : 'rtl'}
          rows={3}
          maxLength={TEXT_MAX}
          value={text}
          readOnly={rec || busy}
          onChange={(e) => {
            setText(e.target.value);
            // پیام «چیزی پیدا نشد» یا خطا با شروع ویرایش کنار می‌رود تا کاربر دوباره امتحان کند.
            if (phase.s === 'error' || empty) setPhase({ s: 'idle' });
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              if (canFill) sendText();
            }
          }}
          placeholder={
            form === 'listing'
              ? 'مثلاً: آپارتمان فروشی در سعادت‌آباد، ۱۲۰ متر، دو خواب، طبقه سوم، هشت و نیم میلیارد، مالک آقای رضایی'
              : 'مثلاً: خانم احمدی، دنبال رهن و اجاره در ونک، ۸۰ تا ۱۰۰ متر، تا ۵۰۰ میلیون ودیعه'
          }
        />
        {rec && (
          <div className="vf-rec" data-ending={VOICE_MAX_SECONDS - phase.sec <= 5}>
            <div className="vf-time">
              <span className="vf-listening sm b">
                <span ref={bars} className="vf-bars" aria-hidden="true"><i /><i /><i /><i /><i /></span>
                در حال ضبط
              </span>
              <span className="num b" aria-hidden="true">{duration}</span>
            </div>
            <div
              className="vf-track"
              role="progressbar"
              aria-label="زمان ضبط صدا"
              aria-valuemin={0}
              aria-valuemax={VOICE_MAX_SECONDS}
              aria-valuenow={phase.sec}
              aria-valuetext={duration}
            >
              <span style={{ transform: `scaleX(${phase.sec / VOICE_MAX_SECONDS})` }} />
            </div>
          </div>
        )}
        <div className="vf-bar">
          {rec ? (
            <span className="vf-act">
              <button type="button" className="btn btn-g" onClick={() => stop(true)}>لغو</button>
              <button type="button" className="btn btn-p" onClick={() => stop()}><Icon name="check" size="s" thick />تمام شد</button>
            </span>
          ) : busy && phase.via === 'voice' ? (
            <span className="vf-processing sm b" role="status">
              <Icon name="mic" size="s" />
              در حال پردازش صدا…
            </span>
          ) : (
            <>
              <button type="button" className="btn btn-s vf-mic" disabled={(!voiceLocked && !canTalk) || busy} onClick={() => void start()}>
                <Icon name={voiceLocked ? "lock" : "mic"} size="s" />
                با صدا بگویید
              </button>
              <button type="button" className="btn btn-p vf-send" disabled={!canFill} onClick={sendText}>
                <Icon name="spark" size="s" />
                {busy && phase.via === 'text' ? 'در حال خواندن متن…' : undo.current ? 'اصلاح فرم' : 'پر کردن فرم'}
              </button>
            </>
          )}
        </div>
        <span className="xs mute">
          {rec
            ? 'با پر شدن نوار، صدا خودکار ارسال می‌شود.'
            : micNote ?? (linkOn ? 'متن آگهی دیوار یا پیام واتساپ را هم می‌توانید اینجا بچسبانید.' : form === 'listing' ? 'هر چه باید عوض شود را بنویسید یا بگویید؛ بقیه فایل دست نمی‌خورد.' : 'پیام واتساپ مشتری را هم می‌توانید اینجا بچسبانید.')}
        </span>
      </div>
      <div className="vf-res" aria-live="polite">
        {busy ? (
          slow && <span className="vf-chips"><Skeleton w={84} h={30} /><Skeleton w={64} h={30} /><Skeleton w={96} h={30} /></span>
        ) : phase.s === 'done' && phase.chips.length > 0 ? (
          <>
            <span className="sm b vf-ok"><Icon name="check" size="s" thick />{`${toFaDigits(phase.chips.length)} مورد در فرم پر شد؛ یک نگاه بیندازید`}</span>
            <span className="vf-chips stagger">
              {(phone && !allChips ? phase.chips.slice(0, PHONE_CHIPS) : phase.chips).map((c, i) => <span key={i} className="tag">{c}</span>)}
              {phone && !allChips && phase.chips.length > PHONE_CHIPS && (
                <button type="button" className="tag vf-more" onClick={() => setAllChips(true)}>{`${toFaDigits(phase.chips.length - PHONE_CHIPS)} مورد دیگر`}</button>
              )}
            </span>
            {/* پر کردن خودکار (لینک، متن یا صدا) ممکن است اشتباه کند؛ مسئولیت فایل با مشاور است. */}
            <span className="xs vf-warn"><Icon name="warn" size="s" />پر کردن خودکار ممکن است اشتباه کند؛ پیش از ثبت، فیلدها را یک بار نگاه کنید.</span>
            <span className="xs mute">چیزی اشتباه فهمیده شد؟ همان متن بالا را درست کنید و «اصلاح فرم» را بزنید.</span>
            {undo.current && <button type="button" className="vf-undo xs" onClick={restore}>برگرداندن فرم به قبل</button>}
          </>
        ) : empty || phase.s === 'error' ? (
          <div className="vf-note" role="alert">
            <Icon name="warn" size="s" />
            <span>
              <span className="sm b">{empty ? 'از این متن چیزی برای فرم فهمیده نشد' : phase.s === 'error' ? phase.text : ''}</span>
              {empty && (
                <span className="xs">
                  {form === 'listing'
                    ? 'نوع معامله، نوع ملک، متراژ، محله یا قیمت را بنویسید و دوباره «پر کردن فرم» را بزنید؛ مثلاً «آپارتمان فروشی، ۱۲۰ متر، سعادت‌آباد، ۸ میلیارد».'
                    : 'اسم مشتری، نوع معامله، محله، متراژ یا بودجه را بنویسید و دوباره «پر کردن فرم» را بزنید؛ مثلاً «آقای کریمی، خرید آپارتمان در ونک تا ۵ میلیارد».'}
                </span>
              )}
            </span>
          </div>
        ) : null}
      </div>
    </section>
  );
}
