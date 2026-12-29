import { esc, magazineTime, magPath, storyHtml, topics, type MagCard, type MagInput } from '../../../packages/core/src/mag';
import { toFaDigits } from '../../../packages/core/src/persian';
import { archivePath, archiveTitle, pageLinks, pageRange } from '../src/magPages';
import { icon } from './icon';
import { organization, pageMeta, structuredData } from './seo';

export type Story = MagInput & { minutes: number; publishAt: string; updatedAt: string };
const title = archiveTitle(1);
const description = 'مطالب بومگ درباره خرید و اجاره خانه، بازار مسکن، حقوق ملکی، معماری و تجربه مشاوران املاک را بخوانید.';
const path = '/mag/';
const publicAuthor = 'بومگ';

export function magHead(site: string, indexable: boolean, article?: Story, number = 1) {
  const page = article
    ? { path: magPath(article.slug), title: (article.seoTitle || article.title) + ' | بومگ', description: article.seoDescription || article.summary }
    : { path: archivePath(number), title: archiveTitle(number), description };
  const url = site + page.path;
  const publisher = organization(site);
  const image = article ? { path: article.cover, width: 0, height: 0, alt: article.coverAlt || article.title } : undefined;
  const head = pageMeta(site, indexable, page, image);
  const schema = article
    ? {
        '@type': 'BlogPosting',
        headline: article.title,
        description: page.description,
        articleSection: topics[article.category],
        image: site + article.cover,
        datePublished: article.publishAt,
        dateModified: article.updatedAt,
        author: { '@type': 'Organization', name: publicAuthor, url: site + path },
        publisher: { '@id': publisher['@id'] },
        isPartOf: { '@id': site + path + '#blog' },
      }
    : { '@type': 'Blog', '@id': site + path + '#blog', name: title, description, publisher: { '@id': publisher['@id'] } };
  const crumb = [
    { name: 'بوملک', item: site + '/' },
    { name: 'بومگ', item: site + path },
  ];
  if (article) crumb.push({ name: article.title, item: url });
  const json = structuredData({
    '@context': 'https://schema.org',
    '@graph': [
      { ...schema, url, inLanguage: 'fa-IR', mainEntityOfPage: url },
      publisher,
      { '@type': 'BreadcrumbList', itemListElement: crumb.map((c, i) => ({ '@type': 'ListItem', position: i + 1, ...c })) },
    ],
  });
  return (article ? head : head.replace('property="og:type" content="article"', 'property="og:type" content="website"')) + '\n' + json;
}

const clockIcon = '<svg class="ic s" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
function meta(card: MagCard) {
  return `<div class="bm-meta">
    <span class="bm-category">${topics[card.category]}</span>
    <time datetime="${card.publishAt}">${magazineTime(card.publishAt!)}</time>
    <span class="bm-minutes">${clockIcon}<span>${toFaDigits(card.minutes)} دقیقه<span class="bm-read-suffix"> مطالعه</span></span></span>
  </div>`;
}
function teaser(card: MagCard, top = false, hidden = false) {
  return `<article class="bm-post" data-topic="${card.category}"${hidden ? ' hidden' : ''}>
    <a href="${magPath(card.slug)}">
      <div class="bm-picture"><img src="${esc(card.cover)}" alt="${esc(card.coverAlt || card.title)}" ${top ? 'fetchpriority="high"' : 'loading="lazy"'}></div>
      <div class="bm-text">${meta(card)}
        <h2>${esc(card.title)}</h2><p>${esc(card.summary)}</p>
        <span class="bm-more">خواندن مطلب ${icon('fwd')}</span>
      </div>
    </a></article>`;
}
export function magazine(cards: MagCard[] = [], range = pageRange(Math.max(0, cards.length - 1), 1)) {
  const [latest, ...rest] = cards;
  const compact: Record<string, string> = { home: 'معاملات ملک', design: 'معماری و دکور' };
  return `<main id="main" class="bm wrap">
    <div class="bm-brand">
      <div class="bm-masthead"><h1>بومگ</h1><span>مجله املاک بوملک</span></div>
      <form class="bm-search" role="search" aria-label="جستجو در بومگ">
        <input type="search" placeholder="دنبال چه مطلبی می‌گردید؟" aria-label="جستجو در بومگ" enterkeyhint="search" autocomplete="off" maxlength="160" aria-controls="bm-results">
        <button type="button" class="bm-clear" aria-label="پاک کردن جستجو" hidden>${icon('x')}</button>
        <button type="submit" class="bm-submit" aria-label="نمایش نتایج جستجو">${icon('search', 'l')}</button>
      </form>
    </div>
    <div class="bm-topics" role="group" aria-label="موضوع مطالب">
      ${Object.entries(topics)
        .map(
          ([key, title]) => `<button type="button" data-filter="${key}" aria-label="${title}" aria-pressed="false" aria-controls="bm-results">
        <span class="bm-art" aria-hidden="true"></span><span class="bm-label">${compact[key] ? `<span class="bm-long">${title}</span><span class="bm-short">${compact[key]}</span>` : title}</span>${icon('check', 's')}</button>`,
        )
        .join('')}
    </div>
    <div id="bm-results">
      ${
        latest
          ? `<section class="bm-spot" aria-labelledby="bm-latest">
        <span id="bm-latest" class="bm-latest">${icon('spark')}جدیدترین مطلب</span>
        ${teaser(latest, true)}
      </section>`
          : ''
      }
      <div class="bm-list-head" ${rest.length ? '' : 'hidden'}>
        <h2 aria-live="polite">مطالب بیشتر</h2>
        <button type="button" class="bm-reset" hidden>${icon('x', 's')} همه مطالب</button>
      </div>
      <div class="bm-grid">${rest.map((c, i) => teaser(c, false, i < range.start || i >= range.end)).join('')}</div>
      <nav class="bm-pages" aria-label="صفحه‌بندی مطالب"${range.total === 1 ? ' hidden' : ''}>${pageLinks(range.page, range.total)}</nav>
      <div class="bm-empty" role="status" ${cards.length ? 'hidden' : ''}>
        ${icon(cards.length ? 'search' : 'doc', 'l')}
        <strong>${cards.length ? 'مطلبی پیدا نشد' : 'اولین مطلب بومگ به زودی منتشر می‌شود.'}</strong>
        ${cards.length ? '<p>عبارت کوتاه‌تری بنویسید یا موضوع را تغییر دهید.</p>' : ''}
      </div>
    </div>
  </main>`;
}
function readingContent(article: Story) {
  let index = 0;
  const html = storyHtml(article.content, (node) => {
    if (node.content?.some((item) => item.text?.trim())) return 'section-' + ++index;
  });
  return `<div class="bm-prose">${html}</div>`;
}
const linkIcon =
  '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L12 5m2 6a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19"/></svg>';

export function story(article: Story, related: MagCard[]) {
  const changed = Date.parse(article.updatedAt) - Date.parse(article.publishAt) > 60000;
  const path = magPath(article.slug);
  return `<main id="main" class="bm wrap" data-story="${path}">
    <div class="bm-progress" aria-hidden="true"></div>
    <div class="bm-story-nav">
      <a class="bm-back" href="/mag/">${icon('back')}همه مطالب بومگ</a>
      <button class="bm-copy" type="button" hidden>${linkIcon}<span aria-live="polite">کپی لینک</span></button>
    </div>
    <article class="bm-story">
      <header class="bm-intro">
        <div class="bm-intro-text">
          <a class="bm-subject" data-filter="${article.category}" href="/mag/?topic=${article.category}">
            <span class="bm-art" aria-hidden="true"></span>${topics[article.category]}${icon('chl', 's')}
          </a>
          <h1>${esc(article.title)}</h1>
          <p class="bm-deck">${esc(article.summary)}</p>
          <div class="bm-credits">
            <img src="/logo.svg" width="38" height="38" alt="">
            <div><strong>${publicAuthor}</strong>
            <time datetime="${article.publishAt}">${magazineTime(article.publishAt)}</time></div>
            <span class="bm-minutes">${clockIcon}${toFaDigits(article.minutes)} دقیقه مطالعه</span>
          </div>
        </div>
        <div class="bm-cover"><img fetchpriority="high" src="${esc(article.cover)}" alt="${esc(article.coverAlt || article.title)}"></div>
      </header>
      ${readingContent(article)}
      ${changed ? `<p class="bm-updated">آخرین ویرایش <time datetime="${article.updatedAt}">${magazineTime(article.updatedAt)}</time></p>` : ''}
    </article>
    ${related.length ? `<section class="bm-related"><h2>پیشنهاد بومگ برای شما</h2><div class="bm-grid${related.length === 1 ? ' bm-single' : related.length === 2 ? ' bm-pair' : ''}">${related.map((c) => teaser(c)).join('')}</div></section>` : ''}
  </main>`;
}

export function fillMagazine(template: string, cards: MagCard[], article?: Story, version?: string, requestedPage = 1) {
  const origin = template.match(/<link rel="canonical" href="(https?:\/\/[^/"]+)\/mag\/">/)?.[1];
  if (!origin || !template.includes('<!--mag-head-->') || !template.includes('<!--mag-body-->')) throw Error('Missing magazine template');
  const indexable = template.includes('name="robots" content="index,');
  const range = pageRange(Math.max(0, cards.length - 1), requestedPage);
  const main = article ? story(article, cards) : magazine(cards, range);
  const body = version ? main.replace('<main ', `<main data-mag-version="${esc(version)}" `) : main;
  return template
    .replace(/<!--mag-head-->[\s\S]*?<!--\/mag-head-->/, () => magHead(origin, indexable, article, range.page))
    .replace(/<!--mag-body-->[\s\S]*?<!--\/mag-body-->/, () => body);
}
