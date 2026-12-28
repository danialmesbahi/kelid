import { expect, test, type Page } from '@playwright/test';
import { mockMapTiles } from './mapTiles';

test.beforeEach(async ({ page, baseURL }) => {
  await page.route('**/*', (route) => new URL(route.request().url()).origin === baseURL ? route.continue() : route.abort());
  await mockMapTiles(page);
});

async function kind(page: Page, name: string) {
  await page.getByRole('group', { name: 'نوع ملک', exact: true }).getByRole('button', { name, exact: true }).click();
}

async function choose(page: Page, label: string, option: string) {
  await page.getByRole('button', { name: label + ':' }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test('each property type has its own fields on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/add');
  for (const [name, control, option] of [
    ['آپارتمان', 'جهت ملک', 'شمالی'],
    ['ویلایی', 'نوع بنا', 'دوبلکس'],
    ['مغازه', 'وضعیت سرقفلی', 'فقط سرقفلی'],
    ['دفتر کار', 'وضعیت اداری', 'سند اداری'],
    ['زمین', 'وضعیت بنا', 'کلنگی'],
  ] as const) {
    await kind(page, name);
    const options = page.locator('.listing-features label.chk');
    expect(await options.count()).toBeGreaterThan(0);
    await expect(options.locator('svg.amenity-icon')).toHaveCount(await options.count());
    await choose(page, control, option);
    await expect(page.getByRole('button', { name: control + ': ' + option })).toBeVisible();
    await expect(page.getByLabel('مساحت زمین (مترمربع)')).toHaveCount(name === 'ویلایی' ? 1 : 0);
    await expect(page.getByLabel('تعداد اتاق کار')).toHaveCount(name === 'دفتر کار' ? 1 : 0);
    await page.locator('.property-more summary').click();
    expect(await page.locator('.property-fields').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
});

test('amenities stack on narrow phones and return to two columns when room allows', async ({ page }) => {
  const features = page.getByRole('group', { name: 'امکانات ملک' });
  const custom = 'تصفیه‌خانه‌اختصاصی‌استخر‌و‌جکوزی';
  for (const [width, textSize, columns] of [[254, 0, 1], [371, 0, 2], [320, 2, 1]] as const) {
    await page.setViewportSize({ width, height: 740 });
    if (textSize) await page.addInitScript((size) => localStorage.setItem('kelid.textSize', String(size)), textSize);
    await page.goto('/add');
    const villa = columns === 2;
    await kind(page, villa ? 'ویلایی' : 'آپارتمان');
    await expect(features.getByRole('checkbox')).toHaveCount(villa ? 12 : 10);
    await page.evaluate(() => document.fonts.ready);
    const layout = await features.locator('label').evaluateAll((labels) => {
      const rects = labels.map((label) => label.getBoundingClientRect());
      return {
        rows: new Set(rects.map((r) => r.top)).size,
        columns: new Set(rects.map((r) => r.left)).size,
        fits: rects.every((r) => r.height >= 44 && r.left >= 0 && r.right <= innerWidth),
      };
    });
    expect(layout).toEqual({ rows: villa ? 6 : 10, columns, fits: true });
    await features.getByText('استخر و سونا', { exact: true }).click();
    await expect(features.getByRole('checkbox', { name: 'استخر و سونا' })).toBeChecked();
    const other = features.getByRole('textbox', { name: 'افزودن امکان دیگر' });
    const add = features.getByRole('button', { name: 'افزودن', exact: true });
    if (columns === 1) {
      expect(await add.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThan(
        await other.evaluate((el) => el.getBoundingClientRect().bottom),
      );
    }
    await other.fill(custom);
    await other.press('Enter');
    await expect(features.getByRole('checkbox', { name: custom })).toBeChecked();
    await expect(features.locator('label').filter({hasText: custom}).locator('.amenity-icon')).toHaveCount(0);
    expect(await features.evaluate((el) => [el, ...el.querySelectorAll('label')].every((item) => item.scrollWidth <= item.clientWidth + 1))).toBe(true);
  }
});

test('listing controls fit the narrow form across all deal types', async ({ page }) => {
  await page.setViewportSize({ width: 286, height: 812 });
  await page.goto('/add');
  await page.locator('.property-more summary').click();
  const form = page.locator('.lf-listing');
  await expect(form.locator('.vf-send')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [286, 254, 320, 375]) {
    await page.setViewportSize({ width, height: 812 });
    const stacked = await form.locator('.vf-bar').evaluate((bar) => {
      const [mic, send] = Array.from(bar.querySelectorAll('button'), (el) => el.getBoundingClientRect());
      return send!.top >= mic!.bottom;
    });
    expect(stacked).toBe(width <= 320);
    for (const deal of ['.dealopt:not(.r, .f, .v)', '.dealopt.r', '.dealopt.f']) {
      await form.locator(deal).click();
      if (deal === '.dealopt.f') await form.getByRole('checkbox', { name: 'قابل تبدیل به رهن و اجاره' }).check();
      const outside = await form.evaluate((el) => {
        const controls = el.querySelectorAll('fieldset, .fld, .vf, .vf-bar, .lf-drop, .chk, button, textarea');
        return [...controls].filter((control) => {
          const r = control.getBoundingClientRect();
          const parent = control.parentElement!.getBoundingClientRect();
          return r.width && (r.left < Math.max(0, parent.left) - 1 || r.right > Math.min(innerWidth, parent.right) + 1);
        }).map((control) => control.className);
      });
      expect(outside, width + ' ' + deal).toEqual([]);
    }
  }
});

test('land details survive reload, can be edited and do not leak into a villa', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/add');
  await kind(page, 'زمین');
  await page.getByLabel('محله', { exact: true }).click();
  await page.locator('.ps-search input, .kp-search input').fill('محله آزمایشی');
  await page.locator('.ps-use, .kp-done').click();
  await page.getByLabel('متراژ زمین').fill('۳۵۰');
  await page.getByLabel('قیمت کل (تومان)').fill('۸۵۰۰۰۰۰۰۰۰');
  await choose(page, 'وضعیت بنا', 'کلنگی');
  await choose(page, 'کاربری زمین', 'مسکونی');
  await page.getByLabel('طول بر (متر)').fill('۱۲٫۵');
  await page.getByLabel('عرض گذر (متر)').fill('۸');
  await page.locator('.property-more summary').click();
  await choose(page, 'موقعیت بافت', 'داخل بافت');
  await page.getByRole('button', { name: 'ثبت فایل', exact: true }).click();
  await expect(page.locator('.fd-specs')).toContainText('کلنگی');
  await page.reload();
  const facts = page.locator('.fd-specs');
  await expect(facts).toContainText('۱۲٫۵ متر');
  await expect(facts).toContainText('داخل بافت');
  await page.getByRole('link', { name: 'ویرایش', exact: true }).click();
  await expect(page.getByLabel('طول بر (متر)')).toHaveValue('12.5');
  await expect(page.getByRole('button', { name: 'وضعیت بنا: کلنگی' })).toBeVisible();
  await kind(page, 'ویلایی');
  await page.getByLabel('متراژ زیربنا').fill('۱۲۰');
  await page.getByLabel('مساحت زمین (مترمربع)').fill('۳۵۰');
  await choose(page, 'نوع بنا', 'دوبلکس');
  await page.getByRole('button', { name: 'ذخیره تغییرات' }).click();
  await expect(facts).toContainText('دوبلکس');
  await expect(facts).toContainText('۳۵۰ مترمربع');
  await expect(facts).not.toContainText('کلنگی');
  await expect(facts).not.toContainText('عرض گذر');
});
