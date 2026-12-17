import { sectionPath, siteBookmark } from './siteRoutes';

function showSection(id: string, fromLink: boolean) {
  const section = document.getElementById(id);
  if (!section) return;
  // هنگام باز کردن نشانی فقط جای صفحه را عوض می‌کنیم. بعد از کلیک، Tab باید از مقصد ادامه پیدا کند.
  if (fromLink) {
    section.tabIndex = -1;
    section.focus({ preventScroll: true });
  }
  section.scrollIntoView({ behavior: fromLink ? 'auto' : 'instant' });
}

// بدون جاوااسکریپت همان پیوند بومی HTML می‌ماند. با آن، کپی و باز کردن در تب تازه هم نشانی تمیز دارند.
export function linkSections(root: ParentNode) {
  root.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((link) => {
    const id = link.hash.slice(1);
    const path = sectionPath(id);
    if (!path || !document.getElementById(id)) return;
    link.href = path + location.search;
    link.addEventListener('click', (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      if (link.href !== location.href) history.pushState(null, '', link.href);
      showSection(id, true);
    });
  });
}

function restoreSection() {
  const id = siteBookmark(location);
  const path = sectionPath(id) ?? '/';
  if (location.pathname !== path || location.href.includes('#')) history.replaceState(history.state, '', path + location.search);
  showSection(id, false);
}

function setupScrollRing() {
  const link = document.querySelector<HTMLAnchorElement>('.ftr-up');
  const fill = link?.querySelector<SVGCircleElement>('.scroll-fill');
  if (!link || !fill) return;

  const root = document.documentElement;
  let pending = false;
  const update = () => {
    pending = false;
    const distance = root.scrollHeight - root.clientHeight;
    const progress = distance > 0 ? Math.min(1, Math.max(0, window.scrollY / distance)) : 0;
    link.classList.toggle('is-visible', window.scrollY > 48);
    fill.style.strokeDashoffset = String(100 * (1 - progress));
  };
  const schedule = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(update);
  };

  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  window.addEventListener('pageshow', schedule);
  // تغییر پلن‌ها و باز شدن پاسخ پرسش‌ها هم ارتفاع صفحه را عوض می‌کنند.
  if ('ResizeObserver' in window) new ResizeObserver(schedule).observe(document.body);
  root.classList.add('scroll-ready');
  update();
}

linkSections(document);
setupScrollRing();
history.scrollRestoration = 'manual';
window.addEventListener('popstate', restoreSection);
if (location.pathname !== '/' || location.href.includes('#')) restoreSection();
