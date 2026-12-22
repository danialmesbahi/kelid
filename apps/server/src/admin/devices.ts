import type { FastifyReply, FastifyRequest } from 'fastify';
import { randomToken, sha256 } from '../auth/tokens';
import { withVendor, type Pool } from '../db';
import { ownerColumn } from './invitations';
import type { VendorAdmin } from './routes';

const COOKIE = '__Host-boomelk-admin';
const TTL = 30 * 86400;
const options = '; Path=/; Secure; HttpOnly; SameSite=Strict';

export function isDeviceOrigin(origin: string | undefined, allowed: string[]) {
  return !!origin && allowed.includes(origin) && origin.startsWith('https://admin.');
}

function secret(req: FastifyRequest) {
  return req.headers.cookie?.split(';').map((s) => s.trim()).find((s) => s.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
}

// Only the non-secret selector goes into localStorage. The browser supplies the other half.
export async function rememberDevice(pool: Pool, req: FastifyRequest, reply: FastifyReply, admin: VendorAdmin, version: number) {
  const previous = secret(req);
  const key = randomToken();
  const id = await withVendor(pool, async (db) => {
    await db.query('delete from vendor_devices where expires_at <= now() or secret_hash = $1', [previous ? sha256(previous) : null]);
    const result = await db.query<{ id: string }>(
      `insert into vendor_devices (admin_id, session_version, secret_hash, expires_at)
       values ($1, $2, $3, now() + make_interval(secs => $4)) returning id`, [admin.id, version, sha256(key), TTL],
    );
    return result.rows[0]!.id;
  });
  reply.header('set-cookie', COOKIE + '=' + key + options + '; Max-Age=' + TTL);
  return { admin, token: 'device.' + id, expiresIn: TTL };
}

export async function readDevice(pool: Pool, req: FastifyRequest, id: string) {
  const key = secret(req);
  if (!key || !/^[\w-]{43}$/.test(key) || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return;
  return withVendor(pool, async (db) => {
    const { rows } = await db.query<VendorAdmin & { version: number; expiry: Date }>(
      `select a.id, a.name, a.phone, a.roles, a.session_version as version, d.expires_at as expiry, a.${ownerColumn}
       from vendor_admins a join vendor_devices d on d.admin_id = a.id
       where d.id = $1 and d.secret_hash = $2 and d.expires_at > now()
       and a.disabled_at is null and a.session_version = d.session_version`, [id, sha256(key)],
    );
    const row = rows[0];
    if (!row) return;
    const { version, expiry, ...admin } = row;
    return { admin, version, expiry: expiry.getTime() };
  });
}

export async function forgetDevice(pool: Pool, reply: FastifyReply, device: string) {
  await withVendor(pool, (db) => db.query('delete from vendor_devices where id = $1', [device]));
  reply.header('set-cookie', COOKIE + '=' + options + '; Max-Age=0');
}
