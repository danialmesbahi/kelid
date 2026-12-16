import cluster from 'node:cluster';
import { buildApp } from './app';
import { ConfigError, loadConfig, type Config } from './config';
import { assertSafeRole, createPool } from './db';
import { migrate } from './migrations';
import { smsSender } from './auth/sms';
import { licenseKey } from './billing/license';
import { DevGateway, ZarinpalGateway } from './billing/gateway';
import { describeAi, voiceAi } from './ai/voice';

async function main() {
  if (process.env.BOOMELK_RELEASE && process.env.NODE_ENV !== 'production') throw new ConfigError('نسخهٔ انتشار به NODE_ENV=production نیاز دارد.');
  const config = loadConfig();
  if (process.env.BOOMELK_RELEASE && !config.billing.manual && config.billing.gateway?.provider !== 'zarinpal') {
    throw new ConfigError('برای انتشار PAYMENT_GATEWAY را به manual یا zarinpal تنظیم کنید.');
  }
  if (cluster.isWorker) return serve(config, 0);
  // سرویس‌های چرخشی حتی در شروع دوباره هم مجوز تغییر ساختار پایگاه را ندارند.
  if (process.env.BOOMELK_RUNTIME_ONLY === '1') {
    if (process.env.MIGRATION_DATABASE_URL) throw new ConfigError('رمز مالک نباید در سرویس چرخشی باشد.');
    return config.workers > 1 ? supervise(config.workers, 0) : serve(config, 0);
  }
  if (process.env.NODE_ENV === 'production') {
    const roles = [config.databaseUrl, config.migrationDatabaseUrl].map((url) => URL.canParse(url) && new URL(url).username);
    if (!roles[0] || !roles[1] || roles[0] === roles[1]) throw new ConfigError('نقش اجرای سرور و نقش migration باید جدا باشند.');
  }

  // migration فقط یک بار و پیش از بالا آمدن هر پروسه‌ای.
  const owner = createPool(config.migrationDatabaseUrl);
  const applied = await migrate(owner).finally(() => owner.end());
  // پردازه‌های پاسخ‌گو به رمز صاحب جدول‌ها نیاز ندارند.
  delete process.env.MIGRATION_DATABASE_URL;
  if (config.workers > 1) return supervise(config.workers, applied);
  return serve(config, applied);
}

/**
 * چند پروسه روی یک پورت؛ سیستم‌عامل اتصال‌ها را بینشان پخش می‌کند. هر چه بین دستگاه‌ها مشترک است در Postgres است
 * (اتصال زنده با LISTEN/NOTIFY، سقف هر شماره، قفل همگام‌سازی)؛ فقط سقف‌های IP در حافظهٔ هر پروسه‌اند و هر پروسه سهم خودش را از آن‌ها دارد (KELID_WORKERS).
 */
function supervise(workers: number, applied: number) {
  if (applied) console.log(`${applied} migration(s) applied`);
  let stopping = false;
  let up = 0;
  const fork = () => cluster.fork({ KELID_WORKERS: String(workers) }).once('listening', () => up++ === 0 && console.log(`Boomelk server: ${workers} processes`));
  cluster.on('exit', (w, code, signal) => {
    if (stopping) {
      if (!Object.keys(cluster.workers ?? {}).length) process.exit(0);
      return;
    }
    // پروسه‌ای که حتی یک بار بالا نیامد (تنظیمات، دیتابیس) دوباره هم نمی‌آید؛ پیامش را خودش چاپ کرده است.
    if (!up) process.exit(1);
    console.error(`server process ${w.process.pid} exited (${signal ?? code}); starting another`);
    setTimeout(fork, 1_000);
  });
  for (let i = 0; i < workers; i++) fork();
  const stop = () => {
    stopping = true;
    for (const w of Object.values(cluster.workers ?? {})) w?.process.kill('SIGTERM');
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

async function serve(config: Config, applied: number) {
  const pool = createPool(config.databaseUrl);
  const { ownsTables } = await assertSafeRole(pool);

  if (process.env.NODE_ENV === 'production' && ownsTables) throw new ConfigError('نقش اجرای سرور نباید صاحب جدول‌ها باشد.');

  const sms = smsSender(config.sms);
  const b = config.billing;
  const gateway =
    b.gateway?.provider === 'zarinpal'
      ? new ZarinpalGateway(b.gateway.merchantId, b.gateway.sandbox)
      : !process.env.BOOMELK_RELEASE && b.gateway?.provider === 'dev'
        ? new DevGateway()
        : null;
  const app = buildApp({
    db: pool,
    separateAi: process.env.BOOMELK_COMPONENT === 'core',
    logLevel: config.logLevel,
    trustProxy: config.trustProxy,
    corsOrigins: config.corsOrigins,
    s3: config.s3,
    billing: { licenseKey: licenseKey(b.licenseSeed), manual: b.manual, gateway, publicUrl: b.publicUrl },
    divarApiKey: config.divarApiKey,
    voice: config.ai ? voiceAi(config.ai, (err) => app.log.warn({ err }, 'voice service failed, trying the other one')) : null,
    auth: { pool, sms, jwtSecret: config.jwtSecret },
  });
  if (applied) app.log.info(`${applied} migration(s) applied`);
  app.log.info(config.s3 ? `photos are stored in bucket ${config.s3.bucket}` : 'photos are stored in the database (set S3_* for object storage)');
  app.log.info(gateway ? `payments go through the ${gateway.name} gateway` : 'payments are off (set PAYMENT_GATEWAY)');
  app.log.info(config.ai ? `voice form filling uses ${describeAi(config.ai)}` : 'voice form filling is off (set STT_PROVIDER=avanegar or AI_API_KEY)');
  if (ownsTables) app.log.warn('DATABASE_URL owns the tables; use a separate MIGRATION_DATABASE_URL role in production');

  await app.listen({ port: config.port, host: config.host });

  const stop = async () => {
    await app.close();
    await pool.end();
    process.exit(0);
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

main().catch((e: unknown) => {
  // خطای داخلی ممکن است نشانی اتصال خصوصی داشته باشد.
  console.error(e instanceof ConfigError ? e.message : process.env.NODE_ENV === 'production' ? 'راه‌اندازی بوملک ناموفق بود.' : e);
  process.exit(1);
});
