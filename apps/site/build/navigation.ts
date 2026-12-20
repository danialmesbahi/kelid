import { brand, faYear, icon, mark, menuIcon } from './render';
import { guideLinks } from './guide';
import { instagramHandle, instagramUrl, introduction } from './seo';
import type { SiteProps } from './layout';

const sections = [
  ['ai', 'هوش مصنوعی'],
  ['how', 'چطور کار می‌کند'],
  ['features', 'امکانات'],
  ['security', 'امنیت', 'امنیت اطلاعات'],
  ['download', 'دانلود'],
  ['pricing', 'قیمت'],
  ['faq', 'پرسش‌ها'],
] as const;

export function siteHeader({ link, trial }: SiteProps) {
  return `<header class="hdr">
  <div class="hdr-in">
    <a class="logo" href="${link('top')}" aria-label="بوملک، صفحه اول">${mark('h')}<b>بوملک</b></a>
    <nav class="hdr-nav" aria-label="بخش‌های صفحه">
      ${sections.map(([id, label]) => `<a href="${link(id)}">${label}</a>`).join('\n      ')}
    </nav>
    <div class="hdr-end">
      <a class="btn hdr-cta" href="${link('download')}">${icon('download', 's')}دانلود رایگان</a>
      <button class="hdr-menu" type="button" popovertarget="menu" aria-label="باز کردن منو">${menuIcon}</button>
    </div>
  </div>
</header>
<div class="menu" id="menu" popover>
  <div class="menu-top">
    <a class="logo" href="${link('top')}" aria-label="بوملک، صفحه اول">${mark('m')}<b>بوملک</b></a>
    <button class="menu-x" type="button" popovertarget="menu" popovertargetaction="hide" aria-label="بستن منو">${icon('x')}</button>
  </div>
  <nav aria-label="منوی گوشی">
    ${sections.map(([id, label, mobileLabel]) => `<a href="${link(id)}"><span>${mobileLabel ?? label}</span>${icon('chl')}</a>`).join('\n    ')}
  </nav>
  <div class="menu-ft">
    <a class="btn btn-lg btn-w menu-cta" href="${link('download')}">${icon('download')}دانلود رایگان</a>
    <p><span data-trial>${trial}</span> روز رایگان · بدون کارت بانکی</p>
  </div>
</div>`;
}

export function siteFooter({ link, trial, cfg, android, backToTop }: SiteProps) {
  const { app, windows, mac } = cfg;
  return `<footer class="ftr">
  <div class="wrap ftr-in">
    <div class="ftr-grid">
      <div class="ftr-b">
        <a class="logo" href="${link('top')}" aria-label="بوملک، صفحه اول">${mark('f')}<b>بوملک</b></a>
        <p>${introduction} فایل‌های ذخیره‌شده را بدون اینترنت هم می‌بینید.</p>
        <a class="ftr-instagram" href="${instagramUrl}" target="_blank" rel="noopener noreferrer" aria-label="بوملک در اینستاگرام @${instagramHandle} (در برگه جدید)">
          <svg class="ic ig-mark" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="2.5" y="2.5" width="19" height="19" rx="5.5"/>
            <circle cx="12" cy="12" r="4.5"/><circle cx="17.7" cy="6.3" r="1.2" fill="currentColor" stroke="none"/>
          </svg>
          <span>بوملک در اینستاگرام<svg class="ic s" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 19 5 5m0 12V5h12"/></svg></span>
          <bdi dir="ltr">@${instagramHandle}</bdi>
        </a>
      </div>
      <nav class="ftr-col" aria-labelledby="fc1"><h3 id="fc1">نرم‌افزار</h3>
        <a href="${link('ai')}">نرم‌افزار املاک با هوش مصنوعی</a>
        <a href="${link('how')}">بوملک چطور کار می‌کند</a>
        <a href="${link('features')}">امکانات نرم‌افزار املاک</a>
        <a href="${link('offline')}">کار بدون اینترنت</a>
        <a href="${link('pricing')}">قیمت اشتراک</a>
      </nav>
      <nav class="ftr-col" aria-labelledby="fc2"><h3 id="fc2">دانلود</h3>
        ${windows ? `
        <a href="${windows}" download>بوملک برای ویندوز</a>
        <a href="${mac}" download>بوملک برای مک</a>
        ` : `
        <a href="${app}/?install=windows">نصب روی ویندوز</a>
        <a href="${app}/?install=mac">نصب روی مک</a>
        `}
        <a href="${link('download-phone')}">نسخه PWA و اندروید</a>
        <a href="${app}" rel="noopener">نسخه وب</a>
      </nav>
      <nav class="ftr-col" aria-labelledby="fc3"><h3 id="fc3">راهنما</h3>
        <a href="${link('faq')}">پرسش‌های پرتکرار</a>
        <a href="${link('pricing')}"><span data-trial>${trial}</span> روز استفاده رایگان</a>
        <a href="${link('security')}">امنیت اطلاعات دفتر</a>
        ${guideLinks()}
      </nav>
    </div>
    <div class="ftr-mid">
      <div class="ftr-dl">
        ${windows ? `
        <a href="${windows}" download>${brand('win')}ویندوز</a>
        <a href="${mac}" download>${brand('mac')}مک</a>
        ` : `
        <a href="${app}/?install=windows">${brand('win')}ویندوز</a>
        <a href="${app}/?install=mac">${brand('mac')}مک</a>
        `}
        <a href="${link('download-phone')}" data-dev="ios">${brand('mac')}نسخه PWA</a>
        <a ${android.attributes}>${brand('and')}${android.label}</a>
      </div>
      ${windows ? `
      <!-- جای نمادهای رسمی: کد هر نماد بعد از صدور، به جای همین کارت گذاشته می‌شود -->
      <ul class="ftr-seals" aria-label="نمادهای اعتماد">
        <li><span class="seal">${icon('shield')}</span><span><b>اینماد</b><small>نماد اعتماد الکترونیکی</small></span></li>
        <li><span class="seal">${icon('card')}</span><span><b>زرین‌پال</b><small>پرداخت امن</small></span></li>
        <li><span class="seal">${icon('check')}</span><span><b>ساماندهی</b><small>نشان ملی ثبت</small></span></li>
      </ul>
      ` : ''}
    </div>
    <div class="ftr-bar">
      <p>© ${faYear()} بوملک · ساخته‌شده برای مشاوران املاک ایران</p>
      <a class="ftr-up" href="${backToTop}" aria-label="بازگشت به بالا">
        <span>بازگشت به بالا</span>${icon('down', 's')}
        <svg class="scroll-ring" viewBox="0 0 52 52" fill="none" stroke-width="1.35" aria-hidden="true">
          <circle cx="26" cy="26" r="22.5" stroke="currentColor" opacity=".2"/>
          <circle class="scroll-fill" cx="26" cy="26" r="22.5" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100" stroke-linecap="round"/>
        </svg>
      </a>
    </div>
  </div>
</footer>`;
}

export function installGuide({ app }: SiteProps['cfg']) {
  return `<aside class="iosg" id="ios-guide" popover aria-labelledby="iosg-t">
    <button class="iosg-x" type="button" popovertarget="ios-guide" popovertargetaction="hide" aria-label="بستن">${icon('x')}</button>
    <h3 id="iosg-t">${brand('mac')}نصب نسخه PWA</h3>
    <div class="iosg-steps" tabindex="0" role="region" aria-label="مراحل نصب">
      <p class="iosg-sub">با این چهار قدم، نسخه وب بوملک را به صفحه اصلی آیفون اضافه کنید.</p>
      <ol class="hw">
        <li><span class="hw-n">۱</span><span class="hw-t"><b>بوملک را در Safari باز کنید</b><small>با دکمه پایین، یا نوشتن نشانی در Safari.</small></span>
          <span class="hw-v"><span class="hw-url">${icon('lock', 's')}${new URL(app).host}</span></span></li>
        <li><span class="hw-n">۲</span><span class="hw-t"><b>دکمه اشتراک‌گذاری را بزنید</b><small>اگر پیدا نیست، اول «⋯» پایین صفحه را بزنید.</small></span>
          <span class="hw-v"><span class="hw-btn">⋯</span><span class="hw-btn on"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 9.5H7a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7.5a2 2 0 0 0-2-2h-1.5M12 14V3M8.5 6.5 12 3l3.5 3.5"/></svg></span></span></li>
        <li><span class="hw-n">۳</span><span class="hw-t"><b>Add to Home Screen</b><small>«افزودن به صفحه اصلی». کمی پایین بروید تا پیدایش کنید.</small></span>
          <span class="hw-v"><span class="hw-row"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/></svg>Add to Home Screen</span></span></li>
        <li><span class="hw-n">۴</span><span class="hw-t"><b>Add را بزنید</b><small>نشان بوملک کنار برنامه‌های دیگر می‌نشیند؛ از همان باز کنید.</small></span>
          <span class="hw-v"><span class="hw-app">${mark('hw')}<small>بوملک</small></span></span></li>
      </ol>
    </div>
    <a class="btn btn-lg btn-p iosg-go" href="${app}" rel="noopener">باز کردن بوملک در Safari${icon('chl')}</a>
  </aside>`;
}

export const navigationScript = `<script data-navigation>
document.addEventListener('click', (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (!event.target.closest?.('[data-dev="ios"]')) return;
  const guide = document.getElementById('ios-guide');
  if (!guide?.showPopover) return;
  event.preventDefault();
  guide.showPopover();
});
document.querySelectorAll('#menu a').forEach((link) => {
  link.addEventListener('click', () => document.getElementById('menu')?.hidePopover?.());
});

(function setupScrollRing() {
  const link = document.querySelector('.ftr-up');
  const fill = link?.querySelector('.scroll-fill');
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
})();
</script>`;
