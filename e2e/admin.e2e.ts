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

test('admin confirms a term deletion, cancels with Escape and offers undo', async ({ page }) => {
  await login(page, 'plans');
  const remove = page.getByRole('button', { name: 'حذف مدت یک‌ماهه' });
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

test('fixed plan editor allows changing the free file limit while keeping pro tools disabled', async ({ page }) => {
  await login(page, 'plans');
  const free = page.locator('.ad-pc').filter({ hasText: 'بدون انقضا' });
  await free.getByText('ویرایش').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('قیمت ماهانه (تومان)')).toHaveCount(0);
  await dialog.getByLabel('سقف ثبت فایل').fill('۱۸');
  await expect(dialog.getByLabel('ثبت با صدا')).toHaveCount(0);
  await expect(dialog.getByLabel('ثبت با لینک دیوار و شیپور')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'ذخیره', exact: true }).click();
  await expect(free).toContainText('۱۸ ثبت فایل');
  await expect(free).toContainText('۴ پوشه');
});

test('fixed plan cards only expose editing and keep order and visibility when saved', async ({ page }) => {
  await login(page, 'plans');
  const cards = page.locator('.ad-pcs .ad-pc');
  const names = cards.locator('h3');
  await expect(cards.getByRole('heading', { name: 'تک‌نفره', exact: true })).toBeVisible();
  const before = await names.allTextContents();
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 812 });
    await expect(page.getByRole('button', { name: 'پلن تازه' })).toHaveCount(0);
    await expect(cards.getByRole('button')).toHaveCount(before.length);
    await expect(cards.getByRole('button', { name: 'ویرایش', exact: true })).toHaveCount(before.length);
    await expect(page.getByRole('button', { name: 'مدت تازه' })).toBeVisible();
  }
  await cards.filter({ has: page.getByRole('heading', { name: 'تک‌نفره', exact: true }) }).getByText('ویرایش').click();
  await page.getByLabel('نام پلن').fill('دفتر الماس');
  const picker = page.getByRole('group', { name: 'آیکون پلن' });
  await expect(picker.getByRole('radio')).toHaveCount(16);
  await expect(picker.locator('svg').first()).toHaveAttribute('data-plan-icon', 'gem');
  await picker.getByRole('radio', { name: 'تاج' }).check();
  await page.getByLabel('قیمت ماهانه (تومان)').fill('۳۴۵۶۷۸۹');
  await expect(page.getByLabel('برای فروش نشان داده شود')).toHaveCount(0);
  await page.getByRole('button', { name: 'ذخیره', exact: true }).click();
  await expect(names).toHaveText(before.map(name => name === 'تک‌نفره' ? 'دفتر الماس' : name));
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
  await web.getByRole('button', { name: 'ورود با رمز عبور', exact: true }).click();
  await web.locator('input[type=tel]').fill('09120000003');
  await web.locator('input[type=password]').fill('12345678');
  await web.locator('button[type=submit]').click();
  await expect(web.getByRole('region', { name: 'برنامه امروز' })).toBeVisible({ timeout: 10000 });
  await expect(web.locator('.wl.lg')).toHaveCount(0);
  await web.locator('a[href="/plans"]:visible').first().click();
  await expect(web.locator('.pl-audience')).toBeVisible({ timeout: 10000 });
}

async function chooseTier(web: Page, title: string, term = 'یک‌ماهه') {
  const audience = title.split(' ').at(-1)!;
  await web.locator('.pl-audience').getByRole('button').filter({ hasText: audience }).click();
  await web.getByRole('button', { name: 'انتخاب ' + title, exact: true }).click();
  await web.locator('.pl-term').filter({ hasText: term }).click();
  await web.getByRole('button', { name: 'ادامه و بررسی سفارش' }).click();
}

test('subscription cards align at desktop size and stack without clipping on a phone', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1728, height: 960 });
  await openTrialPlans(page);
  await page.locator('.pl-audience').getByRole('button', { name: 'دفتری' }).click();
  const plans = page.locator('.pl-grid');
  const buttons = plans.getByRole('button');
  await expect(buttons).toHaveCount(2);
  await page.evaluate(() => document.fonts.ready);
  const layout = () => plans.locator('article').evaluateAll(cards => cards.map(card => {
    const { x, top, width, bottom } = card.getBoundingClientRect();
    return { x, top, width, bottom, button: card.querySelector('button')!.getBoundingClientRect().top, fits: card.scrollWidth <= card.clientWidth };
  }));
  const [plus, pro] = await layout();
  expect(plus!.x).toBeGreaterThan(pro!.x);
  expect(plus!.button).toBeCloseTo(pro!.button, 0);
  expect(plus!.width).toBeLessThan(450);
  await page.setViewportSize({ width: 320, height: 720 });
  await expect.poll(async () => {
    const [first, second] = await layout();
    return first!.fits && second!.fits && second!.top > first!.bottom;
  }).toBe(true);
  await buttons.last().click();
  await expect(page.getByRole('heading', { name: 'مدت اشتراک' })).toBeVisible();
});

test('subscription cards fit in the initial desktop viewport and keep the same progress bar at checkout', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTrialPlans(page);
  const progress = page.locator('.pl-page > .stp');
  await expect(progress.getByRole('button', { name: 'برگشت', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'برگشت', exact: true })).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
  const grid = page.locator('.pl-grid');
  for (const name of ['شخصی', 'دفتری', 'سازمانی']) {
    await page.locator('.pl-audience').getByRole('button', { name }).click();
    await expect(grid).toBeInViewport({ ratio: 1 });
  }
  await expect(grid.locator('.pl-pro .pl-bill')).toContainText('یک‌ساله');
  const first = await progress.boundingBox();
  await grid.getByRole('button', { name: 'انتخاب پرو سازمانی' }).click();
  await expect(page.locator('.pl-config')).toBeVisible();
  await expect.poll(() => progress.boundingBox()).toEqual(first);
  await page.getByRole('button', { name: 'ادامه و بررسی سفارش' }).click();
  await expect(page.locator('.pl-review')).toBeVisible();
  await expect.poll(() => progress.boundingBox()).toEqual(first);
  await progress.getByRole('button', { name: /برگشت به مرحله ۱/ }).click();
  await expect(grid).toBeInViewport({ ratio: 1 });
  await expect.poll(() => progress.boundingBox()).toEqual(first);
  for (const [width, height] of [[1280, 720], [1366, 768], [1728, 960]] as const) {
    await page.setViewportSize({ width, height });
    // Let the dynamic viewport units settle before measuring the resized layout.
    await page.evaluate(() => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    await expect(grid).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  }
  await progress.getByRole('button', { name: 'برگشت', exact: true }).click();
  await expect(page.getByRole('region', { name: 'برنامه امروز' })).toBeVisible();
});

test('subscription steps in the admin panel start a manual purchase today but preserve explicit trial extensions', async ({ page }) => {
  await login(page, 'offices/o3');
  await page.getByRole('button', { name: 'تمدید یا تغییر پلن' }).click();
  const dialog = page.getByRole('dialog');
  const preview = dialog.locator('.ad-sum');
  await expect(preview).toContainText('بعد از پایان اعتبار فعلی');
  await dialog.getByRole('switch', { name: 'هنوز دوره آزمایشی است' }).click();
  await expect(preview).toContainText('دوره آزمایشی تمام می‌شود');
  await expect(preview).toContainText('از امروز');
  await dialog.getByLabel('دلیل', { exact: true }).fill('خرید آزمایشی برای بررسی تاریخ');
  await dialog.getByRole('button', { name: 'تمدید', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('۳۰ روز مانده', { exact: true })).toBeVisible();
});

test('subscription steps end the trial on payment and show only upgrades with no loss of features', async ({ page }) => {
  await openTrialPlans(page);
  await page.getByRole('button', { name: 'انتخاب پرو شخصی', exact: true }).click();
  await expect(page.locator('.pl-config')).toContainText('دوره آزمایشی تمام می‌شود');
  await page.getByRole('button', { name: 'ادامه و بررسی سفارش' }).click();
  await expect(page.locator('.pl-review')).toContainText('دوره آزمایشی تمام می‌شود');
  for (const tick of await page.locator('.pl-tick').all()) await tick.click();
  await page.locator('.pl-paystep button').first().click();
  await expect(page.locator('.pl-result')).toContainText('اشتراک فعال شد', { timeout: 10000 });
  const subscription = await page.evaluate(() => JSON.parse(localStorage.getItem('kelid.demo.billing')!).o09120000003);
  expect(subscription).toMatchObject({ plan: 'personalpro', trial: false });
  expect(Date.parse(subscription.expiresAt) - Date.parse(subscription.payments[0].paidAt)).toBe(30 * 86_400_000);
  await page.goto('http://localhost:5277/plans?change=1');
  await expect(page.locator('.pl-audience button')).toHaveText(['دفتری', 'سازمانی']);
  await expect(page.locator('.pl-card h2')).toHaveText(['پرو دفتری']);
  await page.getByRole('button', { name: 'سازمانی', exact: true }).click();
  await expect(page.locator('.pl-card h2')).toHaveText(['پرو سازمانی']);
});

test('subscription steps keep existing seats on upgrade and separate seat purchases from plan cards', async ({ page }) => {
  await openTrialPlans(page);
  await page.setViewportSize({ width: 375, height: 812 });
  const change = async (plan: string, seats: number) => {
    await page.evaluate(({ plan, seats }) => {
      const expiresAt = new Date(Date.now() + 10 * 86_400_000).toISOString();
      localStorage.setItem('kelid.demo.billing', JSON.stringify({ o09120000003: { plan, seats, expiresAt, trial: false, payments: [] } }));
    }, { plan, seats });
    await page.goto('http://localhost:5277/plans?change=1');
    await expect(page.getByRole('heading', { name: 'ارتقای اشتراک' })).toBeVisible();
  };
  await change('orgplus', 12);
  await expect(page.locator('.pl-min')).toContainText('قیمت برای ۱۲ نفر');
  await expect(page.locator('.pl-card h2')).toHaveText(['پرو سازمانی']);
  await expect(page.locator('.pl-audience')).toHaveCount(0);
  await page.getByRole('button', { name: 'انتخاب پرو سازمانی' }).click();
  await expect(page.locator('.pl-stepper .num')).toHaveText('۱۲');
  await expect(page.getByRole('button', { name: 'یک نفر کمتر' })).toBeDisabled();
  await change('pro', 12);
  await expect(page.getByText('در حال حاضر پلن بالاتری برای ارتقا وجود ندارد.')).toBeVisible();
  await expect(page.locator('.pl-card')).toHaveCount(0);
  await page.getByRole('button', { name: 'افزایش نفرات', exact: true }).click();
  await expect(page.locator('.pl-stepper .num')).toHaveText('۱۳');
  await page.goto('http://localhost:5277/plans');
  await expect(page.locator('.ms-acts').getByRole('link', { name: 'ارتقا' })).toHaveCount(0);
  await page.locator('.ms-acts').getByRole('button', { name: 'افزایش نفرات' }).click();
  await expect(page.locator('.pl-stepper .num')).toHaveText('۱۳');
  await page.goBack();
  await expect(page.locator('.ms-acts')).toBeVisible();
  await change('pro', 50);
  await expect(page.getByText('در حال حاضر پلن بالاتری برای ارتقا وجود ندارد.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'افزایش نفرات', exact: true })).toHaveCount(0);
});

test('subscription steps reflect the audience, real seat minimum, full extras and admin file limit', async ({ page, context }) => {
  await login(page, 'plans');
  await page.locator('.ad-pc').filter({ hasText: 'پلاس سازمانی' }).getByText('ویرایش').click();
  await page.getByLabel('تعداد نفرات').fill('7');
  await page.getByRole('button', { name: 'ذخیره', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('حداقل خرید سازمانی ۸ نفر');
  await page.getByLabel('تعداد نفرات').fill('8');
  await page.getByLabel('سقف ثبت فایل').fill('201');
  await page.getByRole('button', { name: 'ذخیره', exact: true }).click();
  const web = await context.newPage();
  await openTrialPlans(web);
  await web.goto('http://localhost:5277/settings');
  await web.getByRole('link', { name: 'ارتقای اشتراک', exact: true }).first().click();
  await web.locator('.pl-audience button').first().click();
  await expect(web.locator('.pl-card')).toHaveCount(2);
  await expect(web.locator('.pl-free')).toHaveCount(0);
  const plusCard = web.locator('.pl-card').filter({ hasText: 'پلاس شخصی' });
  await expect(plusCard.locator('.pl-big')).toContainText('۲۵۰٬۰۰۰');
  await expect(plusCard.locator('.pl-bill')).toContainText('۲٬۰۰۰٬۰۰۰');
  await expect(web.locator('.pl-grid')).not.toContainText('۱۶۶٬۶۶۷');
  await chooseTier(web, 'پلاس شخصی', 'یک‌ساله');
  await expect(web.locator('dd.pl-lines-total')).toContainText('۲٬۰۰۰٬۰۰۰');
  await web.goBack();
  await web.goBack();
  await web.setViewportSize({ width: 375, height: 812 });
  await web.locator('.pl-audience button').last().click();
  await expect(web.locator('.pl-card')).toHaveCount(2);
  await expect(web.locator('.pl-grid')).toContainText('۲۰۱ ثبت فایل');
  await web.getByRole('button', { name: 'انتخاب پلاس سازمانی' }).click();
  await expect(web.locator('.pl-stepper .num')).toHaveText('۸');
  await expect(web.getByRole('button', { name: 'یک نفر کمتر' })).toBeDisabled();
  await web.getByRole('button', { name: 'یک نفر بیشتر' }).click();
  for (const [term, total] of [['یک‌ماهه', '۱٬۵۷۵٬۰۰۰'], ['شش‌ماهه', '۸٬۶۱۰٬۰۰۰'], ['یک‌ساله', '۱۶٬۱۰۰٬۰۰۰']] as const) {
    await web.locator('.pl-term').filter({ hasText: term }).click();
    await expect(web.locator('.pl-total')).toContainText(total);
  }
  await web.getByRole('button', { name: 'ادامه و بررسی سفارش' }).click();
  await expect(web.locator('.pl-lines')).toContainText('۱ نفر اضافه (بدون تخفیف)');
  await expect(web.locator('.pl-lines')).toContainText('۲٬۱۰۰٬۰۰۰');
  await expect(web.locator('dd.pl-lines-total')).toContainText('۱۶٬۱۰۰٬۰۰۰');
  await web.locator('.pl-retry').click();
  await expect(web.locator('.pl-stepper .num')).toHaveText('۹');

  await web.getByRole('button', { name: 'ادامه و بررسی سفارش' }).click();
  await expect(web.locator('dd.pl-lines-total')).toBeVisible();
  await web.reload();
  await web.locator('.pl-audience button').first().click();
  await web.getByRole('button', { name: 'انتخاب پلاس شخصی' }).click();
  await expect(web.locator('.pl-terms')).toBeVisible();
  await web.goBack();
  await expect(web.locator('.pl-audience')).toBeVisible();
  await expect(web.locator('dd.pl-lines-total')).toHaveCount(0);
});

test('checkout follows admin changes to terms and private codes while the landing page stays price-free', async ({ page, context, request }) => {
  await login(page, 'plans');
  const landing = await context.newPage();
  const web = await context.newPage();
  const errors: string[] = [];
  for (const p of [page, landing, web]) p.on('pageerror', (e) => errors.push(e.message));
  await landing.goto('http://localhost:5276/');
  await expect(landing.locator('#trial')).toContainText('۱۴ روز رایگان');
  await openTrialPlans(web);
  await page.bringToFront();
  const office = page.locator('.ad-pc').filter({ hasText: 'پلاس دفتری' });
  await office.getByText('ویرایش').click();
  await page.getByRole('radio', { name: 'تاج' }).check();
  await page.getByRole('button', { name: 'ذخیره', exact: true }).click();
  await expect(office.locator('[data-plan-icon]')).toHaveAttribute('data-plan-icon', 'crown');
  for (const [tab, button, off] of [['تخفیف عمومی', 'تعریف تخفیف', '12'], ['کد تخفیف', 'ساخت کد', '25']] as const) {
    await page.getByRole('tab', { name: tab }).click();
    await office.getByRole('button', { name: button }).click();
    if (off === '25') await page.getByLabel('کد تخفیف خصوصی').fill('PANEL25');
    await page.getByLabel('درصد تخفیف').fill(off);
    await page.getByLabel('مدت اعتبار (روز)').fill('7');
    const uses = page.getByLabel('سقف خرید موفق هر حساب');
    const save = page.getByRole('button', { name: 'ذخیره', exact: true });
    if (off === '25') {
      await expect(uses).toHaveValue('1');
      await uses.fill('۰');
      await save.click();
      await expect(page.getByRole('alert')).toContainText('حداقل ۱');
      await uses.fill('۲');
    } else {
      await expect(uses).toHaveCount(0);
    }
    await save.click();
    await expect(office.locator('time')).toBeVisible();
    if (off === '25') {
      await expect(office).toContainText('هر حساب ۲ بار');
      await office.getByRole('button', { name: 'ویرایش' }).click();
      await expect(uses).toHaveValue('2');
      await uses.fill('۱');
      await save.click();
      await expect(office).toContainText('هر حساب ۱ بار');
    }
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
  await expect(landing.locator('body')).not.toContainText(/تومان|سه‌ماهه|PANEL25/);
  await expect(landing.locator('[data-plan-icon]')).toHaveCount(0);
  await web.bringToFront();
  await web.locator('.pl-audience button').nth(1).click();
  await expect(web.locator('.pl-card').first().locator('[data-plan-icon]')).toHaveAttribute('data-plan-icon', 'crown');
  await chooseTier(web, 'پلاس دفتری', 'سه‌ماهه');
  await expect(web.locator('dd.pl-lines-total')).toContainText('۲٬۶۴۰٬۰۰۰');
  await web.getByLabel('کد تخفیف').fill('wrong');
  await web.getByRole('button', { name: 'اعمال کد' }).click();
  await expect(web.getByText('کد تخفیف برای این پلن معتبر نیست.')).toBeVisible();
  await web.getByLabel('کد تخفیف').fill('panel۲۵');
  await web.getByRole('button', { name: 'اعمال کد' }).click();
  await expect(web.locator('dd.pl-lines-total')).toContainText('۲٬۲۵۰٬۰۰۰');
  await web.getByRole('button', { name: 'برداشتن کد' }).click();
  await expect(web.locator('dd.pl-lines-total')).toContainText('۲٬۶۴۰٬۰۰۰');
  await web.getByLabel('کد تخفیف').fill('PANEL25');
  await web.getByRole('button', { name: 'اعمال کد' }).click();
  await expect(web.locator('dd.pl-lines-total')).toContainText('۲٬۲۵۰٬۰۰۰');
  for (const tick of await web.locator('.pl-tick').all()) await tick.click();
  await web.locator('.pl-paystep button').first().click();
  await expect(web.locator('.pl-result')).toContainText('۲٬۲۵۰٬۰۰۰ تومان پرداخت شد', { timeout: 10000 });
  expect(errors).toEqual([]);
});

test('a full discount code activates the subscription without a bank payment', async ({ page, context }) => {
  const errors: string[] = [];
  const web = await context.newPage();
  for (const p of [page, web]) p.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page, 'plans');
  const office = page.locator('.ad-pc').filter({ hasText: 'پلاس سازمانی' });
  await page.getByRole('tab', { name: 'کد تخفیف' }).click();
  await office.getByRole('button', { name: 'ساخت کد' }).click();
  await page.getByLabel('کد تخفیف خصوصی').fill('OFF100');
  const uses = page.getByLabel('سقف خرید موفق هر حساب');
  await expect(uses).toHaveValue('1');
  await page.getByRole('switch', { name: 'استفاده نامحدود برای هر حساب' }).click();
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
  await expect(page.getByRole('dialog')).toContainText('هزینه نفرات اضافه با نرخ کامل محاسبه می‌شود.');
  await save.click();
  await expect(office).toContainText('۱۰۰٪ تخفیف');
  await expect(office).toContainText('هر حساب نامحدود');
  await web.bringToFront();
  await openTrialPlans(web);
  await chooseTier(web, 'پلاس سازمانی');
  await web.getByLabel('کد تخفیف').fill('off۱۰۰');
  await web.getByRole('button', { name: 'اعمال کد' }).click();
  await expect(web.locator('dd.pl-lines-total')).toContainText('بدون پرداخت');
  await web.locator('.pl-retry').click();
  const plus = web.locator('.pl-config');
  await plus.getByRole('button', { name: 'یک نفر بیشتر' }).click();
  await plus.getByRole('button', { name: 'ادامه و بررسی سفارش' }).click();
  await expect(web.locator('dd.pl-lines-total')).toContainText('۱۷۵٬۰۰۰');
  await expect(web.locator('.pl-minus-line')).toContainText('۱٬۴۰۰٬۰۰۰');
  await expect(web.locator('.pl-tick').first()).toContainText('۱۷۵٬۰۰۰ تومان');
  await web.locator('.pl-retry').click();
  await plus.getByRole('button', { name: 'یک نفر کمتر' }).click();
  await plus.getByRole('button', { name: 'ادامه و بررسی سفارش' }).click();
  await expect(web.locator('.pl-tick').first()).toContainText('با کد تخفیف ۱۰۰٪');
  for (const tick of await web.locator('.pl-tick').all()) await tick.click();
  await web.locator('.pl-paystep button').first().click();
  await expect(web.locator('.pl-result')).toContainText('اشتراک فعال شد');
  await expect(web.locator('.pl-result')).toContainText('بدون پرداخت با کد تخفیف ۱۰۰٪');
  await expect(web.locator('.pl-result')).not.toContainText('کد پیگیری بانک');
  expect(errors).toEqual([]);
});

test('all-plan offers reach checkout while prices and the shared code stay off the landing page', async ({ page, context, request }) => {
  const web = await context.newPage();
  const landing = await context.newPage();
  const errors: string[] = [];
  for (const tab of [page, web, landing]) tab.on('pageerror', (e) => errors.push(e.message));
  await page.bringToFront();
  await login(page, 'plans');
  const banner = page.locator('.ad-global-offer');
  const save = page.getByRole('button', { name: 'ذخیره', exact: true });
  const office = page.locator('.ad-pc').filter({ hasText: 'پلاس دفتری' });
  await page.getByRole('tab', { name: 'تخفیف عمومی' }).click();
  await office.getByRole('button', { name: 'تعریف تخفیف' }).click();
  await page.getByLabel('درصد تخفیف').fill('20');
  await page.getByLabel('مدت اعتبار (روز)').fill('14');
  await save.click();
  await expect(office.locator('time')).toBeVisible();
  await banner.getByRole('button', { name: 'تعریف تخفیف سراسری' }).click();
  await page.getByLabel('درصد تخفیف').fill('۱۵');
  await page.getByLabel('مدت اعتبار (روز)').fill('۵');
  await expect(page.getByRole('dialog')).toContainText('۴٬۲۵۰٬۰۰۰ تومان');
  await expect(page.getByRole('dialog')).toContainText('۸۰۰٬۰۰۰ تومان');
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
  await expect(page.getByRole('dialog')).toContainText('۷۰۰٬۰۰۰ تومان');
  await save.click();
  await expect(banner).toContainText('۳۰٪ تخفیف');
  await page.reload();
  await expect(banner).toContainText('۳۰٪ تخفیف');
  await expect(banner).toContainText('هر شماره ۳ بار');
  await expect(page.locator('body')).not.toContainText('TOGETHER30');
  const plans = await request.get('/__demo/plans');
  expect(await plans.text()).not.toMatch(/TOGETHER30|globalCode|codeDiscounts|hash|codes/);
  await landing.bringToFront();
  await landing.goto('http://localhost:5276/');
  await expect(landing.locator('#trial')).toContainText('۱۴ روز رایگان');
  await expect(landing.locator('body')).not.toContainText(/تومان|TOGETHER30/);
  await web.bringToFront();
  await openTrialPlans(web);
  await chooseTier(web, 'پلاس دفتری');
  const total = web.locator('dd.pl-lines-total');
  await expect(total).toContainText('۸۰۰٬۰۰۰');
  await web.getByLabel('کد تخفیف').fill('together۳۰');
  await web.getByRole('button', { name: 'اعمال کد' }).click();
  await expect(total).toContainText('۷۰۰٬۰۰۰');
  await web.goBack();
  await web.goBack();
  await chooseTier(web, 'پرو دفتری');
  await expect(total).toContainText('۳٬۵۰۰٬۰۰۰');
  await web.getByRole('button', { name: 'برداشتن کد' }).click();
  await expect(total).toContainText('۴٬۲۵۰٬۰۰۰');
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
  await chooseTier(web, 'پلاس شخصی');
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
  await chooseTier(web, 'پرو شخصی');
  await apply();
  await expect(web.getByText('سقف خرید با این کد تخفیف تکمیل شده است.')).toBeVisible();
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

test('mobile admin only reserves bottom navigation for multiple accessible sections', async ({ page }) => {
  await page.setViewportSize({ width: 365, height: 812 });
  await login(page);
  const tabs = page.locator('.ad-tabs');
  await expect(tabs).toBeVisible();
  const setRoles = async (roles: string[]) => {
    await page.evaluate((roles) => {
      const key = 'kelid.admin.session';
      const session = JSON.parse(localStorage.getItem(key)!);
      session.admin = { ...session.admin, canInvite: false, roles };
      localStorage.setItem(key, JSON.stringify(session));
    }, roles);
    await page.reload();
    await expect(page.locator('.ad-top .ad-me')).toBeVisible();
  };
  await setRoles(['offices']);
  await expect(tabs).toHaveCount(0);
  await expect(page.locator('.ad-shell > .main')).toHaveCSS('min-height', '812px');
  await page.setViewportSize({ width: 1024, height: 812 });
  await expect(page.locator('.ad-nav .nav')).toHaveCount(1);
  await expect(page.locator('.ad-nav')).toBeVisible();
  await page.setViewportSize({ width: 365, height: 812 });
  await setRoles(['offices', 'payments']);
  await expect(tabs).toBeVisible();
  await expect(tabs.locator('.tab')).toHaveCount(2);
});

test('admin tabs stay flush with the bottom while scrolling and resizing the phone viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 720 });
  await login(page);
  const tabs = page.locator('.ad-tabs');
  await expect(tabs).toBeVisible();
  await expect(page.locator('.ad-shell .ad-top')).toBeVisible();
  await page.addStyleTag({ content: '.ad-sheet-ov, .ad-sheet { animation-delay: -45ms !important; animation-play-state: paused !important }' });
  await page.getByRole('button', { name: 'وضعیت، همه' }).click();
  await expect(page.locator('.ad-sheet-ov')).toHaveCSS('opacity', '1');
  await expect(tabs).toHaveCSS('visibility', 'hidden');
  await page.getByRole('option', { name: /فعال/ }).click();
  await expect(tabs).toBeVisible();
  for (const height of [720, 390, 720]) {
    await page.setViewportSize({ width: 375, height });
    for (const y of [200, 10000, 0]) {
      await page.evaluate((n) => scrollTo({ top: n, behavior: 'instant' }), y);
      await expect.poll(() => tabs.evaluate((el) => Math.abs(innerHeight - el.getBoundingClientRect().bottom))).toBeLessThan(2);
    }
  }
});
