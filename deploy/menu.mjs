import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const views = {
  status: ['وضعیت کلی', null],
  services: ['سرویس‌ها', /^(لندینگ|پنل|API|صوت|اعتبار گواهی|آخرین ارتباط)/],
  cpu: ['پردازنده و رم', /^(پردازنده|حافظه)/],
  storage: ['دیسک و کش', /^(دیسک|فضای آزاد|کش ساخت|حجم ایمیج)/],
  backup: ['وضعیت بکاپ', /^(عمر بکاپ|عمر آخرین ارسال)/],
  release: ['نسخه و بازیابی', /^(نسخه|راه‌اندازی|کانتینر)/],
};
const options = Object.entries(views).map(([callback_data, [text]]) => ({ text, callback_data }));
const keyboard = { inline_keyboard: [options.slice(0, 2), options.slice(2, 4), options.slice(4)] };

export function allowed(env) {
  const ids = [env.TELEGRAM_OWNER_ID, ...(env.TELEGRAM_ADMIN_IDS ? env.TELEGRAM_ADMIN_IDS.split(',') : [])];
  if (ids.some((id) => !(/^[1-9]\d{0,15}$/.test(id ?? '') && Number.isSafeInteger(Number(id))))) throw Error();
  return new Set(ids.map(Number));
}

function report(key) {
  const { at, summary } = JSON.parse(readFileSync('/var/lib/boomelk-status/menu.json', 'utf8'));
  if (!Number.isInteger(at) || Date.now() / 1000 - at > 180 || at > Date.now() / 1000 + 5) throw Error();
  const [header, , ...values] = summary.split('\n');
  const [title, filter] = views[key];
  if (!filter) return summary;
  const lines = values.filter((line) => filter.test(line.replace(/^⚠ /, '')));
  return [header, title, ...(lines.length ? lines : ['هنوز اندازه‌گیری نشده است.'])].join('\n');
}

// مقصد پاسخ همیشه همان گفت‌وگوی خصوصی مجاز است. ربات فرمان سیستم یا درخواست فایل نمی‌پذیرد.
export async function handle(update, ids, api, read = report) {
  const callback = update.callback_query;
  const message = callback ? callback.message : update.message;
  const from = callback ? callback.from : message?.from;
  if (!from || from.is_bot || !ids.has(from.id) || message?.chat?.type !== 'private' || message.chat.id !== from.id || message.forward_origin) return;
  const key = callback?.data ?? '';
  if (callback) {
    if (!Object.hasOwn(views, key) || !callback.id || !message.from?.is_bot) return;
    await api('answerCallbackQuery', { callback_query_id: callback.id });
  } else if (!['/start', '/menu', '/status'].includes(message.text)) return;
  let text = 'پایش بوملک\nکدام بخش را ببینیم؟';
  if (callback || message.text === '/status') {
    try {
      text = read(key || 'status');
    } catch {
      text = 'گزارش تازه در دسترس نیست. وضعیت پایش را بررسی کنید.';
    }
  }
  await api('sendMessage', { chat_id: from.id, text, protect_content: true, reply_markup: keyboard });
}
async function run() {
  const env = process.env;
  if (env.TELEGRAM_MENU_ENABLED !== '1') return;
  const ids = allowed(env);
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!/^\d{5,16}:[\w-]{25,100}$/.test(token ?? '') || env.DATABASE_URL || env.CHANNEL_BACKUP_KEY || env.BACKUP_KEY) throw Error();
  async function api(method, body) {
    const response = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(45000),
    });
    if (!response.ok) throw Error();
    const data = await response.json();
    if (!data.ok) throw Error();
    return data.result;
  }
  const file = '/var/lib/boomelk-menu/offset-' + token.split(':')[0];
  let offset = existsSync(file) ? Number(readFileSync(file, 'utf8')) : 0;
  if (!Number.isSafeInteger(offset) || offset < 0) throw Error();
  let retry = 2;
  let lastPoll = 0;
  for (;;) {
    try {
      const updates = await api('getUpdates', { offset, timeout: 30, limit: 30, allowed_updates: ['message', 'callback_query'] });
      if (Date.now() - lastPoll >= 25000) {
        writeFileSync('/var/lib/boomelk-menu/connected', '', { mode: 0o600 });
        lastPoll = Date.now();
      }
      for (const update of updates) {
        if (!Number.isSafeInteger(update.update_id)) throw Error();
        offset = update.update_id + 1;
        writeFileSync(file + '.tmp', String(offset), { mode: 0o600 });
        renameSync(file + '.tmp', file);
        await handle(update, ids, api);
      }
      retry = 2;
    } catch {
      console.error('اتصال منوی بوملک ناموفق بود. تلاش دوباره انجام می‌شود.');
      await delay(retry * 1000);
      retry = Math.min(retry * 2, 120);
    }
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  run().catch(() => {
    console.error('تنظیمات منوی بوملک نامعتبر است.');
    process.exitCode = 1;
  });
