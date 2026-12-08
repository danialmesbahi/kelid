import { Link } from 'react-router';
import { Icon, type IconName } from '@kelid/ui';
import { toFaDigits } from '@kelid/core';
import { usePrefsContext } from '../App';
import { useAuth } from '../auth/AuthContext';
import { useSupportUnread } from '../support/unread';

type Item = { to: string; icon: IconName; label: string; hint?: string; badge?: number };

/**
 * «منو»ی گوشی، یک تب کامل مثل تب خدمات و تنظیمات بانک‌های تازه: اول بخش‌هایی که در نوار پایین جا نشده‌اند،
 * بعد خود تنظیمات ردیف‌به‌ردیف تا هیچ صفحه‌ای یک لمس اضافه دورتر نباشد (خواستهٔ مهدی).
 */
export function MenuPage() {
  const { officeName, userName } = usePrefsContext();
  const signedIn = useAuth().status === 'signedIn';
  const unread = useSupportUnread();
  const sections: Item[] = [
    { to: '/calendar', icon: 'cal', label: 'تقویم' },
    { to: '/deals', icon: 'deal', label: 'قراردادها' },
    { to: '/reports', icon: 'chart', label: 'گزارش‌ها' },
    ...(signedIn ? [{ to: '/support', icon: 'msg' as const, label: 'پشتیبانی', badge: unread }] : []),
  ];
  const settings: Item[] = [
    { to: '/settings', icon: 'user', label: 'حساب من', hint: 'نام، شماره و ورود' },
    { to: '/settings?tab=office', icon: 'users', label: 'دفتر و همکاران', hint: 'نام دفتر، همکاران و دعوت‌ها' },
    { to: '/settings?tab=plan', icon: 'card', label: 'اشتراک', hint: 'پلن دفتر، تمدید و رسیدها' },
    { to: '/settings?tab=rules', icon: 'deal', label: 'قواعد کار', hint: 'تبدیل رهن و اجاره' },
    { to: '/settings?tab=app', icon: 'set', label: 'برنامه', hint: 'رنگ صفحه، اندازهٔ نوشته و نسخه' },
  ];
  const name = officeName || 'دفتر املاک';
  return (
    <div className="mn">
      {/* سربرگ رنگی با اسم شما و دفتر؛ بقیه روی برگهٔ گوشه‌گرد زیرش */}
      <div className="hero mn-who">
        <span className="mn-av" aria-hidden="true">{(userName || name).trim().charAt(0)}</span>
        <h1 className="mn-name">{userName || name}</h1>
        {userName && <span className="hero-sub">{name}</span>}
      </div>
      <div className="hero-sheet enter">

      <nav className="mn-grid" aria-label="بخش‌ها">
        {sections.map((n) => (
          <Link key={n.to} to={n.to} viewTransition className="mn-tile">
            <span className="mn-ic"><Icon name={n.icon} /></span>
            <b>{n.label}</b>
            {!!n.badge && <span className="badge num" aria-label={`${toFaDigits(n.badge)} پاسخ تازه`}>{toFaDigits(n.badge)}</span>}
          </Link>
        ))}
      </nav>

      <section aria-labelledby="mn-set" className="mn-set">
        <h2 id="mn-set" className="t3">تنظیمات</h2>
        {settings.map((n) => (
          <Link key={n.to} to={n.to} viewTransition className="mn-row">
            <span className="mn-ic round"><Icon name={n.icon} /></span>
            <span className="col" style={{ minWidth: 0, flex: 1 }}>
              <b>{n.label}</b>
              <span className="mute sm">{n.hint}</span>
            </span>
            <Icon name="chl" size="s" />
          </Link>
        ))}
      </section>
      </div>
    </div>
  );
}
