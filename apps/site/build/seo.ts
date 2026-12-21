import { guidePath, guides } from './guides';
import { socialProfiles } from './social';

export const introduction = 'بوملک (Boomelk) نرم‌افزار فایلینگ و مدیریت مشتریان (CRM) برای مشاوران املاک است.';
const iconPath = '/icons/icon-192.png';

export function organization(site: string) {
  return {
    '@type': 'Organization', '@id': site + '/#org', name: 'بوملک', alternateName: 'Boomelk',
    url: site + '/', logo: site + iconPath, sameAs: socialProfiles.map(({ url }) => url),
  };
}

export function product(site: string) {
  return {
    '@id': site + '/#software', name: 'بوملک', alternateName: ['Boomelk', 'نرم‌افزار املاک بوملک'],
    url: site + '/', description: home.description,
  };
}

export const home = {
  path: '/',
  title: 'نرم‌افزار املاک بوملک | فایلینگ، CRM و ثبت ملک با هوش مصنوعی',
  keywords: [
    'نرم‌افزار املاک بوملک',
    'نرم‌افزار مشاور املاک',
    'فایلینگ املاک',
    'CRM املاک',
    'مدیریت مشتریان املاک',
    'ثبت صوتی ملک با هوش مصنوعی',
    'نرم‌افزار املاک آفلاین',
  ],
  description: introduction + ' ملک را با صدا ثبت کنید، مشتری مناسب پیدا کنید و بازدیدها را پیگیری کنید.',
};

export function siteOrigin(value: string): string {
  const url = new URL(value);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.href !== url.origin + '/') {
    throw new Error('VITE_SITE_URL باید نشانی ریشه سایت باشد.');
  }
  return url.origin;
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const cover = { path: '/og.png', width: 1200, height: 630, alt: 'نشان بوملک روی آسمان شب تهران' };

// فقط تا تأیید مالکیت دامنه در اینماد
export function enamadCodeFor(site: string, indexable: boolean) {
  return indexable && site === 'https://boomelk.ir' ? '30260260' : '';
}

export function pageMeta(
  site: string,
  indexable: boolean,
  page: Pick<typeof home, 'title' | 'description' | 'path'> = home,
  image = cover,
) {
  const url = site + page.path;
  const title = escape(page.title);
  const enamadCode = page === home ? enamadCodeFor(site, indexable) : '';
  const verification = enamadCode ? `<meta name="enamad" content="${enamadCode}" />\n` : '';
  const description = escape(page.description);
  return `${verification}<title>${title}</title>
<meta name="description" content="${description}">
${page === home ? `<meta name="keywords" content="${escape(home.keywords.join(', '))}">` : ''}
<link rel="canonical" href="${url}">
<meta name="robots" content="${indexable ? 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1' : 'noindex'}">
<meta name="theme-color" content="#0E4D3F">
<meta name="color-scheme" content="light">
<meta name="application-name" content="بوملک">
<meta property="og:type" content="${page === home ? 'website' : 'article'}">
<meta property="og:locale" content="fa_IR">
<meta property="og:site_name" content="بوملک">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${site}${escape(image.path)}">
<meta property="og:image:width" content="${image.width}">
<meta property="og:image:height" content="${image.height}">
<meta property="og:image:alt" content="${escape(image.alt)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" sizes="192x192" href="${iconPath}">
<link rel="icon" href="/favicon.ico" sizes="16x16 24x24 32x32 48x48">
<link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">`;
}

export function structuredData(data: object) {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

export function robots(site: string, indexable: boolean) {
  // دسترسی جست‌وجوی ChatGPT مستقل از ربات آموزش مدل است.
  return `User-agent: OAI-SearchBot\nUser-agent: *\nAllow: /\n${indexable ? '\nSitemap: ' + site + '/sitemap.xml\n' : ''}`;
}

export function sitemap(site: string) {
  // تاریخ ساخت لزوماً زمان ویرایش محتوای صفحه نیست.
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['/', ...guides.map(guidePath)].map((path) => `  <url><loc>${site}${path}</loc></url>`).join('\n')}
</urlset>
`;
}
