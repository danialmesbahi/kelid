import type { PropertyKind } from '@kelid/core';
// تصویرهای اختصاصی برنامه (صفحه‌های خالی): AVIF برای مرورگرهای تازه و WebP برای بقیه، هر کدام در دو پهنا.
// فقط نشانی فایل‌ها در باندل است؛ خود تصویر با نمایش فهرست خالی درخواست می‌شود.
const files = import.meta.glob<string>('./art/*.{avif,webp}', { eager: true, query: '?url', import: 'default' });
const covers = import.meta.glob<string>('./art/covers/*.{avif,webp}', { eager: true, query: '?url', import: 'default' });

export type ArtName = 'empty-files' | 'empty-clients';

const WIDTHS = [320, 640];

function set(name: ArtName, ext: 'avif' | 'webp', widths: number[]) {
  return widths.map((w) => `${files[`./art/${name}-${w}.${ext}`]} ${w}w`).join(', ');
}

/** sizes پهنای نمایش را به مرورگر می‌گوید تا کوچک‌ترین فایل کافی را بردارد. */
export function Art({ name, sizes, alt = '', className = '', eager = false }: { name: ArtName; sizes: string; alt?: string; className?: string; eager?: boolean }) {
  return (
    <picture className={`art ${className}`}>
      <source type="image/avif" srcSet={set(name, 'avif', WIDTHS)} sizes={sizes} />
      {/* هر دو قالب روی source تا وب‌کیت پیش از انتخاب AVIF، فایل WebP را هم نگیرد. */}
      <source type="image/webp" srcSet={set(name, 'webp', WIDTHS)} sizes={sizes} />
      <img
        width={640}
        height={640}
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding={eager ? 'sync' : 'async'}
        draggable={false}
      />
    </picture>
  );
}

// عکس پیش‌فرض هر نوع ملک در سه پهنا: بندانگشتی، کارت، و نمایش تمام‌صفحه.
const COVER_WIDTHS = [320, 640, 1280];

function coverSet(v: PropertyKind, ext: 'avif' | 'webp') {
  return COVER_WIDTHS.map((w) => `${covers[`./art/covers/cover-${v}-${w}.${ext}`]} ${w}w`).join(', ');
}

/** عکس پیش‌فرض وقتی کاربر برای فایل عکسی نگذاشته؛ همیشه قاب پدر را پر می‌کند. */
export function CoverArt({ kind, sizes, eager = false }: { kind: PropertyKind; sizes: string; eager?: boolean }) {
  return (
    <picture className="ph-art">
      <source type="image/avif" srcSet={coverSet(kind, 'avif')} sizes={sizes} />
      <img
        src={covers[`./art/covers/cover-${kind}-640.webp`]}
        srcSet={coverSet(kind, 'webp')}
        sizes={sizes}
        width={1280}
        height={853}
        alt=""
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        draggable={false}
      />
    </picture>
  );
}

/** نشانی عکس پیش‌فرض بزرگ نوع ملک؛ برای کارت تصویری فایلی که عکس ندارد. */
export function coverArtUrl(kind: PropertyKind): string | undefined {
  return covers[`./art/covers/cover-${kind}-1280.webp`];
}
