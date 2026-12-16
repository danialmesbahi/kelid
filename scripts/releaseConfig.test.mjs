import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import releaseConfig from './releaseConfig.cjs';

const key = randomBytes(32).toString('base64url');
const api = 'https://api.sample.ir';
const client = releaseConfig.client;
const web = { VITE_KELID_API_URL: api, VITE_KELID_LICENSE_KEY: key };

describe('ساخت نسخهٔ عملیاتی', () => {
  it.each([
    '',
    'demo',
    'http://api.sample.ir',
    'https://127.0.0.1',
    'https://api.localhost',
    'https://api.boomelk.example',
    'https://a.example.com',
    'https://host.ir/test',
    'https://name:pw@api.sample.ir',
    'https://a.ir?x=1',
  ])('rejects unsafe API %s', (url) => {
    expect(() => client('mobile', { EXPO_PUBLIC_KELID_API_URL: url })).toThrow();
    expect(() => client('admin', { VITE_ADMIN_API_URL: url })).toThrow();
    expect(() => client('web', { ...web, VITE_KELID_API_URL: url })).toThrow();
  });
  it('refuses preview switches and development license keys', () => {
    expect(() => client('web', { ...web, VITE_E2E_OTP: 'fixture' })).toThrow();
    expect(() => client('web', { ...web, VITE_KELID_LICENSE_KEY: 'I_UYFLmVD4B6Keak4m76BO-F2qZ6j6DYds_BPbqhstc' })).toThrow();
    expect(() => client('web', { ...web, VITE_KELID_LICENSE_KEY: '' })).toThrow();
    expect(() => client('mobile', { EXPO_PUBLIC_KELID_API_URL: api, EXPO_PUBLIC_KELID_OFFLINE_PREVIEW: '1' })).toThrow();
    expect(() => client('admin', { VITE_ADMIN_API_URL: api, NODE_ENV: 'development' })).toThrow();
  });
  it('requires matching public origins and accepts configured builds', () => {
    const site = { VITE_SITE_APP_URL: 'https://app.sample.ir', VITE_SITE_API_URL: api, VITE_SITE_URL: 'https://sample.ir' };
    expect(() => client('site', { ...site, VITE_SITE_API_URL: 'off' })).toThrow();
    expect(() => client('site', { ...site, VITE_SITE_APP_URL: 'http://localhost:5173' })).toThrow();
    expect(client('site', site)).toBe(site.VITE_SITE_URL);
    expect(client('web', web)).toBe(api);
    expect(client('admin', { VITE_ADMIN_API_URL: api })).toBe(api);
    expect(client('mobile', { EXPO_PUBLIC_KELID_API_URL: api })).toBe(api);
  });
});
