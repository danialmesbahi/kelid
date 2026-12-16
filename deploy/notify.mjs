import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { allowed } from './menu.mjs';

// این سرویس به کلید رمزگشایی و اتصال به پایگاه دسترسی ندارد.
export async function deliver(mode, env, data, send = fetch) {
  if (!['check', 'backup', 'report', 'failure', 'alarm', 'recovery'].includes(mode)) throw Error();
  const backup = mode === 'backup';
  if (mode !== 'check' && env[backup ? 'TELEGRAM_BACKUP_ENABLED' : 'TELEGRAM_REPORT_ENABLED'] !== '1') return false;
  const token = env.TELEGRAM_BOT_TOKEN,
    id = env.TELEGRAM_CHANNEL_ID;
  if (!/^\d{5,16}:[\w-]{25,100}$/.test(token ?? '') || !/^-100\d{6,16}$/.test(id ?? '') || env.CHANNEL_BACKUP_KEY || env.BACKUP_KEY || env.DATABASE_URL)
    throw Error();
  async function call(method, body) {
    if (method !== 'getWebhookInfo') body.set('chat_id', id);
    const response = await send('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'POST',
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(90000),
    });
    if (!response.ok) throw Error();
    const { ok, result } = await response.json();
    if (!ok || !result) throw Error();
    return result;
  }
  const chat = await call('getChat', new FormData());
  if (chat.type !== 'channel' || String(chat.id) !== id || chat.username || chat.active_usernames?.length) throw Error();
  // کانال باید فقط شامل ربات و ادمین‌های تأییدشده باشد. خطای بررسی، ارسال را متوقف می‌کند.
  const admins = allowed(env);
  const bot = Number(token.split(':')[0]);
  if (admins.has(bot)) throw Error();
  for (const user of [...admins, bot]) {
    const fields = new FormData();
    fields.set('user_id', String(user));
    const member = await call('getChatMember', fields);
    if (member.user?.id !== user || !['member', 'administrator', 'creator'].includes(member.status)) throw Error();
    if (user === bot ? !member.user.is_bot || member.status !== 'administrator' || !member.can_post_messages : member.user.is_bot) throw Error();
  }
  if ((await call('getChatMemberCount', new FormData())) !== admins.size + 1) throw Error();
  if (mode === 'check') {
    const webhook = await call('getWebhookInfo', new FormData());
    if (webhook.url !== '') throw Error();
    return true;
  }
  const form = new FormData();
  form.set('protect_content', 'true');
  if (backup) {
    // فقط خروجی رمزگذاری‌شدهٔ همین نوبت با جمع کنترلی معتبر
    const { bytes, stamp, hash } = data();
    const age = Date.now() - stamp;
    if (
      !Number.isFinite(age) ||
      age < 0 ||
      age > 3600000 ||
      bytes.length < 33 ||
      bytes.subarray(0, 4).toString() !== 'BMK1' ||
      bytes.length > 48_000_000 ||
      createHash('sha256').update(bytes).digest('hex') !== hash
    )
      throw Error();
    const date = new Date(stamp).toISOString().slice(0, 19).replaceAll(':', '-');
    form.set('document', new Blob([bytes], { type: 'application/octet-stream' }), 'boomelk-' + date + '.dump.enc');
    form.set('caption', 'نسخهٔ رمزگذاری‌شدهٔ پایگاه بوملک، بدون پیوست‌ها\nSHA-256 ' + hash);
    // امکان دریافت برای بازیابی در دستگاه ادمین لازم است.
    form.delete('protect_content');
  } else {
    form.set('text', mode === 'failure' ? 'بوملک — پشتیبان‌گیری ناموفق بود. وضعیت سرویس را بررسی کنید.' : data());
  }
  const result = await call(backup ? 'sendDocument' : 'sendMessage', form);
  if (String(result.chat?.id) !== id || !result.message_id) throw Error();
  return true;
}
function file(path, limit, maxAge) {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.size > limit || Date.now() - stat.mtimeMs > maxAge) throw Error();
  return { bytes: readFileSync(path), stamp: stat.mtimeMs };
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const mode = process.argv[2];
  try {
    const sent = await deliver(mode, process.env, () => {
      if (mode === 'backup')
        return {
          ...file('/var/lib/boomelk-channel/database.enc', 48_000_000, 3600000),
          hash: file('/var/lib/boomelk-channel/database.sha256', 64, 3600000).bytes.toString(),
        };
      return file('/var/lib/boomelk-status/status.txt', 4096, 900000).bytes.toString();
    });
    if (sent && mode === 'backup') writeFileSync('/var/lib/boomelk-sent/backup', String(Date.now()), { mode: 0o600 });
    console.log(mode === 'check' ? 'کانال و مجوزها تأیید شد. پیامی ارسال نشد.' : sent ? 'ارسال تأیید شد.' : 'ارسال خاموش است.');
  } catch {
    if (mode === 'check') {
      console.error('بررسی اولیهٔ ربات ناموفق بود. اتصال، وب‌هوک و دسترسی کانال را بررسی کنید.');
      process.exitCode = 1;
    } else {
      console.error('ارسال به کانال خصوصی انجام نشد. تنظیمات مقصد، تازگی و حجم فایل و وضعیت شبکه را بررسی کنید.');
      process.exitCode = 1;
    }
  }
}
