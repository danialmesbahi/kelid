import { describe, expect, it, vi } from 'vitest';
import { hashPassword, verifyPassword } from './password';
import { normalizePhone } from './phone';
import { RateLimiter } from './rateLimit';
import { KavenegarSms, smsSender } from './sms';
import { deriveKey, otpCode, signAccess, verifyAccess } from './tokens';

describe('normalizePhone', () => {
  it.each([
    ['09121234567', '09121234567'],
    ['۰۹۱۲ ۱۲۳ ۴۵۶۷', '09121234567'],
    ['+98 912-123-4567', '09121234567'],
    ['00989121234567', '09121234567'],
    ['989121234567', '09121234567'],
    ['9121234567', '09121234567'],
  ])('%s → %s', (input, want) => expect(normalizePhone(input)).toBe(want));

  it.each(['', '0912123456', '091212345678', '02112345678', 'abc', '0912123456a'])('rejects %s', (input) => expect(normalizePhone(input)).toBeNull());
  it('rejects non-strings', () => expect(normalizePhone(42)).toBeNull());
});

describe('access tokens', () => {
  const key = deriveKey('x'.repeat(40), 'access');
  const claims = { sub: 'u', off: 'o', dev: 'd' };

  it('round-trips and expires', () => {
    const t = signAccess(key, claims, 60, 1_000_000);
    expect(verifyAccess(key, t, 1_000_000)).toEqual(claims);
    expect(verifyAccess(key, t, 1_000_000 + 61_000)).toBeNull();
  });

  it('rejects a wrong key, tampering and alg=none', () => {
    const t = signAccess(key, claims, 60);
    expect(verifyAccess(deriveKey('y'.repeat(40), 'access'), t)).toBeNull();
    const [h, b, s] = t.split('.');
    const forged = Buffer.from(JSON.stringify({ ...claims, sub: 'admin', exp: 9e9 })).toString('base64url');
    expect(verifyAccess(key, `${h}.${forged}.${s}`)).toBeNull();
    const none = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    expect(verifyAccess(key, `${none}.${b}.`)).toBeNull();
    expect(verifyAccess(key, `${t}.extra`)).toBeNull();
  });

  it('keeps separate keys per purpose', () => {
    expect(deriveKey('s'.repeat(40), 'access').equals(deriveKey('s'.repeat(40), 'otp'))).toBe(false);
  });
});

describe('otpCode', () => {
  it('is always six digits', () => {
    for (let i = 0; i < 200; i++) expect(otpCode()).toMatch(/^\d{6}$/);
  });
});

describe('RateLimiter', () => {
  it('blocks after max hits until the window resets', () => {
    const rl = new RateLimiter(2, 10_000);
    expect(rl.take('ip', 0)).toBeNull();
    expect(rl.take('ip', 1)).toBeNull();
    expect(rl.take('ip', 2)).toBe(10);
    expect(rl.take('other', 2)).toBeNull();
    expect(rl.take('ip', 10_001)).toBeNull();
  });

  it('gives each server process its share, so all processes together stay near the limit', () => {
    const rl = new RateLimiter(10, 10_000, 4);
    for (let i = 0; i < 3; i++) expect(rl.take('ip', i)).toBeNull();
    expect(rl.take('ip', 3)).toBe(10);
    // سقف کوچک‌تر از تعداد پروسه‌ها هم دست‌کم یک درخواست را راه می‌دهد.
    expect(new RateLimiter(2, 10_000, 8).take('ip', 0)).toBeNull();
  });
});

describe('FarazSms', () => {
  const config = { provider: 'faraz', apiKey: 'test-key', patternCode: 'patternID', lineNumber: '90008361' } as const;
  it('keeps the key in the header and the leading zero in the OTP', async () => {
    const send = vi.fn<typeof fetch>(async () => Response.json({ status: 'success', data: 875 }, { status: 201 }));
    await smsSender(config, send).sendOtp('09121234567', '012345');
    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = send.mock.calls[0]!;
    expect(url).toBe('https://api.iranpayamak.com/ws/v1/sms/pattern');
    expect(init).toMatchObject({
      method: 'POST',
      redirect: 'error',
      headers: { 'Api-Key': 'test-key', 'Content-Type': 'application/json', Accept: 'application/json' },
      signal: expect.any(AbortSignal),
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      code: 'patternID',
      recipient: '09121234567',
      attributes: { code: '012345' },
      line_number: '90008361',
      number_format: 'english',
    });
  });

  it.each([
    [401, 'test-key', 'faraz: HTTP 401'],
    [429, '012345', 'faraz: HTTP 429'],
    [200, '{"status":"error","messages":"test-key 012345"}', 'faraz: SMS not accepted'],
    [200, '<html>012345', 'faraz: SMS not accepted'],
    [200, '{}', 'faraz: SMS not accepted'],
  ] as const)('rejects failures without returning response text (HTTP %i)', async (status, body, message) => {
    const sender = smsSender(config, async () => new Response(body, { status }));
    await expect(sender.sendOtp('09121234567', '012345')).rejects.toMatchObject({ message });
  });

  it('redacts network errors and never retries a potentially sent code', async () => {
    const send = vi.fn<typeof fetch>().mockRejectedValue(new Error('test-key 012345'));
    await expect(smsSender(config, send).sendOtp('09121234567', '012345')).rejects.toMatchObject({ message: 'faraz: network error' });
    expect(send).toHaveBeenCalledTimes(1);
  });
});

it('does not simulate delivery when SMS is not configured', async () => {
  await expect(smsSender({ provider: 'disabled' }).sendOtp('09121234567', '012345')).rejects.toThrow('sms disabled');
});

describe('KavenegarSms', () => {
  it('rejects a provider error even on HTTP 200', async () => {
    const sender = new KavenegarSms('KEY', 'test', async () => Response.json({ return: { status: 401 } }));
    await expect(sender.sendOtp('09121234567', '012345')).rejects.toThrow('kavenegar: SMS not accepted');
  });
  it('calls verify/lookup with the template and never puts the key in errors', async () => {
    const fetchFn = vi.fn(async () => Response.json({ return: { status: 200 } }));
    await new KavenegarSms('KEY/1', 'kelid-otp', fetchFn as unknown as typeof fetch).sendOtp('09121234567', '012345');
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.kavenegar.com/v1/KEY%2F1/verify/lookup.json');
    expect(String(init.body)).toBe('receptor=09121234567&token=012345&template=kelid-otp');

    const failing = new KavenegarSms('SECRET', 't', (async () => new Response('', { status: 403 })) as unknown as typeof fetch);
    await expect(failing.sendOtp('09121234567', '1')).rejects.toThrow('kavenegar: HTTP 403');
    await failing.sendOtp('09121234567', '1').catch((e: Error) => expect(e.message).not.toContain('SECRET'));
  });
});

describe('passwords', () => {
  it('hashes with a random salt and verifies only the right password', async () => {
    const h1 = await hashPassword('رمز من ۱۲۳');
    const h2 = await hashPassword('رمز من ۱۲۳');
    expect(h1).toMatch(/^scrypt\$32768\$8\$1\$/);
    expect(h1).not.toBe(h2);
    expect(await verifyPassword('رمز من ۱۲۳', h1)).toBe(true);
    expect(await verifyPassword('رمز من ۱۲۴', h1)).toBe(false);
    expect(await verifyPassword('رمز من ۱۲۳', null)).toBe(false);
    expect(await verifyPassword('x', 'garbage')).toBe(false);
  });
});
