import type { PropertyDetails } from './propertyDetails';

/** نوع معامله؛ رنگ پلاک فایل از همین می‌آید. */
export type DealType = 'sale' | 'rent' | 'full';

export type ListingStatus = 'active' | 'reserved' | 'negotiating' | 'closed' | 'archived';

export type PropertyKind = 'apartment' | 'villa' | 'shop' | 'office' | 'land';

/** قیمت‌ها همیشه به تومان و به‌صورت عدد صحیح ذخیره می‌شوند. */
export interface Price {
  /** فروش: قیمت کل */
  total?: number;
  /** رهن و اجاره یا رهن کامل */
  deposit?: number;
  /** رهن و اجاره */
  monthlyRent?: number;
}

export const maxListingTitle = 80;

/** عنوان دستی یک خط است. خالی گذاشتن آن عنوان خودکار ملک را برمی‌گرداند. */
export function normalizeListingTitle(value?: string): string | undefined {
  // عنوان طولانی ممکن است درست وسط یک ایموجی بریده شود. نیمهٔ ناقص و نویسهٔ صفر در JSONB ذخیره نمی‌شوند.
  const title = value?.replaceAll('\0', '').replace(/\s+/g, ' ').trim().slice(0, maxListingTitle).replace(/[\ud800-\udfff]/gu, '').trimEnd();
  return title && /[^\s\u200b-\u200f\ufeff]/.test(title) ? title : undefined;
}

/** نقطه‌ای روی نقشه (درجه، WGS84). */
export interface GeoPoint {
  lat: number;
  lng: number;
}

/** یک «فایل» ملک. */
export interface Listing {
  id: string;
  title?: string;
  /** شمارهٔ پلاک که سرور می‌دهد؛ تا اولین همگام‌سازی خالی است. */
  plaque: number | null;
  deal: DealType;
  status: ListingStatus;
  kind: PropertyKind;
  /** شهر ملک، همان برچسب فهرست شهرها («بوشهر» یا «کنگان (بوشهر)»). نبودنش (فایل‌های قدیمی) یعنی شهر دفتر. */
  city?: string;
  neighborhood: string;
  street: string;
  /** نشانی کامل؛ فقط برای دفتر. */
  address?: string;
  area: number;
  bedrooms: number;
  floor?: number;
  floorsTotal?: number;
  /** شمارهٔ واحد در ساختمان؛ مثل نشانی کامل فقط برای دفتر. */
  unit?: number;
  yearBuilt?: number;
  /** جای ملک روی نقشه؛ مثل نشانی کامل فقط برای دفتر. */
  location?: GeoPoint;
  propertyDetails?: PropertyDetails;
  features: string[];
  price: Price;
  /** رهن و اجاره / رهن کامل: قابل تبدیل با این نرخ (اجارهٔ ماهانهٔ هر ۱۰۰ میلیون تومان ودیعه). نبودنش یعنی تبدیل نمی‌شود. */
  convertRate?: number;
  negotiable: boolean;
  description?: string;
  owner: { name: string; phone: string; bestTime?: string };
  /** شناسهٔ تصویرسازی جای عکس تا وقتی عکس واقعی نیامده. */
  cover: 'f' | 'g' | 'i' | 'j';
  photoCount: number;
  /** خصوصی: فقط کسی که ثبتش کرده می‌بیند. نبودنش یعنی عمومی (همهٔ دفتر)؛ فایل‌های قدیمی همه عمومی‌اند. */
  private?: boolean;
  /** شناسهٔ کاربری که ثبتش کرد؛ سرور تعیینش می‌کند. رکوردهای قدیمی و برنامهٔ بی‌حساب ندارند. */
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

/** فقط ارجاع به فایل‌ها؛ حذف پوشه، دسترسی و محتوای هیچ ملکی را تغییر نمی‌دهد. */
export interface ListingFolder {
  id: string;
  color?: string;
  name: string;
  listingIds: string[];
  createdBy?: string;
}

/** عکس یک فایل؛ عکس اول (کمترین ord) کاور فایل است. خود بایت‌ها جدا خوانده می‌شوند. */
export interface Photo {
  id: string;
  listingId: string;
  ord: number;
  mime: string;
  width: number;
  height: number;
  createdAt: string;
}

export type ClientTemperature = 'hot' | 'warm' | 'cold';

export interface ClientLocation extends GeoPoint {
  label: string;
  hood?: string;
}

export interface ClientNeed {
  deal: DealType;
  kinds: PropertyKind[];
  neighborhoods: string[];
  locations?: ClientLocation[];
  areaMin?: number;
  areaMax?: number;
  bedroomsMin?: number;
  /** فروش: حداکثر قیمت کل. رهن و اجاره: حداکثر ودیعه. رهن کامل: حداکثر مبلغ رهن. */
  budgetMax?: number;
  /** فقط رهن و اجاره: حداکثر اجارهٔ ماهانه. */
  rentMax?: number;
}

export interface Client {
  id: string;
  name: string;
  phone: string;
  need: ClientNeed;
  temperature: ClientTemperature;
  waitingForNews: boolean;
  lastContactAt: string;
  /** یادداشت داخلی دفتر دربارهٔ مشتری. */
  notes?: string;
  /** مثل فایل: خصوصی فقط برای کسی که ثبتش کرده. */
  private?: boolean;
  createdBy?: string;
  createdAt: string;
}

export type VisitKind = 'visit' | 'call' | 'signing' | 'task';

export interface Visit {
  id: string;
  kind: VisitKind;
  title: string;
  startsAt: string;
  endsAt: string;
  listingId?: string;
  clientId?: string;
  done: boolean;
}

export interface Todo {
  id: string;
  title: string;
  detail: string;
  /** دکمهٔ میانبر کنار کار؛ کارهایی که خود مشاور می‌نویسد معمولاً ندارند. */
  action?: 'sms' | 'call' | 'camera';
  done: boolean;
}

/** مرحلهٔ یک معامله؛ «منصرف شد» از خط معامله بیرون می‌رود ولی پاک نمی‌شود. */
export type DealStage = 'talking' | 'deposit' | 'signed' | 'done' | 'lost';

/** معاملهٔ یک فایل با یک مشتری؛ مبلغ‌ها به تومان. */
export interface Deal {
  id: string;
  listingId: string;
  clientId?: string;
  stage: DealStage;
  /** فروش: قیمت توافقی. رهن و اجاره یا رهن کامل: ودیعه. */
  price?: number;
  /** فقط رهن و اجاره: اجارهٔ ماهانه */
  rent?: number;
  /** کمیسیون از خریدار یا مستأجر */
  commissionBuyer?: number;
  /** کمیسیون از فروشنده یا موجر */
  commissionSeller?: number;
  /** شناسهٔ موارد انجام‌شدهٔ چک‌لیست قرارداد (DEAL_CHECKLIST) */
  checklist: string[];
  /** روز محضر یا امضا (کلید روز yyyy-mm-dd) */
  dueDay?: string;
  notes?: string;
  /** وقتی به «تمام شد» رسید؛ برای درآمد ماه */
  closedAt?: string;
  createdAt: string;
  updatedAt: string;
}
