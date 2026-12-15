import { cleanPath } from './webRoutes';

export const desktopRoutes = !!window.kelid || location.protocol === 'file:';

function upgradeBookmark() {
  const path = cleanPath(location);
  if (path) history.replaceState(history.state, '', path);
}

if (!desktopRoutes) {
  // پیش از روتر، حتی وقتی روی صفحهٔ اصلی فقط بخش # نشانی عوض می‌شود.
  upgradeBookmark();
  window.addEventListener('popstate', upgradeBookmark);
  if (import.meta.hot) import.meta.hot.dispose(() => window.removeEventListener('popstate', upgradeBookmark));
}
