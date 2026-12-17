import { expect, test } from '@playwright/test';

test('each landing step alternates sides from tablet widths up and stacks on narrow phones', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('http://localhost:5276/how');
  const steps = page.locator('#how .step');
  await expect(steps).toHaveCount(4);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [390, 599, 600, 640, 768, 1024, 1080, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await steps.evaluateAll((rows) => rows.map((row) => {
      const bounds = row.getBoundingClientRect();
      const copy = row.querySelector('.step-tx')!;
      const text = copy.getBoundingClientRect();
      const image = row.querySelector('img')!.getBoundingClientRect();
      return {
        fits: image.width > 0 && copy.scrollWidth <= copy.clientWidth
          && Math.min(text.left, image.left) >= bounds.left
          && Math.max(text.right, image.right) <= bounds.right,
        stacked: text.bottom <= image.top,
        textRight: text.left >= image.right,
        textLeft: text.right <= image.left,
        aligned: Math.abs(text.top + text.height / 2 - image.top - image.height / 2) < 1,
      };
    }));
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width}px`).toBeLessThanOrEqual(width);
    for (const [index, step] of layout.entries()) {
      const label = `${width}px, step ${index + 1}`;
      expect(step.fits, label).toBe(true);
      if (width < 600) expect(step.stacked, label).toBe(true);
      else {
        expect(step.aligned, label).toBe(true);
        expect(index % 2 ? step.textLeft : step.textRight, label).toBe(true);
      }
    }
  }
});
