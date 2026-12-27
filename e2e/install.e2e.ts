import { devices, expect, test, type Locator } from '@playwright/test';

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

async function expectCompactDialog(dialog: Locator) {
  await expect(dialog.getByRole('button')).toHaveCount(2);
  await expect(dialog.getByRole('status')).toBeVisible();
  await expect(dialog.locator('ol, details, .install-arrow, .install-hint, .install-example')).toHaveCount(0);
  await expect(dialog.getByRole('button').first()).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole('button', { name: 'ادامه در مرورگر' })).toBeInViewport({ ratio: 1 });
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
}

test.describe('manual guide and deferred prompt', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'install', { value: undefined }));
  });

  test('Chrome uses the same compact dialog when a prompt becomes available', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/?install=mac&keep=1');
    const dialog = page.getByRole('dialog', { name: 'نصب بوملک روی ویندوز' });
    await expectCompactDialog(dialog);
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL('/?keep=1');
    await page.goto('/?install=windows');
    await expect(dialog).toBeVisible();
    await page.evaluate(() => {
      window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt: async () => ({ outcome: 'accepted' }) }));
    });
    await expect(dialog.getByRole('status')).toHaveText('دکمه زیر را بزنید و نصب را در مرورگر تأیید کنید.');
    await expectCompactDialog(dialog);
    const install = dialog.getByRole('button', { name: 'نصب بوملک', exact: true });
    await expect(install.locator('svg')).toHaveCount(1);
    await install.click();
    await expect(page).toHaveURL('/');
    await expect(dialog).toHaveCount(0);
  });

  const macChrome = devices['Desktop Chrome'].userAgent.replace(/Windows NT[^)]+/, 'Macintosh; Intel Mac OS X 10_15_7');
  for (const [name, userAgent, device, instruction] of [
    ['Safari', devices['Desktop Safari'].userAgent, 'مک', 'Add to Dock'],
    ['Chrome', macChrome, 'مک', 'Install page as app'],
    ['Edge', devices['Desktop Edge'].userAgent, 'ویندوز', 'Apps'],
    ['Android', devices['Pixel 7'].userAgent, 'اندروید', 'افزودن به صفحه اصلی'],
    ['iOS', devices['iPhone 14'].userAgent, 'آیفون یا آیپد', 'Add to Home Screen'],
  ] as const) {
    test.describe(name + ' without direct installation', () => {
      test.use({ userAgent });
      test('shows only the two actions and a short explanation for this device', async ({ page }) => {
        await page.goto('/?install=windows&keep=1');
        const dialog = page.getByRole('dialog', { name: 'نصب بوملک روی ' + device });
        await expectCompactDialog(dialog);
        await dialog.getByRole('button', { name: 'راهنمای نصب' }).click();
        await expect(dialog.getByRole('status')).toContainText(instruction);
        for (const [width, height] of [[1366, 768], [375, 560], [320, 480], [667, 320]]) {
          await page.setViewportSize({ width, height });
          await expectCompactDialog(dialog);
        }
        await dialog.getByRole('button', { name: 'بستن راهنما' }).click();
        await expect(dialog.getByRole('status')).not.toContainText(instruction);
        await dialog.getByRole('button', { name: 'ادامه در مرورگر' }).click();
        await expect(dialog).toHaveCount(0);
        await expect(page).toHaveURL('/?keep=1');
      });
    });
  }

  test('cancelled prompts are not reused and large text leaves both actions visible', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('kelid.textSize', '2'));
    await page.setViewportSize({ width: 320, height: 480 });
    await page.goto('/?install=windows');
    const dialog = page.getByRole('dialog', { name: 'نصب بوملک روی ویندوز' });
    await expect(dialog).toBeVisible();
    await page.evaluate(() => {
      window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt: async () => ({ outcome: 'dismissed' }) }));
    });
    const install = dialog.getByRole('button', { name: 'نصب بوملک', exact: true });
    await expect(install).toBeInViewport({ ratio: 1 });
    await install.click();
    await expect(install).toHaveCount(0);
    await dialog.getByRole('button', { name: 'راهنمای نصب' }).click();
    await expectCompactDialog(dialog);
    await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL('/');
  });
});

test('the browser install API runs only on click, without requiring a toolbar icon or deferred event', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'install', { value: async () => {
    if (!navigator.userActivation.isActive) throw new Error('User activation required');
    sessionStorage.setItem('install-clicked', 'yes');
  } }));
  await page.goto('/?install=windows&keep=1#anchor');
  const install = page.getByRole('button', { name: 'نصب بوملک', exact: true });
  await expect(install).toBeVisible();
  await expect(page.locator('.install-example')).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem('install-clicked'))).toBeNull();
  for (const [width, height] of [[1600, 900], [740, 480], [320, 480]]) {
    await page.setViewportSize({ width, height });
    await expect(install).toBeInViewport({ ratio: 1 });
    await expectCompactDialog(page.locator('.install-guide'));
  }
  await install.click();
  await expect(page).toHaveURL('/?keep=1#anchor');
  expect(await page.evaluate(() => sessionStorage.getItem('install-clicked'))).toBe('yes');
});

test('unavailable native install returns to the matching manual guide', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'install', { value: async () => {
    throw new DOMException('Unavailable', 'NotAllowedError');
  } }));
  await page.goto('/?install=windows');
  await page.getByRole('button', { name: 'نصب بوملک', exact: true }).click();
  await expect(page.locator('.install-card [role=status]')).toContainText('Install page as app');
  await expectCompactDialog(page.locator('.install-guide'));
});

test('the dev server used by the landing has a manifest and leaves normal sign-in alone', async ({ page }) => {
  await page.goto('http://localhost:5277/');
  await expect(page.locator('.install-guide')).toHaveCount(0);
  const manifest = await page.locator('link[rel=manifest]').evaluate(async (el: HTMLLinkElement) => {
    const response = await fetch(el.href);
    return response.json();
  });
  expect(manifest).toMatchObject({ id: './', display: 'standalone', start_url: './' });
  expect(await page.evaluate(() => navigator.serviceWorker.getRegistrations().then(list => list.length))).toBe(0);
});
