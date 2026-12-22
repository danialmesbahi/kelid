import { expect, test } from '@playwright/test';
import { mockMapTiles } from './mapTiles';

test.beforeEach(async ({ page }) => { await mockMapTiles(page); });

test('the assistant fills villa fields with distinct dimensions and keeps manually edited details on undo', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/add');
  const assistant = page.locator('.vf');
  await assistant.getByLabel('مشخصات را بنویسید یا با صدا بگویید').fill('ویلای دوبلکس، سیصد متر زمین، صد و بیست متر بنا، حیاطش هشتاد متر، پکیج داره');
  await assistant.getByRole('button', { name: 'پر کردن فرم' }).click();
  await expect(page.getByLabel('متراژ زیربنا')).toHaveValue('120');
  await expect(page.getByLabel('مساحت زمین (مترمربع)')).toHaveValue('300');
  await expect(page.getByLabel('مساحت حیاط (مترمربع)')).toHaveValue('80');
  await expect(page.getByRole('button', { name: 'گرمایش: پکیج' })).toBeVisible();
  await page.getByLabel('مساحت حیاط (مترمربع)').fill('85');
  await assistant.getByRole('button', { name: /برگردان/ }).click();
  await page.getByRole('group', { name: 'نوع ملک', exact: true }).getByRole('button', { name: 'ویلایی', exact: true }).click();
  await expect(page.getByLabel('مساحت حیاط (مترمربع)')).toHaveValue('85');
  await expect(page.getByLabel('مساحت زمین (مترمربع)')).toHaveValue('');
});

for (const theme of ['dark', 'light']) {
  test('دستیار ثبت فایل روی گوشی بدون سرور ' + theme, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await page.setViewportSize({ width: 375, height: 812 });
    await page.addInitScript((value) => localStorage.setItem('kelid.theme', JSON.stringify(value)), theme);
    await page.goto('/add');
    const assistant = page.locator('.vf');
    await expect(assistant.getByRole('button', { name: 'با صدا بگویید' })).toBeDisabled();
    await assistant.getByLabel('لینک آگهی دیوار یا شیپور').fill('https://divar.ir/v/test1234');
    await assistant.getByRole('button', { name: 'خواندن آگهی' }).click();
    await expect(assistant.getByText(/خواندن لینک آگهی به اینترنت و حساب/)).toBeVisible();
    await assistant.screenshot({ path: info.outputPath(theme + '.png'), animations: 'disabled' });
    await assistant.getByLabel('مشخصات را بنویسید یا با صدا بگویید').fill('آپارتمان فروشی ۱۲۰ متر دو خواب');
    await assistant.getByRole('button', { name: 'پر کردن فرم' }).click();
    await expect(page.getByRole('textbox', { name: 'متراژ', exact: true })).toHaveValue('120');
    expect(errors).toEqual([]);
  });
}
