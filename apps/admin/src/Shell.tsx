import { createPortal } from 'react-dom';
import { hasRole, magAccess, type VendorRole } from '@kelid/core/vendorAccess';
import { useRef, useState } from 'react';
import { Link, Navigate, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { DefaultAvatar, Icon, Logo, type IconName } from '@kelid/ui';
import { toFaDigits } from '@kelid/core';
import { DEMO } from './api';
import { useAuth } from './auth';
import { Security } from './Security';
import { useTheme } from './theme';
import { useLiveConnection, useLiveState } from './live';
import { Dialog, Phone, useLoad, useTrap } from './ui';

const liveText = { live: 'زنده', connecting: 'در حال وصل شدن…', offline: 'قطع است؛ دوباره وصل می‌شود' } as const;

function AccountMenu({ appearance, close, secure, leave }: { appearance: ReturnType<typeof useTheme>; close: () => void; secure: () => void; leave: () => void }) {
  const { admin } = useAuth();
  const [theme, setTheme] = appearance;
  const ref = useRef<HTMLDivElement>(null);
  useTrap(ref, close);
  return createPortal(
    <div className="ad-account-layer" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="card ad-account pop-in" role="dialog" aria-label="حساب کاربری" aria-modal="true" ref={ref} tabIndex={-1}>
        <div className="rw">
          <span className="av"><DefaultAvatar /></span>
          <span className="col sp ad-identity">
            <b className="sm ad-ell">{admin && toFaDigits(admin.name)}</b>
            <span className="xs mute">{admin && <Phone value={admin.phone} />}</span>
          </span>
          <button className="ib ghost" aria-label="بستن" type="button" onClick={close}><Icon name="x" size="s" /></button>
        </div>
        <div className="seg" role="group" aria-label="پوسته">
          {(['auto', 'light', 'dark'] as const).map((t) => (
            <button type="button" key={t} aria-pressed={theme === t} onClick={() => setTheme(t)}>
              <Icon name={t === 'auto' ? 'pc' : t === 'light' ? 'today' : 'moon'} size="s" />
              {{ auto: 'خودکار', light: 'روشن', dark: 'تیره' }[t]}
            </button>
          ))}
        </div>
        <div className="col">
          {!DEMO && <button type="button" className="nav" onClick={secure}><Icon name="lock" size="s" />تنظیمات امنیتی</button>}
          <button type="button" className="nav" onClick={leave}><Icon name="out" size="s" />خروج از پنل</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function Shell() {
  const { admin, signOut } = useAuth();
  const appearance = useTheme();
  // نام یا شماره جستجوشده فقط در حافظه همین ورود بماند.
  const officeSearch = useState('');
  const [security, setSecurity] = useState(false);
  const [account, setAccount] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const live = useLiveState();
  // صفحه یک دفتر هم زیر «دفترها» است
  const { pathname } = useLocation();
  const section = pathname.startsWith('/offices/') ? '/' : '/' + pathname.split('/')[1];
  useLiveConnection();
  // نظرها و خطاهای باز، زنده؛ همان آماری که صفحه دفترها دارد (یک درخواست مشترک در حافظه).
  const stats = useLoad('stats', (a, t) => a.stats(t)).data;
  const open = (stats?.openFeedback ?? 0) + (stats?.openErrors ?? 0);
  const tickets = stats?.openTickets ?? 0;
  const sections: { role: VendorRole; to: string; icon: IconName; label: string; short: string; count: number; badge?: string }[] = [
    { role: 'offices', to: '/', icon: 'files', label: 'دفترها', short: 'دفترها', count: 0 },
    { role: 'payments', to: '/payments', icon: 'receipt', label: 'پرداخت‌ها', short: 'پرداخت‌ها', count: 0 },
    { role: 'plans', to: '/plans', icon: 'gem', label: 'پلن‌ها و قیمت‌ها', short: 'پلن‌ها', count: 0 },
    { role: 'tickets', to: '/tickets', icon: 'msg', label: 'پشتیبانی', short: 'پشتیبانی', count: tickets, badge: `${toFaDigits(tickets)} تیکت منتظر پاسخ` },
    { role: 'beta', to: '/beta', icon: 'warn', label: 'نظرها و خطاها', short: 'نظر و خطا', count: open, badge: `${toFaDigits(open)} مورد باز` },
    { role: 'magWriter', to: '/mag', icon: 'doc', label: 'بومگ', short: 'بومگ', count: 0 },
    { role: 'all', to: '/managers', icon: 'users', label: 'اعضا', short: 'اعضا', count: 0 },
  ];
  const nav = sections.filter((item) => admin && (item.to === '/mag' ? !DEMO && magAccess(admin) : hasRole(admin, item.role)));
  const tabs = nav.filter((item) => item.role !== 'all');
  const active = nav.findIndex((item) => item.to === section);
  if (active < 0) return <Navigate to={nav[0]!.to} replace />;
  const profile = (
    <button type="button" className="ad-me" aria-label="حساب کاربری" aria-haspopup="dialog" aria-expanded={account} onClick={() => setAccount(true)}>
      <span className="av"><DefaultAvatar /></span>
      <span className="col sp ad-identity">
        <span className="b sm ad-ell">{admin && toFaDigits(admin.name)}</span>
        <span className="xs mute">{admin && <Phone value={admin.phone} />}</span>
      </span>
      <Icon name="more" size="s" />
    </button>
  );
  const status = DEMO ? (
    <span className="xs mute">پیش‌نمایش با داده نمونه</span>
  ) : (
    <span className={`xs mute ad-live ${live}`} role="status" title="هر تغییری در برنامه دفترها همین لحظه این‌جا دیده می‌شود">
      <i aria-hidden="true" />
      {liveText[live]}
    </span>
  );
  return (
    <div className="shell ad-shell">
      <aside className="side ad-side" aria-label="منوی پنل">
        <div className="brand">
          <Logo size={36} />
          <span className="col" style={{ lineHeight: 1.35 }}>
            <span className="b sm">پنل بوملک</span>
            {status}
          </span>
        </div>
        <nav aria-label="بخش‌های پنل" className="col ad-nav navwrap" style={{ gap: 2 }}>
          <span className="nav-indicator" aria-hidden="true" style={{ transform: `translateY(${active * 46}px)` }} />
          {nav.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              aria-current={section === n.to ? 'page' : undefined}
              title={n.label}
              aria-label={n.badge && n.count > 0 ? `${n.label}، ${n.badge}` : n.label}
              className={section === n.to ? 'nav on' : 'nav'}
            >
              <Icon name={n.icon === 'files' && section === n.to ? 'filesOn' : n.icon} thick={section === n.to} />
              <span className="ad-nl">{n.label}</span>
              {n.count > 0 && (
                <span className="badge num" aria-label={n.badge}>
                  {toFaDigits(n.count)}
                </span>
              )}
            </Link>
          ))}
        </nav>
        <span className="sp" />
        {profile}
      </aside>
      <main className="main">
        {/* گوشی: نوار بالا جای ستون کناری را می‌گیرد و بخش‌ها به نوار پایین می‌روند، زیر انگشت شست */}
        <div className="ad-top">
          <Logo size={32} />
          <span className="col sp" style={{ lineHeight: 1.35, minWidth: 0 }}>
            <span className="b sm">پنل بوملک</span>
            {status}
          </span>
          {admin && hasRole(admin, 'all') && (
            <Link to="/managers" className="ib ghost" aria-label="اعضا" aria-current={section === '/managers' ? 'page' : undefined}>
              <Icon name="users" />
            </Link>
          )}
          {profile}
        </div>
        <Outlet key={pathname} context={officeSearch} />
      </main>
      {/* صفحه تازه از بالا باز می‌شود و «برگشت» همان‌جای قبلی فهرست برمی‌گردد */}
      <ScrollRestoration />
      {tabs.length > 1 && (
        <nav className="mtab ad-tabs" aria-label="منوی پنل">
          {tabs.map((n) => (
            <Link key={n.to} to={n.to} aria-current={section === n.to ? 'page' : undefined} className={section === n.to ? 'tab on' : 'tab'}>
              <span className="ad-tab-ic">
                <Icon name={n.icon === 'files' && section === n.to ? 'filesOn' : n.icon} thick={section === n.to} />
                {n.count > 0 && (
                  <span className="badge num" aria-label={n.badge}>
                    {toFaDigits(n.count)}
                  </span>
                )}
              </span>
              {n.short}
            </Link>
          ))}
        </nav>
      )}
      {security && <Security onClose={() => setSecurity(false)} />}
      {account && <AccountMenu appearance={appearance} close={() => setAccount(false)}
        secure={() => { setAccount(false); setSecurity(true); }}
        leave={() => { setAccount(false); setLeaving(true); }} />}
      {leaving && (
        <Dialog title="از پنل خارج می‌شوید؟" onClose={() => setLeaving(false)} small>
          <div className="ad-dlg-bd">
            <p className="sm mute" style={{ margin: 0, lineHeight: 1.9 }}>
              برای ورود دوباره، رمز و کد دومرحله‌ای لازم است.
            </p>
            <div className="ad-dlg-ft">
              <button type="button" className="btn btn-g" onClick={() => setLeaving(false)}>
                می‌مانم
              </button>
              <button type="button" className="btn ad-btn-bad" onClick={() => signOut()}>
                <Icon name="out" size="s" />
                خروج
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
