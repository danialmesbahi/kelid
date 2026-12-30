import { sha256 } from './auth/tokens';
// تست روی PostgreSQL واقعی. محلی: npm run db:up و دو متغیر زیر (‎.env.example‎)؛ در CI کار server آن‌ها را می‌دهد.
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { buildApp } from './app';
import { smsSender, type SmsSender } from './auth/sms';
import { assertSafeRole, createPool, withOffice, type Pool, type Queryable } from './db';
import { migrate, migrations } from './migrations';
import { DEV_LICENSE_SEED, licenseKey, publicKeyOf, verifyLicense } from './billing/license';
import { DevGateway, ZarinpalGateway, type PaymentGateway } from './billing/gateway';
import { forSale, DEFAULT_CATALOG, TRIAL_DAYS, decodeLicense, licenseInfo, priceOf, termDays } from '@kelid/core/plans';
import { hashPassword } from './auth/password';
import { newTotpSecret, totpAt, totpStep } from './admin/totp';
import { withVendor } from './db';
import { kickVendor } from './sync/live';

const rootEnv = new URL('../../../.env', import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);
const appUrl = process.env.KELID_TEST_DATABASE_URL;
const ownerUrl = process.env.KELID_TEST_MIGRATION_DATABASE_URL;
if (process.env.KELID_REQUIRE_TEST_DB && !(appUrl && ownerUrl)) {
  throw new Error('KELID_TEST_DATABASE_URL and KELID_TEST_MIGRATION_DATABASE_URL are required here');
}

// جدول‌هایی که عمداً مال هیچ دفتری نیستند؛ هر جدول دیگری بدون RLS اجباری خطاست.
const planById = (id: string) => DEFAULT_CATALOG.plans.find((p) => p.id === id);
const termOf = (id: string) => DEFAULT_CATALOG.terms.find((t) => t.id === id)!;

const SHARED_TABLES = ['schema_migrations', 'users', 'devices', 'otp_codes', 'signup_tickets', 'pending_signups', 'invites', 'device_tickets'];

describe.skipIf(!appUrl || !ownerUrl)('database (PostgreSQL)', () => {
  let owner: Pool;
  let app: Pool;

  beforeAll(async () => {
    owner = createPool(ownerUrl!);
    app = createPool(appUrl!);
    // دیتابیس تست از صفر: فقط چیزهایی که migrationها ساخته‌اند پاک می‌شوند، نه دسترسی‌های init.sql.
    await owner.query(`do $$ declare r record; begin
      for r in select tablename from pg_tables where schemaname = 'public' loop
        execute format('drop table if exists %I cascade', r.tablename);
      end loop;
      for r in select sequencename from pg_sequences where schemaname = 'public' loop
        execute format('drop sequence if exists %I cascade', r.sequencename);
      end loop;
      for r in select p.oid::regprocedure as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' loop
        execute format('drop function if exists %s cascade', r.f);
      end loop;
    end $$`);
    expect(await migrate(owner)).toBe(migrations.length);
  });

  afterAll(async () => {
    await app?.end();
    await owner?.end();
  });

  it('applies migrations once', async () => {
    expect(await migrate(owner)).toBe(0);
    const { rows } = await owner.query('select max(version)::int as v from schema_migrations');
    expect(rows[0].v).toBe(migrations.length);
  });

  it('forces row-level security on every office table', async () => {
    const { rows } = await owner.query<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity, c.relforcerowsecurity from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'`,
    );
    const unsafe = rows.filter((r) => !SHARED_TABLES.includes(r.relname) && !(r.relrowsecurity && r.relforcerowsecurity));
    expect(unsafe.map((r) => r.relname)).toEqual([]);
    expect(rows.some((r) => r.relname === 'offices')).toBe(true);
  });

  it('office A cannot read or change office B', async () => {
    const a = randomUUID();
    const b = randomUUID();
    await withOffice(app, a, (db) => db.query('insert into offices (id, name) values ($1, $2)', [a, 'املاک الف']));
    await withOffice(app, b, (db) => db.query('insert into offices (id, name) values ($1, $2)', [b, 'املاک ب']));

    const seen = await withOffice(app, a, async (db) => (await db.query('select id from offices')).rows.map((r) => r.id));
    expect(seen).toEqual([a]);

    const changed = await withOffice(app, a, async (db) => {
      const up = await db.query("update offices set name = 'هک' where id = $1", [b]);
      const del = await db.query('delete from offices where id = $1', [b]);
      return (up.rowCount ?? 0) + (del.rowCount ?? 0);
    });
    expect(changed).toBe(0);

    // ساختن یا جابه‌جا کردن ردیف به نام دفتر دیگر هم ممنوع است.
    await expect(withOffice(app, a, (db) => db.query('insert into offices (id, name) values ($1, $2)', [randomUUID(), 'جعلی']))).rejects.toThrow(/row-level security/);
    await expect(withOffice(app, a, (db) => db.query('update offices set id = $1 where id = $2', [b, a]))).rejects.toThrow();

    const bName = await withOffice(app, b, async (db) => (await db.query('select name from offices')).rows[0]?.name);
    expect(bName).toBe('املاک ب');
  });

  it('sees nothing without an office, and the office does not leak to the next query', async () => {
    const a = randomUUID();
    await withOffice(app, a, (db) => db.query('insert into offices (id, name) values ($1, $2)', [a, 'املاک ج']));
    expect((await app.query('select id from offices')).rowCount).toBe(0);
    // چند بار پشت هم، تا اتصال‌هایی که قبلاً در تراکنش دفتر بوده‌اند هم آزموده شوند.
    for (let i = 0; i < 12; i++) expect((await app.query('select kelid_office() as o')).rows[0].o).toBeNull();
  });

  it('rolls back the whole transaction on error', async () => {
    const a = randomUUID();
    await expect(
      withOffice(app, a, async (db) => {
        await db.query('insert into offices (id, name) values ($1, $2)', [a, 'نیمه‌کاره']);
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await withOffice(app, a, async (db) => (await db.query('select 1 from offices')).rowCount)).toBe(0);
  });

  it('rejects a malformed office id before touching the database', async () => {
    await expect(withOffice(app, "x'; drop table offices; --", async () => 1)).rejects.toThrow('شناسه دفتر نامعتبر است');
  });

  it('the server role cannot switch row-level security off or change the schema', async () => {
    await expect(app.query('alter table offices disable row level security')).rejects.toThrow(/owner/);
    await expect(app.query('drop table offices')).rejects.toThrow(/owner/);
    await expect(app.query('create table evil (id int)')).rejects.toThrow(/permission denied/);
  });

  it('accepts the server role and refuses roles that bypass RLS', async () => {
    expect(await assertSafeRole(app)).toEqual({ ownsTables: false });
    expect(await assertSafeRole(owner)).toEqual({ ownsTables: true });
    const fake = (row: object) => ({ query: async () => ({ rows: [row] }) }) as unknown as Queryable;
    await expect(assertSafeRole(fake({ rolsuper: true, rolbypassrls: false, owns: false }))).rejects.toThrow(/superuser/);
    await expect(assertSafeRole(fake({ rolsuper: false, rolbypassrls: true, owns: false }))).rejects.toThrow(/BYPASSRLS/);
  });

  const codes = new Map<string, string>();
  const sms: SmsSender = { sendOtp: async (phone, code) => void codes.set(phone, code) };
  const newApp = () => buildApp({ db: app, logLevel: 'silent', auth: { pool: app, sms, jwtSecret: 's'.repeat(48) } });
  let n = 0;
  const freshPhone = () => `0912${String(Date.now() % 10_000_000).padStart(7, '0').slice(0, 5)}${String(n++ % 100).padStart(2, '0')}`;
  const post = (a: ReturnType<typeof newApp>, url: string, payload: object, token?: string) =>
    a.inject({ method: 'POST', url, payload, headers: token ? { authorization: `Bearer ${token}` } : {} });
  const allowResend = (phone: string) => owner.query("update otp_codes set last_sent_at = now() - interval '2 minutes' where phone = $1", [phone]);

  async function signUp(a: ReturnType<typeof newApp>, phone: string, extra: object = {}) {
    expect((await post(a, '/auth/otp', { phone })).statusCode).toBe(200);
    const v = await post(a, '/auth/verify', { phone, code: codes.get(phone)!, deviceName: 'لپ‌تاپ' });
    expect(v.statusCode).toBe(200);
    const s = await post(a, '/auth/signup', { signupToken: v.json().signupToken, name: 'علی رضایی', officeName: 'املاک پارسا', city: 'بوشهر', deviceName: 'لپ‌تاپ', password: 'parsa-1404', ...extra });
    expect(s.statusCode).toBe(200);
    return s.json();
  }

  /** شمارهٔ دعوت‌شده با کد وارد می‌شود و به دفتر می‌پیوندد. */
  async function join(a: ReturnType<typeof newApp>, phone: string, name = 'سارا مشاور') {
    await post(a, '/auth/otp', { phone });
    const v = (await post(a, '/auth/verify', { phone, code: codes.get(phone)!, deviceName: 'گوشی' })).json();
    expect(v.signupToken).toBeTruthy();
    const r = await post(a, '/auth/join', { signupToken: v.signupToken, name, password: 'agent-1404', deviceName: 'گوشی' });
    expect(r.statusCode).toBe(200);
    return { invite: v.invite, session: r.json() };
  }

  describe('phone login', () => {
    it('rejects duplicate signup before sending SMS without touching the active login code', async () => {
      const a = newApp();
      onTestFinished(() => a.close());
      const phone = freshPhone();
      await signUp(a, phone);
      await allowResend(phone);
      expect((await post(a, '/auth/otp', { phone })).statusCode).toBe(200);
      const code = codes.get(phone);
      codes.delete(phone);
      const denial = await post(a, '/auth/otp', { phone: '+98' + phone.slice(1), intent: 'signup' });
      expect(denial.statusCode).toBe(409);
      expect(denial.json()).toEqual({ error: 'account_exists' });
      expect(codes.has(phone)).toBe(false);
      expect((await post(a, '/auth/verify', { phone, code, deviceName: 'وب' })).json().user.phone).toBe(phone);
    });

    it('keeps a verified signup across sessions and starts a single office only on completion', async () => {
      const a = newApp();
      const b = newApp();
      onTestFinished(async () => { await a.close(); await b.close(); });
      const phone = freshPhone();
      const login = { phone, password: 'sample-test-29', deviceName: 'وب', resumeSignup: true };
      const register = { phone, intent: 'signup' };
      expect((await post(a, '/auth/otp', register)).statusCode).toBe(200);
      const code = codes.get(phone);
      const verify = (v: string) => post(a, '/auth/verify', { ...register, code: v, deviceName: 'وب', password: login.password });
      expect((await verify(code === '123456' ? '654321' : '123456')).json().error).toBe('wrong');
      expect((await owner.query('select 1 from pending_signups where phone=$1', [phone])).rowCount).toBe(0);
      const verified = (await verify(code!)).json();
      expect(verified.registration.step).toBe('details');
      expect(verified).not.toHaveProperty('accessToken');
      const panel = (token: string) => b.inject({ method: 'GET', url: '/team', headers: { authorization: 'Bearer ' + token } });
      expect((await panel(verified.signupToken)).statusCode).toBe(401);
      const incomplete = await post(b, '/auth/signup', { signupToken: verified.signupToken, name: 'مینا', officeName: 'نمونه', city: '  ', deviceName: 'وب' });
      expect(incomplete.statusCode).toBe(400);
      expect(incomplete.json().error).toBe('bad_name');
      expect((await owner.query('select 1 from users where phone=$1', [phone])).rowCount).toBe(0);
      codes.delete(phone);
      expect((await post(b, '/auth/otp', register)).json()).toEqual({ error: 'account_exists' });
      expect(codes.has(phone)).toBe(false);
      const draft = { name: 'مینا', officeName: 'نمونه', city: 'تهران', step: 'trial' };
      const progress = { ...draft, signupToken: verified.signupToken };
      expect((await post(a, '/auth/signup/progress', progress)).statusCode).toBe(204);
      await owner.query("update signup_tickets set expires_at=now() - interval '1 year' where phone=$1", [phone]);
      await owner.query("update pending_signups set updated_at=now() - interval '1 year' where phone=$1", [phone]);
      expect((await post(a, '/auth/signup/progress', progress)).json().error).toBe('expired');
      expect((await post(b, '/auth/login', { ...login, password: 'wrong-password' })).json()).toEqual({ error: 'wrong' });
      await allowResend(phone);
      await post(b, '/auth/otp', { phone });
      const resumed = (await post(b, '/auth/verify', { phone, code: codes.get(phone), deviceName: 'گوشی' })).json();
      expect(resumed.registration).toEqual(draft);
      const byPassword = (await post(b, '/auth/login', login)).json();
      expect(byPassword.registration).toEqual(draft);
      expect(byPassword).not.toHaveProperty('refreshToken');
      expect((await panel(byPassword.signupToken)).statusCode).toBe(401);
      const complete = (signupToken: string) => post(b, '/auth/signup', { ...draft, signupToken, deviceName: 'وب' });
      const created = await complete(byPassword.signupToken);
      expect(created.json().user.phone).toBe(phone);
      expect((await panel(created.json().accessToken)).statusCode).toBe(200);
      expect((await owner.query('select otp_at from devices where id=$1', [created.json().deviceId])).rows[0].otp_at).toBeNull();
      expect((await complete(resumed.signupToken)).json().error).toBe('account_exists');
      expect((await owner.query('select 1 from pending_signups where phone=$1', [phone])).rowCount).toBe(0);
      expect((await post(b, '/auth/login', login)).json().user.id).toBe(created.json().user.id);
    });

    it('checks signup again at verification for older clients and never adds a session', async () => {
      const a = newApp();
      const phone = freshPhone();
      const registered = await signUp(a, phone);
      await allowResend(phone);
      const known = await post(a, '/auth/otp', { phone });
      const fresh = await post(a, '/auth/otp', { phone: freshPhone() });
      expect(known.json()).toEqual(fresh.json());
      const code = codes.get(phone)!;
      const verify = (value: string) => post(a, '/auth/verify', { phone, code: value, deviceName: 'وب', intent: 'signup' });
      const wrong = await verify(code === '123456' ? '654321' : '123456');
      expect(wrong.json()).toEqual({ error: 'wrong', attemptsLeft: 4 });
      const checked = await verify(code);
      expect(checked.statusCode).toBe(200);
      expect(checked.json()).toEqual({ existing: true });
      expect((await verify(code)).json().error).toBe('expired');
      expect((await owner.query('select 1 from devices where user_id = $1', [registered.user.id])).rowCount).toBe(1);
      expect((await owner.query('select 1 from signup_tickets where phone = $1', [phone])).rowCount).toBe(0);
      const login = await post(a, '/auth/login', { phone, password: 'parsa-1404', deviceName: 'وب' });
      expect(login.json().user.id).toBe(registered.user.id);
      await a.close();
    });

    it('allows only one signup when two verified tabs finish with the same phone', async () => {
      const a = newApp();
      const phone = freshPhone();
      async function ticket() {
        await allowResend(phone);
        await post(a, '/auth/otp', { phone });
        const r = await post(a, '/auth/verify', { phone, code: codes.get(phone), deviceName: 'وب', intent: 'signup' });
        expect(r.json().signupToken).toBeTruthy();
        return r.json().signupToken as string;
      }
      const tickets = [await ticket(), await ticket()];
      const attempts = await Promise.all(tickets.map((signupToken, index) =>
        post(a, '/auth/signup', { signupToken, name: 'سارا', officeName: 'دفتر', city: 'تهران', deviceName: 'وب', password: 'unique-password-' + index }),
      ));
      expect(attempts.map((r) => r.statusCode).sort()).toEqual([200, 409]);
      expect(attempts.find((r) => r.statusCode === 409)?.json()).toEqual({ error: 'account_exists' });
      const user = attempts.find((r) => r.statusCode === 200)!.json().user;
      expect((await owner.query('select 1 from devices where user_id = $1', [user.id])).rowCount).toBe(1);
      await a.close();
    });

    it('starts the free trial on the plan picked at signup', async () => {
      const a = newApp();
      const sub = async (office: string) =>
        withOffice(app, office, async (db) => (await db.query("select plan, seats, trial, expires_at > now() + interval '13 days' as fresh from offices")).rows[0]);
      const solo = await signUp(a, freshPhone(), { plan: 'solo' });
      expect(await sub(solo.office.id)).toEqual({ plan: 'office', seats: 5, trial: true, fresh: true });
      const big = await signUp(a, freshPhone(), { plan: 'pro' });
      expect(await sub(big.office.id)).toMatchObject({ plan: 'pro', seats: 8, trial: true });
      // پلنی که دیگر فروخته نمی‌شود یا نیست: همان پیش‌فرض.
      const old = await signUp(a, freshPhone(), { plan: 'nosuch' });
      expect(await sub(old.office.id)).toMatchObject({ plan: 'office', seats: 5, trial: true });
      await a.close();
    });

    it('uses the live trial seats and never assigns a hidden plan', async () => {
      const a = newApp();
      try {
        await withVendor(app, (db) => db.query("update plans set seats = 9 where id = 'pro'"));
        const current = await signUp(a, freshPhone(), { plan: 'pro' });
        const subscription = (id: string) => withOffice(app, id, async (db) => (await db.query('select plan, seats from offices')).rows[0]);
        expect(await subscription(current.office.id)).toEqual({ plan: 'pro', seats: 9 });
        await withVendor(app, (db) => db.query("update plans set hidden = true where id = 'office'"));
        const fallback = await signUp(a, freshPhone(), { plan: 'office' });
        expect(await subscription(fallback.office.id)).toEqual({ plan: 'personalplus', seats: 1 });
      } finally {
        await withVendor(app, (db) => db.query("update plans set seats = case when id = 'pro' then $1 else seats end, hidden = false where id in ('office','pro')", [planById('pro')!.seats]));
        await a.close();
      }
    });

    it('signs up a new office, then logs the same phone straight in', async () => {
      const a = newApp();
      const phone = freshPhone();
      const s = await signUp(a, phone);
      expect(s.user).toMatchObject({ name: 'علی رضایی', phone });
      expect(s.office).toMatchObject({ name: 'املاک پارسا', city: 'بوشهر' });
      expect(s.accessExpiresIn).toBe(15 * 60);

      // دفتر تازه پشت RLS است: فقط با شناسهٔ خودش دیده می‌شود.
      expect(await withOffice(app, s.office.id, async (db) => (await db.query('select name from offices')).rows)).toEqual([{ name: 'املاک پارسا' }]);

      await allowResend(phone);
      expect((await post(a, '/auth/otp', { phone: phone.replace(/^0/, '+98') })).statusCode).toBe(200);
      const again = await post(a, '/auth/verify', { phone, code: codes.get(phone)!, deviceName: 'گوشی' });
      expect(again.json()).toMatchObject({ user: { id: s.user.id }, office: { id: s.office.id } });

      const devices = await a.inject({ method: 'GET', url: '/auth/devices', headers: { authorization: `Bearer ${again.json().accessToken}` } });
      expect(devices.json().map((d: { name: string; current: boolean }) => [d.name, d.current])).toEqual([['گوشی', true], ['لپ‌تاپ', false]]);
      await a.close();
    });

    it('caps signed-in devices of an office at its seats; a login past it must sign one out first', async () => {
      const a = newApp();
      const phone = freshPhone();
      const s = await signUp(a, phone);
      await withOffice(owner, s.office.id, (db) => db.query('update offices set seats = 2 where id = $1', [s.office.id]));
      // یک حساب می‌تواند چند دستگاه داشته باشد، تا سقف نفرات دفتر
      const second = await post(a, '/auth/login', { phone, password: 'parsa-1404', deviceName: 'گوشی' });
      expect(second.statusCode).toBe(200);

      // رمز اشتباه هنوز همان جواب همیشگی است؛ فهرست دستگاه‌ها فقط بعد از رمز درست دیده می‌شود.
      expect((await post(a, '/auth/login', { phone, password: 'nope-nope', deviceName: 'تبلت' })).json()).toEqual({ error: 'wrong' });
      const full = await post(a, '/auth/login', { phone, password: 'parsa-1404', deviceName: 'تبلت' });
      expect(full.statusCode).toBe(409);
      const limit = full.json();
      expect(limit).toMatchObject({ error: 'device_limit', seats: 2 });
      expect(limit.devices.map((d: { name: string; owner: string; mine: boolean }) => [d.name, d.owner, d.mine]).sort()).toEqual([
        ['گوشی', 'علی رضایی', true],
        ['لپ‌تاپ', 'علی رضایی', true],
      ].sort());
      expect((await owner.query('select count(*)::int as n from devices where user_id = $1 and revoked_at is null', [s.user.id])).rows[0].n).toBe(2);

      // با کد پیامکی هم همین است
      await allowResend(phone);
      await post(a, '/auth/otp', { phone });
      expect((await post(a, '/auth/verify', { phone, code: codes.get(phone)!, deviceName: 'تبلت' })).statusCode).toBe(409);

      expect((await post(a, '/auth/devices/replace', { ticket: 'nope', deviceId: s.deviceId })).json().error).toBe('expired');
      const ok = await post(a, '/auth/devices/replace', { ticket: limit.ticket, deviceId: s.deviceId });
      expect(ok.statusCode).toBe(200);
      expect(ok.json()).toMatchObject({ user: { id: s.user.id }, office: { id: s.office.id } });
      // دستگاه قبلی همان لحظه بیرون است و بلیت یک‌بار مصرف است
      expect((await post(a, '/auth/refresh', { refreshToken: s.refreshToken })).statusCode).toBe(401);
      expect((await post(a, '/auth/devices/replace', { ticket: limit.ticket, deviceId: second.json().deviceId })).json().error).toBe('expired');
      const devices = await a.inject({ method: 'GET', url: '/auth/devices', headers: { authorization: `Bearer ${ok.json().accessToken}` } });
      expect(devices.json().map((d: { name: string; current: boolean }) => [d.name, d.current]).sort()).toEqual([['تبلت', true], ['گوشی', false]].sort());

      // همکار دفتر هم در همین سقف است؛ دستگاه مدیر را نمی‌تواند بیرون کند، دستگاه‌های خودش را می‌تواند
      const mate = freshPhone();
      await owner.query(
        "insert into users (id, office_id, phone, name, password_hash, role) select $2, office_id, $3, 'همکار', password_hash, 'agent' from users where id = $1",
        [s.user.id, randomUUID(), mate],
      );
      const blocked = (await post(a, '/auth/login', { phone: mate, password: 'parsa-1404', deviceName: 'x' })).json();
      expect(blocked.devices.every((d: { locked: boolean }) => d.locked)).toBe(true);
      expect((await post(a, '/auth/devices/replace', { ticket: blocked.ticket, deviceId: ok.json().deviceId })).statusCode).toBe(409);
      expect((await post(a, '/auth/refresh', { refreshToken: ok.json().refreshToken })).statusCode).toBe(200);

      // دستگاهی که دیگر تمدید نمی‌شود (۱۸۰ روز سر نزده) جا نمی‌گیرد
      await owner.query("update devices set last_seen_at = now() - interval '181 days' where user_id = $1", [s.user.id]);
      expect((await post(a, '/auth/login', { phone: mate, password: 'parsa-1404', deviceName: 'x' })).statusCode).toBe(200);
      await a.close();
    });

    it('stores only hashes of codes and tokens', async () => {
      const a = newApp();
      const phone = freshPhone();
      const s = await signUp(a, phone);
      const { rows } = await owner.query("select encode(refresh_hash, 'hex') as h from devices where id = $1", [s.deviceId]);
      expect(rows[0].h).not.toContain(Buffer.from(s.refreshToken).toString('hex'));
      expect(rows[0].h).toHaveLength(64);
      await a.close();
    });

    it('throttles resends and caps codes per phone per hour', async () => {
      const a = newApp();
      const phone = freshPhone();
      expect((await post(a, '/auth/otp', { phone })).statusCode).toBe(200);
      const soon = await post(a, '/auth/otp', { phone });
      expect(soon.statusCode).toBe(429);
      expect(soon.json().retryAfter).toBeGreaterThan(50);
      for (let i = 0; i < 4; i++) {
        await allowResend(phone);
        expect((await post(a, '/auth/otp', { phone })).statusCode).toBe(200);
      }
      await allowResend(phone);
      const capped = await post(a, '/auth/otp', { phone });
      expect(capped.statusCode).toBe(429);
      expect(capped.json().retryAfter).toBeGreaterThan(3000);
      await a.close();
    });

    it('limits code requests per IP', async () => {
      const a = newApp();
      for (let i = 0; i < 10; i++) expect((await post(a, '/auth/otp', { phone: freshPhone() })).statusCode).toBe(200);
      expect((await post(a, '/auth/otp', { phone: freshPhone() })).statusCode).toBe(429);
      await a.close();
    });

    it('burns the code after five wrong guesses', async () => {
      const a = newApp();
      const phone = freshPhone();
      await post(a, '/auth/otp', { phone });
      const right = codes.get(phone)!;
      const wrong = right === '000000' ? '111111' : '000000';
      const first = await post(a, '/auth/verify', { phone, code: wrong, deviceName: 'x' });
      expect(first.json()).toEqual({ error: 'wrong', attemptsLeft: 4 });
      for (let i = 0; i < 4; i++) await post(a, '/auth/verify', { phone, code: wrong, deviceName: 'x' });
      const late = await post(a, '/auth/verify', { phone, code: right, deviceName: 'x' });
      expect(late.statusCode).toBe(400);
      expect(late.json().error).toBe('expired');
      await a.close();
    });

    it('rejects an expired code and a reused signup ticket', async () => {
      const a = newApp();
      const phone = freshPhone();
      await post(a, '/auth/otp', { phone });
      await owner.query("update otp_codes set expires_at = now() - interval '1 second' where phone = $1", [phone]);
      expect((await post(a, '/auth/verify', { phone, code: codes.get(phone)!, deviceName: 'x' })).json().error).toBe('expired');

      await allowResend(phone);
      await post(a, '/auth/otp', { phone });
      const v = await post(a, '/auth/verify', { phone, code: codes.get(phone)!, deviceName: 'x' });
      const body = { signupToken: v.json().signupToken, name: 'م', officeName: 'د', deviceName: 'x', password: '12345678' };
      expect((await post(a, '/auth/signup', body)).statusCode).toBe(200);
      expect((await post(a, '/auth/signup', body)).statusCode).toBe(400);
      await a.close();
    });

    it('rotates refresh tokens and revokes a device whose old token is replayed', async () => {
      const a = newApp();
      const s = await signUp(a, freshPhone());
      const r1 = await post(a, '/auth/refresh', { refreshToken: s.refreshToken });
      expect(r1.statusCode).toBe(200);
      expect(r1.json().refreshToken).not.toBe(s.refreshToken);
      // پاسخ گم شد و برنامه همان توکن قبلی را دوباره فرستاد: در مهلت کوتاه پذیرفته می‌شود.
      const retry = await post(a, '/auth/refresh', { refreshToken: s.refreshToken });
      expect(retry.statusCode).toBe(200);
      // بعد از مهلت، توکن کهنه یعنی دزدی: دستگاه بیرون می‌افتد و توکن تازه هم دیگر کار نمی‌کند.
      await owner.query("update devices set rotated_at = now() - interval '5 minutes' where id = $1", [s.deviceId]);
      expect((await post(a, '/auth/refresh', { refreshToken: r1.json().refreshToken })).statusCode).toBe(401);
      expect((await post(a, '/auth/refresh', { refreshToken: retry.json().refreshToken })).statusCode).toBe(401);
      const me = await a.inject({ method: 'GET', url: '/auth/devices', headers: { authorization: `Bearer ${retry.json().accessToken}` } });
      expect(me.statusCode).toBe(401);
      await a.close();
    });

    it('logs out, and a user cannot remove another user\'s device', async () => {
      const a = newApp();
      const s1 = await signUp(a, freshPhone());
      const s2 = await signUp(a, freshPhone());
      const other = await a.inject({ method: 'DELETE', url: `/auth/devices/${s2.deviceId}`, headers: { authorization: `Bearer ${s1.accessToken}` } });
      expect(other.statusCode).toBe(404);
      expect((await post(a, '/auth/logout', {}, s1.accessToken)).statusCode).toBe(204);
      expect((await a.inject({ method: 'GET', url: '/auth/devices', headers: { authorization: `Bearer ${s1.accessToken}` } })).statusCode).toBe(401);
      expect((await post(a, '/auth/refresh', { refreshToken: s1.refreshToken })).statusCode).toBe(401);
      expect((await a.inject({ method: 'GET', url: '/auth/devices', headers: { authorization: `Bearer ${s2.accessToken}` } })).statusCode).toBe(200);
      // خروجِ عقب‌افتاده با توکن تمدید (بدون توکن دسترسی)؛ تکرارش هم همان جواب را می‌گیرد.
      expect((await post(a, '/auth/signout', { refreshToken: s2.refreshToken })).statusCode).toBe(204);
      expect((await post(a, '/auth/refresh', { refreshToken: s2.refreshToken })).statusCode).toBe(401);
      expect((await post(a, '/auth/signout', { refreshToken: s2.refreshToken })).statusCode).toBe(204);
      await a.close();
    });

    it('logs in with the password; a wrong password and an unknown phone get the same answer', async () => {
      const a = newApp();
      const phone = freshPhone();
      const s = await signUp(a, phone);
      expect(s.user.hasPassword).toBe(true);
      const { rows } = await owner.query('select password_hash from users where id = $1', [s.user.id]);
      expect(rows[0].password_hash).toMatch(/^scrypt\$/);
      expect(rows[0].password_hash).not.toContain('parsa-1404');

      const ok = await post(a, '/auth/login', { phone: phone.replace(/^0/, '+98'), password: 'parsa-1404', deviceName: 'گوشی' });
      expect(ok.statusCode).toBe(200);
      expect(ok.json()).toMatchObject({ user: { id: s.user.id, hasPassword: true }, office: { id: s.office.id } });
      const wrong = await post(a, '/auth/login', { phone, password: 'parsa-1403', deviceName: 'x' });
      const nobody = await post(a, '/auth/login', { phone: freshPhone(), password: 'parsa-1404', deviceName: 'x' });
      expect([wrong.statusCode, wrong.json()]).toEqual([400, { error: 'wrong' }]);
      expect([nobody.statusCode, nobody.json()]).toEqual([400, { error: 'wrong' }]);
      await a.close();
    });

    it('locks a phone for a while after five wrong passwords', async () => {
      const a = newApp();
      const phone = freshPhone();
      await signUp(a, phone);
      for (let i = 0; i < 5; i++) expect((await post(a, '/auth/login', { phone, password: 'nope-nope', deviceName: 'x' })).json().error).toBe('wrong');
      const locked = await post(a, '/auth/login', { phone, password: 'parsa-1404', deviceName: 'x' });
      expect(locked.statusCode).toBe(429);
      expect(locked.json().retryAfter).toBeGreaterThan(14 * 60);
      await owner.query("update users set locked_until = now() - interval '1 second' where phone = $1", [phone]);
      expect((await post(a, '/auth/login', { phone, password: 'parsa-1404', deviceName: 'x' })).statusCode).toBe(200);
      await a.close();
    });

    it('changes the password with the current one, or without it right after an SMS login', async () => {
      const a = newApp();
      const phone = freshPhone();
      await signUp(a, phone);
      const pwd = (await post(a, '/auth/login', { phone, password: 'parsa-1404', deviceName: 'x' })).json();
      expect((await post(a, '/auth/password', { password: 'new-pass-1' }, pwd.accessToken)).json().error).toBe('wrong');
      expect((await post(a, '/auth/password', { password: 'new-pass-1', current: 'bad-guess' }, pwd.accessToken)).json().error).toBe('wrong');
      expect((await post(a, '/auth/password', { password: 'short', current: 'parsa-1404' }, pwd.accessToken)).json().error).toBe('bad_password');
      expect((await post(a, '/auth/password', { password: 'new-pass-1', current: 'parsa-1404' }, pwd.accessToken)).statusCode).toBe(204);
      expect((await post(a, '/auth/login', { phone, password: 'new-pass-1', deviceName: 'x' })).statusCode).toBe(200);

      // رمز فراموش شد: ورود با کد پیامکی، بعد رمز تازه بدون رمز قبلی — فقط یک بار.
      await allowResend(phone);
      await post(a, '/auth/otp', { phone });
      const otp = (await post(a, '/auth/verify', { phone, code: codes.get(phone)!, deviceName: 'گوشی' })).json();
      expect((await post(a, '/auth/password', { password: 'forgot-1404', current: 'incorrect' }, otp.accessToken)).json().error).toBe('wrong');
      expect((await post(a, '/auth/password', { password: 'forgot-1404' }, otp.accessToken)).statusCode).toBe(204);
      expect((await post(a, '/auth/password', { password: 'again-1404' }, otp.accessToken)).json().error).toBe('wrong');
      expect((await post(a, '/auth/login', { phone, password: 'forgot-1404', deviceName: 'x' })).statusCode).toBe(200);
      expect((await post(a, '/auth/password', { password: 'x'.repeat(8) })).statusCode).toBe(401);
      await a.close();
    });

    it('updates the name and the office name for every device of the office', async () => {
      const a = newApp();
      const phone = freshPhone();
      const s = await signUp(a, phone);
      const r = await post(a, '/auth/profile', { name: ' مریم احمدی ', officeName: 'املاک آفتاب' }, s.accessToken);
      expect(r.json()).toEqual({ name: 'مریم احمدی', officeName: 'املاک آفتاب', city: 'بوشهر', rentRate: null });
      expect((await post(a, '/auth/profile', { city: 'شیراز' }, s.accessToken)).json().city).toBe('شیراز');
      expect((await post(a, '/auth/profile', { rentRate: 3_500_000 }, s.accessToken)).json().rentRate).toBe(3_500_000);
      expect((await post(a, '/auth/profile', { rentRate: -1 }, s.accessToken)).statusCode).toBe(400);
      expect((await post(a, '/auth/profile', { rentRate: 0 }, s.accessToken)).statusCode).toBe(400);
      const again = (await post(a, '/auth/refresh', { refreshToken: s.refreshToken })).json();
      expect([again.user.name, again.office.name, again.office.city, again.office.rentRate]).toEqual(['مریم احمدی', 'املاک آفتاب', 'شیراز', 3_500_000]);
      expect((await post(a, '/auth/profile', { officeName: '  ' }, s.accessToken)).json().error).toBe('bad_name');
      expect((await post(a, '/auth/profile', { name: 'x' })).statusCode).toBe(401);
      await a.close();
    });

    it('rejects a failed Faraz delivery, allows a retry and verifies the accepted code once', async () => {
      const phone = freshPhone();
      const sent: string[] = [];
      const sender = smsSender({ provider: 'faraz', apiKey: 'private-test', patternCode: 'patternID', lineNumber: '90008361' }, async (_url, init) => {
        const request = JSON.parse(String(init?.body)) as { recipient: string; attributes: { code: string } };
        expect(request.recipient).toBe(phone);
        sent.push(request.attributes.code);
        if (sent.length === 1) return Response.json({ status: 'error', messages: 'private-test' });
        return Response.json({ status: 'success', data: 101 }, { status: 201 });
      });
      const a = buildApp({ db: app, logLevel: 'silent', auth: { pool: app, sms: sender, jwtSecret: 's'.repeat(48) } });
      try {
        const denied = await post(a, '/auth/otp', { phone });
        expect([denied.statusCode, denied.json()]).toEqual([503, { error: 'sms_failed' }]);
        const verify = (code: string) => post(a, '/auth/verify', { phone, code, deviceName: 'گوشی' });
        expect((await verify(sent[0]!)).statusCode).toBe(400);
        const retry = await post(a, '/auth/otp', { phone: '+98' + phone.slice(1) });
        expect(retry.statusCode).toBe(200);
        expect(retry.json()).toEqual({ retryAfter: 60, expiresIn: 120 });
        expect(sent).toHaveLength(2);
        expect(sent[1]).toMatch(/^\d{6}$/);
        expect((await verify(sent[1]!)).json().signupToken).toBeTruthy();
        expect((await verify(sent[1]!)).statusCode).toBe(400);
      } finally {
        await a.close();
      }
    });

    it('never returns the code, rejects pending delivery and sends once for competing requests', async () => {
      const phone = freshPhone();
      let release!: () => void;
      const wait = new Promise<void>((resolve) => { release = resolve; });
      let received!: (code: string) => void;
      const pending = new Promise<string>((resolve) => { received = resolve; });
      const sender: SmsSender = { sendOtp: async (_, code) => { received(code); await wait; } };
      const a = buildApp({ db: app, logLevel: 'silent', auth: { pool: app, sms: sender, jwtSecret: 's'.repeat(48) } });
      try {
        const first = post(a, '/auth/otp', { phone }).then((response) => response);
        const code = await pending;
        const verify = () => post(a, '/auth/verify', { phone, code, deviceName: 'گوشی' });
        expect((await verify()).statusCode).toBe(400);
        expect((await post(a, '/auth/otp', { phone })).statusCode).toBe(429);
        release();
        expect((await first).json()).toEqual({ retryAfter: 60, expiresIn: 120 });
        expect((await verify()).json().signupToken).toBeTruthy();
      } finally {
        release();
        await a.close();
      }
    });

    it('validates input', async () => {
      const a = newApp();
      expect((await post(a, '/auth/otp', { phone: '123' })).json().error).toBe('bad_phone');
      expect((await post(a, '/auth/verify', { phone: '09121234567', code: '12', deviceName: 'x' })).json().error).toBe('bad_code');
      expect((await post(a, '/auth/login', { phone: '12', password: 'x', deviceName: 'x' })).json().error).toBe('bad_phone');
      expect((await post(a, '/auth/login', { phone: '09121234567', password: 'x'.repeat(129), deviceName: 'x' })).statusCode).toBe(400);
      expect((await a.inject({ method: 'GET', url: '/auth/devices' })).statusCode).toBe(401);
      expect((await a.inject({ method: 'GET', url: '/auth/devices', headers: { authorization: 'Bearer nope' } })).statusCode).toBe(401);
      await a.close();
    });
  });

  describe('sync', () => {
    const hlc = (wall: number, count = 0, node = 'dev') => `${wall.toString(36).padStart(10, '0')}-${count.toString(36).padStart(5, '0')}-${node}`;
    const t0 = Date.now() - 60_000;
    const listing = (extra: object = {}) => ({ deal: 'sale', status: 'active', kind: 'apartment', neighborhood: 'ونک', area: 90, createdAt: '2026-10-07T10:00:00Z', ...extra });
    const push = (a: ReturnType<typeof newApp>, token: string, changes: object[]) => post(a, '/sync/push', { changes }, token);
    const pull = (a: ReturnType<typeof newApp>, token: string, cursor = '0', limit?: number) =>
      a.inject({ method: 'GET', url: `/sync/pull?cursor=${cursor}${limit ? `&limit=${limit}` : ''}`, headers: { authorization: `Bearer ${token}` } });

    it('stores property videos as raw bytes: thumb first, real MP4/WebM only, same office isolation', async () => {
      const a = newApp();
      const s1 = await signUp(a, freshPhone());
      const s2 = await signUp(a, freshPhone());
      const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9]);
      const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.alloc(12, 7)]);
      const send = (t: string | undefined, id: string, thumb: Buffer, video: Buffer, mime = 'video/mp4', thumbLen = thumb.length) =>
        a.inject({
          method: 'POST',
          url: `/sync/videos/${id}`,
          headers: { 'content-type': 'application/octet-stream', 'x-thumb-length': String(thumbLen), 'x-video-mime': mime, ...(t ? { authorization: `Bearer ${t}` } : {}) },
          payload: Buffer.concat([thumb, video]),
        });
      const get = (t: string, id: string, part = 'full') => a.inject({ method: 'GET', url: `/sync/photos/${id}/${part}`, headers: { authorization: `Bearer ${t}` } });
      expect((await send(s1.accessToken, 'v1', jpeg, mp4)).statusCode).toBe(204);
      const full = await get(s1.accessToken, 'v1');
      expect(full.headers['content-type']).toBe('video/mp4');
      expect(Buffer.compare(full.rawPayload, mp4)).toBe(0);
      expect((await get(s1.accessToken, 'v1', 'thumb')).headers['content-type']).toBe('image/jpeg');
      expect((await get(s2.accessToken, 'v1')).statusCode).toBe(404);
      // نوعِ گفته‌شده با بایت‌ها نمی‌خواند، بندانگشتی تصویر نیست، یا طول بندانگشتی کل بدنه است
      expect((await send(s1.accessToken, 'v2', jpeg, mp4, 'video/webm')).json().error).toBe('bad_photo');
      expect((await send(s1.accessToken, 'v2', Buffer.from('<svg>'), mp4)).json().error).toBe('bad_photo');
      expect((await send(s1.accessToken, 'v2', jpeg, Buffer.from('<script>alert(1)</script>'))).json().error).toBe('bad_photo');
      expect((await send(s1.accessToken, 'v2', jpeg, mp4, 'video/mp4', jpeg.length + mp4.length)).json().error).toBe('bad_photo');
      expect((await send(undefined, 'v3', jpeg, mp4)).statusCode).toBe(401);
      // ویدیوی مجاز می‌تواند از سقف عمومی درخواست‌های همگام‌سازی بزرگ‌تر باشد.
      expect((await send(s1.accessToken, 'v4', jpeg, Buffer.concat([mp4, Buffer.alloc(9 * 1024 * 1024)]))).statusCode).toBe(204);
      await a.close();
    });

    it('stores photo bytes per office: real images only, never readable by another office', async () => {
      const a = newApp();
      const s1 = await signUp(a, freshPhone());
      const s2 = await signUp(a, freshPhone());
      const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.from([1, 2, 3])]).toString('base64');
      const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9]).toString('base64');
      const put = (t: string, id: string, body: object) => post(a, `/sync/photos/${id}`, body, t);
      const get = (t: string, id: string, part = 'full') => a.inject({ method: 'GET', url: `/sync/photos/${id}/${part}`, headers: { authorization: `Bearer ${t}` } });
      expect((await put(s1.accessToken, 'p1', { mime: 'image/webp', bytes: webp, thumb: jpeg })).statusCode).toBe(204);
      // دوباره فرستادن بی‌اثر است و عکس را عوض نمی‌کند
      expect((await put(s1.accessToken, 'p1', { mime: 'image/jpeg', bytes: jpeg, thumb: jpeg })).statusCode).toBe(204);
      const full = await get(s1.accessToken, 'p1');
      expect(full.headers['content-type']).toBe('image/webp');
      expect(full.headers['x-content-type-options']).toBe('nosniff');
      expect(full.rawPayload.toString('base64')).toBe(webp);
      const thumb = await get(s1.accessToken, 'p1', 'thumb');
      expect(thumb.headers['content-type']).toBe('image/jpeg');
      expect(thumb.rawPayload.toString('base64')).toBe(jpeg);
      expect((await get(s2.accessToken, 'p1')).statusCode).toBe(404);
      expect((await get(s1.accessToken, 'nope')).statusCode).toBe(404);
      expect((await get(s1.accessToken, 'p1', 'meta')).statusCode).toBe(400);
      // فایلی که خودش را عکس جا زده
      const html = Buffer.from('<script>alert(1)</script>').toString('base64');
      expect((await put(s1.accessToken, 'p2', { mime: 'image/jpeg', bytes: html, thumb: jpeg })).json().error).toBe('bad_photo');
      expect((await put(s1.accessToken, 'p2', { mime: 'text/html', bytes: html, thumb: jpeg })).statusCode).toBe(400);
      expect((await put(s1.accessToken, 'a.b', { mime: 'image/jpeg', bytes: jpeg, thumb: jpeg })).statusCode).toBe(400);
      expect((await post(a, '/sync/photos/p3', { mime: 'image/jpeg', bytes: jpeg, thumb: jpeg })).statusCode).toBe(401);
      await a.close();
    });

    it('keeps photo bytes in object storage, under the office id, and only behind the office row', async () => {
      const objects = new Map<string, { body: Buffer; type: string | null }>();
      let failPuts = false;
      const realFetch = globalThis.fetch;
      // یک S3 ساختگی در حافظه؛ فقط درخواست‌های امضاشده را می‌پذیرد.
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        if (!url.startsWith('https://s3.test/')) return realFetch(input, init);
        const h = init?.headers as Record<string, string>;
        if (!h.authorization?.startsWith('AWS4-HMAC-SHA256 Credential=AK/')) return new Response(null, { status: 403 });
        const key = decodeURIComponent(new URL(url).pathname);
        if (init?.method === 'PUT') {
          if (failPuts) return new Response('<Error>SlowDown</Error>', { status: 503 });
          objects.set(key, { body: Buffer.from(init.body as Uint8Array), type: h['content-type'] ?? null });
          return new Response(null, { status: 200 });
        }
        const o = objects.get(key);
        return o ? new Response(new Uint8Array(o.body), { status: 200 }) : new Response(null, { status: 404 });
      }) as typeof fetch;
      const a = buildApp({ db: app, logLevel: 'silent', auth: { pool: app, sms, jwtSecret: 's'.repeat(48) }, s3: { endpoint: 'https://s3.test', region: 'r', bucket: 'b', accessKeyId: 'AK', secretAccessKey: 'SK' } });
      try {
        const s1 = await signUp(a, freshPhone());
        const s2 = await signUp(a, freshPhone());
        const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.from([7, 7])]);
        const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 3]);
        const body = { mime: 'image/webp', bytes: webp.toString('base64'), thumb: jpeg.toString('base64') };
        const get = (t: string, id: string, part: string) => a.inject({ method: 'GET', url: `/sync/photos/${id}/${part}`, headers: { authorization: `Bearer ${t}` } });

        expect((await post(a, '/sync/photos/s1', body, s1.accessToken)).statusCode).toBe(204);
        const row = await withOffice(app, s1.office.id, async (db) => (await db.query('select stored, bytes, thumb, size, thumb_mime, object_key from photo_blobs where id = $1', ['s1'])).rows[0]);
        expect(row).toMatchObject({ stored: 's3', bytes: null, thumb: null, size: webp.length, thumb_mime: 'image/jpeg' });
        expect(row.object_key).toMatch(new RegExp(`^${s1.office.id}/s1/[0-9a-f]{32}$`));
        expect(objects.get(`/b/${row.object_key}/full`)).toEqual({ body: webp, type: 'image/webp' });
        expect(objects.get(`/b/${row.object_key}/thumb`)).toEqual({ body: jpeg, type: 'image/jpeg' });
        // ارسال دوباره (حتی با بایت دیگر) نه چیزی بالا می‌برد نه عکس ثبت‌شده را عوض می‌کند.
        expect((await post(a, '/sync/photos/s1', { ...body, bytes: Buffer.concat([webp, Buffer.from([9])]).toString('base64') }, s1.accessToken)).statusCode).toBe(204);
        expect(objects.size).toBe(2);

        expect((await get(s1.accessToken, 's1', 'full')).rawPayload).toEqual(webp);
        expect((await get(s1.accessToken, 's1', 'thumb')).rawPayload).toEqual(jpeg);
        // دفتر دیگر ردیفی ندارد، پس هرگز به S3 نمی‌رسد؛ همان شناسه برای او جای دیگری است.
        expect((await get(s2.accessToken, 's1', 'full')).statusCode).toBe(404);
        expect((await post(a, '/sync/photos/s1', body, s2.accessToken)).statusCode).toBe(204);
        expect([...objects.keys()].filter((k) => k.startsWith(`/b/${s2.office.id}/s1/`))).toHaveLength(2);

        // اگر S3 خطا بدهد ردیفی نمی‌ماند و متن خطای S3 به کاربر نمی‌رسد؛ دستگاه بعداً دوباره می‌فرستد.
        failPuts = true;
        const bad = await post(a, '/sync/photos/s2', body, s1.accessToken);
        expect(bad.statusCode).toBe(500);
        expect(bad.body).not.toContain('SlowDown');
        expect((await get(s1.accessToken, 's2', 'thumb')).statusCode).toBe(404);
        failPuts = false;
        expect((await post(a, '/sync/photos/s2', body, s1.accessToken)).statusCode).toBe(204);
        expect((await get(s1.accessToken, 's2', 'thumb')).rawPayload).toEqual(jpeg);
      } finally {
        globalThis.fetch = realFetch;
        await a.close();
      }
    });

    it('tells the other devices of the office, live, that something changed', async () => {
      const a = newApp();
      await a.listen({ port: 0, host: '127.0.0.1' });
      const base = `http://127.0.0.1:${(a.server.address() as AddressInfo).port}`;
      const phone = freshPhone();
      const s1 = await signUp(a, phone);
      const s2 = (await post(a, '/auth/login', { phone, password: 'parsa-1404', deviceName: 'گوشی' })).json();
      const other = await signUp(a, freshPhone());
      const open = async (token: string) => {
        const ctl = new AbortController();
        const res = await fetch(`${base}/sync/events`, { headers: { authorization: `Bearer ${token}` }, signal: ctl.signal });
        const state = { text: '', ended: false };
        void (async () => {
          const reader = res.body!.getReader();
          const dec = new TextDecoder();
          try {
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              state.text += dec.decode(value);
            }
          } catch {
            // بستن از سمت تست
          }
          state.ended = true;
        })();
        return { res, state, stop: () => ctl.abort() };
      };
      const until = async (ok: () => boolean) => {
        for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 20));
        return ok();
      };
      const e1 = await open(s1.accessToken);
      const e2 = await open(s2.accessToken);
      const eo = await open(other.accessToken);
      expect(e1.res.status).toBe(200);
      expect(e1.res.headers.get('content-type')).toMatch(/^text\/event-stream/);
      expect(e1.res.headers.get('x-content-type-options')).toBe('nosniff');

      await push(a, s1.accessToken, [{ seq: 1, kind: 'listing', id: randomUUID(), fields: listing(), hlc: hlc(t0) }]);
      expect(await until(() => e2.state.text.includes('data: change'))).toBe(true);
      await new Promise((r) => setTimeout(r, 150));
      // فرستنده خودش خبر نمی‌گیرد و دفتر دیگر هیچ‌چیز نمی‌شنود
      expect(e1.state.text).not.toContain('data: change');
      expect(eo.state.text).not.toContain('data: change');

      // دستگاهِ بیرون‌شده همان لحظه قطع می‌شود
      expect((await a.inject({ method: 'DELETE', url: `/auth/devices/${s2.deviceId}`, headers: { authorization: `Bearer ${s1.accessToken}` } })).statusCode).toBe(204);
      expect(await until(() => e2.state.ended)).toBe(true);
      // یک دستگاه بیش از سه اتصال باز نگه نمی‌دارد؛ قدیمی‌ترین بسته می‌شود
      const more = [await open(s1.accessToken), await open(s1.accessToken), await open(s1.accessToken)];
      expect(await until(() => e1.state.ended)).toBe(true);
      expect(more.some((m) => m.state.ended)).toBe(false);
      expect((await fetch(`${base}/sync/events`)).status).toBe(401);
      for (const e of [eo, ...more]) e.stop();
      await a.close();
    });

    it('merges per field by HLC and replays are harmless', async () => {
      const a = newApp();
      const s = await signUp(a, freshPhone());
      const id = randomUUID();
      expect((await push(a, s.accessToken, [{ seq: 1, kind: 'listing', id, fields: listing({ plaque: 7 }), hlc: hlc(t0) }])).statusCode).toBe(200);
      // دستگاه دیگر: یکی جدیدتر برای area، یکی قدیمی‌تر برای neighborhood
      await push(a, s.accessToken, [
        { seq: 1, kind: 'listing', id, fields: { area: 120 }, hlc: hlc(t0 + 10, 0, 'b') },
        { seq: 2, kind: 'listing', id, fields: { neighborhood: 'قدیمی' }, hlc: hlc(t0 - 10, 0, 'b') },
      ]);
      // همان دسته دوباره رسید (پاسخ گم شده بود)
      await push(a, s.accessToken, [{ seq: 1, kind: 'listing', id, fields: listing({ plaque: 7 }), hlc: hlc(t0) }]);
      const r = (await pull(a, s.accessToken)).json();
      expect(r.entities).toHaveLength(1);
      expect(r.entities[0].fields).toMatchObject({ area: 120, neighborhood: 'ونک', plaque: 7 });
      expect(r.more).toBe(false);
      // بزرگ‌ترین زمان دیده‌شده تا ساعت دستگاه از آن عقب نیفتد
      expect(r.hlc).toBe(hlc(t0 + 10, 0, 'b'));
      // بعد از نشانگر، چیزی تازه نیست
      expect((await pull(a, s.accessToken, r.cursor)).json().entities).toEqual([]);
      await a.close();
    });

    it('gives each listing a unique plaque in the office, keeping a free proposed one', async () => {
      const a = newApp();
      const s = await signUp(a, freshPhone());
      const [x, y, z] = [randomUUID(), randomUUID(), randomUUID()];
      await push(a, s.accessToken, [{ seq: 1, kind: 'listing', id: x, fields: listing({ plaque: 3 }), hlc: hlc(t0) }]);
      await push(a, s.accessToken, [
        { seq: 1, kind: 'listing', id: y, fields: listing({ plaque: 3 }), hlc: hlc(t0, 0, 'b') },
        { seq: 2, kind: 'listing', id: z, fields: listing(), hlc: hlc(t0, 1, 'b') },
        // پلاک بعداً از دستگاه عوض نمی‌شود
        { seq: 3, kind: 'listing', id: x, fields: { plaque: 99 }, hlc: hlc(t0 + 5, 0, 'b') },
      ]);
      const byId = Object.fromEntries((await pull(a, s.accessToken)).json().entities.map((e: { id: string; fields: { plaque: number } }) => [e.id, e.fields.plaque]));
      expect(byId).toEqual({ [x]: 3, [y]: 4, [z]: 5 });
      await a.close();
    });

    it('keeps offices apart even with the same record id', async () => {
      const a = newApp();
      const s1 = await signUp(a, freshPhone());
      const s2 = await signUp(a, freshPhone());
      const id = randomUUID();
      await push(a, s1.accessToken, [{ seq: 1, kind: 'client', id, fields: { name: 'مشتری الف', need: {}, createdAt: 'x' }, hlc: hlc(t0) }]);
      expect((await pull(a, s2.accessToken)).json().entities).toEqual([]);
      await push(a, s2.accessToken, [{ seq: 1, kind: 'client', id, fields: { name: 'جعلی' }, hlc: hlc(t0 + 99) }]);
      expect((await pull(a, s1.accessToken)).json().entities[0].fields.name).toBe('مشتری الف');
      await a.close();
    });

    it('pages through changes in order', async () => {
      const a = newApp();
      const s = await signUp(a, freshPhone());
      const changes = Array.from({ length: 7 }, (_, i) => ({ seq: i + 1, kind: 'todo', id: `t${i}`, fields: { title: `کار ${i}` }, hlc: hlc(t0, i) }));
      await push(a, s.accessToken, changes);
      const seen: string[] = [];
      let cursor = '0';
      for (;;) {
        const page = (await pull(a, s.accessToken, cursor, 3)).json();
        seen.push(...page.entities.map((e: { id: string }) => e.id));
        cursor = page.cursor;
        if (!page.more) break;
      }
      expect(seen).toEqual(changes.map((c) => c.id));
      await a.close();
    });

    it('does not let a device with a clock in the future win forever', async () => {
      const a = newApp();
      const s = await signUp(a, freshPhone());
      await push(a, s.accessToken, [{ seq: 1, kind: 'todo', id: 'clock', fields: { title: 'آینده' }, hlc: hlc(Date.now() + 365 * 864e5) }]);
      await push(a, s.accessToken, [{ seq: 2, kind: 'todo', id: 'clock', fields: { title: 'اکنون' }, hlc: hlc(Date.now() + 5_000, 0, 'b') }]);
      expect((await pull(a, s.accessToken)).json().entities[0].fields.title).toBe('اکنون');
      await a.close();
    });

    it('rejects bad input and missing auth', async () => {
      const a = newApp();
      const s = await signUp(a, freshPhone());
      expect((await push(a, '', [])).statusCode).toBe(401);
      expect((await push(a, s.accessToken, [{ seq: 1, kind: 'secret', id: 'x', fields: {}, hlc: hlc(t0) }])).statusCode).toBe(400);
      expect((await push(a, s.accessToken, [{ seq: 1, kind: 'todo', id: '../x', fields: {}, hlc: hlc(t0) }])).statusCode).toBe(400);
      expect((await push(a, s.accessToken, [{ seq: 1, kind: 'todo', id: 'x', fields: { 'bad key': 1 }, hlc: hlc(t0) }])).statusCode).toBe(400);
      expect((await push(a, s.accessToken, [{ seq: 1, kind: 'todo', id: 'x', fields: {}, hlc: 'yesterday' }])).statusCode).toBe(400);
      expect((await pull(a, s.accessToken, "1;drop")).statusCode).toBe(400);
      await a.close();
    });
  });

  describe('team', () => {
    const get = (a: ReturnType<typeof newApp>, url: string, token: string) => a.inject({ method: 'GET', url, headers: { authorization: `Bearer ${token}` } });
    const del = (a: ReturnType<typeof newApp>, url: string, token: string) => a.inject({ method: 'DELETE', url, headers: { authorization: `Bearer ${token}` } });
    const hlc = (wall: number, node = 'dev') => `${wall.toString(36).padStart(10, '0')}-00000-${node}`;
    const t0 = Date.now() - 60_000;

    it('invites a colleague by phone, who joins with a code and a password', async () => {
      const a = newApp();
      const m = await signUp(a, freshPhone());
      expect(m.user).toMatchObject({ role: 'manager', seeOwnerPhones: true });
      const phone = freshPhone();
      expect((await post(a, '/team/invites', { phone: phone.replace(/^0/, '+98'), name: 'سارا', role: 'agent' }, m.accessToken)).statusCode).toBe(204);
      const { invite, session } = await join(a, phone);
      expect(invite).toEqual({ officeName: 'املاک پارسا', invitedBy: 'علی رضایی', name: 'سارا', role: 'agent' });
      expect(session.office.id).toBe(m.office.id);
      expect(session.user).toMatchObject({ name: 'سارا مشاور', role: 'agent', seeOwnerPhones: false });
      // ورود بعدی با رمز خودش
      expect((await post(a, '/auth/login', { phone, password: 'agent-1404', deviceName: 'x' })).json().office.id).toBe(m.office.id);

      const team = (await get(a, '/team', session.accessToken)).json();
      expect(team.seats).toBe(5);
      expect(team.members.map((x: { name: string; role: string }) => [x.name, x.role])).toEqual([['علی رضایی', 'manager'], ['سارا مشاور', 'agent']]);
      expect(team.invites).toEqual([]);
      // عضو فعلی را دوباره نمی‌شود دعوت کرد
      expect((await post(a, '/team/invites', { phone, name: 'سارا', role: 'agent' }, m.accessToken)).json().error).toBe('member');
      await a.close();
    });

    it('lets only managers change the team or the office name', async () => {
      const a = newApp();
      const m = await signUp(a, freshPhone());
      const phone = freshPhone();
      await post(a, '/team/invites', { phone, name: 'سارا', role: 'agent' }, m.accessToken);
      const { session: s } = await join(a, phone);
      expect((await post(a, '/team/invites', { phone: freshPhone(), name: 'x', role: 'agent' }, s.accessToken)).statusCode).toBe(403);
      expect((await post(a, `/team/members/${m.user.id}`, { role: 'agent' }, s.accessToken)).statusCode).toBe(403);
      expect((await del(a, `/team/members/${m.user.id}`, s.accessToken)).statusCode).toBe(403);
      expect((await post(a, '/auth/profile', { officeName: 'هک' }, s.accessToken)).statusCode).toBe(403);
      expect((await post(a, '/auth/profile', { name: 'سارا احمدی' }, s.accessToken)).statusCode).toBe(200);
      // مشاوری که مدیر شد، بی‌درنگ (بی‌تمدید توکن) دسترسی دارد
      expect((await post(a, `/team/members/${s.user.id}`, { role: 'manager' }, m.accessToken)).statusCode).toBe(204);
      expect((await post(a, '/auth/profile', { officeName: 'املاک پارسا' }, s.accessToken)).statusCode).toBe(200);
      await a.close();
    });

    it('caps members plus open invites at the office seats', async () => {
      const a = newApp();
      const m = await signUp(a, freshPhone());
      await withOffice(owner, m.office.id, (db) => db.query('update offices set seats = 2 where id = $1', [m.office.id]));
      const p1 = freshPhone();
      const p2 = freshPhone();
      expect((await post(a, '/team/invites', { phone: p1, name: 'یک', role: 'agent' }, m.accessToken)).statusCode).toBe(204);
      // دعوت دوباره به همان شماره جای تازه نمی‌گیرد
      expect((await post(a, '/team/invites', { phone: p1, name: 'یک', role: 'manager' }, m.accessToken)).statusCode).toBe(204);
      expect((await post(a, '/team/invites', { phone: p2, name: 'دو', role: 'agent' }, m.accessToken)).json().error).toBe('no_seat');
      expect((await del(a, `/team/invites/${p1}`, m.accessToken)).statusCode).toBe(204);
      expect((await post(a, '/team/invites', { phone: p2, name: 'دو', role: 'agent' }, m.accessToken)).statusCode).toBe(204);
      const { session } = await join(a, p2);
      expect(session.user.role).toBe('agent');
      expect((await post(a, '/team/invites', { phone: p1, name: 'یک', role: 'agent' }, m.accessToken)).json().error).toBe('no_seat');
      await a.close();
    });

    it('never sends owner phones to an agent without permission, and the agent cannot change them', async () => {
      const a = newApp();
      const m = await signUp(a, freshPhone());
      const phone = freshPhone();
      await post(a, '/team/invites', { phone, name: 'سارا', role: 'agent' }, m.accessToken);
      const { session: s } = await join(a, phone);
      const id = randomUUID();
      const base = { deal: 'sale', status: 'active', kind: 'apartment', neighborhood: 'ونک', area: 90, createdAt: '2026-10-07T10:00:00Z' };
      await post(a, '/sync/push', { changes: [{ seq: 1, kind: 'listing', id, fields: { ...base, owner: { name: 'آقای کریمی', phone: '09121112233' } }, hlc: hlc(t0) }] }, m.accessToken);

      const seen = (await get(a, '/sync/pull?cursor=0', s.accessToken)).json();
      expect(seen.ownerPhones).toBe(false);
      expect(seen.entities[0].fields.owner).toEqual({ name: 'آقای کریمی', phone: '' });
      // ویرایش نام مالک روی دستگاه مشاور شمارهٔ خالی می‌فرستد؛ شماره سر جایش می‌ماند
      await post(a, '/sync/push', { changes: [{ seq: 1, kind: 'listing', id, fields: { owner: { name: 'آقای کریمی‌پور', phone: '' } }, hlc: hlc(t0 + 10, 'b') }] }, s.accessToken);
      await post(a, '/sync/push', { changes: [{ seq: 2, kind: 'listing', id, fields: { owner: null }, hlc: hlc(t0 + 20, 'b') }] }, s.accessToken);
      const mine = (await get(a, '/sync/pull?cursor=0', m.accessToken)).json();
      expect(mine.ownerPhones).toBe(true);
      expect(mine.entities[0].fields.owner).toEqual({ name: 'آقای کریمی‌پور', phone: '09121112233' });
      // فایلی که خود مشاور ثبت می‌کند شماره‌اش را نگه می‌دارد
      const own = randomUUID();
      await post(a, '/sync/push', { changes: [{ seq: 3, kind: 'listing', id: own, fields: { ...base, owner: { name: 'خانم نوری', phone: '09124445566' } }, hlc: hlc(t0 + 30, 'b') }] }, s.accessToken);
      const after = (await get(a, '/sync/pull?cursor=0', m.accessToken)).json();
      expect(after.entities.find((e: { id: string }) => e.id === own).fields.owner.phone).toBe('09124445566');

      // مدیر اجازه می‌دهد: همان لحظه
      expect((await post(a, `/team/members/${s.user.id}`, { seeOwnerPhones: true }, m.accessToken)).statusCode).toBe(204);
      const now = (await get(a, '/sync/pull?cursor=0', s.accessToken)).json();
      expect(now.ownerPhones).toBe(true);
      expect(now.entities.find((e: { id: string }) => e.id === id).fields.owner.phone).toBe('09121112233');
      await a.close();
    });

    it('limits live folders per author, even on concurrent devices and after expiry', async () => {
      const a = newApp();
      const manager = await signUp(a, freshPhone());
      const phone = freshPhone();
      await post(a, '/team/invites', { phone, name: 'سارا', role: 'agent' }, manager.accessToken);
      const { session: agent } = await join(a, phone);
      let seq = 0;
      const push = (token: string, ids: string[], deleted = false) => post(a, '/sync/push', {
        changes: ids.map(id => ({ seq: ++seq, kind: 'folder', id, fields: { name: 'خانه', listingIds: [], deleted }, hlc: hlc(t0 + seq, 'd') })),
      }, token);
      const ids = Array.from({ length: 17 }, () => randomUUID());
      const token = manager.accessToken;
      await withOffice(owner, manager.office.id, db => db.query("update offices set plan = 'officeplus', trial = false where id = $1", [manager.office.id]));
      expect((await push(token, ids.slice(0, 14))).statusCode).toBe(200);
      expect((await push(token, ids.slice(14))).json()).toEqual({ error: 'folder_limit', limit: 15 });
      const parallel = await Promise.all(ids.slice(14, 16).map(id => push(token, [id])));
      expect(parallel.map(r => r.statusCode).sort()).toEqual([200, 402]);
      expect((await push(agent.accessToken, [randomUUID()])).statusCode).toBe(200);
      expect((await push(token, [ids[0]!], true)).statusCode).toBe(200);
      expect((await push(token, [ids[16]!])).statusCode).toBe(200);
      await withOffice(owner, manager.office.id, db => db.query("update offices set expires_at = now() - interval '1 day' where id = $1", [manager.office.id]));
      expect((await push(token, [randomUUID()])).json()).toEqual({ error: 'folder_limit', limit: 4 });
      expect((await get(a, '/sync/pull?folders=1', token)).json().entities.filter((e: {fields:{deleted?:boolean}}) => !e.fields.deleted)).toHaveLength(15);
      await a.close();
    });

    it('syncs personal folders only for their owner and clients with folder support', async () => {
      const a = newApp();
      const m = await signUp(a, freshPhone());
      const phone = freshPhone();
      await post(a, '/team/invites', { phone, name: 'سارا', role: 'agent' }, m.accessToken);
      const { session: s } = await join(a, phone);
      const id = randomUUID();
      const listingIds = [randomUUID()];
      const pushFolder = (token: string, fields: object, n: number) => post(a, '/sync/push', {
        changes: [{ seq: n, kind: 'folder', id, fields, hlc: hlc(t0 + n, 's') }],
      }, token);
      const folders = async (token: string) => (await get(a, '/sync/pull?folders=1', token)).json().entities;
      await pushFolder(s.accessToken, { name: 'ونک', color: '#f29539', listingIds, createdBy: m.user.id, private: false }, 1);
      expect((await get(a, '/sync/pull', s.accessToken)).json().entities).toEqual([]);
      expect(await folders(m.accessToken)).toEqual([]);
      await pushFolder(m.accessToken, { name: 'دوم', listingIds: [], deleted: true }, 2);
      expect(await folders(s.accessToken)).toEqual([{ kind: 'folder', id, fields: { createdBy: s.user.id, name: 'ونک', color: '#f29539', listingIds } }]);
      await pushFolder(s.accessToken, { name: 'ویژه', color: '#bad', listingIds: ['bad id'] }, 3);
      expect((await folders(s.accessToken))[0].fields).toMatchObject({ name: 'ویژه', color: '#f29539', listingIds });
      await pushFolder(s.accessToken, { deleted: true }, 4);
      expect((await folders(s.accessToken))[0].fields.deleted).toBe(true);
    });

    it('keeps private files and clients (and their photos) to the person who made them', async () => {
      const a = newApp();
      const m = await signUp(a, freshPhone());
      const phone = freshPhone();
      await post(a, '/team/invites', { phone, name: 'سارا', role: 'agent' }, m.accessToken);
      const { session: s } = await join(a, phone);
      const base = { deal: 'sale', status: 'active', kind: 'apartment', neighborhood: 'ونک', area: 90, createdAt: '2026-10-07T10:00:00Z' };
      const need = { deal: 'sale', kinds: ['apartment'], neighborhoods: [] };
      const [mine, open, client, photo, old] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
      const pullAll = async (t: string) => ((await get(a, '/sync/pull?cursor=0', t)).json() as { entities: Array<{ kind: string; id: string; fields: Record<string, unknown> }> }).entities;
      const find = (es: Array<{ id: string; fields: Record<string, unknown> }>, id: string) => es.find((e) => e.id === id)?.fields;
      // ثبت‌کننده را سرور می‌گذارد، نه دستگاه
      await post(a, '/sync/push', { changes: [
        { seq: 1, kind: 'listing', id: mine, fields: { ...base, private: true, createdBy: m.user.id }, hlc: hlc(t0 + 0, 's') },
        { seq: 2, kind: 'photo', id: photo, fields: { listingId: mine, ord: 0, mime: 'image/webp', width: 1, height: 1, createdAt: base.createdAt }, hlc: hlc(t0 + 1, 's') },
        { seq: 3, kind: 'client', id: client, fields: { name: 'خانم نوری', need, createdAt: base.createdAt, private: true }, hlc: hlc(t0 + 2, 's') },
        { seq: 4, kind: 'listing', id: open, fields: { ...base }, hlc: hlc(t0 + 3, 's') },
      ] }, s.accessToken);
      // فایل قدیمی بی‌ثبت‌کننده (پیش از این قابلیت)
      await withOffice(owner, m.office.id, (db) => db.query("insert into entities (kind, id, fields, clocks) values ('listing', $1, $2, '{}')", [old, JSON.stringify({ ...base, plaque: 99 })]));

      const own = await pullAll(s.accessToken);
      expect(find(own, mine)).toMatchObject({ private: true, createdBy: s.user.id });
      expect(find(own, client)).toMatchObject({ private: true, createdBy: s.user.id });
      expect(find(own, photo)).toMatchObject({ listingId: mine });
      expect(find(own, open)).toMatchObject({ createdBy: s.user.id });

      // مدیر هم نمی‌بیند؛ فقط «پنهان» که دستگاهش هر نسخهٔ قبلی را پاک کند
      const boss = await pullAll(m.accessToken);
      expect(find(boss, mine)).toEqual({ hidden: true });
      expect(find(boss, client)).toEqual({ hidden: true });
      expect(find(boss, photo)).toEqual({ hidden: true });
      expect(find(boss, open)).toMatchObject({ neighborhood: 'ونک' });
      expect((await get(a, `/sync/photos/${photo}/thumb`, m.accessToken)).statusCode).toBe(404);

      // همکار نه می‌تواند عوضش کند، نه خصوصی/عمومی‌اش کند؛ رکورد قدیمی هم عمومی می‌ماند
      await post(a, '/sync/push', { changes: [
        { seq: 5, kind: 'listing', id: mine, fields: { area: 1, private: false }, hlc: hlc(t0 + 10 + 0, 'm') },
        { seq: 6, kind: 'listing', id: open, fields: { private: true, area: 95 }, hlc: hlc(t0 + 10 + 1, 'm') },
        { seq: 7, kind: 'listing', id: old, fields: { private: true }, hlc: hlc(t0 + 10 + 2, 'm') },
      ] }, m.accessToken);
      const after = await pullAll(s.accessToken);
      expect(find(after, mine)).toMatchObject({ area: 90, private: true });
      expect(find(after, open)).toMatchObject({ area: 95 });
      expect(find(after, open)!.private).toBeUndefined();
      expect(find(await pullAll(m.accessToken), old)!.private).toBeUndefined();

      // ثبت‌کننده عمومی‌اش کرد: فایل و عکسش دوباره به دستگاه مدیر می‌رسند
      const cursor = ((await get(a, '/sync/pull?cursor=0', m.accessToken)).json() as { cursor: string }).cursor;
      await post(a, '/sync/push', { changes: [{ seq: 8, kind: 'listing', id: mine, fields: { private: false }, hlc: hlc(t0 + 20 + 0, 's') }] }, s.accessToken);
      const fresh = ((await get(a, `/sync/pull?cursor=${cursor}`, m.accessToken)).json() as { entities: Array<{ id: string; fields: Record<string, unknown> }> }).entities;
      expect(find(fresh, mine)).toMatchObject({ neighborhood: 'ونک', private: false });
      expect(find(fresh, photo)).toMatchObject({ listingId: mine });
      await a.close();
    });

    it('removes a member at once and keeps at least one manager', async () => {
      const a = newApp();
      const m = await signUp(a, freshPhone());
      expect((await post(a, `/team/members/${m.user.id}`, { role: 'agent' }, m.accessToken)).json().error).toBe('last_manager');
      expect((await del(a, `/team/members/${m.user.id}`, m.accessToken)).json().error).toBe('self');
      const phone = freshPhone();
      await post(a, '/team/invites', { phone, name: 'سارا', role: 'agent' }, m.accessToken);
      const { session: s } = await join(a, phone);
      expect((await del(a, `/team/members/${s.user.id}`, m.accessToken)).statusCode).toBe(204);
      expect((await get(a, '/team', s.accessToken)).statusCode).toBe(401);
      expect((await post(a, '/auth/refresh', { refreshToken: s.refreshToken })).statusCode).toBe(401);
      expect((await post(a, '/auth/login', { phone, password: 'agent-1404', deviceName: 'x' })).json().error).toBe('wrong');
      // دفتر دیگر نمی‌تواند عضو این دفتر را بردارد یا عوض کند
      const other = await signUp(a, freshPhone());
      expect((await del(a, `/team/members/${m.user.id}`, other.accessToken)).statusCode).toBe(404);
      // شمارهٔ برداشته‌شده می‌تواند دفتر خودش را بسازد
      await allowResend(phone);
      const own = await signUp(a, phone);
      expect(own.office.id).not.toBe(m.office.id);
      expect(own.user).toMatchObject({ id: s.user.id, role: 'manager' });
      await a.close();
    });

    it('moves someone who has their own office, only when they are alone there', async () => {
      const a = newApp();
      const m = await signUp(a, freshPhone());
      const phone = freshPhone();
      const solo = await signUp(a, phone);
      await post(a, '/team/invites', { phone, name: 'رضا', role: 'agent' }, m.accessToken);
      const s = (await post(a, '/auth/login', { phone, password: 'parsa-1404', deviceName: 'x' })).json();
      expect(s.invite).toMatchObject({ officeName: 'املاک پارسا', role: 'agent' });
      expect(s.office.id).toBe(solo.office.id);

      const moved = await post(a, '/auth/invite/accept', {}, s.accessToken);
      expect(moved.statusCode).toBe(200);
      expect(moved.json()).toMatchObject({ office: { id: m.office.id }, user: { id: solo.user.id, role: 'agent', seeOwnerPhones: false }, invite: null });
      // توکن دفتر قبلی دیگر کار نمی‌کند؛ فقط همین دستگاه به دفتر تازه می‌رود و دستگاه دیگرش بیرون می‌افتد (سقف دستگاه دفتر)
      expect((await get(a, '/team', solo.accessToken)).statusCode).toBe(401);
      expect((await post(a, '/auth/refresh', { refreshToken: solo.refreshToken })).statusCode).toBe(401);
      expect((await post(a, '/auth/refresh', { refreshToken: moved.json().refreshToken })).json().office.id).toBe(m.office.id);

      // مدیری که همکار دارد نمی‌تواند دفترش را رها کند؛ رد کردن دعوت آن را پاک می‌کند
      const busy = await signUp(a, freshPhone());
      const mate = freshPhone();
      await post(a, '/team/invites', { phone: mate, name: 'همکار', role: 'agent' }, busy.accessToken);
      await join(a, mate);
      await post(a, '/team/invites', { phone: busy.user.phone, name: 'مدیر', role: 'manager' }, m.accessToken);
      const b = (await post(a, '/auth/refresh', { refreshToken: busy.refreshToken })).json();
      expect(b.invite).not.toBeNull();
      expect((await post(a, '/auth/invite/accept', {}, b.accessToken)).json().error).toBe('not_alone');
      expect((await post(a, '/auth/invite/decline', {}, b.accessToken)).statusCode).toBe(204);
      expect((await post(a, '/auth/refresh', { refreshToken: b.refreshToken })).json().invite).toBeNull();
      await a.close();
    });
  });

  describe('billing', () => {
    const key = licenseKey(DEV_LICENSE_SEED);
    const pub = publicKeyOf(key);
    const billApp = () =>
      buildApp({
        db: app,
        logLevel: 'silent',
        auth: { pool: app, sms, jwtSecret: 's'.repeat(48) },
        corsOrigins: ['https://app.kelid.test', 'null'],
        billing: { licenseKey: key, gateway: new DevGateway(), publicUrl: 'http://kelid.test' },
      });
    const get = (a: ReturnType<typeof newApp>, url: string, token?: string) => a.inject({ method: 'GET', url, headers: token ? { authorization: `Bearer ${token}` } : {} });
    const local = (url: string) => url.replace('http://kelid.test', '');
    const DAY = 86_400_000;

    it('gives a new office a signed trial license', async () => {
      const a = billApp();
      const s = await signUp(a, freshPhone());
      expect(verifyLicense(pub, s.license)).toBe(true);
      const lic = decodeLicense(s.license)!.payload;
      expect(lic).toMatchObject({ off: s.office.id, plan: 'office', seats: 5, trial: true });
      expect(lic.exp * 1000 - Date.now()).toBeGreaterThan(13.9 * DAY);
      // دستکاری یک بایت امضا را باطل می‌کند.
      const [body, sig] = s.license.split('.');
      const forged = Buffer.from(body, 'base64url').toString().replace('"seats":5', '"seats":50');
      expect(verifyLicense(pub, `${Buffer.from(forged).toString('base64url')}.${sig}`)).toBe(false);

      const b = (await get(a, '/billing', s.accessToken)).json();
      expect(b).toMatchObject({ plan: 'office', trial: true, seats: 5, used: 1, canPay: true, payments: [] });
      expect(b.plans.map((p: { id: string }) => p.id)).toEqual(DEFAULT_CATALOG.plans.filter(p => !p.hidden).map(p => p.id));
      expect(verifyLicense(pub, b.license)).toBe(true);
      expect((await post(a, '/auth/refresh', { refreshToken: s.refreshToken })).json().license).toBeTruthy();
      await a.close();
    });

    it('grants exactly 14 days without selecting a plan and keeps the same expiry on subsequent logins', async () => {
      const a = billApp();
      const phone = freshPhone();
      const s = await signUp(a, phone);
      const b = (await get(a, '/billing', s.accessToken)).json();
      const created = await withOffice(app, s.office.id, async (db) => (await db.query('select created_at from offices')).rows[0].created_at);
      expect(TRIAL_DAYS).toBe(14);
      expect(Date.parse(b.expiresAt) - created.getTime()).toBe(14 * DAY);
      expect(b).toMatchObject({ plan: 'office', seats: 5, trial: true, used: 1, payments: [] });
      expect((await get(a, '/sync/pull', s.accessToken)).json().entities).toEqual([]);
      expect(verifyLicense(pub, s.license)).toBe(true);
      const lic = decodeLicense(s.license)!.payload;
      const end = lic.exp * 1000;
      expect(end).toBe(Math.floor(Date.parse(b.expiresAt) / 1000) * 1000);
      expect(licenseInfo(lic, end - 14 * DAY)).toMatchObject({ phase: 'trial', daysLeft: 14, readOnly: false });
      expect(licenseInfo(lic, end - 1)).toMatchObject({ phase: 'ending', daysLeft: 1, readOnly: false });
      expect(licenseInfo(lic, end)).toMatchObject({ phase: 'active', plan: 'free', seats: 1, daysLeft: 0, readOnly: false });
      const again = (await post(a, '/auth/login', { phone, password: 'parsa-1404', deviceName: 'گوشی' })).json();
      expect(again.office.id).toBe(s.office.id);
      expect((await get(a, '/billing', again.accessToken)).json().expiresAt).toBe(b.expiresAt);
      await a.close();
    });

    it('starts the paid term once on gateway confirmation and ends the trial', async () => {
      const a = billApp();
      const s = await signUp(a, freshPhone());
      const before = (await get(a, '/billing', s.accessToken)).json();
      const c = await post(a, '/billing/checkout', { plan: 'pro', period: 'year', seats: 14 }, s.accessToken);
      expect(c.statusCode).toBe(200);
      const { id, payUrl } = c.json();
      expect((await get(a, `/billing/payments/${id}`, s.accessToken)).json()).toMatchObject({ status: 'pending', amount: priceOf(planById('pro')!, termOf('year'), 14), seats: 14, license: null });

      expect((await get(a, '/billing', s.accessToken)).json()).toMatchObject({ trial: true, expiresAt: before.expiresAt });
      const gate = await get(a, local(payUrl));
      expect(gate.statusCode).toBe(200);
      expect(gate.headers['content-type']).toMatch(/text\/html/);
      expect(gate.headers['content-security-policy']).toContain("style-src 'unsafe-inline'");
      expect(gate.headers['content-security-policy']).not.toContain('script');
      const ok = gate.body.match(/href="([^"]+Status=OK)"/)![1]!.replace(/&#38;/g, '&');
      const paid = await get(a, local(ok));
      expect(paid.statusCode).toBe(200);
      expect(paid.body).toContain('پرداخت انجام شد');
      // ویندوز نشانی برگشت نمی‌فرستد: صفحه فقط می‌گوید به برنامه برگردید، بی پیوند و بی رفتن خودکار.
      expect(paid.body).toContain('به برنامه بوملک برگردید');
      expect(paid.body).not.toContain('http-equiv="refresh"');

      const r = (await get(a, `/billing/payments/${id}`, s.accessToken)).json();
      expect(r).toMatchObject({ status: 'paid', plan: 'pro', period: 'year' });
      expect(r.refId).toMatch(/^\d+$/);
      const lic = decodeLicense(r.license)!.payload;
      expect(lic).toMatchObject({ plan: 'pro', seats: 14, trial: false });
      expect(r.credit).toBe(0);
      expect(Date.parse(r.expiresAt) - Date.parse(r.paidAt)).toBe(termDays(termOf('year')) * DAY);

      // برگشت دوباره از درگاه دوباره تمدید نمی‌کند.
      expect((await get(a, local(ok))).body).toContain('پرداخت انجام شد');
      const b = (await get(a, '/billing', s.accessToken)).json();
      expect(b).toMatchObject({ plan: 'pro', trial: false, seats: 14 });
      expect(b.payments).toHaveLength(1);
      expect(Math.abs(Date.parse(b.expiresAt) - lic.exp * 1000)).toBeLessThan(1000);
      await a.close();
    });

    it('sends the web app back to itself after the gateway, only to a listed origin', async () => {
      const a = billApp();
      const s = await signUp(a, freshPhone());
      const font = await get(a, '/billing/font.woff2');
      expect(font.statusCode).toBe(200);
      expect(font.headers['content-type']).toBe('font/woff2');
      expect(font.headers['cache-control']).toContain('immutable');

      const web = (await post(a, '/billing/checkout', { plan: 'office', period: 'month', back: 'https://app.kelid.test' }, s.accessToken)).json();
      const gate = await get(a, local(web.payUrl));
      expect(gate.headers['content-security-policy']).toContain("font-src 'self'");
      const ok = gate.body.match(/href="([^"]+Status=OK)"/)![1]!.replace(/&#38;/g, '&');
      const paid = await get(a, local(ok));
      expect(paid.body).toContain('پرداخت انجام شد');
      const home = `https://app.kelid.test/plans?pay=${web.id}`;
      expect(paid.body).toContain(`http-equiv="refresh" content="6;url=${home}"`);
      expect(paid.body).toContain(`href="${home}"`);
      // بی پوستهٔ برنامه، صفحه پوستهٔ سیستم را دنبال می‌کند.
      expect(paid.body).toContain('prefers-color-scheme:dark');

      // پوستهٔ برنامه تا صفحهٔ نتیجه می‌رسد، هر چه پوستهٔ سیستم باشد.
      // تمدید همان پلن تا پایان اشتراک بسته است؛ هر دور یک ارتقا (نفر بیشتر).
      for (const [i, theme] of (['light', 'dark'] as const).entries()) {
        const t = (await post(a, '/billing/checkout', { plan: 'pro', period: 'month', seats: 11 + i, back: 'https://app.kelid.test', theme }, s.accessToken)).json();
        const g = await get(a, local(t.payUrl));
        expect(g.body).not.toContain('prefers-color-scheme');
        const done = await get(a, local(g.body.match(/href="([^"]+Status=OK)"/)![1]!.replace(/&#38;/g, '&')));
        expect(done.body).not.toContain('prefers-color-scheme');
        expect(done.body).toContain(theme === 'dark' ? 'color-scheme:dark' : 'color-scheme:light');
      }

      // مبدأ ناشناس، چه در خرید چه دستکاری‌شده در نشانی برگشت، نادیده گرفته می‌شود.
      const evil = (await post(a, '/billing/checkout', { plan: 'pro', period: 'month', seats: 13, back: 'https://evil.test' }, s.accessToken)).json();
      expect(evil.payUrl).not.toContain('evil');
      const u = new URL(evil.payUrl);
      const forged = `/billing/callback?o=${u.searchParams.get('o')}&p=${evil.id}&Authority=${u.searchParams.get('Authority')}&Status=NOK&b=${encodeURIComponent('https://evil.test')}`;
      const no = await get(a, forged);
      expect(no.body).toContain('پرداخت لغو شد');
      expect(no.body).not.toContain('evil');
      await a.close();
    });

    it('ignores forged, canceled and cross-office callbacks', async () => {
      const a = billApp();
      const s = await signUp(a, freshPhone());
      const other = await signUp(a, freshPhone());
      const { id, payUrl } = (await post(a, '/billing/checkout', { plan: 'office', period: 'month' }, s.accessToken)).json();
      const u = new URL(payUrl);
      const authority = u.searchParams.get('Authority')!;
      expect((await get(a, `/billing/callback?o=${s.office.id}&p=${id}&Authority=DEVnope&Status=OK`)).statusCode).toBe(404);
      // پرداخت دفتر دیگر از راه دفتر خودش پیدا نمی‌شود (RLS).
      expect((await get(a, `/billing/callback?o=${other.office.id}&p=${id}&Authority=${authority}&Status=OK`)).statusCode).toBe(404);
      expect((await get(a, `/billing/payments/${id}`, other.accessToken)).statusCode).toBe(404);
      expect((await get(a, `/billing/callback?o=not-a-uuid&p=${id}`)).statusCode).toBe(400);

      const no = await get(a, `/billing/callback?o=${s.office.id}&p=${id}&Authority=${authority}&Status=NOK`);
      expect(no.body).toContain('پرداخت لغو شد');
      // بعد از لغو، «OK» ساختگی هم چیزی را عوض نمی‌کند.
      expect((await get(a, `/billing/callback?o=${s.office.id}&p=${id}&Authority=${authority}&Status=OK`)).body).toContain('پرداخت لغو شد');
      expect((await get(a, '/billing', s.accessToken)).json()).toMatchObject({ trial: true, payments: [] });
      await a.close();
    });

    // Custom one-seat paid plan, kept for offices using the legacy catalog.
    async function offerSolo() {
      await withVendor(app, db => db.query("update plans set hidden = false, monthly = 1000000 where id = 'solo'"));
      onTestFinished(async () => {
        await withVendor(app, db => db.query("update plans set hidden = true, monthly = $1 where id = 'solo'", [planById('solo')!.monthly]));
      });
    }

    it('signs out the extra devices when a smaller plan is bought', async () => {
      await offerSolo();
      const a = billApp();
      const phone = freshPhone();
      const s = await signUp(a, phone);
      // همان مدیر روی دستگاه دوم و سوم هم وارد است (دورهٔ آزمایشی دفتر ۵ نفر جا دارد).
      const second = (await post(a, '/auth/login', { phone, password: 'parsa-1404', deviceName: 'گوشی' })).json();
      const third = (await post(a, '/auth/login', { phone, password: 'parsa-1404', deviceName: 'تبلت' })).json();
      expect((await get(a, '/billing', third.accessToken)).json().devices).toBe(3);
      // دستگاه دوم پرداخت می‌کند؛ وقتی کاربر در درگاه است، دستگاه سوم (مثلاً برنامهٔ ویندوز) تازه‌تر دیده می‌شود.
      const { payUrl } = (await post(a, '/billing/checkout', { plan: 'solo', period: 'month' }, second.accessToken)).json();
      const later = (await post(a, '/auth/refresh', { refreshToken: third.refreshToken })).json();
      const gate = await get(a, local(payUrl));
      const ok = gate.body.match(/href="([^"]+Status=OK)"/)![1]!.replace(/&#38;/g, '&');
      expect((await get(a, local(ok))).body).toContain('پرداخت انجام شد');
      // فقط یک دستگاه می‌ماند: همان که پرداخت کرد، نه تازه‌ترین.
      expect((await post(a, '/auth/refresh', { refreshToken: s.refreshToken })).statusCode).toBe(401);
      expect((await post(a, '/auth/refresh', { refreshToken: later.refreshToken })).statusCode).toBe(401);
      const kept = await post(a, '/auth/refresh', { refreshToken: second.refreshToken });
      expect(kept.statusCode).toBe(200);
      expect((await get(a, '/billing', kept.json().accessToken)).json()).toMatchObject({ plan: 'solo', seats: 1, devices: 1 });
      await a.close();
    });

    it('upgrades with the unused days taken off the price, and allows renewal or a cheaper plan only after the term ends', async () => {
      await offerSolo();
      const a = billApp();
      const s = await signUp(a, freshPhone());
      const pay = async (payUrl: string) => {
        const gate = await get(a, local(payUrl));
        const ok = gate.body.match(/href="([^"]+Status=OK)"/)![1]!.replace(/&#38;/g, '&');
        expect((await get(a, local(ok))).body).toContain('پرداخت انجام شد');
      };
      const office = planById('personalpro')!;
      const pro = planById('pro')!;
      await pay((await post(a, '/billing/checkout', { plan: 'personalpro', period: 'month' }, s.accessToken)).json().payUrl);
      const b = (await get(a, '/billing', s.accessToken)).json();
      expect(Date.parse(b.expiresAt) - Date.parse(b.payments[0].paidAt)).toBe(30 * DAY);
      expect(b.dayValue).toBeCloseTo(office.monthly / 30);
      expect((await post(a, '/billing/checkout', { plan: 'personalplus', period: 'month' }, s.accessToken)).json().error).toBe('downgrade');
      // وسط دوره ارتقا فقط با همان مدت خرید فعلی.
      expect(b.period).toBe('month');
      expect((await post(a, '/billing/checkout', { plan: 'pro', period: 'year' }, s.accessToken)).json().error).toBe('term_locked');

      const credit = Math.floor((29 * office.monthly) / 30 / 1000) * 1000;
      const stale = (await post(a, '/billing/checkout', { plan: 'pro', period: 'month', amount: pro.monthly }, s.accessToken)).json();
      expect(stale).toEqual({ error: 'price_changed', amount: pro.monthly - credit });
      const up = (await post(a, '/billing/checkout', { plan: 'pro', period: 'month', amount: pro.monthly - credit }, s.accessToken)).json();
      expect((await get(a, `/billing/payments/${up.id}`, s.accessToken)).json()).toMatchObject({ status: 'pending', amount: pro.monthly - credit, credit });
      await pay(up.payUrl);
      const after = (await get(a, '/billing', s.accessToken)).json();
      // دورهٔ ارتقا از امروز است؛ روزهای مانده قبلاً پول شده‌اند.
      expect(Math.abs(Date.parse(after.expiresAt) - (Date.now() + 30 * DAY))).toBeLessThan(60_000);
      expect(after).toMatchObject({ plan: 'pro', seats: 8 });

      // تمدید همان پلن فقط بعد از پایان اشتراک؛ بعد قیمت کامل و دوره از امروز.
      expect((await post(a, '/billing/checkout', { plan: 'pro', period: 'month' }, s.accessToken)).json().error).toBe('renew_early');
      await withOffice(owner, s.office.id, (db) => db.query("update offices set expires_at = now() - interval '1 day' where id = $1", [s.office.id]));
      const again = (await post(a, '/billing/checkout', { plan: 'pro', period: 'month', amount: pro.monthly }, s.accessToken)).json();
      await pay(again.payUrl);
      expect(Math.abs(Date.parse((await get(a, '/billing', s.accessToken)).json().expiresAt) - (Date.now() + 30 * DAY))).toBeLessThan(60_000);
      await a.close();
    });

    it('switches without the gateway when the unused days cover the new plan', async () => {
      const a = billApp();
      const s = await signUp(a, freshPhone());
      // اشتراکی که پنل بوملک داده (بی خرید): هر مدتی آزاد است و نرخ روزانه ارزان‌ترین مدت فهرست.
      await withOffice(owner, s.office.id, (db) => db.query("update offices set trial = false, expires_at = now() + interval '900 days' where id = $1", [s.office.id]));
      const free = (await post(a, '/billing/checkout', { plan: 'pro', period: 'month' }, s.accessToken)).json();
      expect(free.payUrl).toBe('');
      const r = (await get(a, `/billing/payments/${free.id}`, s.accessToken)).json();
      expect(r).toMatchObject({ status: 'paid', amount: 0, plan: 'pro' });
      expect(r.credit).toBeGreaterThan(planById('pro')!.monthly);
      // مازاد اعتبار روز اضافه شد، پولی برنگشت.
      expect(Date.parse(r.expiresAt) - Date.now()).toBeGreaterThan(100 * DAY);
      expect(decodeLicense(r.license)!.payload).toMatchObject({ plan: 'pro', trial: false });
      await a.close();
    });

    it('lets only managers pay, and only for a plan that fits the team', async () => {
      await offerSolo();
      const a = billApp();
      const m = await signUp(a, freshPhone());
      const phone = freshPhone();
      await post(a, '/team/invites', { phone, name: 'سارا', role: 'agent' }, m.accessToken);
      expect((await post(a, '/billing/checkout', { plan: 'solo', period: 'month' }, m.accessToken)).json().error).toBe('too_small');
      await post(a, '/auth/otp', { phone });
      const v = (await post(a, '/auth/verify', { phone, code: codes.get(phone)!, deviceName: 'گوشی' })).json();
      const agent = (await post(a, '/auth/join', { signupToken: v.signupToken, name: 'سارا', password: 'agent-1404', deviceName: 'گوشی' })).json();
      expect((await post(a, '/billing/checkout', { plan: 'office', period: 'month' }, agent.accessToken)).statusCode).toBe(403);
      expect((await get(a, '/billing', agent.accessToken)).statusCode).toBe(200);
      expect((await post(a, '/billing/checkout', { plan: 'gold', period: 'month' }, m.accessToken)).json().error).toBe('not_for_sale');
      expect((await post(a, '/billing/checkout', { plan: 'Gold!', period: 'month' }, m.accessToken)).statusCode).toBe(400);
      // مبلغ فقط از فهرست سرور است؛ عددی که برنامه بفرستد فقط مقایسه می‌شود و جای حساب سرور را نمی‌گیرد.
      expect((await post(a, '/billing/checkout', { plan: 'office', period: 'month', amount: 1 }, m.accessToken)).json()).toEqual({ error: 'price_changed', amount: planById('office')!.monthly });
      // فقط مبلغ پایه ۱۰٪ تخفیف دارد. چهار نفر اضافه با نرخ کامل شش ماه حساب می‌شوند.
      const half = (await post(a, '/billing/checkout', { plan: 'orgplus', period: 'half', seats: 12 }, m.accessToken)).json();
      expect((await get(a, `/billing/payments/${half.id}`, m.accessToken)).json()).toMatchObject({ amount: 11_760_000, seats: 12, period: 'half' });
      await a.close();
    });

    it('pauses staff access without deleting members when the paid office falls back to free', async () => {
      const a = billApp();
      const manager = await signUp(a, freshPhone());
      const phone = freshPhone();
      await post(a, '/team/invites', { phone, name: 'سارا', role: 'agent' }, manager.accessToken);
      await post(a, '/auth/otp', { phone });
      const verify = (await post(a, '/auth/verify', { phone, code: codes.get(phone)!, deviceName: 'گوشی' })).json();
      const agent = (await post(a, '/auth/join', { signupToken: verify.signupToken, name: 'سارا', password: 'agent-1404', deviceName: 'گوشی' })).json();
      expect((await get(a, '/team', agent.accessToken)).statusCode).toBe(200);
      await withOffice(owner, manager.office.id, db => db.query("update offices set trial = false, expires_at = now() - interval '1 day' where id = $1", [manager.office.id]));
      expect((await get(a, '/team', agent.accessToken)).statusCode).toBe(401);
      expect((await post(a, '/auth/refresh', { refreshToken: agent.refreshToken })).statusCode).toBe(401);
      expect((await post(a, '/auth/login', { phone, password: 'agent-1404', deviceName: 'گوشی' })).json().error).toBe('upgrade_required');
      expect((await get(a, '/team', manager.accessToken)).json().members).toHaveLength(2);
      await withOffice(owner, manager.office.id, db => db.query("update offices set expires_at = now() + interval '1 day' where id = $1", [manager.office.id]));
      expect((await post(a, '/auth/login', { phone, password: 'agent-1404', deviceName: 'گوشی' })).statusCode).toBe(200);
      await a.close();
    });

    it('uses the paid Plus limit for the whole office and keeps Pro tools locked', async () => {
      const a = billApp();
      const s = await signUp(a, freshPhone());
      const token = s.accessToken;
      await withOffice(owner, s.office.id, db => db.query("update offices set plan = 'officeplus', trial = false where id = $1", [s.office.id]));
      const hlc = Date.now().toString(36).padStart(10, '0') + '-00000-dev';
      const push = (start: number, n: number) => post(a, '/sync/push', { changes: Array.from({ length: n }, (_, i) => ({
        seq: i + start, kind: 'listing', id: 'l' + (i + start), fields: { neighborhood: 'ونک', deleted: i === 0 }, hlc,
      })) }, token);
      for (let i = 1; i < 201; i += 50) expect((await push(i, 50)).statusCode).toBe(200);
      expect((await push(201, 1)).json()).toEqual({ error: 'file_limit', limit: 200 });
      const lic = decodeLicense((await get(a, '/billing', token)).json().license)!.payload;
      expect(licenseInfo(lic, Date.now())).toMatchObject({ fileLimit: 200, used: { files: 200 }, readOnly: false });
      expect((await post(a, '/sync/push', { changes: [{ seq: 202, kind: 'todo', id: 't1', fields: { title: 'کار' }, hlc }] }, token)).json()).toEqual({ error: 'upgrade_required' });
      await a.close();
    });

    it('serializes the last free slot and counts archived listings across expiry', async () => {
      const a = billApp();
      const s = await signUp(a, freshPhone());
      const push = (...ids: number[]) => post(a, '/sync/push', { changes: ids.map(i => ({
        seq: i, kind: 'listing', id: 'l' + i, fields: { neighborhood: 'ونک', deleted: i === 1 },
        hlc: Date.now().toString(36).padStart(10, '0') + '-00000-dev',
      })) }, s.accessToken);
      expect((await push(...Array.from({ length: 14 }, (_, i) => i + 1))).statusCode).toBe(200);
      await withOffice(owner, s.office.id, db => db.query("update offices set trial = false, expires_at = now() - interval '1 day' where id = $1", [s.office.id]));
      const free = (await get(a, '/billing', s.accessToken)).json();
      expect(free).toMatchObject({ plan: 'free', trial: false, seats: 1 });
      expect(decodeLicense(free.license)!.payload.used?.files).toBe(14);
      expect((await post(a, '/team/invites', { phone: freshPhone(), name: 'سارا', role: 'agent' }, s.accessToken)).statusCode).toBeGreaterThanOrEqual(400);
      expect((await post(a, '/billing/checkout', { plan: 'free', period: 'month' }, s.accessToken)).json().error).toBe('not_for_sale');
      expect((await push(15, 16)).json().error).toBe('file_limit');
      const attempts = await Promise.all([push(15), push(16)]);
      expect(attempts.map(r => r.statusCode).sort()).toEqual([200, 402]);
      expect((await push(17)).json().error).toBe('upgrade_required');
      expect((await push(2)).statusCode).toBe(402);
      await a.close();
    });

    it('keeps a fully used office readable until upgrade', async () => {
      const a = billApp();
      const s = await signUp(a, freshPhone());
      const hlc = `${Date.now().toString(36).padStart(10, '0')}-00000-dev`;
      const push = (seq: number) => post(a, '/sync/push', { changes: [{ seq, kind: 'todo', id: `t${seq}`, fields: { title: 'کار' }, hlc }] }, s.accessToken);
      expect((await push(1)).statusCode).toBe(200);
      const changes = Array.from({ length: 16 }, (_, i) => ({ seq: i + 2, kind: 'listing', id: 'f' + i, fields: { neighborhood: 'ونک' }, hlc }));
      expect((await post(a, '/sync/push', { changes }, s.accessToken)).statusCode).toBe(200);
      await withOffice(app, s.office.id, db => db.query('insert into office_feature_usage(saved_voice, saved_links) values (5,10)'));

      await withOffice(owner, s.office.id, (db) => db.query("update offices set expires_at = now() - interval '1 day' where id = $1", [s.office.id]));
      expect((await post(a, '/sync/push', { changes }, s.accessToken)).statusCode).toBe(200);
      expect((await push(2)).statusCode).toBe(402);
      expect((await push(2)).json().error).toBe('upgrade_required');
      expect((await post(a, '/sync/photos/p1', { mime: 'image/png', bytes: '', thumb: '' }, s.accessToken)).statusCode).toBe(402);
      expect((await post(a, '/team/invites', { phone: freshPhone(), name: 'x', role: 'agent' }, s.accessToken)).statusCode).toBe(402);
      const pulled = await get(a, '/sync/pull', s.accessToken);
      expect(pulled.statusCode).toBe(200);
      expect(pulled.json().entities).toHaveLength(17);
      const lic = decodeLicense((await post(a, '/auth/refresh', { refreshToken: s.refreshToken })).json().license)!.payload;
      expect(licenseInfo(lic, Date.now())).toMatchObject({ plan: 'free', readOnly: true, used: { files: 16, voice: 5, links: 10 } });
      expect(lic.exp * 1000).toBeLessThan(Date.now());
      // تمدید = نوشتن دوباره باز.
      const { payUrl } = (await post(a, '/billing/checkout', { plan: 'office', period: 'month' }, s.accessToken)).json();
      const u = new URL(payUrl);
      await get(a, `/billing/callback?o=${u.searchParams.get('o')}&p=${u.searchParams.get('p')}&Authority=${u.searchParams.get('Authority')}&Status=OK`);
      expect((await push(3)).statusCode).toBe(200);
      const b = (await get(a, '/billing', s.accessToken)).json();
      // تمام‌شده از امروز حساب می‌شود، نه از روز پایان.
      expect(Math.abs(Date.parse(b.expiresAt) - (Date.now() + 30 * DAY))).toBeLessThan(60_000);
      await a.close();
    });
  });

  describe('vendor panel', () => {
    const key = licenseKey(DEV_LICENSE_SEED);
    const vApp = (gateway: PaymentGateway | null = new DevGateway(), manual = false) =>
      buildApp({
        db: app,
        logLevel: 'silent',
        corsOrigins: ['https://admin.boomelk.test', 'https://app.boomelk.test', 'null'],
        auth: { pool: app, sms, jwtSecret: 's'.repeat(48) },
        billing: { licenseKey: key, gateway, manual, publicUrl: 'http://kelid.test' },
      });
    const get = (a: ReturnType<typeof newApp>, url: string, token?: string) => a.inject({ method: 'GET', url, headers: token ? { authorization: `Bearer ${token}` } : {} });

    async function newAdmin(asOwner = false) {
      const phone = freshPhone().replace(/^0912/, '0935');
      const secret = newTotpSecret();
      await withVendor(app, async (db) =>
        db.query(`insert into vendor_admins (id, phone, name, password_hash, totp_secret, created_at)
           values ($1, $2, $3, $4, $5, case when $6 then (select coalesce(min(created_at), now()) - interval '1 second' from vendor_admins) else now() end)`, [
          randomUUID(),
          phone,
          'پشتیبان بوملک',
          await hashPassword('vendor-pass-1'),
          secret,
          asOwner,
        ]),
      );
      return { phone, secret };
    }
    // آزمون‌های سه کد پیاپی نباید وسط درخواست از مرز ۳۰ ثانیه بگذرند.
    function fixedTotpStep() {
      const now = Date.now();
      const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
      onTestFinished(() => { clock.mockRestore(); });
      return totpStep(now);
    }

    // هر ورود موفق یک گام زمانی را مصرف می‌کند؛ ورود دوم در همان آزمون گام بعدی را می‌خواهد.
    async function login(a: ReturnType<typeof newApp>, admin: { phone: string; secret: string }, step = totpStep()) {
      const r = await post(a, '/admin/login', { phone: admin.phone, password: 'vendor-pass-1', code: totpAt(admin.secret, step) });
      expect(r.statusCode).toBe(200);
      return r.json().token as string;
    }

    it('migrates magazine editors without changing other grants or invalidating pending invites', async () => {
      const a = vApp();
      onTestFinished(() => a.close());
      const token = await login(a, await newAdmin(true));
      const existing = await newAdmin();
      const phone = freshPhone();
      const url = '/admin/managers';
      const invite = await post(a, url, { phone, password: 'vendor-pass-1', roles: ['tickets', 'magWriter'] }, token);
      expect(invite.statusCode).toBe(200);
      const { temporary, temporaryUntil, revision } = invite.json();
      await withVendor(app, async (db) => {
        await db.query("update vendor_admins set roles=array['offices','magEditor'] where phone=$1", [existing.phone]);
        await db.query("update vendor_enrollments set roles=array['tickets','magEditor'] where phone=$1", [phone]);
        await db.query(migrations.find(sql => sql.includes("array_replace(roles,'magEditor'"))!);
      });
      const members = (await get(a, url, token)).json().admins;
      expect(members).toContainEqual(expect.objectContaining({ phone: existing.phone, roles: ['offices', 'magWriter'] }));
      expect(members).toContainEqual(expect.objectContaining({ phone, roles: ['tickets', 'magWriter'], revision, temporaryUntil }));
      const copy = await post(a, url + '/temporary', { revision }, token);
      expect(copy.json()).toEqual({ temporary, temporaryUntil });
    });

    it('isolates magazine drafts and images, enforces editorial permissions and preserves publication time', async () => {
      const a = vApp();
      onTestFinished(() => a.close());
      const owner = await login(a, await newAdmin(true));
      const account = async (role: string) => {
        const user = await newAdmin();
        await withVendor(app, db => db.query('update vendor_admins set roles=array[$1::text] where phone=$2', [role, user.phone]));
        return login(a, user);
      };
      const writer = await account('magWriter');
      const other = await account('magWriter');
      const manager = await account('magManager');
      const staff = await account('offices');
      const url = '/admin/mag';
      const cover = 'data:image/webp;base64,' + readFileSync(new URL('../../site/public/art/city-yazd-1200.webp', import.meta.url)).toString('base64');
      const input = {
        title: 'مقاله تست', summary: 'متن خلاصه', category: 'home', slug: 'test-story', cover, coverAlt: 'یزد',
        content: { type: 'doc', content: [{ type: 'paragraph', content: [{type: 'text', text: 'بومگ', marks: [{ type: 'ink', attrs: { color: 'green' } }]}] }, {type:'image', attrs:{src:cover}}] },
        seoTitle: '', seoDescription: '', action: 'draft',
      };
      expect((await get(a, url, staff)).statusCode).toBe(403);
      expect((await post(a, url, input, staff)).statusCode).toBe(403);
      expect((await post(a, url, { ...input, cover: cover + ' ' }, writer)).json().error).toBe('bad_file');
      expect((await post(a, url, { ...input, summary: 'a'.repeat(7_000_000) }, writer)).statusCode).toBe(413);
      expect((await post(a, url, {...input, action:'publish'}, writer)).statusCode).toBe(403);
      expect((await post(a, url, {...input, action:'update'}, writer)).statusCode).toBe(400);
      const name = randomUUID();
      const video = { type: 'video', attrs: { name, title: 'فیلم', src: 'https://example.org/private' } };
      const article = { ...input, content: { type: 'doc', content: [...input.content.content, video] } };
      const form = new FormData();
      form.set('article', JSON.stringify(article));
      const sample = '0000ftypisom123456';
      form.set(name, new Blob([sample], { type: 'video/mp4' }), name);
      const req = new Response(form);
      const upload = await a.inject({
        url, method: 'POST', payload: Buffer.from(await req.arrayBuffer()),
        headers: { authorization: 'Bearer ' + writer, 'content-type': req.headers.get('content-type')! },
      });
      expect(upload.statusCode).toBe(200);
      const { id } = upload.json();
      expect(id).toBeTruthy();
      const clip = '/mag/video/' + id + '/' + name;
      const privateClip = url + '/' + id + '/videos/' + name;
      expect((await get(a, clip)).statusCode).toBe(404);
      const draftVideo = await get(a, privateClip, writer);
      expect(draftVideo.body).toBe(sample);
      expect(draftVideo.headers['cache-control']).toBe('no-store');
      expect((await get(a, privateClip, other)).statusCode).toBe(404);
      expect((await get(a, privateClip, staff)).statusCode).toBe(403);
      expect((await post(a, url, {...article,slug:'copy'}, writer)).json().error).toBe('bad_file');
      const detail = url + '/' + id;
      expect((await get(a, detail, other)).statusCode).toBe(404);
      expect((await get(a, url, other)).json()).toMatchObject({ items: [], counts: { all: 0 }, totalViews: 0 });
      const photo = (await get(a, url, writer)).json().items[0].cover;
      expect((await get(a, photo)).statusCode).toBe(404);
      const coverUrl = detail + '/cover';
      expect((await get(a, coverUrl)).statusCode).toBe(401);
      expect((await get(a, coverUrl, staff)).statusCode).toBe(403);
      expect((await get(a, coverUrl, other)).statusCode).toBe(404);
      const legacy = await get(a, coverUrl, writer);
      expect(legacy.headers['cache-control']).toBe('no-store');
      expect('data:image/webp;base64,' + legacy.rawPayload.toString('base64')).toBe(cover);
      expect((await get(a, privateClip, manager)).body).toBe(sample);
      expect((await get(a, detail, owner)).statusCode).toBe(200);
      const draft = (await get(a, detail, manager)).json();
      expect(draft.content.content[0].content[0].marks).toEqual([{ type: 'ink', attrs: { color: 'green' } }]);
      expect(draft.content.content[1].attrs.src).toEqual(cover);
      expect(draft.content.content[2].attrs).toEqual({name, title: 'فیلم', src: ''});
      expect((await post(a, url, {...draft,action:'publish'}, writer)).statusCode).toBe(403);
      expect((await post(a, url, {...draft,action:'update'}, writer)).statusCode).toBe(403);
      expect((await post(a, url, {...draft,action:'draft',authorId:randomUUID()}, other)).statusCode).toBe(404);
      expect((await post(a, url, {...draft,action:'draft',title:'اصلاح',authorId:randomUUID()}, manager)).statusCode).toBe(200);
      expect((await get(a,detail,writer)).json()).toMatchObject({title:'اصلاح',authorId:draft.authorId});
      expect((await post(a, url, {...draft,action:'draft'}, writer)).statusCode).toBe(409);
      const save = async (patch:object, token=manager) => post(a, url, {...(await get(a,detail,manager)).json(),...patch},token);
      expect((await save({action:'draft',thumbnail:'bogus'},writer)).statusCode).toBe(400);
      expect((await save({action:'draft',thumbnail:cover},writer)).json().error).toBe('too_big');
      for (const asset of ['city-yazd-480','welcome-400']) {
        const bytes = readFileSync(new URL('../../site/public/art/'+asset+'.webp',import.meta.url));
        const thumbnail = 'data:image/webp;base64,'+bytes.toString('base64');
        expect((await save({action:'draft',title:'نوشته خودم',thumbnail},writer)).statusCode).toBe(200);
        expect((await get(a,coverUrl,manager)).rawPayload.toString('base64')).toBe(bytes.toString('base64'));
        expect((await get(a,coverUrl,other)).statusCode).toBe(404);
        expect((await get(a,detail,manager)).json().cover).toBe(cover);
      }
      const schedule = new Date(Date.now()+900000).toISOString();
      expect((await save({action:'schedule',schedule},writer)).statusCode).toBe(403);
      expect((await save({action:'schedule',schedule})).statusCode).toBe(200);
      expect((await save({action:'update',schedule:null,title:'پیش از انتشار'},writer)).statusCode).toBe(200);
      expect((await get(a,detail,writer)).json()).toMatchObject({title:'پیش از انتشار',publishAt:schedule});
      expect((await get(a, photo)).statusCode).toBe(404);
      expect((await save({action:'draft'},writer)).statusCode).toBe(403);
      expect((await save({action:'publish'})).statusCode).toBe(200);
      const live = (await get(a, detail, manager)).json();
      expect(live.publishAt).toBeTruthy();
      expect((await get(a,detail,other)).statusCode).toBe(404);
      expect((await get(a,coverUrl,other)).statusCode).toBe(404);
      expect((await save({action:'update'},other)).statusCode).toBe(404);
      expect((await save({action:'update',slug:'changed',rename:true},writer)).statusCode).toBe(403);
      expect((await save({action:'update',title:'ویرایش من',authorId:randomUUID(),publishAt:null},writer)).statusCode).toBe(200);
      expect((await get(a,detail,manager)).json()).toMatchObject({title:'ویرایش من',authorId:draft.authorId,publishAt:live.publishAt});
      const publicPhoto = await get(a,photo);
      expect(publicPhoto.statusCode).toBe(200);
      expect(publicPhoto.headers['x-content-type-options']).toBe('nosniff');
      expect(publicPhoto.headers['cache-control']).toContain('must-revalidate');
      const part = await a.inject({ url: clip, headers: {range:'bytes=4-7'} });
      expect(part.statusCode).toBe(206);
      expect(part.headers['content-range']).toBe('bytes 4-7/' + sample.length);
      expect(part.body).toBe('ftyp');
      expect((await a.inject({url:clip, headers:{range:'bytes=999-'}})).statusCode).toBe(416);
      expect((await a.inject({url:clip, headers:{range:'bytes=-2'}})).body).toBe('56');
      expect((await save({action:'publish',slug:'renamed'})).statusCode).toBe(409);
      expect((await save({action:'publish',slug:'renamed',rename:true},writer)).statusCode).toBe(403);
      expect((await save({action:'publish',slug:'renamed',rename:true})).statusCode).toBe(200);
      expect((await save({action:'publish',slug:'latest',rename:true})).statusCode).toBe(200);
      for (const old of ['test-story','renamed']) {
        const redirect = await get(a,'/mag/'+old+'/');
        expect(redirect.statusCode).toBe(301);
        expect(redirect.headers.location).toBe('/mag/latest/');
        expect((await post(a,url,{...input,slug:old},writer)).json().error).toBe('duplicate_slug');
      }
      expect((await save({action:'publish',summary:'خلاصه جدید'})).statusCode).toBe(200);
      expect((await get(a,detail,manager)).json().publishAt).toBe(live.publishAt);
      expect((await get(a, clip)).body).toBe(sample);
      expect((await save({action:'draft'})).statusCode).toBe(200);
      expect((await get(a, clip)).statusCode).toBe(404);
      expect((await save({action:'draft',content:input.content})).statusCode).toBe(200);
      expect((await get(a, privateClip, manager)).statusCode).toBe(404);
      expect((await get(a,photo)).statusCode).toBe(404);
      const byManager = await post(a,url,{...input,slug:'by-manager',authorId:draft.authorId},manager);
      expect(byManager.statusCode).toBe(200);
      expect((await get(a,url+'/'+byManager.json().id,writer)).statusCode).toBe(404);
      expect((await get(a,url,writer)).json().items.map((row:{id:string})=>row.id)).toEqual([id]);
      expect((await get(a,url,manager)).json().items).toHaveLength(2);
      const preview = await post(a,url,{...input,slug:'',title:'راهنمای خرید خانه در تهران'},writer);
      expect(preview.statusCode).toBe(200);
      expect((await get(a,url+'/'+preview.json().id,writer)).json().slug).toBe('راهنمای-خرید-خانه-تهران');

      // The most viewed article must move from the last page to the first, even with a search and status filter.
      const who = (await get(a, url+'/'+byManager.json().id, manager)).json().authorId;
      await withVendor(app, db => db.query(
        `insert into mag_posts (id, author_id, slug, title, category, summary, cover, cover_alt, content, seo_title, seo_description, minutes, publish_at, views)
         select gen_random_uuid(), $1, 'page-'||i, 'تست ملک ۱۲ '||i, 'agents', '', '', '', '{}', '', '', 1, now()-i*interval '1 day', i
         from generate_series(1,12) i`, [who]));
      const page = async (params:string, token=manager) => (await get(a,url+'?'+params,token)).json();
      const query = 'status=live&q='+encodeURIComponent('ملك 12');
      const first = await page(query);
      expect(first).toMatchObject({page:1, counts:{all:12,live:12,draft:0,scheduled:0}});
      expect(first.items).toHaveLength(10);
      expect(first.items[0].slug).toBe('page-1');
      const last = await page(query+'&page=2');
      expect(last.items.map((p:{slug:string})=>p.slug)).toEqual(['page-11','page-12']);
      expect((await page(query+'&page=99')).page).toBe(2);
      expect((await page(query+'&sort=oldest')).items[0].slug).toBe('page-12');
      expect((await page(query+'&sort=views')).items[0].views).toBe(12);
      expect(await page(query,writer)).toMatchObject({items:[],counts:{all:0}});
      expect((await page('q='+encodeURIComponent('آموزش مشاوران'))).counts.all).toBe(12);
      expect((await page('q=%25')).items).toEqual([]);
      for (const invalid of ['page=-1','page=0','sort=oops','status=wrong']) {
        expect((await get(a,url+'?'+invalid,manager)).statusCode).toBe(400);
      }
    });

    it('lets the daily writer reserve only one Tehran slot and enforces account revocation', async () => {
      const admin = await newAdmin();
      const setRole = (role: string) => withVendor(app, db =>
        db.query('update vendor_admins set roles=array[$1::text] where phone=$2 returning id', [role, admin.phone]));
      const id = (await setRole('magManager')).rows[0].id;
      const token = randomUUID();
      vi.stubEnv('BOOMAG_DAILY_AUTHOR', id);
      vi.stubEnv('BOOMAG_DAILY_SHA256', sha256(token).toString('hex'));
      const a = vApp();
      onTestFinished(async () => { vi.unstubAllEnvs(); await a.close(); });
      const path = '/admin/mag/daily';
      const check = { check: true };
      expect((await post(a, path, check)).statusCode).toBe(401);
      expect((await post(a, path, check, randomUUID())).statusCode).toBe(401);
      expect((await get(a, '/admin/mag', token)).statusCode).toBe(401);
      const status = await post(a, path, check, token);
      expect(status.statusCode).toBe(200);
      const { day, at, occupied } = status.json();
      expect(occupied).toBe(false);
      const local = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' });
      expect(local.format(new Date(at))).toBe('09:00');
      const article = {
        title: 'نمونه', summary: 'خلاصه', category: 'home', slug: 'scheduled-test', coverAlt: 'یزد',
        cover: 'data:image/webp;base64,' + readFileSync(new URL('../../site/public/art/city-yazd-1200.webp', import.meta.url)).toString('base64'),
        content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'نمونه' }] }] },
        seoTitle: 'عنوان', seoDescription: 'توضیح', action: 'schedule',
      };
      expect((await post(a, path, { day, article: { ...article, id: randomUUID() } }, token)).statusCode).toBe(400);
      expect((await post(a, path, { day: '2000-01-01', article }, token)).statusCode).toBe(409);
      const results = await Promise.all(['one','two'].map(slug => post(a, path, { day, article: { ...article, slug } }, token)));
      expect(results.map(r => r.statusCode).sort()).toEqual([200,409]);
      expect((await post(a, path, check, token)).json()).toEqual({ day, at, occupied: true });
      const posts = await withVendor(app, db => db.query('select publish_at, slug, cover from mag_posts where author_id=$1', [id]));
      expect(posts.rows).toHaveLength(1);
      expect(posts.rows[0].publish_at.toISOString()).toBe(at);
      // The server-only CI job has no generated site HTML. Check the public
      // media and view routes, which enforce publication without a page template.
      expect((await get(a, posts.rows[0].cover)).statusCode).toBe(404);
      expect((await post(a, '/mag/' + posts.rows[0].slug + '/view', {})).statusCode).toBe(204);
      const views = await withVendor(app, db => db.query('select views from mag_posts where author_id=$1', [id]));
      expect(Number(views.rows[0].views)).toBe(0);
      await setRole('magWriter');
      expect((await post(a, path, check, token)).statusCode).toBe(403);
    });

    it('streams only public magazine revisions across workers, including scheduled publication and withdrawal', async () => {
      const editor = vApp();
      const publicApp = vApp();
      const controller = new AbortController();
      onTestFinished(async () => {
        controller.abort();
        await Promise.all([publicApp.close(), editor.close()]);
      });
      const token = await login(editor, await newAdmin(true));
      const base = await publicApp.listen({ port: 0, host: '127.0.0.1' });
      const response = await fetch(base + '/mag/_live', { signal: controller.signal });
      expect(response.headers.get('content-type')).toMatch(/^text\/event-stream/);
      const versions: string[] = [];
      const stream = response.body!.getReader();
      const decoder = new TextDecoder();
      void (async () => {
        let buffer = '';
        while (!controller.signal.aborted) {
          const { value, done } = await stream.read();
          if (done) break;
          buffer += decoder.decode(value);
          const events = buffer.split('\n\n');
          buffer = events.pop()!;
          for (const event of events) if (event.startsWith('data: ')) versions.push(event.slice(6));
        }
      })().catch((err) => { if (!controller.signal.aborted) throw err; });
      const waitFor = (count: number) => expect.poll(() => versions.length, { timeout: 3000, interval: 20 }).toBe(count);
      await waitFor(1);
      const url = '/admin/mag';
      const input = {
        title: 'مقاله زمان‌بندی شده', slug: 'scheduled-test', summary: 'خلاصه', category: 'home', coverAlt: '',
        cover: 'data:image/webp;base64,' + readFileSync(new URL('../../site/public/art/city-yazd-480.webp', import.meta.url)).toString('base64'),
        content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'متن خصوصی' }] }] },
        seoTitle: '', seoDescription: '', action: 'draft',
      };
      const draft = await post(editor, url, input, token);
      expect(draft.statusCode).toBe(200);
      const id = draft.json().id;
      const save = async (action: string, schedule?: string) => {
        const { revision } = (await get(editor, url + '/' + id, token)).json();
        expect((await post(editor, url, { ...input, action, schedule, id, revision }, token)).statusCode).toBe(200);
      };
      const when = Date.now() + 700;
      await save('schedule', new Date(when).toISOString());
      await waitFor(2);
      expect(Date.now()).toBeGreaterThanOrEqual(when);
      await save('update');
      await waitFor(3);
      await save('draft');
      await waitFor(4);
      expect(versions[3]).toBe(versions[0]);
      await save('publish');
      await waitFor(5);
      expect(new Set(versions).size).toBe(4);
      for (const version of versions) expect(version).toMatch(/^[0-9a-f]{32}$/);
    });

    it('requires the original owner, one temporary login and a personal factor before granting vendor access', async () => {
      const a = vApp();
      const first = await newAdmin(true);
      const other = await newAdmin();
      const step = totpStep();
      const ownerToken = await login(a, first, step);
      const staffToken = await login(a, other);
      const phone = freshPhone();
      const input = { phone, password: 'vendor-pass-1', roles: ['tickets'] };
      const path = '/admin/managers';
      const begin = '/admin/first-login';
      const complete = begin + '/complete';
      expect((await get(a, path)).statusCode).toBe(401);
      expect((await get(a, path, staffToken)).statusCode).toBe(403);
      expect((await post(a, path, input, staffToken)).statusCode).toBe(403);
      expect((await post(a, path, input)).statusCode).toBe(401);
      expect((await post(a, path, { phone }, ownerToken)).statusCode).toBe(400);
      expect((await post(a, '/admin/login', { phone: first.phone, password: input.password })).statusCode).toBe(400);
      expect((await post(a, path, { ...input, password: 'incorrect' }, ownerToken)).statusCode).toBe(403);
      const issued = await post(a, path, input, ownerToken);
      expect(issued.statusCode).toBe(200);
      expect(issued.headers['cache-control']).toBe('no-store');
      const temporary = issued.json().temporary;
      expect(temporary).toMatch(/^[a-zA-Z0-9_-]{16}$/);
      const read = path + '/temporary';
      const ref = { revision: issued.json().revision };
      const ttl = Date.parse(issued.json().temporaryUntil) - Date.now();
      expect(ttl).toBeGreaterThan(86_390_000);
      expect(ttl).toBeLessThanOrEqual(86_401_000);
      expect((await post(a, read, ref)).statusCode).toBe(401);
      expect((await post(a, read, ref, staffToken)).statusCode).toBe(403);
      const again = await post(a, read, ref, ownerToken);
      expect(again.statusCode).toBe(200);
      expect(again.headers['cache-control']).toBe('no-store');
      expect(again.json()).toEqual({ temporary, temporaryUntil: issued.json().temporaryUntil });
      const lastStep = await withVendor(app, (db) => db.query('select totp_last_step from vendor_admins where phone=$1', [first.phone]));
      expect(Number(lastStep.rows[0].totp_last_step)).toBe(step);
      expect((await post(a, '/admin/login', { phone: first.phone, password: input.password, code: totpAt(first.secret, step) })).statusCode).toBe(401);
      expect((await post(a, path, { ...input, phone: other.phone }, ownerToken)).statusCode).toBe(409);
      const pending = await get(a, path, ownerToken);
      expect(pending.json().admins).toContainEqual(expect.objectContaining({ phone, name: 'عضو بوملک', pending: true, roles: input.roles }));
      expect(pending.body).not.toContain(temporary);
      expect((await post(a, '/admin/login', { phone, password: temporary, code: '123456' })).statusCode).toBe(401);
      expect((await post(a, begin, { phone, password: 'wrong' })).statusCode).toBe(401);
      const old = await post(a, begin, { phone, password: temporary });
      expect(old.statusCode).toBe(200);
      expect((await post(a, read, ref, ownerToken)).statusCode).toBe(409);
      const duringSetup = (await get(a, path, ownerToken)).json().admins;
      expect(duringSetup).toContainEqual(expect.objectContaining({ phone, settingUp: true, temporaryUntil: null }));
      const renew = await post(a, path + '/update', { ...input, name: 'مدیر جدید', revision: issued.json().revision }, ownerToken);
      expect(renew.statusCode).toBe(200);
      expect(renew.json().temporary).not.toBe(temporary);
      expect((await post(a, read, ref, ownerToken)).statusCode).toBe(409);
      const expired = { ticket: old.json().ticket, password: 'private-test-223', code: totpAt(old.json().secret, totpStep()) };
      expect((await post(a, complete, expired)).json().error).toBe('expired');
      expect((await post(a, begin, { phone, password: temporary })).statusCode).toBe(401);
      const auth = { phone, password: renew.json().temporary };
      const started = await Promise.all([post(a, begin, auth), post(a, begin, auth)]);
      expect(started.map((v) => v.statusCode).sort()).toEqual([200, 401]);
      const setup = started.find((v) => v.statusCode === 200)!;
      expect(setup.headers['cache-control']).toBe('no-store');
      const { secret, ticket } = setup.json();
      expect(secret).toMatch(/^[A-Z2-7]{32}$/);
      expect(setup.json()).not.toHaveProperty('token');
      expect((await get(a, '/admin/me', ticket)).statusCode).toBe(401);
      const current = totpStep();
      const credentials = { ticket, password: 'private-test-223', code: totpAt(secret, current) };
      await withVendor(app, (db) => db.query('update vendor_admins set disabled_at = now() where phone = $1', [first.phone]));
      expect((await post(a, complete, credentials)).statusCode).toBe(400);
      expect((await get(a, path, staffToken)).statusCode).toBe(403);
      await withVendor(app, (db) => db.query('update vendor_admins set disabled_at = null where phone = $1', [first.phone]));
      expect((await post(a, complete, { ...credentials, code: 'abcdef' })).json().error).toBe('bad_code');
      expect((await post(a, complete, { ...credentials, password: auth.password })).json().error).toBe('same_password');
      const attempts = await Promise.all([post(a, complete, credentials), post(a, complete, credentials)]);
      expect(attempts.map((v) => v.statusCode).sort()).toEqual([200, 400]);
      const active = attempts.find((v) => v.statusCode === 200)!.json();
      expect(active.admin.canInvite).toBe(false);
      expect(active.admin.roles).toEqual(['tickets']);
      expect((await get(a, '/admin/tickets', active.token)).statusCode).toBe(200);
      expect((await get(a, '/admin/stats', active.token)).json()).toEqual({ openTickets: expect.any(Number) });
      for (const section of ['offices', 'payments', 'catalog', 'plan-names', 'feedback', 'errors', 'managers']) {
        expect((await get(a, '/admin/' + section, active.token)).statusCode).toBe(403);
      }
      expect((await post(a, '/admin/offices/' + randomUUID() + '/resume', {}, active.token)).statusCode).toBe(403);
      expect((await get(a, '/admin/me', active.token)).statusCode).toBe(200);
      expect((await post(a, path, input, active.token)).statusCode).toBe(403);
      expect((await post(a, begin, auth)).statusCode).toBe(401);
      const loginInput = { phone, password: credentials.password, code: credentials.code };
      expect((await post(a, '/admin/login', loginInput)).statusCode).toBe(401);
      expect((await post(a, '/admin/login', { ...loginInput, code: totpAt(secret, current + 1) })).statusCode).toBe(200);
      const managers = await get(a, path, ownerToken);
      expect(managers.json().admins).toContainEqual(expect.objectContaining({ name: 'مدیر جدید', phone, pending: false, roles: input.roles }));
      expect(managers.body).not.toContain(secret);
      expect(managers.body).not.toContain('password');
      await withVendor(app, (db) => db.query("update vendor_admins set locked_until=now() + interval '1 minute' where phone=$1", [first.phone]));
      expect((await post(a, path, { ...input, phone: freshPhone() }, ownerToken)).statusCode).toBe(429);
      await withVendor(app, (db) => db.query('update vendor_admins set locked_until=null where phone=$1', [first.phone]));
      await a.close();
    }, 15_000);

    it('limits managers to assigned sections, reserves removal for the owner and invalidates stale sessions', async () => {
      const a = vApp();
      const owner = await newAdmin(true);
      const member = await newAdmin();
      const general = await newAdmin();
      const token = await login(a, owner);
      const step = fixedTotpStep();
      const old = await login(a, member, step - 1);
      const password = 'vendor-pass-1';
      const path = '/admin/managers';
      const directory = await get(a, path, token);
      expect(directory.statusCode).toBe(200);
      const list = directory.json().admins as { phone: string; revision: string }[];
      const of = (phone: string) => ({ revision: list.find(m => m.phone === phone)!.revision, password });
      const fields = { ...of(member.phone), name: 'تیم دفترها', phone: member.phone, roles: ['offices', 'beta'] };
      for (const roles of [[], ['owner'], ['all', 'plans'], ['tickets', 'tickets']]) {
        expect((await post(a, path, { phone: freshPhone(), password, roles }, token)).statusCode).toBe(400);
      }
      expect((await post(a, path + '/remove', of(owner.phone), token)).statusCode).toBe(403);
      expect((await post(a, path + '/update', { ...fields, ...of(owner.phone) }, token)).statusCode).toBe(403);
      expect((await post(a, path + '/update', { ...fields, phone: owner.phone }, token)).statusCode).toBe(409);
      const scoped = await post(a, path + '/update', fields, token);
      expect(scoped.statusCode).toBe(200);
      expect((await post(a, path + '/update', fields, token)).statusCode).toBe(409);
      expect((await get(a, '/admin/me', old)).statusCode).toBe(401);
      const current = await login(a, member, step);
      for (const section of ['offices', 'feedback', 'errors', 'plan-names']) {
        expect((await get(a, '/admin/' + section, current)).statusCode).toBe(200);
      }
      const limitedStats = (await get(a, '/admin/stats', current)).json();
      expect(limitedStats).not.toHaveProperty('revenueTotal');
      expect(limitedStats).not.toHaveProperty('revenueDays');
      expect((await get(a, '/admin/plan-names', current)).json()).not.toHaveProperty('codeDiscounts');
      expect((await get(a, '/admin/payments', current)).statusCode).toBe(403);
      const { office } = await signUp(a, freshPhone());
      const offices = await get(a, '/admin/offices', current);
      expect(offices.body).not.toContain('paidTotal');
      const detail = await get(a, '/admin/offices/' + office.id, current);
      expect(detail.statusCode).toBe(200);
      expect(detail.json().payments).toEqual([]);
      expect(detail.json().office).not.toHaveProperty('paidTotal');
      const promoted = await post(a, path + '/update', { ...of(general.phone), name: 'مدیر کل', phone: general.phone, roles: ['all'] }, token);
      expect(promoted.statusCode).toBe(200);
      const full = await login(a, general);
      for (const section of ['offices', 'payments', 'tickets', 'catalog', 'feedback', 'errors', 'managers']) {
        expect((await get(a, '/admin/' + section, full)).statusCode).toBe(200);
      }
      const target = { revision: scoped.json().revision, password };
      expect((await post(a, path + '/remove', target, full)).statusCode).toBe(403);
      expect((await post(a, path + '/update', { ...fields, ...target, phone: freshPhone() }, full)).statusCode).toBe(403);
      expect((await post(a, path + '/update', { ...fields, ...of(owner.phone) }, full)).statusCode).toBe(403);
      const phone = freshPhone();
      const created = await post(a, path, { phone, password, roles: ['payments'] }, full);
      expect(created.statusCode).toBe(200);
      const reveal = path + '/temporary';
      const ref = { revision: created.json().revision };
      for (const reader of [token, full]) {
        expect((await post(a, reveal, ref, reader)).json().temporary).toBe(created.json().temporary);
      }
      expect((await post(a, reveal, { revision: scoped.json().revision }, token)).statusCode).toBe(409);
      const separate = await post(a, path, { phone: freshPhone(), password, roles: ['offices'] }, token);
      const separateRef = { revision: separate.json().revision };
      expect((await post(a, reveal, separateRef, full)).statusCode).toBe(409);
      const started = await post(a, '/admin/first-login', { phone, password: created.json().temporary });
      expect(started.statusCode).toBe(200);
      const cancel = await post(a, path + '/remove', { revision: created.json().revision, password }, token);
      expect(cancel.statusCode).toBe(200);
      expect((await post(a, reveal, { revision: cancel.json().revision }, token)).statusCode).toBe(409);
      const finish = { ticket: started.json().ticket, password: 'personal-test-223', code: totpAt(started.json().secret, totpStep()) };
      expect((await post(a, '/admin/first-login/complete', finish)).json().error).toBe('expired');
      expect((await post(a, path + '/restore', {revision: cancel.json().revision, password}, token)).json().temporary).toBeTruthy();
      const removed = await post(a, path + '/remove', target, token);
      expect(removed.statusCode).toBe(200);
      expect((await get(a, '/admin/me', current)).statusCode).toBe(401);
      const restore = { revision: removed.json().revision, password };
      expect((await post(a, path + '/restore', restore, full)).statusCode).toBe(403);
      expect((await post(a, path + '/restore', restore, token)).statusCode).toBe(200);
      expect((await get(a, '/admin/me', current)).statusCode).toBe(401);
      const restored = await login(a, member, step + 1);
      expect((await get(a, '/admin/me', restored)).json().admin.roles).toEqual(fields.roles);
      await a.close();
    }, 20_000);

    it('only returns a current unused temporary password and never extends its lifetime', async () => {
      const a = vApp();
      const owner = await newAdmin(true);
      const token = await login(a, owner);
      const phone = freshPhone();
      const path = '/admin/managers';
      const issue = await post(a, path, { phone, password: 'vendor-pass-1', roles: ['plans'] }, token);
      const ref = { revision: issue.json().revision };
      const read = () => post(a, path + '/temporary', ref, token);
      const update = (sql: string) => withVendor(app, (db) => db.query(`update vendor_enrollments set ${sql} where phone=$1`, [phone]));
      await update("expires_at=now() + interval '45 minutes'");
      const remaining = await read();
      expect(remaining.json().temporary).toBe(issue.json().temporary);
      expect(Date.parse(remaining.json().temporaryUntil) - Date.now()).toBeLessThan(46 * 60_000);
      await update('attempts=5');
      expect((await read()).statusCode).toBe(409);
      await update("attempts=0, expires_at=now() - interval '1 second'");
      expect((await read()).statusCode).toBe(409);
      const legacyHash = await hashPassword('previous-issuance-223');
      await withVendor(app, (db) => db.query(
        "update vendor_enrollments set expires_at=now()+interval '1 hour',temporary_hash=$2 where phone=$1",
        [phone, legacyHash],
      ));
      expect((await read()).statusCode).toBe(409);
      await a.close();
    });

    it('rejects expired and exhausted temporary credentials and keeps pending records away from offices', async () => {
      const a = vApp();
      const phone = freshPhone();
      await newAdmin();
      const password = 'temporary-test-223';
      const hash = await hashPassword(password);
      await withVendor(app, (db) => db.query(
        `insert into vendor_enrollments (phone, name, issuer, temporary_hash, expires_at)
         select $1, 'مدیر', id, $2, now() - interval '1 minute' from vendor_admins order by created_at, id limit 1`,
        [phone, hash],
      ));
      const hidden = await withOffice(app, randomUUID(), (db) => db.query('select phone from vendor_enrollments'));
      expect(hidden.rowCount).toBe(0);
      const start = '/admin/first-login';
      expect((await post(a, start, { phone, password })).statusCode).toBe(401);
      await withVendor(app, (db) => db.query("update vendor_enrollments set expires_at=now() + interval '15 minutes' where phone=$1", [phone]));
      for (let i = 0; i < 5; i++) expect((await post(a, start, { phone, password: 'wrong' })).statusCode).toBe(401);
      expect((await post(a, start, { phone, password })).statusCode).toBe(401);
      await a.close();
    });

    it('checks the current vendor password and revokes all old sessions after password and factor replacement', async () => {
      const a = vApp();
      const admin = await newAdmin();
      const step = fixedTotpStep();
      const token = await login(a, admin, step - 1);
      const password = 'replacement-223';
      const path = '/admin/password';
      expect((await post(a, path, { current: 'wrong', password }, token)).json().error).toBe('wrong');
      expect((await post(a, path, { current: 'vendor-pass-1', password: 'vendor-pass-1' }, token)).json().error).toBe('same_password');
      expect((await post(a, path, { current: 'vendor-pass-1', password }, token)).statusCode).toBe(204);
      expect((await get(a, '/admin/me', token)).statusCode).toBe(401);
      const input = { phone: admin.phone, password, code: totpAt(admin.secret, step) };
      expect((await post(a, '/admin/login', { ...input, password: 'vendor-pass-1' })).statusCode).toBe(401);
      const next = (await post(a, '/admin/login', input)).json().token;
      expect((await post(a, '/admin/factor/setup', { password, code: input.code }, next)).statusCode).toBe(403);
      const setup = await post(a, '/admin/factor/setup', { password, code: totpAt(admin.secret, step + 1) }, next);
      const { secret, ticket } = setup.json();
      expect(secret).not.toBe(admin.secret);
      const confirm = '/admin/factor/confirm';
      const other = await login(a, await newAdmin());
      const proof = { ticket, code: totpAt(secret, step) };
      expect((await post(a, confirm, proof, other)).statusCode).toBe(400);
      expect((await post(a, confirm, { ticket, code: 'abcdef' }, next)).json().error).toBe('bad_code');
      expect((await post(a, confirm, proof, next)).statusCode).toBe(204);
      expect((await get(a, '/admin/me', next)).statusCode).toBe(401);
      expect((await get(a, '/admin/me', other)).statusCode).toBe(200);
      expect((await post(a, '/admin/login', { ...input, code: proof.code })).statusCode).toBe(401);
      expect((await post(a, '/admin/login', { ...input, code: totpAt(secret, step + 1) })).statusCode).toBe(200);
      await a.close();
    }, 15_000);

    it('keeps vendor tables away from offices and office data away from the vendor', async () => {
      const a = vApp();
      const s = await signUp(a, freshPhone());
      const hlc = `${Date.now().toString(36).padStart(10, '0')}-00000-dev`;
      await post(a, '/sync/push', { changes: [{ seq: 1, kind: 'todo', id: 't1', fields: { title: 'کار' }, hlc }] }, s.accessToken);
      await newAdmin();
      const asOffice = await withOffice(app, s.office.id, async (db) => ({
        admins: (await db.query('select * from vendor_admins')).rowCount,
        notes: (await db.query('select * from vendor_notes')).rowCount,
        offices: (await db.query('select id from offices')).rowCount,
      }));
      expect(asOffice).toEqual({ admins: 0, notes: 0, offices: 1 });
      const asVendor = await withVendor(app, async (db) => ({
        offices: (await db.query('select id from offices')).rowCount!,
        entities: (await db.query('select * from entities')).rowCount,
      }));
      expect(asVendor.offices).toBeGreaterThan(1);
      expect(asVendor.entities).toBe(0);
      // بیرون از withVendor پرچم نمی‌ماند.
      expect((await app.query('select id from offices')).rowCount).toBe(0);
      await a.close();
    });

    it('logs in with password and a one-time code, never reusing a code, and locks after five misses', async () => {
      const a = vApp();
      const admin = await newAdmin();
      const code = totpAt(admin.secret, totpStep());
      expect((await post(a, '/admin/login', { phone: admin.phone, password: 'wrong-pass', code })).statusCode).toBe(401);
      expect((await post(a, '/admin/login', { phone: admin.phone, password: 'vendor-pass-1', code: '000000' })).statusCode).toBe(401);
      const ok = await post(a, '/admin/login', { phone: admin.phone, password: 'vendor-pass-1', code });
      expect(ok.statusCode).toBe(200);
      const token = ok.json().token;
      expect((await get(a, '/admin/me', token)).json().admin).toMatchObject({ phone: admin.phone, name: 'پشتیبان بوملک' });
      // همان کد دوباره پذیرفته نمی‌شود.
      expect((await post(a, '/admin/login', { phone: admin.phone, password: 'vendor-pass-1', code })).statusCode).toBe(401);

      // توکن دفتر در پنل و توکن پنل در برنامهٔ دفتر کار نمی‌کند.
      const s = await signUp(a, freshPhone());
      expect((await get(a, '/admin/offices', s.accessToken)).statusCode).toBe(401);
      expect((await get(a, '/billing', token)).statusCode).toBe(401);
      expect((await get(a, '/admin/offices')).statusCode).toBe(401);

      // کد تکراری بالا یک خطا بود؛ چهار خطای دیگر = پنج و قفل.
      for (let i = 0; i < 4; i++) await post(a, '/admin/login', { phone: admin.phone, password: 'nope-nope', code: '123456' });
      const locked = await post(a, '/admin/login', { phone: admin.phone, password: 'vendor-pass-1', code: totpAt(admin.secret, totpStep() + 1) });
      expect(locked.statusCode).toBe(429);
      expect(locked.json().error).toBe('locked');

      // حساب غیرفعال همان لحظه بیرون می‌افتد.
      await withVendor(app, (db) => db.query('update vendor_admins set disabled_at = now() where phone = $1', [admin.phone]));
      expect((await get(a, '/admin/me', token)).statusCode).toBe(401);
      await a.close();
    });

    it('binds a trusted admin device to a secure cookie, origin, account version and absolute expiry', async () => {
      const a = vApp();
      const origin = 'https://admin.boomelk.test';
      const untrusted = 'https://app.boomelk.test';
      const admin = await newAdmin();
      const payload = { phone: admin.phone, password: 'vendor-pass-1', code: totpAt(admin.secret, totpStep()), remember: true };
      const url = '/admin/login';
      for (const other of [untrusted, 'null', 'https://admin.other.test']) {
        const denied = await a.inject({ method: 'POST', url, payload, headers: { origin: other } });
        expect(denied.statusCode).toBe(403);
        expect(denied.headers['access-control-allow-credentials']).toBeUndefined();
        expect(denied.headers['set-cookie']).toBeUndefined();
      }
      const preflight = await a.inject({ method: 'OPTIONS', url, headers: { origin } });
      expect(preflight.headers['access-control-allow-credentials']).toBe('true');
      const bad = await a.inject({ method: 'POST', url, headers: { origin }, payload: { ...payload, code: 'x' } });
      expect(bad.statusCode).toBe(401);
      expect(bad.headers['set-cookie']).toBeUndefined();
      const login = await a.inject({ method: 'POST', url, payload, headers: { origin } });
      expect(login.statusCode).toBe(200);
      const { token, expiresIn } = login.json();
      expect(expiresIn).toBe(30 * 86400);
      const set = String(login.headers['set-cookie']);
      expect(set).toMatch(/^__Host-boomelk-admin=[\w-]+; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=2592000$/);
      const headers = { authorization: 'Bearer ' + token, origin, cookie: set.split(';')[0]! };
      const me = (h = headers) => a.inject({ method: 'GET', url: '/admin/me', headers: h });
      expect((await me()).statusCode).toBe(200);
      expect((await me({ ...headers, cookie: '' })).statusCode).toBe(401);
      expect((await me({ ...headers, origin: untrusted })).statusCode).toBe(401);
      expect((await me({ ...headers, authorization: '' })).statusCode).toBe(401);
      const update = (sql: string) => withVendor(app, (db) => db.query('update vendor_devices set ' + sql + ' where id=$1', [token.slice(7)]));
      await update('session_version = session_version + 1');
      expect((await me()).statusCode).toBe(401);
      await update("session_version = session_version - 1, expires_at = now() - interval '1 minute'");
      expect((await me()).statusCode).toBe(401);
      await update("expires_at = now() + interval '1 hour'");
      const logout = await a.inject({ method: 'POST', url: '/admin/logout', headers });
      expect(logout.statusCode).toBe(204);
      expect(logout.headers['set-cookie']).toContain('Max-Age=0');
      expect((await me()).statusCode).toBe(401);
      await a.close();
    });

    it('applies edited free limits without resetting usage', async () => {
      const a = vApp();
      const token = await login(a, await newAdmin());
      const s = await signUp(a, freshPhone());
      const free = { ...planById('free')!, hidden: false, extra: null, badge: null };
      const path = '/admin/plans/free';
      try {
        const limits = { files: 11, voice: 0, links: 0 };
        expect((await post(a, path, { ...free, freeLimits: limits }, token)).statusCode).toBe(200);
        const { license } = (await get(a, '/billing', s.accessToken)).json();
        expect(decodeLicense(license)!.payload.fallback).toEqual(limits);
        expect((await post(a, path + '/delete', {}, token)).statusCode).toBeGreaterThanOrEqual(400);
      } finally {
        expect((await post(a, path, free, token)).statusCode).toBe(200);
        await a.close();
      }
    });

    it('counts successful voice and ad imports once per request, isolated by office', async () => {
      const fetchAd = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
        if (String(url).includes('sheypoor')) return Response.json({ data: { attributes: {
          title: 'آپارتمان', breadcrumbs: [{ type: 'category', title: 'املاک' }], description: 'private-ad',
        } } });
        return Response.json({ category: 'apartment-sell', data: { title: 'آپارتمان', description: 'private-ad' } });
      });
      onTestFinished(() => { fetchAd.mockRestore(); });
      const a = buildApp({
        db: app, logLevel: 'silent', auth: { pool: app, sms, jwtSecret: 's'.repeat(48) }, divarApiKey: 'test',
        voice: {
          async fill() { return { transcript: 'private-speech', fields: {} }; },
          async fillText() { return { transcript: 'private-text', fields: {} }; },
        },
      });
      const first = await signUp(a, freshPhone());
      const second = await signUp(a, freshPhone());
      const input = { form: 'listing', mime: 'audio/webm', audio: Buffer.alloc(1500).toString('base64') };
      const basic = await signUp(a, freshPhone());
      await withOffice(owner, basic.office.id, db => db.query("update offices set plan = 'personalplus', trial = false, seats = 1 where id = $1", [basic.office.id]));
      for (const [route, body] of [['voice', input], ['text', { form: 'listing', text: 'آپارتمان' }], ['link', { url: 'https://divar.ir/v/x/AbCd12_x' }]] as const) {
        expect((await post(a, '/ai/' + route, body, basic.accessToken)).statusCode).toBe(402);
      }
      const responses = await Promise.all([
        post(a, '/ai/voice', input, first.accessToken),
        post(a, '/ai/voice', { ...input, form: 'client' }, first.accessToken),
        post(a, '/ai/text', { form: 'listing', text: 'آپارتمان' }, first.accessToken),
        post(a, '/ai/link', { url: 'https://divar.ir/v/x/AbCd12_x' }, first.accessToken),
        post(a, '/ai/link', { url: 'https://www.sheypoor.com/v/x-469132551.html' }, second.accessToken),
      ]);
      expect(responses.map((r) => r.statusCode)).toEqual([200, 200, 200, 200, 200]);
      expect((await post(a, '/ai/voice', { ...input, audio: 'A'.repeat(200) }, first.accessToken)).statusCode).toBe(400);
      fetchAd.mockResolvedValueOnce(new Response(null, { status: 404 }));
      expect((await post(a, '/ai/link', { url: 'https://divar.ir/v/x/AbCd12_x' }, first.accessToken)).statusCode).toBe(404);
      const admin = await login(a, await newAdmin());
      const result = await get(a, '/admin/offices/' + first.office.id, admin);
      expect(result.json().usage).toMatchObject({ voice: 2, divar: 1, sheypoor: 0 });
      expect(result.body).not.toMatch(/private-|AbCd12/);
      const saved = () => withOffice(app, first.office.id, async db =>
        (await db.query('select saved_voice, saved_links from office_feature_usage')).rows[0]);
      expect(await saved()).toEqual({ saved_voice: 0, saved_links: 0 });
      const fillTickets = { voice: responses[0]!.json().ticket, links: responses[3]!.json().ticket };
      const hlc = Date.now().toString(36).padStart(10, '0') + '-00000-dev';
      for (const seq of [1, 2]) {
        const changes = [{ seq, kind: 'listing', id: 'listing' + seq, fields: { neighborhood: 'ونک', fillTickets }, hlc }];
        expect((await post(a, '/sync/push', { changes }, first.accessToken)).statusCode).toBe(200);
        expect(await saved()).toEqual({ saved_voice: 1, saved_links: 1 });
      }
      expect((await get(a, '/sync/pull', first.accessToken)).body).not.toContain('fillTickets');
      await withOffice(app, first.office.id, db => db.query('update office_feature_usage set saved_voice = 5, saved_links = 10'));
      // Trial stays unlimited even when lifetime usage is beyond free limits.
      expect((await post(a, '/ai/voice', input, first.accessToken)).statusCode).toBe(200);
      await withOffice(owner, first.office.id, db => db.query("update offices set expires_at = now() - interval '1 day' where id = $1", [first.office.id]));
      expect((await post(a, '/ai/voice', input, first.accessToken)).json()).toMatchObject({ error: 'upgrade_required', feature: 'voice' });
      for (const url of ['https://divar.ir/v/x/AbCd12_x', 'https://www.sheypoor.com/v/x-469132551.html']) {
        expect((await post(a, '/ai/link', { url }, first.accessToken)).json()).toMatchObject({ error: 'upgrade_required', feature: 'links' });
      }
      expect((await post(a, '/ai/voice', input, second.accessToken)).statusCode).toBe(200);
      expect((await get(a, '/admin/offices/' + second.office.id, admin)).json().usage).toMatchObject({ voice: 1, divar: 0, sheypoor: 1 });
      await a.close();
    });

    it('returns only live synced counts for the selected office and the offices role', async () => {
      const a = vApp();
      const first = await signUp(a, freshPhone());
      const second = await signUp(a, freshPhone());
      const token = await login(a, await newAdmin());
      const path = '/admin/offices/' + first.office.id;
      expect((await get(a, path, token)).json().usage).toEqual({ listings: 0, clients: 0, voice: 0, divar: 0, sheypoor: 0 });
      await withOffice(app, first.office.id, (db) => db.query(
        `insert into entities (kind, id, fields, clocks) values
          ('listing','l1','{"description":"private-listing"}','{}'),
          ('listing','l2','{"deleted":false}','{}'),
          ('listing','l3','{"deleted":true}','{}'),
          ('client','c1','{"name":"private-client"}','{}'),
          ('client','c2','{"deleted":true}','{}'),
          ('todo','t1','{}','{}')`,
      ));
      await withOffice(app, second.office.id, (db) => db.query(
        "insert into entities (kind, id, fields, clocks) values ('client','c1','{}','{}')",
      ));
      const result = await get(a, path, token);
      expect(result.json().usage).toEqual({ listings: 2, clients: 1, voice: 0, divar: 0, sheypoor: 0 });
      expect(result.body).not.toMatch(/private-listing|private-client/);
      expect((await get(a, '/admin/offices/' + second.office.id, token)).json().usage).toEqual({ listings: 0, clients: 1, voice: 0, divar: 0, sheypoor: 0 });
      expect((await get(a, path, first.accessToken)).statusCode).toBe(401);
      const restricted = await newAdmin();
      await withVendor(app, (db) => db.query("update vendor_admins set roles=array['tickets'] where phone=$1", [restricted.phone]));
      expect((await get(a, path, await login(a, restricted))).statusCode).toBe(403);
      await a.close();
    });

    it('lists, extends, suspends and resumes an office, with its history', async () => {
      const a = vApp();
      const phone = freshPhone();
      const s = await signUp(a, phone);
      const token = await login(a, await newAdmin());

      const list = (await get(a, `/admin/offices?q=${phone.slice(-7)}`, token)).json().offices;
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ id: s.office.id, name: 'املاک پارسا', status: 'trial', members: 1, manager: { phone, name: 'علی رضایی' } });
      expect((await get(a, '/admin/offices?q=%D9%BE%D8%A7%D8%B1%D8%B3%D8%A7', token)).json().offices.some((o: { id: string }) => o.id === s.office.id)).toBe(true);
      expect((await get(a, '/admin/offices?status=suspended', token)).json().offices.some((o: { id: string }) => o.id === s.office.id)).toBe(false);
      expect((await get(a, '/admin/stats', token)).json().offices).toBeGreaterThan(0);

      const before = Date.now();
      const ext = await post(a, `/admin/offices/${s.office.id}/extend`, { days: 30, plan: 'pro', trial: false, note: 'کارت به کارت، رسید ۱۲۳' }, token);
      expect(ext.statusCode).toBe(200);
      const e = ext.json();
      expect(e.usage).toEqual({ listings: 0, clients: 0, voice: 0, divar: 0, sheypoor: 0 });
      expect(e.office).toMatchObject({ plan: 'pro', seats: 8, trial: false, status: 'active' });
      expect(Math.abs(Date.parse(e.office.expiresAt) - (before + 30 * 86_400_000))).toBeLessThan(60_000);
      expect(e.notes[0]).toMatchObject({ kind: 'extend', admin: 'پشتیبان بوملک' });
      expect(e.notes[0].body).toContain('کارت به کارت');
      expect(decodeLicense((await get(a, '/billing', s.accessToken)).json().license)!.payload).toMatchObject({ plan: 'pro', trial: false });

      const sus = await post(a, `/admin/offices/${s.office.id}/suspend`, { reason: 'پرداخت برگشت خورد' }, token);
      expect(sus.json().office).toMatchObject({ status: 'suspended', suspendReason: 'پرداخت برگشت خورد' });
      expect((await post(a, `/admin/offices/${s.office.id}/suspend`, { reason: 'دوباره' }, token)).statusCode).toBe(409);
      const b = (await get(a, '/billing', s.accessToken)).json();
      expect(b.suspended).toBe(true);
      expect(decodeLicense(b.license)!.payload.sus).toBe(true);
      const hlc = `${Date.now().toString(36).padStart(10, '0')}-00000-dev`;
      expect((await post(a, '/sync/push', { changes: [{ seq: 1, kind: 'todo', id: 't1', fields: { title: 'کار' }, hlc }] }, s.accessToken)).statusCode).toBe(402);
      expect((await post(a, '/billing/checkout', { plan: 'office', period: 'month' }, s.accessToken)).statusCode).toBe(403);

      const res = await post(a, `/admin/offices/${s.office.id}/resume`, {}, token);
      expect(res.json().office.status).toBe('active');
      expect((await post(a, '/sync/push', { changes: [{ seq: 1, kind: 'todo', id: 't1', fields: { title: 'کار' }, hlc }] }, s.accessToken)).statusCode).toBe(200);

      const note = await post(a, `/admin/offices/${s.office.id}/notes`, { body: 'زنگ زدند، راهنمایی شد' }, token);
      expect(note.json().notes.map((n: { kind: string }) => n.kind)).toEqual(['note', 'resume', 'suspend', 'extend']);

      // دفتر دونفره پلن تک‌نفره نمی‌گیرد؛ شناسهٔ ناموجود ۴۰۴.
      await post(a, '/team/invites', { phone: freshPhone(), name: 'سارا', role: 'agent' }, s.accessToken);
      expect((await post(a, `/admin/offices/${s.office.id}/extend`, { days: 7, plan: 'solo', trial: false, note: 'x' }, token)).statusCode).toBe(409);
      expect((await post(a, `/admin/offices/${randomUUID()}/extend`, { days: 7, plan: 'pro', trial: false, note: 'x' }, token)).statusCode).toBe(404);
      expect((await get(a, `/admin/offices/not-a-uuid`, token)).statusCode).toBe(400);
      await a.close();
    });

    it('streams office changes to the panel and billing changes to the office, live', async () => {
      const a = vApp();
      await a.listen({ port: 0, host: '127.0.0.1' });
      const base = `http://127.0.0.1:${(a.server.address() as AddressInfo).port}`;
      const open = async (path: string, token: string) => {
        const ctl = new AbortController();
        const res = await fetch(base + path, { headers: { authorization: `Bearer ${token}` }, signal: ctl.signal });
        const state = { text: '', ended: false };
        void (async () => {
          const reader = res.body!.getReader();
          const dec = new TextDecoder();
          try {
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              state.text += dec.decode(value);
            }
          } catch {
            // بستن از سمت تست
          }
          state.ended = true;
        })();
        return { res, state, stop: () => ctl.abort() };
      };
      const until = async (ok: () => boolean) => {
        for (let i = 0; i < 150 && !ok(); i++) await new Promise((r) => setTimeout(r, 20));
        return ok();
      };
      const admin = await newAdmin();
      const token = await login(a, admin);
      const panel = await open('/admin/events', token);
      expect(panel.res.status).toBe(200);
      expect(panel.res.headers.get('content-type')).toMatch(/^text\/event-stream/);

      // ثبت‌نام دفتر تازه همان لحظه در پنل
      const s = await signUp(a, freshPhone());
      const other = await signUp(a, freshPhone());
      expect(await until(() => panel.state.text.includes(s.office.id))).toBe(true);

      // تمدید از پنل ⇒ دستگاه‌های همان دفتر خبر اشتراک می‌گیرند، دفتر دیگر نه
      const dev = await open('/sync/events', s.accessToken);
      const devOther = await open('/sync/events', other.accessToken);
      await until(() => dev.state.text.includes(': ready') && devOther.state.text.includes(': ready'));
      expect((await post(a, `/admin/offices/${s.office.id}/extend`, { days: 30, plan: 'office', trial: false, note: 'کارت به کارت' }, token)).statusCode).toBe(200);
      expect(await until(() => dev.state.text.includes('event: billing'))).toBe(true);
      await new Promise((r) => setTimeout(r, 150));
      expect(devOther.state.text).not.toContain('event: billing');
      // تغییر داده‌های دفتر (فایل‌ها) هیچ‌وقت به پنل نمی‌رسد؛ فقط شناسهٔ دفتر برای اشتراک، اعضا و پرداخت‌ها
      expect(panel.state.text).not.toMatch(/"fields"|"title"/);

      // توکن دفتر به پنل راه ندارد؛ حساب غیرفعال‌شده همان لحظه قطع می‌شود
      expect((await fetch(`${base}/admin/events`, { headers: { authorization: `Bearer ${s.accessToken}` } })).status).toBe(401);
      await withVendor(app, async (db) => {
        const r = await db.query<{ id: string }>('update vendor_admins set disabled_at = now() where phone = $1 returning id', [admin.phone]);
        await kickVendor(db, r.rows[0]!.id);
      });
      expect(await until(() => panel.state.ended)).toBe(true);
      for (const e of [dev, devOther]) e.stop();
      await a.close();
    });

    it('lists payments across offices', async () => {
      const a = vApp();
      const s = await signUp(a, freshPhone());
      const c = (await post(a, '/billing/checkout', { plan: 'office', period: 'month' }, s.accessToken)).json();
      const token = await login(a, await newAdmin());
      const all = (await get(a, '/admin/payments', token)).json().payments;
      expect(all.find((p: { id: string }) => p.id === c.id)).toMatchObject({ status: 'pending', amount: planById('office')!.monthly, office: { id: s.office.id, name: 'املاک پارسا' } });
      expect((await get(a, '/admin/payments?status=paid', token)).json().payments.some((p: { id: string }) => p.id === c.id)).toBe(false);
      const detail = (await get(a, `/admin/offices/${s.office.id}`, token)).json();
      expect(detail.payments).toHaveLength(1);
      expect(detail.members).toHaveLength(1);
      type Day = { day: string; revenue: number; count: number };
      const stats = async () => (await get(a, '/admin/stats', token)).json() as { revenueDays: Day[]; payments30: number; revenue30: number };
      const before = await stats();
      expect(before.revenueDays).toHaveLength(30);
      const payOn = (offset: number) => withOffice(app, s.office.id, (db) =>
        db.query(`update payments set status='paid', paid_at=((now() at time zone 'Asia/Tehran')::date - $1::int)::timestamp at time zone 'Asia/Tehran' where id=$2`, [offset, c.id]),
      );
      await payOn(29);
      const after = await stats();
      expect(after.revenueDays[0]!.count).toBe(before.revenueDays[0]!.count + 1);
      expect(after.revenueDays[0]!.revenue).toBe(before.revenueDays[0]!.revenue + planById('office')!.monthly);
      expect(after.revenue30).toBe(before.revenue30 + planById('office')!.monthly);
      expect(after.payments30).toBe(before.payments30 + 1);
      await payOn(30);
      expect((await stats()).revenueDays).toEqual(before.revenueDays);
      await a.close();
    });

    it('collects feedback and grouped app errors per office, shows them to the vendor, and flags pilot offices', async () => {
      const a = vApp();
      const s1 = await signUp(a, freshPhone());
      const s2 = await signUp(a, freshPhone());
      const fid = randomUUID();
      const fb = { id: fid, kind: 'problem', body: '  دکمه ذخیره روی گوشی دیده نمی‌شود  ', page: '/add', appVersion: '0.3.0', platform: 'pwa' };
      expect((await post(a, '/beta/feedback', fb, s1.accessToken)).statusCode).toBe(204);
      // دوباره فرستادن همان نظر (پاسخ گم‌شده) تکراری نمی‌سازد
      expect((await post(a, '/beta/feedback', fb, s1.accessToken)).statusCode).toBe(204);
      expect((await post(a, '/beta/feedback', { ...fb, id: randomUUID(), kind: 'spam' }, s1.accessToken)).statusCode).toBe(400);
      expect((await post(a, '/beta/feedback', { ...fb, id: randomUUID() })).statusCode).toBe(401);

      const boom = (file: string) => ({ message: 'Cannot read properties of undefined (reading 12)', stack: `TypeError: x\n    at save (http://localhost:5173/assets/index-${file}.js:10:20)`, page: '/add', platform: 'web' });
      expect((await post(a, '/beta/errors', { errors: [boom('Ab12Cd34'), boom('Ab12Cd34')] }, s1.accessToken)).statusCode).toBe(204);
      // نسخهٔ دیگر برنامه (hash دیگر) و دفتر دیگر: همان باگ
      expect((await post(a, '/beta/errors', { errors: [{ ...boom('Zz99Yy88'), count: 3 }] }, s2.accessToken)).statusCode).toBe(204);
      expect((await post(a, '/beta/errors', { errors: [] }, s1.accessToken)).statusCode).toBe(400);

      // هر دفتر فقط مال خودش را می‌بیند
      const own = await withOffice(app, s2.office.id, async (db) => ({
        feedback: (await db.query('select 1 from feedback')).rowCount,
        errors: (await db.query('select count from client_errors')).rows,
      }));
      expect(own).toEqual({ feedback: 0, errors: [{ count: 3 }] });

      const token = await login(a, await newAdmin());
      const list = (await get(a, '/admin/feedback', token)).json().feedback;
      const mine = list.find((f: { id: string }) => f.id === fid);
      expect(mine).toMatchObject({ kind: 'problem', body: 'دکمه ذخیره روی گوشی دیده نمی‌شود', page: '/add', platform: 'pwa', office: { id: s1.office.id }, user: { name: 'علی رضایی' } });
      expect(list.filter((f: { id: string }) => f.id === fid)).toHaveLength(1);
      expect((await post(a, `/admin/feedback/${s1.office.id}/${fid}`, { done: true }, token)).statusCode).toBe(204);
      expect((await get(a, '/admin/feedback', token)).json().feedback.some((f: { id: string }) => f.id === fid)).toBe(false);
      expect((await get(a, '/admin/feedback?status=done', token)).json().feedback.some((f: { id: string }) => f.id === fid)).toBe(true);
      expect((await post(a, `/admin/feedback/${s2.office.id}/${fid}`, { done: true }, token)).statusCode).toBe(404);

      const errs = (await get(a, '/admin/errors', token)).json().errors;
      const bug = errs.find((e: { recent: Array<{ id: string }> }) => e.recent.some((o) => o.id === s1.office.id));
      expect(bug).toMatchObject({ count: 5, offices: 2, page: '/add' });
      expect((await post(a, `/admin/errors/${bug.fingerprint}`, { resolved: true }, token)).statusCode).toBe(204);
      expect((await get(a, '/admin/errors', token)).json().errors.some((e: { fingerprint: string }) => e.fingerprint === bug.fingerprint)).toBe(false);
      // دوباره پیش آمد ⇒ دوباره باز
      await post(a, '/beta/errors', { errors: [boom('Qq11Ww22')] }, s1.accessToken);
      expect((await get(a, '/admin/errors', token)).json().errors.find((e: { fingerprint: string }) => e.fingerprint === bug.fingerprint)).toMatchObject({ offices: 1 });

      // پرچم دفتر آزمایشی
      const pilot = await post(a, `/admin/offices/${s1.office.id}/pilot`, { pilot: true }, token);
      expect(pilot.json().office.pilot).toBe(true);
      expect(pilot.json().notes[0].body).toMatch(/آزمایشی/);
      const pilots = (await get(a, '/admin/offices?pilot=true', token)).json().offices.map((o: { id: string }) => o.id);
      expect(pilots).toContain(s1.office.id);
      expect(pilots).not.toContain(s2.office.id);
      expect((await get(a, '/admin/stats', token)).json()).toMatchObject({ pilot: expect.any(Number), openFeedback: expect.any(Number), openErrors: expect.any(Number) });
      await a.close();
    });

    it('runs support tickets between an office user and the vendor, each user seeing only their own', async () => {
      const a = vApp();
      const s1 = await signUp(a, freshPhone());
      const s2 = await signUp(a, freshPhone());
      const tid = randomUUID();
      const t = { id: tid, topic: 'billing', subject: '  تمدید   اشتراک ', body: 'می‌خواهم یک سال تمدید کنم.', page: '/plans', platform: 'web' };
      const made = await post(a, '/support/tickets', t, s1.accessToken);
      expect(made.statusCode).toBe(201);
      expect(made.json()).toMatchObject({ ticket: { id: tid, subject: 'تمدید اشتراک', status: 'open', unread: false }, messages: [{ from: 'user', body: 'می‌خواهم یک سال تمدید کنم.' }] });
      // دوباره فرستادن (پاسخ گم‌شده) تیکت دوم نمی‌سازد
      expect((await post(a, '/support/tickets', t, s1.accessToken)).statusCode).toBe(201);
      expect((await get(a, '/support/tickets', s1.accessToken)).json().tickets).toHaveLength(1);
      expect((await post(a, '/support/tickets', { ...t, id: randomUUID(), topic: 'spam' }, s1.accessToken)).statusCode).toBe(400);
      expect((await get(a, '/support/tickets')).statusCode).toBe(401);
      // دفتر دیگر تیکت را نمی‌بیند
      expect((await get(a, '/support/tickets', s2.accessToken)).json().tickets).toEqual([]);
      expect((await get(a, `/support/tickets/${tid}`, s2.accessToken)).statusCode).toBe(404);

      // پیوست: نوع را سرور از بایت‌ها می‌فهمد؛ فقط صاحب تیکت دانلودش می‌کند
      const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
      const fid = randomUUID();
      const withFile = await post(a, '/support/tickets', { ...t, id: fid, files: [{ name: '../عکس صفحه.png', data: png.toString('base64') }] }, s1.accessToken);
      expect(withFile.statusCode).toBe(201);
      const att = withFile.json().messages[0].files;
      expect(att).toEqual([{ id: expect.any(String), name: 'عکس صفحه.png', mime: 'image/png', size: png.length }]);
      const dl = await get(a, `/support/tickets/${fid}/files/${att[0].id}`, s1.accessToken);
      expect(dl.statusCode).toBe(200);
      expect(dl.headers['content-type']).toBe('image/png');
      expect(dl.headers['content-disposition']).toMatch(/^attachment;/);
      expect(dl.rawPayload.equals(png)).toBe(true);
      expect((await get(a, `/support/tickets/${fid}/files/${att[0].id}`, s2.accessToken)).statusCode).toBe(404);
      const exe = { name: 'a.pdf', data: Buffer.from('MZ\x90\x00not a pdf').toString('base64') };
      expect((await post(a, '/support/tickets', { ...t, id: randomUUID(), files: [exe] }, s1.accessToken)).json()).toEqual({ error: 'bad_file' });
      expect((await get(a, '/support/tickets', s1.accessToken)).json().tickets).toHaveLength(2);

      const token = await login(a, await newAdmin());
      const queue = (await get(a, '/admin/tickets', token)).json().tickets;
      expect(queue.find((x: { id: string }) => x.id === tid)).toMatchObject({ topic: 'billing', messages: 1, office: { id: s1.office.id }, user: { name: 'علی رضایی' }, last: { from: 'user' } });
      expect((await get(a, '/admin/stats', token)).json().openTickets).toBeGreaterThan(0);

      const pdf = Buffer.from('%PDF-1.4\n%راهنما\n');
      const answered = await post(a, `/admin/tickets/${s1.office.id}/${tid}/messages`, { body: 'حتماً؛ همکارمان تماس می‌گیرد.', files: [{ name: 'راهنما.pdf', data: pdf.toString('base64') }] }, token);
      expect(answered.json()).toMatchObject({
        ticket: { status: 'answered' },
        messages: [{ from: 'user', files: [] }, { from: 'support', author: expect.any(String), files: [{ name: 'راهنما.pdf', mime: 'application/pdf' }] }],
      });
      const guide = answered.json().messages[1].files[0].id;
      expect((await get(a, `/admin/tickets/${s1.office.id}/${tid}/files/${guide}`, token)).rawPayload.equals(pdf)).toBe(true);
      expect((await get(a, `/support/tickets/${tid}/files/${guide}`, s1.accessToken)).rawPayload.equals(pdf)).toBe(true);
      expect((await post(a, `/admin/tickets/${s2.office.id}/${tid}/messages`, { body: 'x' }, token)).statusCode).toBe(404);
      expect((await get(a, '/admin/tickets', token)).json().tickets.some((x: { id: string }) => x.id === tid)).toBe(false);
      expect((await get(a, '/admin/tickets?status=answered', token)).json().tickets.some((x: { id: string }) => x.id === tid)).toBe(true);

      // پاسخ تازه ⇒ نشان خوانده‌نشده تا کاربر تیکت را باز کند
      expect((await get(a, '/support/unread', s1.accessToken)).json()).toEqual({ unread: 1 });
      const seen = (await get(a, `/support/tickets/${tid}`, s1.accessToken)).json();
      expect(seen.messages.map((m: { from: string }) => m.from)).toEqual(['user', 'support']);
      expect((await get(a, '/support/unread', s1.accessToken)).json()).toEqual({ unread: 0 });

      // توضیح بیشتر کاربر تیکت را به صف باز برمی‌گرداند؛ همان پیام دوباره، تکراری نمی‌شود
      const mid = randomUUID();
      const again = await post(a, `/support/tickets/${tid}/messages`, { id: mid, body: 'یک سؤال دیگر' }, s1.accessToken);
      expect(again.json()).toMatchObject({ ticket: { status: 'open', last: { from: 'user' } } });
      expect((await post(a, `/support/tickets/${tid}/messages`, { id: mid, body: 'یک سؤال دیگر' }, s1.accessToken)).json().messages).toHaveLength(3);
      expect((await post(a, `/support/tickets/${tid}/messages`, { id: randomUUID(), body: 'x' }, s2.accessToken)).statusCode).toBe(404);

      // بسته یعنی حل شد: کاربر دیگر پیامی نمی‌فرستد و تیکت باز نمی‌شود
      expect((await post(a, `/support/tickets/${tid}/close`, {}, s1.accessToken)).json().ticket.status).toBe('closed');
      const late = await post(a, `/support/tickets/${tid}/messages`, { id: randomUUID(), body: 'باز کن' }, s1.accessToken);
      expect(late.statusCode).toBe(409);
      expect(late.json()).toEqual({ error: 'closed' });
      expect((await post(a, `/support/tickets/${tid}/messages`, { id: mid, body: 'یک سؤال دیگر' }, s1.accessToken)).json().ticket.status).toBe('closed');
      expect((await post(a, `/admin/tickets/${s1.office.id}/${tid}/status`, { status: 'closed' }, token)).json().ticket.status).toBe('closed');
      await a.close();
    });

    it('counts members and open invites even if an eight-person team requests fewer seats or a manual extension', async () => {
      const a = vApp();
      const s = await signUp(a, freshPhone(), { plan: 'pro' });
      const token = await login(a, await newAdmin());
      for (let i = 0; i < 7; i++) {
        const invite = await post(a, '/team/invites', { phone: freshPhone(), name: 'همکار', role: 'agent' }, s.accessToken);
        expect(invite.statusCode).toBe(204);
      }
      const buy = await post(a, '/billing/checkout', { plan: 'office', period: 'month', seats: 5 }, s.accessToken);
      expect(buy.json()).toEqual({ error: 'too_small' });
      const extend = await post(a, `/admin/offices/${s.office.id}/extend`, { plan: 'office', days: 30, trial: false, note: 'تمدید دستی' }, token);
      expect(extend.json()).toEqual({ error: 'too_small' });
      expect((await get(a, '/billing', s.accessToken)).json()).toMatchObject({ plan: 'pro', seats: 8, trial: true, payments: [] });
      await a.close();
    });

    it('rejects overlapping Plus capacity before payment, including with a full discount', async () => {
      const a = vApp();
      const token = await login(a, await newAdmin());
      const s = await signUp(a, freshPhone());
      const url = '/admin/plans/orgplus/discount';
      const code = 'PLUS100';
      const checkout = (plan: string, seats: number, period: string, promo?: string) =>
        post(a, '/billing/checkout', { plan, period, seats, code: promo }, s.accessToken);
      try {
        expect((await post(a, url, { kind: 'code', off: 100, days: 1, code, perPhone: 1 }, token)).statusCode).toBe(200);
        for (const period of ['month', 'half', 'year']) {
          for (const [n, promo] of [[6, undefined], [6, code], [50, code]] as const) {
            const r = await checkout('officeplus', n, period, promo);
            expect(r.statusCode).toBe(409);
            expect(r.json()).toEqual({ error: 'too_small' });
          }
        }
        expect((await get(a, '/billing', s.accessToken)).json().payments).toEqual([]);
        const stale = await post(a, '/billing/checkout', { plan: 'orgplus', period: 'year', seats: 9, amount: 0, code }, s.accessToken);
        expect(stale.json()).toEqual({ error: 'price_changed', amount: 2_100_000 });
        const plus = await checkout('orgplus', 9, 'year', code);
        expect(plus.statusCode).toBe(200);
        const { id, payUrl } = plus.json();
        expect((await get(a, `/billing/payments/${id}`, s.accessToken)).json()).toMatchObject({ status: 'pending', amount: 2_100_000, seats: 9 });
        expect((await get(a, '/billing', s.accessToken)).json()).toMatchObject({ trial: true, seats: 5 });
        const paid = await get(a, payUrl.replace('http://kelid.test/billing/dev-pay', '/billing/callback') + '&Status=OK');
        expect(paid.body).toContain('پرداخت انجام شد');
        expect((await get(a, `/billing/payments/${id}`, s.accessToken)).json()).toMatchObject({ status: 'paid', amount: 2_100_000 });
        expect((await get(a, '/billing', s.accessToken)).json()).toMatchObject({ plan: 'orgplus', seats: 9, trial: false });
        const invite = () => post(a, '/team/invites', { phone: freshPhone(), name: 'همکار', role: 'agent' }, s.accessToken);
        for (let i = 0; i < 8; i++) expect((await invite()).statusCode).toBe(204);
        expect((await invite()).json()).toEqual({ error: 'no_seat' });
        const pro = await checkout('pro', 10, 'year');
        expect(pro.statusCode).toBe(200);
        expect((await get(a, `/billing/payments/${pro.json().id}`, s.accessToken)).json()).toMatchObject({ plan: 'pro', seats: 10 });
      } finally {
        await post(a, url, { kind: 'code', off: 0, days: 1 }, token);
        await a.close();
      }
    });

    it('counts only successful uses across plans per phone, including free codes and concurrent attempts', async () => {
      const a = vApp();
      const token = await login(a, await newAdmin());
      const s = await signUp(a, freshPhone());
      const other = await signUp(a, freshPhone());
      const all = '/admin/catalog/discount';
      const one = '/admin/plans/office/discount';
      const code = 'SHARED50';
      const save = (off: number, perPhone?: number | null, text?: string, url = all) =>
        post(a, url, { kind: 'code', off, days: 7, code: text, perPhone }, token);
      const checkout = (plan: string, text = code) => post(a, '/billing/checkout', { plan, period: 'month', code: text }, s.accessToken);
      const check = (text = code, user = s.accessToken, plan = 'office') => post(a, '/billing/discount', { plan, code: text }, user);
      const callback = (payUrl: string, status: string) => get(a, payUrl.replace('http://kelid.test/billing/dev-pay', '/billing/callback') + '&Status=' + status);
      try {
        for (const bad of [0, -1, 1.5]) expect((await save(50, bad, code)).statusCode).toBe(400);
        const initial = await save(50, undefined, code);
        expect(initial.json().globalCode.perPhone).toBe(1);
        for (let i = 0; i < 2; i++) {
          const preview = await check();
          expect(preview.json()).toMatchObject({ discount: 50, shared: true });
          expect(preview.body).not.toMatch(/key|hash|scrypt|usage|limit/i);
        }
        // هم‌زمان، حتی با انتخاب دو پلن متفاوت، فقط یک رزرو ممکن است.
        const attempts = await Promise.all([checkout('pro'), checkout('office')]);
        const first = attempts.find((x) => x.statusCode === 200)!.json();
        expect(attempts.find((x) => x.statusCode === 409)!.json().error).toBe('code_pending');
        expect((await check()).json().error).toBe('code_pending');
        await callback(first.payUrl, 'NOK');
        const next = (await checkout('office')).json();
        await callback(next.payUrl, 'OK');
        await callback(next.payUrl, 'OK');
        expect((await check()).json().error).toBe('code_limit');
        expect((await checkout('pro')).json().error).toBe('code_limit');
        expect((await check(code, other.accessToken)).json().discount).toBe(50);
        expect((await save(100, 1, 'shared۵۰')).statusCode).toBe(200);
        expect((await check()).json().error).toBe('code_limit');
        expect((await save(100, 2)).json().globalCode.perPhone).toBe(2);
        expect((await checkout('pro')).json().payUrl).toBe('');
        expect((await check()).json().error).toBe('code_limit');
        expect((await save(100, null)).json().globalCode.perPhone).toBeNull();
        expect((await check()).json().discount).toBe(100);
        expect((await save(25, 1, 'REPLACED')).statusCode).toBe(200);
        expect((await check('REPLACED')).json().discount).toBe(25);
        expect((await save(30, 1, 'PRIVATE', one)).json().codeDiscounts.office.perPhone).toBe(1);
        expect((await check('PRIVATE')).json().discount).toBe(30);
        expect((await app.query('select 1 from discount_claims')).rowCount).toBe(0);
      } finally {
        await save(0);
        await save(0, undefined, undefined, one);
        await a.close();
      }
    });

    it('shares private coupon purchases between managers and counts only confirmed orders once', async () => {
      const gateway = new DevGateway();
      const a = vApp(gateway);
      const token = await login(a, await newAdmin());
      const office = await signUp(a, freshPhone());
      const other = await signUp(a, freshPhone());
      const phone = freshPhone();
      const url = '/admin/plans/pro/discount';
      const code = 'ACCOUNT20';
      const save = (perPhone: number | null, off = 20) =>
        post(a, url, { kind: 'code', off, days: 7, perPhone, code: off ? code : undefined }, token);
      const preview = (user: string) => post(a, '/billing/discount', { plan: 'pro', code }, user);
      const buy = (user: string) => post(a, '/billing/checkout', { plan: 'pro', period: 'month', code }, user);
      const finish = (payUrl: string, status = 'OK') =>
        get(a, payUrl.replace('http://kelid.test/billing/dev-pay', '/billing/callback') + '&Status=' + status);
      try {
        const first = office.accessToken;
        expect((await post(a, '/team/invites', { phone, name: 'مدیر دوم', role: 'manager' }, first)).statusCode).toBe(204);
        const second = (await join(a, phone)).session.accessToken;
        expect((await save(0)).statusCode).toBe(400);
        expect((await save(1)).statusCode).toBe(200);
        for (const user of [first, second]) expect((await preview(user)).json().discount).toBe(20);

        const attempts = await Promise.all([buy(first), buy(second)]);
        expect(attempts.find(r => r.statusCode === 409)?.json().error).toBe('code_pending');
        await finish(attempts.find(r => r.statusCode === 200)!.json().payUrl, 'NOK');
        const declined = (await buy(second)).json();
        vi.spyOn(gateway, 'verify').mockResolvedValueOnce({ ok: false });
        await finish(declined.payUrl);
        expect((await get(a, '/billing/payments/' + declined.id, first)).json().status).toBe('failed');

        const paid = await buy(second);
        expect(paid.statusCode).toBe(200);
        await finish(paid.json().payUrl);
        await finish(paid.json().payUrl);
        expect((await preview(first)).json().error).toBe('code_limit');
        expect((await preview(other.accessToken)).json().discount).toBe(20);
        // تغییر سقف یا درصد، مصرف قبلی را پاک نمی‌کند. تمدید بعد از پایان دوره انجام می‌شود.
        await save(2, 25);
        expect((await preview(second)).json().discount).toBe(25);
        await withOffice(owner, office.office.id, db => db.query("update offices set expires_at = now() - interval '1 day' where id = $1", [office.office.id]));
        // پس از انقضا فقط مدیر اصلی حساب به تمدید دسترسی دارد.
        const renewal = await buy(first);
        expect(renewal.statusCode).toBe(200);
        await finish(renewal.json().payUrl);
        expect((await preview(second)).json().error).toBe('code_limit');
        await save(null);
        expect((await preview(first)).json().discount).toBe(20);
        await save(2);
        expect((await preview(second)).json().error).toBe('code_limit');
      } finally {
        await save(null, 0);
        await a.close();
      }
    });

    it('retains private purchases and pending reservations when switching from phone to office limits', async () => {
      const a = vApp();
      const token = await login(a, await newAdmin());
      const s = await signUp(a, freshPhone());
      const url = '/admin/plans/office/discount';
      const code = 'OLDER20';
      const preview = () => post(a, '/billing/discount', { plan: 'office', code }, s.accessToken);
      try {
        await post(a, url, { kind: 'code', code, off: 20, days: 1, perPhone: 2 }, token);
        await withOffice(owner, s.office.id, async db => {
          await db.query(`
            insert into payments (id, plan, period, amount, gateway, created_by, status, code_key)
              select gen_random_uuid(), id, 'month', 40000000, 'dev', $1::uuid, state,
                     encode(sha256(convert_to($1::uuid::text || ':' || code_hash, 'UTF8')), 'hex')
              from plans cross join unnest(array['paid','pending']) state where id = 'office'`, [s.user.id]);
        });
        const migrateAccounts = migrations.find(sql => sql.includes('do $private_code_accounts$'))!;
        await owner.query(migrateAccounts);
        expect((await preview()).json().error).toBe('code_pending');
        await withOffice(owner, s.office.id, db => db.query("update payments set status = 'paid' where office_id = $1 and status = 'pending'", [s.office.id]));
        expect((await preview()).json().error).toBe('code_limit');
      } finally {
        await post(a, url, { kind: 'code', off: 0, days: 1 }, token);
        await a.close();
      }
    });

    it('releases abandoned reservations and never consumes an ineffective private code', async () => {
      const a = vApp();
      const token = await login(a, await newAdmin());
      const s = await signUp(a, freshPhone());
      const url = '/admin/plans/pro/discount';
      const code = 'PRO-10';
      const buy = () => post(a, '/billing/checkout', { plan: 'pro', period: 'month', code }, s.accessToken);
      const check = () => post(a, '/billing/discount', { plan: 'pro', code }, s.accessToken);
      try {
        expect((await post(a, url, { kind: 'code', off: 10, days: 1, code }, token)).json().codeDiscounts.pro.perPhone).toBe(1);
        await post(a, url, { kind: 'public', off: 25, days: 1 }, token);
        const noSaving = (await buy()).json();
        const stored = await withOffice(app, s.office.id, (db) => db.query('select code_key from payments where id = $1', [noSaving.id]));
        expect(stored.rows[0].code_key).toBeNull();
        await post(a, url, { kind: 'public', off: 0, days: 1 }, token);
        const pending = (await buy()).json();
        expect((await check()).json().error).toBe('code_pending');
        await withOffice(app, s.office.id, async (db) => {
          await db.query("select set_config('kelid.discount_key', code_key, true) from payments where id = $1", [pending.id]);
          await db.query("update discount_claims set reserved_until = now() - interval '1 second' where payment_id = $1", [pending.id]);
        });
        expect((await check()).json().discount).toBe(10);
        const retry = (await buy()).json();
        const finish = (payUrl: string) => get(a, payUrl.replace('http://kelid.test/billing/dev-pay', '/billing/callback') + '&Status=OK');
        await finish(pending.payUrl);
        expect((await get(a, '/billing/payments/' + pending.id, s.accessToken)).json().status).toBe('canceled');
        await finish(retry.payUrl);
        expect((await check()).json().error).toBe('code_limit');
      } finally {
        for (const kind of ['code', 'public']) await post(a, url, { kind, off: 0, days: 1 }, token);
        await a.close();
      }
    });

    it('keeps all-plan discounts and shared codes separate from per-plan offers', async () => {
      const a = vApp();
      const token = await login(a, await newAdmin());
      const s = await signUp(a, freshPhone());
      const all = '/admin/catalog/discount';
      const one = '/admin/plans/office/discount';
      const save = (url: string, kind: 'public' | 'code', off: number, code?: string) =>
        post(a, url, { kind, off, days: 5, code, ...(kind === 'code' ? { perPhone: 2 } : {}) }, token);
      const check = (plan: string, code: string) => post(a, '/billing/discount', { plan, code }, s.accessToken);
      const buy = (plan: string, amount: number, code?: string) =>
        post(a, '/billing/checkout', { plan, period: 'month', amount, code }, s.accessToken);
      try {
        expect((await post(a, all, { kind: 'public', off: 10, days: 5 }, s.accessToken)).statusCode).toBe(401);
        const write = await withOffice(app, s.office.id, (db) => db.query('update catalog_discounts set off = 0'));
        expect(write.rowCount).toBe(0);
        expect((await save(all, 'public', 91)).statusCode).toBe(400);
        expect((await save(all, 'code', 25)).json().error).toBe('bad_code');
        expect((await save(one, 'public', 20)).statusCode).toBe(200);
        expect((await save(one, 'code', 40, 'ONLY40')).statusCode).toBe(200);
        expect((await save(all, 'public', 15)).statusCode).toBe(200);
        const saved = await save(all, 'code', 30, 'COMMON30');
        expect(saved.json()).toMatchObject({ globalDiscount: { off: 15 }, globalCode: { off: 30 }, codeDiscounts: { office: { off: 40 } } });
        expect(saved.body).not.toMatch(/COMMON30|ONLY40|code_hash|scrypt/);
        for (const res of [await get(a, '/plans'), await get(a, '/billing', s.accessToken)]) {
          expect(res.json().plans.map((p: { discount: number }) => p.discount)).toEqual([undefined, 15, 15, 15, 20, 15, 15]);
          expect(res.body).not.toMatch(/COMMON30|ONLY40|globalCode|codeDiscounts|code_hash|scrypt/);
        }
        for (const plan of ['office', 'pro']) {
          expect((await check(plan, 'common۳۰')).json()).toMatchObject({ discount: 30, shared: true });
        }
        expect((await check('missing', 'COMMON30')).json().error).toBe('bad_code');
        expect((await check('pro', 'ONLY40')).json().error).toBe('bad_code');
        expect((await check('office', 'ONLY40')).json()).toMatchObject({ discount: 40, shared: false });
        expect((await buy('pro', 0)).json()).toMatchObject({ error: 'price_changed', amount: 5_100_000 });
        expect((await buy('office', 0, 'COMMON30')).json()).toMatchObject({ error: 'price_changed', amount: 3_500_000 });
        const paid = await buy('pro', 4_200_000, 'COMMON30');
        expect(paid.statusCode).toBe(200);
        expect((await get(a, '/billing/payments/' + paid.json().id, s.accessToken)).json()).toMatchObject({ amount: 4_200_000, status: 'pending' });
        expect((await save(all, 'code', 100)).statusCode).toBe(200);
        const free = await buy('office', 0, 'COMMON30');
        expect(free.json().payUrl).toBe('');
        expect((await get(a, '/billing/payments/' + free.json().id, s.accessToken)).json()).toMatchObject({ amount: 0, status: 'paid' });
        expect((await save(all, 'public', 35)).statusCode).toBe(200);
        expect((await get(a, '/plans')).json().plans.find((p: {id:string}) => p.id === 'office').discount).toBe(35);
        expect((await save(all, 'public', 0)).statusCode).toBe(200);
        const restored = (await get(a, '/plans')).json();
        expect(restored.plans.find((p: {id:string}) => p.id === 'office').discount).toBe(20);
        expect(restored.plans[0].discount).toBeUndefined();
        await withVendor(app, (db) => db.query("update catalog_discounts set ends_at = now() - interval '1 second' where kind = 'code'"));
        expect((await buy('office', 0, 'COMMON30')).json().error).toBe('bad_code');
        expect((await save(all, 'code', 20)).json().error).toBe('bad_code');
        expect((await check('office', 'ONLY40')).json().discount).toBe(40);
      } finally {
        for (const url of [all, one]) {
          await save(url, 'public', 0);
          await save(url, 'code', 0);
        }
        await a.close();
      }
    });

    it('keeps subscriptions under vendor control even for a zero cost checkout', async () => {
      const a = vApp(null, true);
      try {
        const s = await signUp(a, freshPhone());
        const before = (await get(a, '/billing', s.accessToken)).json();
        expect(before.canPay).toBe(false);
        for (const order of [{ amount: 0 }, { amount: 0, code: 'FREE100' }, { amount: 5_000_000 }]) {
          const result = await post(a, '/billing/checkout', { plan: 'office', period: 'month', ...order }, s.accessToken);
          expect([result.statusCode, result.json()]).toEqual([403, { error: 'no_gateway' }]);
        }
        expect((await get(a, '/billing', s.accessToken)).json()).toMatchObject({ expiresAt: before.expiresAt, payments: [] });
        const admin = await login(a, await newAdmin());
        const extend = (trial: boolean, days: number) => post(a, `/admin/offices/${s.office.id}/extend`, {
          days, plan: 'pro', trial, note: trial ? 'تمدید آزمایشی' : 'کارت به کارت',
        }, admin);
        const extendedTrial = await extend(true, 3);
        expect(Date.parse(extendedTrial.json().office.expiresAt)).toBe(Date.parse(before.expiresAt) + 3 * 86_400_000);
        const ext = await extend(false, 30);
        expect(ext.statusCode).toBe(200);
        const after = (await get(a, '/billing', s.accessToken)).json();
        expect(after).toMatchObject({ canPay: false, payments: [] });
        expect(decodeLicense(after.license)!.payload).toMatchObject({ plan: 'pro', trial: false });
        expect(Math.abs(Date.parse(after.expiresAt) - Date.now() - 30 * 86_400_000)).toBeLessThan(5000);
        const renewal = await extend(false, 7);
        expect(Date.parse(renewal.json().office.expiresAt)).toBe(Date.parse(after.expiresAt) + 7 * 86_400_000);
      } finally {
        await a.close();
      }
    });

    it('accepts 1–100% codes and activates a free trial upgrade exactly once without a gateway', async () => {
      const a = vApp(null);
      const token = await login(a, await newAdmin());
      const s = await signUp(a, freshPhone());
      const url = '/admin/plans/orgplus/discount';
      const code = 'FREE100';
      const buy = { plan: 'orgplus', period: 'month', amount: 0 };
      const checkout = () => post(a, '/billing/checkout', { ...buy, code }, s.accessToken);
      try {
        const trial = (await get(a, '/billing', s.accessToken)).json();
        expect(trial).toMatchObject({ trial: true, canPay: false });
        const office = await withOffice(app, s.office.id, (db) => db.query('select created_at from offices where id = $1', [s.office.id]));
        expect(Date.parse(trial.expiresAt) - office.rows[0].created_at.getTime()).toBe(14 * 86_400_000);
        expect((await post(a, url, { kind: 'public', off: 91, days: 7 }, token)).statusCode).toBe(400);
        for (const off of [0, 101, 1.5]) {
          expect((await post(a, url, { kind: 'code', code, off, days: 1 }, token)).statusCode).toBe(400);
        }
        for (const off of [1, 99, 100]) {
          const r = await post(a, url, { kind: 'code', code, off, days: 1, perPhone: null }, token);
          expect(r.json().codeDiscounts.orgplus.off).toBe(off);
          expect((await post(a, '/billing/discount', { plan: 'orgplus', code }, s.accessToken)).json().discount).toBe(off);
        }
        expect((await post(a, '/billing/checkout', buy, s.accessToken)).json()).toMatchObject({ error: 'price_changed', amount: 1_400_000 });
        const needsBank = await post(a, '/billing/checkout', { ...buy, seats: 9, amount: 175_000, code }, s.accessToken);
        expect(needsBank.json()).toEqual({ error: 'no_gateway' });
        expect((await get(a, '/billing', s.accessToken)).json().payments).toEqual([]);
        const both = await Promise.all([checkout(), checkout()]);
        expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409]);
        expect(both.find((r) => r.statusCode === 409)!.json().error).toBe('renew_early');
        const payment = both.find((r) => r.statusCode === 200)!.json();
        expect(payment.payUrl).toBe('');
        const receipt = (await get(a, '/billing/payments/' + payment.id, s.accessToken)).json();
        expect(receipt).toMatchObject({ status: 'paid', amount: 0, credit: 0, refId: null, card: null });
        expect(verifyLicense(publicKeyOf(key), receipt.license)).toBe(true);
        expect(Date.parse(receipt.expiresAt) - Date.parse(receipt.paidAt)).toBe(30 * 86_400_000);
        const current = (await get(a, '/billing', s.accessToken)).json();
        expect(current).toMatchObject({ trial: false, expiresAt: receipt.expiresAt, dayValue: 0 });
        expect(current.payments).toHaveLength(1);
        const rows = await withOffice(app, s.office.id, (db) => db.query('select gateway, authority from payments'));
        expect(rows.rows).toEqual([{ gateway: 'discount', authority: null }]);
        await withOffice(app, s.office.id, (db) => db.query("update offices set expires_at = now() - interval '1 day' where id = $1", [s.office.id]));
        expect((await checkout()).statusCode).toBe(200);
        const renewed = (await get(a, '/billing', s.accessToken)).json();
        expect(Math.abs(Date.parse(renewed.expiresAt) - Date.now() - 30 * 86_400_000)).toBeLessThan(5000);
      } finally {
        await post(a, url, { kind: 'code', off: 0, days: 1 }, token);
        await a.close();
      }
    });

    it('keeps codes private, applies only the better discount and locks gift days at checkout', async () => {
      const calls: { amount: number; callback_url: string }[] = [];
      const authority = randomUUID();
      const a = vApp(new ZarinpalGateway('test', true, async (url, init) => {
        calls.push(JSON.parse(String(init?.body)));
        const request = String(url).endsWith('/request.json');
        return Response.json({ data: request ? { code: 100, authority } : { code: 100, ref_id: 123456 } });
      }));
      const token = await login(a, await newAdmin());
      const s = await signUp(a, freshPhone());
      const p = { ...planById('office')!, hidden: false };
      const t = { ...termOf('month'), hidden: false };
      const code = 'PRIVATE25';
      const buy = { plan: p.id, period: t.id };
      try {
        const url = '/admin/plans/office/discount';
        expect((await post(a, url, { kind: 'public', off: 12, days: 7 }, token)).statusCode).toBe(200);
        const saved = await post(a, url, { kind: 'code', off: 25, days: 3, code }, token);
        expect(saved.json().codeDiscounts.office.off).toBe(25);
        expect(saved.body).not.toContain(code);
        expect((await post(a, '/admin/terms/month', { ...t, giftDays: 7, off: 10 }, token)).statusCode).toBe(200);
        for (const r of [await get(a, '/plans'), await get(a, '/billing', s.accessToken)]) {
          expect(r.body).not.toMatch(/PRIVATE25|codeOff|codeDiscounts|code_hash|scrypt/);
          expect(r.json().plans.find((p: {id:string}) => p.id === 'office').discount).toBe(12);
          expect(r.json().terms[0].giftDays).toBe(7);
        }
        expect((await post(a, '/billing/discount', { plan: p.id, code })).statusCode).toBe(401);
        expect((await post(a, '/billing/discount', { plan: 'solo', code }, s.accessToken)).json()).toEqual({ error: 'bad_code' });
        expect((await post(a, '/billing/discount', { plan: p.id, code: 'private۲۵' }, s.accessToken)).json()).toMatchObject({ discount: 25 });
        const checkout = (b: object) => post(a, '/billing/checkout', { ...buy, ...b }, s.accessToken);
        expect((await checkout({ code: 'wrong' })).json()).toEqual({ error: 'bad_code' });
        expect((await checkout({ amount: 1 })).json()).toMatchObject({ error: 'price_changed', amount: 4_400_000 });
        expect(calls).toHaveLength(0);
        await withOffice(app, s.office.id, (db) => db.query("update offices set expires_at = now() + interval '5 days' where id = $1", [s.office.id]));
        const paid = await checkout({ amount: 3_750_000, code });
        expect(paid.statusCode).toBe(200);
        const payment = await withOffice(app, s.office.id, (db) => db.query('select days from payments where id = $1', [paid.json().id]));
        expect(payment.rows[0].days).toBe(37);
        await withVendor(app, (db) => db.query("update plans set discount_until = now() - interval '1 second', code_until = now() - interval '1 second' where id = 'office'"));
        expect((await get(a, '/plans')).json().plans.find((p: {id:string}) => p.id === 'office').discount).toBeUndefined();
        expect((await checkout({ code })).json()).toEqual({ error: 'bad_code' });
        expect(calls).toHaveLength(1);
        expect(calls[0]).toMatchObject({ currency: 'IRR', amount: 37_500_000 });
        const callback = new URL(calls[0]!.callback_url);
        callback.searchParams.set('Authority', authority);
        callback.searchParams.set('Status', 'OK');
        expect((await get(a, callback.pathname + callback.search)).statusCode).toBe(200);
        expect(calls[1]).toMatchObject({ authority, amount: 37_500_000 });
        const receipt = (await get(a, '/billing/payments/' + paid.json().id, s.accessToken)).json();
        expect(receipt).toMatchObject({ status: 'paid', amount: 3_750_000, refId: '123456' });
        expect(Date.parse(receipt.expiresAt) - Date.parse(receipt.paidAt)).toBe(37 * 86_400_000);
        expect((await get(a, '/billing', s.accessToken)).json()).toMatchObject({ trial: false, expiresAt: receipt.expiresAt });
      } finally {
        for (const kind of ['public', 'code']) await post(a, '/admin/plans/office/discount', { kind, off: 0, days: 1 }, token);
        await post(a, '/admin/terms/month', { ...t, giftDays: 0 }, token);
        await a.close();
      }
    });

    it('keeps plans fixed while vendor edits and term changes reach checkout', async () => {
      const a = vApp();
      const token = await login(a, await newAdmin());
      // فهرست کاشته‌شده همان پیش‌فرض core است و برای همه (سایت بوملک) خواندنی است.
      const pub = await get(a, '/plans');
      expect(pub.headers['access-control-allow-origin']).toBe('*');
      expect(pub.json()).toEqual({ ...forSale(DEFAULT_CATALOG), trialDays: 14 });
      const cached = await a.inject({ method: 'GET', url: '/plans', headers: { 'if-none-match': String(pub.headers.etag) } });
      expect(cached.statusCode).toBe(304);
      expect(cached.body).toBe('');

      const s = await signUp(a, freshPhone());
      // دفتر نه پلن می‌سازد و نه بدون پرچم فروشنده چیزی عوض می‌شود.
      await expect(withOffice(app, s.office.id, (db) => db.query("update plans set monthly = 1 where id = 'solo'"))).resolves.toMatchObject({ rowCount: 0 });
      const plan = { icon: 'crown', name: ' طلایی ', blurb: 'برای دفترهای زنجیره‌ای', seats: 20, monthly: 15_000_000, extra: { monthly: 400_000, max: 80 }, features: ['همه‌چیز', ' '], badge: 'جدید' };
      const editGold = '/admin/plans/pro';
      const before = (await get(a, '/admin/catalog', token)).json().plans;
      const ids = (items: { id: string }[]) => items.map(p => p.id);
      expect((await post(a, editGold, plan, s.accessToken)).statusCode).toBe(401);
      expect((await post(a, '/admin/plans', plan, token)).statusCode).toBe(404);
      for (const action of ['delete', 'restore']) {
        expect((await post(a, `${editGold}/${action}`, {}, token)).statusCode).toBe(404);
      }
      expect((await post(a, '/admin/catalog/order', { kind: 'plans', ids: ids(before).reverse() }, token)).statusCode).toBe(400);
      expect((await post(a, '/admin/plans/unknown', plan, token)).statusCode).toBe(404);
      expect((await post(a, editGold, { ...plan, icon: '<svg>' }, token)).statusCode).toBe(400);
      const bad = await post(a, editGold, { ...plan, extra: { monthly: 1, max: 20 } }, token);
      expect(bad.json()).toEqual({ error: 'bad_extra' });
      const plus = { ...planById('office')!, badge: null, extra: null, hidden: false };
      expect((await post(a, '/admin/plans/office', { ...plus, extra: { monthly: 200_000, max: 10 } }, token)).json()).toEqual({ error: 'bad_extra' });
      expect((await post(a, '/admin/plans/office', { ...plus, seats: 10, extra: null }, token)).json()).toEqual({ error: 'bad_extra' });
      expect((await post(a, '/admin/plans/pro', { ...planById('pro')!, badge: null, hidden: false, seats: 7 }, token)).json()).toEqual({ error: 'bad_extra' });
      expect((await get(a, '/admin/catalog', token)).json().plans).toEqual(before);
      const original = planById('pro')!;
      // فیلدهای ثابت در درخواست ویرایش هم نباید تغییر کنند.
      await post(a, editGold, { ...plan, hidden: true, sort: 0, deleted: true, id: 'free' }, token);
      expect(ids((await get(a, '/plans')).json().plans)).toEqual(ids(pub.json().plans));
      const made = (await post(a, editGold, plan, token)).json();
      expect(ids(made.plans)).toEqual(ids(before));
      const gold = made.plans.find((p: { id: string }) => p.id === 'pro');
      expect(gold).toMatchObject({ name: 'طلایی', icon: 'crown', seats: 20, monthly: 15_000_000, extra: { monthly: 400_000, max: 80 }, features: ['همه‌چیز'], badge: 'جدید' });
      const updated = await get(a, '/plans');
      expect(updated.headers.etag).not.toBe(pub.headers.etag);
      expect(ids(updated.json().plans)).toEqual(ids(pub.json().plans));
      expect(updated.json().plans).toContainEqual(gold);
      expect((await get(a, '/billing', s.accessToken)).json().plans).toContainEqual(gold);
      const term = (await post(a, '/admin/terms', { name: 'سه‌ماهه', months: 3, gift: 0, off: 5, hidden: false }, token)).json().terms.at(-1);
      expect((await get(a, '/admin/plans', token)).statusCode).toBe(404);

      // خرید با پلن ویرایش‌شده و مدت تازه؛ مدت همان لحظه روی پرداخت ثابت می‌شود.
      const c = (await post(a, '/billing/checkout', { plan: gold.id, period: term.id, seats: 25 }, s.accessToken)).json();
      const quarter = { id: term.id, name: 'سه‌ماهه', months: 3, gift: 0, off: 5 };
      expect((await get(a, `/billing/payments/${c.id}`, s.accessToken)).json()).toMatchObject({
        amount: priceOf({ ...gold }, quarter, 25),
        planName: 'طلایی',
        termName: 'سه‌ماهه',
      });
      await post(a, `/admin/terms/${term.id}`, { ...quarter, months: 12, hidden: false }, token);
      const local = (url: string) => url.replace('http://kelid.test', '');
      const ok = (await get(a, local(c.payUrl))).body.match(/href="([^"]+Status=OK)"/)![1]!.replace(/&#38;/g, '&');
      expect((await get(a, local(ok))).body).toContain('اشتراک پلن طلایی تا');
      const b = (await get(a, '/billing', s.accessToken)).json();
      expect(b).toMatchObject({ plan: gold.id, seats: 25, trial: false });
      expect(Date.parse(b.expiresAt) - Date.parse(b.payments[0].paidAt)).toBe(termDays(quarter) * 86_400_000);

      expect((await get(a, '/admin/catalog', token)).json().offices.pro).toBeGreaterThan(0);
      expect((await post(a, editGold, { ...original, badge: original.badge ?? null }, token)).statusCode).toBe(200);
      expect((await get(a, '/admin/catalog', token)).json().plans).toEqual(before);

      // تغییر ترتیب مدت‌ها روی ترتیب پلن‌ها اثری ندارد.
      const order = ['year', 'month', 'half', term.id];
      const reordered = (await post(a, '/admin/catalog/order', { kind: 'terms', ids: order }, token)).json();
      expect(ids(reordered.terms)).toEqual(order);
      expect(reordered.plans).toEqual(before);
      await post(a, '/admin/catalog/order', { kind: 'terms', ids: ['month', 'half', 'year', term.id] }, token);
      await post(a, `/admin/terms/${term.id}/delete`, {}, token);
      for (const id of ['month', 'half']) expect((await post(a, `/admin/terms/${id}/delete`, {}, token)).statusCode).toBe(200);
      expect((await post(a, '/admin/terms/year/delete', {}, token)).json()).toEqual({ error: 'last' });
      for (const id of ['month', 'half']) await post(a, `/admin/terms/${id}/restore`, {}, token);
      expect((await get(a, '/admin/catalog', token)).json().terms.filter((t: { deleted?: boolean }) => !t.deleted).map((t: { id: string }) => t.id)).toEqual(['month', 'half', 'year']);
      await a.close();
    });
  });
});
