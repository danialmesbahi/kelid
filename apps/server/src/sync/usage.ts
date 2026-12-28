import type { FreeLimits } from '@kelid/core/plans';
import { withOffice, type Db, type Pool } from '../db';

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

// Only a successful save consumes a ticket. No audio, ad text or URL is stored.
// The sync transaction deletes the ticket, so a retry cannot charge it twice.
export function fillTicket(pool: Pool, office: string, user: string, form: 'listing' | 'client', feature: 'voice' | 'links') {
  return withOffice(pool, office, async (db) => {
    await db.query("delete from fill_tickets where created_at < now() - interval '90 days'");
    const { rows } = await db.query<{ id: string }>(
      'insert into fill_tickets(user_id, form, feature) values ($1, $2, $3) returning id', [user, form, feature],
    );
    return rows[0]!.id;
  });
}

export type FillSave = { id: string; form: 'listing' | 'client'; feature: 'voice' | 'links' };

export async function chargeFills(db: Db, user: string, saves: FillSave[], left: FreeLimits | null) {
  if (!saves.length) return true;
  // A user may have several drafts open while only one credit remains.
  const { rows } = await db.query<{ id: string; feature: FillSave['feature'] }>(
    `select t.id, t.feature from fill_tickets t where t.user_id = $2 and exists (
       select 1 from jsonb_to_recordset($1::jsonb) as a(id uuid, form text, feature text)
        where t.id = a.id and t.form = a.form and t.feature = a.feature
     ) for update`,
    [JSON.stringify(saves), user],
  );
  if (!rows.length) return true;
  const voice = rows.filter(r => r.feature === 'voice').length;
  const links = rows.length - voice;
  if (left && (voice > left.voice || links > left.links)) return false;
  await db.query('delete from fill_tickets where id = any($1::uuid[])', [rows.map(r => r.id)]);
  await db.query(
    `insert into office_feature_usage (saved_voice, saved_links) values ($1, $2)
     on conflict (office_id) do update set
       saved_voice = office_feature_usage.saved_voice + excluded.saved_voice,
       saved_links = office_feature_usage.saved_links + excluded.saved_links`,
    [voice, links],
  );
  return true;
}
