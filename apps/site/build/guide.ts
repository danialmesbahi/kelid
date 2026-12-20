import { guidePath, guides, type Guide, type GuideSlug } from './guides';
import { toFaDigits } from '../../../packages/core/src/persian';
import { icon } from './icon';
import { appShot } from './render';
import { pageMeta, structuredData } from './seo';

export function guideLinks(current?: Guide) {
  return guides.filter((item) => item !== current).map((item) => current
    ? `<a class="btn btn-s" href="${guidePath(item)}">${item.label}${icon('chl', 's')}</a>`
    : `<a href="${guidePath(item)}">${item.label}</a>`).join('\n');
}

export function guideLink(slug: GuideSlug) {
  const guide = guides.find((item) => item.slug === slug);
  if (!guide) throw new Error('Missing guide ' + slug);
  return `<a class="guide-link" href="${guidePath(guide)}">${guide.label}</a>`;
}

export function guideHead(guide: Guide, site: string, indexable: boolean) {
  const path = guidePath(guide);
  const url = site + path;
  const image = guide.slug === 'voice-listing'
    ? { path: '/ai/poster.jpg', width: 1920, height: 1080, alt: 'تبدیل صدای مشاور به مشخصات ملک در فرم بوملک' }
    : { path: '/art/' + guide.image + '-860.webp', width: 860, height: 1120, alt: guide.label + ' در بوملک' };
  const organization = site + '/#org';
  const schema = structuredData({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article', '@id': url + '#article', mainEntityOfPage: url, headline: guide.title,
        description: guide.description, inLanguage: 'fa-IR', image: site + image.path,
        url, author: { '@id': organization }, publisher: { '@id': organization },
        isPartOf: { '@id': site + '/#site' }, about: { '@id': site + '/#software' },
      },
      {
        '@type': 'Organization', '@id': organization, name: 'بوملک', url: site + '/', logo: site + '/icons/icon-192.png',
      },
      {
        '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'بوملک', item: site + '/' },
          { '@type': 'ListItem', position: 2, name: guide.label, item: url },
        ],
      },
    ],
  });
  return pageMeta(site, indexable, { path, title: guide.title + ' | بوملک', description: guide.description }, image) + '\n' + schema;
}

export function guideContent(guide: Guide) {
  return `<main id="main" class="wrap">
  <article>
    <div class="step guide-intro">
      <div class="sec-hd">
        <nav class="eb" aria-label="مسیر صفحه"><a href="/">بوملک</a>${icon('chl', 's')}<span aria-current="page">${guide.label}</span></nav>
        <h1>${guide.title}</h1>
        <p class="lead">${guide.intro}</p>
        <a class="btn btn-lg btn-p" href="#example">شروع با یک نمونه${icon('down', 's')}</a>
      </div>
      <div class="step-v">${appShot(guide.image, 'high')}</div>
    </div>
    <div class="guide-body">
      <aside id="example">
        <h2 class="eb">نمونه برای تمرین</h2>
        <p>${guide.example}</p>
      </aside>
      ${guide.sections.map(({ title, body }, index) => `<section>
        <h2><span class="n" aria-hidden="true">${toFaDigits(index + 1)}</span>${title}</h2>
        <p>${body}</p>
      </section>`).join('\n')}
      <section>
        <h2>چک‌لیست ${guide.label}</h2>
        <ul class="security-points">${guide.checklist.map((text) => `<li>${icon('check', 's')}${text}</li>`).join('')}</ul>
      </section>
      <nav aria-label="راهنماهای مرتبط">
        <h2 class="eb">راهنماهای مرتبط</h2>
        <div class="guide-links">${guideLinks(guide)}<a class="btn btn-s" href="/how">روش کار بوملک${icon('chl', 's')}</a></div>
      </nav>
    </div>
  </article>
</main>`;
}
