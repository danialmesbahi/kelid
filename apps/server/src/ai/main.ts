import { buildApp } from '../app';
import { readAi } from '../config';
import { assertSafeRole, createPool } from '../db';
import { voiceAi } from './voice';

// این پردازه به رمز مالک، امضای اشتراک، پیامک و فضای فایل نیازی ندارد.
async function start() {
  const env = process.env;
  const url = env.DATABASE_URL;
  const jwtSecret = env.JWT_SECRET;
  const errors: string[] = [];
  const ai = readAi(env, true, errors);
  const corsOrigins = (env.CORS_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const port = env.BOOMELK_API_PORT ? Number(env.BOOMELK_API_PORT) + 100 : Number(env.PORT ?? 3100);
  if (
    env.NODE_ENV !== 'production' ||
    env.MIGRATION_DATABASE_URL ||
    env.LICENSE_PRIVATE_KEY ||
    !url ||
    !jwtSecret ||
    jwtSecret.length < 32 ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    errors.length ||
    corsOrigins.some((o) => o !== 'null' && !/^https:\/\/[a-z\d.-]+(?::\d+)?$/i.test(o))
  )
    throw new Error();
  const pool = createPool(url, 4);
  if ((await assertSafeRole(pool)).ownsTables) throw new Error();
  const app = buildApp({
    db: pool,
    aiOnly: { pool, jwtSecret },
    trustProxy: env.TRUST_PROXY === 'true',
    corsOrigins,
    voice: ai ? voiceAi(ai, () => app.log.warn('سرویس اول صدا پاسخ نداد.')) : null,
    divarApiKey: env.DIVAR_API_KEY?.trim() || undefined,
  });
  await app.listen({ port, host: env.HOST || '127.0.0.1' });
  const stop = async () => {
    await app.close();
    await pool.end();
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}
start().catch(() => {
  console.error('راه‌اندازی سرویس صوت و آگهی ناموفق بود.');
  process.exit(1);
});
