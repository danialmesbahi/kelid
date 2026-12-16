import { createHmac } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { toEnDigits } from '@kelid/core/persian';
import { withVendor, type Pool } from '../db';
import { hashPassword, PASSWORD_MAX, verifyPassword } from '../auth/password';
import { RateLimiter } from '../auth/rateLimit';
import { deriveKey, randomToken, readToken, signToken } from '../auth/tokens';
import { kickVendor } from '../sync/live';
import { base32, checkTotp } from './totp';
import { schema, str, type Guard, type Verify } from './invitations';

export function securityRoutes(app: FastifyInstance, pool: Pool, jwtSecret: string, requireVendor: Guard, verify: Verify) {
  const limit = new RateLimiter(10, 10 * 60_000);
  const rotationKey = deriveKey(jwtSecret, 'vendor-rotation');
  const secretFor = (ticket: string) => base32(createHmac('sha256', rotationKey).update('totp:').update(ticket).digest().subarray(0, 20));
  const code = str(6, 6);
  const preHandler: Guard = async (req, reply) => {
    await requireVendor(req, reply);
    if (reply.sent) return reply;
    if (limit.take(req.vendor!.id)) return reply.code(429).send({ error: 'too_many' });
  };
  app.post('/admin/password', { preHandler, schema: schema({ current: str(PASSWORD_MAX), password: str(PASSWORD_MAX, 12) }) }, async (req, reply) => {
    const b = req.body as { current: string; password: string };
    const id = req.vendor!.id;
    if (b.password.trim().length < 12) return reply.code(400).send({ error: 'too_small' });
    const result = await withVendor(pool, async (db) => {
      const { rows } = await db.query<{ password_hash: string }>(
        'select password_hash from vendor_admins where id=$1 and disabled_at is null and session_version=$2 for update',
        [id, req.vendorVersion],
      );
      if (!(await verifyPassword(b.current, rows[0]?.password_hash ?? null))) return 'wrong';
      if (b.current.normalize('NFKC') === b.password.normalize('NFKC')) return 'same_password';
      await db.query('update vendor_admins set password_hash=$2, session_version=session_version+1 where id=$1', [id, await hashPassword(b.password)]);
      await kickVendor(db, id);
      return 'ok';
    });
    if (result !== 'ok') return reply.code(400).send({ error: result });
    return reply.code(204).send();
  });

  // کلید قبلی هرگز برگردانده نمی‌شود و تا تأیید برنامهٔ تازه معتبر می‌ماند.
  app.post('/admin/factor/setup', { preHandler, schema: schema({ password: str(PASSWORD_MAX), code }) }, async (req, reply) => {
    const b = req.body as { password: string; code: string };
    const admin = req.vendor!;
    const result = await withVendor(pool, (db) => verify(db, admin.phone, b.password, toEnDigits(b.code)));
    if ('error' in result) return reply.code(result.error === 'locked' ? 429 : 403).send(result);
    if (result.admin.id !== admin.id || result.version !== req.vendorVersion) return reply.code(401).send({ error: 'unauthorized' });
    const ticket = signToken(rotationKey, { sub: admin.id, ver: String(req.vendorVersion), nonce: randomToken() }, 600);
    return { ticket, secret: secretFor(ticket) };
  });
  app.post('/admin/factor/confirm', { preHandler, schema: schema({ ticket: str(2048), code }) }, async (req, reply) => {
    const b = req.body as { ticket: string; code: string };
    const ticket = readToken(rotationKey, b.ticket);
    const id = req.vendor!.id;
    if (!ticket || ticket.sub !== id || ticket.ver !== String(req.vendorVersion)) return reply.code(400).send({ error: 'expired' });
    const secret = secretFor(b.ticket);
    const step = checkTotp(secret, toEnDigits(b.code), 0);
    if (step === null) return reply.code(400).send({ error: 'bad_code' });
    const ok = await withVendor(pool, async (db) => {
      const r = await db.query(
        `update vendor_admins set totp_secret=$2, totp_last_step=$3, session_version=session_version+1
         where id=$1 and disabled_at is null and session_version=$4`,
        [id, secret, step, req.vendorVersion],
      );
      if (!r.rowCount) return false;
      await kickVendor(db, id);
      return true;
    });
    if (!ok) return reply.code(401).send({ error: 'unauthorized' });
    return reply.code(204).send();
  });
}
