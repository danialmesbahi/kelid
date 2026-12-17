import { expect, test } from '@playwright/test';

const site = 'http://localhost:5276';

for (const width of [390, 1440]) {
  test(`the landing scroll ring follows the page and returns to the top at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(site);
    await page.evaluate(() => document.fonts.ready);
    const link = page.locator('.ftr-up');
    await expect(page.locator('html')).toHaveCSS('scrollbar-width', 'none');
    await expect(link).toBeHidden();
    const remaining = () => link.locator('.scroll-fill').evaluate((el) => parseFloat(getComputedStyle(el).strokeDashoffset));
    for (const percent of [50, 100, 25]) {
      await page.evaluate((n) => {
        const root = document.documentElement;
        window.scrollTo(0, (root.scrollHeight - root.clientHeight) * n / 100);
      }, percent);
      await expect(link).toBeInViewport({ ratio: 1 });
      await expect.poll(remaining).toBeCloseTo(100 - percent, 0);
    }
    const bounds = (await link.boundingBox())!;
    expect(bounds.x + bounds.width / 2).toBeGreaterThan(width - 64);
    expect(bounds.y + bounds.height / 2).toBeGreaterThan(844 - 64);
    await link.click();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await expect(link).toBeHidden();
    await expect(page.locator('#top')).toBeFocused();
  });
}

test('the return link respects section URLs and stays out of the mobile installation guide', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(site + '/download-phone?src=mobile');
  const link = page.getByRole('link', { name: 'بازگشت به بالا' });
  await expect(link).toBeVisible();
  await page.locator('.dl-ios').click();
  await expect(page.locator('#ios-guide')).toBeVisible();
  await expect(link).toBeHidden();
  await page.locator('.iosg-x').click();
  await link.press('Enter');
  await expect(page).toHaveURL(site + '/?src=mobile');
  await expect(link).toBeHidden();
  await page.goBack();
  await expect(link).toBeVisible();
});
