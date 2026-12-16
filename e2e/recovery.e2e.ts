import { expect, test, type Page } from '@playwright/test';

// پاسخ خطا را فقط در مرورگر آزمون و برای همان درخواست می‌سازیم.
async function failOnce(page: Page, operation: 'startup' | 'disconnect' | 'read' | 'write') {
  await page.addInitScript((failure) => {
    let failed = false;
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (
      message: { op?: string; id: number; sql?: string; statements?: Array<{ sql: string }> },
      options?: StructuredSerializeOptions | Transferable[],
    ) {
      if (!failed) {
        if (failure === 'startup' && message.op === 'init') {
          failed = true;
          window.addEventListener('fail-startup', () => this.dispatchEvent(new ErrorEvent('error')), { once: true });
          return;
        }
        if (failure === 'disconnect' && message.op === 'all' && message.sql?.includes('FROM todos WHERE')) {
          failed = true;
          queueMicrotask(() => this.dispatchEvent(new ErrorEvent('error')));
          return;
        }
        const read = failure === 'read' && message.op === 'all' && message.sql?.includes('FROM todos WHERE');
        const write =
          failure === 'write' && message.op === 'tx' && message.statements?.some((s) => s.sql.startsWith('INSERT INTO clients ') && !s.sql.includes('sample'));
        if (read || write) {
          failed = true;
          queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', { data: { id: message.id, ok: false, error: 'PRIVATE_SQLITE_FAILURE' } })));
          return;
        }
      }
      if (Array.isArray(options)) post.bind(this)(message, { transfer: options });
      else post.bind(this)(message, options);
    };
  }, operation);
}

test('database startup error has a working retry and never opens a replacement office', async ({ page }) => {
  await failOnce(page, 'startup');
  await page.goto('/');
  await expect(page.getByRole('status', { name: 'در حال آماده‌سازی بوملک' })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('fail-startup')));
  await expect(page.getByText(/اطلاعات این دستگاه باز نشد/)).toBeVisible();
  await expect(page.getByLabel('کار تازه', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'تلاش دوباره' }).click();
  await expect(page.getByLabel('کار تازه', { exact: true })).toBeVisible();
});

for (const failure of ['read', 'disconnect'] as const) {
  test('retry recovers from a database ' + failure + ' error without leaving the page', async ({ page }) => {
    await failOnce(page, failure);
    await page.goto('/');
    await page.getByRole('button', { name: 'تلاش دوباره' }).click();
    await expect(page.getByLabel('کار تازه', { exact: true })).toBeVisible();
    await expect(page.getByText('اطلاعات به‌روز نشد.')).toHaveCount(0);
  });
}

test('a failed client save keeps the form and a double submission adds one client', async ({ page }) => {
  await failOnce(page, 'write');
  await page.goto('/clients/new');
  const name = page.getByPlaceholder('مثلاً آقای کریمی');
  await name.fill('مشتری آزمون ثبت');
  const submit = page.getByRole('button', { name: 'ثبت مشتری', exact: true });
  await submit.click();
  await expect(page.getByText(/تغییرات ذخیره نشد/)).toBeVisible();
  await expect(page.getByText('PRIVATE_SQLITE_FAILURE')).toHaveCount(0);
  await expect(name).toHaveValue('مشتری آزمون ثبت');
  await submit.evaluate((button) => {
    const form = button.closest('form')!;
    form.requestSubmit();
    form.requestSubmit();
  });
  await expect(page).toHaveURL(/:4173\/clients\?c=/);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/clients');
  await expect(page.getByText('مشتری آزمون ثبت', { exact: true })).toHaveCount(1);
});
