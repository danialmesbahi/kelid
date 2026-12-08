import { Link } from 'react-router';
import { Icon, type IconName } from '@kelid/ui';
import { toFaDigits } from '@kelid/core';
import { useAuth } from '../auth/AuthContext';
import { useSupportUnread } from '../support/unread';

type Item = { to: string; icon: IconName; label: string; badge?: number };

/** «بخش‌ها»، تب وسط نوار پایین گوشی (مثل تب خدمات بلو): هر بخشی که در نوار جا نشده، کاشی‌های درشت چهارتایی. */
export function MenuPage() {
  const signedIn = useAuth().status === 'signedIn';
  const unread = useSupportUnread();
  const items: Item[] = [
    { to: '/calendar', icon: 'cal', label: 'تقویم' },
    { to: '/deals', icon: 'deal', label: 'قراردادها' },
    { to: '/reports', icon: 'chart', label: 'گزارش‌ها' },
    { to: '/plans', icon: 'card', label: 'اشتراک' },
    ...(signedIn ? [{ to: '/support', icon: 'msg' as const, label: 'پشتیبانی', badge: unread }] : []),
  ];
  return (
    <>
      <div className="hd">
        <h1 className="t1">بخش‌ها</h1>
      </div>
      <div className="bd">
        <nav className="mn-grid" aria-label="بخش‌ها">
          {items.map((n) => (
            <Link key={n.to} to={n.to} viewTransition className="mn-tile">
              <span className="mn-ic"><Icon name={n.icon} /></span>
              <b>{n.label}</b>
              {!!n.badge && <span className="badge num" aria-label={`${toFaDigits(n.badge)} پاسخ تازه`}>{toFaDigits(n.badge)}</span>}
            </Link>
          ))}
        </nav>
      </div>
    </>
  );
}
