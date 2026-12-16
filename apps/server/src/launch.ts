import { createHash, randomBytes } from 'node:crypto';
import { ConfigError, loadConfig } from './config';
import { DEV_LICENSE_SEED, licenseKey, publicKeyOf } from './billing/license';

function endpoints(domain: string) {
  if (domain.length > 240 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain))
    throw new ConfigError('دامنهٔ اصلی را بدون پروتکل و مسیر وارد کنید.');
  return { site: 'https://' + domain, app: 'https://app.' + domain, admin: 'https://admin.' + domain, api: 'https://api.' + domain };
}

export function initialSettings(domain: string) {
  const { app, admin, api } = endpoints(domain);
  return [
    'NODE_ENV=production',
    'HOST=127.0.0.1',
    'PORT=3000',
    'WEB_CONCURRENCY=2',
    'BOOMELK_LOCAL_MAP=0',
    'TRUST_PROXY=true',
    'PUBLIC_URL=' + api,
    'CORS_ORIGINS=' + [app, admin, 'null'].join(','),
    'DATABASE_URL=postgres://kelid_app:' + randomBytes(32).toString('hex') + '@127.0.0.1:5432/kelid',
    'MIGRATION_DATABASE_URL=postgres://kelid_owner:' + randomBytes(32).toString('hex') + '@127.0.0.1:5432/kelid',
    'JWT_SECRET=' + randomBytes(48).toString('hex'),
    'LICENSE_PRIVATE_KEY=' + randomBytes(32).toString('base64url'),
    'SMS_PROVIDER=faraz',
    'FARAZ_API_KEY=',
    'FARAZ_PATTERN_CODE=',
    'FARAZ_LINE_NUMBER=90008361',
    'STT_PROVIDER=avanegar',
    'AVANEGAR_TOKEN=',
    'DIVAR_API_KEY=',
    'S3_ENDPOINT=',
    'S3_REGION=',
    'S3_BUCKET=',
    'S3_ACCESS_KEY_ID=',
    'S3_SECRET_ACCESS_KEY=',
    'PAYMENT_GATEWAY=manual',
    'ZARINPAL_MERCHANT_ID=',
    'ZARINPAL_SANDBOX=false',
    '',
  ].join('\n');
}

// تنظیمات سرور هرگز به محیط ساخت Vite راه پیدا نمی‌کنند.
export function launchSettings(env: NodeJS.ProcessEnv) {
  const config = loadConfig(env);
  const domain = config.billing.publicUrl.replace(/^https:\/\/api\./, '');
  const { app, api, admin } = endpoints(domain);
  const errors: string[] = [];
  if (env.NODE_ENV !== 'production' || !config.trustProxy || config.host !== '127.0.0.1' || config.port !== 3000)
    errors.push('تنظیمات NODE_ENV، TRUST_PROXY، HOST و PORT باید مطابق نمونهٔ استقرار باشند.');
  const origins = [app, admin, 'null'];
  if (config.billing.publicUrl !== api || config.corsOrigins.length !== origins.length || origins.some((url) => !config.corsOrigins.includes(url)))
    errors.push('PUBLIC_URL و CORS_ORIGINS با دامنه‌های برنامه و پنل هم‌خوانی ندارند.');
  const [runtime, owner] = [config.databaseUrl, config.migrationDatabaseUrl].map((raw) => {
    try {
      return new URL(raw);
    } catch {
      throw new ConfigError('آدرس دیتابیس معتبر نیست.');
    }
  });
  if (
    !runtime ||
    !owner ||
    runtime.host !== owner.host ||
    runtime.pathname !== owner.pathname ||
    runtime.pathname !== '/kelid' ||
    runtime.search ||
    owner.search ||
    runtime.username !== 'kelid_app' ||
    owner.username !== 'kelid_owner' ||
    !runtime.password ||
    !owner.password ||
    runtime.password === owner.password ||
    runtime.password === runtime.username ||
    owner.password === owner.username
  )
    errors.push('برای دیتابیس kelid دو نقش kelid_app و kelid_owner با رمزهای جداگانهٔ غیرتوسعه لازم است.');
  if (!config.s3 || !env.S3_REGION) errors.push('فضای فایل خصوصی و S3_REGION را کامل کنید.');
  if (!config.ai) errors.push('سرویس تبدیل صدا را فعال کنید.');
  if (!config.billing.manual && (config.billing.gateway?.provider !== 'zarinpal' || config.billing.gateway.sandbox))
    errors.push('مدیریت دستی اشتراک یا درگاه واقعی زرین‌پال را مشخص کنید.');
  if (errors.length) throw new ConfigError(errors.join('\n'));
  return publicSettings(domain, publicKeyOf(licenseKey(config.billing.licenseSeed)), env.BOOMELK_LOCAL_MAP);
}

// ساخت در CI فقط به نام دامنه و کلید عمومی نیاز دارد.
export function publicSettings(domain: string, publicKey: string, localMap = '0') {
  const { site, app, api } = endpoints(domain);
  if (!['0', '1'].includes(localMap)) throw new ConfigError('BOOMELK_LOCAL_MAP باید ۰ یا ۱ باشد.');
  const bytes = Buffer.from(publicKey, 'base64url');
  if (bytes.length !== 32 || bytes.toString('base64url') !== publicKey || bytes.every((b) => !b) || publicKey === publicKeyOf(licenseKey(DEV_LICENSE_SEED)))
    throw new ConfigError('کلید عمومی مجوز بوملک معتبر نیست.');
  return {
    domain,
    vite: {
      ...(localMap === '1' ? { VITE_MAP_TILES: app + '/maps/iran.json' } : {}),
      VITE_KELID_API_URL: api,
      VITE_KELID_LICENSE_KEY: publicKey,
      VITE_ADMIN_API_URL: api,
      VITE_SITE_URL: site,
      VITE_SITE_APP_URL: app,
      VITE_SITE_API_URL: api,
      EXPO_PUBLIC_KELID_API_URL: api,
    },
  };
}

export function nginxConfig(template: string, domain: string, web: string, admin: string) {
  endpoints(domain);
  function hashes(html: string) {
    const scripts = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), (m) => "'sha256-" + createHash('sha256').update(m[1]!).digest('base64') + "'");
    if (!scripts.length) throw new ConfigError('اسکریپت آغازین برای ساخت سیاست امنیتی پیدا نشد.');
    return scripts.join(' ');
  }
  return template.replaceAll('@DOMAIN@', domain).replaceAll('@WEB_HASH@', hashes(web)).replaceAll('@ADMIN_HASH@', hashes(admin));
}
