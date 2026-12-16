import { expect, test } from '@playwright/test';

test('forgotten password can be replaced after SMS verification and used to sign in again', async ({ page }) => {
  // فقط حساب نمونه در حافظه مرورگر همین تست، بدون تماس با سرویس پیامک.
  await page.addInitScript(() => {
    localStorage.setItem('kelid.welcomed', 'true');
    if (!localStorage.getItem('kelid.demo.accounts')) {
      localStorage.setItem(
        'kelid.demo.accounts',
        JSON.stringify({ '09120000003': { name: 'مشاور نمونه', office: 'دفتر نمونه', city: 'تهران', password: 'test-old-1' } }),
      );
    }
  });
  await page.goto('http://localhost:5277/');
  const phone = page.locator('input[type=tel]');
  const password = page.locator('input[type=password]');
  const submit = page.locator('button[type=submit]');
  await phone.fill('09120000003');
  await page.getByRole('button', { name: 'فراموش کردید؟' }).click();
  await page.getByRole('button', { name: 'دریافت کد', exact: true }).click();
  await expect(page.getByLabel('کد شش‌رقمی')).toBeVisible();
  await expect(page.getByText(/نسخه آزمایشی|پیامک واقعی فرستاده نمی‌شود|۱۲۳۴۵۶|123456/)).toHaveCount(0);
  await page.getByLabel('کد شش‌رقمی').fill('۱۲۳۴۵۶');
  await expect(page.getByRole('heading', { name: 'رمز تازه بگذارید' })).toBeVisible();
  await password.fill('test-new-2');
  await page.getByRole('button', { name: 'ذخیره و ورود' }).click();
  const today = page.getByRole('region', { name: 'برنامه امروز' });
  await expect(today).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.wl.lg')).toHaveCount(0);
  await page.locator('a[href="/settings"]:visible').first().click();
  await page.getByRole('button', { name: 'خروج از حساب', exact: true }).click();
  await page.getByRole('button', { name: 'بله، خارج شو' }).click();
  await phone.fill('09120000003');
  await password.fill('test-old-1');
  await submit.click();
  await expect(page.getByText('شماره یا رمز عبور درست نیست.')).toBeVisible();
  await password.fill('test-new-2');
  await submit.click();
  await expect(today).toBeVisible({ timeout: 10_000 });
});
