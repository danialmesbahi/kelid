import Fastify from 'fastify';
import { AVANEGAR_ENDPOINT } from '../src/config';
import { avanegarTranscribe } from '../src/ai/voice';
import { RateLimiter } from '../src/auth/rateLimit';

// فقط برای شبیه‌ساز مک بدون حساب دفتر. روی سرور اصلی این مسیر ثبت نمی‌شود.
const port = Number(process.env.EXPO_PUBLIC_KELID_MAC_VOICE_PORT || 18974);
const token = process.env.AVANEGAR_TOKEN;
const url = process.env.AVANEGAR_URL || AVANEGAR_ENDPOINT;
if (process.env.NODE_ENV === 'production' || process.env.STT_PROVIDER !== 'avanegar' || !token || new URL(url).protocol !== 'https:') {
  throw new Error('تنظیمات توسعه و دسترسی آوانگار را در سرور بررسی کنید.');
}

const app = Fastify({ logger: false, bodyLimit: 6 * 1024 * 1024 });
const limit = new RateLimiter(60, 3600_000);
app.addHook('onRequest', async (req, reply) => {
  if (req.headers.host !== `127.0.0.1:${port}` || req.headers.origin || req.headers['sec-fetch-site']) return reply.code(403).send({ error: 'forbidden' });
});
app.get('/voice', async () => ({ provider: 'avanegar' }));
app.post('/voice', async (req, reply) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || !('audio' in body) || typeof body.audio !== 'string') return reply.code(400).send({ error: 'bad_audio' });
  const bytes = Buffer.from(body.audio, 'base64');
  if (bytes.length < 1000 || bytes.length > 4 * 1024 * 1024 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') {
    return reply.code(400).send({ error: 'bad_audio' });
  }
  if (limit.take('simulator')) return reply.code(429).send({ error: 'too_many' });
  try {
    const transcript = await avanegarTranscribe({ provider: 'avanegar', token, url }, bytes, 'audio/wav', []);
    return { transcript: transcript.trim().slice(0, 4000) };
  } catch {
    return reply.code(502).send({ error: 'ai_failed' });
  }
});

await app.listen({ host: '127.0.0.1', port });
console.log(`آوانگار برای شبیه‌ساز آیفون آماده است (درگاه ${port}).`);
