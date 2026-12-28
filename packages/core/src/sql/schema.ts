import type { SqlDriver } from './driver';

const createListingFolders = `
  CREATE TABLE IF NOT EXISTS listing_folders (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    listing_ids TEXT NOT NULL DEFAULT '[]',
    created_by TEXT,
    sample INTEGER NOT NULL DEFAULT 0,
    deleted INTEGER NOT NULL DEFAULT 0
  );
  DELETE FROM meta WHERE key = 'sync_cursor';
  `;

/**
 * مهاجرت‌های دیتابیس، به ترتیب. هر نسخهٔ برنامه فقط مهاجرت‌های تازه را اجرا می‌کند.
 * هرگز مهاجرت قبلی را ویرایش نکنید؛ همیشه یک مورد تازه اضافه کنید.
 */
export const migrations: string[] = [
  /* 1: جدول‌های پایه */ `
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

  CREATE TABLE IF NOT EXISTS listings (
    id TEXT PRIMARY KEY,
    plaque INTEGER,
    deal TEXT NOT NULL,
    status TEXT NOT NULL,
    kind TEXT NOT NULL,
    neighborhood TEXT NOT NULL,
    street TEXT NOT NULL DEFAULT '',
    address TEXT,
    area INTEGER NOT NULL,
    bedrooms INTEGER NOT NULL DEFAULT 0,
    floor INTEGER,
    floors_total INTEGER,
    year_built INTEGER,
    features TEXT NOT NULL DEFAULT '[]',
    price_total INTEGER,
    price_deposit INTEGER,
    price_rent INTEGER,
    negotiable INTEGER NOT NULL DEFAULT 1,
    description TEXT,
    owner_name TEXT NOT NULL DEFAULT '',
    owner_phone TEXT NOT NULL DEFAULT '',
    owner_best_time TEXT,
    cover TEXT NOT NULL DEFAULT 'f',
    photo_count INTEGER NOT NULL DEFAULT 0,
    search TEXT NOT NULL DEFAULT '',
    sample INTEGER NOT NULL DEFAULT 0,
    deleted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS listings_deal ON listings(deal) WHERE deleted = 0;
  CREATE INDEX IF NOT EXISTS listings_created ON listings(created_at) WHERE deleted = 0;
  CREATE UNIQUE INDEX IF NOT EXISTS listings_plaque ON listings(plaque) WHERE plaque IS NOT NULL;

  CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    need TEXT NOT NULL,
    temperature TEXT NOT NULL DEFAULT 'warm',
    waiting INTEGER NOT NULL DEFAULT 0,
    last_contact_at TEXT NOT NULL,
    search TEXT NOT NULL DEFAULT '',
    sample INTEGER NOT NULL DEFAULT 0,
    deleted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS visits (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    listing_id TEXT,
    client_id TEXT,
    done INTEGER NOT NULL DEFAULT 0,
    sample INTEGER NOT NULL DEFAULT 0,
    deleted INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS visits_start ON visits(starts_at) WHERE deleted = 0;

  CREATE TABLE IF NOT EXISTS todos (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    position INTEGER NOT NULL DEFAULT 0,
    sample INTEGER NOT NULL DEFAULT 0,
    deleted INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );

  /* صف ارسال برای همگام‌سازی با سرور (فاز ۲). هر تغییر محلی اینجا هم ثبت می‌شود. */
  CREATE TABLE IF NOT EXISTS outbox (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    entity TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    op TEXT NOT NULL,
    payload TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  `,
  /* 2: عکس فایل‌ها؛ داخل همین دیتابیس تا روی ویندوز رمزگذاری شوند و با همگام‌سازی جابه‌جا شوند */ `
  CREATE TABLE IF NOT EXISTS photos (
    id TEXT PRIMARY KEY,
    listing_id TEXT NOT NULL,
    ord INTEGER NOT NULL DEFAULT 0,
    mime TEXT NOT NULL,
    w INTEGER NOT NULL,
    h INTEGER NOT NULL,
    bytes BLOB NOT NULL,
    thumb BLOB NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS photos_listing ON photos(listing_id, ord) WHERE deleted = 0;
  `,
  /* 3: یادداشت داخلی برای مشتری */ `
  ALTER TABLE clients ADD COLUMN notes TEXT;
  `,
  /* 4: معامله‌ها و قراردادها (خط معامله) */ `
  CREATE TABLE IF NOT EXISTS deals (
    id TEXT PRIMARY KEY,
    listing_id TEXT NOT NULL,
    client_id TEXT,
    stage TEXT NOT NULL,
    price INTEGER,
    rent INTEGER,
    commission_buyer INTEGER,
    commission_seller INTEGER,
    checklist TEXT NOT NULL DEFAULT '[]',
    due_day TEXT,
    notes TEXT,
    closed_at TEXT,
    sample INTEGER NOT NULL DEFAULT 0,
    deleted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS deals_listing ON deals(listing_id) WHERE deleted = 0;
  `,
  /* 5: همگام‌سازی؛ زمان منطقی (HLC) هر تغییر تا ادغام بین دستگاه‌ها ترتیب درست داشته باشد */ `
  ALTER TABLE outbox ADD COLUMN hlc TEXT;
  CREATE INDEX IF NOT EXISTS outbox_entity ON outbox(entity_id);
  `,
  /* 6: بایت عکس‌ها هم همگام می‌شوند. blob_state: ۰ = هنوز به سرور نرفته، ۱ = سرور هم دارد، ۲ = مشخصاتش از سرور آمده و بایت‌ها در راه است */ `
  ALTER TABLE photos ADD COLUMN blob_state INTEGER NOT NULL DEFAULT 0;
  CREATE INDEX IF NOT EXISTS photos_blob ON photos(blob_state) WHERE blob_state <> 1;
  `,
  /* 7: فایل و مشتری خصوصی (فقط ثبت‌کننده می‌بیند). همهٔ رکوردهای قبلی عمومی می‌مانند. */ `
  ALTER TABLE listings ADD COLUMN private INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE listings ADD COLUMN created_by TEXT;
  ALTER TABLE clients ADD COLUMN private INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE clients ADD COLUMN created_by TEXT;
  `,
  /* 8: شمارهٔ واحد فایل */ `
  ALTER TABLE listings ADD COLUMN unit INTEGER;
  `,
  /* 9: نسخهٔ بندانگشتی؛ ۱ = قدیمی (۴۰۰ پیکسل، روی کارت‌ها تار) که از روی عکس کامل دوباره ساخته می‌شود، ۲ = ۸۰۰ پیکسل */ `
  ALTER TABLE photos ADD COLUMN thumb_v INTEGER NOT NULL DEFAULT 1;
  CREATE INDEX IF NOT EXISTS photos_old_thumb ON photos(ord) WHERE thumb_v < 2;
  `,
  /* 10: جای ملک روی نقشه (عرض و طول جغرافیایی) */ `
  ALTER TABLE listings ADD COLUMN lat REAL;
  ALTER TABLE listings ADD COLUMN lng REAL;
  `,
  /* 11: نسخه‌های قدیمی پوشه نمی‌گرفتند؛ یک بار پوشه‌های دستگاه‌های دیگر هم دریافت شوند. */ createListingFolders,
  /* 12: ممکن است دستگاه قدیمی هنگام دریافت فایل، عنوان تازه را نادیده گرفته باشد. */ `
  DELETE FROM meta WHERE key = 'sync_cursor';
  `,
];

export async function migrate(db: SqlDriver): Promise<void> {
  const [row] = await db.all<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  for (let v = current; v < migrations.length; v++) {
    await db.execScript(`BEGIN; ${migrations[v]} PRAGMA user_version = ${v + 1}; COMMIT;`);
  }
  // نسخه‌های آزمایشی شاخه‌های دیگر ممکن است شمارهٔ migration را زودتر مصرف کرده یا همین ستون‌ها را با شمارهٔ دیگری ساخته باشند؛ ستون‌های جاافتاده را دوباره می‌سازیم.
  // نرخ تبدیل، شهر و مشخصات اختصاصی ملک شمارهٔ migration ندارند و فقط از همین راه ساخته می‌شوند.
  if (current >= 11 && !(await db.all('PRAGMA table_info(listing_folders)')).length) {
    await db.execScript(`BEGIN; ${createListingFolders} COMMIT;`);
  }
  await ensureColumns(db, 'listing_folders', { color: 'TEXT' });
  await ensureColumns(db, 'listings', { lat: 'REAL', lng: 'REAL', convert_rate: 'INTEGER', city: 'TEXT', property_details: 'TEXT', title: 'TEXT' });
}

async function ensureColumns(db: SqlDriver, table: string, columns: Record<string, string>): Promise<void> {
  const have = new Set((await db.all<{ name: string }>(`PRAGMA table_info(${table})`)).map((c) => c.name));
  const missing = Object.entries(columns).filter(([name]) => !have.has(name));
  if (!missing.length) return;
  await db.execScript(`BEGIN; ${missing.map(([name, type]) => `ALTER TABLE ${table} ADD COLUMN ${name} ${type};`).join(' ')} COMMIT;`);
}
