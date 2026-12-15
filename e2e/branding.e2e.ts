import { expect, test } from '@playwright/test';

test('the local landing, install guide and panels use the Boomelk brand and local URLs', async ({ page }) => {
  const site = 'http://localhost:5276';
  await page.goto(site);
  await expect(page).toHaveTitle(/بوملک/);
  for (const [selector, attribute] of [
    ['link[rel="canonical"]', 'href'],
    ['meta[property="og:url"]', 'content'],
  ] as const) {
    await expect(page.locator(selector)).toHaveAttribute(attribute, site + '/');
  }
  const app = await page.locator('.dl-web').getAttribute('href');
  expect(app).toMatch(/^http:\/\/localhost:\d+\/?$/);
  await expect(page.locator('.hw-url')).toContainText(new URL(app!).host);
  const response = await page.goto(site + '/missing-page');
  expect(response?.status()).toBe(404);
  await expect(page).toHaveTitle(/بوملک/);
  await expect(page.getByRole('link', { name: 'نسخه وب', exact: true })).toHaveAttribute('href', app!);
  for (const port of [5275, 5277]) {
    await page.goto(`http://localhost:${port}/`);
    await expect(page).toHaveTitle(/بوملک/);
  }
});
