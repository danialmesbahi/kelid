import { expect, test } from '@playwright/test';

const site = 'http://localhost:5276';

test('landing preloads only the hero matching its actual display width and pixel density', async ({ browser }) => {
  for (const [width, height, dpr, name] of [
    [390, 844, 3, 'hero-phone-1024'],
    [600, 800, 1, 'hero-phone-960'],
    [768, 1024, 2, 'hero-phone-1024'],
    [1024, 768, 1, 'hero-1152'],
    [1440, 900, 2, 'hero-1536'],
  ] as const) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr, reducedMotion: 'reduce' });
    try {
      const requests: string[] = [];
      page.on('request', (req) => {
        if (new URL(req.url()).pathname.startsWith('/art/hero-')) requests.push(req.url());
      });
      await page.goto(site);
      const image = await page.locator('.hero-art img').evaluate(async (img: HTMLImageElement) => {
        await img.decode();
        return { url: img.currentSrc, width: img.clientWidth };
      });
      expect(requests).toEqual([image.url]);
      expect(new URL(image.url).pathname).toBe(`/art/${name}.avif`);
      expect(image.width).toBe(width <= 760 ? width * 1.5 : width);
      const preload = page.locator('link[rel="preload"][as="image"]').evaluateAll((links) => links
        .filter((link) => matchMedia(link.getAttribute('media')!).matches)
        .map((link) => link.getAttribute('imagesrcset')));
      expect(await preload).toEqual([expect.stringContaining(image.url.slice(site.length))]);
    } finally {
      await page.close();
    }
  }
});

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
