import { expect, test, type Page } from '@playwright/test';

test.use({ baseURL: 'http://localhost:5275' });

async function login(page: Page, route = '') {
  await page.goto('/' + route);
  await signIn(page);
}

async function signIn(page: Page) {
  await expect(page.getByText('پیش‌نمایش:', { exact: false })).toBeVisible();
  await page.getByLabel('شماره موبایل').fill('۰۹۱۲۰۰۰۰۰۰۰');
  await page.locator('input[autocomplete="current-password"]').fill('12345678');
  await page.locator('input[autocomplete="one-time-code"]').fill('۱۲۳۴۵۶');
  await page.getByRole('button', { name: 'ورود', exact: true }).click();
}

test('reloading keeps the admin signed in and an old tab cannot erase a new session', async ({ page }) => {
  await page.clock.install();
  await login(page);
  const account = page.getByRole('button', { name: 'حساب کاربری' });
  await expect(account).toBeVisible();
  await page.reload();
  await expect(account).toBeVisible();
  await page.evaluate(() => {
    const key = 'kelid.admin.session';
    const next = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...next, token: 'new-demo-session', exp: Date.now() + 12 * 3600000 }));
  });
  await page.clock.fastForward(8 * 3600000);
  await expect(page.getByRole('button', { name: 'ورود', exact: true })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('kelid.admin.session')!)?.token)).toBe('new-demo-session');
});

test('a trusted device stays signed in after eight hours but has a fixed end date', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await page.getByRole('checkbox', { name: /۳۰ روز/ }).check();
  await signIn(page);
  const account = page.getByRole('button', { name: 'حساب کاربری' });
  await expect(account).toBeVisible();
  await page.clock.fastForward(9 * 3600000);
  await page.reload();
  await expect(account).toBeVisible();
  await page.clock.fastForward(20 * 86400000);
  await page.clock.fastForward(5 * 86400000);
  await expect(account).toBeVisible();
  await page.clock.fastForward(5 * 86400000);
  await expect(page.getByRole('button', { name: 'ورود', exact: true })).toBeVisible();
});

test('the account button separates the phone from menu actions and restores keyboard focus', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 720 });
  await login(page);
  const account = page.getByRole('button', { name: 'حساب کاربری' });
  await expect(account.locator('.ph-n')).toBeVisible();
  await expect(account.locator('button')).toHaveCount(0);
  await account.press('Enter');
  const menu = page.getByRole('dialog', { name: 'حساب کاربری' });
  await expect(menu).toBeVisible();
  await menu.getByRole('button', { name: 'تیره' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.keyboard.press('Escape');
  await expect(account).toBeFocused();
  await page.setViewportSize({ width: 375, height: 700 });
  await account.click();
  await menu.locator('.ad-identity b').evaluate((el) => { el.textContent = 'نام طولانی مدیر برای بررسی نمایش شماره موبایل در عرض کم'; });
  expect(await menu.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await menu.getByRole('button', { name: 'روشن' }).click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await expect(menu.getByRole('button', { name: 'خروج از پنل' })).toBeVisible();
});

test('the account menu stays next to its trigger on a scrolled page', async ({ page }) => {
  await login(page);
  const account = page.getByRole('button', { name: 'حساب کاربری' });
  const menu = page.getByRole('dialog', { name: 'حساب کاربری' });
  await expect(page.locator('a.ad-orow').first()).toBeVisible();
  for (const width of [1280, 820, 375]) {
    await page.setViewportSize({ width, height: 610 });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
    const top = await account.evaluate((el) => el.getBoundingClientRect().top);
    await account.click();
    await expect(menu).toBeInViewport({ ratio: 0.99 });
    await expect(account).toBeInViewport({ ratio: 0.99 });
    const box = await account.boundingBox();
    expect(Math.abs(box!.y - top)).toBeLessThan(2);
    const gap = await menu.evaluate((el, rect) => (innerWidth < 768 ? el.offsetTop - rect.y - rect.height : rect.y - el.offsetTop - el.offsetHeight), box!);
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThan(24);
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  }
});

test('the five individual sections do not grant access to the members directory', async ({ page }) => {
  await login(page, 'managers');
  await expect(page.getByRole('heading', { name: 'دفترها', exact: true })).toBeVisible();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('link', { name: 'اعضا', exact: true })).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 700 });
  await expect(page.getByRole('link', { name: 'اعضا', exact: true })).toHaveCount(0);
});

test('unknown admin pages keep HTTP 404 and offer a safe return before and after login', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const response = await page.goto('/unknown/path');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: /صفحه پیدا نشد/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'ورود به پنل' })).toBeVisible();
  await page.getByRole('link', { name: 'ورود به پنل' }).click();
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'دفترها', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1100, height: 720 });
  expect((await page.goto('/unknown'))?.status()).toBe(404);
  await page.getByRole('link', { name: 'بازگشت به پنل' }).click();
  await expect(page).toHaveURL('/');
  await page.goto('/offices/missing');
  await expect(page.getByRole('heading', { name: /دفتر پیدا نشد/ })).toBeVisible();
  await page.getByRole('link', { name: 'بازگشت به دفترها' }).click();
  await expect(page).toHaveURL('/');
});

test('office cards replace the status strip on desktop and tablet', async ({ page }) => {
  await login(page);
  const cards = page.getByRole('group', { name: 'آمار دفترها' });
  for (const width of [1440, 1024, 768]) {
    await page.setViewportSize({ width, height: 820 });
    await expect(page.getByRole('tablist', { name: 'وضعیت' })).toHaveCount(0);
    await expect(cards.locator('button[aria-pressed="false"]')).toHaveCount(6);
    expect(await cards.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    for (const [name, status] of [['معلق', 'suspended'], ['بتا', 'pilot']] as const) {
      const card = cards.getByRole('button', { name: new RegExp(name) });
      await card.click();
      await expect(card).toHaveAttribute('aria-pressed', 'true');
      await expect(page).toHaveURL('/?s=' + status);
    }
  }
  await page.setViewportSize({ width: 375, height: 700 });
  await expect(cards.getByRole('button', { pressed: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'وضعیت، بتا' })).toBeVisible();
});

test('only payments shows a chart, with a line by default and a saved bar option', async ({ page }) => {
  await login(page);
  const chart = page.getByRole('region', { name: 'درآمد روزانه' });
  await expect(page.locator('a.ad-orow').first()).toBeVisible();
  await expect(chart).toHaveCount(0);
  await expect(page.getByText('درآمد ۳۰ روز اخیر')).toHaveCount(0);
  const payments = page.getByRole('link', { name: 'پرداخت‌ها', exact: true });
  await payments.click();
  const line = chart.getByRole('button', { name: 'خطی' });
  const bars = chart.getByRole('button', { name: 'ستونی' });
  await expect(line).toHaveAttribute('aria-pressed', 'true');
  await expect(chart.locator('.revenue-line')).toBeVisible();
  const day = chart.getByRole('slider', { name: 'روز درآمد' });
  await expect(day).toHaveValue('29');
  await day.press('ArrowLeft');
  await expect(day).toHaveValue('28');
  await expect(day).toHaveAttribute('aria-valuetext', /تومان.*پرداخت موفق/);
  const value = await day.getAttribute('aria-valuetext');
  await bars.click();
  await expect(chart.locator('.revenue-bars > span')).toHaveCount(30);
  expect(await day.getAttribute('aria-valuetext')).toBe(value);
  await chart.getByRole('button', { name: '۷ روز' }).click();
  await expect(day).toHaveValue('6');
  const width = await day.evaluate((el) => el.clientWidth);
  await day.hover({ position: { x: width / 14, y: 40 } });
  await expect(day).toHaveValue('0');
  await day.click({ position: { x: width * 3 / 14, y: 40 } });
  await expect(day).toHaveValue('1');
  await page.getByRole('link', { name: 'دفترها', exact: true }).click();
  await expect(chart).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 667 });
  await payments.click();
  await expect(bars).toHaveAttribute('aria-pressed', 'true');
  await line.click();
  await chart.getByRole('button', { name: 'روز قبل' }).click();
  await expect(day).toHaveValue('28');
  await chart.getByRole('button', { name: 'روز بعد' }).click();
  await expect(day).toHaveValue('29');
  expect(await chart.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('admin phone input adds one leading zero and preserve pasted country codes', async ({ page }) => {
  await page.goto('/');
  const phone = page.locator('input[type=tel]');
  await phone.pressSequentially('9123456789');
  await expect(phone).toHaveValue('09123456789');
  await phone.fill('+۹۸ ۹۱۲ ۳۴۵ ۶۷۸۹');
  await expect(phone).toHaveValue('09123456789');
  await phone.fill('٩١٢٣٤٥٦٧٨٩');
  await expect(phone).toHaveValue('09123456789');
});

test('admin delays placeholders and restores the filtered list with its cached data', async ({ page }) => {
  await login(page);
  await expect(page.locator('a.ad-orow').first()).toBeVisible();
  await page.keyboard.press('Control+k');
  const search = page.getByRole('searchbox');
  await expect(search).toBeFocused();
  await search.fill('ستاره');
  await expect(page.locator('a.ad-orow')).toHaveCount(1);
  await expect(page).toHaveURL('/');
  const url = page.url();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 2000));
  await page.locator('a.ad-orow').first().click();
  await expect(page.getByRole('button', { name: 'برگشت' })).toBeVisible();
  const loading = page.getByRole('status', { name: 'در حال بارگذاری' });
  await page.clock.runFor(100);
  await expect(loading).toHaveCount(0);
  await page.clock.runFor(50);
  await expect(loading.locator('.ad-split .skel').first()).toBeVisible();
  await page.clock.runFor(300);
  await expect(page.getByRole('heading', { name: 'املاک ستاره' })).toBeVisible();
  await expect(page).toHaveURL('/offices/o12');
  await expect(loading).toHaveCount(0);
  await page.getByRole('button', { name: 'برگشت' }).click();
  await expect(page).toHaveURL(url);
  await expect(search).toHaveValue('ستاره');
  await expect(page.locator('a.ad-orow')).toHaveCount(1);
  await expect(loading).toHaveCount(0);
  await page.clock.resume();
  await page.getByRole('button', { name: 'پاک کردن جستجو' }).click();
  await expect(page.locator('a.ad-orow')).toHaveCount(12);
});

test('admin confirms a plan deletion, cancels with Escape and offers undo', async ({ page }) => {
  await login(page, 'plans');
  const remove = page.getByRole('button', { name: 'حذف پلن تک‌نفره' });
  await remove.click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog.getByRole('button', { name: 'انصراف' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(remove).toBeFocused();
  await remove.click();
  await dialog.getByRole('button', { name: 'حذف شود' }).click();
  await expect(remove).toHaveCount(0);
  await page.getByRole('button', { name: 'برگرداندن' }).click();
  await expect(remove).toBeVisible();
});

test('admin mobile filters, keyboard focus, long support messages and retry', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await login(page);
  await page.getByRole('button', { name: 'وضعیت، همه' }).click();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('option').last()).toBeFocused();
  await page.getByRole('option', { name: /فعال/ }).click();
  await expect(page.locator('a.ad-orow')).toHaveCount(4);
  await page.getByRole('link', { name: /پشتیبانی/ }).click();
  await page.locator('a.ad-tk-row').first().click();
  const reply = page.getByRole('textbox', { name: 'پاسخ به کاربر' });
  const message = 'یک\nدو\nسه\nچهار\nپنج\nشش';
  await reply.fill(message);
  await reply.press('Control+Enter');
  const sent = page.locator('.ad-msg.us .ad-fb-body').last();
  await expect(sent).toHaveText(message);
  expect(await sent.evaluate((el) => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await page.goto('/tickets/missing/missing');
  const retry = page.getByRole('button', { name: 'دوباره امتحان کنید' });
  await expect(retry).toBeVisible();
  await retry.click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('.skel')).toHaveCount(0);
});

test('office usage keeps counts aligned within each group on desktop and mobile', async ({ page }) => {
  await login(page);
  await page.locator('a.ad-orow').first().click();
  const card = page.getByRole('region', { name: 'آمار استفاده دفتر' });
  await expect(card.locator('dd')).toHaveCount(5);
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1600, 1024, 600, 560, 490, 390, 375, 320]) {
    await page.setViewportSize({ width, height: 820 });
    await expect(card.locator('.ad-usage-icon svg:visible')).toHaveCount(5);
    const headings = await card.locator('.ad-usage-heading').evaluateAll((groups) =>
      groups.map((group) => Math.round(group.firstElementChild!.getBoundingClientRect().right)));
    if (width <= 600) expect(headings[0]).toBe(headings[1]);
    const rows = await card.evaluate((el) => ({
      overflow: el.scrollWidth - el.clientWidth,
      tops: [...el.querySelectorAll('dl')].map((group) =>
        [...group.querySelectorAll('dd')].map((item) => Math.round(item.getBoundingClientRect().top))),
    }));
    expect(rows.overflow).toBe(0);
    expect(rows.tops.map((group) => new Set(group).size)).toEqual([1, 1]);
    expect(rows.tops[0]![0] === rows.tops[1]![0]).toBe(width === 1600);
  }
});

test('office actions validate the plan and reason, and suspension can be undone', async ({ page }) => {
  await login(page);
  await page.locator('a.ad-orow').first().click();
  const usage = page.getByRole('region', { name: 'آمار استفاده دفتر' });
  await expect(usage).toContainText(/فایل‌ها[۰-۹]+/);
  await expect(usage).toContainText(/مشتری‌ها[۰-۹]+/);
  for (const name of ['هوش مصنوعی صدا', 'لینک دیوار', 'لینک شیپور']) {
    await expect(usage.locator('.ad-feature').filter({ hasText: name })).toContainText(/[۰-۹]+ بار/);
  }
  await page.getByRole('button', { name: 'تمدید یا تغییر پلن' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('radio', { name: /تک‌نفره/ })).toBeDisabled();
  await dialog.getByRole('button', { name: 'تمدید', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('دلیل تمدید');
  await page.keyboard.press('Escape');
  const suspend = page.getByRole('button', { name: 'تعلیق', exact: true });
  await suspend.click();
  await dialog.getByRole('textbox').fill('آزمایش پنل');
  await dialog.getByRole('button', { name: 'معلق شود' }).click();
  await expect(page.getByRole('button', { name: 'رفع تعلیق' })).toBeVisible();
  await page.getByRole('button', { name: 'برگرداندن' }).click();
  await expect(suspend).toBeVisible();
  await expect(page.locator('.ad-banner.bad')).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 600 });
  await expect(usage).toBeVisible();
  expect(await usage.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('admin bookmarks respect sign-in, direct reloads, and the panel route boundary', async ({ page, request }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/index.html#/tickets/o2/t1');
  await expect(page).toHaveURL('/tickets/o2/t1');
  await expect(page.getByLabel('شماره موبایل')).toBeVisible();
  await expect(page.getByText('تمدید اشتراک سالانه')).toHaveCount(0);
  await expect(page.locator('link[rel=manifest]')).toHaveAttribute('href', '/manifest.webmanifest');
  await signIn(page);
  const reply = page.getByRole('textbox', { name: 'پاسخ به کاربر' });
  await expect(reply).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL('/tickets/o2/t1');
  await expect(reply).toBeVisible();
  await page.goto('/#/payments?s=paid');
  await expect(page).toHaveURL('/payments?s=paid');
  await expect(page.getByRole('heading', { name: 'پرداخت‌ها' })).toBeVisible();
  for (const path of ['/api/health', '/admin/offices', '/assets/missing.js', '/offices/missing.css']) {
    expect((await request.get(path, { headers: { accept: 'text/html' } })).status()).toBe(404);
  }
  expect(errors).toEqual([]);
});

test('office search stays private when using a bookmark, going back and signing out', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await login(page);
  await expect(page.locator('a.ad-orow')).toHaveCount(12);
  await page.goto('/#/?q=ستاره');
  const search = page.getByRole('searchbox');
  await expect(page).toHaveURL('/');
  await expect(search).toHaveValue('ستاره');
  await expect(page.locator('a.ad-orow')).toHaveCount(1);
  await search.fill('09121000000');
  await expect(page.locator('a.ad-orow').first()).toHaveAttribute('href', '/offices/o1');
  await expect(page).toHaveURL('/');
  await page.locator('a.ad-orow').first().click();
  await expect(page).toHaveURL('/offices/o1');
  await page.goBack();
  await expect(search).toHaveValue('09121000000');
  await page.getByRole('button', { name: 'حساب کاربری' }).click();
  await page.getByRole('button', { name: 'خروج از پنل' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'خروج', exact: true }).click();
  await signIn(page);
  await expect(search).toHaveValue('');
  expect(errors).toEqual([]);
});

test('admin can prepare a hidden fourth plan and override the suggested icon', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page, 'plans');
  await page.getByRole('button', { name: 'پلن تازه' }).click();
  await page.getByLabel('نام پلن').fill('دفتر الماس');
  const picker = page.getByRole('group', { name: 'آیکون پلن' });
  await expect(picker.getByRole('radio')).toHaveCount(16);
  await expect(picker.locator('svg').first()).toHaveAttribute('data-plan-icon', 'gem');
  await picker.getByRole('radio', { name: 'تاج' }).check();
  await page.getByLabel('قیمت ماهانه (تومان)').fill('۳۴۵۶۷۸۹');
  await expect(page.getByLabel('برای فروش نشان داده شود')).toHaveCount(0);
  await page.getByRole('button', { name: 'ساختن پلن' }).click();
  const draft = page.locator('.ad-pc').filter({ hasText: 'دفتر الماس' });
  await expect(draft.getByText('پنهان')).toBeVisible();
  await expect(draft.locator('svg[data-plan-icon]')).toHaveAttribute('data-plan-icon', 'crown');
  await draft.getByText('ویرایش').click();
  await expect(picker.getByRole('radio', { name: 'تاج' })).toBeChecked();
  await page.getByLabel('نام پلن').fill('دفتر بزرگ');
  await expect(picker.locator('svg').first()).toHaveAttribute('data-plan-icon', 'large');
  await expect(picker.getByRole('radio', { name: 'تاج' })).toBeChecked();
});

async function openTrialPlans(web: Page) {
  await web.addInitScript(() => {
    localStorage.setItem('kelid.welcomed', 'true');
    localStorage.setItem('kelid.demo.accounts', JSON.stringify({ '09120000003': { name: 'مشاور نمونه', office: 'دفتر نمونه', city: 'تهران', password: '12345678' } }));
  });
  await web.goto('http://localhost:5277/');
  await web.locator('input[type=tel]').fill('09120000003');
  await web.locator('input[type=password]').fill('12345678');
  await web.locator('button[type=submit]').click();
  await expect(web.getByRole('region', { name: 'برنامه امروز' })).toBeVisible({ timeout: 10000 });
  await expect(web.locator('.wl.lg')).toHaveCount(0);
  await web.locator('a[href="/plans"]:visible').first().click();
  await expect(web.locator('.pl-terms')).toBeVisible({ timeout: 10000 });
}

test('the landing page and checkout follow the same admin catalog, including new terms and private codes', async ({ page, context, request }) => {
  await login(page, 'plans');
  const landing = await context.newPage();
  const web = await context.newPage();
  const errors: string[] = [];
  for (const p of [page, landing, web]) p.on('pageerror', (e) => errors.push(e.message));
  await landing.goto('http://localhost:5276/pricing');
  await landing.locator('label[for="p-month"]').click();
  await openTrialPlans(web);
  await page.bringToFront();
  const office = page.locator('.ad-pc').nth(1);
  await office.getByText('ویرایش').click();
  await page.getByRole('radio', { name: 'تاج' }).check();
  await page.getByRole('button', { name: 'ذخیره', exact: true }).click();
  await expect(office.locator('[data-plan-icon]')).toHaveAttribute('data-plan-icon', 'crown');
  await landing.bringToFront();
  await expect(landing.locator('.plan').nth(1).locator('[data-plan-icon]')).toHaveAttribute('data-plan-icon', 'crown');
  await page.bringToFront();
  for (const [tab, button, off] of [['تخفیف عمومی', 'تعریف تخفیف', '12'], ['کد تخفیف', 'ساخت کد', '25']] as const) {
    await page.getByRole('tab', { name: tab }).click();
    await office.getByRole('button', { name: button }).click();
    if (off === '25') await page.getByLabel('کد تخفیف خصوصی').fill('PANEL25');
    await page.getByLabel('درصد تخفیف').fill(off);
    await page.getByLabel('مدت اعتبار (روز)').fill('7');
    await page.getByRole('button', { name: 'ذخیره', exact: true }).click();
    await expect(office.locator('time')).toBeVisible();
  }
  await page.getByRole('tab', { name: 'پلن‌ها و مدت‌ها' }).click();
  await page.getByRole('button', { name: 'مدت تازه' }).click();
  await page.getByLabel('نام مدت').fill('سه‌ماهه');
  await page.getByLabel('ماه‌های پولی').fill('3');
  await page.getByLabel('روز هدیه').fill('7');
  await page.getByLabel('درصد تخفیف').fill('10');
  await page.getByRole('button', { name: 'ساختن مدت' }).click();
  await expect(page.locator('.ad-trow').last()).toContainText('۷ روز هدیه');
  await page.reload();
  await expect(office.locator('[data-plan-icon]')).toHaveAttribute('data-plan-icon', 'crown');
  const publicPlans = await request.get('/__demo/plans');
  expect(await publicPlans.text()).not.toMatch(/PANEL25|codeOff|hash|codes/);
  await landing.bringToFront();
  const card = landing.locator('.plan').nth(1);
  await expect(card.locator('[data-plan-icon]')).toHaveAttribute('data-plan-icon', 'crown');
  await expect(landing.locator('#p-month')).toBeChecked();
  const period = landing.locator('.period label').filter({ hasText: 'سه‌ماهه' });
  await expect(period).toContainText('۷ روز هدیه');
  await period.click();
  await expect(card.locator('.pnote:visible')).toContainText('۱۳٬۲۰۰٬۰۰۰ تومان برای ۳ ماه و ۷ روز');
  await web.bringToFront();
  await expect(web.locator('.pl-card').nth(1).locator('[data-plan-icon]')).toHaveAttribute('data-plan-icon', 'crown');
  await web.locator('.pl-term').filter({ hasText: 'سه‌ماهه' }).click();
  await web.locator('.pl-card').nth(1).click();
  await expect(web.locator('dd.pl-lines-total')).toContainText('۱۳٬۲۰۰٬۰۰۰');
  await web.getByLabel('کد تخفیف').fill('wrong');
  await web.getByRole('button', { name: 'اعمال کد' }).click();
  await expect(web.getByText('کد تخفیف برای این پلن معتبر نیست.')).toBeVisible();
  await web.getByLabel('کد تخفیف').fill('panel۲۵');
  await web.getByRole('button', { name: 'اعمال کد' }).click();
  await expect(web.locator('dd.pl-lines-total')).toContainText('۱۱٬۲۵۰٬۰۰۰');
  await web.getByRole('button', { name: 'برداشتن کد' }).click();
  await expect(web.locator('dd.pl-lines-total')).toContainText('۱۳٬۲۰۰٬۰۰۰');
  await web.getByLabel('کد تخفیف').fill('PANEL25');
  await web.getByRole('button', { name: 'اعمال کد' }).click();
  await expect(web.locator('dd.pl-lines-total')).toContainText('۱۱٬۲۵۰٬۰۰۰');
  for (const tick of await web.locator('.pl-tick').all()) await tick.click();
  await web.locator('.pl-paystep button').first().click();
  await expect(web.locator('.pl-result')).toContainText('۱۱٬۲۵۰٬۰۰۰ تومان پرداخت شد', { timeout: 10000 });
  expect(errors).toEqual([]);
});

test('a full discount code activates the subscription without a bank payment', async ({ page, context }) => {
  const errors: string[] = [];
  const web = await context.newPage();
  for (const p of [page, web]) p.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page, 'plans');
  const office = page.locator('.ad-pc').nth(1);
  await page.getByRole('tab', { name: 'کد تخفیف' }).click();
  await office.getByRole('button', { name: 'ساخت کد' }).click();
  await page.getByLabel('کد تخفیف خصوصی').fill('OFF100');
  const uses = page.getByLabel('تعداد استفاده هر شماره');
  await expect(uses).toHaveValue('1');
  await page.getByRole('switch', { name: 'استفاده نامحدود برای هر شماره' }).click();
  await expect(uses).toBeDisabled();
  await page.getByLabel('مدت اعتبار (روز)').fill('7');
  const percent = page.getByLabel('درصد تخفیف');
  const save = page.getByRole('button', { name: 'ذخیره', exact: true });
  for (const value of ['0', '101']) {
    await percent.fill(value);
    await save.click();
    await expect(page.getByRole('alert')).toContainText('بین ۱ و ۱۰۰');
  }
  await percent.fill('۱۰۰');
  await expect(percent).toHaveValue('100');
  await save.click();
  await expect(office).toContainText('۱۰۰٪ تخفیف');
  await expect(office).toContainText('هر شماره نامحدود');
  await web.bringToFront();
  await openTrialPlans(web);
  await web.locator('.pl-term').first().click();
  await web.locator('.pl-card').nth(1).click();
  await web.getByLabel('کد تخفیف').fill('off۱۰۰');
  await web.getByRole('button', { name: 'اعمال کد' }).click();
  await expect(web.locator('dd.pl-lines-total')).toContainText('بدون پرداخت');
  await expect(web.locator('.pl-tick').first()).toContainText('با کد تخفیف ۱۰۰٪');
  for (const tick of await web.locator('.pl-tick').all()) await tick.click();
  await web.locator('.pl-paystep button').first().click();
  await expect(web.locator('.pl-result')).toContainText('اشتراک فعال شد');
  await expect(web.locator('.pl-result')).toContainText('بدون پرداخت با کد تخفیف ۱۰۰٪');
  await expect(web.locator('.pl-result')).not.toContainText('کد پیگیری بانک');
  expect(errors).toEqual([]);
});

test('all-plan offers reach the site and checkout while the shared code stays private', async ({ page, context, request }) => {
  const web = await context.newPage();
  const landing = await context.newPage();
  const errors: string[] = [];
  for (const tab of [page, web, landing]) tab.on('pageerror', (e) => errors.push(e.message));
  await page.bringToFront();
  await login(page, 'plans');
  const banner = page.locator('.ad-global-offer');
  const save = page.getByRole('button', { name: 'ذخیره', exact: true });
  const office = page.locator('.ad-pc').nth(1);
  await page.getByRole('tab', { name: 'تخفیف عمومی' }).click();
  await office.getByRole('button', { name: 'تعریف تخفیف' }).click();
  await page.getByLabel('درصد تخفیف').fill('20');
  await page.getByLabel('مدت اعتبار (روز)').fill('14');
  await save.click();
  await expect(office.locator('time')).toBeVisible();
  await banner.getByRole('button', { name: 'تعریف تخفیف سراسری' }).click();
  await page.getByLabel('درصد تخفیف').fill('۱۵');
  await page.getByLabel('مدت اعتبار (روز)').fill('۵');
  await expect(page.getByRole('dialog')).toContainText('۱٬۷۰۰٬۰۰۰ تومان');
  await expect(page.getByRole('dialog')).toContainText('۴٬۰۰۰٬۰۰۰ تومان');
  await save.click();
  await expect(banner).toContainText('۱۵٪ تخفیف');
  await page.getByRole('tab', { name: 'کد تخفیف' }).click();
  await banner.getByRole('button', { name: 'ساخت کد مشترک' }).click();
  await page.getByLabel('کد تخفیف مشترک').fill('TOGETHER30');
  await expect(page.getByLabel('تعداد استفاده هر شماره')).toHaveValue('1');
  await page.getByLabel('تعداد استفاده هر شماره').fill('۳');
  await page.getByLabel('درصد تخفیف').fill('30');
  await page.getByLabel('مدت اعتبار (روز)').fill('7');
  await page.getByText('پیش‌نمایش قیمت‌ها با احتساب هدیه').click();
  await expect(page.getByRole('dialog')).toContainText('۳٬۵۰۰٬۰۰۰ تومان');
  await save.click();
  await expect(banner).toContainText('۳۰٪ تخفیف');
  await page.reload();
  await expect(banner).toContainText('۳۰٪ تخفیف');
  await expect(banner).toContainText('هر شماره ۳ بار');
  await expect(page.locator('body')).not.toContainText('TOGETHER30');
  const plans = await request.get('/__demo/plans');
  expect(await plans.text()).not.toMatch(/TOGETHER30|globalCode|codeDiscounts|hash|codes/);
  await landing.bringToFront();
  await landing.goto('http://localhost:5276/pricing');
  await landing.locator('label[for="p-month"]').click();
  await expect(landing.locator('.plan .pnote:visible')).toContainText(['۱٬۷۰۰٬۰۰۰', '۴٬۰۰۰٬۰۰۰', '۸٬۴۱۵٬۰۰۰']);
  await expect(landing.locator('body')).not.toContainText('TOGETHER30');
  await web.bringToFront();
  await openTrialPlans(web);
  await web.locator('.pl-term').first().click();
  await web.locator('.pl-card').nth(1).click();
  const total = web.locator('dd.pl-lines-total');
  await expect(total).toContainText('۴٬۰۰۰٬۰۰۰');
  await web.getByLabel('کد تخفیف').fill('together۳۰');
  await web.getByRole('button', { name: 'اعمال کد' }).click();
  await expect(total).toContainText('۳٬۵۰۰٬۰۰۰');
  await web.locator('.pl-card').first().click();
  await expect(total).toContainText('۱٬۴۰۰٬۰۰۰');
  await web.locator('.pl-card').last().click();
  await expect(total).toContainText('۶٬۹۳۰٬۰۰۰');
  await web.getByRole('button', { name: 'برداشتن کد' }).click();
  await expect(total).toContainText('۸٬۴۱۵٬۰۰۰');
  await page.bringToFront();
  await banner.getByRole('button', { name: 'غیرفعال کردن' }).click();
  await page.getByRole('button', { name: 'غیرفعال شود', exact: true }).click();
  await expect(banner.getByText('ساخت کد مشترک')).toBeVisible();
  await web.bringToFront();
  await web.getByLabel('کد تخفیف').fill('TOGETHER30');
  await web.getByRole('button', { name: 'اعمال کد' }).click();
  await expect(web.getByText('کد تخفیف برای این پلن معتبر نیست.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a shared coupon defaults to one completed purchase per phone across plans', async ({ page, context }) => {
  await login(page, 'plans');
  await page.getByRole('tab', { name: 'کد تخفیف' }).click();
  const banner = page.locator('.ad-global-offer');
  await banner.getByRole('button', { name: 'ساخت کد مشترک' }).click();
  await page.getByLabel('کد تخفیف مشترک').fill('FIRST100');
  await page.getByLabel('درصد تخفیف').fill('100');
  await page.getByLabel('مدت اعتبار (روز)').fill('7');
  const uses = page.getByLabel('تعداد استفاده هر شماره');
  const save = page.getByRole('button', { name: 'ذخیره', exact: true });
  await uses.fill('0');
  await save.click();
  await expect(page.getByRole('alert')).toContainText('حداقل ۱');
  await uses.fill('۱');
  await save.click();
  await expect(banner).toContainText('هر شماره ۱ بار');
  const web = await context.newPage();
  await openTrialPlans(web);
  await web.locator('.pl-term').first().click();
  await web.locator('.pl-card').nth(1).click();
  const apply = async () => {
    await web.getByLabel('کد تخفیف').fill('first۱۰۰');
    await web.getByRole('button', { name: 'اعمال کد' }).click();
  };
  await apply();
  await expect(web.locator('dd.pl-lines-total')).toContainText('بدون پرداخت');
  for (const tick of await web.locator('.pl-tick').all()) await tick.click();
  await web.locator('.pl-paystep button').first().click();
  await expect(web.locator('.pl-result')).toContainText('اشتراک فعال شد');
  await web.goto('http://localhost:5277/plans?change=1');
  await web.locator('.pl-card').last().click();
  await apply();
  await expect(web.getByText('تعداد مجاز استفاده از این کد برای شماره شما تمام شده است.')).toBeVisible();
  await page.bringToFront();
  await banner.getByRole('button', { name: 'ویرایش' }).click();
  await uses.fill('۲');
  await save.click();
  await expect(banner).toContainText('هر شماره ۲ بار');
  await web.bringToFront();
  await apply();
  await expect(web.locator('dd.pl-lines-total')).toContainText('بدون پرداخت');
});

test('admin two-factor field and validation remain visible with cosmetic filters', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto('/');
  await page.addStyleTag({ content: '.ad-code,.ad-note{display:none!important}' });
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.getByRole('button', { name: 'ورود با رمز موقت' })).toHaveCount(0);
  const otp = page.getByLabel('کد دومرحله‌ای', { exact: true });
  await expect(otp).toBeVisible();
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await page.getByLabel('شماره موبایل').fill('۰۹۱۲۰۰۰۰۰۰۰');
  await page.locator('input[autocomplete="current-password"]').fill('12345678');
  await page.getByRole('button', { name: 'ورود', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('شش‌رقمی');
  await expect(otp).toBeFocused();
  await signIn(page);
  await expect(page.locator('a.ad-orow').first()).toBeVisible();
});
