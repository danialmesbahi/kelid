import { describe, expect, it } from 'vitest';
import { buildApp } from './app';
import { BusyError, type Queryable } from './db';

const okDb = { query: async () => ({ rows: [] }) } as unknown as Queryable;
const downDb = { query: async () => Promise.reject(new Error('connect ECONNREFUSED')) } as unknown as Queryable;

describe('server app', () => {
  it('stays live while readiness blocks traffic on database failure', async () => {
    const app = buildApp({ db: downDb, logLevel: 'silent' });
    expect((await app.inject('/live')).statusCode).toBe(200);
    expect((await app.inject('/health')).statusCode).toBe(503);
    await app.close();
  });

  it('reports health and sends security headers', async () => {
    const app = buildApp({ db: okDb, logLevel: 'silent' });
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    await app.close();
  });

  it('behind a proxy, takes the address the proxy saw, not one the client wrote', async () => {
    const app = buildApp({ db: okDb, logLevel: 'silent', trustProxy: true });
    app.get('/ip', async (req) => req.ip);
    const res = await app.inject({ url: '/ip', remoteAddress: '127.0.0.1', headers: { 'x-forwarded-for': '6.6.6.6, 203.0.113.9' } });
    expect(res.body).toBe('203.0.113.9');
    await app.close();
  });

  it('returns 503 without leaking the database error', async () => {
    const app = buildApp({ db: downDb, logLevel: 'silent' });
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(503);
    expect(res.body).not.toContain('ECONNREFUSED');
    await app.close();
  });

  it('answers busy with a retry time when the server is overloaded', async () => {
    const app = buildApp({ db: okDb, logLevel: 'silent' });
    app.get('/pool', async () => {
      throw new Error('timeout exceeded when trying to connect');
    });
    app.get('/scrypt', async () => {
      throw new BusyError();
    });
    for (const url of ['/pool', '/scrypt']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(503);
      expect(res.headers['retry-after']).toBe('5');
      expect(res.json()).toEqual({ error: 'busy', retryAfter: 5 });
    }
    await app.close();
  });

  it('hides internal error details', async () => {
    const app = buildApp({ db: okDb, logLevel: 'silent' });
    app.get('/boom', async () => {
      throw new Error('relation "secret_table" does not exist');
    });
    const res = await app.inject({ method: 'GET', url: '/boom' });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: 'internal' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    await app.close();
  });

  it('answers unknown routes with 404 JSON', async () => {
    const app = buildApp({ db: okDb, logLevel: 'silent' });
    const res = await app.inject({ method: 'GET', url: '/nope' });
    expect(res.statusCode).toBe(404);
    await app.close();
  });

  it('answers CORS preflight only for listed origins', async () => {
    const app = buildApp({ db: okDb, logLevel: 'silent', corsOrigins: ['https://app.boomelk.example'] });
    const ok = await app.inject({ method: 'OPTIONS', url: '/auth/otp', headers: { origin: 'https://app.boomelk.example', 'access-control-request-method': 'POST' } });
    expect(ok.statusCode).toBe(204);
    expect(ok.headers['access-control-allow-origin']).toBe('https://app.boomelk.example');
    expect(ok.headers['access-control-allow-headers']).toContain('authorization');
    const video = await app.inject({
      method: 'OPTIONS',
      url: '/sync/videos/example',
      headers: { origin: 'https://app.boomelk.example', 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type,x-thumb-length,x-video-mime' },
    });
    expect(video.statusCode).toBe(204);
    expect(video.headers['access-control-allow-headers']).toContain('x-thumb-length');
    expect(video.headers['access-control-allow-headers']).toContain('x-video-mime');
    const evil = await app.inject({ method: 'GET', url: '/health', headers: { origin: 'https://evil.example' } });
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
    await app.close();
  });
});
