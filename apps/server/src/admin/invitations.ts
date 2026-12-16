import { createHmac, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { toEnDigits } from '@kelid/core/persian';
import { withVendor, type Db, type Pool } from '../db';
import { hashPassword, PASSWORD_MAX } from '../auth/password';
import { normalizePhone } from '../auth/phone';
import { RateLimiter } from '../auth/rateLimit';
import { deriveKey, randomToken, readToken, signToken } from '../auth/tokens';
import { base32, checkTotp } from './totp';
import type { VendorAdmin } from './routes';

// فقط حساب اولیهٔ خط فرمان. با غیرفعال شدن او، اختیار دعوت به حساب دیگری منتقل نمی‌شود.
export const ownerColumn = 'id = (select id from vendor_admins order by created_at, id limit 1) as "canInvite"';
const lifetime = 15 * 60;
const str = (maxLength: number, minLength = 1) => ({ type: 'string', minLength, maxLength });
function schema(properties: Record<string, object>) {
  return { body: { type: 'object', additionalProperties: false, properties, required: Object.keys(properties) } };
}
type Verify = (
  db: Db,
  phone: string,
  password: string,
  code: string,
) => Promise<{ admin: VendorAdmin } | { error: 'locked' | 'bad_login'; retryAfter?: number }>;

export function invitationRoutes(
  app: FastifyInstance,
  pool: Pool,
  jwtSecret: string,
  requireVendor: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>,
  verify: Verify,
) {
  const key = deriveKey(jwtSecret, 'vendor-invite');
  const setupKey = deriveKey(jwtSecret, 'vendor-enrollment');
  const requests = new RateLimiter(12, 10 * 60_000);
  const activation = new RateLimiter(30, 10 * 60_000);
  const invite = str(2048);
  const code = str(6, 6);
  const secretFor = (ticket: string, nonce: string) => base32(createHmac('sha256', setupKey).update(ticket).update('.').update(nonce).digest().subarray(0, 20));

  app.get('/admin/managers', { preHandler: requireVendor }, async (req, reply) => {
    if (!req.vendor?.canInvite) return reply.code(403).send({ error: 'forbidden' });
    const admins = await withVendor(
      pool,
      async (db) => (await db.query('select name, phone from vendor_admins where disabled_at is null order by created_at, id')).rows,
    );
    return { admins };
  });

  app.post(
    '/admin/invitations',
    { preHandler: requireVendor, schema: schema({ phone: str(30), name: str(100), password: str(PASSWORD_MAX), code }) },
    async (req, reply) => {
      const owner = req.vendor;
      if (!owner?.canInvite) return reply.code(403).send({ error: 'forbidden' });
      if (requests.take(owner.id)) return reply.code(429).send({ error: 'too_many' });
      const b = req.body as { phone: string; name: string; password: string; code: string };
      const phone = normalizePhone(b.phone);
      const name = b.name.trim();
      if (!phone || !name) return reply.code(400).send({ error: 'invalid' });
      const result = await withVendor(pool, async (db) => {
        if ((await db.query('select 1 from vendor_admins where phone = $1', [phone])).rowCount) return { error: 'already' } as const;
        const checked = await verify(db, owner.phone, b.password, toEnDigits(b.code));
        if ('error' in checked) return checked;
        if (!checked.admin.canInvite || checked.admin.id !== owner.id) return { error: 'forbidden' } as const;
        return { invite: signToken(key, { sub: owner.id, phone, name, jti: randomToken() }, lifetime) };
      });
      if ('error' in result) {
        const status = result.error === 'already' ? 409 : result.error === 'locked' ? 429 : 403;
        return reply.code(status).send(result);
      }
      req.log.info({ admin: owner.id }, 'vendor invite issued');
      return result;
    },
  );

  async function pending(db: Db, ticket: string) {
    const data = readToken(key, ticket);
    if (!data || typeof data.sub !== 'string' || typeof data.name !== 'string' || typeof data.phone !== 'string') return null;
    // تأییدکننده باید هنوز فعال باشد. کلید یکتای شماره مصرف دوبارهٔ دعوت‌های هم‌زمان را هم می‌بندد.
    const owner = await db.query(
      `select id from vendor_admins where id=$1 and disabled_at is null
      and id=(select id from vendor_admins order by created_at,id limit 1)
      and not exists(select 1 from vendor_admins where phone=$2) for share`,
      [data.sub, data.phone],
    );
    return owner.rowCount ? { name: data.name, phone: data.phone, issuer: data.sub } : null;
  }

  app.post('/admin/invitations/setup', { schema: schema({ invite }) }, async (req, reply) => {
    if (activation.take(req.ip)) return reply.code(429).send({ error: 'too_many' });
    const b = req.body as { invite: string };
    const data = await withVendor(pool, (db) => pending(db, b.invite));
    if (!data) return reply.code(400).send({ error: 'bad_code' });
    // کلید هر بار تصادفی است و فقط بعد از تأیید کد روی حساب ذخیره می‌شود.
    const nonce = randomToken();
    return { name: data.name, phone: data.phone, secret: secretFor(b.invite, nonce), nonce };
  });

  app.post('/admin/invitations/accept', { schema: schema({ invite, password: str(PASSWORD_MAX, 12), nonce: str(43, 43), code }) }, async (req, reply) => {
    if (activation.take(req.ip)) return reply.code(429).send({ error: 'too_many' });
    const b = req.body as { invite: string; password: string; nonce: string; code: string };
    if (b.password.trim().length < 12) return reply.code(400).send({ error: 'too_small' });
    const result = await withVendor(pool, async (db) => {
      const data = await pending(db, b.invite);
      if (!data) return null;
      const secret = secretFor(b.invite, b.nonce);
      const step = checkTotp(secret, toEnDigits(b.code), 0);
      if (step === null) return null;
      const hash = await hashPassword(b.password);
      const id = randomUUID();
      const saved = await db.query(
        `insert into vendor_admins (id, name, phone, password_hash, totp_secret, totp_last_step)
       values ($1,$2,$3,$4,$5,$6) on conflict(phone) do nothing`,
        [id, data.name, data.phone, hash, secret, step],
      );
      return saved.rowCount ? { admin: id, issuer: data.issuer } : null;
    });
    if (!result) return reply.code(400).send({ error: 'bad_code' });
    req.log.info(result, 'vendor invite accepted');
    return reply.code(204).send();
  });
}
