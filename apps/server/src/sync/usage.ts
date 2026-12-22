import { withOffice, type Pool } from '../db';

type Feature = 'voice' | 'divar' | 'sheypoor';
type Usage = Record<Feature | 'listings' | 'clients', number>;

// Store only successful totals. Concurrent requests increment the same row atomically.
export function countUsage(pool: Pool, officeId: string, feature: Feature) {
  return withOffice(pool, officeId, async (db) => {
    await db.query(
      `insert into office_feature_usage (voice, divar, sheypoor)
       values (($1 = 'voice')::int, ($1 = 'divar')::int, ($1 = 'sheypoor')::int)
       on conflict (office_id) do update set
         voice = office_feature_usage.voice + excluded.voice,
         divar = office_feature_usage.divar + excluded.divar,
         sheypoor = office_feature_usage.sheypoor + excluded.sheypoor`,
      [feature],
    );
  });
}

// Only aggregate in the selected office's own transaction. Vendor sessions never gain access to entities.
export function officeUsage(pool: Pool, officeId: string) {
  return withOffice(pool, officeId, async (db) => {
    const { rows } = await db.query<Usage>(
      `select coalesce(u.voice, 0) as voice, coalesce(u.divar, 0) as divar, coalesce(u.sheypoor, 0) as sheypoor, totals.*
         from (select count(*) filter (where kind = 'listing')::int as listings,
              count(*) filter (where kind = 'client')::int as clients
         from entities
        where office_id = $1 and kind in ('listing', 'client')
          and fields ->> 'deleted' is distinct from 'true') totals
         left join office_feature_usage u on u.office_id = $1`,
      [officeId],
    );
    return rows[0]!;
  });
}
