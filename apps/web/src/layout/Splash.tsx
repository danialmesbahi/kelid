import { Logo, Skeleton } from '@kelid/ui';

/** صفحهٔ شروع: هنگام باز شدن دیتابیس یا بررسی حساب. */
export function Splash({ error, retry }: { error?: string; retry?: () => void }) {
  return (
    <div className="splash" role="status" aria-busy={!error} aria-label={error ?? 'در حال آماده‌سازی بوملک'}>
      <Logo size={64} />
      {error ? <span className="mute sm">{error}</span> : <Skeleton w={128} h={10} />}
      {retry && <button type="button" className="btn btn-p" onClick={retry}>تلاش دوباره</button>}
    </div>
  );
}
