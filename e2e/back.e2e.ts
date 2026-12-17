import { expect, test } from '@playwright/test';

/** دکمه‌های «برگشت» دقیقاً به صفحهٔ قبلی می‌روند، نه به یک صفحهٔ ثابت. */
test('back and close return to the exact previous page', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  // برگشت از فرم فایل جدید = «امروز»، نه «فایل‌ها»
  await page.getByRole('link', { name: 'ثبت اولین فایل' }).click();
  await page.getByRole('button', { name: 'برگشت' }).click();
  await expect(page).toHaveURL(/:4173\/$/);

  await page.getByRole('link', { name: 'ثبت اولین فایل' }).click();
  await page.getByLabel('محله').fill('الهیه');
  await page.getByLabel('متراژ').fill('۱۲۰');
  await page.getByLabel('قیمت کل (تومان)').fill('۸۵۰۰۰۰۰۰۰۰');
  await page.getByRole('button', { name: 'ثبت فایل' }).click();
  await expect(page.getByRole('heading', { name: 'آپارتمان ۱۲۰ متری' })).toBeVisible();
  // فایلی که از «امروز» باز شده زیر همان تب می‌ماند
  const nav = page.getByRole('navigation', { name: 'منوی اصلی' }).first();
  await expect(nav.getByRole('link', { name: 'امروز' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: /فایل‌ها/ })).not.toHaveAttribute('aria-current', 'page');

  // ویرایش و ذخیره، بعد برگشت: یک بار برگشت باید به «امروز» برسد، نه دوباره به همین فایل
  await page.getByRole('link', { name: 'ویرایش' }).click();
  await page.getByLabel('خیابان').fill('فرشته');
  await page.getByRole('button', { name: 'ذخیره تغییرات' }).click();
  await expect(page.getByRole('heading', { name: 'آپارتمان ۱۲۰ متری' })).toBeVisible();
  await page.getByRole('button', { name: 'برگشت' }).click();
  await expect(page).toHaveURL(/:4173\/$/);

  // دکمهٔ برگشت مرورگر هم همان مسیر را برمی‌گردد
  await page.goForward();
  await expect(page.getByRole('heading', { name: 'آپارتمان ۱۲۰ متری' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/:4173\/$/);
});

/** روی گوشی «بخش‌ها» تب وسط است: از آن به یک بخش رفتن و برگشتن، دوباره به همان صفحه برمی‌گردد. */
test('phone sections tab opens sections and back returns to it', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/files');
  await page.getByRole('link', { name: 'امروز' }).click();
  await expect(page).toHaveURL(/:4173\/$/);

  await page.getByRole('link', { name: 'بخش‌ها' }).click();
  await expect(page).toHaveURL(/:4173\/menu$/);
  await page.getByRole('navigation', { name: 'بخش‌ها' }).getByRole('link', { name: 'قراردادها' }).click();
  await expect(page).toHaveURL(/:4173\/deals$/);
  await page.goBack();
  await expect(page).toHaveURL(/:4173\/menu$/);
  await page.goBack();
  await expect(page).toHaveURL(/:4173\/$/);
  await page.goBack();
  await expect(page).toHaveURL(/:4173\/files$/);
});

/** صفحه‌ای که مستقیم با نشانی باز شده قبلی ندارد: «برگشت» نشان داده نمی‌شود و فرم‌ها به جایش «بستن» دارند. */
test('no back button when a page is opened directly by its address', async ({ page }) => {
  await page.goto('/add');
  await expect(page.getByRole('button', { name: 'بستن' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'برگشت' })).toHaveCount(0);

  await page.getByLabel('محله').fill('الهیه');
  await page.getByLabel('متراژ').fill('۱۲۰');
  await page.getByLabel('قیمت کل (تومان)').fill('۸۵۰۰۰۰۰۰۰۰');
  await page.getByRole('button', { name: 'ثبت فایل' }).click();
  await expect(page.getByRole('heading', { name: 'آپارتمان ۱۲۰ متری' })).toBeVisible();
  // ثبت جای فرم را گرفته و قبلی هنوز در برنامه نیست
  await expect(page.getByRole('button', { name: 'برگشت' })).toHaveCount(0);

  // همان فایل با نشانی مستقیم در برگهٔ تازه (برگهٔ قبلی بسته می‌شود تا پایگاه داده آزاد شود): بی برگشت
  const url = page.url();
  const ctx = page.context();
  await page.close();
  const fresh = await ctx.newPage();
  await fresh.goto(url);
  await expect(fresh.getByRole('heading', { name: 'آپارتمان ۱۲۰ متری' })).toBeVisible();
  await expect(fresh.getByRole('button', { name: 'برگشت' })).toHaveCount(0);

  // از همین صفحه به فرم ویرایش رفتن یعنی قبلی داریم: «برگشت» به همان فایل
  await fresh.getByRole('link', { name: 'ویرایش' }).click();
  await fresh.getByRole('button', { name: 'برگشت' }).click();
  await expect(fresh).toHaveURL(url);
  await expect(fresh.getByRole('button', { name: 'برگشت' })).toHaveCount(0);
});
