import { expect, test } from '@playwright/test';

test('old web links open cleanly and keep payment and settings parameters', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.goto('/#/plans?change=1');
  await expect(page).toHaveURL('/plans?change=1');
  await expect(page.getByRole('heading', { name: 'اشتراک', exact: true })).toBeVisible();
  await page.goto('/index.html#/settings?tab=me');
  await expect(page).toHaveURL('/settings?tab=me');
  await page.goto('/#/clients/new');
  await expect(page).toHaveURL('/clients/new');
  await expect(page.getByRole('button', { name: 'ثبت مشتری' })).toBeVisible();
});

test('a cold nested route loads root assets, reloads offline and leaves unrelated requests alone', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/clients/new');
  const save = page.getByRole('button', { name: 'ثبت مشتری' });
  await expect(save).toBeVisible();
  await expect(page.locator('link[rel=manifest]')).toHaveAttribute('href', '/manifest.webmanifest');
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toBe(new URL('/', page.url()).href);
  await context.setOffline(true);
  await page.reload();
  await expect(save).toBeVisible();
  await expect(page).toHaveURL('/clients/new');
  await context.setOffline(false);
  expect(errors).toEqual([]);
  for (const path of ['/api/health', '/assets/missing.js', '/files/missing.css']) {
    const result = await page.goto(path);
    expect(result?.status()).toBe(404);
  }
});
