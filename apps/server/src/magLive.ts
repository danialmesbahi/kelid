import type { ServerResponse } from 'node:http';
import type { FastifyInstance } from 'fastify';
import { withVendor, type Pool, type Queryable } from './db';
import { securityHeaders } from './headers';
import type { LiveHub } from './sync/live';

// The same token goes in the initial HTML and the stream. A save between
// rendering and connecting, or while the browser is offline, cannot get lost.
export async function publicEdition(db: Queryable) {
  const result = await db.query<{ version: string; delay: number | null }>(`
    select md5(coalesce(string_agg(revision::text, ',' order by id) filter (where publish_at <= now()), '')) as version,
           extract(epoch from (min(publish_at) filter (where publish_at > now()) - now()))::float8 * 1000 as delay
      from mag_posts where publish_at is not null`);
  return result.rows[0]!;
}

export function magazineLive(app: FastifyInstance, pool: Pool, hub: LiveHub) {
  const readers = new Set<ServerResponse>();
  let version: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let unsubscribe: (() => void) | undefined;
  let running = false;
  let dirty = false;

  function send(res: ServerResponse, text: string) {
    if (res.writableNeedDrain) res.destroy();
    else res.write(text);
  }

  // One timer per worker, even with many open articles. Recheck on publication
  // time as well as on saves, since scheduled posts need no further writes.
  async function refresh() {
    if (!readers.size) return;
    if (running) {
      dirty = true;
      return;
    }
    running = true;
    clearTimeout(timer);
    let delay = 5000;
    try {
      const edition = await withVendor(pool, publicEdition);
      if (!readers.size) return;
      if (version !== edition.version) {
        version = edition.version;
        for (const reader of readers) send(reader, `data: ${version}\n\n`);
      }
      delay = Math.min(60_000, Math.max(10, Math.ceil(edition.delay ?? 60_000)));
    } catch (err) {
      app.log.warn({ err }, 'mag: cannot refresh public edition');
    } finally {
      running = false;
      if (readers.size) timer = setTimeout(refresh, dirty ? 0 : delay);
      dirty = false;
    }
  }

  function stop() {
    clearInterval(heartbeat);
    clearTimeout(timer);
    unsubscribe?.();
    version = undefined;
  }

  app.addHook('preClose', async () => {
    stop();
    for (const reader of readers) reader.end();
    readers.clear();
  });

  app.get('/mag/_live', { exposeHeadRoute: false }, (req, reply) => {
    if (req.headers['sec-fetch-site'] === 'cross-site') return reply.code(403).send();
    if (readers.size >= 5000) return reply.code(503).send();
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, { ...securityHeaders, 'content-type': 'text/event-stream; charset=utf-8', 'x-accel-buffering': 'no' });
    res.write('retry: 2000\n\n');
    res.once('close', () => {
      if (readers.delete(res) && !readers.size) stop();
    });
    readers.add(res);
    if (readers.size === 1) {
      unsubscribe = hub.watchMagazine(refresh);
      heartbeat = setInterval(() => {
        for (const reader of readers) send(reader, ': keep-alive\n\n');
      }, 20_000);
      void hub.ready().then(refresh);
    } else if (version) send(res, `data: ${version}\n\n`);
  });
}
