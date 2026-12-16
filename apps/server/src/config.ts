import { availableParallelism } from 'node:os';
import type { S3Config } from './storage/s3';
import { DEV_LICENSE_SEED, licenseKey, publicKeyOf } from './billing/license';
import type { AiConfig } from './ai/voice';

// تنظیمات سرور فقط از متغیرهای محیطی (‎.env‎ در توسعه). مقدار اشتباه = توقف با پیام روشن.
export interface Config {
  port: number;
  host: string;
  /** چند پروسهٔ سرور روی همین پورت (هر کدام یک هستهٔ پردازنده)؛ ۱ = بدون cluster. */
  workers: number;
  /** اتصال روزمرهٔ سرور؛ باید نقشی بدون superuser و BYPASSRLS باشد. */
  databaseUrl: string;
  /** اتصال صاحب جدول‌ها برای migration؛ اگر نباشد همان databaseUrl. */
  migrationDatabaseUrl: string;
  logLevel: LogLevel;
  /** پشت پراکسی (nginx، لیارا…) تا IP واقعی کاربر برای محدودیت درخواست دیده شود. */
  trustProxy: boolean;
  /** امضای توکن‌های ورود و هش کدهای پیامکی؛ حداقل ۳۲ نویسهٔ تصادفی. */
  jwtSecret: string;
  sms:
    | { provider: 'disabled' }
    | { provider: 'kavenegar'; apiKey: string; template: string }
    | { provider: 'faraz'; apiKey: string; patternCode: string; lineNumber: string };
  /** مبدأهایی که برنامهٔ وب/دسکتاپ از آن‌ها API را صدا می‌زند («null» = برنامهٔ ویندوز که از file:// باز می‌شود؛
   *  امن است چون ورود با توکن Bearer است نه کوکی). */
  corsOrigins: string[];
  /** فضای ذخیره‌سازی عکس‌ها (آروان، لیارا، MinIO)؛ null = بایت عکس‌ها در خود دیتابیس. */
  s3: S3Config | null;
  billing: BillingConfig;
  /** پر کردن فرم با صدا (آوانگار، اوپن‌ای‌آی یا سازگارش، جمینای، یا آوانگار با پشتیبان جمینای)؛ null = خاموش. */
  ai: AiConfig | null;
  divarApiKey?: string;
}

export interface BillingConfig {
  manual?: boolean;
  /** دانهٔ ۳۲ بایتی Ed25519 (base64url) که مجوز اشتراک را امضا می‌کند. */
  licenseSeed: string;
  /** null = پرداخت خاموش (وضعیت اشتراک و مجوز همچنان کار می‌کند). dev = درگاه آزمایشی همین سرور، فقط توسعه. */
  gateway: { provider: 'zarinpal'; merchantId: string; sandbox: boolean } | { provider: 'dev' } | null;
  /** نشانی عمومی همین سرور؛ درگاه کاربر را به آن برمی‌گرداند. */
  publicUrl: string;
}

const levels = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
type LogLevel = (typeof levels)[number];

export const AVANEGAR_ENDPOINT = 'https://partai.gw.isahab.ir/avanegar/v2/avanegar/request';

export class ConfigError extends Error {}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const problems: string[] = [];

  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push('PORT باید عددی بین 1 و 65535 باشد');

  // آدرس دیتابیس رمز دارد؛ هرگز در پیام خطا چاپ نمی‌شود.
  const databaseUrl = env.DATABASE_URL ?? '';
  if (!isPostgresUrl(databaseUrl)) problems.push('DATABASE_URL تنظیم نشده یا آدرس postgres:// نیست');
  const migrationDatabaseUrl = env.MIGRATION_DATABASE_URL || databaseUrl;
  if (env.MIGRATION_DATABASE_URL && !isPostgresUrl(env.MIGRATION_DATABASE_URL)) problems.push('MIGRATION_DATABASE_URL آدرس postgres:// نیست');

  const logLevel = (env.LOG_LEVEL ?? 'info') as LogLevel;
  if (!levels.includes(logLevel)) problems.push(`LOG_LEVEL باید یکی از ${levels.join('، ')} باشد`);

  const trust = env.TRUST_PROXY ?? 'false';
  if (trust !== 'true' && trust !== 'false') problems.push('TRUST_PROXY باید true یا false باشد');

  const jwtSecret = env.JWT_SECRET ?? '';
  if (jwtSecret.length < 32) problems.push('JWT_SECRET باید دست‌کم ۳۲ نویسه باشد (مثلاً openssl rand -base64 48)');

  const production = env.NODE_ENV === 'production';
  // Node فقط یک هسته را به کار می‌گیرد؛ در تست بار ۱۰ هزار کاربره همان یک هسته گلوگاه بود. production پیش‌فرض همهٔ هسته‌ها (حداکثر ۸).
  const workers = Number(env.WEB_CONCURRENCY ?? (production ? Math.min(8, availableParallelism()) : 1));
  if (!Number.isInteger(workers) || workers < 1 || workers > 64) problems.push('WEB_CONCURRENCY باید عددی بین 1 و 64 باشد');
  const provider = env.SMS_PROVIDER ?? (production ? '' : 'disabled');
  let sms: Config['sms'] = { provider: 'disabled' };
  if (provider === 'kavenegar') {
    if (!env.KAVENEGAR_API_KEY || !env.KAVENEGAR_TEMPLATE) problems.push('KAVENEGAR_API_KEY و KAVENEGAR_TEMPLATE لازم‌اند');
    sms = { provider: 'kavenegar', apiKey: env.KAVENEGAR_API_KEY ?? '', template: env.KAVENEGAR_TEMPLATE ?? '' };
  } else if (provider === 'faraz') {
    const apiKey = env.FARAZ_API_KEY?.trim() ?? '';
    const patternCode = env.FARAZ_PATTERN_CODE?.trim() ?? '';
    const lineNumber = env.FARAZ_LINE_NUMBER?.trim() ?? '';
    if (!/^[!-~]+$/.test(apiKey)) problems.push('FARAZ_API_KEY معتبر لازم است');
    if (!/^[A-Za-z0-9_-]+$/.test(patternCode)) problems.push('FARAZ_PATTERN_CODE باید شناسهٔ پترن تأییدشده باشد');
    if (!/^\d+$/.test(lineNumber)) problems.push('FARAZ_LINE_NUMBER باید شمارهٔ خط خدماتی با ارقام انگلیسی باشد');
    sms = { provider: 'faraz', apiKey, patternCode, lineNumber };
  } else if (production || provider !== 'disabled') {
    problems.push('SMS_PROVIDER باید faraz یا kavenegar باشد. پیامک غیرفعال در production مجاز نیست.');
  }

  const corsOrigins = (env.CORS_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
  if (corsOrigins.some((o) => o !== 'null' && !/^[a-z][a-z0-9+.-]*:\/\/[^/\s]+$/i.test(o))) problems.push('CORS_ORIGINS باید فهرست مبدأهای کامل باشد (مثلاً https://app.boomelk.example)، نه *');

  // نیمه‌تنظیم خطرناک‌تر از تنظیم‌نکردن است: عکس‌ها بی‌صدا جای اشتباه می‌روند.
  const s3Vars = ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const;
  const s3Set = s3Vars.filter((k) => env[k]);
  let s3: S3Config | null = null;
  if (s3Set.length && s3Set.length < s3Vars.length) {
    problems.push(`برای فضای ذخیره‌سازی عکس هر چهار متغیر ${s3Vars.join('، ')} لازم‌اند`);
  } else if (s3Set.length) {
    const endpoint = env.S3_ENDPOINT!.replace(/\/+$/, '');
    const u = URL.canParse(endpoint) ? new URL(endpoint) : null;
    const ok = !!u && (u.protocol === 'https:' || (!production && u.protocol === 'http:')) && !u.search && !u.username;
    if (!ok) problems.push(production ? 'S3_ENDPOINT باید آدرس https:// باشد' : 'S3_ENDPOINT باید آدرس http(s):// باشد');
    if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(env.S3_BUCKET!)) problems.push('S3_BUCKET نام سطل معتبر نیست');
    s3 = { endpoint, region: env.S3_REGION || 'us-east-1', bucket: env.S3_BUCKET!, accessKeyId: env.S3_ACCESS_KEY_ID!, secretAccessKey: env.S3_SECRET_ACCESS_KEY! };
  }

  const licenseSeed = env.LICENSE_PRIVATE_KEY ?? (process.env.BOOMELK_RELEASE || production ? '' : DEV_LICENSE_SEED);
  if (!/^[A-Za-z0-9_-]{43}$/.test(licenseSeed)) problems.push('LICENSE_PRIVATE_KEY تنظیم نشده یا ۳۲ بایت base64url نیست (npm run license-keys -w @kelid/server)');
  else if (production && publicKeyOf(licenseKey(licenseSeed)) === 'I_UYFLmVD4B6Keak4m76BO-F2qZ6j6DYds_BPbqhstc') problems.push('LICENSE_PRIVATE_KEY کلید توسعه است؛ در production کلید تازه بسازید');

  const gatewayName = env.PAYMENT_GATEWAY ?? (production ? '' : 'dev');
  let gateway: BillingConfig['gateway'] = null;
  if (gatewayName === 'zarinpal') {
    const merchantId = env.ZARINPAL_MERCHANT_ID ?? '';
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(merchantId)) problems.push('ZARINPAL_MERCHANT_ID باید شناسه ۳۶ نویسه‌ای مرچنت زرین‌پال باشد');
    if (production && /^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(merchantId)) problems.push('ZARINPAL_MERCHANT_ID آزمایشی مجاز نیست');
    const sandbox = env.ZARINPAL_SANDBOX ?? 'false';
    if (sandbox !== 'true' && sandbox !== 'false') problems.push('ZARINPAL_SANDBOX باید true یا false باشد');
    gateway = { provider: 'zarinpal', merchantId, sandbox: sandbox === 'true' };
  } else if (gatewayName === 'dev') {
    // درگاهی که هر پرداختی را می‌پذیرد در production یعنی اشتراک مجانی برای همه.
    if (production) problems.push('PAYMENT_GATEWAY=dev در production مجاز نیست');
    gateway = { provider: 'dev' };
  } else if (gatewayName !== '' && gatewayName !== 'manual') {
    problems.push('PAYMENT_GATEWAY باید manual یا zarinpal باشد (dev فقط برای توسعه است)');
  }

  if (production && env.ZARINPAL_SANDBOX === 'true') problems.push('ZARINPAL_SANDBOX در محیط عملیاتی مجاز نیست.');
  const publicUrl = (env.PUBLIC_URL ?? (production ? '' : `http://localhost:${port}`)).replace(/\/+$/, '');
  if (!isWebUrl(publicUrl, production)) problems.push(production ? 'PUBLIC_URL باید نشانی https:// همین سرور باشد' : 'PUBLIC_URL باید نشانی http(s):// همین سرور باشد');

  const ai = readAi(env, production, problems);
  if (problems.length) throw new ConfigError(`تنظیمات سرور ناقص است:\n- ${problems.join('\n- ')}`);
  return { port, host: env.HOST || '127.0.0.1', workers, databaseUrl, migrationDatabaseUrl, logLevel, trustProxy: trust === 'true', jwtSecret, sms, corsOrigins, s3, billing: { licenseSeed, gateway, publicUrl, ...(gatewayName === 'manual' ? { manual: true } : {}) }, ai, divarApiKey: env.DIVAR_API_KEY?.trim() || undefined };
}

function isWebUrl(url: string, httpsOnly: boolean): boolean {
  if (!URL.canParse(url)) return false;
  const u = new URL(url);
  return (u.protocol === 'https:' || (!httpsOnly && u.protocol === 'http:')) && !u.username && !u.password && !u.search && !u.hash;
}

function isPostgresUrl(url: string): boolean {
  return /^postgres(ql)?:\/\/./.test(url);
}

export function readAi(env: NodeJS.ProcessEnv, production: boolean, problems: string[]): AiConfig | null {
  let ai: AiConfig | null = null;
  const aiProvider = env.AI_PROVIDER || 'openai';
  if (aiProvider !== 'openai' && aiProvider !== 'gemini') problems.push('AI_PROVIDER باید openai یا gemini باشد');
  else if (env.AI_API_KEY) {
    const gemini = aiProvider === 'gemini';
    const baseUrl = (env.AI_BASE_URL || (gemini ? 'https://generativelanguage.googleapis.com/v1beta' : 'https://api.openai.com/v1')).replace(/\/+$/, '');
    if (!isWebUrl(baseUrl, production)) problems.push(production ? 'AI_BASE_URL باید آدرس https:// باشد' : 'AI_BASE_URL باید آدرس http(s):// باشد');
    ai = gemini
      ? { provider: 'gemini', apiKey: env.AI_API_KEY, baseUrl, model: env.AI_MODEL || 'gemini-3.5-flash' }
      : { provider: 'openai', apiKey: env.AI_API_KEY, baseUrl, transcribeModel: env.AI_TRANSCRIBE_MODEL || 'gpt-4o-transcribe', extractModel: env.AI_EXTRACT_MODEL || 'gpt-4.1' };
  }
  const stt = env.STT_PROVIDER || 'ai';
  if (stt === 'avanegar') {
    const url = env.AVANEGAR_URL || AVANEGAR_ENDPOINT;
    if (!env.AVANEGAR_TOKEN) problems.push('STT_PROVIDER=avanegar به AVANEGAR_TOKEN نیاز دارد');
    else if (!isWebUrl(url, production)) problems.push('AVANEGAR_URL آدرس درستی نیست');
    else if (!ai) ai = { provider: 'avanegar', stt: { provider: 'avanegar', token: env.AVANEGAR_TOKEN, url } };
    // با جمینای: اول آوانگار (IP ایران)، اگر نشد جمینای (IP خارج).
    else if (ai.provider === 'gemini') ai = { provider: 'fallback', first: { provider: 'avanegar', stt: { provider: 'avanegar', token: env.AVANEGAR_TOKEN, url } }, then: ai };
    else if (ai.provider === 'openai') ai = { ...ai, stt: { provider: 'avanegar', token: env.AVANEGAR_TOKEN, url } };
  } else if (stt !== 'ai') problems.push('STT_PROVIDER باید ai یا avanegar باشد');

  return ai;
}
