import type { FastifyInstance } from 'fastify';
import type { Pool } from '../db';
import { authGuard } from '../auth/routes';
import { RateLimiter } from '../auth/rateLimit';
import { requireActive } from '../billing/subscription';
import { countUsage, fillTicket } from '../sync/usage';
import { TEXT_MAX, VOICE_MIMES, type VoiceAi, type VoiceResult } from './voice';
import { DivarError, divarToken, fetchDivar } from './divar';
import { fetchSheypoor, sheypoorId } from './sheypoor';
import { ruleDraft } from '@kelid/core/voiceRules';
import { cleanVoiceDraft } from '@kelid/core/voice';
import { jalaliOf, tehranDayKey } from '@kelid/core/jalali';

// صدای حدود دو دقیقه با opus زیر یک مگابایت است؛ سقف برای ضبط‌های mp4 آیفون جا دارد.
const AUDIO_MAX = 4 * 1024 * 1024;

const voiceSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['form', 'audio', 'mime'],
    properties: {
      form: { type: 'string', enum: ['listing', 'client'] },
      audio: { type: 'string', minLength: 100, maxLength: Math.ceil((AUDIO_MAX * 4) / 3) + 4 },
      mime: { type: 'string', enum: VOICE_MIMES },
      stt: { type: 'string', enum: ['avanegar'] },
      hints: { type: 'array', maxItems: 60, items: { type: 'string', maxLength: 60 } },
      // محله‌ها و زون‌های شهر دفتر (بزرگ‌ترین شهر چند صد نام دارد)؛ فقط قاعده‌ها از آن استفاده می‌کنند.
      places: { type: 'array', maxItems: 1500, items: { type: 'string', maxLength: 60 } },
    },
  },
} as const;

const textSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['form', 'text'],
    properties: {
      form: { type: 'string', enum: ['listing', 'client'] },
      text: { type: 'string', minLength: 1, maxLength: TEXT_MAX },
      hints: voiceSchema.body.properties.hints,
      places: voiceSchema.body.properties.places,
    },
  },
} as const;

const linkSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['url'],
    properties: {
      url: { type: 'string', minLength: 10, maxLength: 600 },
      hints: voiceSchema.body.properties.hints,
      places: voiceSchema.body.properties.places,
    },
  },
} as const;

/** پر کردن فرم با صدا یا متن. صدا و متن هیچ‌جا ذخیره یا لاگ نمی‌شوند. */
export async function aiRoutes(app: FastifyInstance, { pool, jwtSecret, voice, divarApiKey, fetchImpl = fetch }: { pool: Pool; jwtSecret: string; voice: VoiceAi | null; divarApiKey?: string; fetchImpl?: typeof fetch }) {
  const auth = authGuard(pool, jwtSecret);
  const writable = [auth, requireActive(pool, 'text')];
  // هر صحبت هزینه دارد؛ ۶۰ بار در ساعت برای یک مشاور پرکار هم کافی است.
  const byUser = new RateLimiter(60, 60 * 60_000);

  app.post('/ai/voice', { preHandler: [auth, requireActive(pool, 'voice')], bodyLimit: 6 * 1024 * 1024, schema: voiceSchema }, async (req, reply) => {
    const b = req.body as { form: 'listing' | 'client'; audio: string; mime: string; hints?: string[]; places?: string[]; stt?: 'avanegar' };
    const selected = b.stt === 'avanegar' ? voice?.avanegar : voice;
    if (!selected) return reply.status(503).send({ error: 'no_ai' });
    const wait = byUser.take(req.auth!.sub);
    if (wait) return reply.status(429).header('retry-after', String(wait)).send({ error: 'too_many', retryAfter: wait });
    const bytes = Buffer.from(b.audio, 'base64');
    if (bytes.length < 1000 || bytes.length > AUDIO_MAX) return reply.status(400).send({ error: 'bad_audio' });
    const hints = [...new Set((b.hints ?? []).map((h) => h.trim()).filter(Boolean))].slice(0, 40);
    const places = [...new Set((b.places ?? []).map((h) => h.trim()).filter(Boolean))];
    try {
      const result = await selected.fill(b.form, bytes, b.mime, hints, places);
      await countUsage(pool, req.auth!.off, 'voice').catch(() => req.log.warn('voice usage unavailable'));
      return { ...result, ticket: await fillTicket(pool, req.auth!.off, req.auth!.sub, b.form, 'voice') };
    } catch (e) {
      req.log.error({ err: e }, 'voice fill failed');
      return reply.status(502).send({ error: 'ai_failed' });
    }
  });

  // متن چسبانده‌شده (آگهی دیوار، پیام واتساپ…) → همان فیلدها. متن هم ذخیره یا لاگ نمی‌شود.
  app.post('/ai/text', { preHandler: writable, schema: textSchema }, async (req, reply) => {
    if (!voice) return reply.status(503).send({ error: 'no_ai' });
    const wait = byUser.take(req.auth!.sub);
    if (wait) return reply.status(429).header('retry-after', String(wait)).send({ error: 'too_many', retryAfter: wait });
    const b = req.body as { form: 'listing' | 'client'; text: string; hints?: string[]; places?: string[] };
    if (!b.text.trim()) return reply.status(400).send({ error: 'bad_text' });
    const hints = [...new Set((b.hints ?? []).map((h) => h.trim()).filter(Boolean))].slice(0, 40);
    const places = [...new Set((b.places ?? []).map((h) => h.trim()).filter(Boolean))];
    try {
      return await voice.fillText(b.form, b.text, hints, places);
    } catch (e) {
      req.log.error({ err: e }, 'text fill failed');
      return reply.status(502).send({ error: 'ai_failed' });
    }
  });

  // لینک آگهی دیوار یا شیپور → متن مشخصات از دادهٔ خود سایت → همان پر کردن متن. بی هوش مصنوعی هم با قاعده‌ها کار می‌کند.
  app.post('/ai/link', { preHandler: [auth, requireActive(pool, 'links')], schema: linkSchema }, async (req, reply) => {
    const wait = byUser.take(req.auth!.sub);
    if (wait) return reply.status(429).header('retry-after', String(wait)).send({ error: 'too_many', retryAfter: wait });
    const b = req.body as { url: string; hints?: string[]; places?: string[] };
    const token = divarToken(b.url);
    const sheypoor = token ? null : sheypoorId(b.url);
    if (!token && !sheypoor) return reply.status(400).send({ error: 'bad_link' });
    const hints = [...new Set((b.hints ?? []).map((h) => h.trim()).filter(Boolean))].slice(0, 40);
    const places = [...new Set((b.places ?? []).map((h) => h.trim()).filter(Boolean))];
    let ad: { text: string; description: string };
    try {
      ad = token ? await fetchDivar(token, fetchImpl, divarApiKey) : await fetchSheypoor(sheypoor ?? '', jalaliOf(tehranDayKey()).y, fetchImpl);
    } catch (e) {
      if (e instanceof DivarError && e.code === 'not_found') return reply.status(404).send({ error: 'not_found' });
      if (e instanceof DivarError && e.code === 'not_property') return reply.status(422).send({ error: 'not_property' });
      req.log.warn({ err: e }, 'ad link fetch failed');
      return reply.status(502).send({ error: 'link_failed' });
    }
    let filled: VoiceResult<'listing'> | null = null;
    try {
      if (voice) filled = await voice.fillText('listing', ad.text, hints, places);
    } catch (e) {
      req.log.error({ err: e }, 'link fill failed, using rules');
    }
    const r = filled ?? { transcript: ad.text, fields: ruleDraft('listing', ad.text, [...hints, ...places], jalaliOf(tehranDayKey()).y) };
    // توضیحات فایل همان متن توضیحات آگهی است، نه خلاصهٔ قاعده‌ها یا هوش مصنوعی.
    await countUsage(pool, req.auth!.off, token ? 'divar' : 'sheypoor').catch(() => req.log.warn('link usage unavailable'));
    const fields = cleanVoiceDraft('listing', r.fields);
    if (ad.description) fields.description = ad.description;
    return { transcript: r.transcript, fields, description: ad.description, ticket: await fillTicket(pool, req.auth!.off, req.auth!.sub, 'listing', 'links') };
  });
}
