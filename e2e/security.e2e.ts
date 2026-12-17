import { expect, test } from '@playwright/test';

const site = 'http://localhost:5276';

for (const width of [320, 768, 1081, 1440]) {
  test(`landing explains office privacy and previews customer and agent views at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(site);
    if (width <= 1080) await page.getByRole('button', { name: 'باز کردن منو' }).click();
    await page.getByRole('link', { name: width <= 1080 ? 'امنیت اطلاعات' : 'امنیت', exact: true }).click();
    await expect(page).toHaveURL(site + '/security');
    const section = page.locator('#security');
    await expect(section.getByRole('heading')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('link', { name: 'امنیت اطلاعات دفتر' })).toHaveAttribute('href', '/security');
    await page.reload();
    await expect(section.getByRole('heading')).toBeInViewport({ ratio: 1 });
    const phone = section.locator('bdi');
    const hidden = section.getByText('اطلاعات مالک پنهان است');
    await expect(hidden).toBeVisible();
    await expect(phone).toBeHidden();
    await section.getByText('مشاور مجاز', { exact: true }).click();
    await expect(hidden).toBeHidden();
    await expect(phone).toBeVisible();
    expect(await section.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await section.getByRole('radio', { name: 'مشاور مجاز' }).press('ArrowLeft');
    await expect(hidden).toBeVisible();
    await expect(phone).toBeHidden();
  });
}
