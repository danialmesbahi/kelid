import { expect, test } from '@playwright/test';

test('slow startup shows a static skeleton when motion is reduced, then releases the page', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/sqlite.worker-*.js', async (route) => {
    await waiting;
    await route.continue();
  });
  await page.goto('/files', { waitUntil: 'domcontentloaded' });
  const splash = page.getByRole('status', { name: 'در حال آماده‌سازی بوملک' });
  try {
    await expect(splash.locator('.skel')).toBeVisible();
    await expect(splash.locator('.skel')).toHaveCSS('animation-name', 'none');
  } finally {
    release();
  }
  await expect(page.getByRole('heading', { name: 'فایل‌ها', exact: true })).toBeVisible();
  await expect(splash).toHaveCount(0);
});

test('a slow import keeps the phone layout usable and releases its skeleton on error', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  // کنترل زمانِ خواندن در خود آزمون، بدون کند کردن برنامه.
  await page.addInitScript(() => {
    const read = File.prototype.text;
    File.prototype.text = async function () {
      await new Promise<void>((resolve) => window.addEventListener('finish-reading', () => resolve(), { once: true }));
      return read.call(this);
    };
  });
  await page.goto('/import');
  await page.locator('input[type=file]').setInputFiles({ name: 'empty.csv', mimeType: 'text/csv', buffer: Buffer.from('محله,متراژ') });
  const pending = page.getByRole('status', { name: 'در حال بارگذاری' });
  await expect(pending).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event('finish-reading')));
  await expect(page.getByText(/در این فایل ردیفی پیدا نشد/)).toBeVisible();
  await expect(pending).toHaveCount(0);
});
