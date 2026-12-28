import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { planFeatures, TRIAL_DAYS, withGlobalDiscount, type Catalog, type Plan, type Term, type TimedDiscount } from '@kelid/core/plans';
import type { Pool, Queryable } from '../db';

/** پلن یا مدتی که از پنل حذف شده؛ فقط برای نام پرداخت‌ها و دفترهای قدیمی. */
export type Listed<T> = T & { deleted?: boolean };
export interface FullCatalog {
  globalDiscount?: TimedDiscount;
  plans: Listed<Plan>[];
  terms: Listed<Term>[];
}

interface PlanRow {
  icon: NonNullable<Plan['icon']>;
  id: string;
  name: string;
  blurb: string;
  seats: number;
  monthly: string;
  annual: string | null;
  file_limit: number | null;
  discount: number;
  discount_until: Date | null;
  global_off: number | null;
  global_until: Date | null;
  extra_monthly: string | null;
  extra_max: number | null;
  free_limit: number | null;
  free_voice: number;
  free_links: number;
  features: string[];
  badge: string | null;
  hidden: boolean;
  deleted: boolean;
}

interface TermRow {
  id: string;
  name: string;
  months: number;
  gift: number;
  gift_days: number;
  off: number;
  hidden: boolean;
  deleted: boolean;
}

function planOut(r: PlanRow): Listed<Plan> {
  return {
    id: r.id,
    icon: r.icon,
    name: r.name,
    blurb: r.blurb,
    seats: r.seats,
    monthly: Number(r.monthly),
    ...(r.annual ? { annual: Number(r.annual) } : {}),
    ...(r.file_limit ? { fileLimit: r.file_limit } : {}),
    ...(r.free_limit ? { freeLimits: { files: r.free_limit, voice: r.free_voice, links: r.free_links } } : {}),
    ...(r.discount && r.discount_until ? { discount: r.discount, discountUntil: r.discount_until.toISOString() } : {}),
    ...(r.extra_max !== null && r.extra_monthly !== null ? { extra: { monthly: Number(r.extra_monthly), max: r.extra_max } } : {}),
    features: r.features,
    ...(r.badge ? { badge: r.badge } : {}),
    ...(r.hidden ? { hidden: true } : {}),
    ...(r.deleted ? { deleted: true } : {}),
  };
}

function termOut(r: TermRow): Listed<Term> {
  return {
    id: r.id,
    name: r.name,
    months: r.months,
    gift: r.gift,
    ...(r.gift_days ? { giftDays: r.gift_days } : {}),
    off: r.off,
    ...(r.hidden ? { hidden: true } : {}),
    ...(r.deleted ? { deleted: true } : {}),
  };
}

/** همهٔ پلن‌ها و مدت‌ها به ترتیب پنل، حذف‌شده‌ها هم (با deleted)؛ هر دو جدول برای همه خواندنی است. */
export async function readCatalog(db: Queryable, onlyForSale = false): Promise<FullCatalog> {
  const filter = onlyForSale ? 'where deleted_at is null and not hidden' : '';
  const [p, t] = await Promise.all([
    db.query<PlanRow>(
      `select id, icon, name, blurb, seats, monthly, annual, file_limit, case when discount_until > now() then discount else 0 end as discount, discount_until, extra_monthly, extra_max, free_limit, free_voice, free_links, features, badge, hidden, deleted_at is not null as deleted,
              g.off as global_off, g.ends_at as global_until
         from plans left join catalog_discounts g on g.kind = 'public' and g.ends_at > now()
         ${filter} order by deleted_at is not null, sort, created_at, id`,
    ),
    db.query<TermRow>(
      `select id, name, months, gift, gift_days, off, hidden, deleted_at is not null as deleted from terms ${filter} order by deleted_at is not null, sort, created_at, id`,
    ),
  ]);
  const first = p.rows[0];
  const globalDiscount = first?.global_off && first.global_until ? { off: first.global_off, until: first.global_until.toISOString() } : undefined;
  return { plans: p.rows.map(planOut), terms: t.rows.map(termOut), globalDiscount };
}

/** فهرست بی حذف‌شده‌ها؛ پنهان‌ها با پرچم hidden می‌مانند. */
export function live(c: FullCatalog): Catalog {
  return {
    plans: c.plans.filter((p) => !p.deleted).map((p) => withGlobalDiscount(p, c.globalDiscount)),
    terms: c.terms.filter((t) => !t.deleted),
  };
}

// متن‌های قدیمی فقط در خروجی مشتری یکسان می‌شوند؛ نسخهٔ قابل ویرایش مدیر دست‌نخورده می‌ماند.
export function customerPlan(plan: Plan): Plan {
  return { ...plan, features: planFeatures(plan) };
}

export interface PublicCatalog extends Catalog {
  trialDays: number;
}

/**
 * GET /plans: پلن‌ها و مدت‌های فروشی برای سایت معرفی و صفحهٔ خرید. داده عمومی است، پس هر مبدأیی می‌خواندش
 * (سایت بوملک در فهرست CORS برنامه نیست).
 */
export async function catalogRoutes(app: FastifyInstance, { pool }: { pool: Pool }) {
  app.get('/plans', async (req, reply) => {
    const { plans, terms } = live(await readCatalog(pool, true));
    const body: PublicCatalog = { plans: plans.map(customerPlan), terms, trialDays: TRIAL_DAYS };
    const tag = '"' + createHash('sha256').update(JSON.stringify(body)).digest('base64url') + '"';
    reply.header('access-control-allow-origin', '*').header('cache-control', 'public, no-cache').header('etag', tag);
    return req.headers['if-none-match'] === tag ? reply.status(304).send() : reply.send(body);
  });
}
