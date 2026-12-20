import { sitePath } from './siteRoutes';

export function setupAnalytics(id: string, origin: string) {
  const footer = document.querySelector('.ftr-bar');
  if (!footer || location.origin !== origin || !sitePath.test(location.pathname)) return;
  if (navigator.doNotTrack === '1' || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return;

  const key = 'boomelk.analytics.' + id;
  const label = document.createElement('label');
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  label.append(checkbox, ' اجازه استفاده از کوکی برای آمار بازدید این سایت در Google Analytics');
  footer.append(label);

  const target = window as unknown as Window & { dataLayer?: IArguments[] } & Record<string, unknown>;
  let started = false;
  function load() {
    // Never forward query parameters, fragments, form contents or the incoming URL.
    if (started || location.search || location.hash || !sitePath.test(location.pathname)) return;
    started = true;
    const queue = target.dataLayer ??= [];
    // gtag.js uses the Arguments object to distinguish commands from array data.
    // eslint-disable-next-line prefer-rest-params
    function tag(..._args: unknown[]) { queue.push(arguments); }
    tag('consent', 'default', {
      analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
    });
    tag('js', new Date());
    tag('config', id, {
      cookie_domain: 'none', cookie_flags: 'SameSite=Lax;Secure',
      allow_google_signals: false, allow_ad_personalization_signals: false,
      page_location: origin + '/', page_referrer: '', send_page_view: true,
    });
    const script = document.createElement('script');
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + id;
    document.head.append(script);
  }
  function apply(enabled: boolean) {
    checkbox.checked = enabled;
    if (enabled) return load();
    if (!started) return;
    target['ga-disable-' + id] = true;
    for (const name of ['_ga', '_ga_' + id.slice(2)]) {
      document.cookie = name + '=; Max-Age=0; Path=/; SameSite=Lax; Secure';
    }
    location.reload();
  }
  try {
    checkbox.checked = localStorage.getItem(key) === 'yes';
  } catch {
    // Storage may be disabled. Only a click can opt in for the current page.
  }
  if (checkbox.checked) load();
  checkbox.addEventListener('change', () => {
    try {
      if (checkbox.checked) localStorage.setItem(key, 'yes');
      else localStorage.removeItem(key);
    } catch { /* No persistent choice. */ }
    apply(checkbox.checked);
  });
  window.addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) apply(event.newValue === 'yes');
  });
}
