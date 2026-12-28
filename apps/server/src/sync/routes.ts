import cluster from 'node:cluster';
import { folderLimit, freeExhausted, isFileOnly, remainingFree } from '@kelid/core/plans';
import type { FastifyInstance } from 'fastify';
import { applyServerChange, decodeHlc, Hlc, sanitizeFields, SYNC_KINDS, type EntityState, type SyncKind } from '@kelid/core/sync';
import { authGuard, type AuthOptions } from '../auth/routes';
import { accessExpiry } from '../auth/tokens';
import { withOffice } from '../db';
import { securityHeaders } from '../headers';
import { announce, type LiveHub } from './live';
import { chargeFills, type FillSave } from './usage';
import { readSubscription, requireActive } from '../billing/subscription';
import { PhotoBlobs, sniffImage, sniffVideo, type ImageMime, type PhotoPart } from '../storage/photos';

export const PUSH_MAX = 500;
const PHOTO_MAX = 2 * 1024 * 1024;
const THUMB_MAX = 256 * 1024;
/** ویدیوی ملک تا ۲ دقیقه؛ دستگاه پیش از ارسال کوچکش می‌کند (حدود ۲۰ مگ)، این سقف فقط جای اطمینان است. */
export const VIDEO_MAX = 40 * 1024 * 1024;
const idParam = { type: 'object', additionalProperties: false, required: ['id'], properties: { id: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' } } } as const;
const b64 = (max: number) => ({ type: 'string', maxLength: Math.ceil(max / 3) * 4, pattern: '^[A-Za-z0-9+/]*={0,2}$' }) as const;
const photoSchema = {
  params: idParam,
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['mime', 'bytes', 'thumb'],
    properties: { mime: { type: 'string', enum: ['image/webp', 'image/jpeg', 'image/png'] }, bytes: b64(PHOTO_MAX), thumb: b64(THUMB_MAX) },
  },
} as const;

const partParam = {
  type: 'object',
  additionalProperties: false,
  required: ['id', 'part'],
  properties: { id: idParam.properties.id, part: { type: 'string', enum: ['full', 'thumb'] } },
} as const;

/**
 * مشاوری که اجازهٔ دیدن شمارهٔ مالک‌ها را ندارد: شماره هرگز به دستگاهش نمی‌رسد. نام مالک و بقیهٔ فایل می‌رسد.
 */
export function hideOwnerPhone(fields: Record<string, unknown>): Record<string, unknown> {
  const o = fields.owner;
  if (!o || typeof o !== 'object' || Array.isArray(o) || !(o as { phone?: unknown }).phone) return fields;
  return { ...fields, owner: { ...o, phone: '' } };
}

/**
 * و چون شماره را ندیده، نمی‌تواند عوضش کند یا پاکش کند (ویرایش نام مالک روی دستگاهش شمارهٔ خالی می‌فرستد).
 * شمارهٔ خالی را می‌تواند پر کند: فایلی که خودش ثبت می‌کند.
 */
export function keepOwnerPhone(incoming: Record<string, unknown>, current: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!('owner' in incoming)) return incoming;
  const cur = current?.owner as { phone?: unknown } | undefined;
  const phone = cur && typeof cur === 'object' && typeof cur.phone === 'string' ? cur.phone : '';
  if (!phone) return incoming;
  const o = incoming.owner;
  if (!o || typeof o !== 'object' || Array.isArray(o)) {
    const { owner: _drop, ...rest } = incoming;
    return rest;
  }
  return { ...incoming, owner: { ...o, phone } };
}

/** فایل و مشتری می‌توانند خصوصی باشند؛ بقیه (قرار، کار، معامله) همیشه مال همهٔ دفترند. */
const OWNED = new Set<SyncKind>(['listing', 'client']);

/**
 * ثبت‌کننده را سرور می‌گذارد، نه دستگاه. رکورد خصوصیِ دیگری برای این کاربر وجود ندارد: تغییرش کنار گذاشته می‌شود.
 * خصوصی/عمومی کردن هم فقط کار ثبت‌کننده است؛ رکوردهای قدیمی که ثبت‌کننده ندارند عمومی می‌مانند.
 */
export function ownedChange(kind: SyncKind, incoming: Record<string, unknown>, current: Record<string, unknown> | undefined, me: string): Record<string, unknown> | null {
  // پوشه شخصی است، حتی مدیر دفتر به پوشهٔ عضو دیگر دسترسی ندارد.
  if (kind === 'folder') {
    if (current && current.createdBy !== me) return null;
    const fields = sanitizeFields('folder', incoming);
    if (!current && (!fields.name || !fields.listingIds)) return null;
    fields.createdBy = me;
    return fields;
  }
  if (!OWNED.has(kind)) return incoming;
  const owner = current?.createdBy;
  if (current && current.private === true && owner !== me) return null;
  const { createdBy: _drop, ...fields } = incoming;
  if (!current) fields.createdBy = me;
  else if (owner !== me) delete fields.private;
  return fields;
}

export const PULL_MAX = 500;
// پراکسی‌ها و NATها اتصال بی‌صدا را می‌بندند؛ یک خط خالی هر چند ثانیه بازش نگه می‌دارد.
const HEARTBEAT_MS = 25_000;
// دستگاهی که ساعتش جلوست نباید تا ابد برنده باشد؛ زمان‌های بیش از یک دقیقه جلوتر از سرور با ساعت سرور عوض می‌شوند.
const FUTURE_SLACK_MS = 60_000;

interface Change {
  seq: number;
  kind: SyncKind;
  id: string;
  fields: Record<string, unknown>;
  hlc: string;
}

const pushSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['changes'],
    properties: {
      changes: {
        type: 'array',
        maxItems: PUSH_MAX,
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['seq', 'kind', 'id', 'fields', 'hlc'],
          properties: {
            seq: { type: 'integer', minimum: 0 },
            kind: { type: 'string', enum: [...SYNC_KINDS] },
            id: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' },
            fields: { type: 'object', maxProperties: 60, propertyNames: { pattern: '^[a-zA-Z][a-zA-Z0-9]{0,39}$' } },
            hlc: { type: 'string', pattern: '^[0-9a-z]{10}-[0-9a-z]{5}-[0-9a-z]{1,16}$' },
          },
        },
      },
    },
  },
} as const;

const pullSchema = {
  querystring: {
    type: 'object',
    additionalProperties: false,
    properties: { folders: { type: 'string', enum: ['1'] }, cursor: { type: 'string', pattern: '^[0-9]{1,19}$' }, limit: { type: 'integer', minimum: 1, maximum: PULL_MAX } },
  },
} as const;

/**
 * همگام‌سازی دفتر: push صف تغییرهای یک دستگاه را ادغام می‌کند، pull هر چه بعد از نشانگر دستگاه عوض شده برمی‌گرداند.
 * همه‌چیز داخل withOffice است؛ RLS نمی‌گذارد دستگاهی حتی با شناسهٔ ساختگی به رکورد دفتر دیگری برسد.
 */
export async function syncRoutes(app: FastifyInstance, { pool, jwtSecret, hub, photos = new PhotoBlobs(null) }: AuthOptions & { hub: LiveHub; photos?: PhotoBlobs }) {
  const requireAuth = authGuard(pool, jwtSecret);
  // بعد از پایان اشتراک فقط خواندن: تغییرهای دستگاه در صفش می‌ماند تا تمدید، چیزی گم نمی‌شود.
  const writable = [requireAuth, requireActive(pool)];
  // هر پروسهٔ cluster گره جدای خودش را دارد تا دو زمان سرور هیچ‌وقت یکی نشوند.
  const serverClock = new Hlc(cluster.worker ? `srv${cluster.worker.id.toString(36)}` : 'srv');

  app.post('/sync/push', { preHandler: requireAuth, bodyLimit: 8 * 1024 * 1024, schema: pushSchema }, async (req, reply) => {
    const changes = (req.body as { changes: Change[] }).changes;
    const office = req.auth!.off;
    const phones = req.member!.ownerPhones;
    const me = req.auth!.sub;
    let maxHlc: string | null = null;
    const blocked = await withOffice(pool, office, async (db) => {
      // ارسال‌های هم‌زمان یک دفتر پشت هم؛ هم ترتیب نسخه‌ها درست می‌ماند هم پلاک تکراری داده نمی‌شود.
      await db.query('select pg_advisory_xact_lock(hashtext($1))', [`kelid:sync:${office}`]);
      const kinds = changes.map((c) => c.kind);
      const ids = changes.map((c) => c.id);
      const { rows } = await db.query<{ kind: SyncKind; id: string; fields: Record<string, unknown>; clocks: Record<string, string> }>(
        'select kind, id, fields, clocks from entities where (kind, id) in (select * from unnest($1::text[], $2::text[])) for update',
        [kinds, ids],
      );
      const states = new Map<string, EntityState>(rows.map((r) => [`${r.kind}:${r.id}`, { fields: r.fields, clocks: r.clocks }]));
      const dirty = new Set<string>();
      let added = 0;
      const fills: FillSave[] = [];
      // فایل‌هایی که خصوصی یا عمومی شدند؛ عکس‌هایشان هم باید دوباره به دستگاه‌ها برسد (یا از آن‌ها پاک شود).
      const flipped = new Set<string>();
      let taken: Set<number> | null = null;
      const assignPlaque = async () => {
        if (taken) return taken;
        const r = await db.query<{ p: number }>("select (fields ->> 'plaque')::int as p from entities where kind = 'listing' and fields ? 'plaque'");
        return (taken = new Set(r.rows.map((x) => x.p)));
      };

      for (const c of changes) {
        const key = `${c.kind}:${c.id}`;
        const wall = decodeHlc(c.hlc)?.wall ?? 0;
        const hlc = wall > Date.now() + FUTURE_SLACK_MS ? serverClock.now() : c.hlc;
        const cur = states.get(key);
        // پلاک‌های گرفته‌شده فقط وقتی خوانده می‌شوند که فایل تازه‌ای آمده باشد.
        const plaques = c.kind === 'listing' && typeof cur?.fields.plaque !== 'number' ? await assignPlaque() : null;
        const { fillTickets, ...incoming } = c.fields;
        const owned = ownedChange(c.kind, incoming, cur?.fields, me);
        if (!owned) continue;
        const fields = !phones && c.kind === 'listing' ? keepOwnerPhone(owned, cur?.fields) : owned;
        const { state, changed } = applyServerChange(cur, { kind: c.kind, fields, hlc }, (proposed) => {
          const p = proposed !== null && !plaques!.has(proposed) ? proposed : Math.max(0, ...plaques!) + 1;
          plaques!.add(p);
          return p;
        });
        if (!changed) continue;
        if (c.kind === 'listing' && !cur) added++;
        if ((c.kind === 'listing' || c.kind === 'client') && state.fields.deleted !== true && fillTickets && typeof fillTickets === 'object') {
          for (const feature of ['voice', 'links'] as const) {
            const id = (fillTickets as Record<string, unknown>)[feature];
            if (typeof id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) {
              fills.push({ id, form: c.kind, feature });
            }
          }
        }
        if (c.kind === 'listing' && cur && (cur.fields.private === true) !== (state.fields.private === true)) flipped.add(c.id);
        states.set(key, state);
        dirty.add(key);
        if (!maxHlc || hlc > maxHlc) maxHlc = hlc;
      }

      // Check the current allowance under the office lock. A retry of the last
      // accepted batch must still be acknowledged after it exhausted the quota.
      const sub = await readSubscription(db, office);
      if (!sub?.active) return { error: 'subscription' };
      if (!dirty.size) return;
      if (isFileOnly(sub) && (fills.length || [...dirty].some(key => /^(visit|deal|todo):/.test(key)))) {
        return { error: 'upgrade_required' };
      }
      if (added && sub.fileLimit && sub.used.files + added > sub.fileLimit) return { error: 'file_limit', limit: sub.fileLimit };
      const folderMax = folderLimit(sub);
      if (folderMax && kinds.includes('folder')) {
        // Compare original rows with the final batch, including retries and deletes.
        const before = new Map(rows.filter(r => r.kind === 'folder').map(r => [r.id, r.fields]));
        let addedFolders = 0;
        for (const key of dirty) {
          if (!key.startsWith('folder:')) continue;
          const old = before.get(key.slice('folder:'.length));
          const next = states.get(key)!.fields;
          addedFolders += Number(next.deleted !== true) - Number(!!old && old.deleted !== true);
        }
        if (addedFolders > 0) {
          const count = await db.query<{ n: number }>(
            `select count(*)::int as n from entities where office_id = $1 and kind = 'folder'
             and fields ->> 'createdBy' = $2 and (fields ->> 'deleted') is distinct from 'true'`, [office, me]);
          if (count.rows[0]!.n + addedFolders > folderMax) return { error: 'folder_limit', limit: folderMax };
        }
      }
      const left = sub.plan === 'free' ? remainingFree(sub.fallback, sub.used) : null;
      if (left && freeExhausted(sub.fallback, sub.used)) return { error: 'upgrade_required' };
      if (left && added > left.files) return { error: 'file_limit', limit: sub.fallback.files };
      if (!await chargeFills(db, me, fills, left)) return { error: 'upgrade_required' };
      const records = [...dirty].map((key) => {
        const i = key.indexOf(':');
        const s = states.get(key)!;
        return { kind: key.slice(0, i), id: key.slice(i + 1), fields: s.fields, clocks: s.clocks };
      });
      await db.query(
        `insert into entities (kind, id, fields, clocks)
         select kind, id, fields, clocks from jsonb_to_recordset($1::jsonb) as x(kind text, id text, fields jsonb, clocks jsonb)
         on conflict (office_id, kind, id) do update set fields = excluded.fields, clocks = excluded.clocks, version = nextval('entity_version')`,
        [JSON.stringify(records)],
      );
      if (flipped.size) {
        await db.query("update entities set version = nextval('entity_version') where kind = 'photo' and fields ->> 'listingId' = any($1::text[])", [[...flipped]]);
      }
      if (fills.length || added) {
        await db.query("select pg_notify('kelid_live', json_build_object('o', $1::text, 'k', 'billing')::text)", [office]);
      }
      await announce(db, office, req.auth!.dev);
    });
    if (blocked) return reply.status(402).send(blocked);
    return { ok: true, hlc: maxHlc };
  });

  // بایت عکس‌ها جدا از تغییرها: هر عکس یک بار بالا می‌رود و هر دستگاه یک بار پایین می‌آوردش.
  app.post('/sync/photos/:id', { preHandler: writable, bodyLimit: 4 * 1024 * 1024, schema: photoSchema }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body as { mime: string; bytes: string; thumb: string };
    const bytes = Buffer.from(body.bytes, 'base64');
    const thumb = Buffer.from(body.thumb, 'base64');
    // فقط تصویر واقعی پذیرفته می‌شود: امضای چند بایت اول باید با نوعش بخواند.
    const thumbMime = sniffImage(thumb);
    if (bytes.length > PHOTO_MAX || thumb.length > THUMB_MAX || sniffImage(bytes) !== body.mime || !thumbMime) return reply.status(400).send({ error: 'bad_photo' });
    const office = req.auth!.off;
    // دستگاه‌هایی که مشخصات عکس را دارند ولی بایتش را نه، همین حالا می‌گیرندش.
    await photos.put(pool, office, id, { mime: body.mime as ImageMime, bytes, thumb, thumbMime }, (db) => announce(db, office, req.auth!.dev));
    return reply.status(204).send();
  });

  /**
   * ویدیو بزرگ‌تر از آن است که base64 در JSON برود: بدنه بایت خام است، اول بندانگشتی (طولش در x-thumb-length) و بعد خود ویدیو.
   * مثل عکس فقط نوعی پذیرفته می‌شود که امضای بایت‌هایش بخواند، و یک بار نوشته می‌شود.
   */
  void app.register(async (raw) => {
    raw.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: VIDEO_MAX + THUMB_MAX }, (_req, body, done) => done(null, body));
    raw.post('/sync/videos/:id', { preHandler: writable, bodyLimit: VIDEO_MAX + THUMB_MAX, schema: { params: idParam } }, async (req, reply) => {
      const { id } = req.params as { id: string };
      const body = req.body;
      const thumbLen = Number(req.headers['x-thumb-length']);
      if (!Buffer.isBuffer(body) || !Number.isInteger(thumbLen) || thumbLen <= 0 || thumbLen > THUMB_MAX || thumbLen >= body.length) return reply.status(400).send({ error: 'bad_photo' });
      const thumb = body.subarray(0, thumbLen);
      const bytes = body.subarray(thumbLen);
      const thumbMime = sniffImage(thumb);
      const mime = sniffVideo(bytes);
      if (!thumbMime || !mime || bytes.length > VIDEO_MAX || req.headers['x-video-mime'] !== mime) return reply.status(400).send({ error: 'bad_photo' });
      const office = req.auth!.off;
      await photos.put(pool, office, id, { mime, bytes, thumb, thumbMime }, (db) => announce(db, office, req.auth!.dev));
      return reply.status(204).send();
    });
  });

  /**
   * اتصال زنده (Server-Sent Events): وقتی دستگاه دیگری از همین دفتر چیزی فرستاد، فقط «تازه داری» می‌آید و
   * دستگاه همان pull همیشگی را می‌زند. داده از این راه نمی‌آید؛ پس هر دسترسی همچنان از RLS و pull می‌گذرد.
   * عمر اتصال از توکنش بیشتر نیست و دستگاهِ بیرون‌شده همان لحظه قطع می‌شود.
   */
  app.get('/sync/events', { preHandler: requireAuth }, async (req, reply) => {
    const { off, dev } = req.auth!;
    if (!hub.hasRoom(off)) return reply.status(503).header('retry-after', '30').send({ error: 'busy' });
    await hub.ready();
    const ttl = accessExpiry(req.headers.authorization!.slice(7)) - Date.now();
    if (ttl <= 0) return reply.status(401).send({ error: 'unauthorized' });

    reply.hijack();
    const res = reply.raw;
    const head: Record<string, string> = { ...securityHeaders };
    for (const [k, v] of Object.entries(reply.getHeaders())) if (typeof v === 'string') head[k] = v;
    res.writeHead(200, { ...head, 'content-type': 'text/event-stream; charset=utf-8', 'x-accel-buffering': 'no' });
    res.write('retry: 3000\n: ready\n\n');

    let open = true;
    const close = () => {
      if (!open) return;
      open = false;
      clearInterval(beat);
      clearTimeout(expire);
      remove();
      res.end();
    };
    const beat = setInterval(() => res.write(': \n\n'), HEARTBEAT_MS);
    // توکن تمام شد ⇒ اتصال بسته می‌شود و دستگاه با توکن تازه (و بررسی دوبارهٔ دستگاه) برمی‌گردد.
    const expire = setTimeout(close, ttl);
    const remove = hub.add({
      office: off,
      device: dev,
      ping: () => open && res.write('data: change\n\n'),
      billing: () => open && res.write('event: billing\ndata: 1\n\n'),
      close,
    });
    req.raw.on('close', close);
    res.on('error', close);
  });

  /**
   * بایت خام عکس (بی base64، یک‌سوم سبک‌تر). دستگاه‌ها اول بندانگشتی همه را می‌گیرند تا فهرست‌ها پر شوند و
   * عکس کامل را بعداً، کم‌کم یا همان لحظه که کسی بازش کرد. دستگاه عکس را در دیتابیس خودش نگه می‌دارد، پس no-store می‌ماند.
   */
  app.get('/sync/photos/:id/:part', { preHandler: requireAuth, schema: { params: partParam } }, async (req, reply) => {
    const { id, part } = req.params as { id: string; part: PhotoPart };
    const office = req.auth!.off;
    const ref = await withOffice(pool, office, async (db) => {
      // عکس فایل خصوصیِ همکار حتی با شناسه‌اش هم داده نمی‌شود.
      const hidden = await db.query(
        `select 1 from entities p join entities l on l.kind = 'listing' and l.id = p.fields ->> 'listingId'
          where p.kind = 'photo' and p.id = $1 and l.fields ->> 'private' = 'true' and l.fields ->> 'createdBy' is distinct from $2`,
        [id, req.auth!.sub],
      );
      return hidden.rowCount ? null : photos.ref(db, id, part);
    });
    // هنوز بالا نیامده (دستگاه صاحبش آفلاین است)؛ دستگاه دفعهٔ بعد دوباره می‌پرسد.
    if (!ref) return reply.status(404).send({ error: 'not_found' });
    const bytes = await photos.bytes(ref);
    if (!bytes) {
      req.log.error({ photo: id, part }, 'photo object missing from storage');
      return reply.status(404).send({ error: 'not_found' });
    }
    return reply.header('content-type', ref.mime).send(bytes);
  });

  app.get('/sync/pull', { preHandler: requireAuth, schema: pullSchema }, async (req, reply) => {
    const q = req.query as { cursor?: string; limit?: number; folders?: string };
    const limit = q.limit ?? PULL_MAX;
    // fields همان متن JSON دیتابیس است و دست‌نخورده در پاسخ می‌نشیند؛ parse و دوباره stringify کردن هزاران فایل
    // پرهزینه‌ترین کار سرور زیر بار بود. بزرگ‌ترین زمان هر ردیف هم در خود دیتابیس حساب می‌شود.
    // فایل و مشتری خصوصیِ همکار (و عکس‌های آن فایل) فقط به‌صورت «پنهان» می‌رسد تا دستگاه هر نسخهٔ قبلی‌اش را پاک کند.
    const rows = await withOffice(pool, req.auth!.off, async (db) => {
      const r = await db.query<{ kind: SyncKind; id: string; fields: string; hlc: string | null; version: string }>(
        `select kind, id, case when hidden then '{"hidden":true}' else fields::text end as fields, hlc, version from (
           select e.kind, e.id, e.fields, e.version, (select max(value) from jsonb_each_text(e.clocks)) as hlc,
             case when e.kind in ('listing', 'client') then e.fields ->> 'private' = 'true' and e.fields ->> 'createdBy' is distinct from $3
                  when e.kind = 'photo' then exists (
                    select 1 from entities l where l.kind = 'listing' and l.id = e.fields ->> 'listingId'
                      and l.fields ->> 'private' = 'true' and l.fields ->> 'createdBy' is distinct from $3)
                  else false end as hidden
           from entities e where e.version > $1
             and (e.kind <> 'folder' or ($4::boolean and e.fields ->> 'createdBy' = $3))
           order by e.version limit $2) x order by version`,
        // نسخه‌های قدیمی جدول پوشه ندارند و نوع ناشناخته دریافت نمی‌کنند.
        [q.cursor ?? '0', limit, req.auth!.sub, q.folders === '1'],
      );
      return r.rows;
    });
    let hlc: string | null = null;
    for (const r of rows) if (r.hlc && (!hlc || r.hlc > hlc)) hlc = r.hlc;
    const phones = req.member!.ownerPhones;
    const entities = rows.map((r) => {
      const fields = phones || r.kind !== 'listing' ? r.fields : JSON.stringify(hideOwnerPhone(JSON.parse(r.fields) as Record<string, unknown>));
      return `{"kind":${JSON.stringify(r.kind)},"id":${JSON.stringify(r.id)},"fields":${fields}}`;
    });
    const tail = JSON.stringify({
      // دستگاه از این می‌فهمد اجازه‌اش عوض شده: گرفته شد ⇒ شماره‌های محلی پاک، داده شد ⇒ دریافت دوباره از اول.
      ownerPhones: phones,
      cursor: rows.at(-1)?.version ?? q.cursor ?? '0',
      more: rows.length === limit,
      hlc,
    });
    return reply.type('application/json; charset=utf-8').send(`{"entities":[${entities.join(',')}],${tail.slice(1)}`);
  });
}
