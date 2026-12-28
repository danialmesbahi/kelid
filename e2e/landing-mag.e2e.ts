import { expect, test } from '@playwright/test';
import { fillMagazine, type Story } from '../apps/site/build/mag';

for (const width of [320, 768, 1280]) {
  test(`magazine shares the site shell at ${width}px and stays navigable without articles`, async ({ page }) => {
    await page.route('https://trustseal.enamad.ir/**', (route) => route.abort());
    await page.setViewportSize({ width, height: 820 });
    await page.goto('http://localhost:5276/');
    const header = page.locator('.hdr');
    await header.evaluate((el) => el.setAttribute('data-alive', 'yes'));
    await expect(page.locator('.hdr a[href="/mag/"], #menu a[href="/mag/"]')).toHaveCount(0);
    const magazine = page.locator('footer').getByRole('link', { name: 'بومگ', exact: true });
    await expect(magazine).toHaveAttribute('href', '/mag/');
    await expect(page.locator('.ftr-b > p + .ftr-links > .ftr-mag')).toHaveCount(1);
    const instagram = page.locator('.ftr-links .ftr-socials a[href*="instagram.com"]');
    await expect(instagram).toBeVisible();
    const social = (await instagram.boundingBox())!;
    const mag = (await magazine.boundingBox())!;
    const divider = await page.locator('.ftr-socials').evaluate((el) => {
      const style = getComputedStyle(el, '::before');
      return [style.width, style.height];
    });
    expect(divider).toEqual(['1px', '22px']);
    expect(mag.x - (social.x + social.width)).toBeCloseTo(12 + 1 + 12, 0);
    expect(social.y + social.height / 2).toBeCloseTo(mag.y + mag.height / 2, 0);
    await expect(page.locator('.ftr-socials a[href="/mag/"], .ftr-col .ftr-mag')).toHaveCount(0);
    await magazine.click();
    await expect(page.locator('main h1')).toHaveText('بومگ');
    await expect(page.locator('.bm-empty')).toBeVisible();
    await expect(page.locator('.bm-topics button')).toHaveCount(6);
    await expect(page.locator('.bm-art')).toHaveCount(6);
    const search = page.getByRole('searchbox');
    await search.fill('خانه');
    await page.locator('[data-filter=design]').click();
    await expect(page.locator('.bm-list-head')).toContainText('معماری و دکوراسیون');
    await expect(page.locator('[data-filter=design]')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('.bm-reset').click();
    await expect(search).toHaveValue('');
    await expect(page.locator('.bm-topics [aria-pressed=true]')).toHaveCount(0);
    await expect(header).toHaveAttribute('data-alive', 'yes');
    await expect(page.locator('footer a[href="/mag/"]')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.goBack();
    await expect(page.locator('.hdr')).toHaveAttribute('data-alive', 'yes');
    await expect(page.locator('main.bm')).toHaveCount(0);
  });
}

test('the magazine and Instagram footer icons share motion and respect reduced motion', async ({ page }) => {
  await page.route('https://trustseal.enamad.ir/**', (route) => route.abort());
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('http://localhost:5276/');
  const icons = page.locator('.ftr-mag .ic, .ftr-socials a[href*="instagram.com"] .ic');
  const details = page.locator('.book-lines, .ig-lens');
  await expect(icons).toHaveCount(2);
  await expect(details).toHaveCount(2);
  for (const detail of await details.all()) {
    await expect(detail).toHaveCSS('animation-name', 'ftr-focus');
    await expect(detail).toHaveCSS('animation-duration', '5s');
  }
  for (const icon of await icons.all()) {
    await icon.hover();
    await expect(icon).toHaveCSS('transform', /matrix/);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const detail of await details.all()) await expect(detail).toHaveCSS('animation-name', 'none');
  for (const icon of await icons.all()) {
    await icon.hover();
    await expect(icon).toHaveCSS('transform', 'none');
  }
});

test('the latest post appears once and joins search and topic results without losing navigation state', async ({ page }) => {
  const date = '2026-03-01T10:00:00Z';
  const base: Story = {
    title: 'خرید خانه در محله جدید',
    slug: 'buy',
    category: 'home',
    summary: 'بازدید از محله',
    cover: '/art/city-tehran-480.webp',
    coverAlt: 'تهران',
    minutes: 1,
    publishAt: date,
    updatedAt: date,
    content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'یک خانه' }] }] },
    seoTitle: '',
    seoDescription: '',
  };
  const content = {
    type: 'doc',
    content: Array.from({ length: 3 }, (_, i) => [
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'نور اتاق ' + i }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'پنجره را باز کنید. '.repeat(60) }] },
    ]).flat(),
  };
  const posts: Story[] = [
    base,
    { ...base, content, title: 'نور خانه کوچک', category: 'design', slug: 'light' },
    { ...base, title: 'رنگ اتاق', category: 'design', slug: 'color' },
  ];
  const url = 'http://localhost:5276/mag/';
  const template = await (await page.request.get(url)).text();
  await page.route('https://trustseal.enamad.ir/**', (route) => route.abort());
  await page.route(url, (route) => route.fulfill({ contentType: 'text/html', body: fillMagazine(template, posts) }));
  await page.route(url + 'light/', (route) => route.fulfill({ contentType: 'text/html', body: fillMagazine(template, [], posts[1]) }));
  await page.route(url + 'light/view', (route) => route.fulfill({ status: 204 }));
  await page.goto(url);
  const latest = page.getByRole('region', { name: 'جدیدترین مطلب' });
  await expect(latest.locator('h2')).toHaveText(base.title);
  await expect(latest.locator('a')).toHaveAttribute('href', '/mag/buy/');
  await expect(page.locator('.bm-slide, .bm-controls, [data-step]')).toHaveCount(0);
  await expect(page.locator('.bm-grid h2')).toHaveText(['نور خانه کوچک', 'رنگ اتاق']);
  await expect(page.locator('.bm-post')).toHaveCount(3);
  const input = page.getByRole('searchbox');
  await input.fill('محله جدید');
  await expect(latest).toBeHidden();
  await expect(page.locator('.bm-grid .bm-post:visible h2')).toHaveText([base.title]);
  await input.fill('');
  await expect(latest.locator('h2')).toHaveText(base.title);
  await page.locator('[data-filter=design]').click();
  await expect(page.locator('.bm-post:visible')).toHaveCount(2);
  await input.fill('كوچك نور');
  await expect(page.locator('.bm-post:visible')).toHaveCount(1);
  await page.locator('.bm-post:visible a').click();
  await expect(page.locator('.bm-story')).toBeVisible();
  await page.goBack();
  await expect(input).toHaveValue('كوچك نور');
  await expect(page.locator('.bm-post:visible')).toHaveCount(1);
  await page.getByRole('button', { name: 'پاک کردن جستجو' }).click();
  await expect(page.locator('.bm-post:visible')).toHaveCount(2);
  await page.locator('.bm-reset').click();
  await expect(latest.locator('h2')).toHaveText(base.title);
  await expect(page.locator('.bm-grid h2')).toHaveText(['نور خانه کوچک', 'رنگ اتاق']);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.locator('.bm-grid [href="/mag/light/"]').click();
  await expect(page.locator('.bm-index,.bm-tools,.bm-font')).toHaveCount(0);
  await expect(page.locator('.bm-story .bm-prose > h2')).toHaveCount(3);
  await expect(page.locator('.bm-story .bm-prose')).toBeVisible();
  await page.locator('.bm-subject').click();
  await expect(page.locator('.bm-post:visible')).toHaveCount(2);
  await expect(page.locator('[data-filter=design]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(url + '?topic=design');
  await page.locator('footer a[href="/mag/"]').click();
  await expect(page.locator('.bm-post:visible')).toHaveCount(3);
  await page.goBack();
  await expect(page.locator('[data-filter=design]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.bm-post:visible')).toHaveCount(2);
});

test('the public archive pages the grid independently of the latest article and searches the entire magazine', async ({ page }) => {
  const url = 'http://localhost:5276/mag/';
  const template = await (await page.request.get(url)).text();
  const posts: Story[] = Array.from({ length: 21 }, (_, i) => ({
    slug: 'post-' + i, title: 'راهنمای خانه ' + i, summary: i === 20 ? 'پنجره شرقی' : 'بازدید خانه', category: i < 12 ? 'home' : 'design',
    cover: '/art/city-tehran-480.webp', coverAlt: 'خانه', minutes: 1, publishAt: '2026-03-01T10:00:00Z', updatedAt: '2026-03-01T10:00:00Z',
    seoTitle: '', seoDescription: '', content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'خانه' }] }] },
  }));
  await page.route('https://trustseal.enamad.ir/**', (route) => route.abort());
  await page.route(/^http:\/\/localhost:5276\/mag\/(\?.*)?$/, (route) =>
    route.fulfill({ contentType: 'text/html', body: fillMagazine(template, posts) }));
  await page.route(url + 'post-10/', (route) => route.fulfill({ contentType: 'text/html', body: fillMagazine(template, [], posts[10]) }));
  await page.route(url + 'post-10/view', (route) => route.fulfill({ status: 204 }));
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.goto(url);
  const grid = page.locator('.bm-grid .bm-post:visible');
  const next = page.locator('.bm-pages .bm-next');
  const current = page.locator('.bm-pages [aria-current=page]');
  const cardSize = () => grid.first().evaluate((el) => [el.clientWidth, el.querySelector('.bm-picture')!.clientHeight]);
  await expect(grid).toHaveCount(9);
  const desktopSize = await cardSize();
  await expect(next).toHaveAttribute('href', '/mag/?page=2');
  await next.click();
  await expect(page).toHaveURL(url + '?page=2');
  await expect(grid.first()).toContainText('خانه 10');
  await expect(grid).toHaveCount(9);
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', url + '?page=2');
  await grid.first().locator('a').click();
  await expect(page.locator('.bm-story')).toBeVisible();
  await page.goBack();
  await expect(current).toHaveText('۲');
  await expect(grid.first()).toContainText('خانه 10');
  await next.click();
  await expect(grid).toHaveCount(2);
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  expect(await cardSize()).toEqual(desktopSize);
  await page.setViewportSize({ width: 768, height: 820 });
  await expect(grid).toHaveCount(4);
  await page.locator('.bm-pages .bm-prev').click();
  await expect(grid).toHaveCount(8);
  const tabletSize = await cardSize();
  await page.locator('[data-filter=design]').click();
  await expect(page.locator('.bm-spot')).toBeHidden();
  await expect(grid).toHaveCount(8);
  await page.locator('.bm-numbers [data-page="2"]').click();
  await expect(grid).toHaveCount(1);
  expect(await cardSize()).toEqual(tabletSize);
  await expect(page.locator('.bm-list-head h2')).toBeFocused();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('.bm-reset').click();
  await next.click();
  await expect(page).toHaveURL(url + '?page=2');
  expect(await grid.first().evaluate((card) => card.getAnimations().length)).toBe(0);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.reload();
  await expect(grid).toHaveCount(8);
  await expect(current).toHaveText('۲');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await expect(page.locator('.bm-spot h2')).toHaveText('راهنمای خانه 0');
  await expect(page.locator('.bm-grid a[href="/mag/post-0/"]')).toHaveCount(0);
  await next.click();
  await expect(grid).toHaveCount(4);
  await expect(page).toHaveURL(url + '?page=3');
  await page.locator('[data-filter=home]').click();
  await expect(current).toHaveText('۱');
  await expect(grid).toHaveCount(8);
  await next.click();
  await expect(grid).toHaveCount(4);
  await expect(page).toHaveURL(url + '?topic=home&page=2');
  await page.locator('.bm-reset').click();
  await page.getByRole('searchbox').fill('شرقی');
  await expect(grid).toHaveCount(1);
  await expect(grid).toContainText('خانه 20');
  await expect(page.locator('.bm-pages')).toBeHidden();
  await page.getByRole('searchbox').fill('خانه');
  await next.click();
  await expect(grid).toHaveCount(8);
  await expect(page).toHaveURL(url + '?page=2');
  await page.goBack();
  await expect(page.getByRole('searchbox')).toHaveValue('خانه');
  await expect(current).toHaveText('۱');
});

test('slow magazine navigation shows only the missing content and clears failed image placeholders', async ({ page }) => {
  const url = 'http://localhost:5276/mag/';
  const template = await (await page.request.get(url)).text();
  const article: Story = {
    slug: 'light', title: 'نور خانه', summary: 'نور اتاق', category: 'design', cover: '/mag/media/light.webp', coverAlt: 'نور',
    minutes: 1, publishAt: '2026-03-01T10:00:00Z', updatedAt: '2026-03-01T10:00:00Z', seoTitle: '', seoDescription: '',
    content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'خانه' }] }] },
  };
  function gate() {
    let release!: () => void;
    const wait = new Promise<void>((resolve) => { release = resolve; });
    return { wait, release };
  }
  const archive = gate(), story = gate(), cover = gate();
  await page.setViewportSize({ width: 320, height: 780 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('https://trustseal.enamad.ir/**', (route) => route.abort());
  await page.route(url, async (route) => {
    await archive.wait;
    await route.fulfill({ contentType: 'text/html', body: fillMagazine(template, [article]) });
  });
  await page.route(url + 'light/', async (route) => {
    await story.wait;
    await route.fulfill({ contentType: 'text/html', body: fillMagazine(template, [], article) });
  });
  await page.route(url + 'light/view', (route) => route.fulfill({ status: 204 }));
  await page.route(url + 'media/light.webp', async (route) => {
    await cover.wait;
    await route.abort();
  });
  await page.goto('http://localhost:5276/');
  await page.locator('footer a[href="/mag/"]').click();
  const shell = page.locator('.bm-loading[aria-busy=true]');
  await expect(shell.locator('.bm-sk-search')).toBeVisible();
  await expect(shell.locator('.bm-spot .bm-picture.skel')).toBeVisible();
  await expect(shell.locator('.bm-sk-search')).toHaveCSS('animation-name', 'none');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  archive.release();
  await expect(page.locator('.bm-spot img.skel')).toBeVisible();
  await expect(shell).toHaveCount(0);
  await expect(page.locator('.bm-spot h2')).toHaveText(article.title);
  cover.release();
  await expect(page.locator('.bm-spot img.skel')).toHaveCount(0);
  await page.locator('.bm-spot a').click();
  await expect(shell.locator('.bm-prose .skel').first()).toBeVisible();
  story.release();
  await expect(page.locator('main .bm-prose')).toHaveText('خانه');
  await expect(shell).toHaveCount(0);
  await expect(page.locator('main')).not.toHaveAttribute('aria-busy', 'true');
});

// Only replace the SSE transport. Tabs still coordinate through the browser.
function mockEditions() {
  class Editions {
    onmessage?: (event: MessageEvent) => void;
    signal = (event: Event) => this.onmessage?.(event as MessageEvent);
    constructor() {
      document.documentElement.dataset.listening = 'yes';
      window.addEventListener('edition', this.signal);
    }
    close() {
      delete document.documentElement.dataset.listening;
      window.removeEventListener('edition', this.signal);
    }
  }
  Object.defineProperty(window, 'EventSource', { value: Editions });
}

test('empty magazine tabs share a stream, catch up on reload and take over when the first tab closes', async ({ page, context }) => {
  const url = 'http://localhost:5276/mag/';
  const template = await (await page.request.get(url)).text();
  const post = {
    slug: 'room', title: 'نور خانه', summary: 'نور اتاق', category: 'design' as const, cover: '/art/city-tehran-480.webp',
    coverAlt: 'تهران', minutes: 1, publishAt: '2026-03-01T10:00:00Z',
  };
  let edition = 'empty';
  let reads = 0;
  await context.addInitScript(mockEditions);
  await context.route(url, (route) => {
    // Start each document with stale empty HTML to exercise the join handshake.
    const initial = route.request().isNavigationRequest();
    if (!initial) reads++;
    const version = initial ? 'empty' : edition;
    return route.fulfill({ contentType: 'text/html', body: fillMagazine(template, version === 'empty' ? [] : [post], undefined, version) });
  });
  await page.goto(url);
  await expect(page.locator('html')).toHaveAttribute('data-listening', 'yes');
  const other = await context.newPage();
  await other.goto(url);
  await expect(other.locator('.bm-empty')).toBeVisible();
  edition = 'first';
  await page.evaluate((data) => window.dispatchEvent(new MessageEvent('edition', { data })), edition);
  for (const reader of [page, other]) await expect(reader.locator('.bm-spot h2')).toHaveText(post.title);
  await expect(other.locator('html')).not.toHaveAttribute('data-listening', 'yes');
  await other.reload();
  await expect(other.locator('.bm-spot h2')).toHaveText(post.title);
  expect(reads).toBe(3);
  await page.close();
  await expect(other.locator('html')).toHaveAttribute('data-listening', 'yes');
  edition = 'empty';
  await other.evaluate((data) => window.dispatchEvent(new MessageEvent('edition', { data })), edition);
  await expect(other.locator('.bm-empty')).toBeVisible();
  await expect(other.locator('.bm-spot')).toHaveCount(0);
  expect(reads).toBe(4);
});

test('an open magazine reflects changes without reloading, losing search, or recording extra views', async ({ page }) => {
  const url = 'http://localhost:5276/mag/';
  const template = await (await page.request.get(url)).text();
  const article: Story = {
    slug: 'room', title: 'نور خانه', summary: 'نور اتاق', category: 'design', cover: '/art/city-tehran-480.webp', coverAlt: 'تهران',
    minutes: 1, publishAt: '2026-03-01T10:00:00Z', updatedAt: '2026-03-01T10:00:00Z', seoTitle: '', seoDescription: '',
    content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'خانه' }] }] },
  };
  let version = 'empty';
  const newer = { ...article, slug: 'garden', title: 'بازدید از حیاط', publishAt: '2026-03-02T10:00:00Z' };
  let posts: Story[] = [];
  let views = 0;
  await page.addInitScript(mockEditions);
  async function announce(next: string) {
    version = next;
    await expect(page.locator('html')).toHaveAttribute('data-listening', 'yes');
    await page.evaluate((data) => window.dispatchEvent(new MessageEvent('edition', { data })), version);
    await expect(page.locator('main')).toHaveAttribute('data-mag-version', version);
  }
  await page.route(url, (route) => route.fulfill({ contentType: 'text/html', body: fillMagazine(template, posts, undefined, version) }));
  await page.route(url + 'room/', (route) => posts.includes(article)
    ? route.fulfill({ contentType: 'text/html', body: fillMagazine(template, [], article, version) })
    : route.fulfill({ status: 404 }));
  await page.route(url + 'room/view', (route) => { views++; return route.fulfill({ status: 204 }); });
  await page.goto(url);
  await page.locator('.hdr').evaluate((node) => node.setAttribute('data-alive', 'yes'));
  const latest = page.getByRole('region', { name: 'جدیدترین مطلب' });
  await expect(latest).toHaveCount(0);
  posts = [article];
  await announce('first');
  await expect(latest.locator('h2')).toHaveText(article.title);
  await expect(page.locator('.bm-list-head')).toBeHidden();
  posts = [newer, article];
  await announce('published');
  await expect(latest.locator('h2')).toHaveText(newer.title);
  await expect(page.locator('.bm-grid h2')).toHaveText([article.title]);
  newer.title = 'بازدید از حیاط کوچک';
  await announce('updated');
  await expect(latest.locator('h2')).toHaveText(newer.title);
  await page.locator('[data-filter=design]').click();
  const input = page.getByRole('searchbox');
  await input.fill('نور');
  posts = [article];
  await announce('unpublished');
  await expect(latest).toBeHidden();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('نور');
  await expect(page.locator('[data-filter=design]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.bm-post:visible a').click();
  await expect(page.locator('.bm-story')).toBeVisible();
  await expect.poll(() => views).toBe(1);
  article.title = 'نور خانه در زمستان';
  article.content = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'توضیحات جدید' }] }] };
  await announce('edited');
  await expect(page.locator('h1')).toHaveText(article.title);
  await expect(page).toHaveTitle(/نور خانه در زمستان/);
  await expect(page.locator('.bm-prose')).toContainText('توضیحات جدید');
  posts = [];
  await announce('withdrawn');
  await expect(page).toHaveURL(url);
  await expect(page.locator('.bm-empty')).toBeVisible();
  await expect(page.locator('.bm-story')).toHaveCount(0);
  await expect(page.locator('.hdr')).toHaveAttribute('data-alive', 'yes');
  expect(views).toBe(1);
});
