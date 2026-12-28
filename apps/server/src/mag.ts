import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { magPath, magSlug, mediaId, type MagCard } from '@kelid/core/mag';
import { fillMagazine, type Story } from '../../site/build/mag';
import { magazinePolicy } from '../../site/build/policy';
import { pageNumber } from '../../site/src/magPages';
import { withVendor, type Pool } from './db';
import { sendVideo, type ClipRoute } from './magVideo';
import { magazineLive, publicEdition } from './magLive';
import type { LiveHub } from './sync/live';
import { RateLimiter } from './auth/rateLimit';

// The Vite build supplies the same header, footer, icons and hashed assets as the
// rest of the site. Publication eligibility is evaluated by PostgreSQL on every read.
const siteRoot = fileURLToPath(new URL(process.env.BOOMELK_RELEASE ? '../../../site/' : '../../site/dist/', import.meta.url));
const fields = `slug,title,summary,category,cover,cover_alt as "coverAlt",minutes,publish_at as "publishAt"`;
const dates = (row: MagCard) => ({ ...row, publishAt: new Date(row.publishAt!).toISOString() });
export function magazineRoutes(app: FastifyInstance, pool: Pool, hub: LiveHub) {
  magazineLive(app, pool, hub);
  const limiter = new RateLimiter(120, 60000);
  const template = () => readFile(join(siteRoot, 'mag/index.html'), 'utf8');
  async function page(reply: FastifyReply) {
    const nonce = randomBytes(18).toString('base64');
    reply.type('text/html; charset=utf-8').header('content-security-policy', magazinePolicy(nonce));
    return (await template()).replace(/<script(?= |>)/g, '<script nonce="' + nonce + '"');
  }
  app.get<ClipRoute>('/mag/video/:id/:name', (req, reply) => sendVideo(pool, req, reply, 'published'));
  app.get('/mag', (_, reply) => reply.redirect('/mag/', 301));
  app.get('/mag/index.html', (_, reply) => reply.redirect('/mag/', 301));
  app.get<{ Querystring: { page?: string } }>('/mag/', async (req, reply) => {
    const { version, rows } = await withVendor(pool, async (db) => {
      const { version } = await publicEdition(db);
      const { rows } = await db.query<MagCard>(`select ${fields} from mag_posts where publish_at<=now() order by publish_at desc,id`);
      return { version, rows };
    });
    return fillMagazine(await page(reply), rows.map(dates), undefined, version, pageNumber(req.query.page));
  });
  app.get('/mag/sitemap.xml', async (_, reply) => {
    const site = (await template()).match(/<link rel="canonical" href="(https?:\/\/[^/"]+)\/mag\/">/)?.[1];
    if (!site) throw Error('Missing site URL');
    const rows = await withVendor(
      pool,
      async (db) =>
        (
          await db.query<{ slug: string; updated: Date }>(
            'select slug,greatest(publish_at,updated_at) as updated from mag_posts where publish_at<=now() order by publish_at desc,id',
          )
        ).rows,
    );
    return reply.type('application/xml; charset=utf-8').send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${rows.map((p) => `<url><loc>${site}${magPath(p.slug)}</loc><lastmod>${p.updated.toISOString()}</lastmod></url>`).join('\n')}
</urlset>`);
  });
  app.get<{ Params: { id: string; name: string } }>('/mag/media/:id/:name', async (req, reply) => {
    const { id, name } = req.params;
    if (!mediaId.test(id) || !/^[a-f0-9]{64}\.webp$/.test(name)) return reply.code(404).send();
    const media = await withVendor(
      pool,
      async (db) =>
        (
          await db.query<{ data: Buffer }>(
            `select data from mag_images i join mag_posts p on i.post_id=p.id
        where p.id::text=$1 and name=$2 and p.publish_at<=now()`,
            [id, name],
          )
        ).rows[0],
    );
    return media ? reply.type('image/webp').send(media.data) : reply.code(404).send();
  });
  app.get<{ Params: { slug: string } }>('/mag/:slug', async (req, reply) => {
    const slug = req.params.slug;
    if (!slug || magSlug(slug) !== slug) return reply.code(404).send();
    return reply.redirect(magPath(slug), 301);
  });
  app.get<{ Params: { slug: string } }>('/mag/:slug/', async (req, reply) => {
    const result = await withVendor(pool, async (db) => {
      const { version } = await publicEdition(db);
      const row = (
        await db.query<Story>(
          `select ${fields},content,updated_at as "updatedAt",seo_title as "seoTitle",seo_description as "seoDescription"
           from mag_posts where slug=$1 and publish_at<=now()`,
          [req.params.slug],
        )
      ).rows[0];
      if (!row) {
        const previous = await db.query<{ slug: string }>(
          `select p.slug from mag_slug_history h join mag_posts p on h.post_id=p.id
             where h.slug=$1 and p.publish_at<=now() and p.slug<>h.slug`,
          [req.params.slug],
        );
        if (previous.rows[0]) return { redirect: magPath(previous.rows[0].slug) };
        return;
      }
      const more = (
        await db.query<MagCard>(
          `select ${fields} from mag_posts where publish_at<=now() and slug<>$1
         order by (category=$2) desc,publish_at desc limit 3`,
          [row.slug, row.category],
        )
      ).rows;
      return { row, more, version };
    });
    reply.type('text/html; charset=utf-8');
    if (!result) return reply.code(404).send(await readFile(join(siteRoot, '404.html'), 'utf8'));
    if (result.redirect !== undefined) return reply.redirect(result.redirect, 301);
    const { row, more } = result;
    return fillMagazine(await page(reply), more.map(dates), {
      ...row,
      publishAt: new Date(row.publishAt).toISOString(),
      updatedAt: new Date(Math.max(+new Date(row.updatedAt), +new Date(row.publishAt))).toISOString(),
    }, result.version);
  });
  app.post<{ Params: { slug: string } }>('/mag/:slug/view', async (req, reply) => {
    if (req.headers['sec-fetch-site'] === 'cross-site') return reply.code(403).send();
    if (limiter.take(req.ip)) return reply.code(429).send();
    await withVendor(pool, (db) => db.query('update mag_posts set views=views+1 where slug=$1 and publish_at<=now()', [req.params.slug]));
    return reply.code(204).send();
  });
}
