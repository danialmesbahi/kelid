import { expect, test } from '@playwright/test';

const site = 'http://localhost:5276';

for (const width of [320, 390, 768, 1081, 1440]) {
  test(`landing shows the privacy illustration and explains office access at ${width}px`, async ({ page }) => {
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
    const lock = section.getByRole('img', { name: /قفل سبز/ });
    await expect(lock).toBeInViewport();
    await lock.evaluate((img: HTMLImageElement) => img.decode());
    const photo = (await lock.boundingBox())!;
    const title = (await section.getByRole('heading').boundingBox())!;
    if (width <= 760) {
      expect(photo.y + photo.height).toBeLessThanOrEqual(title.y);
      const lineHeight = await section.getByRole('heading').evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
      expect(title.height).toBeLessThanOrEqual(2 * lineHeight + 1);
    } else expect(photo.x + photo.width).toBeLessThan(title.x);
    await expect(section.getByRole('listitem')).toHaveCount(3);
    await expect(section).toContainText('شماره مالک');
    expect(await section.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
}
