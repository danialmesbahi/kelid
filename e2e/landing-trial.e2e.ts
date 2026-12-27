import { expect, test } from '@playwright/test';

const site = 'http://localhost:5276';

test('the public trial and web app link work even without JavaScript', async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, reducedMotion: 'reduce' });
  try {
    await page.route('https://trustseal.enamad.ir/logo.aspx?*', route => route.abort());
    await page.goto(site);
    await expect(page.locator('.hdr, #menu, .ftr, main').getByRole('link', { name: /تعرفه|قیمت/ })).toHaveCount(0);
    await expect(page.locator('.ftr a[href="#trial"]')).toHaveText('۱۴ روز استفاده رایگان');
    await page.locator('.plats a').click();
    const trial = page.locator('#trial');
    await expect(page.locator('#ai + #trial + #how')).toHaveCount(1);
    await expect(trial).toBeInViewport();
    await expect(trial.getByRole('heading')).toHaveText('۱۴ روز رایگان با بوملک');
    const calendar = trial.locator('.trial-calendar');
    await expect(calendar.locator('span')).toHaveText('۱۴');
    await calendar.locator('img').evaluate((image: HTMLImageElement) => image.decode());
    await expect(trial).toContainText('بدون کارت بانکی و تمدید خودکار');
    const app = await page.locator('.dl-web').getAttribute('href');
    await expect(trial.getByRole('link', { name: 'شروع رایگان', exact: true })).toHaveAttribute('href', app!);
    for (const width of [320, 375, 430, 760, 768, 1081, 1366]) {
      await page.setViewportSize({ width, height: 840 });
      await page.evaluate(() => document.fonts.ready);
      const overflow = await page.locator('.hdr-in, .plats, .trial-banner, .trial-art, .trial-calendar, .trial-copy, .trial-actions, .trial-actions a').evaluateAll(
        nodes => nodes.filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.className),
      );
      expect(overflow, String(width)).toEqual([]);
    }
  } finally {
    await page.close();
  }
});

test('old price bookmarks reach the trial without downloading a catalog', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', req => {
    if (new URL(req.url()).pathname.endsWith('/plans')) requests.push(req.url());
  });
  for (const path of ['/pricing', '/#pricing', '/#/pricing']) {
    await page.goto(site + path);
    await expect(page).toHaveURL(site + '/trial');
    await expect(page.locator('#trial')).toBeInViewport();
    await expect(page.locator('.plan, #pricing, #pricing-live')).toHaveCount(0);
    await expect(page.locator('.ftr a[href="/trial"]')).toHaveText('۱۴ روز استفاده رایگان');
  }
  expect(requests).toEqual([]);
});
