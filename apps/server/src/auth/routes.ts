import { randomUUID, type KeyObject } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { TRIAL_DAYS, TRIAL_PLAN } from '@kelid/core/plans';
import { transaction as tx, withOffice, type Db, type Pool } from '../db';
import { hashPassword, passwordOk, verifyPassword, PASSWORD_MAX } from './password';
import { normalizePhone } from './phone';
import { RateLimiter } from './rateLimit';
import { lockTeam, pendingInvite, placeUser, seatsLeft, teamRoutes, type InviteInfo, type Role } from './team';
import type { SmsSender } from './sms';
import { kickDevice } from '../sync/live';
import { licenseOf, readSubscription, requireActive } from '../billing/subscription';
import { deriveKey, otpCode, otpHash, randomToken, safeEqual, sha256, signAccess, verifyAccess, type AccessClaims } from './tokens';

export const ACCESS_TTL = 15 * 60;
const OTP_TTL = 120; // ثانیه
const RESEND_AFTER = 60;
const MAX_ATTEMPTS = 5; // برای هر کد؛ بعدش کد باطل است
const MAX_SENDS_PER_HOUR = 5; // برای هر شماره
const SIGNUP_TTL = 15 * 60;
const REFRESH_IDLE_DAYS = 180; // دستگاهی که این‌قدر سر نزده دوباره کد می‌خواهد
const REUSE_GRACE = 60; // ثانیه؛ تکرار درخواست تمدیدی که پاسخش در راه گم شده
const MAX_PASSWORD_FAILS = 5; // برای هر شماره؛ بعدش قفل موقت
const LOCK_MINUTES = 15;
const RESET_WINDOW = 10 * 60; // ثانیه بعد از ورود با کد که بدون رمز قبلی می‌شود رمز تازه گذاشت
const DEVICE_TICKET_TTL = 10 * 60; // ثانیه برای انتخاب دستگاهی که بیرون برود

export interface AuthOptions {
  pool: Pool;
  sms: SmsSender;
  jwtSecret: string;
  /** امضای مجوز اشتراک که با هر ورود و تمدید به دستگاه می‌رسد؛ بی آن (تست‌های قدیمی) مجوزی فرستاده نمی‌شود. */
  licenseKey?: KeyObject;
}

export type { InviteInfo, Role };

/**
 * دفتر به سقف دستگاه (تعداد نفرات اشتراک) رسیده: با ticket یکی از این دستگاه‌ها بیرون می‌رود و ورود ادامه پیدا می‌کند
 * (POST /auth/devices/replace). locked: دستگاه مدیر را فقط خود او یا مدیر دیگری بیرون می‌کند.
 */
export interface DeviceLimit {
  error: 'device_limit';
  ticket: string;
  seats: number;
  devices: Array<{ id: string; name: string; owner: string; mine: boolean; locked: boolean; createdAt: string; lastSeenAt: string }>;
}

export interface Session {
  accessToken: string;
  accessExpiresIn: number;
  refreshToken: string;
  deviceId: string;
  /** seeOwnerPhones همان اجازهٔ مؤثر است: مدیر همیشه می‌بیند. */
  user: { id: string; name: string; phone: string; hasPassword: boolean; role: Role; seeOwnerPhones: boolean };
  /** city: شهر دفتر برای پیشنهاد محله و خیابان؛ خالی یعنی هنوز انتخاب نشده. rentRate: نرخ تبدیل رهن و اجاره، null یعنی پیش‌فرض. */
  office: { id: string; name: string; city: string; rentRate: number | null };
  /** دعوت دفتر دیگری برای این شماره، اگر باشد. */
  invite: InviteInfo | null;
  /** مجوز امضاشدهٔ اشتراک دفتر (billing/license.ts). */
  license?: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: AccessClaims | null;
    /** نقش و اجازهٔ همین لحظهٔ کاربر از دیتابیس، نه از توکن؛ تغییر نقش بی‌درنگ اثر دارد. */
    member: { role: Role; ownerPhones: boolean } | null;
  }
}

const deviceName = { type: 'string', minLength: 1, maxLength: 100 } as const;
const password = { type: 'string', maxLength: PASSWORD_MAX } as const;
// دو بلیت معتبر برای یک شماره نباید دو دفتر بسازند یا حساب یکدیگر را باز کنند.
async function signupUser(db: Db, phone: string) {
  await db.query("select pg_advisory_xact_lock(hashtext('kelid:signup'), hashtext($1))", [phone]);
  const { rows } = await db.query<{ id: string; removed: boolean }>('select id, removed_at is not null as removed from users where phone = $1', [phone]);
  return rows[0];
}

const bodySchema = (props: Record<string, object>, required: string[]) => ({ body: { type: 'object', additionalProperties: false, required, properties: props } });

type Progress = { name: string; officeName: string; city: string; step: 'details' | 'trial' | 'join' };
type SignupTicket = { phone: string; via_otp: boolean };
const signupFields = { name: { type: 'string', maxLength: 100 }, officeName: { type: 'string', maxLength: 200 }, city: { type: 'string', maxLength: 60 } };

async function issueSignup(db: Db, phone: string, viaOtp: boolean) {
  const ticket = randomToken();
  await db.query('insert into signup_tickets (hash, phone, expires_at, via_otp) values ($1, $2, now() + make_interval(secs => $3), $4)', [sha256(ticket), phone, SIGNUP_TTL, viaOtp]);
  await db.query('delete from signup_tickets where expires_at < now()');
  const { rows } = await db.query<Progress>('select name, office_name as "officeName", city, step from pending_signups where phone=$1', [phone]);
  return { signupToken: ticket, invite: await pendingInvite(db, phone, null), registration: rows[0] };
}

async function registrationHash(db: Db, ticket: SignupTicket, supplied: string | null) {
  const { rows } = await db.query<{ password_hash: string }>('select password_hash from pending_signups where phone=$1 for update', [ticket.phone]);
  // Legacy clients still supply a password on completion. A password login
  // may only finish a verified account, never create a new one from scratch.
  return rows[0]?.password_hash ?? (ticket.via_otp ? supplied : null);
}

/** درخواست بدون توکن معتبر یا از دستگاهِ بیرون‌شده، 401 می‌گیرد. req.auth در app.ts تعریف شده است. */
export function authGuard(pool: Pool, jwtSecret: string) {
  const accessKey = deriveKey(jwtSecret, 'access');
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const h = req.headers.authorization;
    const claims = h?.startsWith('Bearer ') ? verifyAccess(accessKey, h.slice(7)) : null;
    if (!claims) return reply.status(401).send({ error: 'unauthorized' });
    // دستگاهی که از فهرست حذف شد، کسی که از دفتر برداشته شد یا به دفتر دیگری رفت، همان لحظه بیرون می‌افتد، نه بعد از پایان عمر توکن.
    const { rows } = await withOffice(pool, claims.off, (db) => db.query<{ role: Role; phones: boolean }>(
      `select u.role, (u.role = 'manager' or u.see_owner_phones) as phones from devices d join users u on u.id = d.user_id
        where d.id = $1 and d.user_id = $2 and d.revoked_at is null and u.removed_at is null and u.office_id = $3
          and exists (select 1 from offices o where o.id = u.office_id and (not kelid_free(o) or u.id = kelid_free_manager(o.id)))`,
      [claims.dev, claims.sub, claims.off],
    ));
    const m = rows[0];
    if (!m) return reply.status(401).send({ error: 'unauthorized' });
    req.auth = claims;
    req.member = { role: m.role, ownerPhones: m.phones };
  };
}

export async function authRoutes(app: FastifyInstance, { pool, sms, jwtSecret, licenseKey }: AuthOptions) {
  const accessKey = deriveKey(jwtSecret, 'access');
  const otpKey = deriveKey(jwtSecret, 'otp');
  const otpByIp = new RateLimiter(10, 10 * 60_000);
  const verifyByIp = new RateLimiter(30, 10 * 60_000);
  const loginByIp = new RateLimiter(20, 10 * 60_000);

  const limited = (reply: FastifyReply, retryAfter: number) =>
    reply.status(429).header('retry-after', String(retryAfter)).send({ error: 'too_many', retryAfter });

  const requireAuth = authGuard(pool, jwtSecret);

  app.post('/auth/otp', { schema: bodySchema({ phone: { type: 'string', maxLength: 30 }, intent: { const: 'signup' } }, ['phone']) }, async (req, reply) => {
    const body = req.body as { phone: string; intent?: 'signup' };
    const phone = normalizePhone(body.phone);
    if (!phone) return reply.status(400).send({ error: 'bad_phone' });
    const ipWait = otpByIp.take(req.ip);
    if (ipWait) return limited(reply, ipWait);

    const reservation = await tx(pool, async (db) => {
      // Only explicit signup can report a conflict. Count it against the IP
      // limit, but never replace a pending login code or consume an SMS slot.
      // برای اولین درخواست هنوز ردیفی نیست که FOR UPDATE بتواند قفل کند.
      await db.query("select pg_advisory_xact_lock(hashtext('kelid:otp'), hashtext($1))", [phone]);
      if (body.intent === 'signup') {
        const conflict = await db.query(
          'select 1 from users where phone=$1 and removed_at is null union all select 1 from pending_signups where phone=$1', [phone],
        );
        if (conflict.rowCount) return null;
      }
      const { rows } = await db.query<{ resend: number; window_left: number; sent_count: number }>(
        `select greatest(0, ceil(extract(epoch from last_sent_at + make_interval(secs => $2) - now())))::int as resend,
                greatest(0, ceil(extract(epoch from window_start + interval '1 hour' - now())))::int as window_left,
                sent_count
           from otp_codes where phone = $1 for update`,
        [phone, RESEND_AFTER],
      );
      const r = rows[0];
      if (r && r.resend > 0) return r.resend;
      if (r && r.window_left > 0 && r.sent_count >= MAX_SENDS_PER_HOUR) return r.window_left;
      const reserved = await db.query<{ stamp: string }>(
        `insert into otp_codes (phone, code_hash, expires_at, attempts, sent_count, window_start, last_sent_at)
         values ($1, null, now() + make_interval(secs => $2), 0, 1, now(), now())
         on conflict (phone) do update set
           code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, last_sent_at = now(),
           sent_count = case when otp_codes.window_start > now() - interval '1 hour' then otp_codes.sent_count + 1 else 1 end,
           window_start = case when otp_codes.window_start > now() - interval '1 hour' then otp_codes.window_start else now() end
         returning last_sent_at::text as stamp`,
        [phone, OTP_TTL],
      );
      return reserved.rows[0]!.stamp;
    });
    if (reservation === null) return reply.status(409).send({ error: 'account_exists' });
    if (typeof reservation === 'number') return limited(reply, reservation);

    const code = otpCode();
    try {
      await sms.sendOtp(phone, code);
    } catch {
      req.log.error('sms send failed');
      // خطای درخواست قبلی نباید ارسال تازه را باطل کند.
      await pool.query(
        'update otp_codes set last_sent_at = now() - make_interval(secs => $2) where phone = $1 and last_sent_at = $3::timestamptz',
        [phone, RESEND_AFTER, reservation],
      );
      return reply.status(503).send({ error: 'sms_failed' });
    }
    // فقط پس از پذیرش پیامک، هش همان درخواست قابل بررسی می‌شود.
    const issued = await pool.query(
      'update otp_codes set code_hash = $2, expires_at = now() + make_interval(secs => $3) where phone = $1 and last_sent_at = $4::timestamptz',
      [phone, otpHash(otpKey, phone, code), OTP_TTL, reservation],
    );
    if (!issued.rowCount) return reply.status(503).send({ error: 'sms_failed' });
    return { retryAfter: RESEND_AFTER, expiresIn: OTP_TTL };
  });

  app.post(
    '/auth/verify',
    { schema: bodySchema({ phone: { type: 'string', maxLength: 30 }, code: { type: 'string', maxLength: 12 }, deviceName, intent: { const: 'signup' }, password }, ['phone', 'code', 'deviceName']) },
    async (req, reply) => {
      const body = req.body as { phone: string; code: string; deviceName: string; intent?: 'signup'; password?: string };
      if (body.password !== undefined && (body.intent !== 'signup' || !passwordOk(body.password))) return reply.status(400).send({ error: 'bad_password' });
      const phone = normalizePhone(body.phone);
      const code = toAsciiDigits(body.code);
      if (!phone || !/^\d{6}$/.test(code)) return reply.status(400).send({ error: 'bad_code' });
      const ipWait = verifyByIp.take(req.ip);
      if (ipWait) return limited(reply, ipWait);

      const result = await tx(pool, async (db) => {
        const { rows } = await db.query<{ code_hash: Buffer | null; attempts: number; live: boolean }>(
          'select code_hash, attempts, expires_at > now() as live from otp_codes where phone = $1 for update',
          [phone],
        );
        const r = rows[0];
        if (!r || !r.code_hash || !r.live || r.attempts >= MAX_ATTEMPTS) return { error: 'expired' as const };
        if (!safeEqual(otpHash(otpKey, phone, code), r.code_hash)) {
          const attempts = r.attempts + 1;
          // کد پنجم اشتباه = کد باطل؛ حدس زدن یک‌میلیونی عملاً ناممکن می‌شود.
          await db.query(`update otp_codes set attempts = $2${attempts >= MAX_ATTEMPTS ? ', code_hash = null' : ''} where phone = $1`, [phone, attempts]);
          return { error: 'wrong' as const, attemptsLeft: MAX_ATTEMPTS - attempts };
        }
        await db.query('update otp_codes set code_hash = null where phone = $1', [phone]);

        const user = await db.query<{ id: string; office_id: string }>('select id, office_id from users where phone = $1 and removed_at is null', [phone]);
        const u = user.rows[0];
        // ممکن است شماره پس از ارسال کد ثبت شده باشد. برای ثبت‌نام نشست ورود نساز.
        if (u && body.intent === 'signup') return { existing: true as const };
        if (u) return { session: await startSession(db, u.id, u.office_id, body.deviceName, true) };
        if (body.password !== undefined) {
          const old = await signupUser(db, phone);
          if (old && !old.removed) return { existing: true as const };
          const inserted = await db.query(
            `insert into pending_signups(phone,password_hash,step)
             values($1,$2,case when exists(select 1 from invites where phone=$1) then 'join' else 'details' end)
             on conflict (phone) do nothing`, [phone, await hashPassword(body.password)],
          );
          if (!inserted.rowCount) return { existing: true as const };
        }
        return issueSignup(db, phone, true);
      });
      if ('error' in result) return reply.status(400).send(result);
      return 'session' in result && result.session ? sendSession(reply, result.session) : result;
    },
  );

  app.post('/auth/signup/progress', {
    schema: bodySchema({ signupToken: { type: 'string', maxLength: 100 }, ...signupFields, step: { enum: ['details', 'trial', 'join'] }, password },
      ['signupToken', 'name', 'officeName', 'city', 'step']),
  }, async (req, reply) => {
    const b = req.body as Progress & { signupToken: string; password?: string };
    if (b.step === 'trial' && (!b.name.trim() || !b.officeName.trim() || !b.city.trim())) return reply.status(400).send({ error: 'bad_name' });
    if (b.password !== undefined && !passwordOk(b.password)) return reply.status(400).send({ error: 'bad_password' });
    const saved = await tx(pool, async db => {
      const proof = await db.query<SignupTicket>('select phone,via_otp from signup_tickets where hash=$1 and expires_at>now() for update', [sha256(b.signupToken)]);
      const ticket = proof.rows[0];
      if (!ticket) return false;
      const { phone } = ticket;
      const old = await signupUser(db, phone);
      if (old && !old.removed) return false;
      // A new user may have verified a phone on the login screen first.
      if (b.password !== undefined) {
        if (!ticket.via_otp) return false;
        await db.query('insert into pending_signups(phone,password_hash) values($1,$2) on conflict (phone) do nothing', [phone, await hashPassword(b.password)]);
      }
      const result = await db.query('update pending_signups set name=$2,office_name=$3,city=$4,step=$5,updated_at=now() where phone=$1',
        [phone, b.name, b.officeName, b.city, b.step]);
      return !!result.rowCount;
    });
    return saved ? reply.code(204).send() : reply.status(400).send({ error: 'expired' });
  });

  app.post(
    '/auth/signup',
    {
      schema: bodySchema(
        { signupToken: { type: 'string', maxLength: 100 }, ...signupFields, plan: { type: 'string', maxLength: 20 }, deviceName, password },
        ['signupToken', 'name', 'officeName', 'deviceName'],
      ),
    },
    async (req, reply) => {
      const body = req.body as { signupToken: string; name: string; officeName: string; city?: string; plan?: string; deviceName: string; password?: string };
      const name = body.name.trim();
      const officeName = body.officeName.trim();
      if (!name || !officeName) return reply.status(400).send({ error: 'bad_name' });
      if (body.password !== undefined && !passwordOk(body.password)) return reply.status(400).send({ error: 'bad_password' });
      const supplied = body.password ? await hashPassword(body.password) : null;
      const session = await tx(pool, async (db) => {
        const t = await db.query<SignupTicket>('select phone,via_otp from signup_tickets where hash = $1 and expires_at > now() for update', [sha256(body.signupToken)]);
        const ticket = t.rows[0];
        if (!ticket) return null;
        const { phone } = ticket;
        const old = await signupUser(db, phone);
        if (old && !old.removed) {
          await db.query('delete from signup_tickets where hash=$1', [sha256(body.signupToken)]);
          return { error: 'account_exists' as const };
        }
        // Legacy signups could omit the city. The new office form requires it.
        if (!body.city?.trim() && (await db.query('select 1 from pending_signups where phone=$1', [phone])).rowCount) {
          return { error: 'bad_name' as const };
        }
        const hash = await registrationHash(db, ticket, supplied);
        if (!hash) return null;
        await db.query('delete from signup_tickets where hash=$1', [sha256(body.signupToken)]);
        const officeId = randomUUID();
        await db.query("select set_config('kelid.office_id', $1, true)", [officeId]);
        // مثل فرم ثبت‌نام، فقط از پلن‌های در دسترس انتخاب می‌کنیم؛ ظرفیت پیش‌فرض هم ممکن است عوض شده باشد.
        const picked = (await db.query<{ id: string; seats: number }>(
          `select id, seats from plans where not hidden and deleted_at is null and id <> 'free'
             order by case when id = $1 then 0 when id = $2 then 1 else 2 end, sort, created_at, id limit 1`,
          [body.plan, TRIAL_PLAN],
        )).rows[0];
        if (!picked) throw new Error('پلن فعالی برای ثبت‌نام وجود ندارد');
        await db.query(
          `insert into offices (id, name, city, plan, seats, expires_at)
             values ($1, $2, $3, $4, $5, now() + $6 * interval '24 hours')`,
          [officeId, officeName, body.city?.trim() || null, picked.id, picked.seats, TRIAL_DAYS],
        );
        const userId = await placeUser(db, old?.id ?? null, { officeId, phone, name, hash, role: 'manager', seeOwnerPhones: true });
        // دفتر خودش را ساخت: دعوت‌های دیگر یعنی «نه، ممنون».
        await db.query('delete from invites where phone = $1', [phone]);
        await db.query('delete from pending_signups where phone=$1', [phone]);
        return startSession(db, userId, officeId, body.deviceName, ticket.via_otp);
      });
      if (!session) return reply.status(400).send({ error: 'expired' });
      if ('error' in session) return reply.status(session.error === 'account_exists' ? 409 : 400).send(session);
      return sendSession(reply, session);
    },
  );

  app.post('/auth/login', { schema: bodySchema({ phone: { type: 'string', maxLength: 30 }, password, deviceName, resumeSignup: { type: 'boolean' } }, ['phone', 'password', 'deviceName']) }, async (req, reply) => {
    const body = req.body as { phone: string; password: string; deviceName: string; resumeSignup?: boolean };
    const phone = normalizePhone(body.phone);
    if (!phone) return reply.status(400).send({ error: 'bad_phone' });
    const ipWait = loginByIp.take(req.ip);
    if (ipWait) return limited(reply, ipWait);

    const { rows } = await pool.query<{ id: string; office_id: string; password_hash: string | null; locked: number }>(
      `select id, office_id, password_hash, greatest(0, ceil(extract(epoch from locked_until - now())))::int as locked from users where phone = $1 and removed_at is null`,
      [phone],
    );
    const u = rows[0];
    if (!u && body.resumeSignup) {
      const pending = (await pool.query<{ password_hash: string; locked: number }>(
        'select password_hash, greatest(0, ceil(extract(epoch from locked_until - now())))::int as locked from pending_signups where phone=$1', [phone],
      )).rows[0];
      if (pending) {
        if (pending.locked > 0) return limited(reply, pending.locked);
        if (!await verifyPassword(body.password, pending.password_hash)) {
          await pool.query(
            `update pending_signups set failed_logins = case when failed_logins + 1 >= $2 then 0 else failed_logins + 1 end,
             locked_until = case when failed_logins + 1 >= $2 then now() + make_interval(mins => $3) else locked_until end
             where phone=$1 and password_hash=$4`, [phone, MAX_PASSWORD_FAILS, LOCK_MINUTES, pending.password_hash],
          );
          return reply.status(400).send({ error: 'wrong' });
        }
        const result = await tx(pool, async db => {
          const old = await signupUser(db, phone);
          if (old && !old.removed) return null;
          const reset = await db.query('update pending_signups set failed_logins=0,locked_until=null where phone=$1 and password_hash=$2', [phone, pending.password_hash]);
          return reset.rowCount ? issueSignup(db, phone, false) : null;
        });
        return result ?? reply.status(400).send({ error: 'wrong' });
      }
    }
    if (u && u.locked > 0) return limited(reply, u.locked);
    // شمارهٔ بی‌حساب و رمز اشتباه یک جواب دارند تا نشود فهمید چه کسی کاربر بوملک است.
    const ok = await verifyPassword(body.password, u?.password_hash ?? null);
    if (!u || !ok) {
      if (u) {
        await pool.query(
          `update users set failed_logins = case when failed_logins + 1 >= $2 then 0 else failed_logins + 1 end,
                            locked_until = case when failed_logins + 1 >= $2 then now() + make_interval(mins => $3) else locked_until end
            where id = $1`,
          [u.id, MAX_PASSWORD_FAILS, LOCK_MINUTES],
        );
      }
      return reply.status(400).send({ error: 'wrong' });
    }
    const session = await tx(pool, async (db) => {
      await db.query('update users set failed_logins = 0, locked_until = null where id = $1', [u.id]);
      return startSession(db, u.id, u.office_id, body.deviceName, false);
    });
    return sendSession(reply, session);
  });

  /** رمز تازه: با رمز فعلی، یا بدون آن تا چند دقیقه بعد از ورود با کد پیامکی روی همین دستگاه (فراموشی رمز). */
  app.post('/auth/password', { preHandler: requireAuth, schema: bodySchema({ password, current: password }, ['password']) }, async (req, reply) => {
    const body = req.body as { password: string; current?: string };
    if (!passwordOk(body.password)) return reply.status(400).send({ error: 'bad_password' });
    const changed = await tx(pool, async (db) => {
      const { rows } = await db.query<{ password_hash: string | null; fresh: boolean }>(
        `select u.password_hash, coalesce(d.otp_at > now() - make_interval(secs => $3), false) as fresh
           from users u join devices d on d.user_id = u.id where u.id = $1 and d.id = $2 and d.revoked_at is null and u.removed_at is null for update of u, d`,
        [req.auth!.sub, req.auth!.dev, RESET_WINDOW],
      );
      const r = rows[0];
      if (!r) return 'unauthorized';
      // در تنظیمات همیشه رمز ارائه‌شده را بسنج، حتی بلافاصله پس از ورود پیامکی.
      if (r.password_hash && (body.current !== undefined ? !(await verifyPassword(body.current, r.password_hash)) : !r.fresh)) return 'wrong';
      await db.query('update users set password_hash = $2, failed_logins = 0, locked_until = null where id = $1', [req.auth!.sub, await hashPassword(body.password)]);
      await db.query('update devices set otp_at = null where id = $1', [req.auth!.dev]);
      return 'ok';
    });
    if (changed !== 'ok') return reply.status(changed === 'wrong' ? 400 : 401).send({ error: changed });
    return reply.status(204).send();
  });

  /** نام شما و نام دفتر؛ روی همهٔ دستگاه‌های دفتر با تمدید بعدی ورود دیده می‌شود. */
  app.post(
    '/auth/profile',
    { preHandler: requireAuth, schema: bodySchema({ name: { type: 'string', maxLength: 100 }, officeName: { type: 'string', maxLength: 200 }, city: { type: 'string', maxLength: 60 }, rentRate: { type: 'integer', minimum: 1, maximum: 100_000_000 } }, []) },
    async (req, reply) => {
      const body = req.body as { name?: string; officeName?: string; city?: string; rentRate?: number };
      const { rentRate } = body;
      const name = body.name?.trim();
      const officeName = body.officeName?.trim();
      const city = body.city?.trim();
      if (name === '' || officeName === '' || city === '') return reply.status(400).send({ error: 'bad_name' });
      // نام، شهر و نرخ تبدیل دفتر را فقط مدیر عوض می‌کند.
      if ((officeName !== undefined || city !== undefined || rentRate !== undefined) && req.member!.role !== 'manager') return reply.status(403).send({ error: 'forbidden' });
      const { sub, off } = req.auth!;
      if (name !== undefined) await pool.query('update users set name = $2 where id = $1', [sub, name]);
      // جدول دفترها پشت RLS است؛ فقط دفتر خود کاربر.
      if (officeName !== undefined) await withOffice(pool, off, (db) => db.query('update offices set name = $2 where id = $1', [off, officeName]));
      if (city !== undefined) await withOffice(pool, off, (db) => db.query('update offices set city = $2 where id = $1', [off, city]));
      if (rentRate !== undefined) await withOffice(pool, off, (db) => db.query('update offices set rent_rate = $2 where id = $1', [off, rentRate]));
      const u = await pool.query<{ name: string }>('select name from users where id = $1', [sub]);
      const o = await withOffice(pool, off, (db) => db.query<{ name: string; city: string | null; rent_rate: number | null }>('select name, city, rent_rate from offices where id = $1', [off]));
      return { name: u.rows[0]?.name ?? '', officeName: o.rows[0]?.name ?? '', city: o.rows[0]?.city ?? '', rentRate: o.rows[0]?.rent_rate ?? null };
    },
  );

  app.post('/auth/refresh', { schema: bodySchema({ refreshToken: { type: 'string', maxLength: 100 } }, ['refreshToken']) }, async (req, reply) => {
    const hash = sha256((req.body as { refreshToken: string }).refreshToken);
    const session = await tx(pool, async (db) => {
      const { rows } = await db.query<{ id: string; user_id: string; office_id: string; is_prev: boolean; in_grace: boolean; idle: boolean }>(
        `select d.id, d.user_id, u.office_id, d.refresh_hash <> $1 as is_prev,
                d.rotated_at > now() - make_interval(secs => $2) as in_grace,
                d.last_seen_at < now() - make_interval(days => $3) as idle
           from devices d join users u on u.id = d.user_id
          where (d.refresh_hash = $1 or d.prev_refresh_hash = $1) and d.revoked_at is null and u.removed_at is null
          for update of d`,
        [hash, REUSE_GRACE, REFRESH_IDLE_DAYS],
      );
      const d = rows[0];
      if (!d) return null;
      // توکن قدیمیِ چرخیده دوباره آمد و پاسخ گم‌شده هم نیست ⇒ احتمالاً دزدیده شده؛ دستگاه بیرون می‌افتد.
      if ((d.is_prev && !d.in_grace) || d.idle) {
        await db.query('update devices set revoked_at = now() where id = $1', [d.id]);
        await kickDevice(db, d.id);
        if (d.is_prev) req.log.warn({ device: d.id }, 'refresh token reuse; device revoked');
        return null;
      }
      await db.query("select set_config('kelid.office_id', $1, true)", [d.office_id]);
      if (!(await canEnter(db, d.office_id, d.user_id))) return null;
      return rotate(db, d.id, d.user_id, d.office_id);
    });
    if (!session) return reply.status(401).send({ error: 'unauthorized' });
    return session;
  });

  app.post('/auth/logout', { preHandler: requireAuth }, async (req, reply) => {
    await pool.query('update devices set revoked_at = now() where id = $1', [req.auth!.dev]);
    await kickDevice(pool, req.auth!.dev);
    return reply.status(204).send();
  });

  // خروجی که وقت زدنش سرور در دسترس نبود (فیلترشکن، قطعی)، بعداً با توکن تمدید همان دستگاه تمام می‌شود؛
  // وگرنه دستگاه بیرون‌رفته روشن می‌ماند و جای یکی از دستگاه‌های دفتر را می‌گیرد. جواب همیشه یکی است.
  app.post('/auth/signout', { schema: bodySchema({ refreshToken: { type: 'string', maxLength: 100 } }, ['refreshToken']) }, async (req, reply) => {
    const hash = sha256((req.body as { refreshToken: string }).refreshToken);
    const { rows } = await pool.query<{ id: string }>(
      'update devices set revoked_at = now() where (refresh_hash = $1 or prev_refresh_hash = $1) and revoked_at is null returning id',
      [hash],
    );
    for (const r of rows) await kickDevice(pool, r.id);
    return reply.status(204).send();
  });

  app.get('/auth/devices', { preHandler: requireAuth }, async (req) => {
    const { rows } = await pool.query<{ id: string; name: string; created_at: Date; last_seen_at: Date }>(
      'select id, name, created_at, last_seen_at from devices where user_id = $1 and revoked_at is null order by last_seen_at desc',
      [req.auth!.sub],
    );
    return rows.map((r) => ({ id: r.id, name: r.name, createdAt: r.created_at.toISOString(), lastSeenAt: r.last_seen_at.toISOString(), current: r.id === req.auth!.dev }));
  });

  app.delete<{ Params: { id: string } }>(
    '/auth/devices/:id',
    { preHandler: requireAuth, schema: { params: { type: 'object', properties: { id: { type: 'string', format: 'uuid' } }, required: ['id'] } } },
    async (req, reply) => {
      const { rowCount } = await pool.query('update devices set revoked_at = now() where id = $1 and user_id = $2 and revoked_at is null', [req.params.id, req.auth!.sub]);
      if (rowCount) await kickDevice(pool, req.params.id);
      return reply.status(rowCount ? 204 : 404).send();
    },
  );

  /** ورودی که به سقف دستگاه دفتر خورد: دستگاهِ انتخاب‌شده بیرون می‌رود و همین دستگاه وارد می‌شود. بلیت یک‌بار مصرف است. */
  app.post(
    '/auth/devices/replace',
    { schema: bodySchema({ ticket: { type: 'string', maxLength: 100 }, deviceId: { type: 'string', format: 'uuid' } }, ['ticket', 'deviceId']) },
    async (req, reply) => {
      const body = req.body as { ticket: string; deviceId: string };
      const session = await tx(pool, async (db) => {
        const t = await db.query<{ user_id: string; name: string; via_otp: boolean }>(
          'delete from device_tickets where hash = $1 and expires_at > now() returning user_id, name, via_otp',
          [sha256(body.ticket)],
        );
        const k = t.rows[0];
        if (!k) return null;
        const u = await db.query<{ office_id: string; role: Role }>('select office_id, role from users where id = $1 and removed_at is null', [k.user_id]);
        const me = u.rows[0];
        if (!me) return null;
        await db.query("select set_config('kelid.office_id', $1, true)", [me.office_id]);
        if (!(await canEnter(db, me.office_id, k.user_id))) return null;
        // فقط دستگاهی از همین دفتر؛ دستگاه مدیر را مشاور بیرون نمی‌کند.
        const { rowCount } = await db.query(
          `update devices d set revoked_at = now() from users o
            where d.id = $1 and o.id = d.user_id and o.office_id = $2 and o.removed_at is null and d.revoked_at is null
              and (o.id = $3 or $4 = 'manager' or o.role <> 'manager')`,
          [body.deviceId, me.office_id, k.user_id, me.role],
        );
        if (rowCount) await kickDevice(db, body.deviceId);
        const officeId = me.office_id;
        // اگر در این فاصله دستگاه دیگری وارد شده باشد، دوباره فهرست و بلیت تازه برمی‌گردد.
        return startSession(db, k.user_id, officeId, k.name, k.via_otp);
      });
      if (!session) return reply.status(400).send({ error: 'expired' });
      return sendSession(reply, session);
    },
  );

  /** شمارهٔ تازه‌ای که دعوت شده، بعد از کد درست: نام و رمز، و عضو همان دفتر می‌شود (جا از وقت دعوت برایش نگه داشته شده). */
  app.post(
    '/auth/join',
    { schema: bodySchema({ signupToken: { type: 'string', maxLength: 100 }, name: { type: 'string', maxLength: 100 }, deviceName, password }, ['signupToken', 'name', 'deviceName']) },
    async (req, reply) => {
      const body = req.body as { signupToken: string; name: string; deviceName: string; password?: string };
      const name = body.name.trim();
      if (!name) return reply.status(400).send({ error: 'bad_name' });
      if (body.password !== undefined && !passwordOk(body.password)) return reply.status(400).send({ error: 'bad_password' });
      const supplied = body.password ? await hashPassword(body.password) : null;
      const result = await tx(pool, async (db) => {
        const t = await db.query<SignupTicket>('select phone,via_otp from signup_tickets where hash = $1 and expires_at > now() for update', [sha256(body.signupToken)]);
        const ticket = t.rows[0];
        if (!ticket) return { error: 'expired' as const };
        const { phone } = ticket;
        const old = await signupUser(db, phone);
        if (old && !old.removed) {
          await db.query('delete from signup_tickets where hash = $1', [sha256(body.signupToken)]);
          return { error: 'account_exists' as const };
        }
        const inv = await db.query<{ office_id: string; role: Role; see_owner_phones: boolean }>(
          'select office_id, role, see_owner_phones from invites where phone = $1 order by created_at desc limit 1',
          [phone],
        );
        const invite = inv.rows[0];
        // دعوت در این فاصله لغو شد؛ بلیت می‌ماند تا بشود دفتر تازه ساخت.
        if (!invite) return { error: 'not_found' as const };
        const hash = await registrationHash(db, ticket, supplied);
        if (!hash) return { error: 'expired' as const };
        await lockTeam(db, invite.office_id);
        if ((await seatsLeft(db, invite.office_id, phone)) <= 0) return { error: 'no_seat' as const };
        await db.query('delete from signup_tickets where hash = $1', [sha256(body.signupToken)]);
        const userId = await placeUser(db, old?.id ?? null, { officeId: invite.office_id, phone, name, hash, role: invite.role, seeOwnerPhones: invite.see_owner_phones });
        await db.query('delete from invites where phone = $1', [phone]);
        await db.query('delete from pending_signups where phone=$1', [phone]);
        return { session: await startSession(db, userId, invite.office_id, body.deviceName, ticket.via_otp) };
      });
      if ('error' in result) return reply.status(result.error === 'no_seat' || result.error === 'account_exists' ? 409 : 400).send(result);
      return sendSession(reply, result.session);
    },
  );

  /**
   * کسی که در بوملک دفتر خودش را دارد و دفتر دیگری دعوتش کرده: به آن دفتر می‌رود. فقط اگر در دفتر فعلی‌اش تنهاست؛
   * وگرنه مدیر دفتر فعلی باید اول برش دارد. فقط همین دستگاه با او می‌رود؛ دستگاه‌های دیگرش بیرون می‌افتند (سقف دستگاه دفتر).
   */
  app.post('/auth/invite/accept', { preHandler: requireAuth }, async (req, reply) => {
    const { sub, off, dev } = req.auth!;
    const result = await tx(pool, async (db) => {
      const me = await db.query<{ phone: string }>('select phone from users where id = $1 for update', [sub]);
      const phone = me.rows[0]?.phone ?? '';
      const inv = await db.query<{ office_id: string; role: Role; see_owner_phones: boolean }>(
        'select office_id, role, see_owner_phones from invites where phone = $1 and office_id <> $2 order by created_at desc limit 1',
        [phone, off],
      );
      const invite = inv.rows[0];
      if (!invite) return { error: 'not_found' as const };
      const others = await db.query('select 1 from users where office_id = $1 and removed_at is null and id <> $2 limit 1', [off, sub]);
      if (others.rowCount) return { error: 'not_alone' as const };
      await lockTeam(db, invite.office_id);
      if ((await seatsLeft(db, invite.office_id, phone)) <= 0) return { error: 'no_seat' as const };
      // فقط همین دستگاه به دفتر تازه می‌رود و آن‌جا هم باید زیر سقف دستگاه‌ها جا داشته باشد.
      const room = await db.query<{ left: number }>(
        `select (select seats from offices where id = $1)
              - (select count(*) from devices d join users u on u.id = d.user_id where u.office_id = $1 and u.removed_at is null and d.revoked_at is null) as left`,
        [invite.office_id],
      );
      if (Number(room.rows[0]?.left ?? 0) <= 0) return { error: 'no_seat' as const };
      const extra = await db.query<{ id: string }>('update devices set revoked_at = now() where user_id = $1 and id <> $2 and revoked_at is null returning id', [sub, dev]);
      for (const d of extra.rows) await kickDevice(db, d.id);
      await db.query('update users set office_id = $2, role = $3, see_owner_phones = $4 where id = $1', [sub, invite.office_id, invite.role, invite.see_owner_phones]);
      await db.query('delete from invites where phone = $1', [phone]);
      return { session: await rotate(db, dev, sub, invite.office_id) };
    });
    if ('error' in result) return reply.status(result.error === 'not_found' ? 404 : 409).send(result);
    return result.session;
  });

  app.post('/auth/invite/decline', { preHandler: requireAuth }, async (req, reply) => {
    await pool.query('delete from invites where office_id <> $2 and phone = (select phone from users where id = $1)', [req.auth!.sub, req.auth!.off]);
    return reply.status(204).send();
  });

  teamRoutes(app, pool, requireAuth, requireActive(pool));

  async function canEnter(db: Db, office: string, user: string) {
    const allowed = await db.query('select 1 from offices o where o.id = $1 and (not kelid_free(o) or $2 = kelid_free_manager(o.id))', [office, user]);
    return !!allowed.rowCount;
  }

  async function startSession(db: Db, userId: string, officeId: string, name: string, viaOtp: boolean): Promise<Session | DeviceLimit | { error: 'upgrade_required' }> {
    const label = name.trim() || 'دستگاه';
    // ورودهای هم‌زمان یک دفتر پشت هم می‌افتند تا با هم از سقف رد نشوند.
    await lockTeam(db, officeId);
    // دستگاهی که آن‌قدر سر نزده که دیگر تمدید نمی‌شود، جا نمی‌گیرد.
    await db.query(
      `update devices d set revoked_at = now() from users u
        where u.id = d.user_id and u.office_id = $1 and d.revoked_at is null and d.last_seen_at < now() - make_interval(days => $2)`,
      [officeId, REFRESH_IDLE_DAYS],
    );
    await db.query("select set_config('kelid.office_id', $1, true)", [officeId]);
    if (!(await canEnter(db, officeId, userId))) return { error: 'upgrade_required' };
    const o = await db.query<{ seats: number; free: boolean }>('select seats, kelid_free(o) as free from offices o where id = $1', [officeId]);
    const free = !!o.rows[0]?.free;
    const seats = free ? 1 : o.rows[0]?.seats ?? 0;
    const live = await db.query<{ id: string; name: string; created_at: Date; last_seen_at: Date; user_id: string; owner: string; role: Role }>(
      `select d.id, d.name, d.created_at, d.last_seen_at, u.id as user_id, u.name as owner, u.role
         from devices d join users u on u.id = d.user_id
        where u.office_id = $1 and u.removed_at is null and d.revoked_at is null and (not $3::boolean or u.id = $2)
        order by (u.id = $2) desc, d.last_seen_at desc`,
      [officeId, userId, free],
    );
    if (live.rows.length >= seats) {
      const me = await db.query<{ role: Role }>('select role from users where id = $1', [userId]);
      const manager = me.rows[0]?.role === 'manager';
      const ticket = randomToken();
      await db.query('delete from device_tickets where expires_at < now()');
      await db.query('insert into device_tickets (hash, user_id, name, via_otp, expires_at) values ($1, $2, $3, $4, now() + make_interval(secs => $5))', [
        sha256(ticket),
        userId,
        label,
        viaOtp,
        DEVICE_TICKET_TTL,
      ]);
      return {
        error: 'device_limit',
        ticket,
        seats,
        devices: live.rows.map((r) => ({
          id: r.id,
          name: r.name,
          owner: r.owner,
          mine: r.user_id === userId,
          locked: r.user_id !== userId && r.role === 'manager' && !manager,
          createdAt: r.created_at.toISOString(),
          lastSeenAt: r.last_seen_at.toISOString(),
        })),
      };
    }
    const deviceId = randomUUID();
    const refresh = randomToken();
    await db.query('insert into devices (id, user_id, name, refresh_hash, otp_at) values ($1, $2, $3, $4, $5)', [deviceId, userId, label, sha256(refresh), viaOtp ? new Date() : null]);
    return session(db, deviceId, userId, officeId, refresh);
  }

  async function rotate(db: Db, deviceId: string, userId: string, officeId: string): Promise<Session> {
    const refresh = randomToken();
    await db.query(
      'update devices set prev_refresh_hash = refresh_hash, refresh_hash = $2, rotated_at = now(), last_seen_at = now() where id = $1',
      [deviceId, sha256(refresh)],
    );
    return session(db, deviceId, userId, officeId, refresh);
  }

  async function session(db: Db, deviceId: string, userId: string, officeId: string, refreshToken: string): Promise<Session> {
    const u = await db.query<{ name: string; phone: string; has_password: boolean; role: Role; phones: boolean }>(
      `select name, phone, password_hash is not null as has_password, role, (role = 'manager' or see_owner_phones) as phones from users where id = $1`,
      [userId],
    );
    const me = u.rows[0];
    const invite = me ? await pendingInvite(db, me.phone, officeId) : null;
    // نام دفتر پشت RLS است؛ فقط در تراکنشی که دفتر خودش تنظیم شده دیده می‌شود.
    await db.query("select set_config('kelid.office_id', $1, true)", [officeId]);
    const o = await db.query<{ name: string; city: string | null; rent_rate: number | null }>('select name, city, rent_rate from offices where id = $1', [officeId]);
    const sub = licenseKey ? await readSubscription(db, officeId) : null;
    return {
      accessToken: signAccess(accessKey, { sub: userId, off: officeId, dev: deviceId }, ACCESS_TTL),
      accessExpiresIn: ACCESS_TTL,
      refreshToken,
      deviceId,
      user: { id: userId, name: me?.name ?? '', phone: me?.phone ?? '', hasPassword: me?.has_password ?? false, role: me?.role ?? 'agent', seeOwnerPhones: me?.phones ?? false },
      office: { id: officeId, name: o.rows[0]?.name ?? '', city: o.rows[0]?.city ?? '', rentRate: o.rows[0]?.rent_rate ?? null },
      invite,
      ...(licenseKey && sub ? { license: licenseOf(licenseKey, officeId, sub) } : {}),
    };
  }
}

/** نشست، یا 409 با فهرست دستگاه‌های فعال وقتی حساب به سقف دستگاه رسیده است. */
function sendSession(reply: FastifyReply, s: Session | DeviceLimit | { error: 'upgrade_required' }) {
  return 'error' in s ? reply.status(409).send(s) : s;
}

function toAsciiDigits(s: string): string {
  return s.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/\s/g, '');
}
