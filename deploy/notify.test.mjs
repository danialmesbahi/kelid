import { createHash, randomBytes } from 'node:crypto';
import { it, expect, vi } from 'vitest';
import { deliver } from './notify.mjs';
const id = -1001234567890;
const env = {
  TELEGRAM_OWNER_ID: '123',
  TELEGRAM_ADMIN_IDS: '456',
  TELEGRAM_BACKUP_ENABLED: '1',
  TELEGRAM_CHANNEL_ID: String(id),
  TELEGRAM_BOT_TOKEN: '123456789:' + randomBytes(32).toString('hex'),
};
const make = () => {
  const bytes = Buffer.concat([Buffer.from('BMK1'), randomBytes(96)]);
  return { bytes, hash: createHash('sha256').update(bytes).digest('hex'), stamp: Date.now() };
};
const api = (chat = { id, type: 'channel' }, count = 3) =>
  vi.fn(async (url, req) => {
    expect(req.redirect).toBe('error');
    if (url.endsWith('getWebhookInfo')) return Response.json({ ok: true, result: { url: '' } });
    expect(req.body.get('chat_id')).toBe(String(id));
    if (url.endsWith('getChatMemberCount')) return Response.json({ ok: true, result: count });
    if (url.endsWith('getChatMember')) {
      const user = Number(req.body.get('user_id'));
      return Response.json({ ok: true, result: { status: 'administrator', can_post_messages: true, user: { id: user, is_bot: user === 123456789 } } });
    }
    return Response.json({ ok: true, result: url.endsWith('getChat') ? chat : { message_id: 1, chat } });
  });
it('does not contact Telegram by default, even with credentials', async () => {
  const send = api();
  expect(await deliver('report', env, null, send)).toBe(false);
  expect(await deliver('backup', {}, null, send)).toBe(false);
  expect(send).not.toHaveBeenCalled();
});
it('blocks public or different destinations, cleartext, old and corrupted archives', async () => {
  for (const dest of [
    { id, type: 'channel', username: 'public' },
    { id, type: 'group' },
    { id: 12, type: 'channel' },
  ]) {
    const send = api(dest);
    await expect(deliver('backup', env, make, send)).rejects.toThrow();
    expect(send).toHaveBeenCalledTimes(1);
  }
  for (const change of [{ bytes: Buffer.alloc(64) }, { hash: 'invalid' }, { stamp: Date.now() - 86400000 }]) {
    const send = api();
    await expect(deliver('backup', env, () => ({ ...make(), ...change }), send)).rejects.toThrow();
    expect(send.mock.calls.some(([url]) => url.endsWith('sendDocument'))).toBe(false);
  }
  const extra = api(undefined, 4);
  await expect(deliver('backup', env, make, extra)).rejects.toThrow();
  expect(extra.mock.calls.some(([url]) => url.endsWith('sendDocument'))).toBe(false);
});
it('separates the encrypted document and text-only reports', async () => {
  const send = api();
  expect(await deliver('backup', env, make, send)).toBe(true);
  expect(send.mock.calls.at(-1)[1].body.get('document').name).toMatch(/\.dump\.enc$/);
  expect(await deliver('report', { ...env, TELEGRAM_REPORT_ENABLED: '1' }, () => 'سلامت', send)).toBe(true);
  expect(send.mock.calls.at(-1)[1].body.has('document')).toBe(false);
});

it('checks the channel and webhook without sending anything', async () => {
  const send = api();
  expect(await deliver('check', env, null, send)).toBe(true);
  expect(send.mock.calls.every(([url]) => url.split('/').at(-1).startsWith('get'))).toBe(true);
});
