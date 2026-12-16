import { expect, test } from '@playwright/test';

test('the first listing can select a province and city without a network or a reload', async ({ page, context }) => {
  // اولین صفحه هنوز زیر کنترل سرویس‌ورکر نیست؛ خود برنامه باید فهرست را داشته باشد.
  await page.goto('/');
  const add = page.getByRole('link', { name: 'ثبت اولین فایل' });
  await expect(add).toBeVisible();
  await context.setOffline(true);
  await add.click();
  const change = page.getByRole('button', { name: 'تغییر شهر' });
  await expect(page.getByLabel('محله', { exact: true })).toBeVisible();
  if (await change.isVisible()) await change.click();
  await page.getByRole('button', { name: /^استان:/ }).click();
  const provinces = page.getByRole('listbox', { name: 'استان' });
  await expect(provinces.getByRole('option')).toHaveCount(31);
  await provinces.getByRole('option', { name: /بوشهر/ }).click();
  await page.getByRole('combobox', { name: 'شهر', exact: true }).click();
  await page.getByRole('option', { name: 'بوشهر', exact: true }).click();
  await expect(change).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText('بوشهر', { exact: true }).first()).toBeVisible();
});

test('an installed web app reopens on a deep link and saves a client across offline restarts', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'ثبت اولین فایل' })).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.close();
  await context.setOffline(true);
  const form = await context.newPage();
  const response = await form.goto('/clients/new');
  expect(response?.fromServiceWorker()).toBe(true);
  await form.getByPlaceholder('مثلاً آقای کریمی').fill('مشتری آزمون آفلاین');
  await form.getByRole('button', { name: 'ثبت مشتری', exact: true }).click();
  await expect(form).toHaveURL(/\/clients\?c=/);
  await form.close();
  const reopened = await context.newPage();
  await reopened.goto('/clients');
  await expect(reopened.getByRole('region', { name: 'فهرست مشتری‌ها' }).getByText('مشتری آزمون آفلاین', { exact: true })).toHaveCount(1);
  await context.setOffline(false);
});
