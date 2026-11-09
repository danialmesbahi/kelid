// تصویرهای اختصاصی برنامه (صفحه‌های خالی): AVIF برای مرورگرهای تازه و WebP برای بقیه، هر کدام در دو پهنا.
// فقط نشانی فایل‌ها در باندل است؛ خود تصویر تنبل و تنها وقتی دیده شود بار می‌شود.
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
      <img
        src={files[`./art/${name}-${WIDTHS[0]}.webp`]}
        srcSet={set(name, 'webp', WIDTHS)}
        sizes={sizes}
        width={640}
        height={640}
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        draggable={false}
      />
    </picture>
  );
}

export type CoverVariant = 'f' | 'g' | 'i' | 'j';

// عکس پیش‌فرض فایل‌ها در سه پهنا: بندانگشتی، کارت، و نمایش تمام‌صفحه.
const COVER_WIDTHS = [320, 640, 1280];

function coverSet(v: CoverVariant, ext: 'avif' | 'webp') {
  return COVER_WIDTHS.map((w) => `${covers[`./art/covers/cover-${v}-${w}.${ext}`]} ${w}w`).join(', ');
}

/** عکس پیش‌فرض وقتی کاربر برای فایل عکسی نگذاشته؛ همیشه قاب پدر را پر می‌کند. */
export function CoverArt({ variant, sizes, eager = false }: { variant: CoverVariant; sizes: string; eager?: boolean }) {
  return (
    <picture className="ph-art">
      <source type="image/avif" srcSet={coverSet(variant, 'avif')} sizes={sizes} />
      <img
        src={covers[`./art/covers/cover-${variant}-640.webp`]}
        srcSet={coverSet(variant, 'webp')}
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
