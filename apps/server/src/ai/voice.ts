import { annotateAmounts, cleanVoiceDraft, voiceSchema, withSpokenPrices, type VoiceDraft, type VoiceForm } from '@kelid/core/voice';
import { jalaliOf, tehranDayKey } from '@kelid/core/jalali';
import { mergeDrafts, ruleDraft } from '@kelid/core/voiceRules';

/**
 * پر کردن فرم با صدا، با یکی از این راه‌ها:
 * - avanegar: فقط یک سرویس ایرانی؛ آوانگار گفتار را متن می‌کند و قاعده‌های خود برنامه (voiceRules) فیلدها را پر می‌کنند.
 *   به هیچ سرویس خارجی نیاز ندارد، پس در قطعی اینترنت بین‌الملل هم کار می‌کند.
 * - openai: دو گام؛ گفتار فارسی → متن (gpt-4o-transcribe) و متن → فیلدها (خروجی ساخت‌یافتهٔ JSON Schema).
 *   هر سرویس سازگار با API اوپن‌ای‌آی کار می‌کند؛ سرور ایران به اوپن‌ای‌آی نمی‌رسد، پس آنجا درگاهی داخلی مثل AvalAI.
 * - gemini: یک گام؛ خود صدا به Gemini می‌رود و متن و فیلدها با هم برمی‌گردند.
 * - fallback: اول آوانگار، اگر خطا داد Gemini. دسترسی هر دو سرویس را باید از شبکهٔ سرور سنجید.
 */
export type AiConfig =
  | { provider: 'avanegar'; stt: AvanegarConfig }
  | {
      provider: 'openai';
      apiKey: string;
      /** مثلاً https://api.openai.com/v1 یا https://api.avalai.ir/v1 */
      baseUrl: string;
      transcribeModel: string;
      extractModel: string;
      /** تبدیل گفتار به متن با سرویس دیگری؛ آن‌وقت این سرویس فقط فیلدها را از متن درمی‌آورد. */
      stt?: AvanegarConfig;
    }
  | {
      provider: 'gemini';
      apiKey: string;
      /** https://generativelanguage.googleapis.com/v1beta */
      baseUrl: string;
      model: string;
    }
  | { provider: 'fallback'; first: AiConfig; then: AiConfig };

/** آوانگار (پارت/ویرا): گفتار به متن فارسی، داخل ایران. فقط wav و mp3، بهترین با ۱۶ کیلوهرتز تک‌کاناله، تا ۶۰ ثانیه. */
export interface AvanegarConfig {
  provider: 'avanegar';
  token: string;
  url: string;
}

export interface VoiceResult<F extends VoiceForm = VoiceForm> {
  transcript: string;
  fields: VoiceDraft<F>;
}

export interface VoiceAi {
  /** وقتی برنامه آوانگار را انتخاب کرده، صدا نباید به سرویس جایگزین برود. */
  readonly avanegar?: VoiceAi;
  /** hints: محله‌های خود دفتر (برای شنیدن و مدل)؛ places: همهٔ محله‌های شهر دفتر (فقط برای قاعده‌ها). */
  fill<F extends VoiceForm>(form: F, audio: Buffer, mime: string, hints: string[], places?: string[]): Promise<VoiceResult<F>>;
  /** متن نوشته یا چسبانده‌شده (مثلاً آگهی کپی‌شده از دیوار یا پیام واتساپ) → فیلدها؛ گام گفتار ندارد. */
  fillText<F extends VoiceForm>(form: F, text: string, hints: string[], places?: string[]): Promise<VoiceResult<F>>;
}

/** همان سقف متن شنیده‌شده؛ آگهی‌های معمولی خیلی کوتاه‌ترند. */
export const TEXT_MAX = 4000;
const empty = <F extends VoiceForm>(): VoiceResult<F> => ({ transcript: '', fields: {} as VoiceDraft<F> });

const EXT: Record<string, string> = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'mp4', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-m4a': 'm4a' };
export const VOICE_MIMES = Object.keys(EXT);

const WHAT: Record<VoiceForm, string> = {
  listing: 'a NEW PROPERTY FILE (a property the office is selling or renting out for its owner)',
  client: 'a NEW CUSTOMER (someone looking to buy or rent; their needs and budget)',
};

/** دستور مدل؛ قاعده‌های پول و عدد فارسی اینجاست چون بیشترین خطا همان‌جاست. */
const thisYear = () => jalaliOf(tehranDayKey()).y;

export function voicePrompt(form: VoiceForm, hints: string[], year = thisYear(), from: 'speech' | 'text' = 'speech'): string {
  return [
    from === 'speech'
      ? `You fill the form for ${WHAT[form]} in an Iranian real-estate office app, from what an agent said in Persian (transcribed speech).`
      : `You fill the form for ${WHAT[form]} in an Iranian real-estate office app, from a Persian text the agent typed or pasted (often an ad copied from Divar, Sheypoor or a messaging app; ignore site boilerplate, emojis and hashtags).`,
    `The current Solar Hijri year is ${year}.`,
    'Rules:',
    '- Fill only what was actually said or is unmistakably implied. Everything else is null. Never invent or guess values.',
    ...(form === 'listing' ? [
      '- Map colloquial Persian to the exact propertyDetails options. Use the last explicit correction. Skip uncertain alternatives, neighbours, wishes and negated features.',
      '- Keep decimal metres. «دوبر» describes a corner or double-frontage lot, and does not specify frontage in metres. Distinguish آبدارخانه from آشپزخانه, and اتاق جلسه from work rooms.',
      '- «فایل خصوصیه» means private=true. A private yard or entrance says nothing about visibility. Include the named street, alley, plaque and unit in address when supplied. Exclude contact info.',
      '- Villa: area is زیربنا/اعیان, plotArea is زمین/عرصه, yardArea is حیاط. Land: area is the whole plot. Never use frontage (بر/دهنه), passage (گذر/عرض کوچه), height or mezzanine as area.',
      '- «طبقه‌ای دو واحد» is unitsPerFloor, not unit or floor. «جواز سه طبقه» is permittedFloors. Office rooms are not bedrooms. «مالک خدا» and «مالک خداست» do not identify an owner.',
    ] : []),
    '- Money is an integer in TOMAN. میلیون = 1,000,000; میلیارد = 1,000,000,000; هزار = 1,000; «تومن» = تومان. ریال ÷ 10. «هشت و نیم میلیارد» = 8500000000; «دو میلیارد و سیصد» = 2300000000; «یک و دویست» in a sale context = 1200000000.',
    '- The app has already converted spoken amounts and wrote each one right after it as [= N تومان]. Copy those N values exactly; do not recompute them.',
    '- «متری N» / «هر متر N» is a price per square meter: total = N × area.',
    '- If the unit is left out, use it only when context makes it certain (sale prices are billions, monthly rents are millions); otherwise null.',
    '- Deal type can come from the prices: only a total price → sale; deposit and monthly rent → rent; deposit only → full.',
    '- Spoken numbers become digits. Phone numbers: write every digit in order (صفر نهصد و دوازده ... → 0912...). Keep the leading 0.',
    '- «رهن» alone with no rent means full mortgage (full); «رهن و اجاره» / «ودیعه و اجاره» means rent; «فروش» / «فروشی» / «خرید» means sale.',
    '- «همکف» is floor 0. «n طبقه» about the building means floorsTotal. «n خوابه» means bedrooms.',
    '- «واحد n» / «واحدش n» / «شماره واحد n» / «واحد nم» is the unit number (unit). «n واحدی» / «n واحد در هر طبقه» is how many units the building has: not the unit number.',
    '- The agent talks casually, in everyday spoken Persian (خودمونی، عامیانه): «داره»، «میخواد»، «خونه»، «تومن»، «یه»، «دیگه»، half-finished sentences and fillers. Understand what is meant, not only formal words: «جای ماشین داره» = پارکینگ، «ایوون» = بالکن، «دستشویی» = سرویس بهداشتی، «آب و برق و گاز داره» = آب، برق، گاز.',
    '- Text values are Persian script, short and clean; fix obvious speech-recognition misspellings. Do not repeat in notes/description what already has its own field.',
    hints.length ? `- Neighbourhoods this office already uses (prefer this exact spelling when the spoken name sounds the same): ${hints.join('، ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/** واژه‌های این کار به مدل گفتار کمک می‌کند نام محله و اصطلاح‌ها را درست بنویسد. */
function transcribeHint(hints: string[]): string {
  return `مشاور املاک مشخصات ملک یا مشتری را می‌گوید: متراژ، خواب، طبقه، رهن، اجاره، ودیعه، میلیون، میلیارد تومان، پارکینگ، آسانسور، انباری، حیاط، زیرزمین، نبش، کرکره برقی، سند تک‌برگ، رزرو، خصوصی، عمومی. ${hints.join('، ')}`.slice(0, 900);
}

/** درخواست به سرویس؛ متن خطای سرویس فقط به لاگ سرور می‌رود، نه به کاربر. */
async function post(fetchImpl: typeof fetch, url: string, init: RequestInit): Promise<unknown> {
  const res = await fetchImpl(url, { ...init, method: 'POST', signal: AbortSignal.timeout(60_000) });
  // پاسخ خطای سرویس ممکن است بخشی از متن یا مشخصات مالک را بازتاب دهد.
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw new Error(`ai ${res.status}`);
  }
  return res.json();
}

function parseJson(content: unknown): unknown {
  try {
    return typeof content === 'string' ? JSON.parse(content) : null;
  } catch {
    return null;
  }
}

export async function avanegarTranscribe(cfg: AvanegarConfig, audio: Buffer, mime: string, hints: string[], fetchImpl: typeof fetch = fetch): Promise<string> {
  if (mime !== 'audio/wav' && mime !== 'audio/mpeg') throw new Error(`avanegar: unsupported audio ${mime}`);
  const fd = new FormData();
  fd.append('audio', new Blob([new Uint8Array(audio)], { type: mime }), `voice.${EXT[mime]}`);
  fd.append('language', 'fa');
  fd.append('model', 'default');
  fd.append('punctuation', 'true');
  // عددها رقمی برمی‌گردند («۱۲۰» نه «صد و بیست») تا استخراج قیمت و متراژ دقیق‌تر شود.
  fd.append('inverseNormalizer', 'true');
  fd.append('spokenPunctuation', 'false');
  fd.append('timestamp', 'false');
  fd.append('srt', 'false');
  fd.append('diarize', 'false');
  fd.append('numSpeakers', '0');
  for (const h of hints.slice(0, 40)) fd.append('hotwords[]', h);
  const signal = AbortSignal.timeout(60_000);
  const send = () => fetchImpl(cfg.url, {
    method: 'POST', redirect: 'error', headers: { 'gateway-token': cfg.token, accept: 'application/json' }, body: fd, signal,
  });
  // فقط اگر اتصال اصلاً برقرار نشد. بعد از تحویل صدا، تکرار درخواست ممکن است هزینهٔ دوباره داشته باشد.
  const res = await send().catch((error: unknown) => {
    const cause = error instanceof Error ? error.cause : null;
    if (!signal.aborted && cause && typeof cause === 'object' && 'code' in cause && cause.code === 'UND_ERR_CONNECT_TIMEOUT') return send();
    throw error;
  });
  const body = (await res.json().catch(() => null)) as AvanegarBody | null;
  if (!res.ok) {
    // «فایل صوتی خالی» (2400) یعنی گفتار فارسی‌ای شنیده نشد، نه خرابی سرویس.
    if (findKey(body, 'aiStatusCode') === '2400') return '';
    throw new Error(`ai avanegar ${res.status}`);
  }
  const ai = findKey(body, 'aiResponse') as { result?: { text?: unknown } } | undefined;
  if (typeof ai?.result?.text !== 'string') throw new Error('ai avanegar invalid response');
  return ai.result.text;
}

type AvanegarBody = Record<string, unknown>;

/** پاسخ آوانگار چند لایه data تودرتو دارد (data.aiResponse یا data.data.aiResponse)؛ اولین کلید هم‌نام را برمی‌دارد. */
function findKey(o: unknown, key: string, depth = 0): unknown {
  if (!o || typeof o !== 'object' || depth > 6) return undefined;
  const rec = o as Record<string, unknown>;
  if (key in rec) return typeof rec[key] === 'number' ? String(rec[key]) : rec[key];
  for (const v of Object.values(rec)) {
    const found = findKey(v, key, depth + 1);
    if (found !== undefined) return found;
  }
  return undefined;
}

export class OpenAiVoice implements VoiceAi {
  constructor(
    private readonly cfg: Extract<AiConfig, { provider: 'openai' }>,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  get avanegar() {
    return this.cfg.stt ? new AvanegarVoice({ provider: 'avanegar', stt: this.cfg.stt }, this.fetchImpl) : undefined;
  }

  private call(path: string, init: RequestInit): Promise<unknown> {
    return post(this.fetchImpl, `${this.cfg.baseUrl}${path}`, { ...init, headers: { ...init.headers, authorization: `Bearer ${this.cfg.apiKey}` } });
  }

  private async transcribe(audio: Buffer, mime: string, hints: string[]): Promise<string> {
    if (this.cfg.stt) return avanegarTranscribe(this.cfg.stt, audio, mime, hints, this.fetchImpl);
    const fd = new FormData();
    fd.append('file', new Blob([new Uint8Array(audio)], { type: mime }), `voice.${EXT[mime] ?? 'webm'}`);
    fd.append('model', this.cfg.transcribeModel);
    fd.append('language', 'fa');
    fd.append('prompt', transcribeHint(hints));
    fd.append('response_format', 'json');
    const heard = (await this.call('/audio/transcriptions', { body: fd })) as { text?: unknown };
    return typeof heard.text === 'string' ? heard.text : '';
  }

  async fill<F extends VoiceForm>(form: F, audio: Buffer, mime: string, hints: string[], places: string[] = []): Promise<VoiceResult<F>> {
    const transcript = (await this.transcribe(audio, mime, hints)).trim().slice(0, TEXT_MAX);
    return transcript ? this.extract(form, transcript, hints, places, 'speech') : empty();
  }

  async fillText<F extends VoiceForm>(form: F, text: string, hints: string[], places: string[] = []): Promise<VoiceResult<F>> {
    const t = text.trim().slice(0, TEXT_MAX);
    return t ? this.extract(form, t, hints, places, 'text') : empty();
  }

  private async extract<F extends VoiceForm>(form: F, transcript: string, hints: string[], places: string[], from: 'speech' | 'text'): Promise<VoiceResult<F>> {
    const out = (await this.call('/chat/completions', {
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: this.cfg.extractModel,
        temperature: 0,
        messages: [
          { role: 'system', content: voicePrompt(form, hints, thisYear(), from) },
          { role: 'user', content: annotateAmounts(transcript) },
        ],
        response_format: { type: 'json_schema', json_schema: { name: `kelid_${form}`, strict: true, schema: voiceSchema(form) } },
      }),
    })) as { choices?: Array<{ message?: { content?: unknown } }> };
    const content = out.choices?.[0]?.message?.content;
    const fields = withSpokenPrices(form, transcript, cleanVoiceDraft(form, parseJson(content)));
    return { transcript, fields: mergeDrafts(form, fields, ruleDraft(form, transcript, [...hints, ...places], thisYear()), transcript) };
  }
}

type Json = { type?: string | string[]; enum?: unknown[]; properties?: Record<string, Json>; items?: Json; required?: string[]; description?: string };

/** JSON Schema → زیرمجموعهٔ OpenAPI که responseSchema جمینای می‌فهمد (null با nullable، بی additionalProperties). */
export function geminiSchema(s: Json): object {
  const types = Array.isArray(s.type) ? s.type : s.type ? [s.type] : [];
  return {
    ...(types.length ? { type: types.find((t) => t !== 'null') ?? 'string' } : {}),
    ...(types.includes('null') ? { nullable: true } : {}),
    ...(s.enum ? { enum: s.enum.filter((x) => x !== null) } : {}),
    ...(s.description ? { description: s.description } : {}),
    ...(s.items ? { items: geminiSchema(s.items) } : {}),
    ...(s.properties ? { properties: Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, geminiSchema(v)])) } : {}),
    ...(s.required ? { required: s.required } : {}),
  };
}

export class GeminiVoice implements VoiceAi {
  constructor(
    private readonly cfg: Extract<AiConfig, { provider: 'gemini' }>,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async fill<F extends VoiceForm>(form: F, audio: Buffer, mime: string, hints: string[], places: string[] = []): Promise<VoiceResult<F>> {
    const base = voiceSchema(form) as Json;
    // متن شنیده‌شده هم در همان پاسخ می‌آید تا کاربر ببیند چه فهمیده شد.
    const schema: Json = {
      ...base,
      properties: { transcript: { type: 'string', description: 'exact Persian transcript of the recording; empty if nothing was said' }, ...base.properties },
      required: ['transcript', ...(base.required ?? [])],
    };
    const out = (await post(this.fetchImpl, `${this.cfg.baseUrl}/models/${encodeURIComponent(this.cfg.model)}:generateContent`, {
      headers: { 'content-type': 'application/json', 'x-goog-api-key': this.cfg.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: `${voicePrompt(form, hints)}\nThe input is the agent's voice recording. First write its exact Persian transcript in "transcript", then fill the fields from it.` }] },
        contents: [{ role: 'user', parts: [{ inlineData: { mimeType: mime, data: audio.toString('base64') } }] }],
        // Gemini 3 با دمای پایین‌تر از پیش‌فرض (۱) بدتر می‌شنود و گاهی تکرار می‌کند؛ گوگل پیش‌فرض را توصیه می‌کند.
        generationConfig: { responseMimeType: 'application/json', responseSchema: geminiSchema(schema) },
      }),
    })) as { candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }> };
    const text = (out.candidates?.[0]?.content?.parts ?? []).map((p) => (typeof p.text === 'string' ? p.text : '')).join('');
    const raw = parseJson(text) as { transcript?: unknown } | null;
    const transcript = typeof raw?.transcript === 'string' ? raw.transcript.trim().slice(0, 4000) : '';
    if (!transcript) return { transcript: '', fields: {} as VoiceDraft<F> };
    const fields = withSpokenPrices(form, transcript, cleanVoiceDraft(form, raw));
    return { transcript, fields: mergeDrafts(form, fields, ruleDraft(form, transcript, [...hints, ...places], thisYear()), transcript) };
  }

  async fillText<F extends VoiceForm>(form: F, text: string, hints: string[], places: string[] = []): Promise<VoiceResult<F>> {
    const transcript = text.trim().slice(0, TEXT_MAX);
    if (!transcript) return empty();
    const out = (await post(this.fetchImpl, `${this.cfg.baseUrl}/models/${encodeURIComponent(this.cfg.model)}:generateContent`, {
      headers: { 'content-type': 'application/json', 'x-goog-api-key': this.cfg.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: voicePrompt(form, hints, thisYear(), 'text') }] },
        contents: [{ role: 'user', parts: [{ text: annotateAmounts(transcript) }] }],
        generationConfig: { responseMimeType: 'application/json', responseSchema: geminiSchema(voiceSchema(form) as Json) },
      }),
    })) as { candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }> };
    const raw = (out.candidates?.[0]?.content?.parts ?? []).map((p) => (typeof p.text === 'string' ? p.text : '')).join('');
    const fields = withSpokenPrices(form, transcript, cleanVoiceDraft(form, parseJson(raw)));
    return { transcript, fields: mergeDrafts(form, fields, ruleDraft(form, transcript, [...hints, ...places], thisYear()), transcript) };
  }
}

/** آوانگار + قاعده‌ها: یک سرویس، بی هزینهٔ مدل زبانی. */
export class AvanegarVoice implements VoiceAi {
  get avanegar() {
    return this;
  }

  constructor(
    private readonly cfg: Extract<AiConfig, { provider: 'avanegar' }>,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async fill<F extends VoiceForm>(form: F, audio: Buffer, mime: string, hints: string[], places: string[] = []): Promise<VoiceResult<F>> {
    const transcript = (await avanegarTranscribe(this.cfg.stt, audio, mime, hints, this.fetchImpl)).trim().slice(0, 4000);
    return { transcript, fields: transcript ? ruleDraft(form, transcript, [...hints, ...places], thisYear()) : ({} as VoiceDraft<F>) };
  }

  /** متن نوشته‌شده به آوانگار نیاز ندارد؛ فقط قاعده‌های خود برنامه. */
  async fillText<F extends VoiceForm>(form: F, text: string, hints: string[], places: string[] = []): Promise<VoiceResult<F>> {
    const transcript = text.trim().slice(0, TEXT_MAX);
    return { transcript, fields: transcript ? ruleDraft(form, transcript, [...hints, ...places], thisYear()) : ({} as VoiceDraft<F>) };
  }
}

/** اگر سرویس اول خطا داد سراغ دومی می‌رود. سرویسی که خطا داده تا مدتی دوم امتحان می‌شود تا هر درخواست منتظر خطای تکراری نماند. */
export class FallbackVoice implements VoiceAi {
  private firstDownUntil = 0;
  private modelDownUntil = 0;
  constructor(
    private readonly first: VoiceAi,
    private readonly then: VoiceAi,
    private readonly warn: (err: unknown) => void = () => {},
    private readonly now: () => number = Date.now,
    private readonly backoffMs = 10 * 60_000,
  ) {}

  get avanegar(): VoiceAi | undefined {
    return this.first.avanegar ?? this.then.avanegar;
  }

  private async run<R>(go: (v: VoiceAi) => Promise<R>): Promise<R> {
    const firstDown = this.now() < this.firstDownUntil;
    const [a, b] = firstDown ? [this.then, this.first] : [this.first, this.then];
    try {
      const r = await go(a);
      if (!firstDown) this.firstDownUntil = 0;
      return r;
    } catch (e) {
      this.warn(e);
      this.firstDownUntil = firstDown ? 0 : this.now() + this.backoffMs;
      return go(b);
    }
  }

  fill<F extends VoiceForm>(form: F, audio: Buffer, mime: string, hints: string[], places?: string[]): Promise<VoiceResult<F>> {
    return this.run((v) => v.fill(form, audio, mime, hints, places));
  }

  /** برای متن، مدل زبانی بر قاعده‌های تنها (آوانگار) مقدم است؛ قاعده‌ها فقط وقتی مدل در دسترس نیست. */
  fillText<F extends VoiceForm>(form: F, text: string, hints: string[], places?: string[]): Promise<VoiceResult<F>> {
    const go = (v: VoiceAi) => v.fillText(form, text, hints, places);
    if (!(this.first instanceof AvanegarVoice) || this.then instanceof AvanegarVoice) return this.run(go);
    if (this.now() < this.modelDownUntil) return go(this.first);
    return go(this.then).catch((e: unknown) => {
      this.warn(e);
      this.modelDownUntil = this.now() + this.backoffMs;
      return go(this.first);
    });
  }
}

export function voiceAi(cfg: AiConfig, warn?: (err: unknown) => void): VoiceAi {
  if (cfg.provider === 'fallback') return new FallbackVoice(voiceAi(cfg.first, warn), voiceAi(cfg.then, warn), warn);
  if (cfg.provider === 'avanegar') return new AvanegarVoice(cfg);
  return cfg.provider === 'gemini' ? new GeminiVoice(cfg) : new OpenAiVoice(cfg);
}

/** برای لاگ سرور: کدام سرویس کجا. */
export function describeAi(cfg: AiConfig): string {
  if (cfg.provider === 'fallback') return `${describeAi(cfg.first)}, falling back to ${describeAi(cfg.then)}`;
  return cfg.provider === 'avanegar' ? `avanegar at ${cfg.stt.url} with the app's own rules` : `${cfg.provider} at ${cfg.baseUrl}${cfg.provider === 'openai' && cfg.stt ? ' (speech by avanegar)' : ''}`;
}
