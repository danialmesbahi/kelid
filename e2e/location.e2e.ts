import { expect, test } from '@playwright/test';
import { mockMapTiles } from './mapTiles';
import { PbfWriter } from 'pbf';

test.use({ hasTouch: true, viewport: { width: 375, height: 667 }, serviceWorkers: 'block' });

test.beforeEach(async ({ page }) => {
  await mockMapTiles(page);
});

test('listing map starts inline, preserves the typed address and removes a confirmed pin', async ({ page }) => {
  await page.goto('/add');
  const address = page.getByLabel('نشانی کامل', { exact: false });
  await address.fill('کوچه نمونه');
  await expect(page.getByRole('button', { name: 'انتخاب موقعیت روی نقشه' })).toHaveCount(0);
  const map = page.getByRole('region', { name: 'موقعیت ملک' });
  const confirm = map.getByRole('button', { name: 'تأیید موقعیت' });
  await expect(map.getByRole('button', { name: 'بزرگ‌نمایی', exact: true })).toBeEnabled({ timeout: 15000 });
  await expect(confirm).toBeDisabled();
  await map.locator('canvas').first().tap({ position: { x: 110, y: 110 } });
  await confirm.click();
  await expect(map.getByText('موقعیت تأیید شد')).toBeVisible();
  await expect(address).toHaveValue('کوچه نمونه');
  await map.getByRole('button', { name: 'حذف موقعیت' }).click();
  await expect(confirm).toBeDisabled();
  await expect(address).toHaveValue('کوچه نمونه');
});

for (const client of [false, true]) {
  test(`one finger pans the ${client ? 'client' : 'listing'} map without scrolling or saving the form`, async ({ page, context }) => {
    await page.goto(client ? '/clients/new' : '/add');
    if (client) await page.getByRole('button', { name: 'افزودن موقعیت جدید' }).click();
    const map = page.locator('.lp');
    await expect(map.getByRole('button', { name: 'بزرگ‌نمایی', exact: true })).toBeEnabled({ timeout: 15000 });
    const canvas = map.locator('canvas').first();
    await canvas.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const box = (await canvas.boundingBox())!;
    const y = box.y + box.height / 2;
    const x = box.x + box.width / 2;
    const top = await page.evaluate(() => scrollY);
    const touch = await context.newCDPSession(page);
    try {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 1; i <= 6; i++) {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 10 }] });
      }
      await expect(map.locator('.lp-pin.lift')).toBeVisible();
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } finally {
      await touch.detach();
    }
    await expect(map.locator('.lp-pin.on:not(.lift)')).toBeVisible();
    expect(await page.evaluate(() => scrollY)).toBeCloseTo(top, 0);
    if (client) {
      await expect(map.getByLabel('نام محله روی نقشه')).toBeVisible();
      await map.getByRole('button', { name: 'انصراف' }).click();
      await expect(page.locator('.client-hood')).toHaveCount(0);
    } else {
      await expect(map.getByRole('button', { name: 'تأیید موقعیت' })).toBeEnabled();
      await expect(map.getByRole('button', { name: 'حذف موقعیت' })).toHaveCount(0);
    }
  });
}

// Two named features at the center of z14/10531/6449. No live map request.
function addressTile() {
  const tile = new PbfWriter();
  for (const layer of [
    { id: 'place', name: 'محله نمونه', kind: 'neighbourhood' },
    { id: 'transportation_name', name: 'خیابان آزمایشی', kind: 'residential' },
  ]) {
    tile.writeMessage(3, (data, p) => {
      p.writeVarintField(15, 2);
      p.writeStringField(1, data.id);
      p.writeStringField(3, 'name');
      p.writeStringField(3, 'class');
      for (const value of [data.name, data.kind]) p.writeMessage(4, (v, out) => out.writeStringField(1, v), value);
      p.writeMessage(2, (_, f) => {
        f.writePackedVarint(2, [0, 0, 1, 1]);
        f.writeVarintField(3, 1);
        f.writePackedVarint(4, [9, 4096, 4096]);
      }, null);
    }, layer);
  }
  return Buffer.from(tile.finish());
}

test('confirming a pin fills the neighborhood, street and address without an extra checkbox', async ({ context, page }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ longitude: 51.405029, latitude: 35.719758 });
  await page.route('**/14/10531/6449.pbf', (route) => route.fulfill({ contentType: 'application/x-protobuf', body: addressTile() }));
  await page.goto('/add');
  const address = page.getByLabel('نشانی کامل', { exact: false });
  await address.fill('متن قبلی');
  const dialog = page.getByRole('region', { name: 'موقعیت ملک' });
  await dialog.getByRole('button', { name: 'موقعیت من' }).click();
  await expect(dialog.getByRole('status')).toContainText('خیابان آزمایشی');
  await expect(dialog.getByRole('checkbox')).toHaveCount(0);
  await expect(address).toHaveValue('متن قبلی');
  await dialog.getByRole('button', { name: 'تأیید موقعیت' }).click();
  await expect(page.locator('input[aria-label="محله"]')).toHaveValue('محله نمونه');
  await expect(page.locator('input[aria-label="خیابان"]')).toHaveValue('خیابان آزمایشی');
  await expect(address).toHaveValue('محله نمونه، خیابان آزمایشی');
});

test('desktop map supports zoom, drag and the current location', async ({ context, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 35.723, longitude: 51.412 });
  await page.goto('/add');
  const dialog = page.getByRole('region', { name: 'موقعیت ملک' });
  const confirm = dialog.getByRole('button', { name: 'تأیید موقعیت' });
  await dialog.getByRole('button', { name: 'بزرگ‌نمایی', exact: true }).click();
  await expect(confirm).toBeDisabled();
  const box = (await dialog.locator('.lp-map canvas').boundingBox())!;
  await page.mouse.move(box.x + 200, box.y + 160);
  await page.mouse.down();
  await page.mouse.move(box.x + 300, box.y + 210, { steps: 12 });
  await page.mouse.up();
  await expect(confirm).toBeEnabled();
  await dialog.getByRole('button', { name: 'موقعیت من' }).click();
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(dialog.getByText('موقعیت تأیید شد')).toBeVisible();
});

test('offline map leaves the rest of the form usable', async ({ page, context }) => {
  await page.goto('/add');
  await expect(page.locator('.lp-map')).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText('بدون اینترنت نقشه باز نمی‌شود.')).toBeVisible();
  await page.getByLabel('نشانی کامل', { exact: false }).fill('نشانی دستی');
  await expect(page.getByLabel('نشانی کامل', { exact: false })).toHaveValue('نشانی دستی');
});

test('a client can select multiple pins, cancel, remove one and save the other', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ longitude: 51.405029, latitude: 35.719758 });
  await page.route('**/14/10531/6449.pbf', (route) => route.fulfill({ contentType: 'application/x-protobuf', body: addressTile() }));
  await page.goto('/clients/new');
  await page.getByPlaceholder('مثلاً آقای کریمی').fill('آزمون نقشه');
  const add = page.getByRole('button', { name: 'افزودن موقعیت جدید' });
  const dialog = page.getByRole('dialog', { name: 'موقعیت مورد نظر مشتری' });
  await expect(page.locator('.lp-map')).toHaveCount(0);
  await add.click();
  await dialog.getByRole('button', { name: 'انصراف' }).click();
  const tags = page.locator('.client-hood');
  await expect(tags).toHaveCount(0);
  const manual = page.getByRole('textbox', { name: 'افزودن محله' });
  await manual.fill('ونک');
  await manual.press('Enter');
  await expect(tags).toHaveText(['ونک']);
  await add.click();
  await dialog.getByRole('button', { name: 'موقعیت من' }).click();
  await expect(dialog.getByRole('status')).toHaveText('محله نمونه');
  await dialog.getByRole('button', { name: 'تأیید موقعیت' }).click();
  await expect(tags).toHaveText(['ونک', 'محله نمونه']);
  const style = await tags.evaluateAll(nodes => nodes.map(node => {
    const tag = getComputedStyle(node);
    const name = getComputedStyle(node.firstElementChild!);
    return [tag.height, tag.padding, tag.gap, tag.borderRadius, tag.backgroundColor, name.font, name.color];
  }));
  expect(style[1]).toEqual(style[0]);
  await tags.last().getByRole('button', { name: /ویرایش موقعیت/ }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'انصراف' }).click();
  await add.click();
  await expect(dialog.getByRole('button', { name: 'بزرگ‌نمایی', exact: true })).toBeEnabled();
  await dialog.locator('canvas').first().tap({ position: { x: 88, y: 135 } });
  await dialog.getByLabel('نام محله روی نقشه').fill('محله دوم');
  await dialog.getByRole('button', { name: 'تأیید موقعیت' }).click();
  await expect(tags).toHaveText(['ونک', 'محله نمونه', 'محله دوم']);
  await tags.last().getByRole('button', { name: 'حذف محله دوم' }).click();
  await expect(tags).toHaveText(['ونک', 'محله نمونه']);
  await page.getByRole('button', { name: 'ثبت مشتری', exact: true }).click();
  await expect(page).toHaveURL(/\/clients\?c=/);
  await page.reload();
  await expect(page.locator('.facts').getByText('ونک، محله نمونه', { exact: true })).toBeVisible();
  await expect(page.getByText(/خیابان آزمایشی/)).toHaveCount(0);
  await page.locator('a[href*="/clients/"][href$="/edit"]:visible').first().click();
  await expect(tags).toHaveText(['ونک', 'محله نمونه']);
  await tags.last().getByRole('button', { name: 'حذف محله نمونه' }).click();
  await expect(tags).toHaveText(['ونک']);
});
