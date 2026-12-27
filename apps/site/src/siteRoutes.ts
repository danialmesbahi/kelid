// فایل‌های واقعی داخل پوشه‌های ai و download مسیر صفحه نیستند.
export const sitePath = /^\/(?:(?:ai|how|features|security|offline|download|download-phone|trial|faq)\/?)?$/;

export function sectionPath(id: string): string | undefined {
  if (id === 'top' || id === 'main') return '/';
  const path = '/' + id;
  if (id && sitePath.test(path)) return path;
}

/** لینک‌های قدیمی و کدهای QR چاپ‌شده همچنان به همان بخش بروند. */
export function siteBookmark({ pathname, hash }: Pick<Location, 'pathname' | 'hash'>) {
  const old = hash.replace(/^#\/?/, '').replace(/\/$/, '');
  const current = pathname.slice(1).replace(/\/$/, '');
  if (old === 'pricing') return 'trial';
  if (sectionPath(old)) return old;
  if (sectionPath(current)) return current;
  return 'top';
}
