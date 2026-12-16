import { useEffect } from 'react';
import { Link } from 'react-router';
import { Icon, Logo } from '@kelid/ui';
import lostMap from '../../site/build/lostMap.html?raw';
import { useAuth } from './auth';

export function NotFound({ kind, retry }: { kind?: 'office' | 'ticket'; retry?: () => void }) {
  const { admin } = useAuth();
  const title = kind === 'office' ? 'دفتر پیدا نشد' : kind === 'ticket' ? 'تیکت پیدا نشد' : 'صفحه پیدا نشد';
  const back = kind === 'office' ? 'بازگشت به دفترها' : kind === 'ticket' ? 'بازگشت به تیکت‌ها' : admin ? 'بازگشت به پنل' : 'ورود به پنل';
  useEffect(() => {
    const previous = document.title;
    document.title = title + ' | پنل بوملک';
    return () => {
      document.title = previous;
    };
  }, [title]);
  return (
    <section className={`vendor-missing${kind ? ' inner' : ''}`} aria-labelledby="missing-title">
      {!kind && (
        <div className="vendor-missing-brand">
          <Logo size={32} />
          <b>پنل بوملک</b>
        </div>
      )}
      {/* تنها تصویر ثابت همراه برنامه اینجا نمایش داده می‌شود. */}
      <div className="vendor-missing-map" aria-hidden="true" dangerouslySetInnerHTML={{ __html: lostMap }} />
      <h1 className="t1" id="missing-title">
        <span className="visually-hidden">۴۰۴، </span>
        {title}
      </h1>
      <p className="mute sm" role={kind ? 'alert' : undefined}>
        ممکن است نشانی اشتباه باشد یا این {kind === 'office' ? 'دفتر' : kind === 'ticket' ? 'تیکت' : 'صفحه'} حذف شده باشد.
      </p>
      <Link className="btn btn-p" to={kind === 'ticket' ? '/tickets' : '/'} replace viewTransition>
        {back}
        <Icon name="chl" size="s" />
      </Link>
      {retry && (
        <button type="button" className="btn btn-g" onClick={retry}>
          دوباره امتحان کنید
        </button>
      )}
    </section>
  );
}
