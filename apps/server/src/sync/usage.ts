import { withOffice, type Pool } from '../db';

// Only aggregate in the selected office's own transaction. Vendor sessions never gain access to entities.
export function officeUsage(pool: Pool, officeId: string) {
  return withOffice(pool, officeId, async (db) => {
    const { rows } = await db.query<{ listings: number; clients: number }>(
      `select count(*) filter (where kind = 'listing')::int as listings,
              count(*) filter (where kind = 'client')::int as clients
         from entities
        where office_id = $1 and kind in ('listing', 'client')
          and fields ->> 'deleted' is distinct from 'true'`,
      [officeId],
    );
    return rows[0]!;
  });
}
