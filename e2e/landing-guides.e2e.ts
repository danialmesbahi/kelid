import { expect, test } from '@playwright/test';

const site = 'http://localhost:5276';
const sealImage = 'https://trustseal.enamad.ir/logo.aspx?*';

test('public guides are usable on phones and desktops without JavaScript', async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  try {
    await page.route(sealImage, route => route.abort());
    await page.goto(site);
    const links = page.locator('footer a[href^="/guides/"]');
    await expect(links).toHaveCount(3);
    const paths = await links.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')!));
    const inPage = await page.locator('main a.guide-link').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')!));
    expect(inPage.sort()).toEqual([...paths].sort());
    for (const path of paths) {
      expect(path).toMatch(/^\/guides\/[a-z-]+\/$/);
      const old = path.slice(0, -1);
      for (const alias of [old, old + '.html', path + 'index.html']) {
        const redirect = await page.request.get(site + alias + '?from=bookmark', { maxRedirects: 0 });
        expect(redirect.status()).toBe(301);
        expect(redirect.headers().location).toBe(path + '?from=bookmark');
      }
      const response = await page.goto(site + path);
      expect(response?.status()).toBe(200);
      await expect(page.locator('article h1')).toHaveCount(1);
      await expect(page.locator('article li')).toHaveCount(4);
      await expect(page.locator('article nav a[href^="/guides/"]')).toHaveCount(2);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
      await expect(page.locator('article img')).toHaveJSProperty('complete', true);
      for (const width of [320, 375, 599, 600, 768, 1080, 1081, 1366]) {
        await page.setViewportSize({ width, height: 812 });
        await page.evaluate(() => document.fonts.ready);
        const overflow = await page.locator('article, article p, article h1, article h2, .hdr-in, .ftr-grid').evaluateAll(
          (items) => items.some((el) => el.scrollWidth > el.clientWidth + 1),
        );
        expect(overflow, path + ' ' + width).toBe(false);
      }
    }
    for (const unknown of ['/guides/unknown.html', '/guides/unknown/']) {
      expect((await page.goto(site + unknown))?.status()).toBe(404);
    }
  } finally {
    await page.close();
  }
});

for (const width of [375, 768, 1366]) {
  test(`guides share the landing navigation and footer at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.route(sealImage, (route) =>
      route.fulfill({ path: 'apps/site/public/icons/icon-192.png', contentType: 'image/png' }));
    await page.goto(site);
    const layout = async () => {
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator('.hdr a[href="/download"]')).toHaveCount(1);
      await expect(page.locator('#menu a[href="/download"]')).toHaveCount(1);
      const seal = page.locator('a.ftr-enamad');
      await expect(seal).toHaveAccessibleName('استعلام اینماد بوملک');
      await expect(seal.locator(':scope > *')).toHaveCount(1);
      await expect(seal).toHaveAttribute('target', '_blank');
      await expect(seal).toHaveAttribute('rel', 'noopener');
      await expect(seal).toHaveAttribute('referrerpolicy', 'origin');
      await expect(seal).toHaveAttribute('href', /^https:\/\/trustseal\.enamad\.ir\/\?id=9337962&Code=\w+$/);
      const img = seal.locator('img');
      const href = new URL((await seal.getAttribute('href'))!);
      await expect(img).toHaveAttribute('src', href.origin + '/logo.aspx' + href.search);
      await expect(img).toHaveAttribute('code', href.searchParams.get('Code')!);
      await expect(img).toHaveAttribute('referrerpolicy', 'origin');
      await expect(img).toHaveAttribute('alt', 'استعلام اینماد بوملک');
      await expect(img).toHaveAttribute('loading', 'lazy');
      await expect(page.locator('.ftr-dl')).toHaveCount(0);
      const right = async (selector: string) => page.locator(selector).evaluate(el => el.getBoundingClientRect().right);
      expect(await right('.ftr-enamad')).toBeCloseTo(await right('.ftr-grid'), 0);
      return page.locator('.hdr, #menu, .ftr').evaluateAll((nodes) => nodes.map((node) => ({
        height: node.clientHeight,
        links: Array.from(node.querySelectorAll('a:not(.ftr-up)'), (a) => [
          a.textContent?.trim() || a.querySelector('img')?.alt, a.getAttribute('href'),
        ]),
      })));
    };
    await expect(page.locator('.hdr-cta')).toHaveAttribute('href', '/download');
    const home = await layout();
    const paths = await page.locator('.ftr a[href^="/guides/"]').evaluateAll((links) => links.map((a) => a.getAttribute('href')!));
    expect(paths).toHaveLength(3);
    for (const path of paths) {
      await page.goto(site + path);
      expect(await layout()).toEqual(home);
      await expect(page).toHaveURL(site + path);
      await expect(page.locator('.hdr .logo')).toHaveAttribute('href', '/');
      if (width <= 768) {
        await page.locator('.hdr-menu').click();
        await expect(page.locator('#menu')).toBeVisible();
        await page.locator('.menu-x').click();
        await expect(page.locator('#menu')).toBeHidden();
      } else {
        await expect(page.locator('.hdr-nav')).toBeVisible();
      }
      await page.locator('.guide-intro .btn').click();
      await expect(page.locator('#example')).toBeInViewport({ ratio: 1 });
      await page.locator('.ftr-enamad').scrollIntoViewIfNeeded();
      await expect(page.locator('.ftr-enamad img')).toHaveJSProperty('naturalWidth', 192);
      await expect(page.locator('.ftr-enamad img')).toBeVisible();
      await expect(page.locator('.ftr-enamad')).toHaveText('');
      await page.locator('.ftr-up').click();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
      await expect(page).toHaveURL(site + path + '#top');
    }
    if (width <= 768) await page.locator('.hdr-menu').click();
    await page.locator(width <= 768 ? '#menu a[href="/trial"]' : '.hdr-nav a[href="/trial"]').click();
    await expect(page).toHaveURL(site + '/trial');
    await expect(page.locator('#trial')).toBeInViewport();
  });
}

for (const javaScriptEnabled of [true, false]) {
  test(`eNamad uses native alt text on failure with JS=${javaScriptEnabled}`, async ({ browser }) => {
    const page = await browser.newPage({ javaScriptEnabled, reducedMotion: 'reduce' });
    const { promise: release, resolve } = Promise.withResolvers<void>();
    try {
      await page.route(sealImage, async route => {
        await release;
        await route.fulfill({ status: 403, contentType: 'text/html', body: 'Forbidden' });
      });
      const requested = page.waitForRequest(sealImage);
      await page.goto(site, { waitUntil: 'domcontentloaded' });
      const seal = page.locator('a.ftr-enamad');
      const img = seal.locator('img');
      await seal.scrollIntoViewIfNeeded();
      await requested;
      await expect(img).toHaveJSProperty('complete', false);
      await expect(seal).toHaveText('');
      expect(await seal.evaluate(el => getComputedStyle(el, '::before').content)).toBe('none');
      const denied = page.waitForResponse(sealImage);
      resolve();
      expect((await denied).status()).toBe(403);
      await expect(img).toHaveJSProperty('complete', true);
      await expect(img).toHaveJSProperty('naturalWidth', 0);
      await expect(img).toBeVisible();
      await expect(img).toHaveAttribute('alt', 'استعلام اینماد بوملک');
      await expect(seal).toHaveAccessibleName('استعلام اینماد بوملک');
      await expect(seal).toHaveCSS('color', 'rgb(14, 77, 63)');
      await expect(seal).toHaveAttribute('href', /^https:\/\/trustseal\.enamad\.ir\/\?id=9337962&Code=/);
      await seal.click({ trial: true });
    } finally {
      resolve();
      await page.close();
    }
  });
}

for (const width of [390, 1366]) {
  test(`landing and guide links preserve the document, history, SEO and the open FAQ at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const navigations: string[] = [];
    const fetched: string[] = [];
    page.on('request', (req) => {
      if (req.isNavigationRequest()) navigations.push(req.url());
      if (req.resourceType() === 'fetch' && req.url().startsWith(site + '/guides/')) fetched.push(req.url());
    });
    const filing = '/guides/property-filing/';
    const crm = '/guides/real-estate-crm/';
    await page.goto(site + '/trial');
    const header = await page.locator('.hdr').elementHandle();
    const title = await page.title();
    const schema = async () => JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!)['@graph'];
    await page.locator('.qa summary').nth(1).click();
    const entry = page.locator('a.guide-link[href="' + filing + '"]');
    await entry.scrollIntoViewIfNeeded();
    const y = await page.evaluate(() => window.scrollY);
    await entry.click();
    await expect(page).toHaveURL(site + filing);
    await expect(page.locator('article h1')).toBeInViewport();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', site + filing);
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'article');
    expect(await schema()).toContainEqual(expect.objectContaining({ '@type': 'BreadcrumbList' }));
    await expect(page).not.toHaveTitle(title);

    await page.locator('article a[href="' + crm + '"]').click();
    await expect(page).toHaveURL(site + crm);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', site + crm);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', site + '/art/step-clients-860.webp');
    await page.goBack();
    await expect(page).toHaveURL(site + filing);
    await page.goBack();
    await expect(page).toHaveURL(site + '/trial');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(y, 0);
    await page.goForward();
    await expect(page).toHaveURL(site + filing);
    if (width < 768) await page.locator('.hdr-menu').click();
    await page.locator(width < 768 ? '#menu a[href="/trial"]' : '.hdr-nav a[href="/trial"]').click();
    await expect(page).toHaveURL(site + '/trial');
    await expect(page.locator('#trial')).toBeInViewport();
    await expect(page.locator('.qa').nth(1)).toHaveJSProperty('open', true);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', site + '/');
    expect(await schema()).toContainEqual(expect.objectContaining({ '@type': 'SoftwareApplication' }));
    await expect(page).toHaveTitle(title);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', site + '/og.png');
    expect(await header?.evaluate((el) => el === document.querySelector('.hdr'))).toBe(true);
    expect(navigations).toEqual([site + '/trial']);
    expect(fetched).toEqual([site + filing, site + crm]);
  });
}

test('direct guide entry enables home controls without another document load', async ({ page }) => {
  const navigations: string[] = [];
  page.on('request', (req) => { if (req.isNavigationRequest()) navigations.push(req.url()); });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(site + '/guides/voice-listing/');
  await page.locator('.hdr .logo').click();
  await expect(page).toHaveURL(site + '/');
  await expect(page.locator('.hero')).toBeInViewport();
  await page.locator('.dl-ios').click();
  await expect(page.locator('#ios-guide')).toBeVisible();
  await page.locator('.iosg-x').click();
  await page.locator('.ai-pp').click();
  await expect(page.locator('.ai-pp')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('a.guide-link[href*="voice-listing"]').click();
  await expect(page).toHaveURL(site + '/guides/voice-listing/');
  expect(navigations).toEqual([site + '/guides/voice-listing/']);
});

test('a late guide response cannot undo a more recent click', async ({ page }) => {
  const url = site + '/guides/property-filing/';
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => { release = resolve; });
  await page.route(url, async (route) => {
    await waiting;
    await route.continue();
  });
  await page.goto(site);
  const started = page.waitForRequest(url);
  await page.locator('a.guide-link[href*="property-filing"]').click();
  await started;
  await page.locator('a.guide-link[href*="real-estate-crm"]').click();
  await expect(page).toHaveURL(site + '/guides/real-estate-crm/');
  release();
  await expect(page.locator('main')).not.toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', site + '/guides/real-estate-crm/');
});
