import { newId } from '@kelid/core';
import { adminBookmark } from './adminRoutes';

let pendingSearch: string | undefined;

function upgradeBookmark() {
  const bookmark = adminBookmark(location);
  if (!bookmark || bookmark.url === location.pathname + location.search + location.hash) return;
  pendingSearch = bookmark.query;
  history.replaceState({ ...history.state, key: newId() }, '', bookmark.url);
}

// لینک قدیمی ممکن است در برگهٔ باز فقط بخش # را عوض کند.
upgradeBookmark();
window.addEventListener('popstate', upgradeBookmark);
if (import.meta.hot) import.meta.hot.dispose(() => window.removeEventListener('popstate', upgradeBookmark));

export function takeOfficeSearch() {
  const value = pendingSearch;
  pendingSearch = undefined;
  return value;
}
