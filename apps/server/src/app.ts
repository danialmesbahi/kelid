import Fastify, { type FastifyInstance } from 'fastify';
import { magazineRoutes } from './mag';
import { authRoutes, type AuthOptions } from './auth/routes';
import { syncRoutes } from './sync/routes';
import { LiveHub } from './sync/live';
import { pageCsp, securityHeaders } from './headers';
import { billingRoutes, type BillingOptions } from './billing/routes';
import { catalogRoutes } from './billing/catalog';
import { isDeviceOrigin } from './admin/devices';
import { adminRoutes } from './admin/routes';
import { betaRoutes } from './beta/routes';
import { supportRoutes } from './support/routes';
import { BUSY_RETRY_AFTER, isBusy, type Queryable } from './db';
import { PhotoBlobs } from './storage/photos';
import { S3, type S3Config } from './storage/s3';
import { SupportFiles } from './support/files';
import { aiRoutes } from './ai/routes';
import type { VoiceAi } from './ai/voice';

export interface AppOptions {
  db: Queryable;
  logLevel?: string;
  trustProxy?: boolean;
  /** بدون آن مسیرهای ورود ثبت نمی‌شوند (تست‌های بدون دیتابیس). */
  auth?: AuthOptions;
  corsOrigins?: string[];
  /** فضای ذخیره‌سازی عکس‌ها؛ بی آن، بایت عکس‌ها در خود دیتابیس می‌مانند (توسعه و تست). */
  s3?: S3Config | null;
  /** اشتراک و پرداخت؛ کنار auth ثبت می‌شود. */
  billing?: Omit<BillingOptions, 'pool' | 'jwtSecret'>;
  /** پر کردن فرم با صدا؛ null = خاموش (مسیر no_ai می‌دهد). */
  voice?: VoiceAi | null;
  divarApiKey?: string;
}

/**
 * پشت پراکسی فقط پراکسی‌های همین ماشین یا شبکهٔ خصوصی (nginx، load balancer ابر) معتبرند. trustProxy=true همهٔ
 * X-Forwarded-For را باور می‌کند و چون nginx سربرگ کاربر را فقط ادامه می‌دهد، هر کسی با یک سربرگ ساختگی IP تازه
 * می‌گرفت و از سقف پیامک و حدس رمز رد می‌شد.
 */
export const TRUSTED_PROXIES = 'loopback, linklocal, uniquelocal';

export function buildApp({ db, logLevel = 'info', trustProxy = false, auth, corsOrigins = [], s3 = null, billing, voice = null, divarApiKey }: AppOptions): FastifyInstance {
  const app = Fastify({
    trustProxy: trustProxy ? TRUSTED_PROXIES : false,
    bodyLimit: 1_048_576,
    logger: {
      level: logLevel,
      // توکن‌ها و کوکی‌ها هرگز در لاگ نمی‌آیند.
      redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
    },
  });

  app.addHook('onSend', async (_req, reply) => {
    // صفحه‌های پرداخت اسکریپت ندارند. بومگ اسکریپت‌های قالب مشترک سایت را با nonce می‌فرستد.
    const type = String(reply.getHeader('content-type') ?? '');
    const html = type.startsWith('text/html');
    const magazine = html && _req.routeOptions.url?.startsWith('/mag/');
    const policy = magazine && reply.getHeader('content-security-policy');
    reply.headers(html ? { ...securityHeaders, 'content-security-policy': policy || pageCsp } : securityHeaders);
    if (magazine) reply.header('referrer-policy', 'strict-origin-when-cross-origin');
    // فونت صفحه‌های پرداخت هیچ‌وقت عوض نمی‌شود؛ هر بار دوباره دانلود نشود.
    if (type === 'image/webp' && _req.routeOptions.url === '/mag/media/:id/:name') reply.header('cache-control', 'public, max-age=0, must-revalidate');
    if (type.startsWith('font/')) reply.header('cache-control', 'public, max-age=31536000, immutable');
  });

  // فقط مبدأهای فهرست‌شده؛ بقیهٔ سایت‌ها پاسخ را نمی‌توانند بخوانند.
  if (corsOrigins.length) {
    app.addHook('onRequest', async (req, reply) => {
      const origin = req.headers.origin;
      if (!origin || !corsOrigins.includes(origin)) return;
      reply.header('access-control-allow-origin', origin).header('vary', 'Origin').header('access-control-expose-headers', 'retry-after');
      if (req.url.startsWith('/admin/') && isDeviceOrigin(origin, corsOrigins)) {
        reply.header('access-control-allow-credentials', 'true');
      }
      if (req.method === 'OPTIONS') {
        return reply
          .status(204)
          .header('access-control-allow-methods', 'GET, POST, DELETE')
          .header('access-control-allow-headers', 'authorization, content-type, x-thumb-length, x-video-mime')
          .header('access-control-max-age', '600')
          .send();
      }
    });
  }

  app.setErrorHandler((err: { statusCode?: number; message: string }, req, reply) => {
    // سرور شلوغ است (همهٔ اتصال‌های دیتابیس یا نوبت‌های رمز پر): «چند ثانیه بعد» به جای خطای داخلی،
    // تا برنامه مثل هر قطعی کوتاهی دوباره امتحان کند و کسی پیام خطای ترسناک نبیند.
    if (isBusy(err)) {
      req.log.warn({ err }, 'server busy');
      return reply.status(503).header('retry-after', String(BUSY_RETRY_AFTER)).send({ error: 'busy', retryAfter: BUSY_RETRY_AFTER });
    }
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    if (status >= 500) {
      req.log.error(err);
      // جزئیات خطای داخلی (SQL، مسیر فایل…) به بیرون درز نمی‌کند.
      return reply.status(status).send({ error: 'internal' });
    }
    return reply.status(status).send({ error: err.message });
  });

  app.get('/health', async (req, reply) => {
    try {
      await db.query('select 1');
      return { status: 'ok' };
    } catch (e) {
      req.log.warn({ err: e }, 'health: database unreachable');
      return reply.status(503).send({ status: 'unavailable' });
    }
  });

  app.decorateRequest('auth', null);
  app.decorateRequest('member', null);
  app.decorateRequest('vendor', null);
  if (auth) {
    // یک LISTEN برای همهٔ اتصال‌های زندهٔ این نمونه (دستگاه‌های دفترها و پنل فروشنده).
    const hub = new LiveHub(auth.pool, app.log);
    app.addHook('preClose', async () => hub.close());
    void app.register(authRoutes, { ...auth, licenseKey: billing?.licenseKey });
    magazineRoutes(app, auth.pool, hub);
    void app.register(catalogRoutes, { pool: auth.pool });
    if (billing) void app.register(billingRoutes, { appOrigins: corsOrigins, ...billing, pool: auth.pool, jwtSecret: auth.jwtSecret });
    const supportFiles = new SupportFiles(s3 ? new S3(s3) : null);
    void app.register(adminRoutes, { corsOrigins, pool: auth.pool, jwtSecret: auth.jwtSecret, hub, files: supportFiles });
    void app.register(betaRoutes, { pool: auth.pool, jwtSecret: auth.jwtSecret });
    void app.register(aiRoutes, { pool: auth.pool, jwtSecret: auth.jwtSecret, voice, divarApiKey });
    void app.register(supportRoutes, { pool: auth.pool, jwtSecret: auth.jwtSecret, files: supportFiles });
    void app.register(syncRoutes, { ...auth, hub, photos: new PhotoBlobs(s3 ? new S3(s3) : null) });
  }

  return app;
}
