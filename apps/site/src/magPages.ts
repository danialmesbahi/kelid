import { toFaDigits } from '../../../packages/core/src/persian';

// The first response uses the compact layout. The browser adapts to the actual grid.
export const compactSize = 8;
export const desktopSize = 9;

export function pageNumber(value: unknown) {
  return typeof value === 'string' && /^[1-9]\d{0,8}$/.test(value) ? Number(value) : 1;
}

export function pageRange(count: number, requested: number, size = compactSize) {
  const total = Math.max(1, Math.ceil(count / size));
  const page = Math.min(total, requested);
  const start = (page - 1) * size;
  const end = Math.min(count, start + size);
  return { page, total, start, end };
}

export function archiveTitle(page: number) {
  return 'بومگ | مجله املاک بوملک' + (page > 1 ? ' | صفحه ' + toFaDigits(page) : '');
}

export function archivePath(page: number, topic?: string) {
  const params = new URLSearchParams();
  if (topic) params.set('topic', topic);
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return query ? '/mag/?' + query : '/mag/';
}

const arrow = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>';

// The same links work before JS loads and after filtering. Keep search terms off the URL.
export function pageLinks(page: number, total: number, topic?: string, searching = false) {
  if (total <= 1) return '';
  function link(n: number, label: string, inner: string, cls: string) {
    const props = `class="${cls}" aria-label="${label}"`;
    if (n < 1 || n > total) return `<span ${props} aria-disabled="true">${inner}</span>`;
    if (n === page) return `<span ${props} aria-current="page">${inner}</span>`;
    if (searching) return `<button type="button" data-page="${n}" ${props}>${inner}</button>`;
    const href = archivePath(n, topic).replaceAll('&', '&amp;');
    return `<a href="${href}" data-page="${n}" ${props}>${inner}</a>`;
  }
  const numbers = [1, page - 1, page, page + 1, total].filter((n, i, all) => n >= 1 && n <= total && all.indexOf(n) === i);
  const links = numbers.map((n, i) => {
    const gap = i > 0 && numbers[i - 1]! < n - 1 ? '<span class="bm-gap" aria-hidden="true">…</span>' : '';
    const digits = toFaDigits(n);
    return gap + link(n, 'صفحه ' + digits, digits, Math.abs(n - page) > 1 ? 'bm-far' : 'bm-num');
  });
  const previous = link(page - 1, 'صفحه قبل', arrow + '<span>قبلی</span>', 'bm-prev');
  const next = link(page + 1, 'صفحه بعد', '<span>بعدی</span>' + arrow, 'bm-next');
  return previous + '<div class="bm-numbers">' + links.join('') + '</div>' + next;
}
