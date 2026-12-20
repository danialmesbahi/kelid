import { expect, test } from '@playwright/test';

const site = 'http://localhost:5276';

test('public guides are usable on phones and desktops without JavaScript', async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  try {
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
    await page.goto(site);
    const layout = async () => {
      await page.evaluate(() => document.fonts.ready);
      return page.locator('.hdr, #menu, .ftr').evaluateAll((nodes) => nodes.map((node) => ({
        height: node.clientHeight,
        links: Array.from(node.querySelectorAll('a:not(.ftr-up)'), (a) => [a.textContent?.trim(), a.getAttribute('href')]),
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
      await page.locator('.ftr-dl [data-dev="ios"]').click();
      await expect(page.locator('#ios-guide')).toBeVisible();
      await expect(page.locator('.ftr-up')).toBeHidden();
      await page.locator('.iosg-x').click();
      await page.locator('.ftr-up').click();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
      await expect(page).toHaveURL(site + path + '#top');
    }
    if (width <= 768) await page.locator('.hdr-menu').click();
    await page.locator(width <= 768 ? '#menu a[href="/pricing"]' : '.hdr-nav a[href="/pricing"]').click();
    await expect(page).toHaveURL(site + '/pricing');
    await expect(page.locator('#pricing')).toBeInViewport();
  });
}
