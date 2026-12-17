import { expect, test } from '@playwright/test';

const site = 'http://localhost:5276';

test('landing statistics follow the feature columns on desktop and center on phones', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(site + '/ai');
  await page.evaluate(() => document.fonts.ready);
  const stats = page.locator('.ai-stats li');
  await expect(stats).toHaveCount(3);
  await expect(stats.last()).toHaveText('۳۷۷ هزار خیابان');
  for (const width of [320, 381, 760, 768, 920, 921, 1260, 1440]) {
    await page.setViewportSize({ width, height: 840 });
    const offsets = await stats.evaluateAll((items) => {
      const row = document.querySelector('.ai-stats')!.getBoundingClientRect();
      const headings = document.querySelectorAll('.ai-cap h3');
      return items.map((li, index) => {
        const number = li.querySelector('b')!.getBoundingClientRect();
        const label = li.lastElementChild!.getBoundingClientRect();
        const unit = li.querySelector('.ai-unit')?.getBoundingClientRect();
        const center = row.right - row.width * (index + 0.5) / items.length;
        const x = innerWidth > 920 ? number.right - headings[index]!.getBoundingClientRect().right
          : (number.right + (unit && innerWidth > 760 ? unit.left : number.left)) / 2 - center;
        const y = (number.top - row.top - 1) - (row.bottom - label.bottom);
        return { x, y, labelTop: label.top };
      });
    });
    for (const offset of offsets) {
      expect(Math.abs(offset.x), `${width}px`).toBeLessThan(1);
      expect(offset.labelTop).toBe(offsets[0]!.labelTop);
      if (width <= 760) expect(Math.abs(offset.y)).toBeLessThan(1);
    }
  }
});

test('landing blocks ordinary copy and image drag while keeping text and images in HTML', async ({ page }) => {
  const response = await page.goto(site + '/security');
  const html = await response!.text();
  expect(html).toContain('نرم‌افزار املاک بوملک');
  expect(html).toContain('<img src="/art/privacy-320.webp"');
  await expect(page.locator('#security h2')).toHaveCSS('user-select', 'none');
  for (const selector of ['#security h2', '#security img', '.hdr .logo']) {
    const allowed = await page.locator(selector).evaluate((el) =>
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })),
    );
    expect(allowed, selector).toBe(true);
  }
  for (const type of ['copy', 'cut', 'dragstart']) {
    const target = page.locator(type === 'copy' || type === 'cut' ? '#security h2' : '#security img');
    const blocked = await target.evaluate((el, name) => !el.dispatchEvent(new Event(name, { bubbles: true, cancelable: true })), type);
    expect(blocked, type).toBe(true);
  }
});
