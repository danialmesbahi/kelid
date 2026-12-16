import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { describe, expect, it } from 'vitest';
import { initialSettings, launchSettings, nginxConfig } from './launch';
import { licenseKey, publicKeyOf } from './billing/license';

function settings(): NodeJS.ProcessEnv {
  return {
    ...parseEnv(initialSettings('boomelk.example')),
    FARAZ_API_KEY: 'sms-test-key',
    FARAZ_PATTERN_CODE: 'testPattern',
    AVANEGAR_TOKEN: 'speech-test',
    DIVAR_API_KEY: 'ad-test-key',
    S3_ENDPOINT: 'https://s3.example',
    S3_REGION: 'region',
    S3_BUCKET: 'my-test',
    S3_ACCESS_KEY_ID: 'access-test',
    S3_SECRET_ACCESS_KEY: 'storage-test',
    ZARINPAL_MERCHANT_ID: '12345678-1234-1234-1234-123456789012',
  };
}

describe('بستهٔ استقرار', () => {
  it('generates distinct database credentials and only passes public values to the clients', () => {
    const env = settings();
    const { domain, vite } = launchSettings(env);
    expect(domain).toBe('boomelk.example');
    expect(env.SMS_PROVIDER).toBe('faraz');
    expect(env.FARAZ_LINE_NUMBER).toBe('90008361');
    expect(env.JWT_SECRET).not.toBe(settings().JWT_SECRET);
    expect(new URL(env.DATABASE_URL!).password).not.toBe(new URL(env.MIGRATION_DATABASE_URL!).password);
    expect(vite.VITE_KELID_LICENSE_KEY).toBe(publicKeyOf(licenseKey(env.LICENSE_PRIVATE_KEY!)));
    expect(vite.EXPO_PUBLIC_KELID_API_URL).toBe('https://api.boomelk.example');
    for (const key of [
      'JWT_SECRET',
      'LICENSE_PRIVATE_KEY',
      'S3_SECRET_ACCESS_KEY',
      'AVANEGAR_TOKEN',
      'FARAZ_API_KEY',
      'FARAZ_PATTERN_CODE',
      'DIVAR_API_KEY',
      'ZARINPAL_MERCHANT_ID',
    ])
      expect(JSON.stringify(vite)).not.toContain(env[key]);
  });
  it('keeps existing Kavenegar launch configurations working without exposing the key', () => {
    const env = { ...settings(), SMS_PROVIDER: 'kavenegar', KAVENEGAR_API_KEY: 'old-key', KAVENEGAR_TEMPLATE: 'boomelklogin' };
    const { vite } = launchSettings({ ...env, FARAZ_API_KEY: '', FARAZ_PATTERN_CODE: '', FARAZ_LINE_NUMBER: '' });
    expect(JSON.stringify(vite)).not.toContain(env.KAVENEGAR_API_KEY);
  });
  it.each(['app', 'https://bad.net', 'evil.net/path', '*.ir', '-bad.org', 'evil.net\nHOST=localhost', '1.2.3.4'])('rejects invalid domain %s', (domain) => {
    expect(() => initialSettings(domain)).toThrow();
  });
  it.each([
    { NODE_ENV: 'development' },
    { HOST: '0.0.0.0' },
    { TRUST_PROXY: 'false' },
    { PORT: '4000' },
    { CORS_ORIGINS: 'null' },
    { S3_REGION: '' },
    { ZARINPAL_SANDBOX: 'true' },
    { STT_PROVIDER: 'ai' },
    { MIGRATION_DATABASE_URL: '' },
  ])('rejects unsafe or incomplete settings %j', (override) => {
    expect(() => launchSettings({ ...settings(), ...override })).toThrow();
  });
  it('builds CSP from the current bundles and keeps the higher upload limit specific to videos', () => {
    const template = readFileSync(new URL('../../../deploy/nginx.conf.template', import.meta.url), 'utf8');
    const conf = nginxConfig(template, 'test.example', '<script>abc</script>', '<script>xyz</script>');
    expect(conf).toContain("'sha256-ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0='");
    expect(conf).not.toMatch(/@[A-Z_]+@/);
    expect(conf).toContain('X-Forwarded-For $remote_addr');
    expect(conf).toMatch(/location \^~ \/sync\/videos\/ \{\s*client_max_body_size 42m/);
    expect(conf).toContain('client_max_body_size 8m');
    expect(() => nginxConfig(template, 'test.example', '', '<script>x</script>')).toThrow();
  });
});
