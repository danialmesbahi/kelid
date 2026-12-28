import { randomInt } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { withVendor, type Db, type Pool } from '../db';
import { hashPassword, verifyPassword } from '../auth/password';
import { isPlus, planCapacityError, maxDiscount, normalizeDiscountCode, PLAN_ICONS, type PlanIcon, type FreeLimits, type CodeDiscount } from '@kelid/core/plans';
import { announceCatalog } from '../sync/live';
import { readCatalog, type FullCatalog } from '../billing/catalog';

// شناسه، ترتیب و وضعیت نمایش پلن‌ها ثابت است. مدیریت مدت‌های خرید مستقل است.
const ID = { type: 'string', pattern: '^[a-z]{2,20}$' } as const;
const params = { params: { type: 'object', required: ['id'], properties: { id: ID } } } as const;
const obj = (props: Record<string, object>, required: string[]) => ({ type: 'object', additionalProperties: false, required, properties: props }) as const;

const PLAN_BODY = obj(
  {
    name: { type: 'string', minLength: 1, maxLength: 40 },
    icon: { type: 'string', enum: ['auto', ...Object.keys(PLAN_ICONS)] },
    blurb: { type: 'string', maxLength: 120 },
    seats: { type: 'integer', minimum: 1, maximum: 500 },
    monthly: { type: 'integer', minimum: 0, maximum: 10_000_000_000 },
    annual: { anyOf: [{ type: 'null' }, { type: 'integer', minimum: 1000, maximum: 120_000_000_000 }] },
    fileLimit: { type: 'integer', minimum: 1, maximum: 100000 },
    freeLimits: obj({
      files: { type: 'integer', minimum: 1, maximum: 100000 },
      voice: { type: 'integer', minimum: 0, maximum: 100000 }, links: { type: 'integer', minimum: 0, maximum: 100000 },
    }, ['files', 'voice', 'links']),
    extra: {
      anyOf: [
        { type: 'null' },
        obj({ monthly: { type: 'integer', minimum: 0, maximum: 10_000_000_000 }, max: { type: 'integer', minimum: 2, maximum: 500 } }, ['monthly', 'max']),
      ],
    },
    features: { type: 'array', maxItems: 10, items: { type: 'string', minLength: 1, maxLength: 120 } },
    badge: { anyOf: [{ type: 'null' }, { type: 'string', maxLength: 30 }] },
  },
  ['name', 'blurb', 'seats', 'monthly', 'extra', 'features', 'badge'],
);

const TERM_BODY = obj(
  {
    name: { type: 'string', minLength: 1, maxLength: 30 },
    months: { type: 'integer', minimum: 1, maximum: 36 },
    giftDays: { type: 'integer', minimum: 0, maximum: 365 },
    gift: { type: 'integer', minimum: 0, maximum: 24 },
    off: { type: 'integer', minimum: 0, maximum: 90 },
    hidden: { type: 'boolean' },
  },
  ['name', 'months', 'gift', 'off', 'hidden'],
);

interface PlanIn {
  annual?: number | null;
  fileLimit?: number;
  freeLimits?: FreeLimits;
  name: string;
  icon?: PlanIcon;
  blurb: string;
  seats: number;
  monthly: number;
  extra: { monthly: number; max: number } | null;
  features: string[];
  badge: string | null;
}

interface TermIn {
  name: string;
  months: number;
  gift: number;
  giftDays?: number;
  off: number;
  hidden: boolean;
}

export interface AdminCatalog extends FullCatalog {
  globalCode?: CodeDiscount;
  codeDiscounts: Record<string, CodeDiscount>;
  /** چند دفتر الان روی هر پلن‌اند. */
  offices: Record<string, number>;
}

/** دست‌کم یک پلن و یک مدت فروشی باید بماند؛ وگرنه صفحهٔ خرید و سایت خالی می‌شد. */
class LastOne extends Error {}

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const newId = () => Array.from({ length: 10 }, () => LETTERS[randomInt(LETTERS.length)]).join('');

async function adminCatalog(db: Db): Promise<AdminCatalog> {
  const c = await readCatalog(db);
  const { rows } = await db.query<{ plan: string; n: number }>("select case when kelid_free(o) then 'free' else plan end as plan, count(*)::int as n from offices o group by 1");
  const codes = await db.query<{ id: string | null; code_off: number; code_until: Date; code_limit: number | null }>(
    `select id, code_off, code_until, code_limit from plans where code_until > now()
     union all select null, off, ends_at, code_limit from catalog_discounts where kind = 'code' and ends_at > now()`,
  );
  const codeDiscounts: Record<string, CodeDiscount> = {};
  let globalCode: CodeDiscount | undefined;
  for (const row of codes.rows) {
    const offer = { off: row.code_off, until: row.code_until.toISOString(), perPhone: row.code_limit };
    if (row.id === null) globalCode = offer;
    else codeDiscounts[row.id] = offer;
  }
  return { ...c, globalCode, codeDiscounts, offices: Object.fromEntries(rows.map((r) => [r.plan, r.n])) };
}

async function ensureForSale(db: Db) {
  const { rows } = await db.query<{ p: number; t: number }>(
    `select (select count(*) from plans where not hidden and deleted_at is null)::int as p,
            (select count(*) from terms where not hidden and deleted_at is null)::int as t`,
  );
  if (!rows[0]?.p || rows[0].p < 2 || !rows[0]?.t) throw new LastOne();
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

function planValues(b: PlanIn, id: string): unknown[] | 'bad_name' | 'bad_extra' {
  const name = clean(b.name);
  if (!name) return 'bad_name';
  if ((b.fileLimit !== undefined && !isPlus(id)) || (b.annual && b.annual > b.monthly * 12)) return 'bad_extra';
  if (id === 'free') {
    if (!b.freeLimits || b.freeLimits.voice || b.freeLimits.links || b.monthly || b.seats !== 1 || b.extra) return 'bad_extra';
  } else if (b.freeLimits || b.monthly < 1000) return 'bad_extra';
  if ((b.extra && b.extra.max <= b.seats) || planCapacityError(id, b.seats, b.extra?.max)) return 'bad_extra';
  const features = b.features.map(clean).filter(Boolean);
  const badge = b.badge ? clean(b.badge) || null : null;
  return [name, clean(b.blurb), b.seats, b.monthly, b.extra?.monthly ?? null, b.extra?.max ?? null, features, badge, b.icon ?? null];
}

export function adminCatalogRoutes(app: FastifyInstance, pool: Pool, requireVendor: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>) {
  /** یک تغییر در یک تراکنش؛ اگر چیزی برای فروش نماند همه‌اش برمی‌گردد. */
  const change = async (req: FastifyRequest, reply: FastifyReply, what: string, fn: (db: Db) => Promise<'ok' | 'not_found' | 'bad_name' | 'bad_extra' | 'bad_code'>) => {
    const r = await withVendor(pool, async (db) => {
      // بررسی موجود بودن گزینهٔ خرید و تغییر کاتالوگ حتی بین چند نمونهٔ سرور پشت سر هم انجام شوند.
      await db.query("select pg_advisory_xact_lock(hashtext('kelid:catalog'))");
      const done = await fn(db);
      if (done !== 'ok') return done;
      await ensureForSale(db);
      await announceCatalog(db);
      return adminCatalog(db);
    }).catch((e: unknown) => {
      if (e instanceof LastOne) return 'last' as const;
      throw e;
    });
    if (typeof r === 'string') return reply.status(r === 'not_found' ? 404 : r === 'last' ? 409 : 400).send({ error: r });
    req.log.info({ admin: req.vendor!.id, what, id: (req.params as { id?: string } | undefined)?.id }, 'vendor changed catalog');
    return reply.send(r);
  };

  const nextTermSort = async (db: Db) =>
    (await db.query<{ n: number }>('select coalesce(max(sort), 0)::int + 1 as n from terms')).rows[0]!.n;

  app.get('/admin/catalog', { preHandler: requireVendor }, async () => withVendor(pool, adminCatalog));

  app.post('/admin/plans/:id', { preHandler: requireVendor, schema: { ...params, body: PLAN_BODY } }, async (req, reply) =>
    change(req, reply, 'plan:edit', async (db) => {
      const id = (req.params as { id: string }).id;
      const b = req.body as PlanIn;
      const v = planValues(b, id);
      if (typeof v === 'string') return v;
      const r = await db.query(
        `update plans set name = $2, blurb = $3, seats = $4, monthly = $5, extra_monthly = $6, extra_max = $7, features = $8, badge = $9, icon = coalesce($10, icon),
          free_limit = $11, free_voice = $12, free_links = $13,
          annual = case when $14 then $15 else annual end, file_limit = coalesce($16, file_limit)
          where id = $1 and deleted_at is null`,
        [id, ...v, b.freeLimits?.files ?? null, b.freeLimits?.voice ?? 5, b.freeLimits?.links ?? 10, b.annual !== undefined, b.annual ?? null, b.fileLimit ?? null],
      );
      return r.rowCount ? 'ok' : 'not_found';
    }),
  );

  // ویرایش مشخصات پلن نباید تخفیفی را تغییر دهد یا مهلت آن را از نو شروع کند.
  const discountBody = obj({
    kind: { type: 'string', enum: ['public', 'code'] },
    off: { type: 'integer', minimum: 0, maximum: maxDiscount('code') },
    days: { type: 'integer', minimum: 1, maximum: 365 },
    code: { type: 'string', minLength: 4, maxLength: 64 },
    perPhone: { type: ['integer', 'null'], minimum: 1, maximum: 2_147_483_647 },
  }, ['kind', 'off', 'days']);
  const saveDiscount = async (req: FastifyRequest, reply: FastifyReply) => {
    const { kind, off, days, code, perPhone } = req.body as { kind: 'public' | 'code'; off: number; days: number; code?: string; perPhone?: number | null };
    const { id } = req.params as { id?: string };
    if (id === 'free') return reply.status(400).send({ error: 'bad_discount' });
    if (off > maxDiscount(kind) || (perPhone !== undefined && kind !== 'code')) return reply.status(400).send({ error: 'bad_discount' });
    const normalized = normalizeDiscountCode(code ?? '');
    if (code && (kind !== 'code' || !off || normalized.length < 4 || normalized.length > 64)) return reply.status(400).send({ error: 'bad_code' });
    return change(req, reply, (id ? 'discount:' : 'global-discount:') + kind, async (db) => {
      const until = off ? new Date(Date.now() + days * 86_400_000) : null;
      if (kind === 'public') {
        const saved = id
          ? await db.query('update plans set discount = $2, discount_until = $3 where id = $1 and deleted_at is null', [id, off, until])
          : await db.query("update catalog_discounts set off = $1, ends_at = $2 where kind = 'public'", [off, until]);
        return saved.rowCount ? 'ok' : 'not_found';
      }
      // اگر همان کد را دوباره وارد کردند، ویرایش درصد یا مهلت نباید مصرف‌های قبلی را صفر کند.
      const prev = await db.query<{ code_hash: string; code_limit: number | null }>(
        id
          ? 'select code_hash, code_limit from plans where id = $1 and code_until > now() and deleted_at is null'
          : "select code_hash, code_limit from catalog_discounts where kind = 'code' and ends_at > now()",
        id ? [id] : [],
      );
      const old = prev.rows[0];
      const same = off && old && (!normalized || await verifyPassword(normalized, old.code_hash));
      if (off && !same && !normalized) return 'bad_code';
      const hash = !off ? null : same ? old.code_hash : await hashPassword(normalized);
      const limit = !off ? null : perPhone !== undefined ? perPhone : same ? old.code_limit : 1;
      const result = id
        ? await db.query('update plans set code_off = $2, code_until = $3, code_hash = $4, code_limit = $5 where id = $1 and deleted_at is null', [id, off, until, hash, limit])
        : await db.query("update catalog_discounts set off = $1, ends_at = $2, code_hash = $3, code_limit = $4 where kind = 'code'", [off, until, hash, limit]);
      return result.rowCount ? 'ok' : 'not_found';
    });
  };
  app.post('/admin/plans/:id/discount', { preHandler: requireVendor, schema: { ...params, body: discountBody } }, saveDiscount);
  app.post('/admin/catalog/discount', { preHandler: requireVendor, schema: { body: discountBody } }, saveDiscount);

  app.post('/admin/terms', { preHandler: requireVendor, schema: { body: TERM_BODY } }, async (req, reply) =>
    change(req, reply, 'term:add', async (db) => {
      const b = req.body as TermIn;
      const name = clean(b.name);
      if (!name) return 'bad_name';
      await db.query('insert into terms (id, name, months, gift, off, hidden, gift_days, sort) values ($1, $2, $3, $4, $5, $6, $7, $8)', [
        newId(),
        name,
        b.months,
        b.gift,
        b.off,
        b.hidden,
        b.giftDays ?? 0,
        await nextTermSort(db),
      ]);
      return 'ok';
    }),
  );

  app.post('/admin/terms/:id', { preHandler: requireVendor, schema: { ...params, body: TERM_BODY } }, async (req, reply) =>
    change(req, reply, 'term:edit', async (db) => {
      const b = req.body as TermIn;
      const name = clean(b.name);
      if (!name) return 'bad_name';
      const r = await db.query('update terms set name = $2, months = $3, gift = $4, off = $5, hidden = $6, gift_days = coalesce($7, gift_days) where id = $1 and deleted_at is null', [
        (req.params as { id: string }).id,
        name,
        b.months,
        b.gift,
        b.off,
        b.hidden,
        b.giftDays ?? null,
      ]);
      return r.rowCount ? 'ok' : 'not_found';
    }),
  );

  for (const [action, deleted] of [['delete', true], ['restore', false]] as const) {
    app.post(`/admin/terms/:id/${action}`, { preHandler: requireVendor, schema: params }, async (req, reply) =>
      change(req, reply, `terms:${action}`, async (db) => {
        const { id } = req.params as { id: string };
        const r = await db.query('update terms set deleted_at = case when $2 then now() else null end where id = $1 and (deleted_at is null) = $2', [id, deleted]);
        return r.rowCount ? 'ok' : 'not_found';
      }),
    );
  }

  app.post(
    '/admin/catalog/order',
    {
      preHandler: requireVendor,
      schema: { body: obj({ kind: { type: 'string', enum: ['terms'] }, ids: { type: 'array', minItems: 1, maxItems: 100, items: ID } }, ['kind', 'ids']) },
    },
    async (req, reply) =>
      change(req, reply, 'order', async (db) => {
        const { ids } = req.body as { ids: string[] };
        await db.query(`update terms k set sort = o.n from unnest($1::text[]) with ordinality as o(id, n) where k.id = o.id`, [ids]);
        return 'ok';
      }),
  );
}
