import { expect, test } from '@playwright/test';

test('landing links open the web install guide and the Safari action fits a short phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 600 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto('http://localhost:5276/download');
  for (const [platform, link] of [
    ['windows', 'win'],
    ['mac', 'mac'],
  ] as const) {
    await expect(page.locator('.dl-' + link)).toHaveAttribute('href', new RegExp('/[?]install=' + platform + '$'));
  }
  await page.locator('.dl-ios').click();
  const action = page.locator('.iosg-go');
  const steps = page.locator('.iosg-steps');
  for (const [width, height] of [[375, 600], [320, 480], [667, 320]]) {
    await page.setViewportSize({ width, height });
    await steps.evaluate((el) => { el.scrollTop = 0; });
    await expect(action).toBeInViewport({ ratio: 0.99 });
    const before = await action.boundingBox();
    await steps.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    expect(await steps.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(await action.boundingBox()).toEqual(before);
    await expect(steps.locator('li').last()).toBeInViewport();
  }
  expect(await action.evaluate((el) => el.clientHeight >= 52 && el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
});

test('install guide follows the system theme, keeps other parameters and supports a browser prompt', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/?install=mac&keep=1');
  const dialog = page.getByRole('dialog', { name: 'نصب بوملک روی مک' });
  await expect(dialog).toContainText('Add to Dock');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL('/?keep=1');
  await page.goto('/?install=windows');
  await expect(page.getByRole('dialog', { name: 'نصب بوملک روی ویندوز' })).toBeVisible();
  await page.evaluate(() => {
    window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt: async () => ({ outcome: 'accepted' }) }));
  });
  await page.getByRole('button', { name: 'نصب بوملک', exact: true }).click();
  await expect(page).toHaveURL('/');
  await expect(page.locator('.install-guide')).toHaveCount(0);
});
