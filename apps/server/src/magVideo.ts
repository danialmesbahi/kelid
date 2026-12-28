import type { FastifyReply, FastifyRequest } from 'fastify';
import { magVideoLimit, mediaId, type MagSave } from '@kelid/core/mag';
import { magAccess } from '@kelid/core/vendorAccess';
import { withVendor, type Db, type Pool } from './db';
import { sniffVideo, type VideoMime } from './storage/photos';

type Uploads = Map<string, { mime: VideoMime; data: Buffer }>;
export const articleLimit = 7_000_000;
export const uploadLimit = magVideoLimit + articleLimit + 65536;

// Existing clients still send JSON. Only new clips travel in the multipart request,
// so editing text does not upload media again or create orphaned drafts.
export async function readSubmission(body: MagSave | Buffer, contentType: string) {
  const uploads: Uploads = new Map();
  if (!Buffer.isBuffer(body)) {
    if (Buffer.byteLength(JSON.stringify(body) ?? '') > articleLimit) throw Error('too_big');
    return { article: body, uploads };
  }
  const form = await new Response(new Uint8Array(body.buffer, body.byteOffset, body.byteLength), { headers: { 'content-type': contentType } }).formData();
  const raw = form.get('article');
  if (typeof raw !== 'string' || form.getAll('article').length !== 1) throw Error('invalid');
  if (Buffer.byteLength(raw) > articleLimit) throw Error('too_big');
  let total = 0;
  for (const [name, file] of form.entries()) {
    if (name === 'article') continue;
    if (!mediaId.test(name) || typeof file === 'string' || uploads.has(name)) throw Error('bad_file');
    total += file.size;
    if (total > magVideoLimit) throw Error('too_big');
    const data = Buffer.from(await file.arrayBuffer());
    const mime = sniffVideo(data);
    if (!mime || mime !== file.type) throw Error('bad_file');
    uploads.set(name, { mime, data });
  }
  return { article: JSON.parse(raw) as MagSave, uploads };
}

export async function saveVideos(db: Db, id: string, keep: Set<string>, uploads: Uploads) {
  const existing = await db.query<{ name: string; size: number }>('select name,octet_length(data) as size from mag_videos where post_id=$1', [id]);
  const sizes = new Map(existing.rows.map((row) => [row.name, row.size]));
  for (const name of uploads.keys()) if (!keep.has(name) || sizes.has(name)) throw Error('bad_file');
  let total = 0;
  for (const name of keep) {
    const size = sizes.get(name) ?? uploads.get(name)?.data.length;
    if (!size) throw Error('bad_file');
    total += size;
  }
  if (total > magVideoLimit) throw Error('too_big');
  if (existing.rowCount) await db.query('delete from mag_videos where post_id=$1 and name <> all($2::uuid[])', [id, [...keep]]);
  for (const [name, file] of uploads) await db.query('insert into mag_videos(post_id,name,mime,data) values ($1,$2,$3,$4)', [id, name, file.mime, file.data]);
}

export type ClipRoute = { Params: { id: string; name: string } };

function byteRange(header: string, length: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return;
  const start = match[1] ? Number(match[1]) : Math.max(0, length - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(length - 1, Number(match[2])) : length - 1;
  if (start > end || start >= length) return;
  return { start, end };
}

export async function sendVideo(pool: Pool, req: FastifyRequest<ClipRoute>, reply: FastifyReply, access: 'editor' | 'published') {
  const { id, name } = req.params;
  if (!mediaId.test(id) || !mediaId.test(name)) return reply.code(404).send();
  const editor = access === 'editor';
  const owner = editor && magAccess(req.vendor!) !== 'magManager' ? req.vendor!.id : null;
  const range = req.headers.range;
  const clip = await withVendor(pool, async (db) => {
    const row = (
      await db.query<{ mime: string; len: number }>(
        `select mime,octet_length(data) as len from mag_videos v join mag_posts p on p.id=v.post_id
      where v.post_id=$1 and v.name=$2 and ($3::boolean or p.publish_at<=now()) and ($4::uuid is null or p.author_id=$4)
      for share of v,p`,
        [id, name, editor, owner],
      )
    ).rows[0];
    if (!row) return;
    const part = range ? byteRange(range, row.len) : { start: 0, end: row.len - 1 };
    if (!part) return { ...row, invalid: true } as const;
    const size = part.end - part.start + 1;
    const data =
      req.method === 'HEAD'
        ? undefined
        : (
            await db.query<{ data: Buffer }>('select substring(data from $3::int for $4::int) as data from mag_videos where post_id=$1 and name=$2', [
              id,
              name,
              part.start + 1,
              size,
            ])
          ).rows[0]!.data;
    return { ...row, ...part, size, data, invalid: false } as const;
  });
  if (!clip) return reply.code(404).send();
  reply.header('accept-ranges', 'bytes');
  if (clip.invalid)
    return reply
      .code(416)
      .header('content-range', 'bytes */' + clip.len)
      .send();
  if (range) reply.code(206).header('content-range', `bytes ${clip.start}-${clip.end}/${clip.len}`);
  return reply.type(clip.mime).header('content-length', clip.size).send(clip.data);
}
