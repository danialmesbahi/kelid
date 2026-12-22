import type { Listing, PropertyKind } from './model';
import { toEnDigits, toFaDigits } from './persian';

const choice = (label: string, ...options: string[]) => ({ label, options });
const measure = (label: string, unit: 'متر' | 'مترمربع' | '' = '') => ({ label, unit });

/** واژه‌ها و واحدهای مشترک فرم، نمایش و اشتراک فایل. خالی یعنی هنوز معلوم نیست. */
export const PROPERTY_FIELDS = {
  condition: choice('وضعیت بنا', 'زمین خالی', 'کلنگی', 'بنای قابل استفاده', 'نیمه‌کاره'),
  landUse: choice('کاربری زمین', 'مسکونی', 'تجاری', 'اداری', 'صنعتی', 'کشاورزی', 'باغ', 'مختلط', 'سایر'),
  boundary: choice('موقعیت بافت', 'داخل بافت', 'خارج بافت', 'چسبیده به بافت'),
  frontage: measure('طول بر', 'متر'),
  passage: measure('عرض گذر', 'متر'),
  permittedFloors: measure('طبقات مجاز'),
  ownership: choice('نوع مالکیت', 'شش‌دانگ', 'مشاع', 'اوقافی', 'تعاونی', 'سایر'),
  deed: choice('نوع سند', 'تک‌برگ', 'دفترچه‌ای', 'قولنامه‌ای', 'بدون سند', 'سایر'),
  direction: choice('جهت ملک', 'شمالی', 'جنوبی', 'شرقی', 'غربی', 'شمالی جنوبی', 'شرقی غربی'),
  plotArea: measure('مساحت زمین', 'مترمربع'),
  yardArea: measure('مساحت حیاط', 'مترمربع'),
  villaStyle: choice('نوع بنا', 'فلت', 'نیم‌پیلوت', 'دوبلکس', 'تریبلکس', 'چندطبقه'),
  villaSetting: choice('موقعیت ویلا', 'مستقل', 'شهرکی'),
  unitsPerFloor: measure('واحد در هر طبقه'),
  flooring: choice('کف‌پوش', 'سرامیک', 'سنگ', 'پارکت', 'لمینت', 'موزاییک', 'موکت', 'سایر'),
  heating: choice('گرمایش', 'پکیج', 'شوفاژ', 'بخاری', 'گرمایش از کف', 'داکت اسپلیت', 'فن‌کویل', 'سایر'),
  cooling: choice('سرمایش', 'کولر آبی', 'کولر گازی', 'اسپلیت', 'داکت اسپلیت', 'چیلر', 'فن‌کویل', 'سایر'),
  restroom: choice('نوع سرویس', 'ایرانی', 'فرنگی', 'ایرانی و فرنگی'),
  shopRight: choice('وضعیت سرقفلی', 'فقط مالکیت', 'فقط سرقفلی', 'مالکیت و سرقفلی'),
  shopPosition: choice('محل مغازه', 'بر خیابان', 'داخل پاساژ', 'بازار', 'داخل کوچه', 'سایر'),
  height: measure('ارتفاع سقف', 'متر'),
  mezzanine: measure('مساحت نیم‌طبقه', 'مترمربع'),
  officeType: choice('وضعیت اداری', 'سند اداری', 'موقعیت اداری'),
  rooms: measure('تعداد اتاق کار'),
};

export type PropertyKey = keyof typeof PROPERTY_FIELDS;
export type PropertyDetails = Partial<Record<PropertyKey, string | number>>;
export type PropertyInputs = Partial<Record<PropertyKey, string>>;

const climate = ['flooring', 'heating', 'cooling', 'restroom'] as const;
export const PROPERTY_GROUPS: Record<PropertyKind, { main: PropertyKey[]; more: PropertyKey[] }> = {
  apartment: { main: ['unitsPerFloor', 'direction', 'deed'], more: ['ownership', ...climate] },
  villa: { main: ['plotArea', 'yardArea', 'villaStyle', 'villaSetting'], more: ['deed', 'ownership', 'direction', ...climate] },
  land: { main: ['condition', 'landUse', 'frontage', 'passage', 'permittedFloors'], more: ['boundary', 'ownership', 'direction'] },
  shop: { main: ['shopRight', 'shopPosition', 'frontage', 'height', 'mezzanine'], more: ['deed', 'flooring', 'heating', 'cooling'] },
  office: { main: ['officeType', 'rooms', 'unitsPerFloor'], more: ['deed', 'direction', ...climate] },
};

export function areaLabel(kind: PropertyKind) {
  return kind === 'villa' ? 'متراژ زیربنا' : kind === 'land' ? 'متراژ زمین' : 'متراژ';
}

export function detailLabel(key: PropertyKey) {
  const field = PROPERTY_FIELDS[key];
  return 'unit' in field && field.unit ? `${field.label} (${field.unit})` : field.label;
}

export function detailOptions(options: string[]) {
  return [{ value: '', label: 'نامشخص' }, ...options.map((value) => ({ value, label: value }))];
}

export function detailInputs(details?: PropertyDetails): PropertyInputs {
  return Object.fromEntries(Object.entries(details ?? {}).map(([k, v]) => [k, String(v)]));
}

function validValue(key: PropertyKey, value: unknown) {
  const field = PROPERTY_FIELDS[key];
  if ('options' in field) return typeof value === 'string' && field.options.includes(value);
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return false;
  return field.unit ? value < 1_000_000 && Math.round(value * 100) / 100 === value : Number.isInteger(value) && value < 1000;
}

export function isPropertyDetails(value: unknown): value is PropertyDetails {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.entries(value).every(([k, v]) => Object.hasOwn(PROPERTY_FIELDS, k) && validValue(k as PropertyKey, v));
}

/** یک مقدار نامعتبر نباید بقیه مشخصات درست پیش‌نویس را حذف کند. */
export function cleanPropertyDetails(value: unknown, kind?: PropertyKind): PropertyDetails | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const group = kind && PROPERTY_GROUPS[kind];
  const keys = group ? [...group.main, ...group.more] : Object.keys(PROPERTY_FIELDS) as PropertyKey[];
  const result: PropertyDetails = {};
  for (const key of keys) {
    const item = (value as PropertyDetails)[key];
    if (item !== undefined && validValue(key, item)) result[key] = item;
  }
  return Object.keys(result).length ? result : undefined;
}

export function fillDetailInputs(current: PropertyInputs, kind: PropertyKind, values?: PropertyDetails): PropertyInputs {
  const valid = cleanPropertyDetails(values, kind);
  return valid ? { ...current, ...detailInputs(valid) } : current;
}

/** هنگام تغییر نوع فقط فیلدهای مربوط به نوع جدید در فایل می‌مانند. */
export function parsePropertyInputs(kind: PropertyKind, inputs: PropertyInputs) {
  const { main, more } = PROPERTY_GROUPS[kind];
  const details: PropertyDetails = {};
  const errors: PropertyInputs = {};
  for (const key of [...main, ...more]) {
    const text = inputs[key]?.trim();
    if (!text) continue;
    const field = PROPERTY_FIELDS[key];
    const value = 'options' in field ? text : Number(toEnDigits(text).replace(/[٫/,،]/g, '.'));
    if (validValue(key, value)) details[key] = value;
    else errors[key] = `${field.label} را درست وارد کنید.`;
  }
  return { details: Object.keys(details).length ? details : undefined, errors };
}

export function propertyDraftChips(values?: PropertyDetails): string[] {
  const details = cleanPropertyDetails(values);
  if (!details) return [];
  return (Object.keys(details) as PropertyKey[]).map((key) => {
    const field = PROPERTY_FIELDS[key];
    const unit = 'unit' in field && field.unit ? ' ' + field.unit : '';
    return field.label + ' ' + toFaDigits(String(details[key])).replace('.', '٫') + unit;
  });
}

export function propertyFacts({ kind, propertyDetails }: Pick<Listing, 'kind' | 'propertyDetails'>): Array<[string, string]> {
  if (!propertyDetails) return [];
  const { main, more } = PROPERTY_GROUPS[kind];
  const rows: Array<[string, string]> = [];
  for (const key of [...main, ...more]) {
    const v = propertyDetails[key];
    if (v === undefined) continue;
    const field = PROPERTY_FIELDS[key];
    const unit = 'unit' in field && field.unit ? ' ' + field.unit : '';
    rows.push([field.label, typeof v === 'number' ? toFaDigits(String(v)).replace('.', '٫') + unit : v]);
  }
  return rows;
}
