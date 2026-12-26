import { expect, test } from '@playwright/test';

test('the three default billing periods share one row on phones and switch prices without JavaScript', async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, reducedMotion: 'reduce' });
  try {
    await page.route('https://trustseal.enamad.ir/logo.aspx?*', route => route.abort());
    await page.goto('http://localhost:5276/pricing');
    await page.evaluate(() => document.fonts.ready);
    const options = page.locator('.period label');
    await expect(options).toHaveCount(3);
    for (const width of [320, 381, 430, 760]) {
      await page.setViewportSize({ width, height: 840 });
      const boxes = await options.evaluateAll((labels) => labels.map((label) => {
        const { top, width } = label.getBoundingClientRect();
        return { top, width, fits: label.scrollWidth <= label.clientWidth };
      }));
      for (const box of boxes) {
        expect(box.top).toBe(boxes[0]!.top);
        expect(box.width).toBeCloseTo(boxes[0]!.width, 1);
        expect(box.fits).toBe(true);
      }
    }
    await page.setViewportSize({ width: 381, height: 840 });
    const notes = { month: '۳۰ روز دسترسی', half: '۱ ماه هدیه و ۱۰٪ تخفیف', year: '۲ ماه هدیه و ۱۵٪ تخفیف' };
    for (const [term, note] of Object.entries(notes)) {
      await page.locator(`label[for="p-${term}"]`).click();
      await expect(page.locator(`#p-${term}`)).toBeChecked();
      await expect(page.locator('.period-note .per:visible')).toHaveText(note);
      await expect(page.locator('.period label .period-perk:visible')).toHaveCount(0);
      await expect(page.locator(`.plan .pp .per-${term}:visible`)).toHaveCount(await page.locator('.plan').count());
    }
  } finally {
    await page.close();
  }
});
