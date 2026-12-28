import { maxListingTitle, normalizeListingTitle } from '../model';
import { isPropertyDetails } from '../propertyDetails';
import { isFolderColor, maxFolderName, maxFolderSize } from '../listingBrowser';
import { completeMobile } from '../persian';
import type { SyncKind } from './types';

// داده‌ای که از سرور می‌آید را دستگاه دیگری نوشته؛ هر فیلد قبل از رسیدن به دیتابیس و صفحه‌ها بررسی می‌شود.
// فیلد نامعتبر نادیده گرفته می‌شود (نه کل رکورد)، تا یک نسخهٔ خراب برنامه دادهٔ بقیه را از کار نیندازد.
type Check = (v: unknown) => boolean;

const str: Check = (v) => typeof v === 'string' && v.length <= 20_000;
const optStr: Check = (v) => v === null || str(v);
const num: Check = (v) => typeof v === 'number' && Number.isFinite(v);
const optNum: Check = (v) => v === null || num(v);
const bool: Check = (v) => typeof v === 'boolean';
const oneOf = (...xs: string[]): Check => (v) => typeof v === 'string' && xs.includes(v);
const strList: Check = (v) => Array.isArray(v) && v.length <= 200 && v.every(str);
// required: کلیدهایی که صفحه‌ها بی‌آن‌ها از کار می‌افتند؛ نبودشان یعنی کل فیلد نامعتبر است.
const obj = (shape: Record<string, Check>, required: string[] = []): Check => (v) =>
  typeof v === 'object' &&
  v !== null &&
  !Array.isArray(v) &&
  required.every((k) => k in v) &&
  Object.entries(v).every(([k, x]) => shape[k]?.(x) ?? false);
const deal = oneOf('sale', 'rent', 'full');
const propertyKind = oneOf('apartment', 'villa', 'shop', 'office', 'land');
const clientLocation = obj({
  lat: (v) => num(v) && Math.abs(v as number) <= 90,
  lng: (v) => num(v) && Math.abs(v as number) <= 180,
  label: (v) => typeof v === 'string' && !!v.trim() && v.length <= 500,
  hood: (v) => typeof v === 'string' && v.length <= 200,
}, ['lat', 'lng', 'label']);

const SPECS: Record<SyncKind, Record<string, Check>> = {
  listing: {
    title: (v) => v === null || (typeof v === 'string' && v.length <= maxListingTitle),
    deal,
    status: oneOf('active', 'reserved', 'negotiating', 'closed', 'archived'),
    kind: propertyKind,
    city: optStr,
    neighborhood: str,
    street: str,
    address: optStr,
    area: num,
    bedrooms: num,
    floor: optNum,
    floorsTotal: optNum,
    unit: optNum,
    convertRate: optNum,
    yearBuilt: optNum,
    location: (v) => v === null || (obj({ lat: num, lng: num }, ['lat', 'lng'])(v) && Math.abs((v as { lat: number }).lat) <= 90 && Math.abs((v as { lng: number }).lng) <= 180),
    propertyDetails: (v) => v === null || isPropertyDetails(v),
    features: strList,
    price: obj({ total: optNum, deposit: optNum, monthlyRent: optNum }),
    negotiable: bool,
    description: optStr,
    owner: obj({ name: str, phone: str, bestTime: optStr }),
    cover: oneOf('f', 'g', 'i', 'j'),
    plaque: (v) => v === null || (Number.isInteger(v) && (v as number) > 0),
    private: bool,
    createdBy: str,
    createdAt: str,
    updatedAt: str,
    deleted: bool,
  },
  client: {
    name: str,
    phone: str,
    // نیاز بی نوع ملک یا محله صفحه‌ها و ذخیره را از کار می‌انداخت و همگام‌سازی کل دفتر را روی هر دستگاه متوقف می‌کرد.
    need: obj({
      deal,
      kinds: (v) => Array.isArray(v) && v.every(propertyKind),
      neighborhoods: strList,
      locations: (v) => Array.isArray(v) && v.length <= 200 && v.every(clientLocation),
      areaMin: optNum,
      areaMax: optNum,
      bedroomsMin: optNum,
      budgetMax: optNum,
      rentMax: optNum,
    }, ['deal', 'kinds', 'neighborhoods']),
    temperature: oneOf('hot', 'warm', 'cold'),
    waitingForNews: bool,
    lastContactAt: str,
    notes: optStr,
    private: bool,
    createdBy: str,
    createdAt: str,
    deleted: bool,
  },
  visit: {
    kind: oneOf('visit', 'call', 'signing', 'task'),
    title: str,
    startsAt: str,
    endsAt: str,
    listingId: optStr,
    clientId: optStr,
    done: bool,
    deleted: bool,
  },
  folder: {
    color: isFolderColor,
    name: (v) => typeof v === 'string' && !!v.trim() && v.length <= maxFolderName,
    listingIds: (v) => Array.isArray(v) && v.length <= maxFolderSize && v.every((id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id)),
    createdBy: str,
    deleted: bool,
  },
  todo: {
    title: str,
    detail: str,
    action: (v) => v === null || v === '' || oneOf('sms', 'call', 'camera')(v),
    done: bool,
    deleted: bool,
  },
  deal: {
    listingId: str,
    clientId: optStr,
    stage: oneOf('talking', 'deposit', 'signed', 'done', 'lost'),
    price: optNum,
    rent: optNum,
    commissionBuyer: optNum,
    commissionSeller: optNum,
    checklist: strList,
    dueDay: optStr,
    notes: optStr,
    closedAt: optStr,
    createdAt: str,
    updatedAt: str,
    deleted: bool,
  },
  photo: {
    listingId: (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v),
    ord: num,
    mime: oneOf('image/webp', 'image/jpeg', 'image/png', 'video/mp4', 'video/webm'),
    width: num,
    height: num,
    createdAt: str,
    deleted: bool,
  },
};

/** فیلدهایی که یک رکورد تازه حتماً باید داشته باشد تا در دیتابیس محلی ساخته شود. */
export const REQUIRED: Record<SyncKind, readonly string[]> = {
  listing: ['deal', 'status', 'kind', 'neighborhood', 'area', 'createdAt'],
  client: ['name', 'need', 'createdAt'],
  visit: ['kind', 'title', 'startsAt', 'endsAt'],
  folder: ['name', 'listingIds'],
  todo: ['title'],
  deal: ['listingId', 'stage', 'createdAt'],
  photo: ['listingId', 'mime', 'width', 'height', 'createdAt'],
};

export function sanitizeFields(kind: SyncKind, fields: Record<string, unknown>): Record<string, unknown> {
  const spec = SPECS[kind];
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) if (Object.hasOwn(spec, k) && spec[k]?.(v)) out[k] = v;
  if (kind === 'client' && typeof out.phone === 'string') out.phone = completeMobile(out.phone);
  if (kind === 'listing' && typeof out.title === 'string') out.title = normalizeListingTitle(out.title) ?? null;
  if (kind === 'listing' && out.owner) {
    const owner = out.owner as Record<string, unknown>;
    if (typeof owner.phone === 'string') out.owner = { ...owner, phone: completeMobile(owner.phone) };
  }
  return out;
}

/** null یعنی «خالی شد»؛ در مدل برنامه همان undefined است. */
export const orUndef = <T>(v: T | null | undefined): T | undefined => (v === null ? undefined : v);
