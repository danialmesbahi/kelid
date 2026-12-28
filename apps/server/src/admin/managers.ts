import { createHmac, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { canEditManager, magRoles, validRoles, vendorSections, type VendorRole } from '@kelid/core/vendorAccess';
import { withVendor, type Db, type Pool } from '../db';
import { hashPassword, PASSWORD_MAX, verifyPassword } from '../auth/password';
import { normalizePhone } from '../auth/phone';
import { RateLimiter } from '../auth/rateLimit';
import { kickVendor } from '../sync/live';
import { ownerColumn, schema, str, type Guard } from './invitations';
import type { VendorAdmin } from './routes';

type Confirm = (db: Db, actor: VendorAdmin, version: number, password: string) => Promise<'bad_login' | 'locked' | 'forbidden' | null>;
type Change = { phone: string; name?: string; password: string; roles: VendorRole[]; revision?: string };
type Target = VendorAdmin & { revision: string; disabled: boolean; removed: boolean; pending: boolean };
type Result = { error: string } | { temporary?: string; revision: string; temporaryUntil?: Date };

const password = str(PASSWORD_MAX);
const revision = { type: 'string', format: 'uuid' };
const fields = {
  phone: str(30),
  name: str(100, 0),
  password,
  roles: { type: 'array', items: { type: 'string', enum: [...vendorSections, ...magRoles, 'all'] }, minItems: 1, maxItems: vendorSections.length + 1, uniqueItems: true },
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

// هر صدور شناسه تصادفی تازه دارد. برای بازخوانی فقط کلید مستقل سرور و هش ثبت‌شده لازم است.
function temporaryFor(key: Buffer, id: string, phone: string) {
  return createHmac('sha256', key).update(`${id}:${phone}`).digest().subarray(0, 12).toString('base64url');
}

async function issue(db: Db, key: Buffer, actor: VendorAdmin, phone: string, name: string, roles: VendorRole[], previous?: Target): Promise<Result> {
  const id = randomUUID();
  const temporary = temporaryFor(key, id, phone);
  const values = [phone, name, actor.id, await hashPassword(temporary), roles, id];
  // هر ویرایش دعوت، حتی بعد از مصرف رمز، بلیت و عامل دوم قبلی را باطل می‌کند.
  const saved = previous
    ? await db.query<{ revision: string; temporaryUntil: Date }>(
        `update vendor_enrollments set phone=$1, name=$2, issuer=$3, temporary_hash=$4,
        roles=$5, setup_hash=null, attempts=0, expires_at=clock_timestamp() + interval '24 hours', removed_by_owner=false,
        revision=$6 where revision=$7 returning revision, expires_at as "temporaryUntil"`,
        [...values, previous.revision],
      )
    : await db.query<{ revision: string; temporaryUntil: Date }>(
        `insert into vendor_enrollments(phone,name,issuer,temporary_hash,roles,revision,expires_at)
        values ($1,$2,$3,$4,$5,$6,clock_timestamp() + interval '24 hours')
        on conflict do nothing returning revision, expires_at as "temporaryUntil"`,
        values,
      );
  return saved.rows[0] ? { temporary, ...saved.rows[0] } : { error: 'already' };
}

async function changeManager(db: Db, key: Buffer, actor: VendorAdmin, action: string, body: Change): Promise<Result> {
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
  const name = editing ? body.name?.trim() || 'عضو بوملک' : target!.name;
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
  if (!target || target.pending) return issue(db, key, actor, phone, name, roles, target);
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

export function managerRoutes(app: FastifyInstance, pool: Pool, requireVendor: Guard, confirm: Confirm, key: Buffer) {
  const reads = new RateLimiter(30, 60_000);
  const requests = new RateLimiter(24, 10 * 60_000);
  app.get('/admin/managers', { preHandler: requireVendor }, async (req) => {
    const admins = await withVendor(
      pool,
      async (db) =>
        (
          await db.query(
            `select name, phone, roles, revision, ${ownerColumn}, false as pending,
         disabled_at is not null as disabled, false as expired, removed_by_owner as removed,
         false as "settingUp", null::timestamptz as "temporaryUntil"
       from vendor_admins
       union all select name, phone, roles, revision, false, true, removed_by_owner,
         expires_at <= now() or attempts>=5, removed_by_owner, setup_hash is not null,
         case when ($1::boolean or issuer=$2) and not removed_by_owner and setup_hash is null
           and expires_at>now() and attempts<5 then expires_at end
       from vendor_enrollments e where not exists(select 1 from vendor_admins a where a.phone=e.phone)
       order by disabled, "canInvite" desc, pending, name`,
            [req.vendor!.canInvite, req.vendor!.id],
          )
        ).rows,
    );
    return { admins: req.vendor!.canInvite ? admins : admins.filter((a) => !a.disabled) };
  });
  // درخواست یک عضو فقط هنگام نمایش یا کپی. هیچ رمزی به فهرست و حافظه مشترک پنل نمی‌رود.
  app.post('/admin/managers/temporary', { preHandler: requireVendor, schema: schema({ revision }) }, async (req, reply) => {
    const actor = req.vendor!;
    if (reads.take(actor.id)) return reply.code(429).send({ error: 'too_many' });
    const { revision: id } = req.body as { revision: string };
    const result = await withVendor(pool, async (db) => {
      const { rows } = await db.query<{ phone: string; revision: string; temporary_hash: string; expires_at: Date }>(
        `select e.phone, e.revision, e.temporary_hash, e.expires_at from vendor_enrollments e
           join vendor_admins issuer on issuer.id=e.issuer
           join vendor_admins viewer on viewer.id=$2
          where e.revision=$1 and not e.removed_by_owner and e.setup_hash is null
            and e.expires_at>clock_timestamp() and e.attempts<5
            and not exists(select 1 from vendor_admins a where a.phone=e.phone)
            and issuer.disabled_at is null and viewer.disabled_at is null and viewer.session_version=$3
            and (issuer.id=(select id from vendor_admins order by created_at, id limit 1) or 'all'=any(issuer.roles))
            and (viewer.id=(select id from vendor_admins order by created_at, id limit 1) or viewer.id=e.issuer)
          for share of e, issuer, viewer`,
        [id, actor.id, req.vendorVersion],
      );
      const row = rows[0];
      if (!row) return null;
      const temporary = temporaryFor(key, row.revision, row.phone);
      // رمزهای ساخته‌شده پیش از این نسخه یا با کلید قبلی قابل بازخوانی نیستند.
      if (!(await verifyPassword(temporary, row.temporary_hash))) return null;
      if (row.expires_at.getTime() <= Date.now()) return null;
      return { temporary, temporaryUntil: row.expires_at };
    });
    if (!result) return reply.code(409).send({ error: 'stale' });
    req.log.info({ admin: actor.id }, 'vendor temporary password viewed');
    return result;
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
        return changeManager(db, key, actor, action, b);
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
