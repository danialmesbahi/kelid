import { expect, test } from '@playwright/test';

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
