import type { Pool } from './db';

/**
 * فقط به انتها اضافه کنید؛ migration منتشرشده هرگز ویرایش نمی‌شود.
 * هر جدول تازه باید RLS را enable و force کند (تست db.test.ts جدول بی‌RLS را رد می‌کند).
 */
export const migrations: readonly string[] = [
  // 1: دفترها و شناسهٔ دفترِ تراکنش جاری
  `
  create function kelid_office() returns uuid
    language sql stable
    as $$ select nullif(current_setting('kelid.office_id', true), '')::uuid $$;

  create table offices (
    id uuid primary key,
    name text not null check (length(name) between 1 and 200),
    created_at timestamptz not null default now()
  );
  alter table offices enable row level security;
  alter table offices force row level security;
  create policy office_isolation on offices
    using (id = kelid_office())
    with check (id = kelid_office());
  `,
  // 2: ورود با موبایل. این جدول‌ها عمداً مال هیچ دفتری نیستند (پیش از ورود، دفتری معلوم نیست)
  // و فقط auth/routes.ts به آن‌ها دست می‌زند؛ کدها و توکن‌ها فقط به شکل هش ذخیره می‌شوند.
  `
  create table users (
    id uuid primary key,
    office_id uuid not null references offices (id),
    phone text not null unique check (phone ~ '^09[0-9]{9}$'),
    name text not null check (length(name) between 1 and 100),
    created_at timestamptz not null default now()
  );
  create index users_office on users (office_id);

  create table devices (
    id uuid primary key,
    user_id uuid not null references users (id),
    name text not null check (length(name) between 1 and 100),
    refresh_hash bytea not null unique,
    prev_refresh_hash bytea,
    rotated_at timestamptz not null default now(),
    created_at timestamptz not null default now(),
    last_seen_at timestamptz not null default now(),
    revoked_at timestamptz
  );
  create index devices_user on devices (user_id) where revoked_at is null;
  create index devices_prev on devices (prev_refresh_hash) where prev_refresh_hash is not null;

  create table otp_codes (
    phone text primary key,
    code_hash bytea,
    expires_at timestamptz not null,
    attempts int not null default 0,
    sent_count int not null default 0,
    window_start timestamptz not null default now(),
    last_sent_at timestamptz not null default now()
  );

  create table signup_tickets (
    hash bytea primary key,
    phone text not null,
    expires_at timestamptz not null
  );
  `,
  // 3: ورود با رمز عبور (کد پیامکی گزینهٔ دوم است). بعد از پنج رمز اشتباه، شماره ربع ساعت قفل می‌شود.
  // otp_at: این دستگاه کی با کد پیامکی وارد شد؛ فقط تا چند دقیقه بعدش می‌شود بدون رمز قبلی رمز تازه گذاشت (فراموشی رمز).
  `
  alter table users add column password_hash text;
  alter table users add column failed_logins int not null default 0;
  alter table users add column locked_until timestamptz;
  alter table devices add column otp_at timestamptz;
  `,
  // 4: همگام‌سازی. هر رکورد دفتر (فایل، مشتری، قرار، کار، معامله، مشخصات عکس) یک ردیف با مقدار و زمان HLC هر فیلد.
  // version از یک دنباله می‌آید و ارسال‌های هر دفتر پشت یک قفل‌اند، پس «همه چیز بعد از نسخهٔ N» هیچ‌وقت چیزی جا نمی‌اندازد.
  `
  create sequence entity_version;
  create table entities (
    office_id uuid not null default kelid_office() references offices (id),
    kind text not null check (kind in ('listing', 'client', 'visit', 'todo', 'deal', 'photo')),
    id text not null check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
    fields jsonb not null,
    clocks jsonb not null,
    version bigint not null default nextval('entity_version'),
    primary key (office_id, kind, id)
  );
  create index entities_pull on entities (office_id, version);
  create unique index entities_plaque on entities (office_id, ((fields ->> 'plaque')::int)) where kind = 'listing' and fields ? 'plaque';
  alter table entities enable row level security;
  alter table entities force row level security;
  create policy office_isolation on entities
    using (office_id = kelid_office())
    with check (office_id = kelid_office());
  `,
  // 5: بایت عکس فایل‌ها؛ مشخصات عکس مثل بقیه در entities است. هر عکس یک بار نوشته می‌شود و دیگر عوض نمی‌شود.
  `
  create table photo_blobs (
    office_id uuid not null default kelid_office() references offices (id),
    id text not null check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
    mime text not null check (mime in ('image/webp', 'image/jpeg', 'image/png')),
    bytes bytea not null check (octet_length(bytes) <= 2097152),
    thumb bytea not null check (octet_length(thumb) <= 262144),
    created_at timestamptz not null default now(),
    primary key (office_id, id)
  );
  alter table photo_blobs enable row level security;
  alter table photo_blobs force row level security;
  create policy office_isolation on photo_blobs
    using (office_id = kelid_office())
    with check (office_id = kelid_office());
  `,
  // 6: همکاران دفتر. نقش مدیر/مشاور؛ مشاور فقط با اجازهٔ مدیر شمارهٔ مالک‌ها را می‌بیند. کسی که از دفتر برداشته شد
  // ردیفش می‌ماند (removed_at) تا شماره‌اش بعداً بتواند دفتر تازه بسازد یا به دفتر دیگری بپیوندد.
  // دعوت‌ها مثل users مال هیچ دفتری نیستند: پیش از ورود، با شمارهٔ دعوت‌شده پیدا می‌شوند. فقط auth/ به آن‌ها دست می‌زند.
  `
  alter table users add column role text not null default 'manager' check (role in ('manager', 'agent'));
  alter table users add column see_owner_phones boolean not null default true;
  alter table users add column removed_at timestamptz;
  alter table offices add column seats int not null default 5 check (seats between 1 and 500);

  create table invites (
    office_id uuid not null references offices (id),
    phone text not null check (phone ~ '^09[0-9]{9}$'),
    name text not null check (length(name) between 1 and 100),
    role text not null check (role in ('manager', 'agent')),
    see_owner_phones boolean not null default false,
    invited_by uuid not null references users (id),
    created_at timestamptz not null default now(),
    primary key (office_id, phone)
  );
  create index invites_phone on invites (phone);
  `,
  // 7: بایت عکس‌ها می‌تواند در فضای ذخیره‌سازی S3 (آروان، لیارا) باشد؛ آن‌وقت این جدول فقط مشخصات را دارد و
  // دسترسی همچنان از همین ردیف (پشت RLS) می‌گذرد. object_key: پیشوند یکتای همان بارِ بالا رفتن، تا هیچ ارسالی
  // شیء عکسی را که قبلاً ثبت شده بازنویسی نکند. thumb_mime: نوع بندانگشتی که با خود عکس فرق دارد.
  `
  alter table photo_blobs alter column bytes drop not null;
  alter table photo_blobs alter column thumb drop not null;
  alter table photo_blobs add column stored text not null default 'db' check (stored in ('db', 's3'));
  alter table photo_blobs add column object_key text check (object_key ~ '^[0-9a-f-]{36}/[A-Za-z0-9_-]{1,64}/[0-9a-f]{32}$');
  alter table photo_blobs add column size int;
  alter table photo_blobs add column thumb_mime text check (thumb_mime in ('image/webp', 'image/jpeg', 'image/png'));
  alter table photo_blobs add constraint photo_blobs_bytes check (case when stored = 's3' then object_key is not null else bytes is not null and thumb is not null end);
  `,
  // 8: اشتراک. هر دفتر یک پلن و پایان اعتبار دارد؛ دفتر تازه (و دفترهای موجود) ۱۴ روز آزمایشی با پلن «دفتر» می‌گیرند.
  // پرداخت‌ها مال دفترند و پشت RLS؛ برگشت از درگاه شناسهٔ دفتر را در نشانی دارد و ردیف را فقط از راه همان دفتر می‌خواند.
  // amount به ریال، همان که درگاه می‌گیرد. authority شناسهٔ درگاه برای همان پرداخت است.
  `
  alter table offices add column plan text not null default 'office' check (plan ~ '^[a-z]{2,20}$');
  alter table offices add column trial boolean not null default true;
  alter table offices add column expires_at timestamptz not null default now() + interval '14 days';

  create table payments (
    office_id uuid not null default kelid_office() references offices (id),
    id uuid not null,
    plan text not null check (plan ~ '^[a-z]{2,20}$'),
    period text not null check (period in ('month', 'year')),
    amount bigint not null check (amount > 0),
    gateway text not null check (gateway in ('zarinpal', 'dev')),
    authority text check (authority ~ '^[A-Za-z0-9_-]{1,64}$'),
    status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'canceled')),
    ref_id text check (length(ref_id) <= 64),
    card text check (length(card) <= 32),
    created_by uuid not null references users (id),
    created_at timestamptz not null default now(),
    paid_at timestamptz,
    expires_at timestamptz,
    primary key (office_id, id)
  );
  create index payments_recent on payments (office_id, created_at desc);
  alter table payments enable row level security;
  alter table payments force row level security;
  create policy office_isolation on payments
    using (office_id = kelid_office())
    with check (office_id = kelid_office());
  `,
  // 9: پنل فروشنده (تیم بوملک). حساب‌های مدیر فروشنده جدا از کاربران دفترهاست و با رمز + کد دومرحله‌ای وارد می‌شود.
  // دسترسی فروشنده به همهٔ دفترها فقط در تراکنشی است که withVendor (db.ts) پرچم kelid.vendor را برایش روشن کرده؛
  // سیاست‌های تازه کنار office_isolation می‌نشینند و جای آن را نمی‌گیرند. از جدول‌های دادهٔ دفتر (entities، عکس‌ها)
  // چیزی به فروشنده نمی‌رسد. vendor_notes یادداشت‌های پشتیبانی و سابقهٔ تمدید و تعلیق هر دفتر است و دفترها آن را نمی‌بینند.
  // totp_secret خام می‌ماند چون کد هر بار با آن ساخته می‌شود؛ totp_last_step جلوی استفادهٔ دوباره از همان کد را می‌گیرد.
  `
  create function kelid_vendor() returns boolean
    language sql stable
    as $$ select coalesce(current_setting('kelid.vendor', true), '') = 'on' $$;

  alter table offices add column suspended_at timestamptz;
  alter table offices add column suspend_reason text check (length(suspend_reason) between 1 and 500);
  create policy vendor_access on offices
    using (kelid_vendor())
    with check (kelid_vendor());
  create policy vendor_read on payments for select
    using (kelid_vendor());

  create table vendor_admins (
    id uuid primary key,
    phone text not null unique check (phone ~ '^09[0-9]{9}$'),
    name text not null check (length(name) between 1 and 100),
    password_hash text not null,
    totp_secret text not null check (totp_secret ~ '^[A-Z2-7]{32}$'),
    totp_last_step bigint not null default 0,
    failed_logins int not null default 0,
    locked_until timestamptz,
    disabled_at timestamptz,
    last_login_at timestamptz,
    created_at timestamptz not null default now()
  );
  alter table vendor_admins enable row level security;
  alter table vendor_admins force row level security;
  create policy vendor_only on vendor_admins
    using (kelid_vendor())
    with check (kelid_vendor());

  create table vendor_notes (
    office_id uuid not null references offices (id),
    id uuid not null,
    admin_id uuid not null references vendor_admins (id),
    kind text not null check (kind in ('note', 'extend', 'suspend', 'resume')),
    body text not null check (length(body) between 1 and 2000),
    created_at timestamptz not null default now(),
    primary key (office_id, id)
  );
  create index vendor_notes_recent on vendor_notes (office_id, created_at desc);
  alter table vendor_notes enable row level security;
  alter table vendor_notes force row level security;
  create policy vendor_only on vendor_notes
    using (kelid_vendor())
    with check (kelid_vendor());
  `,
  // 10: خبر زنده از خود دیتابیس، تا هیچ راه نوشتنی (مسیر، خط فرمان، دست مدیر) جا نماند.
  // kelid_vendor: «دفتر X عوض شد» برای پنل فروشنده (فقط شناسه؛ داده همچنان از مسیرهای پنل و RLS می‌آید).
  // kelid_live با k=billing: دستگاه‌های همان دفتر همان لحظه مجوز تازه می‌گیرند (تمدید، تعلیق، پرداخت، تغییر پلن).
  // last_seen دستگاه‌ها عمداً خبر نمی‌دهد؛ با هر تمدید توکن عوض می‌شود و پنل را بی‌دلیل شلوغ می‌کرد.
  `
  create function kelid_vendor_notify() returns trigger
    language plpgsql
    as $$
    declare
      r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
    begin
      perform pg_notify('kelid_vendor', r ->> case when tg_table_name = 'offices' then 'id' else 'office_id' end);
      return null;
    end $$;

  create trigger vendor_notify after insert or update or delete on offices for each row execute function kelid_vendor_notify();
  create trigger vendor_notify after insert or update or delete on users for each row execute function kelid_vendor_notify();
  create trigger vendor_notify after insert or update or delete on invites for each row execute function kelid_vendor_notify();
  create trigger vendor_notify after insert or update or delete on payments for each row execute function kelid_vendor_notify();
  create trigger vendor_notify after insert or update or delete on vendor_notes for each row execute function kelid_vendor_notify();

  create function kelid_billing_notify() returns trigger
    language plpgsql
    as $$
    begin
      perform pg_notify('kelid_live', json_build_object('o', new.id, 'k', 'billing')::text);
      return null;
    end $$;

  create trigger billing_notify after update on offices for each row
    when ((old.plan, old.trial, old.expires_at, old.seats, old.suspended_at, old.suspend_reason)
      is distinct from (new.plan, new.trial, new.expires_at, new.seats, new.suspended_at, new.suspend_reason))
    execute function kelid_billing_notify();
  `,
  // 11: ابزار بتا. دفترهای آزمایشی (pilot)، نظر کاربرها از داخل برنامه و خطاهای برنامه روی دستگاه‌ها.
  // هر دو جدول مال دفترند (RLS)؛ پنل فروشنده با kelid_vendor می‌خواند و «رسیدگی شد» می‌زند. خطاها با اثرانگشت یکی می‌شوند
  // تا یک باگ تکراری صد ردیف نسازد.
  `
  alter table offices add column pilot boolean not null default false;

  create table feedback (
    office_id uuid not null default kelid_office() references offices (id),
    id uuid not null,
    user_id uuid not null references users (id),
    kind text not null check (kind in ('problem', 'idea', 'praise')),
    body text not null check (length(body) between 1 and 2000),
    page text not null default '' check (length(page) <= 200),
    app_version text not null default '' check (length(app_version) <= 40),
    platform text not null default '' check (platform in ('', 'web', 'pwa', 'desktop')),
    created_at timestamptz not null default now(),
    done_at timestamptz,
    primary key (office_id, id)
  );
  create index feedback_recent on feedback (created_at desc);
  alter table feedback enable row level security;
  alter table feedback force row level security;
  create policy office_isolation on feedback
    using (office_id = kelid_office())
    with check (office_id = kelid_office());
  create policy vendor_access on feedback
    using (kelid_vendor())
    with check (kelid_vendor());

  create table client_errors (
    office_id uuid not null default kelid_office() references offices (id),
    fingerprint text not null check (fingerprint ~ '^[0-9a-f]{16}$'),
    message text not null check (length(message) between 1 and 500),
    stack text not null default '' check (length(stack) <= 4000),
    page text not null default '' check (length(page) <= 200),
    app_version text not null default '' check (length(app_version) <= 40),
    platform text not null default '' check (platform in ('', 'web', 'pwa', 'desktop')),
    count int not null default 1,
    first_seen timestamptz not null default now(),
    last_seen timestamptz not null default now(),
    resolved_at timestamptz,
    primary key (office_id, fingerprint)
  );
  create index client_errors_recent on client_errors (last_seen desc);
  alter table client_errors enable row level security;
  alter table client_errors force row level security;
  create policy office_isolation on client_errors
    using (office_id = kelid_office())
    with check (office_id = kelid_office());
  create policy vendor_access on client_errors
    using (kelid_vendor())
    with check (kelid_vendor());

  create trigger vendor_notify after insert or update or delete on feedback for each row execute function kelid_vendor_notify();
  create trigger vendor_notify after insert or update or delete on client_errors for each row execute function kelid_vendor_notify();
  `,
  // اشتراک شش‌ماهه، و پلن «دفتر بزرگ» با نفر اضافه: هر پرداخت تعداد نفراتی را که خریده نگه می‌دارد (خالی = همان جای پلن).
  `
  alter table payments drop constraint payments_period_check;
  alter table payments add constraint payments_period_check check (period in ('month', 'half', 'year'));
  alter table payments add column seats int check (seats between 1 and 500);
  `,
  // 13: سقف دستگاه‌های هر دفتر = تعداد نفرات اشتراکش (offices.seats)، وگرنه یک حساب می‌شد چند نفر.
  // ورود از دستگاهی که جا ندارد بلیت کوتاه‌عمری می‌گیرد که با آن یکی از دستگاه‌های دفتر بیرون می‌رود و ورود ادامه پیدا می‌کند.
  // دستگاه‌های اضافهٔ امروز هم بیرون می‌روند؛ تازه‌ترین‌های هر دفتر می‌مانند. جدول دفترها پشت RLS است، پس با پرچم فروشنده خوانده می‌شود.
  `
  create table device_tickets (
    hash bytea primary key,
    user_id uuid not null references users (id),
    name text not null check (length(name) between 1 and 100),
    via_otp boolean not null,
    expires_at timestamptz not null
  );
  select set_config('kelid.vendor', 'on', true);
  update devices d set revoked_at = now()
    from (select d2.id, o.seats, row_number() over (partition by u.office_id order by d2.last_seen_at desc, d2.id desc) as n
            from devices d2 join users u on u.id = d2.user_id join offices o on o.id = u.office_id
           where d2.revoked_at is null) r
   where r.id = d.id and r.n > r.seats;
  select set_config('kelid.vendor', '', true);
  `,
  // 14: پشتیبانی تیکتی. هر تیکت یک موضوع و رشته‌ای از پیام‌ها بین کاربر و تیم بوملک است؛ مال دفتر (RLS) و پنل فروشنده
  // با kelid_vendor پاسخ می‌دهد. unread = پاسخی از تیم بوملک که کاربر هنوز ندیده (نشانِ کنار «پشتیبانی»).
  `
  create table support_tickets (
    office_id uuid not null default kelid_office() references offices (id),
    id uuid not null,
    user_id uuid not null references users (id),
    topic text not null check (topic in ('problem', 'question', 'billing', 'idea')),
    subject text not null check (length(subject) between 1 and 120),
    status text not null default 'open' check (status in ('open', 'answered', 'closed')),
    unread boolean not null default false,
    page text not null default '' check (length(page) <= 200),
    app_version text not null default '' check (length(app_version) <= 40),
    platform text not null default '' check (platform in ('', 'web', 'pwa', 'desktop')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (office_id, id)
  );
  create index support_tickets_recent on support_tickets (updated_at desc);
  create index support_tickets_user on support_tickets (office_id, user_id, updated_at desc);
  alter table support_tickets enable row level security;
  alter table support_tickets force row level security;
  create policy office_isolation on support_tickets
    using (office_id = kelid_office())
    with check (office_id = kelid_office());
  create policy vendor_access on support_tickets
    using (kelid_vendor())
    with check (kelid_vendor());

  create table support_messages (
    office_id uuid not null default kelid_office(),
    id uuid not null,
    ticket_id uuid not null,
    user_id uuid references users (id),
    admin_id uuid references vendor_admins (id),
    body text not null check (length(body) between 1 and 4000),
    created_at timestamptz not null default now(),
    primary key (office_id, id),
    foreign key (office_id, ticket_id) references support_tickets (office_id, id),
    check ((user_id is null) <> (admin_id is null))
  );
  create index support_messages_ticket on support_messages (office_id, ticket_id, created_at);
  alter table support_messages enable row level security;
  alter table support_messages force row level security;
  create policy office_isolation on support_messages
    using (office_id = kelid_office())
    with check (office_id = kelid_office());
  create policy vendor_access on support_messages
    using (kelid_vendor())
    with check (kelid_vendor());

  create trigger vendor_notify after insert or update or delete on support_tickets for each row execute function kelid_vendor_notify();
  `,
  // 15: شهر دفتر؛ فرم فایل از روی آن محله و خیابان پیشنهاد می‌دهد. دفترهای قدیمی ندارند و از تنظیمات انتخابش می‌کنند.
  `
  alter table offices add column city text check (length(city) between 1 and 60);
  `,
  // 16: پیوست پیام‌های پشتیبانی (عکس، PDF، Word/Excel، متن). بایت‌ها یا در خود جدول یا در S3 (object_key)؛ مشخصات همیشه پشت RLS.
  `
  create table support_files (
    office_id uuid not null default kelid_office(),
    id uuid not null,
    ticket_id uuid not null,
    message_id uuid not null,
    name text not null check (length(name) between 1 and 120),
    mime text not null,
    size int not null check (size between 1 and 5000000),
    bytes bytea,
    object_key text,
    created_at timestamptz not null default now(),
    primary key (office_id, id),
    foreign key (office_id, ticket_id) references support_tickets (office_id, id),
    foreign key (office_id, message_id) references support_messages (office_id, id),
    check ((bytes is null) <> (object_key is null))
  );
  create index support_files_ticket on support_files (office_id, ticket_id);
  alter table support_files enable row level security;
  alter table support_files force row level security;
  create policy office_isolation on support_files
    using (office_id = kelid_office())
    with check (office_id = kelid_office());
  create policy vendor_access on support_files
    using (kelid_vendor())
    with check (kelid_vendor());
  `,
  // 17: پلن‌ها و مدت‌های خرید از پنل فروشنده. همه می‌خوانند (برنامه، سایت معرفی، درگاه)، فقط فروشنده می‌نویسد.
  // حذف نرم است (deleted_at): دفترها و پرداخت‌های قدیمی همچنان نام پلن و مدتشان را پیدا می‌کنند.
  // payments.days طول همان خرید است که هنگام رفتن به درگاه ثابت می‌شود؛ عوض شدن مدت در پنل پرداخت در راه را عوض نمی‌کند.
  `
  create table plans (
    id text primary key check (id ~ '^[a-z]{2,20}$'),
    name text not null check (length(name) between 1 and 40),
    blurb text not null default '' check (length(blurb) <= 120),
    seats int not null check (seats between 1 and 500),
    monthly bigint not null check (monthly between 0 and 10000000000),
    extra_monthly bigint check (extra_monthly between 0 and 10000000000),
    extra_max int check (extra_max between 2 and 500),
    features text[] not null default '{}' check (cardinality(features) <= 10),
    badge text check (length(badge) between 1 and 30),
    hidden boolean not null default false,
    sort int not null default 0,
    created_at timestamptz not null default now(),
    deleted_at timestamptz,
    check ((extra_monthly is null) = (extra_max is null)),
    check (extra_max is null or extra_max > seats)
  );
  create table terms (
    id text primary key check (id ~ '^[a-z]{2,20}$'),
    name text not null check (length(name) between 1 and 30),
    months int not null check (months between 1 and 36),
    gift int not null default 0 check (gift between 0 and 24),
    off int not null default 0 check (off between 0 and 90),
    hidden boolean not null default false,
    sort int not null default 0,
    created_at timestamptz not null default now(),
    deleted_at timestamptz
  );
  insert into plans (id, name, blurb, seats, monthly, extra_monthly, extra_max, features, badge, sort) values
    ('solo', 'تک‌نفره', 'برای مشاوری که تنها کار می‌کند', 1, 2000000, null, null,
      array['فایل، مشتری، بازدید و قرارداد در یک‌جا', 'پیدا کردن خودکار فایل جور برای هر مشتری', 'کار کامل بدون اینترنت', 'روی ویندوز، مک و گوشی با هم'], null, 1),
    ('office', 'دفتر', 'برای بیشتر دفترهای املاک', 5, 5000000, null, null,
      array['هر همکار روی دستگاه خودش، همه هماهنگ', 'نقش مدیر و مشاور برای همکاران', 'شمارهٔ مالک فقط برای کسی که مدیر بخواهد', 'همهٔ امکانات پلن تک‌نفره'], 'محبوب‌ترین', 2),
    ('pro', 'دفتر بزرگ', 'برای دفترهای پرهمکار', 10, 9900000, 500000, 50,
      array['تا ۱۰ همکار؛ هر نفر بیشتر ماهی ۵۰۰ هزار تومان', 'دعوت همکار فقط با شمارهٔ موبایل', 'نقش‌ها و دسترسی‌های جدا', 'همهٔ امکانات پلن دفتر'], null, 3);
  insert into terms (id, name, months, gift, off, sort) values
    ('month', 'یک‌ماهه', 1, 0, 0, 1),
    ('half', 'شش‌ماهه', 6, 1, 10, 2),
    ('year', 'یک‌ساله', 12, 2, 15, 3);

  alter table plans enable row level security;
  alter table plans force row level security;
  create policy catalog_read on plans for select using (true);
  create policy vendor_write on plans using (kelid_vendor()) with check (kelid_vendor());
  alter table terms enable row level security;
  alter table terms force row level security;
  create policy catalog_read on terms for select using (true);
  create policy vendor_write on terms using (kelid_vendor()) with check (kelid_vendor());

  alter table payments drop constraint payments_period_check;
  alter table payments add constraint payments_period_check check (period ~ '^[a-z]{2,20}$');
  alter table payments add column days int check (days between 1 and 1200);
  `,
  // دستگاهی که پرداخت کرد؛ اگر پلن تازه دستگاه کمتری بدهد، همین یکی بیرون نمی‌رود.
  `
  alter table payments add column device_id uuid;
  `,
  // ویدیوی ملک (تا ۱ دقیقه) کنار عکس‌ها در همان جدول؛ بندانگشتی‌اش همیشه تصویر است.
  `
  alter table photo_blobs drop constraint photo_blobs_mime_check;
  alter table photo_blobs add constraint photo_blobs_mime_check check (mime in ('image/webp', 'image/jpeg', 'image/png', 'video/mp4', 'video/webm'));
  alter table photo_blobs drop constraint photo_blobs_bytes_check;
  alter table photo_blobs add constraint photo_blobs_bytes_check check (octet_length(bytes) <= case when mime like 'video/%' then 41943040 else 2097152 end);
  `,
  `
  -- نرخ تبدیل رهن و اجارهٔ دفتر: اجارهٔ ماهانهٔ هر ۱۰۰ میلیون تومان ودیعه. خالی یعنی نرخ پیش‌فرض.
  alter table offices add column rent_rate int check (rent_rate between 1 and 100000000);
  `,
  // متن پلن‌ها بی همزه روی «ه» (خواست مهدی). chr(1607) ه است، chr(1620) همزه بالا و chr(1728) شکل یک‌تکه‌اش.
  `
  select set_config('kelid.vendor', 'on', true);
  update plans set
    name = replace(replace(name, chr(1607) || chr(1620), chr(1607)), chr(1728), chr(1607)),
    blurb = replace(replace(blurb, chr(1607) || chr(1620), chr(1607)), chr(1728), chr(1607)),
    badge = replace(replace(badge, chr(1607) || chr(1620), chr(1607)), chr(1728), chr(1607)),
    features = array(select replace(replace(f, chr(1607) || chr(1620), chr(1607)), chr(1728), chr(1607)) from unnest(features) with ordinality as t(f, i) order by i);
  update terms set name = replace(replace(name, chr(1607) || chr(1620), chr(1607)), chr(1728), chr(1607));
  `,
  // ارتقا و تغییر پلن بی پشتیبانی: credit ارزش روزهای استفاده‌نشدهٔ پلن قبلی (ریال) که از مبلغ کم شد.
  // اعتبار بیشتر از قیمت: مبلغ صفر، بی درگاه (gateway = 'credit')، و مازاد اعتبار روز اضافه (days بلندتر).
  `
  alter table payments add column credit bigint not null default 0 check (credit >= 0);
  alter table payments drop constraint payments_amount_check;
  alter table payments add constraint payments_amount_check check (amount >= 0);
  alter table payments drop constraint payments_gateway_check;
  alter table payments add constraint payments_gateway_check check (gateway in ('zarinpal', 'dev', 'credit'));
  alter table payments drop constraint payments_days_check;
  alter table payments add constraint payments_days_check check (days between 1 and 20000);
  `,
  `
  -- نقش‌های قدیمی مطابق نام و ظرفیت به‌صورت خودکار نمایش داده می‌شوند.
  alter table plans add column icon text not null default 'auto'
    check (icon in ('auto','solo','office','large','home','key','crown','gem','towers','pin','briefcase','star','shield','rocket','shop','garden'));
  select set_config('kelid.vendor', 'on', true);
  update plans set hidden = true where id in (
    select id from plans where not hidden and deleted_at is null order by sort, created_at, id offset 3
  );
  select set_config('kelid.vendor', '', true);
  `,
  `
  alter table terms add column gift_days int not null default 0 check (gift_days between 0 and 365);
  alter table plans
    add column discount int not null default 0 check (discount between 0 and 90),
    add column code_off int not null default 0 check (code_off between 0 and 90),
    add column discount_until timestamptz,
    add column code_until timestamptz,
    add column code_hash text,
    add constraint discount_deadline check ((discount = 0) = (discount_until is null)),
    add constraint code_deadline check ((code_off = 0) = (code_until is null)),
    add constraint discount_code_pair check ((code_off = 0) = (code_hash is null));
  `,
  `
  alter table plans drop constraint plans_code_off_check;
  alter table plans add constraint plans_code_off_check check (code_off between 0 and 100);
  alter table payments drop constraint payments_gateway_check;
  alter table payments add constraint payments_gateway_check check (gateway in ('zarinpal', 'dev', 'credit', 'discount'));
  `,
  // دو پیشنهاد سراسری مستقل از ردیف‌های پلن، شامل پلن‌های بعدی هم می‌شوند.
  `
  create table catalog_discounts (
    kind text primary key check (kind in ('public', 'code')),
    off int not null default 0 check (off between 0 and case when kind = 'code' then 100 else 90 end),
    ends_at timestamptz,
    code_hash text,
    check ((off = 0) = (ends_at is null)),
    check ((kind = 'code' and off > 0) = (code_hash is not null))
  );
  insert into catalog_discounts (kind) values ('public'), ('code');
  alter table catalog_discounts enable row level security;
  alter table catalog_discounts force row level security;
  create policy catalog_read on catalog_discounts for select using (kind = 'public' or kelid_office() is not null);
  create policy vendor_write on catalog_discounts using (kelid_vendor()) with check (kelid_vendor());
  `,
  // کدهای قدیمی محدودیتی نداشتند. برای کد جدید پیش‌فرض پنل یک خرید است.
  `
  alter table plans add column code_limit int check (code_limit > 0);
  alter table catalog_discounts add column code_limit int check (kind = 'code' and code_limit > 0 or code_limit is null);
  alter table payments add column code_key text;
  -- کلید وابسته به شماره و نوبت صدور کد است. تغییر دفتر نباید به شماره سهمیه تازه بدهد.
  create table discount_claims (
    usage_key text not null,
    payment_id uuid not null,
    status text not null check (status in ('pending','paid','failed','canceled')),
    reserved_until timestamptz not null,
    primary key (usage_key, payment_id)
  );
  alter table discount_claims enable row level security;
  alter table discount_claims force row level security;
  create policy discount_scope on discount_claims
    using (kelid_office() is not null and usage_key = current_setting('kelid.discount_key', true))
    with check (kelid_office() is not null and usage_key = current_setting('kelid.discount_key', true));

  -- تغییر وضعیت پرداخت و رزرو همیشه در یک تراکنش انجام می‌شود، حتی برای خرید رایگان.
  create function sync_discount_claim() returns trigger language plpgsql as $$
  begin
    perform set_config('kelid.discount_key', new.code_key, true);
    insert into discount_claims (usage_key, payment_id, status, reserved_until)
      values (new.code_key, new.id, new.status, new.created_at + interval '30 minutes')
      on conflict (usage_key, payment_id) do update set status = excluded.status;
    return new;
  end $$;
  create trigger payment_discount after insert or update of status on payments
    for each row when (new.code_key is not null) execute function sync_discount_claim();
  `,
  // فعال‌سازی مدیر جداست تا رمز موقت هرگز مجوز دسترسی به پنل نباشد.
  `
  alter table vendor_admins add column session_version integer not null default 0;
  create table vendor_enrollments (
    phone text primary key check (phone ~ '^09[0-9]{9}$'),
    name text not null check (length(name) between 1 and 100),
    issuer uuid not null references vendor_admins(id),
    temporary_hash text not null,
    setup_hash bytea unique,
    attempts int not null default 0,
    expires_at timestamptz not null
  );
  alter table vendor_enrollments enable row level security;
  alter table vendor_enrollments force row level security;
  create policy vendor_only on vendor_enrollments using (kelid_vendor()) with check (kelid_vendor());
  `,
  // دسترسی‌های قبلی حفظ می‌شوند، بدون واگذاری مدیریت مدیران به حساب‌های قبلی.
  `
  alter table vendor_admins
    add column roles text[] not null default array['offices','payments','plans','tickets','beta'],
    add column revision uuid not null default gen_random_uuid(),
    add column removed_by_owner boolean not null default false;
  alter table vendor_enrollments
    add column roles text[] not null default array['offices','payments','plans','tickets','beta'],
    add column revision uuid not null default gen_random_uuid(),
    add column removed_by_owner boolean not null default false;
  `,
  `
  create table office_feature_usage (
    office_id uuid primary key default kelid_office() references offices(id) on delete cascade,
    voice int not null default 0,
    divar int not null default 0,
    sheypoor int not null default 0
  );
  alter table office_feature_usage enable row level security;
  alter table office_feature_usage force row level security;
  create policy office_only on office_feature_usage
    using (office_id = kelid_office()) with check (office_id = kelid_office());

  create table vendor_devices (
    id uuid primary key default gen_random_uuid(),
    admin_id uuid not null references vendor_admins(id) on delete cascade,
    secret_hash bytea not null unique,
    session_version int not null,
    expires_at timestamptz not null
  );
  create index vendor_devices_expiry on vendor_devices(expires_at);
  alter table vendor_devices enable row level security;
  alter table vendor_devices force row level security;
  create policy vendor_only on vendor_devices using (kelid_vendor()) with check (kelid_vendor());
  `,
  `
  create table mag_posts (
    id uuid primary key,
    author_id uuid not null references vendor_admins(id),
    slug text unique not null,
    title text not null,
    summary text not null,
    category text not null,
    cover text not null,
    cover_alt text not null,
    content jsonb not null,
    seo_title text not null,
    seo_description text not null,
    minutes integer not null,
    revision uuid not null default gen_random_uuid(),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    publish_at timestamptz,
    views integer not null default 0
  );
  create index mag_public on mag_posts(publish_at desc) where publish_at is not null;
  create table mag_images (
    post_id uuid not null references mag_posts(id) on delete cascade,
    name text not null,
    data bytea not null,
    primary key(post_id, name)
  );
  alter table mag_posts enable row level security;
  alter table mag_posts force row level security;
  create policy vendor_only on mag_posts using (kelid_vendor()) with check (kelid_vendor());
  alter table mag_images enable row level security;
  alter table mag_images force row level security;
  create policy vendor_only on mag_images using (kelid_vendor()) with check (kelid_vendor());
  `,
  `
  create table mag_slug_history (
    slug text primary key,
    post_id uuid not null references mag_posts(id) on delete cascade
  );
  alter table mag_slug_history enable row level security;
  alter table mag_slug_history force row level security;
  create policy vendor_only on mag_slug_history using (kelid_vendor()) with check (kelid_vendor());
  `,
  `
  create table mag_videos (
    post_id uuid not null references mag_posts(id) on delete cascade,
    name uuid not null,
    mime text not null check(mime in ('video/mp4','video/webm')),
    data bytea not null,
    primary key(post_id,name)
  );
  alter table mag_videos alter column data set storage external;
  alter table mag_videos enable row level security;
  alter table mag_videos force row level security;
  create policy vendor_only on mag_videos using (kelid_vendor()) with check (kelid_vendor());
  `,
  // Preserve unrelated permissions without granting publishing rights to former editors.
  `
  select set_config('kelid.vendor', 'on', true);
  update vendor_admins set roles=array_replace(roles,'magEditor','magWriter'), revision=gen_random_uuid()
    where 'magEditor'=any(roles);
  -- The invitation revision is part of the temporary password. Keep it and its original expiry.
  update vendor_enrollments set roles=array_replace(roles,'magEditor','magWriter')
    where 'magEditor'=any(roles);
  select set_config('kelid.vendor', '', true);
  `,
  `
  alter table entities drop constraint entities_kind_check;
  alter table entities add constraint entities_kind_check check (kind in ('listing', 'client', 'visit', 'todo', 'deal', 'photo', 'folder'));
  `,
  `
  select set_config('kelid.vendor', 'on', true);
  create function kelid_free(o offices) returns boolean language sql stable as $$
    select o.plan = 'free' or o.expires_at <= now()
  $$;
  create function kelid_free_manager(office uuid) returns uuid language sql stable as $$
    select id from users where office_id = office and role = 'manager' and removed_at is null order by created_at, id limit 1
  $$;
  alter table plans add column free_limit int check (free_limit between 1 and 100000);
  alter table plans add column free_voice int not null default 5 check (free_voice between 0 and 100000);
  alter table plans add column free_links int not null default 10 check (free_links between 0 and 100000);
  alter table office_feature_usage add column saved_voice int not null default 0;
  alter table office_feature_usage add column saved_links int not null default 0;
  create table fill_tickets (
    office_id uuid not null default kelid_office() references offices(id) on delete cascade,
    id uuid not null default gen_random_uuid(),
    user_id uuid not null,
    form text not null check (form in ('listing','client')),
    feature text not null check (feature in ('voice','links')),
    created_at timestamptz not null default now(),
    primary key(office_id, id)
  );
  alter table fill_tickets enable row level security;
  alter table fill_tickets force row level security;
  create policy office_only on fill_tickets using (office_id = kelid_office()) with check (office_id = kelid_office());
  create index fill_ticket_age on fill_tickets(office_id, created_at);
  update terms set gift = 0 where (id = 'half' and gift = 1) or (id = 'year' and gift = 2);
  alter table plans add constraint free_plan_shape check (
    (id = 'free' and free_limit is not null and monthly = 0 and seats = 1 and extra_max is null and not hidden and deleted_at is null)
    or (id <> 'free' and free_limit is null)
  );
  -- Keep all paid IDs and historical receipts. Only the default paid offers change.
  update plans set hidden = true where id = 'solo';
  update plans set name = 'پلاس', monthly = 2000000, seats = 5, extra_monthly = 200000, extra_max = greatest(extra_max, 50),
    features = array['هر همکار روی دستگاه خودش، همه هماهنگ', 'نقش مدیر و مشاور برای همکاران', 'شماره مالک فقط برای کسی که مدیر بخواهد', 'فایل نامحدود، ثبت با صدا و خواندن لینک دیوار و شیپور']
    where id = 'office';
  update plans set name = 'پرو', monthly = 4000000, seats = 10, extra_monthly = 200000, extra_max = greatest(extra_max, 50),
    features = array['دعوت همکار فقط با شماره موبایل', 'نقش‌ها و دسترسی‌های جدا', 'فایل نامحدود، ثبت با صدا و خواندن لینک دیوار و شیپور']
    where id = 'pro';
  insert into plans (id, icon, name, blurb, seats, monthly, features, free_limit, sort)
    values ('free', 'solo', 'رایگان', 'برای استفاده شخصی، بدون محدودیت زمانی', 1, 0,
      array['مدیریت مشتری‌ها و بازدیدها', 'دسترسی آفلاین به فایل‌های ذخیره‌شده'], 15, 0);
  select set_config('kelid.vendor', '', true);
  `,
  `
  -- Only change offers. Existing offices and their purchased seats keep their terms.
  select set_config('kelid.vendor', 'on', true);
  update plans set seats = least(seats, 9),
    extra_max = case when seats < 9 then 9 end,
    extra_monthly = case when seats < 9 then extra_monthly end
    where id = 'office' and coalesce(extra_max, seats) > 9;
  update plans set seats = 10,
    extra_max = case when extra_max > 10 then extra_max end,
    extra_monthly = case when extra_max > 10 then extra_monthly end
    where id = 'pro' and seats < 10;
  alter table plans add constraint paid_plan_capacity check (
    (id <> 'office' or coalesce(extra_max, seats) <= 9) and (id <> 'pro' or seats >= 10)
  );
  select set_config('kelid.vendor', '', true);
  `,
  `
  select set_config('kelid.vendor', 'on', true);
  alter table plans add column annual bigint check (annual between 1000 and 120000000000);
  alter table plans add column file_limit int check (file_limit between 1 and 100000);
  alter table plans drop constraint paid_plan_capacity;
  update plans set free_voice = 0, free_links = 0,
    features = array['مدیریت مشتری‌ها و پوشه‌بندی فایل‌ها', 'دسترسی آفلاین به فایل‌های ذخیره‌شده'] where id = 'free';
  -- Capacity changes apply only to new purchases. Existing seats, payments and renewals are retained.
  update plans set name = 'پرو دفتری', icon = 'briefcase', seats = 5, monthly = 5000000, annual = 50000000,
    extra_monthly = null, extra_max = null, sort = 5, badge = null, blurb = 'همه امکانات برای تیم دو تا پنج نفره',
    features = array['اشتراک فایل و تعیین دسترسی همکاران', 'مدیریت فایل نامحدود و مشتری‌ها', 'ثبت با هوش مصنوعی و خواندن لینک آگهی', 'تطبیق مشتری و ملک', 'تقویم، بازدید، قرارداد و گزارش‌ها', 'دسترسی آفلاین به فایل‌های ذخیره‌شده']
    where id = 'office';
  update plans set name = 'پرو سازمانی', icon = 'towers', seats = 8, monthly = 6000000, annual = 60000000,
    extra_monthly = 750000, extra_max = greatest(50, extra_max), sort = 7, blurb = 'همه امکانات برای دفترهای بزرگ',
    features = array['اشتراک فایل و تعیین دسترسی همکاران', 'مدیریت فایل نامحدود و مشتری‌ها', 'ثبت با هوش مصنوعی و خواندن لینک آگهی', 'تطبیق مشتری و ملک', 'تقویم، بازدید، قرارداد و گزارش‌ها', 'دسترسی آفلاین به فایل‌های ذخیره‌شده']
    where id = 'pro';
  insert into plans (id, icon, name, seats, monthly, annual, file_limit, extra_monthly, extra_max, sort, blurb, features) values
    ('personalplus','gem','پلاس شخصی',1,250000,2000000,200,null,null,2,'برای مدیریت فایل‌های یک مشاور',
      array['مدیریت مشتری‌ها و پوشه‌بندی فایل‌ها','دسترسی آفلاین به فایل‌های ذخیره‌شده']),
    ('personalpro','crown','پرو شخصی',1,1250000,12500000,null,null,null,3,'همه ابزارهای یک مشاور مستقل',
      array['مدیریت فایل نامحدود و مشتری‌ها','ثبت با هوش مصنوعی و خواندن لینک آگهی','تطبیق مشتری و ملک','تقویم، بازدید، قرارداد و گزارش‌ها','دسترسی آفلاین به فایل‌های ذخیره‌شده']),
    ('officeplus','office','پلاس دفتری',5,1000000,10000000,200,null,null,4,'یک مبلغ ثابت برای کل دفتر',
      array['اشتراک فایل بین همکاران','مدیریت مشتری‌ها و پوشه‌بندی فایل‌ها','دسترسی آفلاین به فایل‌های ذخیره‌شده']),
    ('orgplus','large','پلاس سازمانی',8,1400000,14000000,200,175000,50,6,'مدیریت فایل برای دفترهای بزرگ',
      array['اشتراک فایل بین همکاران','مدیریت مشتری‌ها و پوشه‌بندی فایل‌ها','دسترسی آفلاین به فایل‌های ذخیره‌شده']);
  alter table plans add constraint paid_plan_capacity check (
    (id not in ('personalplus','personalpro') or (seats = 1 and extra_max is null)) and
    (id not in ('officeplus','office') or (seats = 5 and extra_max is null)) and
    (id not in ('orgplus','pro') or seats >= 8) and
    ((id in ('personalplus','officeplus','orgplus')) = (file_limit is not null))
  );
  select set_config('kelid.vendor', '', true);
  `,
  // انتقال مصرف و رزرو کدهای خصوصی فعال به حساب دفتر با نگه داشتن مهلت رزرو.
  `
  do $private_code_accounts$
  declare
    p record;
    held_until timestamptz;
  begin
    perform set_config('kelid.vendor', 'on', true);
    for p in
      select pay.office_id, pay.id, pay.code_key, pay.status, pay.created_at,
             encode(sha256(convert_to('office:' || pay.office_id::text || ':' || plan.code_hash, 'UTF8')), 'hex') as account_key
        from payments pay join plans plan on plan.id = pay.plan
       where pay.code_key is not null and pay.status in ('pending', 'paid') and plan.code_until > now()
         and pay.code_key = encode(sha256(convert_to(pay.created_by::text || ':' || plan.code_hash, 'UTF8')), 'hex')
    loop
      perform set_config('kelid.office_id', p.office_id::text, true);
      update payments set code_key = p.account_key
       where office_id = p.office_id and id = p.id and code_key = p.code_key and status = p.status;
      if not found then raise exception 'payment changed during private code migration'; end if;

      perform set_config('kelid.discount_key', p.code_key, true);
      delete from discount_claims where usage_key = p.code_key and payment_id = p.id
        returning reserved_until into held_until;
      perform set_config('kelid.discount_key', p.account_key, true);
      insert into discount_claims (usage_key, payment_id, status, reserved_until)
        values (p.account_key, p.id, p.status, coalesce(held_until, p.created_at + interval '30 minutes'));
    end loop;
    perform set_config('kelid.discount_key', '', true);
    perform set_config('kelid.office_id', '', true);
    perform set_config('kelid.vendor', '', true);
  end $private_code_accounts$;
  `,
  // A verified phone can sign back in before there is an office or a subscription.
  `
  create table pending_signups (
    phone text primary key,
    password_hash text not null,
    failed_logins int not null default 0,
    locked_until timestamptz,
    name text not null default '',
    office_name text not null default '',
    city text not null default '',
    step text not null default 'details' check (step in ('details','trial','join')),
    updated_at timestamptz not null default now()
  );
  alter table signup_tickets add column via_otp boolean not null default true;
  `,
];

/** migrationهای اجرانشده را در یک تراکنش اجرا می‌کند؛ قفل advisory دو نمونهٔ هم‌زمان سرور را پشت هم می‌گذارد. */
export async function migrate(pool: Pool): Promise<number> {
  const db = await pool.connect();
  try {
    await db.query('begin');
    await db.query("select pg_advisory_xact_lock(hashtext('kelid:migrate'))");
    await db.query('create table if not exists schema_migrations (version int primary key, applied_at timestamptz not null default now())');
    const { rows } = await db.query<{ v: number }>('select coalesce(max(version), 0) as v from schema_migrations');
    const from = rows[0]?.v ?? 0;
    for (let i = from; i < migrations.length; i++) {
      await db.query(migrations[i]!);
      await db.query('insert into schema_migrations (version) values ($1)', [i + 1]);
    }
    await db.query('commit');
    return migrations.length - from;
  } catch (e) {
    await db.query('rollback').catch(() => {});
    throw e;
  } finally {
    db.release();
  }
}
