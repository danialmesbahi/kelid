import { it, expect, vi } from 'vitest';
import { allowed, handle } from './menu.mjs';
const ids = allowed({ TELEGRAM_OWNER_ID: '123', TELEGRAM_ADMIN_IDS: '456' });
const message = { text: '/start', from: { id: 123 }, chat: { id: 123, type: 'private' } };
const button = { id: 'callback', data: 'backup', from: { id: 456 }, message: { chat: { id: 456, type: 'private' }, from: { is_bot: true } } };
it('fails closed without a numeric owner or with malformed viewers', () => {
  for (const env of [{}, { TELEGRAM_OWNER_ID: '@user' }, { TELEGRAM_OWNER_ID: '123', TELEGRAM_ADMIN_IDS: '456,*' }]) expect(() => allowed(env)).toThrow();
});
it('does not reply to strangers, groups, forwarded commands or arbitrary callbacks', async () => {
  const api = vi.fn(),
    read = vi.fn();
  for (const update of [
    { message: { ...message, from: { id: 89 }, chat: { type: 'private', id: 89 } } },
    { message: { ...message, chat: { type: 'group', id: 123 } } },
    { message: { ...message, forward_origin: {} } },
    { callback_query: { ...button, from: { id: 123 } } },
    { callback_query: { ...button, data: 'sendDocument' } },
    { callback_query: { ...button, data: 'constructor' } },
  ])
    await handle(update, ids, api, read);
  expect(api).not.toHaveBeenCalled();
  expect(read).not.toHaveBeenCalled();
});
it('returns six buttons and provides only protected text to an allowed private chat', async () => {
  const api = vi.fn();
  await handle({ message }, ids, api);
  expect(api.mock.calls[0][1].reply_markup.inline_keyboard.flat()).toHaveLength(6);
  await handle({ callback_query: button }, ids, api, () => 'موفق');
  expect(api).toHaveBeenLastCalledWith('sendMessage', expect.objectContaining({ chat_id: 456, protect_content: true, text: 'موفق' }));
  await handle({ callback_query: button }, ids, api, () => {
    throw Error('expired');
  });
  expect(api.mock.calls.at(-1)[1].text).toContain('تازه');
});
