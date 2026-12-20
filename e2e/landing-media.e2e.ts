import { expect, test } from '@playwright/test';

const site = 'http://localhost:5276';

test('reserves space for portrait art before it loads and streams the film only in view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const media: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/ai/film')) media.push(request.url());
  });
  await page.route('**/art/hero-phone-*', (route) => route.abort());
  await page.goto(site);
  const hero = page.locator('.hero-art img');
  const ratio = await hero.evaluate((img) => img.clientHeight / img.clientWidth);
  expect(ratio).toBeCloseTo(1.5, 2);
  const video = page.locator('.ai-video');
  await expect(video).not.toBeInViewport();
  await page.evaluate(() => new Promise<void>((resolve) => requestIdleCallback(() => resolve())));
  expect(media).toEqual([]);
  await video.scrollIntoViewIfNeeded();
  await expect(video).toHaveJSProperty('paused', false);
  await expect.poll(() => media.length).toBeGreaterThan(0);
  expect(media.every((url) => url.includes('/ai/film-m'))).toBe(true);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(video).toHaveJSProperty('paused', true);
});

test('reduced motion keeps the film paused until play and honors manual pause', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(site + '/ai');
  const video = page.locator('.ai-video');
  await video.scrollIntoViewIfNeeded();
  await expect(video).toBeInViewport({ ratio: 0.3 });
  await expect(video).toHaveJSProperty('networkState', 1); // NETWORK_IDLE with preload=none
  await page.getByRole('button', { name: 'پخش فیلم' }).click();
  await expect(video).toHaveJSProperty('paused', false);
  await page.getByRole('button', { name: 'توقف فیلم' }).click();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await video.scrollIntoViewIfNeeded();
  await expect(video).toHaveJSProperty('paused', true);
});
