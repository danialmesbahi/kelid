import { createHash, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { normalizeForSearch } from '@kelid/core/persian';
import { cleanDoc, magPageSize, magSlug, mediaId, suggestMagSlug, topics, videoNames, type MagPage, type MagPost, type MagQuery, type MagSave } from '@kelid/core/mag';
import { magAccess } from '@kelid/core/vendorAccess';
import { safeEqual, sha256 } from '../auth/tokens';
import { withVendor, type Db, type Pool } from '../db';
import { articleLimit, readSubmission, saveVideos, sendVideo, uploadLimit, type ClipRoute } from '../magVideo';
import { sniffImage } from '../storage/photos';
import { RateLimiter } from '../auth/rateLimit';
import { announceMagazine } from '../sync/live';
import type { Guard } from './invitations';

const fields = `p.id, p.author_id as "authorId", a.name as author, p.revision, p.slug, p.title, p.summary,
  p.category, p.cover, p.cover_alt as "coverAlt", p.seo_title as "seoTitle", p.seo_description as "seoDescription",
  p.minutes, p.created_at as "createdAt", p.updated_at as "updatedAt", p.publish_at as "publishAt", p.views`;
const dataPrefix = 'data:image/webp;base64,';
const invalid = (code = 'invalid') => {
  throw new Error(code);
};

function prepare(b: MagSave, id: string) {
  function text(s: unknown, limit: number) {
    if (typeof s !== 'string' || s.length > limit || s.includes('\0')) throw Error('invalid');
    return s.trim();
  }
  const title = text(b.title, 150),
    summary = text(b.summary, 400);
  const requested = text(b.slug, 100);
  const slug = requested ? magSlug(requested) : suggestMagSlug(title);
  if (!title || !slug || typeof b.category !== 'string' || !Object.hasOwn(topics, b.category) || !['draft', 'schedule', 'publish', 'update'].includes(b.action))
    invalid();
  const schedule = b.action === 'schedule' ? new Date(b.schedule ?? '') : null;
  if (schedule && !(schedule.getTime() > Date.now())) invalid('bad_time');
  const images = new Map<string, Buffer>();
  function webp(src: string) {
    if (typeof src !== 'string' || !src.startsWith(dataPrefix)) throw Error('bad_file');
    const encoded = src.slice(dataPrefix.length);
    if (encoded.length > 2_000_000) invalid('too_big');
    const data = Buffer.from(encoded, 'base64');
    if (
      data.length < 24 ||
      data.toString('base64') !== encoded ||
      sniffImage(data) !== 'image/webp' ||
      data.readUInt32LE(4) !== data.length - 8 ||
      !['VP8 ', 'VP8L', 'VP8X'].includes(data.toString('latin1', 12, 16)) ||
      !data.readUInt32LE(16) || data.readUInt32LE(16) > data.length - 20
    )
      invalid('bad_file');
    return data;
  }
  function image(src: string) {
    if (images.size >= 12) invalid('too_big');
    const data = webp(src);
    const name = createHash('sha256').update(data).digest('hex') + '.webp';
    images.set(name, data);
    return '/mag/media/' + id + '/' + name;
  }
  const cover = b.cover ? image(b.cover) : '';
  const { doc, minutes, words } = cleanDoc(b.content, image, id);
  if (cover && b.thumbnail) {
    if (b.thumbnail.length > 32000) invalid('too_big');
    // This reserved key can never match the public media route's hashed filenames.
    images.set('thumbnail', webp(b.thumbnail));
  }
  const content = JSON.stringify(doc);
  if (content.length > 240000) invalid('too_big');
  if (b.action !== 'draft' && (!summary || !words || !cover)) invalid('incomplete');
  return {
    images,
    videos: videoNames(doc),
    slug,
    schedule,
    values: [id, slug, title, summary, b.category, cover, text(b.coverAlt, 180), content, text(b.seoTitle, 100), text(b.seoDescription, 200), minutes],
  };
}

export function magRoutes(app: FastifyInstance, pool: Pool, guard: Guard) {
  const limits = new RateLimiter(60, 60000);
  const opts = { preHandler: guard };
  // This plugin is scoped to the editor. Limit the stream before parsing, even
  // when the browser uses chunked transfer and doesn't send a Content-Length.
  app.removeContentTypeParser(['application/json', 'text/plain']);
  app.addContentTypeParser('application/json', { parseAs: 'string', bodyLimit: articleLimit }, app.getDefaultJsonParser('error', 'error'));
  app.addContentTypeParser('multipart/form-data', { parseAs: 'buffer', bodyLimit: uploadLimit }, (_req, body, done) => done(null, body));
  dailyMagazine(app, pool);
  app.get<ClipRoute>('/admin/mag/:id/videos/:name', opts, (req, reply) => sendVideo(pool, req, reply, 'editor'));
  app.get<{ Params: { id: string } }>('/admin/mag/:id/cover', opts, async (req, reply) => {
    if (!mediaId.test(req.params.id)) return reply.code(404).send();
    const actor = req.vendor!;
    const owner = magAccess(actor) === 'magManager' ? null : actor.id;
    // Older posts have only the full cover. The next edit adds a small preview.
    const cover = await withVendor(
      pool,
      async (db) =>
        (
          await db.query<{ data: Buffer }>(
            `select i.data from mag_posts p join mag_images i on i.post_id=p.id
       where p.id=$1 and ($2::uuid is null or p.author_id=$2) and p.cover<>''
         and (i.name='thumbnail' or i.name=split_part(p.cover,'/',5))
       order by (i.name='thumbnail') desc limit 1`,
            [req.params.id, owner],
          )
        ).rows[0],
    );
    return cover ? reply.type('image/webp').send(cover.data) : reply.code(404).send();
  });
  app.get<{ Querystring: Partial<Record<keyof MagQuery, string>> }>('/admin/mag', opts, async (req, reply) => {
    const actor = req.vendor!;
    const owner = magAccess(actor) === 'magManager' ? null : actor.id;
    const { page = '1', status = 'all', sort = 'newest', q = '' } = req.query;
    if (
      typeof page !== 'string' ||
      !/^[1-9]\d{0,8}$/.test(page) ||
      !['all', 'live', 'draft', 'scheduled'].includes(status) ||
      !['newest', 'oldest', 'views'].includes(sort) ||
      typeof q !== 'string' ||
      q.length > 160 ||
      q.includes('\0')
    ) {
      return reply.code(400).send({ error: 'invalid' });
    }
    // Drafts have no publication date. Editing a post must not bump it on the timeline.
    const order = sort === 'oldest' ? 'stamp asc, id asc' : sort === 'views' ? 'views desc, stamp desc, id desc' : 'stamp desc, id desc';
    // Match the Persian keyboard variants in normalizeForSearch. strpos treats % and _ as text.
    // Derive counts and slice from the same permission-filtered snapshot, even on an empty page.
    const result = await withVendor(pool, (db) =>
      db.query<MagPage>(
        `with visible as (
         select p.id, p.author_id as "authorId", a.name as author, p.slug, p.title, p.category, p.cover,
           p.updated_at as "updatedAt", p.publish_at as "publishAt", p.views, coalesce(p.publish_at,p.created_at) as stamp,
           case when p.publish_at is null then 'draft' when p.publish_at > now() then 'scheduled' else 'live' end as stage
         from mag_posts p join vendor_admins a on a.id=p.author_id
         where $1::uuid is null or p.author_id=$1
       ), matches as (
         select * from visible
         where $2::text='' or strpos(lower(regexp_replace(translate(title || author || ($3::jsonb ->> category),
           '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩يىكۀةأإآ', '01234567890123456789ییکههااا'), '[[:space:]‌‍ً-ٰٟ]', '', 'g')), $2)>0
       ), filtered as (
         select * from matches where $4::text='all' or stage=$4
       ), bounds as (
         select least($5::int, greatest(1, (count(*)+$6::int-1)/$6)) as page from filtered
       )
       select (select page from bounds)::int as page,
         (select coalesce(sum(views),0) from visible)::float8 as "totalViews",
         json_build_object('all', count(*), 'draft', count(*) filter (where stage='draft'),
           'scheduled', count(*) filter (where stage='scheduled'), 'live', count(*) filter (where stage='live')) as counts,
         (select coalesce(json_agg(to_jsonb(r)-'stamp' order by ${order}), '[]'::json) from (
           select * from filtered order by ${order} limit $6 offset (select (page-1)*$6 from bounds)
         ) r) as items
       from matches`,
        [owner, normalizeForSearch(q), JSON.stringify(topics), status, Number(page), magPageSize],
      ),
    );
    return result.rows[0]!;
  });
  app.get<{ Params: { id: string } }>('/admin/mag/:id', opts, async (req, reply) => {
    if (!mediaId.test(req.params.id)) return reply.code(404).send({ error: 'not_found' });
    const actor = req.vendor!;
    const post = await withVendor(pool, async (db) => {
      const row = (
        await db.query<MagPost>(
          `select ${fields},p.content from mag_posts p join vendor_admins a on a.id=p.author_id
          where p.id=$1 and ($2::uuid is null or p.author_id=$2) for share of p`,
          [req.params.id, magAccess(actor) === 'magManager' ? null : actor.id],
        )
      ).rows[0];
      if (!row) return;
      const media = await db.query<{ name: string; data: Buffer }>("select name,data from mag_images where post_id=$1 and name<>'thumbnail'", [row.id]);
      const map = new Map(media.rows.map((i) => ['/mag/media/' + row.id + '/' + i.name, dataPrefix + i.data.toString('base64')]));
      const hydrate = (src: string) => map.get(src) ?? '';
      return { ...row, cover: hydrate(row.cover), content: cleanDoc(row.content, hydrate).doc };
    });
    return post ?? reply.code(404).send({ error: 'not_found' });
  });

  // Run after authentication but before buffering any JSON or video bytes.
  const checkUpload: Guard = async (req, reply) => {
    const wait = limits.take(req.vendor!.id);
    if (wait) return reply.header('Retry-After', wait).code(429).send({ error: 'too_many' });
  };
  app.post<{ Body: MagSave | Buffer }>('/admin/mag', { onRequest: [guard, checkUpload] }, async (req, reply) => {
    const actor = req.vendor!;
    const manager = magAccess(actor) === 'magManager';
    let submission: Awaited<ReturnType<typeof readSubmission>>;
    try {
      submission = await readSubmission(req.body, req.headers['content-type'] ?? '');
    } catch (error) {
      const code = error instanceof Error && error.message === 'too_big' ? 'too_big' : 'bad_file';
      return reply.code(400).send({ error: code });
    }
    const { article: b, uploads } = submission;
    if (!b || (b.id !== undefined && (typeof b.id !== 'string' || !mediaId.test(b.id)))) return reply.code(400).send({ error: 'invalid' });
    if (b.action === 'update' && !b.id) return reply.code(400).send({ error: 'invalid' });
    if (!manager && b.action !== 'draft' && b.action !== 'update') return reply.code(403).send({ error: 'forbidden' });
    const id = b.id ?? randomUUID();
    let data: ReturnType<typeof prepare>;
    try {
      data = prepare(b, id);
    } catch (e) {
      const code = e instanceof Error && ['bad_file', 'too_big', 'incomplete', 'bad_time'].includes(e.message) ? e.message : 'invalid';
      return reply.code(400).send({ error: code });
    }
    try {
      const result = await withVendor(pool, async (db) => {
        let published: Date | null = null;
        if (b.id) {
          const old = (
            await db.query<{ revision: string; publish_at: Date | null; slug: string }>(
              'select revision,publish_at,slug from mag_posts where id=$1 and ($2::uuid is null or author_id=$2) for update',
              [id, manager ? null : actor.id],
            )
          ).rows[0];
          if (!old) return 'not_found';
          if (old.revision !== b.revision) return 'stale';
          if (b.action === 'update') {
            // Content edits cannot promote a draft, reschedule it or change its public URL.
            if (!old.publish_at || old.slug !== data.slug) return 'forbidden';
            published = old.publish_at;
          } else if (!manager && old.publish_at) return 'forbidden';
          else if (old.publish_at && old.publish_at.getTime() <= Date.now()) {
            if (old.slug !== data.slug && b.rename !== true) return 'locked_slug';
            if (old.slug !== data.slug || b.action === 'draft') {
              await db.query('insert into mag_slug_history(slug,post_id) values ($1,$2) on conflict do nothing', [old.slug, id]);
            }
            published = old.publish_at;
          }
        }
        const at = b.action === 'draft' ? null : b.action === 'schedule' ? data.schedule : (published ?? new Date());
        const values = [...data.values, at];
        if (b.id) {
          await db.query(
            `update mag_posts set slug=$2,title=$3,summary=$4,category=$5,cover=$6,cover_alt=$7,
            content=$8,seo_title=$9,seo_description=$10,minutes=$11,publish_at=$12,updated_at=now(),revision=gen_random_uuid()
            where id=$1`,
            values,
          );
        } else {
          await insertArticle(db, values, actor.id);
        }
        await checkSlug(db, data.slug, id);
        await db.query('delete from mag_images where post_id=$1 and name <> all($2::text[])', [id, [...data.images.keys()]]);
        for (const [name, bytes] of data.images)
          await db.query(
            `insert into mag_images(post_id,name,data) values($1,$2,$3)
             on conflict (post_id,name) do update set data=excluded.data where excluded.name='thumbnail'`,
            [id, name, bytes],
          );
        await saveVideos(db, id, data.videos, uploads);
        await announceMagazine(db);
        return { id };
      });
      if (typeof result === 'string') return reply.code(result === 'forbidden' ? 403 : result === 'not_found' ? 404 : 409).send({ error: result });
      return result;
    } catch (e) {
      if (e instanceof Error && (e.message === 'too_big' || e.message === 'bad_file')) return reply.code(400).send({ error: e.message });
      if (duplicateSlug(e))
        return reply.code(409).send({ error: 'duplicate_slug' });
      throw e;
    }
  });
}

// A separate credential can only fill tomorrow's 09:00 Tehran slot. It is
// never a vendor session and cannot read drafts or edit existing posts.
function dailyMagazine(app: FastifyInstance, pool: Pool) {
  const { BOOMAG_DAILY_AUTHOR: author, BOOMAG_DAILY_SHA256: digest } = process.env;
  if (!author || !mediaId.test(author) || !digest || !/^[a-f0-9]{64}$/.test(digest)) return;
  const limit = new RateLimiter(30, 60_000);
  const guard: Guard = async (req, reply) => {
    if (limit.take(req.ip)) return reply.code(429).send({ error: 'too_many' });
    const h = req.headers.authorization;
    if (!h?.startsWith('Bearer ') || !safeEqual(sha256(h.slice(7)), Buffer.from(digest, 'hex')))
      return reply.code(401).send({ error: 'unauthorized' });
  };
  const zone = 'Asia/Tehran';
  const route = '/admin/mag/daily';
  app.post<{ Body: { day?: string; article?: MagSave; check?: boolean } }>(route, { onRequest: guard, bodyLimit: 2_500_000 }, async (req, reply) => {
    const b = req.body?.article;
    const check = req.body?.check === true && !b;
    const id = randomUUID();
    let data: ReturnType<typeof prepare> | undefined;
    if (!check) {
      if (!b || b.id !== undefined || b.action !== 'schedule' || b.schedule !== undefined || b.revision !== undefined)
        return reply.code(400).send({ error: 'invalid' });
      try {
        // Validate all publication fields. Only the server sets the timestamp.
        data = prepare({ ...b, action: 'publish' }, id);
        if (data.videos.size || !b.coverAlt.trim() || !b.seoTitle.trim() || !b.seoDescription.trim()) throw Error('invalid');
      } catch {
        return reply.code(400).send({ error: 'invalid' });
      }
    }
    try {
      const result = await withVendor(pool, async db => {
        // Serialize writers across processes and verify the current role inside the transaction.
        const actor = await db.query(
          "select id from vendor_admins where id=$1 and roles=array['magManager'] and disabled_at is null for update",
          [author],
        );
        if (!actor.rowCount) return 'forbidden';
        const { rows: [slot] } = await db.query<{ day: string; at: Date; occupied: boolean }>(
          `with target as (select (now() at time zone $2)::date + 1 as d)
           select to_char(d,'YYYY-MM-DD') as day, (d + time '09:00') at time zone $2 as at,
            exists(select 1 from mag_posts where author_id=$1 and (publish_at at time zone $2)::date=d) as occupied
           from target`, [author, zone],
        );
        if (!slot) throw Error('missing daily slot');
        if (!data) return slot;
        if (req.body.day !== slot.day) return 'wrong_day';
        if (slot.occupied) return 'already_scheduled';
        await insertArticle(db, [...data.values, slot.at], author);
        await checkSlug(db, data.slug, id);
        for (const [name, bytes] of data.images)
          await db.query('insert into mag_images(post_id,name,data) values ($1,$2,$3)', [id, name, bytes]);
        await announceMagazine(db);
        return { ...slot, occupied: true, slug: data.slug };
      });
      if (typeof result === 'string') return reply.code(result === 'forbidden' ? 403 : 409).send({ error: result });
      return result;
    } catch (e) {
      if (duplicateSlug(e)) return reply.code(409).send({ error: 'duplicate_slug' });
      throw e;
    }
  });
}

async function insertArticle(db: Db, values: unknown[], author: string) {
  await db.query(
    `insert into mag_posts(id,slug,title,summary,category,cover,cover_alt,content,
    seo_title,seo_description,minutes,publish_at,author_id)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [...values, author],
  );
}

// Check after taking the unique slug. A concurrent rename must commit its
// history row before releasing the old slug to this write.
async function checkSlug(db: Db, slug: string, id: string) {
  const reserved = await db.query('select 1 from mag_slug_history where slug=$1 and post_id<>$2', [slug, id]);
  if (reserved.rowCount) throw Error('duplicate_slug');
}

function duplicateSlug(e: unknown) {
  return (e as { code?: string })?.code === '23505' || (e instanceof Error && e.message === 'duplicate_slug');
}
