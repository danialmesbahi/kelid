import { expect, test } from '@playwright/test';

test('a fresh installation has no example files or clients', async ({ page }) => {
  await page.goto('/files');
  await expect(page.getByText('هنوز فایلی ثبت نشده')).toBeVisible();
  await page.goto('/clients');
  await expect(page.getByText('هنوز مشتری‌ای ثبت نشده')).toBeVisible();
});

test('empty illustrations are reused immediately across offline tab switches', async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 750 });
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'image' && /empty-(clients|files)-/.test(request.url())) requests.push(request.url());
  });
  await page.goto('/files');
  const image = (tab: string) => page.locator(`.empty-art:has(source[srcset*="empty-${tab}-"]) img`);
  const loaded = new Map<string, string>();
  for (const tab of ['files', 'clients']) {
    if (tab === 'clients') await page.locator('a[href="/clients"]:visible').first().click();
    await expect(image(tab)).toHaveJSProperty('loading', 'eager');
    const src = await image(tab).evaluate(async (img: HTMLImageElement) => {
      await img.decode();
      return img.currentSrc;
    });
    expect(src).toContain(`empty-${tab}-`);
    loaded.set(tab, src);
  }
  await context.setOffline(true);
  for (const tab of ['files', 'clients', 'files', 'clients']) {
    await page.locator(`a[href="/${tab}"]:visible`).first().click();
    await expect(page).toHaveURL(new RegExp(`/${tab}$`));
    const src = await image(tab).evaluate((img: HTMLImageElement) => (img.complete && img.naturalWidth > 0 ? img.currentSrc : ''));
    expect(src).toBe(loaded.get(tab));
  }
  expect(requests).toEqual([...loaded.values()]);
});

/** مسیر اصلی یک مشاور: ثبت فایل ← پیدا کردن با Ctrl+K ← بعد از تازه کردن صفحه هنوز هست. */
test('add a file, find it with Ctrl+K, and keep it after reload', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('ذخیره روی همین مرورگر')).toBeVisible();

  await page.getByRole('link', { name: 'ثبت اولین فایل' }).click();
  await page.getByLabel('محله').fill('الهیه');
  await page.getByLabel('خیابان').fill('فرشته');
  await page.getByLabel('متراژ').fill('۱۸۵');
  await page.getByLabel('قیمت کل (تومان)').fill('۶۵۰۰۰۰۰۰۰۰۰');
  // رقم فارسی در فیلد همان لحظه انگلیسی می‌شود
  await expect(page.getByLabel('متراژ')).toHaveValue('185');
  await expect(page.getByLabel('قیمت کل (تومان)')).toHaveValue('65,000,000,000');
  await page.getByRole('button', { name: 'ثبت فایل' }).click();
  await expect(page.getByRole('heading', { name: 'آپارتمان ۱۸۵ متری' })).toBeVisible();
  await expect(page.getByText('۶۵ میلیارد')).toBeVisible();

  const search = async (q: string) => {
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog', { name: 'جستجوی سراسری' });
    await dialog.getByLabel('جستجو').fill(q);
    await expect(dialog.getByRole('option', { name: /آپارتمان ۱۸۵ متری/ })).toBeVisible();
    return dialog;
  };

  const dialog = await search('الهیه');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'آپارتمان ۱۸۵ متری' })).toBeVisible();
  // جستجو با نام خیابان و ارقام فارسی/عربی
  await search('فرشته');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'آپارتمان ۱۸۵ متری' })).toBeVisible();
});
