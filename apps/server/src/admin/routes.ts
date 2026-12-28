import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { magRoutes } from './mag';
import { magAccess, hasRole, type VendorAccess, type VendorSection } from '@kelid/core/vendorAccess';
import { CATALOG_ID, type PlanId } from '@kelid/core/plans';
import { toEnDigits, toFaDigits } from '@kelid/core/persian';
import { withVendor, type Db, type Pool } from '../db';
import { officeUsage } from '../sync/usage';
import { PASSWORD_MAX, verifyPassword } from '../auth/password';
import { normalizePhone } from '../auth/phone';
import { RateLimiter } from '../auth/rateLimit';
import { accessExpiry, deriveKey, readToken, signToken } from '../auth/tokens';
import { securityHeaders } from '../headers';
import type { LiveHub } from '../sync/live';
import { FILES_BODY_LIMIT, filesSchema, parseFiles, type FileIn, type SupportFiles } from '../support/files';
import { seatsUsed } from '../billing/routes';
import { readCatalog } from '../billing/catalog';
import { adminCatalogRoutes } from './catalog';
import { forgetDevice, isDeviceOrigin, readDevice, rememberDevice } from './devices';
import { securityRoutes } from './security';
import { checkTotp } from './totp';
import { managerRoutes } from './managers';
import { invitationRoutes, ownerColumn } from './invitations';

// پنل فروشنده: تیم بوملک دفترها، اشتراک‌ها و پرداخت‌ها را می‌بیند، تمدید یا معلق می‌کند و یادداشت پشتیبانی می‌گذارد.
// ورودش از دفترها جداست (جدول vendor_admins، کلید امضای جدا، رمز + کد دومرحله‌ای) و اولین حساب را خط فرمان می‌سازد.

export const VENDOR_TTL = 8 * 60 * 60;
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;
const ENDING_DAYS = 7;

export interface VendorAdmin extends VendorAccess {
  id: string;
  name: string;
  phone: string;
  canInvite: boolean;
}

declare module 'fastify' {
  interface FastifyRequest {
    vendor: VendorAdmin | null;
    vendorVersion: number;
    vendorDevice?: string;
    vendorExpiry: number;
  }
}

export interface AdminOptions {
  corsOrigins: string[];
  pool: Pool;
  jwtSecret: string;
  hub: LiveHub;
  files: SupportFiles;
}

// هر ۲۵ ثانیه یک خط خالی تا پراکسی‌ها اتصال را نبندند؛ همان لحظه غیرفعال بودن حساب هم دوباره بررسی می‌شود.
const VENDOR_BEAT_MS = 25_000;

export type OfficeStatus = 'trial' | 'active' | 'ending' | 'expired' | 'suspended';
const STATUSES: OfficeStatus[] = ['trial', 'active', 'ending', 'expired', 'suspended'];

// وضعیت دفتر به همان ترتیبی که برنامهٔ دفتر نشان می‌دهد: معلق، تمام‌شده، رو به پایان، آزمایشی، فعال.
const STATUS_SQL = `case when o.suspended_at is not null then 'suspended'
  when kelid_free(o) then 'active'
  when o.expires_at <= now() then 'expired'
  when o.expires_at <= now() + interval '${ENDING_DAYS} days' then 'ending'
  when o.trial then 'trial' else 'active' end`;

const UUID_PATTERN = '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
const idParams = { params: { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: UUID_PATTERN } } } } as const;
const body = (props: Record<string, object>, required: string[]) => ({ type: 'object', additionalProperties: false, required, properties: props }) as const;

// بررسی رمز به‌تنهایی اجازهٔ ساخت نشست نمی‌دهد. قفل حساب بین هر دو مسیر مشترک است.
async function checkAdminPassword(db: Db, phone: string | null, password: string) {
  const { rows } = await db.query<{
    id: string;
    name: string;
    phone: string;
    canInvite: boolean;
    roles: VendorAdmin['roles'];
    session_version: number;
    password_hash: string;
    totp_secret: string;
    totp_last_step: string;
    locked: number;
  }>(
    `select id, name, phone, roles, ${ownerColumn}, session_version, password_hash, totp_secret, totp_last_step,
            greatest(0, ceil(extract(epoch from locked_until - now())))::int as locked
       from vendor_admins where phone = $1 and disabled_at is null for update`,
    [phone ?? ''],
  );
  const a = rows[0];
  // شماره‌ای که حساب ندارد هم همان‌قدر وقت می‌برد تا از زمان پاسخ چیزی معلوم نشود.
  if (!a) {
    await verifyPassword(password, null);
    return { error: 'bad_login' as const };
  }
  if (a.locked > 0) return { error: 'locked' as const, retryAfter: a.locked };
  if (!(await verifyPassword(password, a.password_hash))) return failedLogin(db, a.id);
  return { account: a };
}

async function failedLogin(db: Db, id: string) {
  await db.query(
    `update vendor_admins set failed_logins = failed_logins + 1,
            locked_until = case when failed_logins + 1 >= $2 then now() + make_interval(mins => $3) end
      where id = $1`,
    [id, MAX_FAILS, LOCK_MINUTES],
  );
  return { error: 'bad_login' as const };
}

async function confirmManager(db: Db, owner: VendorAdmin, version: number, password: string) {
  const checked = await checkAdminPassword(db, owner.phone, password);
  if (checked.error) return checked.error;
  const a = checked.account;
  if (!hasRole(a, 'all') || a.id !== owner.id || a.session_version !== version) return 'forbidden' as const;
  return null;
}

async function authenticate(db: Db, phone: string | null, password: string, code: string) {
  const checked = await checkAdminPassword(db, phone, password);
  if (checked.error) return checked;
  const a = checked.account;
  const step = checkTotp(a.totp_secret, code, Number(a.totp_last_step));
  if (step === null) return failedLogin(db, a.id);
  await db.query('update vendor_admins set failed_logins = 0, locked_until = null, totp_last_step = $2, last_login_at = now() where id = $1', [
    a.id,
    step,
  ]);
  return { version: a.session_version, admin: { id: a.id, name: a.name, phone: a.phone, canInvite: a.canInvite, roles: a.roles } };
}

// مسیر تازه تا تعیین دسترسی، بسته است. تغییر رمز و عامل دوم فقط برای خود حساب است.
const sectionByRoute = new Map<string, VendorSection>([
  ['offices', 'offices'], ['payments', 'payments'], ['tickets', 'tickets'],
  ['plans', 'plans'], ['terms', 'plans'], ['catalog', 'plans'], ['errors', 'beta'], ['feedback', 'beta'],
]);
function allowed(admin: VendorAdmin, route: string) {
  if (['/admin/me','/admin/logout','/admin/stats','/admin/events','/admin/password','/admin/factor/setup','/admin/factor/confirm'].includes(route)) return true;
  if (route === '/admin/plan-names') return hasRole(admin, 'offices') || hasRole(admin, 'payments');
  const group = route.split('/')[2] ?? '';
  if (group === 'mag') return !!magAccess(admin);
  if (group === 'managers') return hasRole(admin, 'all');
  const section = sectionByRoute.get(group);
  return !!section && hasRole(admin, section);
}

async function paymentStats(db: Db) {
  const { rows } = await db.query<{ day: string; revenue: string; count: number; total: string }>(
    `with days as (
       select (now() at time zone 'Asia/Tehran')::date - n as day from generate_series(0, 29) n
     ), daily as (
       select (paid_at at time zone 'Asia/Tehran')::date as day, sum(amount) as revenue, count(*)::int as count
       from payments where status = 'paid' and paid_at <= now()
         and paid_at >= (select min(day) from days)::timestamp at time zone 'Asia/Tehran'
       group by 1
     )
     select days.day::text as day, coalesce(revenue, 0) as revenue, coalesce(count, 0) as count,
            (select coalesce(sum(amount), 0) from payments where status = 'paid') as total
     from days left join daily using (day) order by days.day`,
  );
  const revenueDays = rows.map((r) => ({ day: r.day, revenue: Number(r.revenue) / 10, count: r.count }));
  return {
    revenueDays,
    revenue30: revenueDays.reduce((sum, d) => sum + d.revenue, 0),
    payments30: revenueDays.reduce((sum, d) => sum + d.count, 0),
    revenueTotal: Number(rows[0]!.total) / 10,
  };
}

export async function adminRoutes(app: FastifyInstance, { pool, jwtSecret, hub, files, corsOrigins }: AdminOptions) {
  const key = deriveKey(jwtSecret, 'vendor');
  const loginByIp = new RateLimiter(10, 10 * 60_000);

  const session = (admin: VendorAdmin, version: number) => ({
    token: signToken(key, { sub: admin.id, typ: 'vendor', ver: String(version) }, VENDOR_TTL),
    expiresIn: VENDOR_TTL,
    admin,
  });

  async function resolveSession(req: FastifyRequest) {
    const h = req.headers.authorization;
    if (!h?.startsWith('Bearer ')) return;
    const token = h.slice(7);
    if (token.startsWith('device.')) {
      if (!isDeviceOrigin(req.headers.origin, corsOrigins)) return;
      req.vendorDevice = token.slice(7);
      return readDevice(pool, req, req.vendorDevice);
    }
    const p = readToken(key, token);
    if (!p || p.typ !== 'vendor' || typeof p.sub !== 'string') return;
    const id = p.sub;
    const version = Number(p.ver ?? 0);
    if (!Number.isSafeInteger(version)) return;
    // حسابی که غیرفعال شد همان لحظه بیرون می‌افتد، نه بعد از پایان عمر توکن.
    const admin = await withVendor(pool, async (db) => {
      const { rows } = await db.query<VendorAdmin>(`select id, name, phone, roles, ${ownerColumn} from vendor_admins where id = $1 and disabled_at is null and session_version = $2`, [id, version]);
      return rows[0];
    });
    if (admin) return { admin, version, expiry: accessExpiry(token) };
  }

  const requireVendor = async (req: FastifyRequest, reply: FastifyReply) => {
    const found = await resolveSession(req);
    if (!found) return reply.status(401).send({ error: 'unauthorized' });
    const { admin, version, expiry } = found;
    req.vendorExpiry = expiry;
    if (!allowed(admin, req.routeOptions.url ?? '')) return reply.status(403).send({ error: 'forbidden' });
    req.vendor = admin;
    req.vendorVersion = version;
  };

  void app.register(async (mag) => magRoutes(mag, pool, requireVendor));
  adminCatalogRoutes(app, pool, requireVendor);
  securityRoutes(app, pool, jwtSecret, requireVendor, authenticate);
  managerRoutes(app, pool, requireVendor, confirmManager, deriveKey(jwtSecret, 'vendor-temporary'));
  invitationRoutes(app, pool, jwtSecret, session);

  app.post(
    '/admin/login',
    {
      schema: {
        body: body(
          { phone: { type: 'string', maxLength: 30 }, password: { type: 'string', maxLength: PASSWORD_MAX }, code: { type: 'string', maxLength: 12 }, remember: { type: 'boolean' } },
          ['phone', 'password', 'code'],
        ),
      },
    },
    async (req, reply) => {
      const wait = loginByIp.take(req.ip);
      if (wait) return reply.status(429).header('retry-after', String(wait)).send({ error: 'too_many', retryAfter: wait });
      const b = req.body as { phone: string; password: string; code: string; remember?: boolean };
      if (b.remember && !isDeviceOrigin(req.headers.origin, corsOrigins)) return reply.code(403).send({ error: 'forbidden' });
      const phone = normalizePhone(b.phone);
      const code = toEnDigits(b.code).replace(/\s/g, '');

      const out = await withVendor(pool, (db) => authenticate(db, phone, b.password, code));

      if ('admin' in out) {
        req.log.info({ admin: out.admin.id }, 'vendor login');
        reply.header('cache-control', 'no-store');
        if (b.remember) return rememberDevice(pool, req, reply, out.admin, out.version);
        return session(out.admin, out.version);
      }
      if (out.error === 'locked') return reply.status(429).header('retry-after', String(out.retryAfter)).send({ error: 'locked', retryAfter: out.retryAfter });
      return reply.status(401).send({ error: 'bad_login' });
    },
  );

  app.post('/admin/logout', { preHandler: requireVendor }, async (req, reply) => {
    if (req.vendorDevice) await forgetDevice(pool, reply, req.vendorDevice);
    return reply.code(204).send();
  });

  app.get('/admin/me', { preHandler: requireVendor }, async (req) => ({ admin: req.vendor }));

  /**
   * اتصال زندهٔ پنل (Server-Sent Events): هر بار دفتری، عضوی، دعوتی، پرداختی یا یادداشتی عوض شد فقط شناسهٔ دفتر می‌آید
   * و پنل همان صفحه‌ای را که باز است بی‌صدا تازه می‌کند. داده از این راه نمی‌آید؛ هر خواندن همچنان از مسیرهای پنل می‌گذرد.
   * عمر اتصال از توکنش بیشتر نیست و حساب غیرفعال‌شده همان لحظه (یا حداکثر با ضربان بعدی) قطع می‌شود.
   */
  app.get('/admin/events', { preHandler: requireVendor }, async (req, reply) => {
    const admin = req.vendor!.id;
    if (!hub.hasVendorRoom(admin)) return reply.status(503).header('retry-after', '30').send({ error: 'busy' });
    await hub.ready();
    const ttl = req.vendorExpiry - Date.now();
    if (ttl <= 0) return reply.status(401).send({ error: 'unauthorized' });

    reply.hijack();
    const res = reply.raw;
    const head: Record<string, string> = { ...securityHeaders };
    for (const [k, v] of Object.entries(reply.getHeaders())) if (typeof v === 'string') head[k] = v;
    res.writeHead(200, { ...head, 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
    res.write('retry: 2000\n: ready\n\n');

    let open = true;
    const close = () => {
      if (!open) return;
      open = false;
      clearInterval(beat);
      clearTimeout(expire);
      remove();
      res.end();
    };
    const beat = setInterval(() => {
      if (!open) return;
      res.write(': \n\n');
      resolveSession(req).then(
        (r) => r || close(),
        () => {},
      );
    }, VENDOR_BEAT_MS);
    // Reconnect long-lived device streams periodically without exceeding the timer limit.
    const expire = setTimeout(close, Math.min(ttl, VENDOR_TTL * 1000));
    const remove = hub.addVendor({ admin, changed: (ids) => open && res.write(`data: ${JSON.stringify({ o: hasRole(req.vendor!, 'offices') ? ids : [] })}\n\n`), close });
    req.raw.on('close', close);
    res.on('error', close);
  });

  app.get('/admin/plan-names', { preHandler: requireVendor }, async () =>
    withVendor(pool, async (db) => {
      const { plans, terms } = await readCatalog(db);
      return {
        plans: plans.map(({ id, name, seats, deleted, hidden, icon, extra }) => ({ id, name, seats, deleted, hidden, icon, maxSeats: extra?.max })),
        terms: terms.map(({ id, name }) => ({ id, name })),
      };
    }),
  );

  app.get('/admin/stats', { preHandler: requireVendor }, async (req) =>
    withVendor(pool, async (db) => {
      const { rows } = await db.query<Record<OfficeStatus | 'offices' | 'fresh' | 'pilot', number>>(
        `select count(*)::int as offices,
                count(*) filter (where s = 'trial')::int as trial,
                count(*) filter (where s = 'active')::int as active,
                count(*) filter (where s = 'ending')::int as ending,
                count(*) filter (where s = 'expired')::int as expired,
                count(*) filter (where s = 'suspended')::int as suspended,
                count(*) filter (where created_at > now() - interval '30 days')::int as fresh,
                count(*) filter (where pilot)::int as pilot
           from (select ${STATUS_SQL} as s, o.created_at, o.pilot from offices o) x`,
      );
      // امروز و ۲۹ روز تقویمی پیش از آن در تهران؛ روزهای بی‌پرداخت هم در نمودار می‌مانند.
      const finance = hasRole(req.vendor!, 'payments') ? await paymentStats(db) : {};
      const beta = await db.query<{ feedback: number; errors: number; tickets: number }>(
        `select (select count(*) from feedback where done_at is null)::int as feedback,
                (select count(distinct fingerprint) from client_errors where resolved_at is null)::int as errors,
                (select count(*) from support_tickets where status = 'open')::int as tickets`,
      );
      const admin = req.vendor!;
      return {
        ...(hasRole(admin, 'offices') && rows[0]),
        ...(hasRole(admin, 'beta') && { openFeedback: beta.rows[0]!.feedback, openErrors: beta.rows[0]!.errors }),
        ...(hasRole(admin, 'tickets') && { openTickets: beta.rows[0]!.tickets }),
        ...finance,
      };
    }),
  );

  app.get(
    '/admin/offices',
    {
      preHandler: requireVendor,
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: { q: { type: 'string', maxLength: 100 }, status: { type: 'string', enum: STATUSES }, pilot: { type: 'boolean' } },
        },
      },
    },
    async (req) => {
      const { q = '', status, pilot } = req.query as { q?: string; status?: OfficeStatus; pilot?: boolean };
      const term = searchTerm(q);
      return withVendor(pool, async (db) => {
        const { rows } = await db.query<OfficeRow>(
          `select * from (select ${OFFICE_COLS} from offices o ${MANAGER_JOIN}) x
            where ($1::text is null or x.status = $1) and ($4::boolean is null or x.pilot = $4)
              and ($2::text = '' or translate(x.name, 'يك', 'یک') ilike '%' || $2 || '%' escape '\\'
                   or exists (select 1 from users u where u.office_id = x.id and u.phone like '%' || $3 || '%' and $3 <> ''))
            order by x.created_at desc limit 300`,
          [status ?? null, term.text, term.digits, pilot ?? null],
        );
        return { offices: rows.map((o) => officeOut(o, req.vendor!)) };
      });
    },
  );

  app.get('/admin/offices/:id', { preHandler: requireVendor, schema: idParams }, async (req, reply) => {
    const { id } = req.params as { id: string };
    return sendOffice(id, req.vendor!, reply);
  });

  app.post(
    '/admin/offices/:id/extend',
    {
      preHandler: requireVendor,
      schema: {
        ...idParams,
        body: body(
          {
            days: { type: 'integer', minimum: 1, maximum: 1095 },
            plan: { type: 'string', pattern: CATALOG_ID.source },
            trial: { type: 'boolean' },
            note: { type: 'string', minLength: 1, maxLength: 500 },
          },
          ['days', 'plan', 'trial', 'note'],
        ),
      },
    },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const b = req.body as { days: number; plan: PlanId; trial: boolean; note: string };
      const note = b.note.trim();
      if (!note) return reply.status(400).send({ error: 'bad_note' });
      const r = await withVendor(pool, async (db) => {
        // پلن پنهان هم دستی داده می‌شود (مثلاً پلن ویژهٔ یک دفتر)؛ حذف‌شده نه.
        const plan = (await readCatalog(db)).plans.find((p) => p.id === b.plan && p.id !== 'free' && !p.deleted);
        if (!plan) return 'no_plan' as const;
        const found = await db.query('select 1 from offices where id = $1 for update', [id]);
        if (!found.rowCount) return 'not_found' as const;
        const used = await seatsUsed(db, id);
        if ((plan.extra?.max ?? plan.seats) < used) return 'too_small' as const;
        await db.query(
          // نفرات اضافهٔ خریده‌شدهٔ «دفتر بزرگ» با تمدید دستی از دست نمی‌رود.
          `update offices set plan = $2, seats = least($6, greatest($3, seats)), trial = $4,
                  expires_at = (case when trial and not $4 then now() else greatest(expires_at, now()) end)
                               + make_interval(days => $5)
            where id = $1`,
          [id, plan.id, Math.max(used, plan.seats), b.trial, b.days, plan.extra?.max ?? plan.seats],
        );
        const text = `تمدید ${toFaDigits(b.days)} روزه، پلن ${plan.name}${b.trial ? ' (آزمایشی)' : ''}: ${note}`;
        await addNote(db, id, req.vendor!.id, 'extend', text);
        return 'ok' as const;
      });
      if (r !== 'ok') return reply.status(r === 'not_found' ? 404 : 409).send({ error: r });
      req.log.info({ admin: req.vendor!.id, office: id, days: b.days, plan: b.plan }, 'vendor extended office');
      return sendOffice(id, req.vendor!, reply);
    },
  );

  app.post(
    '/admin/offices/:id/suspend',
    { preHandler: requireVendor, schema: { ...idParams, body: body({ reason: { type: 'string', minLength: 1, maxLength: 500 } }, ['reason']) } },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const reason = (req.body as { reason: string }).reason.trim();
      if (!reason) return reply.status(400).send({ error: 'bad_note' });
      const r = await withVendor(pool, async (db) => {
        const { rowCount } = await db.query('update offices set suspended_at = now(), suspend_reason = $2 where id = $1 and suspended_at is null', [
          id,
          reason,
        ]);
        if (!rowCount) return (await db.query('select 1 from offices where id = $1', [id])).rowCount ? ('already' as const) : ('not_found' as const);
        await addNote(db, id, req.vendor!.id, 'suspend', reason);
        return 'ok' as const;
      });
      if (r !== 'ok') return reply.status(r === 'not_found' ? 404 : 409).send({ error: r });
      req.log.info({ admin: req.vendor!.id, office: id }, 'vendor suspended office');
      return sendOffice(id, req.vendor!, reply);
    },
  );

  app.post(
    '/admin/offices/:id/resume',
    { preHandler: requireVendor, schema: { ...idParams, body: body({ note: { type: 'string', maxLength: 500 } }, []) } },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const note = ((req.body as { note?: string } | undefined)?.note ?? '').trim();
      const r = await withVendor(pool, async (db) => {
        const { rowCount } = await db.query('update offices set suspended_at = null, suspend_reason = null where id = $1 and suspended_at is not null', [id]);
        if (!rowCount) return (await db.query('select 1 from offices where id = $1', [id])).rowCount ? ('already' as const) : ('not_found' as const);
        await addNote(db, id, req.vendor!.id, 'resume', note || 'تعلیق برداشته شد');
        return 'ok' as const;
      });
      if (r !== 'ok') return reply.status(r === 'not_found' ? 404 : 409).send({ error: r });
      req.log.info({ admin: req.vendor!.id, office: id }, 'vendor resumed office');
      return sendOffice(id, req.vendor!, reply);
    },
  );

  app.post(
    '/admin/offices/:id/notes',
    { preHandler: requireVendor, schema: { ...idParams, body: body({ body: { type: 'string', minLength: 1, maxLength: 2000 } }, ['body']) } },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const text = (req.body as { body: string }).body.trim();
      if (!text) return reply.status(400).send({ error: 'bad_note' });
      const ok = await withVendor(pool, async (db) => {
        if (!(await db.query('select 1 from offices where id = $1', [id])).rowCount) return false;
        await addNote(db, id, req.vendor!.id, 'note', text);
        return true;
      });
      if (!ok) return reply.status(404).send({ error: 'not_found' });
      return sendOffice(id, req.vendor!, reply);
    },
  );

  // دفتر آزمایشی (pilot): دفترهای بتا که هر هفته با آن‌ها حرف می‌زنیم؛ فقط برچسب پنل است و در برنامهٔ دفتر اثری ندارد.
  app.post(
    '/admin/offices/:id/pilot',
    { preHandler: requireVendor, schema: { ...idParams, body: body({ pilot: { type: 'boolean' } }, ['pilot']) } },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const { pilot } = req.body as { pilot: boolean };
      const ok = await withVendor(pool, async (db) => {
        const { rowCount } = await db.query('update offices set pilot = $2 where id = $1 and pilot <> $2', [id, pilot]);
        if (!rowCount) return (await db.query('select 1 from offices where id = $1', [id])).rowCount ? 'same' : 'not_found';
        await addNote(db, id, req.vendor!.id, 'note', pilot ? 'به دفترهای آزمایشی (بتا) اضافه شد' : 'از دفترهای آزمایشی (بتا) بیرون آمد');
        return 'ok';
      });
      if (ok === 'not_found') return reply.status(404).send({ error: 'not_found' });
      return sendOffice(id, req.vendor!, reply);
    },
  );

  app.get(
    '/admin/feedback',
    {
      preHandler: requireVendor,
      schema: { querystring: { type: 'object', additionalProperties: false, properties: { status: { type: 'string', enum: ['open', 'done'] } } } },
    },
    async (req) => {
      const { status = 'open' } = req.query as { status?: 'open' | 'done' };
      return withVendor(pool, async (db) => {
        const { rows } = await db.query<FeedbackRow>(
          `select f.id, f.kind, f.body, f.page, f.app_version, f.platform, f.created_at, f.done_at,
                  o.id as office_id, o.name as office_name, o.pilot, u.name as user_name, u.phone as user_phone, u.role as user_role
             from feedback f join offices o on o.id = f.office_id join users u on u.id = f.user_id
            where (f.done_at is null) = ($1 = 'open')
            order by f.created_at desc limit 300`,
          [status],
        );
        return { feedback: rows.map(feedbackOut) };
      });
    },
  );

  app.post(
    '/admin/feedback/:office/:id',
    {
      preHandler: requireVendor,
      schema: {
        params: {
          type: 'object',
          required: ['office', 'id'],
          properties: { office: { type: 'string', pattern: UUID_PATTERN }, id: { type: 'string', pattern: UUID_PATTERN } },
        },
        body: body({ done: { type: 'boolean' } }, ['done']),
      },
    },
    async (req, reply) => {
      const { office, id } = req.params as { office: string; id: string };
      const { done } = req.body as { done: boolean };
      const found = await withVendor(pool, async (db) => {
        const { rowCount } = await db.query(
          'update feedback set done_at = case when $3 then coalesce(done_at, now()) else null end where office_id = $1 and id = $2',
          [office, id, done],
        );
        return rowCount;
      });
      if (!found) return reply.status(404).send({ error: 'not_found' });
      return reply.status(204).send();
    },
  );

  app.get(
    '/admin/errors',
    {
      preHandler: requireVendor,
      schema: { querystring: { type: 'object', additionalProperties: false, properties: { status: { type: 'string', enum: ['open', 'resolved'] } } } },
    },
    async (req) => {
      const { status = 'open' } = req.query as { status?: 'open' | 'resolved' };
      // یک باگ در چند دفتر یک ردیف است: جمع تکرارها، تعداد دفترها و تازه‌ترین نمونه.
      return withVendor(pool, async (db) => {
        const { rows } = await db.query<ErrorRow>(
          `select e.fingerprint, sum(e.count)::bigint as count, count(*)::int as offices, min(e.first_seen) as first_seen, max(e.last_seen) as last_seen,
                  (array_agg(e.message order by e.last_seen desc))[1] as message,
                  (array_agg(e.stack order by e.last_seen desc))[1] as stack,
                  (array_agg(e.page order by e.last_seen desc))[1] as page,
                  (array_agg(e.app_version order by e.last_seen desc))[1] as app_version,
                  (array_agg(e.platform order by e.last_seen desc))[1] as platform,
                  (array_agg(json_build_object('id', o.id, 'name', o.name) order by e.last_seen desc))[1:5] as recent
             from client_errors e join offices o on o.id = e.office_id
            where (e.resolved_at is null) = ($1 = 'open')
            group by e.fingerprint
            order by max(e.last_seen) desc limit 200`,
          [status],
        );
        return { errors: rows.map(errorOut) };
      });
    },
  );

  app.post(
    '/admin/errors/:fp',
    {
      preHandler: requireVendor,
      schema: {
        params: { type: 'object', required: ['fp'], properties: { fp: { type: 'string', pattern: '^[0-9a-f]{16}$' } } },
        body: body({ resolved: { type: 'boolean' } }, ['resolved']),
      },
    },
    async (req, reply) => {
      const { fp } = req.params as { fp: string };
      const { resolved } = req.body as { resolved: boolean };
      const n = await withVendor(pool, async (db) => {
        const { rowCount } = await db.query('update client_errors set resolved_at = case when $2 then now() else null end where fingerprint = $1', [fp, resolved]);
        return rowCount;
      });
      if (!n) return reply.status(404).send({ error: 'not_found' });
      req.log.info({ admin: req.vendor!.id, fingerprint: fp, resolved }, 'vendor marked client error');
      return reply.status(204).send();
    },
  );

  // پشتیبانی: صف تیکت‌ها. «باز» = منتظر پاسخ ما؛ پاسخ ما تیکت را «پاسخ داده‌شده» می‌کند و به دستگاه‌های دفتر خبر می‌دهد.
  const ticketParams = {
    type: 'object',
    required: ['office', 'id'],
    properties: { office: { type: 'string', pattern: UUID_PATTERN }, id: { type: 'string', pattern: UUID_PATTERN } },
  } as const;

  const ticketDetail = async (db: Db, office: string, id: string) => {
    const t = await db.query<AdminTicketRow>(`${TICKET_SELECT} where t.office_id = $1 and t.id = $2`, [office, id]);
    if (!t.rows[0]) return null;
    const m = await db.query<{ id: string; body: string; created_at: Date; admin_name: string | null; user_name: string | null }>(
      `select m.id, m.body, m.created_at, a.name as admin_name, u.name as user_name
         from support_messages m left join vendor_admins a on a.id = m.admin_id left join users u on u.id = m.user_id
        where m.office_id = $1 and m.ticket_id = $2 order by m.created_at, m.id`,
      [office, id],
    );
    const attached = await files.ofTicket(db, office, id);
    return {
      ticket: adminTicketOut(t.rows[0]),
      messages: m.rows.map((r) => ({
        id: r.id,
        body: r.body,
        from: r.admin_name === null ? 'user' : 'support',
        author: r.admin_name ?? r.user_name ?? '',
        createdAt: r.created_at.toISOString(),
        files: attached.get(r.id) ?? [],
      })),
    };
  };

  app.get(
    '/admin/tickets',
    {
      preHandler: requireVendor,
      schema: { querystring: { type: 'object', additionalProperties: false, properties: { status: { type: 'string', enum: ['open', 'answered', 'closed'] } } } },
    },
    async (req) => {
      const { status = 'open' } = req.query as { status?: string };
      return withVendor(pool, async (db) => {
        // صف باز از قدیمی‌ترین: کسی که بیشتر منتظر مانده اول.
        const order = status === 'open' ? 'asc' : 'desc';
        const { rows } = await db.query<AdminTicketRow>(`${TICKET_SELECT} where t.status = $1 order by t.updated_at ${order} limit 300`, [status]);
        return { tickets: rows.map(adminTicketOut) };
      });
    },
  );

  app.get('/admin/tickets/:office/:id', { preHandler: requireVendor, schema: { params: ticketParams } }, async (req, reply) => {
    const { office, id } = req.params as { office: string; id: string };
    const out = await withVendor(pool, (db) => ticketDetail(db, office, id));
    if (!out) return reply.status(404).send({ error: 'not_found' });
    return out;
  });

  app.post(
    '/admin/tickets/:office/:id/messages',
    {
      preHandler: requireVendor,
      bodyLimit: FILES_BODY_LIMIT,
      schema: { params: ticketParams, body: body({ body: { type: 'string', minLength: 1, maxLength: 4000 }, files: filesSchema }, ['body']) },
    },
    async (req, reply) => {
      const { office, id } = req.params as { office: string; id: string };
      const b = req.body as { body: string; files?: FileIn[] };
      const text = b.body.trim();
      if (!text) return reply.status(400).send({ error: 'empty' });
      const parsed = parseFiles(b.files);
      if (typeof parsed === 'string') return reply.status(400).send({ error: parsed });
      const exists = await withVendor(pool, (db) => db.query('select 1 from support_tickets where office_id = $1 and id = $2', [office, id]));
      if (!exists.rowCount) return reply.status(404).send({ error: 'not_found' });
      const uploaded = await files.upload(office, parsed);
      const out = await withVendor(pool, async (db) => {
        const { rowCount } = await db.query(
          "update support_tickets set status = 'answered', unread = true, updated_at = now() where office_id = $1 and id = $2",
          [office, id],
        );
        if (!rowCount) return null;
        const mid = randomUUID();
        await db.query('insert into support_messages (office_id, id, ticket_id, admin_id, body) values ($1, $2, $3, $4, $5)', [office, mid, id, req.vendor!.id, text]);
        await files.insert(db, office, id, mid, uploaded);
        return ticketDetail(db, office, id);
      });
      if (!out) return reply.status(404).send({ error: 'not_found' });
      return out;
    },
  );

  app.get(
    '/admin/tickets/:office/:id/files/:file',
    { preHandler: requireVendor, schema: { params: { ...ticketParams, required: ['office', 'id', 'file'], properties: { ...ticketParams.properties, file: { type: 'string', pattern: UUID_PATTERN } } } } },
    async (req, reply) => {
      const { office, id, file } = req.params as { office: string; id: string; file: string };
      const f = await withVendor(pool, (db) => files.find(db, office, id, file));
      return files.send(reply, f);
    },
  );

  app.post(
    '/admin/tickets/:office/:id/status',
    { preHandler: requireVendor, schema: { params: ticketParams, body: body({ status: { type: 'string', enum: ['open', 'answered', 'closed'] } }, ['status']) } },
    async (req, reply) => {
      const { office, id } = req.params as { office: string; id: string };
      const { status } = req.body as { status: string };
      const out = await withVendor(pool, async (db) => {
        const { rowCount } = await db.query('update support_tickets set status = $3, updated_at = now() where office_id = $1 and id = $2', [office, id, status]);
        if (!rowCount) return null;
        return ticketDetail(db, office, id);
      });
      if (!out) return reply.status(404).send({ error: 'not_found' });
      return out;
    },
  );

  app.get(
    '/admin/payments',
    {
      preHandler: requireVendor,
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: { status: { type: 'string', enum: ['paid', 'pending', 'failed', 'canceled'] } },
        },
      },
    },
    async (req) => {
      const { status } = req.query as { status?: string };
      return withVendor(pool, async (db) => {
        const { rows } = await db.query<PaymentRow & { office_id: string; office_name: string }>(
          `select ${PAYMENT_COLS}, p.office_id, o.name as office_name
             from payments p join offices o on o.id = p.office_id
            where $1::text is null or ${PAYMENT_STATUS_SQL} = $1
            order by p.created_at desc limit 300`,
          [status ?? null],
        );
        return { payments: rows.map((r) => ({ ...paymentOut(r), office: { id: r.office_id, name: r.office_name } })) };
      });
    },
  );

  /** پاسخ یکسان برای باز کردن دفتر و بعد از هر تغییر در پنل. */
  async function sendOffice(id: string, admin: VendorAdmin, reply: FastifyReply) {
    const detail = await withVendor(pool, async (db) => {
      const o = await db.query<OfficeRow>(`select ${OFFICE_COLS} from offices o ${MANAGER_JOIN} where o.id = $1`, [id]);
      if (!o.rows[0]) return null;
      return { office: officeOut(o.rows[0], admin), ...(await officeDetail(db, id, admin)) };
    });
    if (!detail) return reply.status(404).send({ error: 'not_found' });
    const usage = await officeUsage(pool, detail.office.id);
    return reply.send({ ...detail, usage });
  }
}

async function addNote(db: Db, officeId: string, adminId: string, kind: 'note' | 'extend' | 'suspend' | 'resume', text: string) {
  await db.query('insert into vendor_notes (office_id, id, admin_id, kind, body) values ($1, $2, $3, $4, $5)', [officeId, randomUUID(), adminId, kind, text]);
}

const OFFICE_COLS = `o.id, o.name, o.pilot, case when kelid_free(o) then 'free' else o.plan end as plan,
  o.trial and not kelid_free(o) as trial, o.expires_at, case when kelid_free(o) then 1 else o.seats end as seats, o.created_at, o.suspended_at, o.suspend_reason, ${STATUS_SQL} as status,
  (select count(*) from users u where u.office_id = o.id and u.removed_at is null)::int as members,
  (select max(d.last_seen_at) from devices d join users u on u.id = d.user_id where u.office_id = o.id and d.revoked_at is null) as last_seen_at,
  (select coalesce(sum(p.amount), 0) from payments p where p.office_id = o.id and p.status = 'paid') as paid_total,
  m.name as manager_name, m.phone as manager_phone`;

// مدیر اول دفتر (سازندهٔ آن) به‌عنوان طرف تماس پشتیبانی.
const MANAGER_JOIN = `left join lateral (select name, phone from users u where u.office_id = o.id and u.role = 'manager' and u.removed_at is null
  order by u.created_at limit 1) m on true`;

interface OfficeRow {
  id: string;
  name: string;
  pilot: boolean;
  plan: string;
  trial: boolean;
  expires_at: Date;
  seats: number;
  created_at: Date;
  suspended_at: Date | null;
  suspend_reason: string | null;
  status: OfficeStatus;
  members: number;
  last_seen_at: Date | null;
  paid_total: string;
  manager_name: string | null;
  manager_phone: string | null;
}

function officeOut(r: OfficeRow, admin: VendorAdmin) {
  return {
    id: r.id,
    name: r.name,
    pilot: r.pilot,
    plan: r.plan,
    trial: r.trial,
    status: r.status,
    expiresAt: r.expires_at.toISOString(),
    seats: r.seats,
    members: r.members,
    createdAt: r.created_at.toISOString(),
    lastSeenAt: r.last_seen_at?.toISOString() ?? null,
    suspendedAt: r.suspended_at?.toISOString() ?? null,
    suspendReason: r.suspend_reason,
    ...(hasRole(admin, 'payments') && { paidTotal: Number(r.paid_total) / 10 }),
    manager: r.manager_phone ? { name: r.manager_name!, phone: r.manager_phone } : null,
  };
}

async function officeDetail(db: Db, id: string, admin: VendorAdmin) {
  const members = await db.query<{ id: string; name: string; phone: string; role: string; created_at: Date; last_seen_at: Date | null }>(
    `select u.id, u.name, u.phone, u.role, u.created_at,
            (select max(d.last_seen_at) from devices d where d.user_id = u.id and d.revoked_at is null) as last_seen_at
       from users u where u.office_id = $1 and u.removed_at is null order by u.created_at`,
    [id],
  );
  const invites = await db.query<{ name: string; phone: string; role: string; created_at: Date }>(
    'select name, phone, role, created_at from invites where office_id = $1 order by created_at',
    [id],
  );
  const pays = hasRole(admin, 'payments') ? await db.query<PaymentRow>(`select ${PAYMENT_COLS} from payments p where p.office_id = $1 order by p.created_at desc limit 50`, [id]) : { rows: [] };
  const notes = await db.query<{ id: string; kind: string; body: string; created_at: Date; admin_name: string }>(
    `select n.id, n.kind, n.body, n.created_at, a.name as admin_name
       from vendor_notes n join vendor_admins a on a.id = n.admin_id
      where n.office_id = $1 order by n.created_at desc limit 100`,
    [id],
  );
  return {
    members: members.rows.map((m) => ({
      id: m.id,
      name: m.name,
      phone: m.phone,
      role: m.role,
      createdAt: m.created_at.toISOString(),
      lastSeenAt: m.last_seen_at?.toISOString() ?? null,
    })),
    invites: invites.rows.map((i) => ({ name: i.name, phone: i.phone, role: i.role, createdAt: i.created_at.toISOString() })),
    payments: pays.rows.map(paymentOut),
    notes: notes.rows.map((n) => ({ id: n.id, kind: n.kind, body: n.body, createdAt: n.created_at.toISOString(), admin: n.admin_name })),
  };
}

// پرداختی که نیم ساعت در انتظار مانده یعنی کاربر از درگاه برنگشته؛ مثل صفحهٔ برنامه «لغو شده» دیده می‌شود.
const PAYMENT_STATUS_SQL = `case when p.status = 'pending' and p.created_at < now() - interval '30 minutes' then 'canceled' else p.status end`;
const PAYMENT_COLS = `p.id, p.plan, p.period, p.amount, p.gateway, ${PAYMENT_STATUS_SQL} as status, p.ref_id, p.card, p.created_at, p.paid_at`;

interface PaymentRow {
  id: string;
  plan: string;
  period: string;
  amount: string;
  gateway: string;
  status: string;
  ref_id: string | null;
  card: string | null;
  created_at: Date;
  paid_at: Date | null;
}

function paymentOut(r: PaymentRow) {
  return {
    id: r.id,
    plan: r.plan,
    period: r.period,
    amount: Number(r.amount) / 10,
    gateway: r.gateway,
    status: r.status,
    refId: r.ref_id,
    card: r.card,
    createdAt: r.created_at.toISOString(),
    paidAt: r.paid_at?.toISOString() ?? null,
  };
}

/** متن جستجو برای نام (ی/ک عربی یکی، نویسه‌های LIKE بی‌اثر) و ارقام برای شمارهٔ موبایل. */
function searchTerm(q: string): { text: string; digits: string } {
  const t = q.trim().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/‌/g, ' ');
  const digits = t.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/\D/g, '');
  return { text: t.replace(/[\\%_]/g, (c) => `\\${c}`), digits: digits.length >= 3 ? digits : '' };
}

const TICKET_SELECT = `select t.id, t.topic, t.subject, t.status, t.page, t.app_version, t.platform, t.created_at, t.updated_at,
    o.id as office_id, o.name as office_name, o.pilot, u.name as user_name, u.phone as user_phone, u.role as user_role,
    (select count(*) from support_messages m where m.office_id = t.office_id and m.ticket_id = t.id)::int as messages,
    (select m.body from support_messages m where m.office_id = t.office_id and m.ticket_id = t.id order by m.created_at desc limit 1) as last_body,
    (select case when m.admin_id is null then 'user' else 'support' end from support_messages m
      where m.office_id = t.office_id and m.ticket_id = t.id order by m.created_at desc limit 1) as last_from
  from support_tickets t join offices o on o.id = t.office_id join users u on u.id = t.user_id`;

interface AdminTicketRow {
  id: string;
  topic: string;
  subject: string;
  status: string;
  page: string;
  app_version: string;
  platform: string;
  created_at: Date;
  updated_at: Date;
  office_id: string;
  office_name: string;
  pilot: boolean;
  user_name: string;
  user_phone: string;
  user_role: string;
  messages: number;
  last_body: string;
  last_from: 'user' | 'support';
}

function adminTicketOut(r: AdminTicketRow) {
  return {
    id: r.id,
    topic: r.topic,
    subject: r.subject,
    status: r.status,
    page: r.page,
    appVersion: r.app_version,
    platform: r.platform,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
    messages: r.messages,
    last: { body: r.last_body.slice(0, 200), from: r.last_from },
    office: { id: r.office_id, name: r.office_name, pilot: r.pilot },
    user: { name: r.user_name, phone: r.user_phone, role: r.user_role },
  };
}

interface FeedbackRow {
  id: string;
  kind: string;
  body: string;
  page: string;
  app_version: string;
  platform: string;
  created_at: Date;
  done_at: Date | null;
  office_id: string;
  office_name: string;
  pilot: boolean;
  user_name: string;
  user_phone: string;
  user_role: string;
}

function feedbackOut(r: FeedbackRow) {
  return {
    id: r.id,
    kind: r.kind,
    body: r.body,
    page: r.page,
    appVersion: r.app_version,
    platform: r.platform,
    createdAt: r.created_at.toISOString(),
    doneAt: r.done_at?.toISOString() ?? null,
    office: { id: r.office_id, name: r.office_name, pilot: r.pilot },
    user: { name: r.user_name, phone: r.user_phone, role: r.user_role },
  };
}

interface ErrorRow {
  fingerprint: string;
  count: string;
  offices: number;
  first_seen: Date;
  last_seen: Date;
  message: string;
  stack: string;
  page: string;
  app_version: string;
  platform: string;
  recent: Array<{ id: string; name: string }>;
}

function errorOut(r: ErrorRow) {
  return {
    fingerprint: r.fingerprint,
    count: Number(r.count),
    offices: r.offices,
    firstSeen: r.first_seen.toISOString(),
    lastSeen: r.last_seen.toISOString(),
    message: r.message,
    stack: r.stack,
    page: r.page,
    appVersion: r.app_version,
    platform: r.platform,
    recent: r.recent,
  };
}
