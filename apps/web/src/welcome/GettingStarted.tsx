import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { toFaDigits } from '@kelid/core';
import { Icon, Logo, type IconName } from '@kelid/ui';
import type { Session } from '../auth/api';
import { callName } from '../prefs';
import { WelcomeHero } from './WelcomeHero';

type Account = Pick<Session, 'user' | 'office'>;
type Section = { path: string; icon: IconName; title: string; summary: string; tip: string };

const sections: Section[] = [
  { path: '/files', icon: 'files', title: 'فایل‌ها', summary: 'ثبت و جستجوی ملک', tip: 'اگر فایل‌ها رو توی اکسل داری، با «ورود از جدول اکسل» یک‌جا واردشون کن.' },
  {
    path: '/clients',
    icon: 'users',
    title: 'مشتری‌ها',
    summary: 'پیدا کردن ملک مناسب هر مشتری',
    tip: 'بودجه و محله دلخواه مشتری رو ثبت کن تا بوملک فایل‌های مناسب رو پیشنهاد بده.',
  },
  {
    path: '/calendar',
    icon: 'cal',
    title: 'تقویم',
    summary: 'هماهنگی بازدید و پیگیری',
    tip: 'قرار بازدید رو اینجا ثبت کن تا روز بازدید توی «امروز» هم ببینیش.',
  },
  {
    path: '/deals',
    icon: 'deal',
    title: 'قراردادها',
    summary: 'ثبت معامله و پیگیری کمیسیون',
    tip: 'از داخل پرونده هر معامله می‌تونی کمیسیون و تاریخ محضر رو ثبت کنی.',
  },
  {
    path: '/reports',
    icon: 'chart',
    title: 'گزارش‌ها',
    summary: 'بررسی عملکرد دفتر',
    tip: 'بازه زمانی رو تغییر بده تا عملکرد دفتر رو با دوره قبل مقایسه کنی.',
  },
  {
    path: '/settings',
    icon: 'set',
    title: 'تنظیمات',
    summary: 'تغییر رنگ صفحه و اندازه نوشته',
    tip: 'رنگ صفحه و اندازه نوشته از بخش «برنامه» قابل تغییره.',
  },
];

// فقط دفتر تازه روی این دستگاه راهنما می‌گیرد. ورود عادی راهنماها را از نو فعال نمی‌کند.
function tipsKey({ user, office }: Account) {
  return `kelid.tips.${office.id}.${user.id}`;
}

function pendingTips(key: string): string[] {
  try {
    const paths: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(paths) ? paths : [];
  } catch {
    return [];
  }
}

function saveTips(key: string, paths: string[]) {
  try {
    if (paths.length) localStorage.setItem(key, JSON.stringify(paths));
    else localStorage.removeItem(key);
  } catch {
    // ورود به دسترسی به حافظه مرورگر وابسته نیست.
  }
}

export function SignupWelcome({ session, onEnter }: { session: Account; onEnter: (guide: boolean) => void }) {
  const name = toFaDigits(callName(session.user.name));
  const office = toFaDigits(session.office.name.trim());
  const primary = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    primary.current?.focus({ preventScroll: true });
  }, []);
  const enter = (guide: boolean) => {
    saveTips(
      tipsKey(session),
      sections.map((section) => section.path),
    );
    onEnter(guide);
  };
  return (
    <main className="wl cont" aria-labelledby="signup-welcome">
      <WelcomeHero office={office} />
      <div className="wl-ready">
        <div className="wl-ready-inner enter">
          <div aria-hidden="true">
            <Logo size={80} className="pop-in" />
          </div>
          <h1 id="signup-welcome">
            {name && (
              <span>
                <bdi>{name}</bdi>
                {name.includes(' ') ? '' : ' جان'}،{' '}
              </span>
            )}
            به بوملک خوش اومدی!
          </h1>
          <p>
            {office ? (
              <>
                «<bdi>{office}</bdi>»
              </>
            ) : (
              'دفترت'
            )}{' '}
            آماده‌ست.
          </p>
          <div className="wl-ready-actions">
            <button type="button" className="btn btn-lg btn-p" ref={primary} onClick={() => enter(false)}>
              ورود به بوملک
              <Icon name="chl" size="s" />
            </button>
            <button type="button" className="btn btn-g" onClick={() => enter(true)}>
              <Icon name="spark" size="s" />
              آشنایی سریع با امکانات
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}

export function SectionHelp({ session }: { session: Account }) {
  const { pathname, search } = useLocation();
  if (pathname === '/' && new URLSearchParams(search).get('guide') === '1') {
    return (
      <section className="start-guide" aria-labelledby="start-guide-title">
        <div className="rw">
          <h2 className="t2 sp" id="start-guide-title">
            آشنایی سریع با امکانات
          </h2>
          <Link viewTransition replace to="/" className="ib ghost" aria-label="بستن راهنما">
            <Icon name="x" size="s" />
          </Link>
        </div>
        <div className="start-links">
          {sections.map((section) => (
            <Link viewTransition to={section.path === '/settings' ? '/settings?tab=app' : section.path} key={section.path}>
              <Icon name={section.icon} />
              <span className="col sp">
                <b>{section.title}</b>
                <span className="sm mute">{section.summary}</span>
              </span>
              <Icon name="chl" size="s" />
            </Link>
          ))}
        </div>
      </section>
    );
  }
  const section = sections.find((item) => item.path === pathname);
  const storageKey = tipsKey(session);
  return section ? <FirstTip key={storageKey + pathname} storageKey={storageKey} section={section} /> : null;
}

function FirstTip({ storageKey, section }: { storageKey: string; section: Section }) {
  const [visible, setVisible] = useState(() => pendingTips(storageKey).includes(section.path));
  useEffect(() => {
    if (visible)
      saveTips(
        storageKey,
        pendingTips(storageKey).filter((path) => path !== section.path),
      );
  }, [storageKey, section.path, visible]);
  if (!visible) return null;
  return (
    <aside className="start-tip" aria-label={`راهنمای ${section.title}`}>
      <Icon name="spark" size="s" />
      <span className="sp">{section.tip}</span>
      <button type="button" className="ib ghost" aria-label="بستن نکته" onClick={() => setVisible(false)}>
        <Icon name="x" size="s" />
      </button>
    </aside>
  );
}
