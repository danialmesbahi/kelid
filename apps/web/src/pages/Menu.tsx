import { Link, Navigate } from 'react-router';
import { toFaDigits } from '@kelid/core';
import { useAuth } from '../auth/AuthContext';
import { useSupportUnread } from '../support/unread';
import { usePhone } from '../layout/usePhone';
import { SectionArt, type SectionName } from './SectionArt';

type Item = { to: string; art: SectionName; label: string; badge?: number };

/** «بخش‌ها»، تب وسط نوار پایین گوشی (مثل تب خدمات بلو): هر بخشی که در نوار جا نشده، کاشی‌های درشت چهارتایی. */
export function MenuPage() {
  const phone = usePhone();
  const signedIn = useAuth().status === 'signedIn';
  const unread = useSupportUnread();
  const items: Item[] = [
    { to: '/folders', art: 'folder', label: 'پوشه‌ها' },
    { to: '/calendar', art: 'calendar', label: 'تقویم' },
    { to: '/deals', art: 'deals', label: 'قراردادها' },
    { to: '/reports', art: 'reports', label: 'گزارش‌ها' },
    { to: '/plans', art: 'plan', label: 'اشتراک' },
    ...(signedIn ? [{ to: '/support', art: 'support' as const, label: 'پشتیبانی', badge: unread }] : []),
  ];
  // این صفحه فقط جای تب نوار پایین گوشی است؛ در دسکتاپ منوی کناری همهٔ بخش‌ها را دارد (خواستهٔ مهدی).
  if (!phone) return <Navigate to="/" replace />;
  return (
    <>
      <div className="hd">
        <h1 className="t1">بخش‌ها</h1>
      </div>
      <div className="bd">
        <nav className="mn-grid" aria-label="بخش‌ها">
          {items.map((n) => (
            <Link key={n.to} to={n.to} viewTransition className="mn-tile"
              aria-label={n.badge ? `${n.label}، ${toFaDigits(n.badge)} پاسخ تازه` : undefined}>
              <span className="mn-ic">
                <SectionArt name={n.art} />
                {!!n.badge && (
                  <span className="mn-unread num" dir="ltr" aria-hidden="true">
                    {n.badge > 99 ? '۹۹+' : toFaDigits(n.badge)}
                  </span>
                )}
              </span>
              <b>{n.label}</b>
            </Link>
          ))}
        </nav>
      </div>
    </>
  );
}
