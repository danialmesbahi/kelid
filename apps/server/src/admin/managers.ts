import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { canEditManager, validRoles, vendorSections, type VendorRole } from '@kelid/core/vendorAccess';
import { withVendor, type Db, type Pool } from '../db';
import { hashPassword, PASSWORD_MAX } from '../auth/password';
import { normalizePhone } from '../auth/phone';
import { RateLimiter } from '../auth/rateLimit';
import { kickVendor } from '../sync/live';
import { ownerColumn, schema, str, type Guard } from './invitations';
import type { VendorAdmin } from './routes';

type Confirm = (db: Db, actor: VendorAdmin, version: number, password: string) => Promise<'bad_login' | 'locked' | 'forbidden' | null>;
type Change = { phone: string; name?: string; password: string; roles: VendorRole[]; revision?: string };
type Target = VendorAdmin & { revision: string; disabled: boolean; removed: boolean; pending: boolean };
type Result = { error: string } | { temporary?: string; revision: string };

const password = str(PASSWORD_MAX);
const revision = { type: 'string', format: 'uuid' };
const fields = {
  phone: str(30),
  name: str(100, 0),
  password,
  roles: { type: 'array', items: { type: 'string', enum: [...vendorSections, 'all'] }, minItems: 1, maxItems: vendorSections.length, uniqueItems: true },
};

async function find(db: Db, key: string) {
  const active = await db.query<Target>(
    `select id, name, phone, roles, revision, ${ownerColumn}, false as pending,
    disabled_at is not null as disabled, removed_by_owner as removed
    from vendor_admins where revision=$1 for update`,
    [key],
  );
  if (active.rows[0]) return active.rows[0];
  const pending = await db.query<Target>(
    `select name, phone, roles, revision, false as "canInvite", true as pending,
    removed_by_owner as disabled, removed_by_owner as removed
    from vendor_enrollments where revision=$1 for update`,
    [key],
  );
  return pending.rows[0];
}

async function issue(db: Db, actor: VendorAdmin, phone: string, name: string, roles: VendorRole[], previous?: Target): Promise<Result> {
  const temporary = randomBytes(12).toString('base64url');
  const values = [phone, name, actor.id, await hashPassword(temporary), roles];
  // هر ویرایش دعوت، حتی بعد از مصرف رمز، بلیت و عامل دوم قبلی را باطل می‌کند.
  const saved = previous
    ? await db.query<{ revision: string }>(
        `update vendor_enrollments set phone=$1, name=$2, issuer=$3, temporary_hash=$4,
        roles=$5, setup_hash=null, attempts=0, expires_at=now() + interval '15 minutes', removed_by_owner=false,
        revision=gen_random_uuid() where revision=$6 returning revision`,
        [...values, previous.revision],
      )
    : await db.query<{ revision: string }>(
        `insert into vendor_enrollments(phone,name,issuer,temporary_hash,roles,expires_at)
        values ($1,$2,$3,$4,$5,now() + interval '15 minutes') on conflict do nothing returning revision`,
        values,
      );
  return saved.rows[0] ? { temporary, revision: saved.rows[0].revision } : { error: 'already' };
}

async function changeManager(db: Db, actor: VendorAdmin, action: string, body: Change): Promise<Result> {
  const target = action !== 'create' && body.revision ? await find(db, body.revision) : undefined;
  if (action !== 'create') {
    if (!target) return { error: 'stale' };
    if (!canEditManager(actor, target) || target.id === actor.id) return { error: 'forbidden' };
    if (target.disabled !== (action === 'restore') || (target.disabled && !target.removed)) return { error: 'stale' };
  }
  if (target && action === 'remove' && target.pending) {
    const { rows } = await db.query<{ revision: string }>(
      `update vendor_enrollments set removed_by_owner=true, expires_at=now(),
       setup_hash=null, revision=gen_random_uuid() where revision=$1 returning revision`,
      [target.revision],
    );
    return rows[0]!;
  }
  const editing = action === 'create' || action === 'update';
  const phone = editing ? normalizePhone(body.phone) : target!.phone;
  const name = editing ? body.name?.trim() || 'مدیر بوملک' : target!.name;
  const roles = editing ? body.roles : target!.roles;
  if (!phone || !validRoles(roles)) return { error: 'invalid' };
  // عوض کردن شماره هم می‌تواند مدیر را از ورود محروم کند.
  if (target && phone !== target.phone && !actor.canInvite) return { error: 'forbidden' };
  if (!target || target.phone !== phone || target.pending) {
    const duplicate = await db.query(
      `select 1 from vendor_admins where phone=$1
      union all select 1 from vendor_enrollments where phone=$1 and revision is distinct from $2`,
      [phone, target?.revision ?? null],
    );
    if (duplicate.rowCount) return { error: 'already' };
  }
  if (!target || target.pending) return issue(db, actor, phone, name, roles, target);
  const removing = action === 'remove';
  const { rows } = await db.query<{ revision: string }>(
    `update vendor_admins set name=$1, phone=$2, roles=$3,
    disabled_at=case when $4 then now() else null end, removed_by_owner=$4, session_version=session_version+1,
    revision=gen_random_uuid() where id=$5 returning revision`,
    [name, phone, roles, removing, target.id],
  );
  if (removing || !roles.includes('all')) {
    await db.query('update vendor_enrollments set expires_at=now(), setup_hash=null, revision=gen_random_uuid() where issuer=$1 and expires_at>now()', [
      target.id,
    ]);
  }
  await kickVendor(db, target.id);
  return rows[0]!;
}

export function managerRoutes(app: FastifyInstance, pool: Pool, requireVendor: Guard, confirm: Confirm) {
  const requests = new RateLimiter(24, 10 * 60_000);
  app.get('/admin/managers', { preHandler: requireVendor }, async (req) => {
    const admins = await withVendor(
      pool,
      async (db) =>
        (
          await db.query(
            `select name, phone, roles, revision, ${ownerColumn}, false as pending,
         disabled_at is not null as disabled, false as expired, removed_by_owner as removed
       from vendor_admins
       union all select name, phone, roles, revision, false, true, removed_by_owner,
         expires_at <= now() or attempts>=5, removed_by_owner
       from vendor_enrollments e where not exists(select 1 from vendor_admins a where a.phone=e.phone)
       order by disabled, "canInvite" desc, pending, name`,
          )
        ).rows,
    );
    return { admins: req.vendor!.canInvite ? admins : admins.filter((a) => !a.disabled) };
  });
  const create = schema(fields);
  create.body.required = ['phone', 'password', 'roles'];
  for (const action of ['create', 'update', 'remove', 'restore']) {
    const path = '/admin/managers' + (action === 'create' ? '' : '/' + action);
    const validation = action === 'create' ? create : action === 'update' ? schema({ ...fields, revision }) : schema({ password, revision });
    app.post(path, { preHandler: requireVendor, schema: validation }, async (req, reply) => {
      const actor = req.vendor!;
      if ((action === 'remove' || action === 'restore') && !actor.canInvite) return reply.code(403).send({ error: 'forbidden' });
      if (requests.take(actor.id)) return reply.code(429).send({ error: 'too_many' });
      const b = req.body as Change;
      const result = await withVendor(pool, async (db) => {
        // بررسی شماره در دو جدول و تغییر نقش نباید با ویرایش هم‌زمان تداخل کند.
        await db.query("select pg_advisory_xact_lock(hashtext('kelid:vendor-managers'))");
        const error = await confirm(db, actor, req.vendorVersion, b.password);
        if (error) return { error };
        return changeManager(db, actor, action, b);
      });
      if ('error' in result) {
        const code = result.error === 'locked' ? 429 : result.error === 'invalid' ? 400 : ['already', 'stale'].includes(result.error) ? 409 : 403;
        return reply.code(code).send(result);
      }
      req.log.info({ admin: actor.id, action }, 'vendor manager changed');
      return result;
    });
  }
}
