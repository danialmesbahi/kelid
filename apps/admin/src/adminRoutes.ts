// همین مسیرها در میزبان پنل مجازند. مسیر API جداست.
export const adminPath = /^\/(?:(?:offices\/[\w-]+|payments|plans|tickets(?:\/[\w-]+\/[\w-]+)?|beta|managers|mag(?:\/[\w-]+)?)\/?)?$/;

const statuses: Record<string, readonly string[]> = {
  '/': ['active', 'trial', 'ending', 'expired', 'suspended', 'pilot'],
  '/payments': ['paid', 'pending', 'failed', 'canceled'],
  '/tickets': ['open', 'answered', 'closed'],
  '/beta': ['done'],
};

export function adminBookmark({ pathname, hash, search }: Pick<Location, 'pathname' | 'hash' | 'search'>) {
  if (pathname !== '/' && pathname !== '/index.html') return;
  const legacy = hash.startsWith('#/');
  if (!legacy && pathname === '/' && !search) return;
  const raw = legacy ? hash.slice(1).split('#', 1)[0]! : '/';
  const path = raw.split('?', 1)[0]!;
  if (!adminPath.test(path)) return { url: '/', query: '' };

  const route = path.replace(/\/$/, '') || '/';
  const params = new URLSearchParams(raw.includes('?') ? raw.slice(raw.indexOf('?')) : search);
  const safe = new URLSearchParams();
  const status = params.get('s');
  const section = params.get('t');
  if (route === '/plans' && (section === 'code' || section === 'public')) safe.set('t', section);
  if (route === '/beta' && params.get('t') === 'errors') safe.set('t', 'errors');
  if (status && statuses[route]?.includes(status)) safe.set('s', status);
  const url = route + (safe.size ? '?' + safe.toString() : '');
  // شماره یا نام دفتر در نشانی و تاریخچه تازه ذخیره نشود.
  const query = route === '/' ? (params.get('q') ?? '') : '';
  return { url, query };
}
