import { createHmac, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { VendorRole } from '@kelid/core/vendorAccess';
import { toEnDigits } from '@kelid/core/persian';
import { withVendor, type Db, type Pool } from '../db';
import { hashPassword, PASSWORD_MAX, verifyPassword } from '../auth/password';
import { normalizePhone } from '../auth/phone';
import { RateLimiter } from '../auth/rateLimit';
import { deriveKey, randomToken, sha256 } from '../auth/tokens';
import { base32, checkTotp } from './totp';
import type { VendorAdmin } from './routes';

// غیرفعال کردن مدیر اصلی نباید اختیار او را به مدیر دیگری منتقل کند.
export const ownerColumn = 'id = (select id from vendor_admins order by created_at, id limit 1) as "canInvite"';
export const str = (maxLength: number, minLength = 1) => ({ type: 'string', minLength, maxLength });
export function schema(properties: Record<string, object>) {
  return { body: { type: 'object', additionalProperties: false, properties, required: Object.keys(properties) } };
}
export type Guard = (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>;
export type Verify = (
  db: Db,
  phone: string,
  password: string,
  code: string,
) => Promise<{ admin: VendorAdmin; version: number } | { error: 'locked' | 'bad_login'; retryAfter?: number }>;

export function invitationRoutes(
  app: FastifyInstance,
  pool: Pool,
  jwtSecret: string,
  session: (admin: VendorAdmin, version: number) => { admin: VendorAdmin; token: string; expiresIn: number },
) {
  const setupKey = deriveKey(jwtSecret, 'vendor-enrollment');
  const secretFor = (ticket: string) => base32(createHmac('sha256', setupKey).update(ticket).digest().subarray(0, 20));
  const activation = new RateLimiter(20, 10 * 60_000);
  const code = str(6, 6);

  // صادرکننده باید هنگام مصرف رمز و تکمیل راه‌اندازی هنوز اختیار افزودن مدیر داشته باشد.
  async function activeIssuer(db: Db, key: 'phone' | 'setup_hash', value: string | Buffer) {
    const { rows } = await db.query<{ id: string }>(
      `select id from vendor_admins where id = (select issuer from vendor_enrollments where ${key}=$1 and not removed_by_owner)
       and disabled_at is null and ('all'=any(roles) or id=(select id from vendor_admins order by created_at, id limit 1)) for share`,
      [value],
    );
    return rows[0]?.id ?? null;
  }

  app.post('/admin/first-login', { schema: schema({ phone: str(30), password: str(PASSWORD_MAX) }) }, async (req, reply) => {
    if (activation.take(req.ip)) return reply.code(429).send({ error: 'too_many' });
    const b = req.body as { phone: string; password: string };
    const phone = normalizePhone(b.phone);
    const result = await withVendor(pool, async (db) => {
      const issuer = phone ? await activeIssuer(db, 'phone', phone) : null;
      const { rows } = await db.query<{ temporary_hash: string }>(
        `select temporary_hash from vendor_enrollments e where phone=$1 and issuer=$2
         and setup_hash is null and expires_at > now() and attempts < 5
         and not exists(select 1 from vendor_admins a where a.phone=e.phone) for update`,
        [phone, issuer],
      );
      const valid = await verifyPassword(b.password, rows[0]?.temporary_hash ?? null);
      if (!rows[0]) return null;
      if (!valid) {
        await db.query('update vendor_enrollments set attempts=attempts+1 where phone=$1', [phone]);
        return null;
      }
      const ticket = randomToken();
      await db.query(
        "update vendor_enrollments set setup_hash=$2, attempts=0, expires_at=now() + interval '10 minutes' where phone=$1",
        [phone, sha256(ticket)],
      );
      return { ticket, secret: secretFor(ticket) };
    });
    if (!result) return reply.code(401).send({ error: 'bad_login' });
    return result;
  });

  app.post('/admin/first-login/complete', { schema: schema({ ticket: str(43, 43), password: str(PASSWORD_MAX, 12), code }) }, async (req, reply) => {
    if (activation.take(req.ip)) return reply.code(429).send({ error: 'too_many' });
    const b = req.body as { ticket: string; password: string; code: string };
    if (b.password.trim().length < 12) return reply.code(400).send({ error: 'too_small' });
    const result = await withVendor(pool, async (db) => {
      const issuer = await activeIssuer(db, 'setup_hash', sha256(b.ticket));
      const { rows } = await db.query<{ name: string; phone: string; roles: VendorRole[]; temporary_hash: string }>(
        `select name, phone, roles, temporary_hash from vendor_enrollments where setup_hash=$1 and issuer=$2
         and expires_at > now() and attempts < 5 for update`,
        [sha256(b.ticket), issuer],
      );
      const pending = rows[0];
      if (!pending) return { error: 'expired' } as const;
      const secret = secretFor(b.ticket);
      const step = checkTotp(secret, toEnDigits(b.code), 0);
      if (step === null) {
        await db.query('update vendor_enrollments set attempts=attempts+1 where phone=$1', [pending.phone]);
        return { error: 'bad_code' } as const;
      }
      if (await verifyPassword(b.password, pending.temporary_hash)) return { error: 'same_password' } as const;
      const id = randomUUID();
      const saved = await db.query(
        `insert into vendor_admins (id, name, phone, password_hash, totp_secret, totp_last_step, last_login_at, roles)
         values ($1,$2,$3,$4,$5,$6,now(),$7) on conflict(phone) do nothing`,
        [id, pending.name, pending.phone, await hashPassword(b.password), secret, step, pending.roles],
      );
      await db.query('delete from vendor_enrollments where phone=$1', [pending.phone]);
      if (!saved.rowCount) return { error: 'already' } as const;
      return { admin: { id, name: pending.name, phone: pending.phone, roles: pending.roles, canInvite: false }, issuer };
    });
    if ('error' in result) return reply.code(400).send(result);
    req.log.info({ admin: result.admin.id, issuer: result.issuer }, 'vendor account activated');
    return session(result.admin, 0);
  });
}
