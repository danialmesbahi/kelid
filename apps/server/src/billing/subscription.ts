import type { FastifyReply, FastifyRequest } from 'fastify';
import type { KeyObject } from 'node:crypto';
import { FREE_PLAN, isFileOnly, freeExhausted, type PlanId, type FreeLimits } from '@kelid/core/plans';
import { withOffice, type Db, type Pool } from '../db';
import { signLicense } from './license';

export interface Subscription {
  plan: PlanId;
  trial: boolean;
  expiresAt: Date;
  seats: number;
  /** تیم بوملک دفتر را معلق کرده (پنل فروشنده)؛ مثل اشتراک تمام‌شده فقط خواندن باز است. */
  suspended: boolean;
  active: boolean;
  fallback: FreeLimits;
  fileLimit?: number;
  used: FreeLimits;
}

/** اشتراک دفتر؛ دفتر تراکنش باید از قبل همین دفتر باشد (withOffice یا set_config). */
export async function readSubscription(db: Db, officeId: string): Promise<Subscription | null> {
  const { rows } = await db.query<{
    plan: string; trial: boolean; expires_at: Date; seats: number; suspended: boolean; active: boolean;
    file_limit: number | null; free: boolean; free_limit: number; free_voice: number; free_links: number; files: number; voice: number; links: number;
  }>(
    `select o.plan, o.trial, o.expires_at, o.seats, o.suspended_at is not null as suspended, kelid_free(o) as free,
            o.suspended_at is null as active,
            paid.file_limit, f.free_limit, f.free_voice, f.free_links,
            (select count(*)::int from entities e where e.office_id = o.id and e.kind = 'listing') as files,
            coalesce(u.saved_voice, 0) as voice, coalesce(u.saved_links, 0) as links
       from offices o left join plans paid on paid.id = o.plan left join office_feature_usage u on u.office_id = o.id cross join plans f where o.id = $1 and f.id = 'free'`,
    [officeId],
  );
  const r = rows[0];
  if (!r) return null;
  // ردیف پلن هیچ‌وقت پاک نمی‌شود (حذف از پنل نرم است)، پس پلن دفتر تا خرید بعدی همان می‌ماند.
  return {
    plan: r.free ? FREE_PLAN : r.plan, trial: !r.free && r.trial, expiresAt: r.expires_at,
    seats: r.free ? 1 : r.seats, suspended: r.suspended, active: r.active,
    fallback: { files: r.free_limit, voice: r.free_voice, links: r.free_links },
    ...(!r.free && !r.trial && r.file_limit ? { fileLimit: r.file_limit } : {}),
    used: { files: r.files, voice: r.voice, links: r.links },
  };
}

export function licenseOf(key: KeyObject, officeId: string, s: Subscription): string {
  return signLicense(key, { office: officeId, plan: s.plan, seats: s.seats, trial: s.trial, expiresAt: s.expiresAt, suspended: s.suspended, fallback: s.fallback, fileLimit: s.fileLimit, used: s.used });
}

/**
 * نوشتن داده (ارسال تغییرها، عکس، دعوت همکار) فقط با اشتراک فعال. خواندن همیشه باز است:
 * دفتری که اشتراکش تمام شده هم اطلاعاتش را می‌بیند و چیزی از دستش نمی‌رود.
 */
export function requireActive(pool: Pool, feature?: 'voice' | 'links' | 'text') {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const off = req.auth!.off;
    const sub = await withOffice(pool, off, (db) => readSubscription(db, off));
    if (!sub?.active) return reply.status(402).send({ error: 'subscription' });
    if (feature && isFileOnly(sub)) return reply.status(402).send({ error: 'upgrade_required', feature });
    if (sub.plan !== FREE_PLAN) return;
    if ((feature && feature !== 'text' && sub.used[feature] >= sub.fallback[feature]) || freeExhausted(sub.fallback, sub.used)) {
      return reply.status(402).send({ error: 'upgrade_required', feature });
    }
  };
}
