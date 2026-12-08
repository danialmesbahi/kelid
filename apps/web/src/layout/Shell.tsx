import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useMatches, useNavigate } from 'react-router';
import { Icon, Kbd, Logo, iconPaths, type IconName } from '@kelid/ui';
import { toFaDigits } from '@kelid/core';
import { prefetchQuery, useQuery, useStorageInfo, useStore } from '../data';
import { syncText, toneColor, useSyncStatus } from '../sync/state';
import { clientsQuery, coverThumbsQuery, filesQuery, navCountsQuery, paletteQuery } from '../queries';
import { CommandPalette } from './CommandPalette';
import { usePrefsContext } from '../App';
import { useUpdatedToast } from '../updates';
import { useAuth } from '../auth/AuthContext';
import { useToast } from './Toasts';
import { PhoneSheet } from './Select';
import { leaveLayer } from './useBackClose';
import { LicenseBar, PlanLine } from '../billing/LicenseUi';
import { useSupportUnread, useSupportUnreadSync } from '../support/unread';
import { useSharperThumbs } from '../photos/sharpen';
import { useGoBack } from './useGoBack';
import { useNarrow } from './usePhone';

const NAV: Array<{ to: string; icon: IconName; label: string }> = [
  { to: '/', icon: 'today', label: 'امروز' },
  { to: '/files', icon: 'files', label: 'فایل‌ها' },
  { to: '/clients', icon: 'users', label: 'مشتری‌ها' },
  { to: '/calendar', icon: 'cal', label: 'تقویم' },
  { to: '/deals', icon: 'deal', label: 'قراردادها' },
  { to: '/reports', icon: 'chart', label: 'گزارش‌ها' },
];

const ROW = 46; // ارتفاع هر گزینه + فاصله، برای نشانگر لغزان

/** نوار پایین گوشی؛ قراردادها و تنظیمات در برگهٔ «بیشتر» نوار بالا هستند تا تقویم جا شود. */
const TABS: Array<{ to: string; icon: IconName; label: string }> = [
  { to: '/', icon: 'today', label: 'امروز' },
  { to: '/files', icon: 'files', label: 'فایل‌ها' },
  { to: '/clients', icon: 'users', label: 'مشتری‌ها' },
  { to: '/calendar', icon: 'cal', label: 'تقویم' },
];

// بخش‌های اصلی که از منو باز می‌شوند؛ برگشت فقط جایی است که با زدن روی چیزی به صفحهٔ تازه رفته‌ایم (خواستهٔ مهدی).
// «اشتراک» نه: معمولاً از نوار هشدار یا یک دکمه باز می‌شود و بی برگشت گیرکردن حس می‌شد (خواستهٔ مهدی).
const SECTIONS = new Set([...NAV.map((n) => n.to), '/settings', '/support']);

/** صفحه‌های اصلی ردیف «برگشت» ندارند: منو (کناری یا نوار پایین گوشی) راه رفتن است و آن ردیف فقط جا می‌گرفت. */
function useSectionRoot(): boolean {
  return SECTIONS.has(useLocation().pathname);
}

function tabFromPath(pathname: string): string | undefined {
  if (pathname === '/') return '/';
  return NAV.find((n, i) => i > 0 && pathname.startsWith(n.to))?.to;
}

// تب هر ورودی تاریخچه. صفحهٔ جزئیات (مثل یک فایل) زیر همان تبی می‌ماند که از آن باز شد،
// نه اینکه کاربر را ناگهان به «فایل‌ها» ببرد؛ با دکمهٔ برگشت هم همان تب برمی‌گردد.
const tabByEntry = new Map<string, string | undefined>();
let lastTab: string | undefined;

function useActiveTab(): string | undefined {
  const { pathname, key } = useLocation();
  if (NAV.some((n) => n.to === pathname)) {
    lastTab = pathname;
    return pathname;
  }
  // تنظیمات و اشتراک زیر هیچ تبی نیستند
  const own = tabFromPath(pathname);
  if (!own) return undefined;
  if (!tabByEntry.has(key)) tabByEntry.set(key, lastTab ?? own);
  return tabByEntry.get(key);
}

const storageLabel = { desktop: 'ذخیره رمزگذاری‌شده روی این سیستم', browser: 'ذخیره روی همین مرورگر', memory: 'این مرورگر حافظه ماندگار ندارد', locked: 'بوملک در تب دیگری باز است' } as const;

// هر دعوت یک بار در هر اجرای برنامه خبر داده می‌شود؛ خود دعوت در تنظیمات می‌ماند.
let toldInvite = '';

export function Shell() {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [more, setMore] = useState(false);
  // پشتیبانی روی سرور بوملک است؛ بی حساب جایی برای فرستادن نیست.
  const signedIn = useAuth().status === 'signedIn';
  useSupportUnreadSync();
  const unread = useSupportUnread();
  const navigate = useNavigate();
  const storage = useStorageInfo();
  const sync = useSyncStatus();
  const counts = useQuery(navCountsQuery.key, navCountsQuery.fn);
  const store = useStore();
  const { officeName, userName } = usePrefsContext();
  useUpdatedToast();
  useSharperThumbs();

  // بعد از اولین نقاشی، دادهٔ صفحه‌های دیگر در وقت آزاد آماده می‌شود تا رفتن به آن‌ها مکث نداشته باشد.
  useEffect(() => {
    const warm = () => [filesQuery, clientsQuery, coverThumbsQuery, paletteQuery].forEach((q) => prefetchQuery(store, q));
    if (typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(warm, { timeout: 1500 });
      return () => cancelIdleCallback(id);
    }
    const t = setTimeout(warm, 300);
    return () => clearTimeout(t);
  }, [store]);
  const tab = useActiveTab();
  const sectionRoot = useSectionRoot();
  const idx = NAV.findIndex((n) => n.to === tab);
  // فرم‌های ثبت و ویرایش برگهٔ خودشان را دارند (برگشت، ذخیره)؛ فقط منوی کناری کنارشان می‌ماند تا هیچ‌جا گم نشود.
  const bare = useMatches().some((m) => (m.handle as { bare?: boolean } | undefined)?.bare);

  // دفتر دیگری شما را دعوت کرده: یک خبر کوچک، تصمیم در تنظیمات.
  const toast = useToast();
  const invite = useAuth().session?.invite;
  useEffect(() => {
    const key = invite ? `${invite.officeName}|${invite.role}` : '';
    if (!invite || toldInvite === key) return;
    toldInvite = key;
    toast(`«${invite.officeName}» شما را به دفترش دعوت کرده است`, { label: 'دیدن', run: () => void navigate('/settings', { viewTransition: true }) });
  }, [invite, toast, navigate]);

  // میانبرهای سراسری: Ctrl+K جستجو، Ctrl+N فایل جدید.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'k' || k === 'ل') {
        e.preventDefault();
        setPaletteOpen(true);
      } else if ((k === 'n' || k === 'د') && !bare) {
        e.preventDefault();
        navigate('/add', { viewTransition: true });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate, bare]);

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <Logo size={36} />
          <span className="col" style={{ lineHeight: 1.45, minWidth: 0 }}>
            <span className="sm b" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{officeName || 'دفتر املاک'}</span>
            {userName && <span className="xs mute" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{userName}</span>}
          </span>
        </div>
        <nav aria-label="منوی اصلی" className="col navwrap" style={{ gap: 2 }}>
          <span className="nav-indicator" aria-hidden="true" style={{ transform: `translateY(${Math.max(idx, 0) * ROW}px)`, opacity: idx < 0 ? 0 : 1 }} />
          {NAV.map((n) => (
            <Link key={n.to} to={n.to} className={n.to === tab ? 'nav on' : 'nav'} aria-current={n.to === tab ? 'page' : undefined}>
              <Icon name={n.to === tab ? active(n.icon) : n.icon} />
              {n.label}
              {n.to === '/files' && counts && <span className="cnt num">{toFaDigits(counts.files)}</span>}
              {n.to === '/clients' && counts && <span className="cnt num">{toFaDigits(counts.clients)}</span>}
            </Link>
          ))}
        </nav>
        <div className="sp" />
        <Link to="/plans" className="soft lic-card" style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8, borderRadius: 14 }}>
          <PlanLine />
          {sync ? (
            <span className="rw xs mute" style={{ gap: 6 }} aria-live="polite">
              <span className={sync.phase === 'syncing' ? 'dot sync-pulse' : 'dot'} style={{ background: toneColor[syncText(sync).tone] }} />
              {syncText(sync).label}
            </span>
          ) : (
            <span className="rw xs mute" style={{ gap: 6 }}>
              <span className="dot" style={{ background: storage.persistent ? 'var(--ok)' : 'var(--warn)' }} />
              {storageLabel[storage.where]}
            </span>
          )}
        </Link>
        {signedIn && (
          <NavLink to="/support" className={({ isActive }) => (isActive ? 'nav on' : 'nav')}>
            <Icon name="msg" />
            پشتیبانی
            {unread > 0 && <span className="badge num" aria-label={`${toFaDigits(unread)} پاسخ تازه`}>{toFaDigits(unread)}</span>}
          </NavLink>
        )}
        <NavLink to="/settings" className={({ isActive }) => (isActive ? 'nav on' : 'nav')}>
          <Icon name="set" />
          تنظیمات
        </NavLink>
      </aside>

      {bare ? <Outlet /> : <>
      <main className="main">
        <div className="top">
          <button type="button" className="gs" onClick={() => setPaletteOpen(true)}>
            <Icon name="search" />
            <span className="sp gs-long" style={{ textAlign: 'right' }}>جستجو در فایل‌ها، مشتری‌ها و کارها…</span>
            <span className="sp gs-short" style={{ textAlign: 'right' }}>جستجوی فایل، مشتری و کار</span>
            <Kbd>Ctrl K</Kbd>
          </button>
          <span className="sp" />
          {/* روی گوشی: دکمهٔ «منو» با نوشته، نه فقط آیکون، تا هر کسی بفهمد قراردادها و تنظیمات کجاست */}
          <button type="button" className="mset" aria-label={unread > 0 ? 'منو، پاسخ تازه از پشتیبانی' : undefined} aria-expanded={more} onClick={() => setMore(true)}>
            <Icon name="grid" size="s" />
            منو
            {unread > 0 && <span className="mset-dot" aria-hidden="true" />}
          </button>
          <Link className="btn btn-p top-new" to="/add" viewTransition>
            <Icon name="plus" size="s" thick />
            فایل جدید
          </Link>
        </div>
        <div className="page col" style={{ flex: 1 }}>
          <LicenseBar />
          {!sectionRoot && <TopBack />}
          <Outlet />
        </div>
      </main>

      <nav aria-label="منوی اصلی" className="mtab">
        {TABS.slice(0, 2).map((t) => <TabLink key={t.to} {...t} on={t.to === tab} />)}
        <Link className="fab" to="/add" viewTransition aria-label="ثبت فایل جدید"><Icon name="plus" size="l" thick /></Link>
        {TABS.slice(2).map((t) => <TabLink key={t.to} {...t} on={t.to === tab} />)}
      </nav>
      </>}

      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}
      {more && <MoreSheet onClose={() => setMore(false)} support={signedIn} unread={unread} office={officeName} user={userName} />}
    </div>
  );
}

/**
 * دکمهٔ «برگشت» زیر نوار جستجو، بالای محتوای صفحه، در همهٔ صفحه‌ها جز «امروز» که خانه است.
 * صفحه‌هایی که برگشت خودشان را دارند (پروندهٔ فایل، گفتگوی پشتیبانی، پروفایل مشتری روی گوشی) دو دکمه نشان نمی‌دهند.
 * اشتراک فقط در نگاه اول برگشت دارد؛ مرحلهٔ پرداخت، «ارتقا» و صفحهٔ نتیجهٔ پرداخت راه برگشت خودشان را دارند.
 */
function TopBack() {
  const { pathname, search, state } = useLocation();
  const narrow = useNarrow();
  const goBack = useGoBack();
  const q = new URLSearchParams(search);
  const step = (state as { step?: unknown } | null)?.step;
  const plansOwn = pathname === '/plans' && (q.has('change') || q.has('pay') || (typeof step === 'number' && step > 0));
  const own = /^\/(files|support)\/[^/]+$/.test(pathname) || (narrow && pathname === '/clients' && !!q.get('c')) || plansOwn;
  if (pathname === '/' || own) return null;
  return (
    <div className="page-back">
      <button type="button" className="btn btn-back" onClick={() => goBack('/')}>
        <Icon name="back" size="s" />
        برگشت
      </button>
    </div>
  );
}

/** گزینهٔ فعال منو نسخهٔ توپُر آیکونش را نشان می‌دهد، اگر داشته باشد. */
function active(icon: IconName): IconName {
  const filled = `${icon}On`;
  return filled in iconPaths ? (filled as IconName) : icon;
}

function TabLink({ to, icon, label, on }: { to: string; icon: IconName; label: string; on: boolean }) {
  return (
    <Link to={to} className={on ? 'tab on' : 'tab'} aria-current={on ? 'page' : undefined}>
      <Icon name={on ? active(icon) : icon} />
      {label}
    </Link>
  );
}

/** منوی گوشی: بخش‌هایی که در نوار پایین جا نشده‌اند، هر کدام با یک خط توضیح که معلوم باشد چه چیزی کجاست. */
function MoreSheet({ onClose, support, unread, office, user }: { onClose: () => void; support: boolean; unread: number; office: string; user: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const items: Array<{ to: string; icon: IconName; label: string; hint: string; badge?: number }> = [
    { to: '/deals', icon: 'deal', label: 'قراردادها', hint: 'امضاها، کمیسیون و پرداخت‌ها' },
    { to: '/reports', icon: 'chart', label: 'گزارش‌ها', hint: 'درآمد، معامله‌ها و محله‌های پرکار' },
    ...(support ? [{ to: '/support', icon: 'msg' as const, label: 'پشتیبانی', hint: 'پرسش و پیام به تیم بوملک', badge: unread }] : []),
    { to: '/plans', icon: 'card', label: 'اشتراک', hint: 'پلن دفتر و تمدید' },
    { to: '/settings', icon: 'set', label: 'تنظیمات', hint: 'دفتر، همکاران، نوشته و رنگ صفحه' },
  ];
  return (
    <PhoneSheet label="منو" onClose={onClose}>
      <div className="mm-who">
        <Logo size={40} />
        <span className="col" style={{ minWidth: 0 }}>
          <b className="mm-ell">{office || 'دفتر املاک'}</b>
          {user && <span className="xs mute mm-ell">{user}</span>}
        </span>
      </div>
      <nav className="mm-list" aria-label="منو">
        {items.map((n) => (
          <NavLink key={n.to} to={n.to} replace viewTransition className={({ isActive }) => (isActive ? 'mm-row on' : 'mm-row')} onClick={() => { leaveLayer(); onClose(); }}>
            <span className="mm-ic"><Icon name={n.icon} /></span>
            <span className="col" style={{ minWidth: 0, flex: 1 }}>
              <b>{n.label}</b>
              <span className="xs mute">{n.hint}</span>
            </span>
            {!!n.badge && <span className="badge num" aria-label={`${toFaDigits(n.badge)} پاسخ تازه`}>{toFaDigits(n.badge)}</span>}
            <Icon name="chl" size="s" />
          </NavLink>
        ))}
      </nav>
    </PhoneSheet>
  );
}
