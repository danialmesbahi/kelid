import { devices, expect, test } from '@playwright/test';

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

test('Chrome on Windows uses its install icon, keeps other parameters and supports a browser prompt', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/?install=mac&keep=1');
  const dialog = page.getByRole('dialog', { name: 'نصب بوملک روی ویندوز' });
  await expect(dialog.locator('.install-chrome .install-arrow')).toBeInViewport();
  await expect(dialog).not.toContainText('Add to Dock');
  await dialog.locator('summary').click();
  await expect(dialog.getByText('Install page as app', { exact: true })).toBeVisible();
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

const macChrome = devices['Desktop Chrome'].userAgent.replace(/Windows NT[^)]+/, 'Macintosh; Intel Mac OS X 10_15_7');
for (const [name, userAgent, icon, instruction] of [
  ['Safari', devices['Desktop Safari'].userAgent, 'safari', 'Add to Dock'],
  ['Chrome', macChrome, 'chrome', 'کروم'],
  ['Edge', devices['Desktop Edge'].userAgent, 'edge', 'نوار آدرس اج'],
] as const) {
  test.describe(name + ' desktop guide', () => {
    test.use({ userAgent });
    test('matches the current browser and keeps the pointer clear of the steps', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/?install=windows&keep=1');
      const dialog = page.getByRole('dialog', { name: 'نصب بوملک روی ' + (icon === 'edge' ? 'ویندوز' : 'مک') });
      await expect(dialog.locator('ol')).toContainText(instruction);
      await expect(dialog.locator('.install-' + icon + ' span svg')).toBeVisible();
      if (icon === 'safari') await expect(dialog).not.toContainText('کروم');
      for (const [width, height] of [[1366, 768], [850, 580], [375, 560], [320, 480]]) {
        await page.setViewportSize({ width, height });
        await expect(dialog.locator('.install-arrow')).toBeInViewport({ ratio: 1 });
        await expect(dialog.getByRole('button', { name: 'ادامه در مرورگر' })).toBeInViewport({ ratio: 1 });
        expect(await dialog.evaluate(el => {
          const hint = el.querySelector('.install-hint')!.getBoundingClientRect();
          const card = el.querySelector('.install-card')!.getBoundingClientRect();
          return hint.top < 15 && hint.left >= 0 && hint.bottom <= card.top && el.scrollWidth <= el.clientWidth;
        })).toBe(true);
      }
      await dialog.getByRole('button', { name: 'ادامه در مرورگر' }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page).toHaveURL('/?keep=1');
    });
  });
}

test.describe('mobile install', () => {
  test.use({ userAgent: devices['Pixel 7'].userAgent });
  test('a desktop link on Android shows phone steps without a desktop pointer', async ({ page }) => {
    await page.goto('/?install=mac');
    const dialog = page.getByRole('dialog', { name: 'نصب بوملک روی اندروید' });
    await expect(dialog).toContainText('افزودن به صفحه اصلی');
    await expect(dialog.locator('.install-hint')).toHaveCount(0);
    await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL('/');
  });
});
