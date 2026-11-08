import { useEffect, useRef } from 'react';

// عکس اختصاصی کنار ورود و آشنایی: AVIF برای مرورگرهای تازه و WebP برای بقیه، هر کدام در دو پهنا.
const files = import.meta.glob<string>('./art/*.{avif,webp}', { eager: true, query: '?url', import: 'default' });
const WIDTHS = [640, 1024];
const SIZES = '44vw';
// در پنجره‌های باریک‌تر از ۱۱۰۰ عکس پنهان است؛ این منبع خالی نمی‌گذارد مرورگر بی‌خود دانلودش کند.
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const set = (ext: 'avif' | 'webp') => WIDTHS.map((w) => `${files[`./art/login-${w}.${ext}`]} ${w}w`).join(', ');

/** نیمهٔ تصویری ورود و آشنایی: عکس کلید که با حرکت موس کمی عمق می‌گیرد. */
export function WelcomeHero({ office }: { office: string }) {
  const ref = useRef<HTMLElement>(null);

  // عمق با موس: فقط دو متغیر CSS در هر فریم عوض می‌شود و بقیه کار با transform روی GPU است.
  useEffect(() => {
    const el = ref.current;
    if (!el || !matchMedia('(pointer: fine)').matches || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    let x = 0;
    let y = 0;
    const onMove = (e: PointerEvent) => {
      x = (e.clientX / innerWidth) * 2 - 1;
      y = (e.clientY / innerHeight) * 2 - 1;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        el.style.setProperty('--mx', x.toFixed(3));
        el.style.setProperty('--my', y.toFixed(3));
      });
    };
    addEventListener('pointermove', onMove, { passive: true });
    return () => {
      removeEventListener('pointermove', onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <aside ref={ref} className="wl-hero" aria-hidden="true">
      <picture className="wl-art">
        <source media="(max-width: 1099px)" srcSet={BLANK} />
        <source type="image/avif" srcSet={set('avif')} sizes={SIZES} />
        <img
          src={files['./art/login-1024.webp']}
          srcSet={set('webp')}
          sizes={SIZES}
          width={1024}
          height={1536}
          alt=""
          decoding="async"
          fetchPriority="high"
          draggable={false}
        />
      </picture>
      <div className="wl-hero-ft">
        <b>{office.trim() || 'دفتر املاک شما'}</b>
        <span>همه فایل‌ها و مشتری‌ها، مرتب و دم دست</span>
      </div>
    </aside>
  );
}
