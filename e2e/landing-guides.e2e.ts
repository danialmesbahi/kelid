import { expect, test } from '@playwright/test';

const site = 'http://localhost:5276';

test('public guides are usable on phones and desktops without JavaScript', async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  try {
    await page.goto(site);
    const links = page.locator('footer a[href^="/guides/"]');
    await expect(links).toHaveCount(3);
    const paths = await links.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href')!));
    for (const path of paths) {
      const response = await page.goto(site + path);
      expect(response?.status()).toBe(200);
      await expect(page.locator('article h1')).toHaveCount(1);
      await expect(page.locator('article li')).toHaveCount(4);
      await expect(page.locator('article nav a[href^="/guides/"]')).toHaveCount(2);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
      await expect(page.locator('article img')).toHaveJSProperty('complete', true);
      for (const width of [320, 375, 768, 1366]) {
        await page.setViewportSize({ width, height: 812 });
        await page.evaluate(() => document.fonts.ready);
        const overflow = await page.locator('article, article p, article h1, article h2, .reader header').evaluateAll(
          (items) => items.some((el) => el.scrollWidth > el.clientWidth + 1),
        );
        expect(overflow, path + ' ' + width).toBe(false);
      }
    }
    expect((await page.goto(site + '/guides/unknown.html'))?.status()).toBe(404);
  } finally {
    await page.close();
  }
});
