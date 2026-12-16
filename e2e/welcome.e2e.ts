import { expect, test } from '@playwright/test';

// بار اول: آشنایی باز می‌شود؛ بقیهٔ تست‌ها آن را با storageState رد می‌کنند.
test.use({ storageState: { cookies: [], origins: [] } });

test('first run welcome saves the name and greets on Today', async ({ page }) => {
  await page.goto('/');
  const dlg = page.getByRole('dialog', { name: 'به بوملک خوش آمدید' });
  await expect(dlg).toBeVisible();
  await page.getByRole('button', { name: 'شروع آشنایی' }).click();
  await page.getByLabel('نام شما').fill('علی رضایی');
  await page.getByLabel('نام دفتر').fill('املاک پارسا');
  await page.getByRole('button', { name: /^بعدی/ }).click();
  const auto = page.getByRole('radio', { name: 'تم خودکار', exact: true });
  await expect(auto).toHaveAttribute('aria-checked', 'true');
  await page.evaluate(() => document.fonts.ready);
  expect(await auto.locator('.wl-choice-l').evaluate((el) => el.clientHeight <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight)) && el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.getByRole('radio', { name: 'نوشته درشت', exact: true }).click();
  await page.getByRole('button', { name: /^بعدی/ }).click();
  await page.getByRole('button', { name: 'ورود به بوملک' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('، علی');

  // بعد از بارگذاری دوباره دیگر نمی‌آید
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('، علی');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('on phones the name fields stack full width', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto('/');
  await page.getByRole('button', { name: 'شروع آشنایی' }).click();
  const name = await page.getByLabel('نام شما').boundingBox();
  const office = await page.getByLabel('نام دفتر').boundingBox();
  if (!name || !office) throw new Error('name fields are not visible');
  // زیر هم، نه کنار هم، و هم‌عرض
  expect(office.y).toBeGreaterThanOrEqual(name.y + name.height);
  expect(Math.abs(office.width - name.width)).toBeLessThan(2);
  expect(name.width).toBeGreaterThan(375 * 0.7);
});

test('the update action is reachable above the full-screen welcome form on phones', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  // فقط آماده شدن نسخه بعدی را شبیه‌سازی می‌کنیم تا اعلان واقعی روی فرم آزمایش شود.
  await page.route('**/assets/virtual_pwa-register-*.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `export function registerSW({ onNeedRefresh }) {
        onNeedRefresh();
        return () => document.documentElement.setAttribute('data-update-applied', 'yes');
      }`,
    }),
  );
  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: 'به بوملک خوش آمدید' });
  await expect(dialog).toBeVisible();
  const update = page.getByRole('button', { name: 'به‌روزرسانی', exact: true });
  await expect(update).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-update-applied');
  await update.click({ timeout: 4000 });
  await expect(page.locator('html')).toHaveAttribute('data-update-applied', 'yes');
});
