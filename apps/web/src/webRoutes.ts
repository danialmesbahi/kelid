// همین مسیرها در میزبان وب و سرویس‌ورکر، پوستهٔ برنامه را می‌گیرند.
export const webPath =
  /^\/(?:(?:files(?:\/[\w-]+(?:\/edit)?)?|folders(?:\/[\w-]+)?|clients(?:\/new|\/[\w-]+\/edit)?|support(?:\/[\w-]+)?|add|import|calendar|deals|reports|menu|settings|plans|show)\/?)?$/;

// فقط پارامترهای خود برنامه از بخش خصوصی # به نشانی وب منتقل شوند.
const legacyParams = new Set(['c', 'd', 'all', 'new', 'f', 'tab', 'pay', 'change']);

export function cleanPath({ pathname, hash, search }: Pick<Location, 'pathname' | 'hash' | 'search'>): string | undefined {
  if (pathname !== '/' && pathname !== '/index.html') return;
  if (!hash.startsWith('#/')) return pathname === '/index.html' ? '/' + search + hash : undefined;

  const path = hash.slice(1).split(/[?#]/, 1)[0]!;
  if (!webPath.test(path)) return '/';
  const route = new URL(hash.slice(1), 'https://app.invalid');
  const params = new URLSearchParams(route.search || search);
  for (const key of [...params.keys()]) if (!legacyParams.has(key)) params.delete(key);
  const query = params.size ? '?' + params.toString() : '';
  return path + query + (route.hash === '#app-version' ? route.hash : '');
}
