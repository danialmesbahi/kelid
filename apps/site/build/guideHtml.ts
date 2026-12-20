import { guidePath, guides, type Guide } from './guides';
import { appShot, mark } from './render';
import { pageMeta, structuredData } from './seo';

export function guideLinks(current?: Guide) {
  return guides.filter((item) => item !== current).map((item) => `<a href="${guidePath(item)}">${item.label}</a>`).join('\n');
}

export function guideHtml(guide: Guide, site: string, indexable: boolean, styles: string) {
  const path = guidePath(guide);
  const url = site + path;
  const schema = structuredData({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article', '@id': url + '#article', mainEntityOfPage: url, headline: guide.title,
        description: guide.description, inLanguage: 'fa-IR', image: site + '/art/' + guide.image + '-860.webp',
        author: { '@type': 'Organization', name: 'بوملک', url: site + '/' },
      },
      {
        '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'بوملک', item: site + '/' },
          { '@type': 'ListItem', position: 2, name: guide.label, item: url },
        ],
      },
    ],
  });

  return `<!doctype html>
<html lang="fa-IR" dir="rtl" class="app">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${pageMeta(site, indexable, { path, title: guide.title + ' | بوملک', description: guide.description })}
${schema}
${styles}
<style>
.reader { max-width: 1040px; margin: auto; padding: 0 clamp(18px, 5vw, 56px) 56px; }
.reader header, .reader nav { display: flex; align-items: center; gap: 12px 24px; flex-wrap: wrap; }
.reader header { padding-block: 16px; justify-content: space-between; border-bottom: 1px solid var(--line); }
.reader nav { font-size: 15px; padding-top: 20px; }
.reader nav a { color: var(--pri); font-weight: 700; text-decoration: underline; text-underline-offset: 5px; }
.reader .intro { display: grid; grid-template-columns: 1.5fr 1fr; gap: 5%; align-items: center; margin-block: clamp(30px, 5vw, 58px); }
.reader h1 { font-size: clamp(29px, 4vw, 46px); line-height: 1.55; font-weight: 850; text-wrap: balance; }
.reader p, .reader li { font-size: clamp(16px, 1.9vw, 18px); line-height: 2.05; color: var(--ink2); }
.reader .intro p { margin-top: 20px; }
.reader .intro img { width: 100%; height: auto; border-radius: 22px; box-shadow: 0 20px 48px -22px #0e4d3f44; border: 1px solid var(--line); }
.reader .story { max-width: 710px; margin: auto; }
.reader h2 { font-size: clamp(21px, 3vw, 26px); margin: 36px 0 10px; line-height: 1.55; }
.reader aside { padding: 22px 26px; border-inline-start: 4px solid var(--pri); background: var(--paper2); border-radius: 16px; }
.reader aside h2 { color: var(--pri); margin-top: 0; font-size: 18px; }
.reader ul { list-style: none; margin: 0; padding: 0; }
.reader li { display: flex; gap: 10px; align-items: baseline; margin: 6px 0; }
.reader li::before { content: ''; width: 14px; height: 14px; flex: none; border: 1.5px solid var(--pri); border-radius: 4px; }
.reader .more { border-top: 1px solid var(--line); margin-top: 36px; }
@media(max-width: 680px) {
  .reader .intro { display: block; }
  .reader .intro img { display: block; max-width: 270px; margin: 24px auto 0; }
  .reader aside { padding: 16px; }
}
@media print {
  .reader nav, .reader .hdr-cta, .reader .intro img { display: none; }
  .reader .intro { display: block; }
  .reader h2 { break-after: avoid; }
  .reader aside, .reader ul { break-inside: avoid; }
}
</style>
</head>
<body>
<div class="reader">
  <header>
    <a class="logo" href="/">${mark('guide')}<b>بوملک</b></a>
    <a class="btn hdr-cta" href="/#download">نصب بوملک</a>
  </header>
  <nav aria-label="مسیر صفحه"><a href="/">بوملک</a><span aria-hidden="true">/</span><span aria-current="page">${guide.label}</span></nav>
  <main><article>
    <div class="intro">
      <div><h1>${guide.title}</h1><p>${guide.intro}</p></div>
      ${appShot(guide.image).replace('loading="lazy"', 'fetchpriority="high"')}
    </div>
    <div class="story">
      <aside><h2>نمونه برای تمرین</h2><p>${guide.example}</p></aside>
      ${guide.sections.map(({ title, body }) => `<section><h2>${title}</h2><p>${body}</p></section>`).join('\n')}
      <h2>چک‌لیست ${guide.label}</h2>
      <ul>${guide.checklist.map((text) => `<li>${text}</li>`).join('')}</ul>
      <nav class="more" aria-label="راهنماهای مرتبط">${guideLinks(guide)}<a href="/#how">روش کار بوملک</a></nav>
    </div>
  </article></main>
</div>
</body>
</html>`;
}
