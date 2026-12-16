import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

it('صدای میکروفون را با حساب دفتر و انتخاب آوانگار به سرور خود برنامه می‌فرستد', async () => {
  vi.stubEnv('EXPO_PUBLIC_KELID_API_URL', 'https://office.example');
  const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ transcript: 'صد متر', fields: { area: 100 } }));
  vi.stubGlobal('fetch', send);
  const { authApi } = await import('../src/auth/api');
  const result = await authApi.voiceFill('session', { form: 'listing', audio: 'sample', hints: [] });
  expect(result.fields.area).toBe(100);
  expect(send).toHaveBeenCalledOnce();
  const [url, init] = send.mock.calls[0]!;
  expect(url).toBe('https://office.example/ai/voice');
  expect(init?.headers).toEqual({ authorization: 'Bearer session', 'content-type': 'application/json' });
  expect(JSON.parse(String(init?.body))).toEqual({ form: 'listing', audio: 'sample', mime: 'audio/wav', hints: [], stt: 'avanegar' });
});
