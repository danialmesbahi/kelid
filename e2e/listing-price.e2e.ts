import { expect, test } from '@playwright/test';

test('listing prices follow the deal type when creating and editing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/add');
  await page.getByLabel('محله', { exact: true }).click();
  await page.locator('.ps-search input, .kp-search input').fill('محله آزمایشی');
  await page.locator('.ps-use, .kp-done').click();
  await page.getByLabel('متراژ').fill('۱۲۰');
  const submit = page.getByRole('button', { name: 'ثبت فایل', exact: true });
  const total = page.getByLabel('قیمت کل (تومان)');
  await expect(total).toHaveAttribute('aria-required', 'true');
  await total.fill('۰');
  await submit.click();
  await expect(total).toBeFocused();
  await expect(total).toBeInViewport({ ratio: 1 });
  await expect(total).toHaveAccessibleDescription('قیمت کل را بنویسید.');
  await total.fill('۸۵۰۰۰۰۰۰۰۰');
  await expect(total).toHaveAttribute('aria-invalid', 'false');

  await page.locator('.dealopt.f').click();
  const full = page.getByLabel('مبلغ رهن کامل (تومان)');
  await page.keyboard.press('Control+s');
  await expect(full).toBeFocused();
  await expect(full).toBeInViewport({ ratio: 1 });
  await expect(full).toHaveAccessibleDescription('مبلغ رهن کامل را بنویسید.');

  await page.locator('.dealopt.r').click();
  const deposit = page.getByLabel('ودیعه (تومان)');
  const rent = page.getByLabel('اجاره ماهانه (تومان)');
  await rent.fill('۱۸۰۰۰۰۰۰');
  await submit.click();
  await expect(deposit).toBeFocused();
  await expect(deposit).toBeInViewport({ ratio: 1 });
  await expect(deposit).toHaveAccessibleDescription('مبلغ ودیعه را بنویسید.');
  await deposit.fill('۳۰۰۰۰۰۰۰۰');
  await rent.clear();
  await submit.click();
  await expect(rent).toBeFocused();
  await expect(rent).toBeInViewport({ ratio: 1 });
  await expect(rent).toHaveAccessibleDescription('اجاره ماهانه را بنویسید.');
  await rent.fill('۱۸۰۰۰۰۰۰');
  await submit.click();
  await expect(page.getByRole('heading', { name: 'آپارتمان ۱۲۰ متری' })).toBeVisible();

  await page.getByRole('link', { name: 'ویرایش', exact: true }).click();
  await expect(rent).toHaveValue('18,000,000');
  await deposit.clear();
  await page.getByRole('button', { name: 'ذخیره تغییرات' }).click();
  await expect(deposit).toBeFocused();
  await expect(deposit).toBeInViewport({ ratio: 1 });
  await page.locator('.dealopt.f').click();
  await full.fill('۷۵۰۰۰۰۰۰۰');
  await page.getByRole('button', { name: 'ذخیره تغییرات' }).click();
  await expect(page.getByRole('heading', { name: 'آپارتمان ۱۲۰ متری' })).toBeVisible();
});
