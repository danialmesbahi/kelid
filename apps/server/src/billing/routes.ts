import { randomUUID, type KeyObject } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { formatDate, formatGrouped } from '@kelid/core/format';
import { toFaDigits } from '@kelid/core/persian';
import { sha256 } from '../auth/tokens';
import { verifyPassword } from '../auth/password';
import { normalizeDiscountCode, bestTerm, CATALOG_ID, dayValueOf, expiryAfter, forSale, isDowngrade, isEarlyRenewal, priceOf, quoteOf, seatsFor, termDays, type Period, type PlanId } from '@kelid/core/plans';
import { authGuard } from '../auth/routes';
import { liveDevices, trimDevices } from '../auth/team';
import { RateLimiter } from '../auth/rateLimit';
import { withOffice, type Db, type Pool } from '../db';
import type { PaymentGateway } from './gateway';
import { FONT_PATH, fontFile, page, type PageTheme } from './pages';
import { customerPlan, live, readCatalog, type FullCatalog } from './catalog';
import { licenseOf, readSubscription, type Subscription } from './subscription';

export interface BillingOptions {
  pool: Pool;
  jwtSecret: string;
  licenseKey: KeyObject;
  /** null = درگاهی تنظیم نشده؛ پرداخت خاموش است ولی وضعیت اشتراک کار می‌کند. */
  gateway: PaymentGateway | null;
  manual?: boolean;
  /** نشانی عمومی همین سرور، برای برگشت از درگاه. */
  publicUrl: string;
  /** مبدأهای برنامهٔ وب (CORS_ORIGINS)؛ بعد از درگاه فقط به یکی از این‌ها برگردانده می‌شود. */
  appOrigins?: string[];
}

type Status = 'pending' | 'paid' | 'failed' | 'canceled';

export interface Receipt {
  id: string;
  plan: PlanId;
  period: Period;
  /** نام پلن و مدت از فهرست سرور، حتی اگر بعداً از پنل حذف شده باشند. */
  planName: string;
  termName: string;
  /** نفرات خریده‌شده. */
  seats: number;
  /** تومان؛ صفر یعنی همه‌اش از اعتبار پلن قبلی بود. */
  amount: number;
  /** ارزش روزهای استفاده‌نشدهٔ پلن قبلی که از قیمت کم شد (تومان). */
  credit: number;
  status: Status;
  refId: string | null;
  card: string | null;
  createdAt: string;
  paidAt: string | null;
  /** پایان اشتراک بعد از همین پرداخت. */
  expiresAt: string | null;
}

const PENDING_MINUTES = 30;

async function lockCode(db: Db, key: string) {
  await db.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);
}

async function setClaimScope(db: Db, key: string) {
  await db.query("select set_config('kelid.discount_key', $1, true)", [key]);
}

async function codeQuota(db: Db, key: string, limit: number | null): Promise<'code_limit' | 'code_pending' | null> {
  if (limit === null) return null;
  await setClaimScope(db, key);
  const { rows } = await db.query<{ paid: number; total: number }>(
    `select count(*) filter (where status = 'paid')::int as paid, count(*)::int as total
       from discount_claims where usage_key = $1
        and (status = 'paid' or (status = 'pending' and reserved_until > clock_timestamp()))`,
    [key],
  );
  const usage = rows[0]!;
  return usage.paid >= limit ? 'code_limit' : usage.total >= limit ? 'code_pending' : null;
}

const idParam = { type: 'object', additionalProperties: false, required: ['id'], properties: { id: { type: 'string', format: 'uuid' } } } as const;
const callbackQuery = {
  type: 'object',
  required: ['o', 'p'],
  properties: {
    o: { type: 'string', format: 'uuid' },
    p: { type: 'string', format: 'uuid' },
    Authority: { type: 'string', maxLength: 64 },
    Status: { type: 'string', maxLength: 10 },
    b: { type: 'string', maxLength: 200 },
    t: { type: 'string', enum: ['light', 'dark'] },
  },
} as const;

/**
 * اشتراک و پرداخت. دفتر پلن را انتخاب می‌کند ← سرور مبلغ را از فهرست خودش حساب می‌کند (نه از برنامه) ← درگاه ←
 * برگشت به /billing/callback ← تأیید با خود درگاه ← تمدید. پرداختِ تأییدنشده هیچ اثری ندارد، برگشت تکراری هم دوبار تمدید نمی‌کند.
 */
export async function billingRoutes(app: FastifyInstance, o: BillingOptions) {
  const { pool, gateway, licenseKey } = o;
  const requireAuth = authGuard(pool, o.jwtSecret);
  const checkoutsByOffice = new RateLimiter(20, 60 * 60_000);
  const appOrigins = new Set((o.appOrigins ?? []).filter((x) => x !== 'null'));
  // b = برنامهٔ وبی که کاربر از آن آمده؛ نسخهٔ ویندوز آن را نمی‌فرستد چون درگاه در مرورگر سیستم باز می‌شود و برگشتی ندارد.
  // t = پوستهٔ برنامه، تا صفحهٔ برگشت از درگاه همان روشن یا تیره باشد.
  const callbackUrl = (office: string, id: string, back?: string | null, theme?: PageTheme) =>
    `${o.publicUrl}/billing/callback?o=${office}&p=${id}${back ? `&b=${encodeURIComponent(back)}` : ''}${theme ? `&t=${theme}` : ''}`;
  // نشانی برگشت از خود درخواست می‌آید؛ فقط مبدأهای فهرست‌شده، وگرنه این صفحه کاربر را به هر سایتی می‌فرستاد.
  const backTo = (b: string | undefined) => (b && appOrigins.has(b) ? b : null);

  app.get(FONT_PATH, async (_req, reply) => {
    const f = await fontFile();
    if (!f) return reply.status(404).send({ error: 'not_found' });
    return reply.header('content-type', 'font/woff2').send(f);
  });

  const managerOnly = async (req: FastifyRequest, reply: FastifyReply) => {
    if (req.member?.role !== 'manager') return reply.status(403).send({ error: 'forbidden' });
  };

  const discountAttempts = new RateLimiter(10, 10 * 60_000);
  const checkCode = async (office: string, user: string, id: string, code: string) => {
    const { rows } = await withOffice(pool, office, (db) =>
      db.query<{ code_hash: string; code_off: number; code_until: Date; code_limit: number | null; shared: boolean }>(
        `with eligible as (select code_hash, code_off, code_until, code_limit from plans where id = $1 and not hidden and deleted_at is null)
         select code_hash, code_off, code_until, code_limit, false as shared from eligible where code_until > now()
         union all
         select code_hash, off, ends_at, code_limit, true from catalog_discounts
          where kind = 'code' and ends_at > now() and exists (select 1 from eligible)
         order by code_off desc, code_until desc, shared desc`,
        [id],
      ),
    );
    // کد یکسان برای هر دو دامنه، فقط با بیشترین درصد معتبر محاسبه می‌شود.
    const normalized = normalizeDiscountCode(code);
    for (const row of rows) {
      if (await verifyPassword(normalized, row.code_hash) && row.code_until.getTime() > Date.now()) {
        // کد خصوصی سهمیهٔ حساب اشتراک است و تمام مدیران دفتر یک سقف دارند.
        // کد مشترک همچنان با شناسهٔ ثابت شماره، بین همهٔ پلن‌ها شمرده می‌شود.
        const scope = row.shared ? user : 'office:' + office;
        const key = sha256(scope + ':' + row.code_hash).toString('hex');
        return { discount: row.code_off, until: row.code_until.toISOString(), shared: row.shared, key, limit: row.code_limit, hash: row.code_hash };
      }
    }
    return null;
  };

  // پیش‌نمایش کد هیچ پرداختی نمی‌سازد؛ خود کد هنگام خرید دوباره سنجیده می‌شود.
  app.post('/billing/discount', {
    preHandler: [requireAuth, managerOnly],
    schema: {
      body: {
        type: 'object', additionalProperties: false, required: ['plan', 'code'],
        properties: { plan: { type: 'string', pattern: CATALOG_ID.source }, code: { type: 'string', minLength: 1, maxLength: 64 } },
      },
    },
  }, async (req, reply) => {
    if (o.manual) return reply.status(403).send({ error: 'no_gateway' });
    if ((req.body as { plan: string }).plan === 'free') return reply.status(409).send({ error: 'not_for_sale' });
    const wait = discountAttempts.take(req.auth!.off);
    if (wait) return reply.status(429).header('retry-after', String(wait)).send({ error: 'too_many', retryAfter: wait });
    const { plan, code } = req.body as { plan: string; code: string };
    const discount = await checkCode(req.auth!.off, req.auth!.sub, plan, code);
    if (!discount) return reply.status(400).send({ error: 'bad_code' });
    const blocked = await withOffice(pool, req.auth!.off, (db) => codeQuota(db, discount.key, discount.limit));
    if (blocked) return reply.status(409).send({ error: blocked });
    return { discount: discount.discount, until: discount.until, shared: discount.shared };
  });

  app.get('/billing', { preHandler: requireAuth }, async (req) => {
    const off = req.auth!.off;
    const r = await withOffice(pool, off, async (db) => {
      const sub = await readSubscription(db, off);
      const pays = await db.query<PaymentRow>(`select ${PAYMENT_COLS} from payments where status = 'paid' order by paid_at desc limit 24`);
      const cat = await readCatalog(db);
      return { sub, cat, dayValue: sub ? await dayValue(db, sub, cat) : 0, period: sub ? await periodOf(db, sub) : null, used: await seatsUsed(db, off), devices: await liveDevices(db, off), payments: pays.rows.map((p) => receipt(p, cat)) };
    });
    if (!r.sub) throw new Error('office row missing');
    // فهرست فروشی، و پلن خود دفتر حتی اگر دیگر فروخته نشود (صفحهٔ «اشتراک دفتر شما» نامش را می‌خواهد).
    const sale = forSale(live(r.cat));
    const mine = sale.plans.some((p) => p.id === r.sub!.plan) ? undefined : r.cat.plans.find((p) => p.id === r.sub!.plan);
    return {
      plan: r.sub.plan,
      trial: r.sub.trial,
      expiresAt: r.sub.expiresAt.toISOString(),
      seats: r.sub.seats,
      suspended: r.sub.suspended,
      used: r.used,
      devices: r.devices,
      plans: (mine ? [...sale.plans, { ...mine, deleted: undefined, hidden: true }] : sale.plans).map(customerPlan),
      terms: sale.terms,
      canPay: !o.manual && !!gateway,
      // ارزش هر روز مانده از اشتراک فعلی (تومان)؛ برنامه با quoteOf همان مبلغی را نشان می‌دهد که checkout می‌گیرد.
      dayValue: r.dayValue,
      // مدت خرید فعلی؛ تا پایان اشتراک ارتقا فقط با همین مدت است.
      period: r.period,
      payments: r.payments,
      license: licenseOf(licenseKey, off, r.sub),
    };
  });

  app.post(
    '/billing/checkout',
    {
      preHandler: [requireAuth, managerOnly],
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['plan', 'period'],
          properties: {
            plan: { type: 'string', pattern: CATALOG_ID.source },
            period: { type: 'string', pattern: CATALOG_ID.source },
            code: { type: 'string', minLength: 1, maxLength: 64 },
            seats: { type: 'integer', minimum: 1, maximum: 500 },
            /** مبلغی که کاربر دیده (تومان)؛ اگر با حساب سرور نخواند پرداختی ساخته نمی‌شود. */
            amount: { type: 'integer', minimum: 0 },
            back: { type: 'string', maxLength: 200 },
            theme: { type: 'string', enum: ['light', 'dark'] },
          },
        },
      },
    },
    async (req, reply) => {
      // مدیریت دستی حتی فعال‌سازی بدون پرداخت بانکی را به پنل محدود می‌کند.
      if (o.manual) return reply.status(403).send({ error: 'no_gateway' });
      const body = req.body as { plan: PlanId; period: Period; code?: string; seats?: number; amount?: number; back?: string; theme?: PageTheme };
      const { off, sub, dev } = req.auth!;
      const wait = checkoutsByOffice.take(off);
      if (wait) return reply.status(429).header('retry-after', String(wait)).send({ error: 'too_many', retryAfter: wait });
      // فقط پلن و مدتی که الان فروشی است؛ برنامه‌ای که فهرست کهنه دارد دوباره می‌خواند.
      const sale = forSale(live(await readCatalog(pool)));
      const plan = sale.plans.find((p) => p.id === body.plan);
      const term = sale.terms.find((t) => t.id === body.period);
      if (!plan || plan.id === 'free' || !term) return reply.status(409).send({ error: 'not_for_sale' });
      // فهرست قدیمی نباید به پرداخت برای ظرفیتی کمتر از درخواست مشتری منجر شود.
      if (body.seats !== undefined && body.seats > (plan.extra?.max ?? plan.seats)) return reply.status(409).send({ error: 'too_small' });
      const discount = body.code ? await checkCode(off, sub, plan.id, body.code) : null;
      if (body.code && !discount) return reply.status(400).send({ error: 'bad_code' });
      const seats = seatsFor(plan, body.seats);
      if (priceOf(plan, term, seats) <= 0) return reply.status(409).send({ error: 'not_for_sale' });
      const id = randomUUID();
      const made = await withOffice(pool, off, async (db) => {
        // دو درخواست هم‌زمان با کد رایگان نباید یک اشتراک را دوبار تمدید کنند.
        if (discount?.discount === 100) await db.query('select id from offices where id = $1 for update', [off]);
        const cur = await readSubscription(db, off);
        // دفتر معلق تا تصمیم پشتیبانی پرداختی نمی‌کند.
        if (!cur || cur.suspended) return 'suspended' as const;
        // پلنی که جای همکاران فعلی را ندارد خریدنی نیست؛ اول باید کسی برداشته شود.
        if (seats < (await seatsUsed(db, off))) return null;
        // مبلغ فقط از فهرست سرور و اعتبار روزهای مانده؛ برنامه فقط عددی را که دیده برای مقایسه می‌فرستد.
        const state = { plan: cur.plan, trial: cur.trial, expiresAt: cur.expiresAt.toISOString(), seats: cur.seats };
        const cat = await readCatalog(db);
        // پلن ارزان‌تر فقط بعد از پایان دورهٔ فعلی.
        if (isDowngrade(state, cat.plans.find((p) => p.id === cur.plan), plan, Date.now(), seats)) return 'downgrade' as const;
        // تمدید همان پلن فقط بعد از پایان اشتراک.
        if (isEarlyRenewal(state, plan, Date.now(), seats)) return 'renew_early' as const;
        // ارتقای وسط دوره فقط با همان مدت خرید فعلی (یک‌ساله ← یک‌ساله؛ خواست مهدی).
        const locked = !cur.trial && cur.active ? await periodOf(db, cur) : null;
        if (locked && locked !== term.id) return 'term_locked' as const;
        const q = quoteOf(state, plan, term, Date.now(), await dayValue(db, cur, cat), seats, discount?.discount);
        if (body.amount !== undefined && body.amount !== q.amount) return { changed: q.amount };
        // حتی با کد ۱۰۰٪، نفرات اضافه ممکن است پرداخت بانکی لازم داشته باشند.
        const via = q.amount > 0 ? gateway?.name : q.price === 0 ? 'discount' : 'credit';
        if (!via) return 'no_gateway' as const;
        // کدی که قیمت را پایین نیاورده مصرف نمی‌شود. قفل تا ثبت رزرو در همین تراکنش می‌ماند.
        let codeKey: string | null = null;
        if (discount && q.price < priceOf(plan, term, seats)) {
          await lockCode(db, discount.key);
          const rule = await db.query<{ code_limit: number | null }>(
            discount.shared
              ? "select code_limit from catalog_discounts where kind = 'code' and code_hash = $1 and off = $2 and ends_at > clock_timestamp()"
              : 'select code_limit from plans where code_hash = $1 and code_off = $2 and id = $3 and code_until > clock_timestamp() and not hidden and deleted_at is null',
            discount.shared ? [discount.hash, discount.discount] : [discount.hash, discount.discount, plan.id],
          );
          if (!rule.rows[0]) return 'bad_code' as const;
          const blocked = await codeQuota(db, discount.key, rule.rows[0].code_limit);
          if (blocked) return blocked;
          codeKey = discount.key;
        }
        // درگاه ریال می‌گیرد.
        await db.query(
          'insert into payments (id, plan, period, seats, amount, credit, days, gateway, created_by, device_id, code_key) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)',
          [id, plan.id, term.id, seats, q.amount * 10, q.credit * 10, q.days, via, sub, dev, codeKey],
        );
        if (q.amount === 0) {
          await applyPayment(db, off, id, null, null);
          return { amount: 0 };
        }
        const u = await db.query<{ phone: string }>('select phone from users where id = $1', [sub]);
        return { phone: u.rows[0]?.phone, amount: q.amount };
      });
      if (made === 'bad_code') return reply.status(400).send({ error: made });
      if (made === 'code_limit' || made === 'code_pending') return reply.status(409).send({ error: made });
      if (made === 'suspended') return reply.status(403).send({ error: 'suspended' });
      if (made === 'downgrade') return reply.status(409).send({ error: 'downgrade' });
      if (made === 'renew_early') return reply.status(409).send({ error: 'renew_early' });
      if (made === 'term_locked') return reply.status(409).send({ error: 'term_locked' });
      if (made === 'no_gateway') return reply.status(503).send({ error: 'no_gateway' });
      if (!made) return reply.status(409).send({ error: 'too_small' });
      // قیمت یا اعتبار بین دیدن و زدن عوض شده (پنل فروشنده یا گذشتن یک روز): برنامه دوباره می‌خواند.
      if ('changed' in made) return reply.status(409).send({ error: 'price_changed', amount: made.changed });
      if (made.amount === 0) return { id, payUrl: '' };
      if (!gateway) return reply.status(503).send({ error: 'no_gateway' });
      const amount = made.amount * 10;

      // درخواست به درگاه بیرون از تراکنش؛ درگاه کند نباید اتصال دیتابیس را نگه دارد.
      let started: { authority: string; payUrl: string };
      try {
        started = await gateway.request({
          amount,
          description: `اشتراک بوملک، پلن ${plan.name}${seats > plan.seats ? ` برای ${seats} نفر` : ''} (${term.name})`,
          callbackUrl: callbackUrl(off, id, backTo(body.back), body.theme),
          mobile: made.phone,
        });
      } catch (e) {
        req.log.error({ err: e }, 'payment gateway request failed');
        await withOffice(pool, off, (db) => db.query("update payments set status = 'failed' where id = $1", [id]));
        return reply.status(502).send({ error: 'gateway' });
      }
      await withOffice(pool, off, (db) => db.query('update payments set authority = $2 where id = $1', [id, started.authority]));
      return { id, payUrl: started.payUrl };
    },
  );

  /** برنامه بعد از فرستادن کاربر به درگاه این را می‌پرسد تا همان لحظهٔ پرداخت خبردار شود. */
  app.get('/billing/payments/:id', { preHandler: requireAuth, schema: { params: idParam } }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const off = req.auth!.off;
    const r = await withOffice(pool, off, async (db) => {
      const p = await db.query<PaymentRow>(`select ${PAYMENT_COLS} from payments where id = $1`, [id]);
      const row = p.rows[0];
      return row ? { receipt: receipt(row, await readCatalog(db)), sub: row.status === 'paid' ? await readSubscription(db, off) : null } : null;
    });
    if (!r) return reply.status(404).send({ error: 'not_found' });
    return { ...r.receipt, license: r.sub ? licenseOf(licenseKey, off, r.sub) : null };
  });

  /** درگاه کاربر را این‌جا برمی‌گرداند. فقط خبر است: پرداخت با verify خود درگاه ثابت می‌شود. */
  app.get('/billing/callback', { schema: { querystring: callbackQuery } }, async (req, reply) => {
    const q = req.query as { o: string; p: string; Authority?: string; Status?: string; b?: string; t?: PageTheme };
    const html = (status: number, body: string) => reply.status(status).header('content-type', 'text/html; charset=utf-8').send(body);
    // وب: کاربر در همان برگه به درگاه رفته و برمی‌گردد به صفحهٔ اشتراک؛ آن‌جا خودش رسید را از سرور می‌گیرد.
    // ویندوز: درگاه در مرورگر سیستم باز شده و بوملک سر جایش منتظر است؛ پیوند «برگشت» یک پنجره دوم از بوملک باز می‌کرد.
    const back = backTo(q.b);
    const home = back ? `${back}/plans?pay=${q.p}` : null;
    const homeAction = home ? [{ label: 'بازگشت به بوملک', href: home, primary: true }] : [];
    const closeNote = home ? undefined : 'این صفحه را ببندید و به برنامه بوملک برگردید؛ اشتراک همان‌جا خودکار به‌روز می‌شود.';
    const refund = 'اگر مبلغی از حسابتان کم شده، بانک تا ۷۲ ساعت خودکار برمی‌گرداند.';

    const row = await withOffice(
      pool,
      q.o,
      async (db) => (await db.query<PaymentRow & { code_key: string | null }>(`select ${PAYMENT_COLS}, authority, code_key from payments where id = $1`, [q.p])).rows[0],
    );
    // شناسهٔ درگاه باید همان باشد که خودمان گرفته‌ایم؛ وگرنه کسی با نشانی ساختگی به پرداخت دیگری دست می‌زند.
    if (!row || !row.authority || row.authority !== q.Authority) {
      return html(
        404,
        page({ theme: q.t, tone: 'bad', title: 'پرداخت پیدا نشد', lines: ['این نشانی پرداخت معتبر نیست.', refund], actions: homeAction, note: closeNote }),
      );
    }

    let status = row.status as Status;
    if (status === 'pending') {
      // پیش از تأیید بانک، رزرو را برای مدت تماس با درگاه نگه می‌داریم.
      const key = row.code_key;
      const valid = q.Status === 'OK' && (!key || await withOffice(pool, q.o, async (db) => {
        await lockCode(db, key);
        await setClaimScope(db, key);
        const r = await db.query(
          `update discount_claims set reserved_until = greatest(reserved_until, clock_timestamp() + interval '1 minute')
            where usage_key = $1 and payment_id = $2 and status = 'pending' and reserved_until > clock_timestamp()`,
          [key, q.p],
        );
        return !!r.rowCount;
      }));
      if (!valid) {
        status = await withOffice(pool, q.o, async (db) => {
          const r = await db.query<{ status: Status }>(
            "update payments set status = case when status = 'pending' then 'canceled' else status end where id = $1 returning status", [q.p],
          );
          return r.rows[0]!.status;
        });
      } else {
        let verified: Awaited<ReturnType<PaymentGateway['verify']>>;
        try {
          verified = gateway && gateway.name === row.gateway ? await gateway.verify({ authority: row.authority, amount: Number(row.amount) }) : { ok: false };
        } catch (e) {
          // درگاه جواب نداد: پرداخت در انتظار می‌ماند و همین صفحه چند ثانیه بعد خودش دوباره می‌سنجد.
          req.log.error({ err: e, payment: q.p }, 'payment verify failed');
          return html(
            503,
            page({
              theme: q.t,
              tone: 'wait',
              title: 'در حال بررسی پرداخت',
              lines: ['پاسخ بانک هنوز نرسیده است.', 'این صفحه را نبندید؛ چند ثانیه دیگر خودش دوباره بررسی می‌کند.'],
              refresh: { seconds: 8, text: 'بررسی دوباره…' },
            }),
          );
        }
        status = verified.ok
          ? await withOffice(pool, q.o, (db) => applyPayment(db, q.o, q.p, verified.refId, verified.card))
          : await markFailed(q.o, q.p);
      }
    }

    const r = await withOffice(pool, q.o, async (db) =>
      receipt((await db.query<PaymentRow>(`select ${PAYMENT_COLS} from payments where id = $1`, [q.p])).rows[0]!, await readCatalog(db)),
    );
    if (status === 'paid') {
      return html(
        200,
        page({
          theme: q.t,
          tone: 'ok',
          title: 'پرداخت انجام شد',
          lines: [`اشتراک پلن ${r.planName} تا ${formatDate(new Date(r.expiresAt!))} فعال است.`],
          rows: [
            ['مبلغ', `${formatGrouped(r.amount)} تومان`],
            ['کد پیگیری', toFaDigits(r.refId ?? '')],
            ...(r.card ? ([['کارت', toFaDigits(r.card)]] as [string, string][]) : []),
          ],
          actions: homeAction,
          refresh: home ? { seconds: 6, url: home, text: 'چند ثانیه دیگر خودکار به بوملک برمی‌گردید.' } : undefined,
          note: closeNote,
        }),
      );
    }
    return html(
      200,
      page({
        theme: q.t,
        tone: 'bad',
        title: status === 'canceled' ? 'پرداخت لغو شد' : 'پرداخت انجام نشد',
        lines: ['اشتراک تغییری نکرد.', refund],
        actions: home ? [{ label: 'بازگشت به بوملک', href: home, primary: true }] : [],
        note: closeNote,
      }),
    );
  });

  // درگاه آزمایشی سرور محلی: به جای بانک، همین صفحه «پرداخت» یا «انصراف» را می‌پرسد.
  if (!process.env.BOOMELK_RELEASE && gateway?.name === 'dev') {
    app.get('/billing/dev-pay', { schema: { querystring: callbackQuery } }, async (req, reply) => {
      const q = req.query as { o: string; p: string; Authority?: string; b?: string; t?: PageTheme };
      const row = await withOffice(
        pool,
        q.o,
        async (db) => (await db.query<PaymentRow & { code_key: string | null }>(`select ${PAYMENT_COLS}, authority, code_key from payments where id = $1`, [q.p])).rows[0],
      );
      const html = (status: number, body: string) => reply.status(status).header('content-type', 'text/html; charset=utf-8').send(body);
      if (!row || !row.authority || row.authority !== q.Authority || row.status !== 'pending')
        return html(404, page({ theme: q.t, tone: 'bad', title: 'پرداخت پیدا نشد', lines: ['این پرداخت دیگر در انتظار نیست.'], dev: true }));
      const r = receipt(row, await readCatalog(pool));
      const back = `${callbackUrl(q.o, q.p, backTo(q.b), q.t)}&Authority=${encodeURIComponent(row.authority)}`;
      return html(
        200,
        page({
          theme: q.t,
          tone: 'info',
          title: 'درگاه آزمایشی',
          lines: [`پلن ${r.planName}، ${r.termName}`, 'این صفحه فقط روی سرور توسعه است و پولی جابه‌جا نمی‌شود.'],
          rows: [['مبلغ', `${formatGrouped(Number(row.amount) / 10)} تومان`]],
          actions: [
            { label: 'پرداخت موفق', href: `${back}&Status=OK`, primary: true },
            { label: 'انصراف از پرداخت', href: `${back}&Status=NOK` },
          ],
          dev: true,
        }),
      );
    });
  }

  async function applyPayment(db: Db, office: string, id: string, refId: string | null, card: string | null): Promise<Status> {
    const p = await db.query<{ status: Status; plan: string; period: Period; seats: number | null; days: number | null; credit: string; device_id: string | null }>(
      'select status, plan, period, seats, days, credit, device_id from payments where id = $1 for update',
      [id],
    );
    const row = p.rows[0]!;
    // برگشت هم‌زمان یا تکراری: فقط بار اول تمدید می‌کند.
    if (row.status !== 'pending') return row.status;
    const cur = await db.query<{ expires_at: Date; trial: boolean }>('select expires_at, trial from offices where id = $1 for update', [office]);
    const c = cur.rows[0]!;
    // پلن و مدت همان لحظهٔ خرید؛ پنل حذفشان کند هم ردیفشان هست. پرداخت‌های پیش از days مدت را از فهرست می‌گیرند.
    const cat = await readCatalog(db);
    const plan = cat.plans.find((x) => x.id === row.plan)!;
    const term = cat.terms.find((x) => x.id === row.period);
    const days = row.days ?? (term ? termDays(term) : 30);
    // ظرفیت هنگام ایجاد پرداخت اعتبارسنجی و ذخیره شده است. تغییر بعدی کاتالوگ از خرید قبلی کم نمی‌کند.
    const seats = row.seats ?? plan.seats;
    const paidAt = new Date();
    const until = new Date(expiryAfter({ trial: c.trial, expiresAt: c.expires_at.toISOString() }, Number(row.credit), days, paidAt.getTime()));
    await db.query('update offices set plan = $2, trial = false, seats = $3, expires_at = $4 where id = $1', [office, plan.id, seats, until]);
    await db.query("update payments set status = 'paid', ref_id = $2, card = $3, paid_at = $5, expires_at = $4 where id = $1", [id, refId, card, until, paidAt]);
    // پلن کوچک‌تر: دستگاه‌های اضافه همین‌جا بیرون می‌روند (صفحهٔ خرید پیش از پرداخت گفته بود).
    // دستگاهی که پرداخت کرد همیشه می‌ماند؛ وگرنه برنامهٔ دیگری که تازه‌تر دیده شده جایش را می‌گرفت و خریدار بیرون می‌افتاد.
    await trimDevices(db, office, seats, row.device_id);
    return 'paid';
  }

  async function markFailed(office: string, id: string): Promise<Status> {
    return withOffice(pool, office, async (db) => {
      const r = await db.query<{ status: Status }>("update payments set status = 'failed' where id = $1 and status = 'pending' returning status", [id]);
      return r.rows[0]?.status ?? 'failed';
    });
  }
}

/** همکاران و دعوت‌های باز؛ users و invites جدول‌های سراسری‌اند و فقط با office_id خود دفتر خوانده می‌شوند. */
export async function seatsUsed(db: Db, officeId: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    'select ((select count(*) from users where office_id = $1 and removed_at is null) + (select count(*) from invites where office_id = $1))::int as n',
    [officeId],
  );
  return rows[0]?.n ?? 0;
}

/**
 * ارزش یک روز از اشتراک فعلی (تومان): نرخ آخرین خرید همین پلن و نفرات (با اعتبار کم‌شده‌اش، همان ارزش کامل خرید).
 * اشتراکی که پنل بوملک داده و خریدی ندارد: ارزان‌ترین نرخ روزانهٔ همان پلن در فهرست، تا اعتبار هیچ‌وقت بیشتر از ارزش واقعی نشود.
 */
async function dayValue(db: Db, s: Subscription, cat: FullCatalog): Promise<number> {
  if (s.trial || s.plan === 'free') return 0;
  const { rows } = await db.query<{ amount: string; credit: string; days: number }>(
    `select amount, credit, days from payments
      where status = 'paid' and plan = $1 and coalesce(seats, $2) = $2 and days is not null
      order by paid_at desc limit 1`,
    [s.plan, s.seats],
  );
  const r = rows[0];
  if (r) return dayValueOf(Number(r.amount) / 10, Number(r.credit) / 10, r.days);
  const active = live(cat);
  const plan = active.plans.find((p) => p.id === s.plan) ?? cat.plans.find((p) => p.id === s.plan);
  const t = bestTerm(forSale(active).terms);
  return plan && t ? dayValueOf(priceOf(plan, t, s.seats), 0, termDays(t)) : 0;
}

/** مدت آخرین خرید همین پلن (مثلاً year)؛ اشتراکی که پنل بوملک داده و خریدی ندارد: null، یعنی هر مدتی. */
async function periodOf(db: Db, s: Subscription): Promise<Period | null> {
  if (s.trial || s.plan === 'free') return null;
  const { rows } = await db.query<{ period: Period }>("select period from payments where status = 'paid' and plan = $1 order by paid_at desc limit 1", [s.plan]);
  return rows[0]?.period ?? null;
}

interface PaymentRow {
  id: string;
  plan: string;
  period: Period;
  seats: number | null;
  amount: string;
  credit: string;
  status: Status;
  ref_id: string | null;
  card: string | null;
  created_at: Date;
  paid_at: Date | null;
  expires_at: Date | null;
  gateway: string;
  authority?: string | null;
}
const PAYMENT_COLS = 'id, plan, period, seats, amount, credit, status, ref_id, card, created_at, paid_at, expires_at, gateway';

function receipt(r: PaymentRow, cat: FullCatalog): Receipt {
  // پرداختی که نیم ساعت در انتظار مانده یعنی کاربر درگاه را رها کرده است.
  const stale = r.status === 'pending' && Date.now() - r.created_at.getTime() > PENDING_MINUTES * 60_000;
  const plan = cat.plans.find((p) => p.id === r.plan);
  return {
    id: r.id,
    plan: r.plan,
    period: r.period,
    planName: plan?.name ?? r.plan,
    termName: cat.terms.find((t) => t.id === r.period)?.name ?? r.period,
    seats: r.seats ?? plan?.seats ?? 1,
    amount: Number(r.amount) / 10,
    credit: Number(r.credit) / 10,
    status: stale ? 'canceled' : r.status,
    refId: r.ref_id,
    card: r.card,
    createdAt: r.created_at.toISOString(),
    paidAt: r.paid_at?.toISOString() ?? null,
    expiresAt: r.expires_at?.toISOString() ?? null,
  };
}
