import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_CATALOG, forSale, TRIAL_DAYS } from '../packages/core/src/plans';

test('forgotten password can be replaced after SMS verification and used to sign in again', async ({ page }) => {
  // فقط حساب نمونه در حافظه مرورگر همین تست، بدون تماس با سرویس پیامک.
  await page.addInitScript(() => {
    localStorage.setItem('kelid.welcomed', 'true');
    if (!localStorage.getItem('kelid.demo.accounts')) {
      localStorage.setItem(
        'kelid.demo.accounts',
        JSON.stringify({ '09120000003': { name: 'مشاور نمونه', office: 'دفتر نمونه', city: 'تهران', password: 'test-old-1' } }),
      );
    }
  });
  await page.goto('http://localhost:5277/');
  const phone = page.locator('input[type=tel]');
  const password = page.locator('input[type=password]');
  const submit = page.locator('button[type=submit]');
  await page.getByRole('button', { name: 'ورود با رمز عبور', exact: true }).click();
  await phone.fill('09120000003');
  const forgot = page.getByRole('button', { name: 'فراموشی رمز عبور' });
  const login = await submit.boundingBox();
  expect((await forgot.boundingBox())!.y).toBeGreaterThanOrEqual(login!.y + login!.height - 1);
  await forgot.click();
  await expect(phone).toHaveValue('0912 000 0003');
  await page.getByRole('button', { name: 'دریافت کد', exact: true }).click();
  await expect(page.getByLabel('کد شش‌رقمی')).toBeVisible();
  await expect(page.getByText(/نسخه آزمایشی|پیامک واقعی فرستاده نمی‌شود|۱۲۳۴۵۶|123456/)).toHaveCount(0);
  await page.getByLabel('کد شش‌رقمی').fill('۱۲۳۴۵۶');
  await expect(page.getByRole('heading', { name: 'رمز تازه بگذارید' })).toBeVisible();
  await page.getByLabel('رمز تازه', { exact: true }).fill('test-new-2');
  const confirmation = page.getByLabel('تکرار رمز عبور', { exact: true });
  await confirmation.fill('different');
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText('رمز عبور و تکرارش یکسان نیستند.');
  await expect(confirmation).toBeFocused();
  await confirmation.fill('test-new-2');
  await page.getByRole('button', { name: 'ذخیره و ورود' }).click();
  const today = page.getByRole('region', { name: 'برنامه امروز' });
  await expect(today).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.wl.lg')).toHaveCount(0);
  await page.locator('a[href="/settings"]:visible').first().click();
  await page.getByRole('button', { name: 'تغییر رمز', exact: true }).click();
  const change = page.locator('.acc-pwform');
  const save = change.getByRole('button', { name: 'ذخیره رمز' });
  await change.getByLabel('رمز عبور جدید', { exact: true }).fill('test-final-3');
  const repeat = change.getByLabel('تکرار رمز عبور جدید');
  await repeat.fill('mistyped');
  await save.click();
  await expect(change.getByRole('alert')).toHaveText('رمز عبور فعلی را وارد کنید.');
  await change.getByLabel('رمز عبور فعلی').fill('test-new-2');
  await save.click();
  await expect(change.getByRole('alert')).toHaveText('رمز عبور و تکرارش یکسان نیستند.');
  await expect(repeat).toBeFocused();
  await repeat.fill('test-final-3');
  await save.click();
  await expect(change).toHaveCount(0);
  await page.getByRole('button', { name: 'خروج از حساب', exact: true }).click();
  await page.getByRole('button', { name: 'بله، خارج شو' }).click();
  await page.getByRole('button', { name: 'ورود با رمز عبور', exact: true }).click();
  await phone.fill('09120000003');
  await password.fill('test-old-1');
  await submit.click();
  await expect(page.getByText('شماره یا رمز عبور درست نیست.')).toBeVisible();
  await password.fill('test-final-3');
  await submit.click();
  await expect(today).toBeVisible({ timeout: 10_000 });
});

async function chooseCity(page: Page) {
  await page.getByRole('button', { name: /^استان:/ }).click();
  await page.getByRole('option', { name: /بوشهر/ }).click();
  await page.getByPlaceholder(/^نام شهر/).click();
  await page.getByRole('option', { name: 'بوشهر', exact: true }).click();
}

test('phone signup accepts an approved WebOTP even if it arrives before the SMS response', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'OTPCredential', { value: class {} });
    Object.defineProperty(navigator.credentials, 'get', {
      value: async ({ otp, signal }: { otp: { transport: string[] }; signal: AbortSignal }) => {
        if (otp.transport[0] !== 'sms' || signal.aborted || document.querySelector('input[name="otp"]')) throw new Error();
        return { code: '123456' };
      },
    });
  });
  await page.goto('http://localhost:5277/');
  await page.getByRole('button', { name: 'ثبت‌نام دفتر تازه' }).click();
  await page.locator('input[type=tel]').fill('09120000029');
  await page.getByLabel('رمز عبور', { exact: true }).fill('sample-test-29');
  await page.getByLabel('تکرار رمز عبور', { exact: true }).fill('sample-test-29');
  await page.getByRole('button', { name: 'ادامه', exact: true }).click();
  await expect(page.getByLabel('نام شما')).toBeVisible();
});

test('the send tap focuses an editable OTP field and a fast keyboard suggestion survives the response', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('http://localhost:5277/');
  await expect(page.locator('input[type=password]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'ورود با رمز عبور' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'قبلی' })).toHaveCount(0);
  await page.locator('input[type=tel]').fill('09120000029');
  // At the end of the submit event, before the demo server has replied, simulate
  // one keyboard replacement using Arabic digits rather than six keystrokes.
  await page.evaluate(() => {
    window.addEventListener('submit', () => {
      const field = document.activeElement;
      if (!(field instanceof HTMLInputElement) || field.autocomplete !== 'one-time-code' ||
          field.inputMode !== 'numeric' || field.readOnly || field.disabled || getComputedStyle(field).opacity !== '1') return;
      field.setRangeText('١٢٣٤٥٦', 0, 0, 'end');
      field.dispatchEvent(new InputEvent('input', { inputType: 'insertReplacementText', bubbles: true }));
      document.documentElement.dataset.earlyCode = field.value;
    }, { once: true });
  });
  await page.getByRole('button', { name: 'دریافت کد', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-early-code', '123456');
  await expect(page.getByRole('heading', { name: 'این شماره هنوز در بوملک حساب ندارد' })).toBeVisible();
});

test('mobile paste reads only on tap, ignores ambiguous codes and accepts a repeated SMS code', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => {
    let reads = 0;
    Object.defineProperty(navigator.clipboard, 'readText', {
      value: async () => ++reads === 1 ? '۱۲۳۴۵۶ ۶۵۴۳۲۱' : 'کد ورود بوملک ۱۲۳۴۵۶\n@app.boomelk.ir #123456',
    });
  });
  await page.goto('http://localhost:5277/');
  await page.locator('input[type=tel]').fill('09120000029');
  await page.getByRole('button', { name: 'دریافت کد', exact: true }).click();
  const paste = page.getByRole('button', { name: 'چسباندن کد' });
  await expect(paste).toBeInViewport();
  await paste.click();
  await expect(page.getByRole('alert')).toContainText('کد شش‌رقمی را کپی کنید');
  await expect(page.getByLabel('کد شش‌رقمی')).toHaveValue('');
  await paste.click();
  await expect(page.getByRole('heading', { name: 'این شماره هنوز در بوملک حساب ندارد' })).toBeVisible();
});

test('leaving the SMS form or entering a digit cancels WebOTP and a pasted message still works', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'OTPCredential', { value: class {} });
    Object.defineProperty(navigator.credentials, 'get', {
      value: ({ signal }: { signal: AbortSignal }) => new Promise((resolve) => {
        signal.addEventListener('abort', () => {
          const data = document.documentElement.dataset;
          data.aborts = String(Number(data.aborts ?? 0) + 1);
          resolve({ code: '123456' });
        });
      }),
    });
  });
  await page.goto('http://localhost:5277/');
  await page.locator('input[type=tel]').fill('09120000029');
  const send = page.getByRole('button', { name: 'دریافت کد', exact: true });
  await send.click();
  const input = page.getByLabel('کد شش‌رقمی');
  await expect(input).toHaveAttribute('autocomplete', 'one-time-code');
  await expect(input).toBeFocused();
  await page.getByRole('button', { name: 'تغییر شماره' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-aborts', '1');
  await send.click();
  await input.fill('۲');
  await expect(page.locator('html')).toHaveAttribute('data-aborts', '2');
  await expect(input).toHaveValue('2');
  await input.evaluate((el) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', 'کد ورود بوملک ۱۲۳۴۵۶\nلغو ۱۱');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  });
  await expect(page.getByRole('heading', { name: 'این شماره هنوز در بوملک حساب ندارد' })).toBeVisible();
});

test('signup checks both passwords before requesting a code and only then asks about the office', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto('http://localhost:5277/');
  await page.getByRole('button', { name: 'ثبت‌نام دفتر تازه' }).click();
  const phone = page.locator('input[type=tel]');
  const password = page.getByLabel('رمز عبور', { exact: true });
  const confirmation = page.getByLabel('تکرار رمز عبور', { exact: true });
  const submit = page.locator('button[type=submit]');
  const code = page.getByLabel('کد شش‌رقمی');
  await phone.fill('۹۱۲۰۰۰۰۰۲۸');
  await expect(phone).toHaveValue('0912 000 0028');
  await password.fill('short');
  await submit.click();
  await expect(password).toBeFocused();
  await password.fill('sample-test-28');
  await confirmation.fill('sample-test-29');
  await submit.click();
  await expect(confirmation).toBeFocused();
  await expect(code).toHaveCount(0);
  await confirmation.fill('sample-test-28');
  await page.getByRole('button', { name: 'ادامه', exact: true }).click();
  await expect(code).toBeVisible();
  await expect(page.getByLabel('نام دفتر')).toHaveCount(0);
  await code.fill('۱۲۳۴۵۶');
  await expect(page.getByLabel('نام شما')).toBeVisible();
  await page.getByRole('button', { name: 'قبلی', exact: true }).click();
  await expect(password).toHaveCount(0);
  await expect(page.getByText('شماره تأیید شده است.')).toBeVisible();
  await submit.click();
  await page.getByLabel('نام شما').fill('سارا رضایی');
  await page.getByLabel('نام دفتر').fill('دفتر نمونه');
  await chooseCity(page);
  await submit.click();
  const start = page.getByRole('button', { name: 'شروع رایگان', exact: true });
  const prices = page.getByRole('list', { name: 'قیمت پلن‌ها بعد از دوره رایگان' });
  await expect(page.getByRole('heading', { name: '۱۴ روز مهمان بوملک باش!' })).toBeVisible();
  await expect(start).toBeInViewport();
  await expect(page.getByText('تومان در ماه')).toHaveCount(0);
  await expect(password).toHaveCount(0);
  await page.getByRole('button', { name: 'مشاهده پلن‌ها و قیمت‌ها' }).click();
  await expect(prices.getByRole('listitem').first()).toContainText('تا ۱۵ فایل');
  await expect(prices.getByRole('listitem').nth(1)).toContainText('تومان در ماه');
  await expect(page.getByRole('radio')).toHaveCount(0);
  await expect(start).toBeInViewport();
  await page.getByRole('button', { name: 'قبلی', exact: true }).click();
  await expect(prices).toHaveCount(0);
  await start.click();
  const welcome = page.getByRole('main', { name: 'سارا جان، به بوملک خوش اومدی!' });
  await expect(welcome.getByText('«دفتر نمونه» آماده‌ست.')).toBeVisible();
  await expect(welcome.getByRole('button', { name: 'خودکار', pressed: true })).toBeInViewport();
  await expect(welcome.getByRole('button', { name: 'معمولی', pressed: true })).toBeInViewport();
  const enter = welcome.getByRole('button', { name: 'ورود به بوملک' });
  await expect(enter).toBeInViewport();
  await enter.click();
  await expect(page.getByRole('link', { name: 'ثبت اولین فایل' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'آشنایی سریع با امکانات' })).toHaveCount(0);
  await expect(page).toHaveURL('http://localhost:5277/');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  const office = await page.evaluate(() => JSON.parse(localStorage.getItem('kelid.demo.billing') ?? '{}').o09120000028);
  expect(office).toMatchObject({ trial: true, plan: 'office', payments: [] });
  expect(Math.ceil((Date.parse(office.expiresAt) - Date.now()) / 86_400_000)).toBe(14);
  await page.reload();
  await expect(page.getByRole('link', { name: 'ثبت اولین فایل' })).toBeVisible();
  await expect(welcome).toHaveCount(0);
});

async function signupOffice(page: Page, phone = '09120000029', office = 'املاک نمونه') {
  await page.getByRole('button', { name: 'ثبت‌نام دفتر تازه' }).click();
  await page.locator('input[type=tel]').fill(phone);
  await page.getByLabel('رمز عبور', { exact: true }).fill('sample-test-29');
  await page.getByLabel('تکرار رمز عبور', { exact: true }).fill('sample-test-29');
  await page.getByRole('button', { name: 'ادامه', exact: true }).click();
  await page.getByLabel('کد شش‌رقمی').fill('123456');
  await page.getByLabel('نام شما').fill('خانم رضایی');
  await page.getByLabel('نام دفتر').fill(office);
  await chooseCity(page);
  await page.locator('button[type=submit]').click();
  await page.getByRole('button', { name: 'شروع رایگان', exact: true }).click();
}

test('phone menu keeps the support badge on its icon and hides it when read', async ({ page }) => {
  await page.goto('http://localhost:5277/');
  await signupOffice(page);
  await page.getByRole('button', { name: 'ورود به بوملک' }).click();
  await page.setViewportSize({ width: 320, height: 650 });
  await page.locator('.mtab').getByRole('link', { name: 'بخش‌ها' }).click();
  const menu = page.getByRole('navigation', { name: 'بخش‌ها' });
  const support = menu.getByRole('link', { name: /پشتیبانی/ });
  const badge = support.locator('.mn-ic .mn-unread');
  await expect(badge).toHaveText('۱');
  await expect(menu.getByRole('link', { name: 'پوشه‌ها' }).locator('.mn-ic > svg')).toBeVisible();
  const refresh = (count: number) => page.evaluate(n => {
    const tickets = Array.from({ length: n }, (_, i) => ({ ticket: { id: String(i), unread: true }, messages: [] }));
    localStorage.setItem('kelid.demo.tickets', JSON.stringify(tickets));
    window.dispatchEvent(new Event('online'));
  }, count);
  await refresh(101);
  await expect(badge).toHaveText('۹۹+');
  await expect(support).toHaveAccessibleName('پشتیبانی، ۱۰۱ پاسخ تازه');
  await refresh(0);
  await expect(badge).toHaveCount(0);
  await expect(support).toHaveAccessibleName('پشتیبانی');
});

test('folder tab waits for sync when a second window only has temporary storage', async ({ page }) => {
  await page.goto('http://localhost:5277/');
  await signupOffice(page);
  await page.getByRole('button', { name: 'ورود به بوملک' }).click();
  await expect(page.getByText('همگام با دفتر', { exact: true })).toBeVisible();

  // The first window holds OPFS. The second needs the acknowledged change after a refresh.
  const second = await page.context().newPage();
  await second.goto('http://localhost:5277/files?tab=folders');
  await expect(second.getByText('همگام با دفتر', { exact: true })).toBeVisible();
  await second.getByRole('button', { name: 'پوشه جدید' }).click();
  await second.getByLabel('نام پوشه').fill('فروش فوری');
  await second.getByRole('button', { name: 'آبی', exact: true }).click();
  await second.getByRole('button', { name: 'ذخیره پوشه' }).click();
  await expect(second.locator('dialog.folders')).toHaveCount(0);
  await expect(second.getByText('پوشه ساخته شد', { exact: true })).toBeVisible();
  await second.getByRole('button', { name: /^فروش فوری.*۰ فایل/ }).click();
  const add = second.getByRole('button', { name: 'افزودن فایل به پوشه', exact: true });
  await expect(add).toBeVisible();
  const folderUrl = second.url();
  await second.reload();
  await expect(add).toBeVisible();
  await expect(second).toHaveURL(folderUrl);
  await second.getByRole('button', { name: 'ویرایش پوشه فروش فوری' }).click({ timeout: 8000 });
  await expect(second.getByRole('button', { name: 'آبی', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await second.close();
});

for (const offline of [false, true]) {
  test(`signup on a used device ${offline ? 'preserves unsent work' : 'silently switches a synced office'}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('http://localhost:5277/');
    const logout = async () => {
      await page.locator('a[href="/settings"]:visible').first().click();
      await page.getByRole('button', { name: 'خروج از حساب', exact: true }).click();
      await page.getByRole('button', { name: 'بله، خارج شو' }).click();
      await expect(page.getByRole('button', { name: 'ثبت‌نام دفتر تازه' })).toBeVisible();
    };
    await signupOffice(page, '09120000030', 'دفتر اول');
    await page.getByRole('button', { name: 'ورود به بوملک' }).click();
    const synced = page.getByText('همگام با دفتر', { exact: true });
    await expect(synced).toBeVisible();
    if (offline) await page.context().setOffline(true);
    const todo = page.getByLabel('کار تازه', { exact: true });
    const task = 'بازدید مخصوص دفتر اول';
    await todo.fill(task);
    await todo.press('Enter');
    await expect(page.getByText(task, { exact: true })).toBeVisible();
    if (!offline) {
      await expect.poll(() => page.evaluate(() => localStorage.getItem('kelid.demo.sync.o09120000030') ?? '')).toContain(task);
      await expect(synced).toBeVisible();
    }
    await logout();
    await page.context().setOffline(false);
    await signupOffice(page);
    const warning = page.getByRole('dialog', { name: 'این دستگاه اطلاعات دفتر دیگری را دارد' });
    if (offline) {
      await expect(warning.getByRole('alert')).toContainText('تغییر از دفتر قبلی');
      await expect(page.getByText(task, { exact: true })).toHaveCount(0);
      await warning.getByRole('button', { name: 'خروج', exact: true }).click();
    } else {
      await page.getByRole('button', { name: 'ورود به بوملک' }).click();
      await expect(synced).toBeVisible();
      await expect(warning).toHaveCount(0);
      await expect(page.getByText(task, { exact: true })).toHaveCount(0);
      await logout();
    }
    await page.getByRole('button', { name: 'ورود با رمز عبور', exact: true }).click();
    await page.locator('input[type=tel]').fill('09120000030');
    await page.locator('input[type=password]').fill('sample-test-29');
    await page.locator('button[type=submit]').click();
    await expect(page.getByText(task, { exact: true })).toBeVisible();
    await expect(warning).toHaveCount(0);
  });
}

test('welcome previews and saves appearance and waits for explicit entry', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.clock.install();
  await page.addInitScript(() => {
    if (localStorage.getItem('kelid.theme')) return;
    localStorage.setItem('kelid.theme', JSON.stringify('dark'));
    localStorage.setItem('kelid.textSize', '1');
  });
  await page.goto('http://localhost:5277/');
  await signupOffice(page);
  const welcome = page.getByRole('main', { name: 'خانم رضایی، به بوملک خوش اومدی!' });
  const themes = welcome.getByRole('group', { name: 'تم برنامه' });
  const sizes = welcome.getByRole('group', { name: 'اندازه نوشته' });
  await expect(themes.getByRole('button', { name: 'تیره', pressed: true })).toBeVisible();
  await expect(sizes.getByRole('button', { name: 'درشت', exact: true, pressed: true })).toBeVisible();
  await themes.getByRole('button', { name: 'روشن' }).click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  const preview = welcome.getByRole('heading');
  const initial = await preview.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  await sizes.getByRole('button', { name: 'خیلی درشت' }).click();
  await expect(sizes.getByRole('button', { name: 'خیلی درشت', pressed: true })).toBeVisible();
  await expect.poll(() => preview.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(initial);
  await page.clock.fastForward(10_000);
  await expect(welcome).toBeVisible();
  await welcome.getByRole('button', { name: 'ورود به بوملک' }).press('Enter');
  await expect(page.getByRole('link', { name: 'ثبت اولین فایل' })).toBeVisible();
  await expect(welcome).toHaveCount(0);
  await expect(page).toHaveURL('http://localhost:5277/');
  await page.locator('a[href="/files"]:visible').first().click();
  await expect(page.getByText('هنوز فایلی ثبت نشده')).toBeVisible();
  await expect(page.getByRole('button', { name: 'بستن نکته' })).toHaveCount(0);
  await page.locator('a[href="/settings"]:visible').first().click();
  await page.getByRole('tab', { name: 'برنامه' }).click();
  await expect(page.getByRole('link', { name: 'آشنایی سریع با امکانات' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'روشن', exact: true, pressed: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'خیلی درشت', pressed: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'خیلی درشت', pressed: true })).toBeVisible();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  expect(await page.evaluate(() => localStorage.getItem('kelid.textSize'))).toBe('2');
});

for (const days of [8, 7, 3, 0, -1, -2]) {
  test(`trial with ${days} days left respects reminders and lifetime free limits`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // تست ادمین هم‌زمان سهمیهٔ رایگانِ سرور نمایشی را تغییر می‌دهد.
    await page.route('**/__demo/plans', route => route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { ...forSale(DEFAULT_CATALOG), trialDays: TRIAL_DAYS },
    }));
    await page.addInitScript((remaining) => {
      localStorage.setItem('kelid.welcomed', 'true');
      localStorage.setItem('kelid.demo.accounts', JSON.stringify({ '09120000037': { name: 'سارا', office: 'دفتر نمونه', password: 'trial-test-37' } }));
      if (localStorage.getItem('kelid.demo.billing')) return;
      const expiresAt = new Date(Date.now() + remaining * 86_400_000).toISOString();
      const usage = { files: remaining < 0 ? 21 : 0, voice: 5, links: remaining < -1 ? 10 : 8 };
      localStorage.setItem('kelid.demo.billing', JSON.stringify({ o09120000037: { plan: 'office', trial: true, expiresAt, usage, seats: 5, payments: [] } }));
    }, days);
    await page.goto('http://localhost:5277/');
    await page.getByRole('button', { name: 'ورود با رمز عبور', exact: true }).click();
    await page.locator('input[type=tel]').fill('09120000037');
    await page.locator('input[type=password]').fill('trial-test-37');
    await page.getByRole('button', { name: 'ورود', exact: true }).click();
    await expect(page.locator('.lic-card')).toBeVisible();
    const bar = page.locator('.lic-bar');
    if (days <= 0) {
      if (days < 0) await expect(bar).toContainText('سهمیه‌های رایگان دفتر تمام شده‌اند');
      else await expect(bar).toHaveCount(0);
      await page.goto('http://localhost:5277/add');
      if (days < 0) {
        await expect(page.locator('.ro-page')).toContainText('سهمیه رایگان تمام شده');
        await page.locator('.ro-page').getByRole('link', { name: 'ارتقای اشتراک' }).click();
      } else {
        await expect(page.getByText('فایل جدید', { exact: true }).first()).toBeVisible();
        await expect(page.locator('.vf-mic')).toHaveCount(0);
        await page.getByRole('button', { name: 'ثبت با صدا و لینک با اشتراک پرو' }).click();
      }
      await expect(page.locator('.pl-card h2')).toHaveText(['پلاس شخصی', 'پرو شخصی']);
      await expect(page.locator('.pl-free')).toHaveCount(0);
      return;
    }
    if (days === 3) {
      await expect(bar).toContainText('۳ روز از دوره رایگان مانده');
      await bar.getByRole('button', { name: 'بستن یادآوری تا فردا' }).click();
      await page.reload();
      await expect(page.locator('.lic-card')).toBeVisible();
    }
    await expect(bar).toHaveCount(0);
    await page.goto('http://localhost:5277/settings');
    await expect(page.getByRole('heading', { name: 'تنظیمات', exact: true })).toBeVisible();
    const status = page.getByRole('region', { name: 'وضعیت دوره رایگان' });
    if (days === 8) await expect(status).toHaveCount(0);
    else await expect(status).toContainText(days === 7 ? '۷ روز مانده' : '۳ روز مانده');
  });
}

test('closing a verified signup resumes the office form via SMS and the last step via password', async ({ context, page }) => {
  const url = 'http://localhost:5277/';
  const phone = '09120000088';
  const password = 'sample-test-88';
  await page.goto(url);
  await page.getByRole('button', { name: 'ثبت‌نام دفتر تازه' }).click();
  await page.locator('input[type=tel]').fill(phone);
  await page.getByLabel('رمز عبور', { exact: true }).fill(password);
  await page.getByLabel('تکرار رمز عبور', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'ادامه', exact: true }).click();
  await page.getByLabel('کد شش‌رقمی').fill('123456');
  await page.getByLabel('نام شما').fill('سارا رضایی');
  await page.getByLabel('نام دفتر').fill('دفتر آزمایشی');
  await expect.poll(() => page.evaluate(() => JSON.stringify(localStorage))).toContain('دفتر آزمایشی');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(password);
  await page.close();

  const next = await context.newPage();
  await next.goto(url);
  await next.locator('input[type=tel]').fill(phone);
  await next.locator('button[type=submit]').click();
  await next.getByLabel('کد شش‌رقمی').fill('123456');
  await expect(next.getByLabel('نام شما')).toHaveValue('سارا رضایی');
  await expect(next.getByLabel('نام دفتر')).toHaveValue('دفتر آزمایشی');
  await expect(next.locator('a[href="/settings"]')).toHaveCount(0);
  await chooseCity(next);
  await next.locator('button[type=submit]').click();
  await expect(next.getByRole('button', { name: 'شروع رایگان', exact: true })).toBeVisible();
  await next.reload();
  await next.getByRole('button', { name: 'ورود با رمز عبور' }).click();
  await next.locator('input[type=tel]').fill(phone);
  await next.locator('input[autocomplete="current-password"]').fill(password);
  await next.locator('button[type=submit]').click();
  await expect(next.getByRole('button', { name: 'شروع رایگان', exact: true })).toBeVisible();
  await expect(next.locator('a[href="/settings"]')).toHaveCount(0);
  await next.getByRole('button', { name: 'شروع رایگان', exact: true }).click();
  await expect(next.getByRole('main', { name: 'سارا جان، به بوملک خوش اومدی!' })).toBeVisible();
});

test('a duplicate registration stops below the phone before the code screen', async ({ page }) => {
  await page.goto('http://localhost:5277/');
  await page.getByRole('button', { name: 'ثبت‌نام دفتر تازه' }).click();
  const phone = page.locator('input[type=tel]');
  const notice = page.getByText('این شماره موجوده', { exact: true });
  await phone.fill('09120000000');
  await page.getByLabel('رمز عبور', { exact: true }).fill('not-a-real-password');
  await page.getByLabel('تکرار رمز عبور', { exact: true }).fill('not-a-real-password');
  await expect(notice).toHaveCount(0);
  await page.getByRole('button', { name: 'ادامه', exact: true }).click();
  await expect(page.getByLabel('کد شش‌رقمی')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveText('این شماره موجوده');
  await expect(phone).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('کد شش‌رقمی')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'ثبت‌نام دفتر تازه' })).toBeVisible();
  await expect(notice).toBeVisible();
  await expect(phone).toHaveValue('0912 000 0000');
  await expect(phone).toHaveAccessibleDescription('این شماره موجوده');
  await page.getByRole('button', { name: 'ورود به حساب' }).click();
  await expect(notice).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'دریافت کد', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'ورود با رمز عبور', exact: true }).click();
  await expect(page.locator('input[autocomplete="current-password"]')).toHaveValue('');
  await expect(page.getByRole('button', { name: 'ورود', exact: true })).toBeVisible();
  await phone.fill('09120000004');
  await expect(notice).toHaveCount(0);
});

for (const [width, height] of [[1440, 960], [1024, 690], [500, 968], [390, 844], [320, 568], [667, 320]] as const) {
  test(`device limit keeps the action visible at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
    await page.goto('http://localhost:5277/');
    await page.getByRole('button', { name: 'ورود با رمز عبور', exact: true }).click();
    await page.locator('input[type=tel]').fill('09120000000');
    await page.locator('input[type=password]').fill('12345678');
    await page.getByRole('button', { name: 'ورود', exact: true }).click();
    const submit = page.getByRole('button', { name: 'خروج آن دستگاه و ورود' });
    await expect(submit).toBeInViewport({ ratio: 1 });
    await page.evaluate(() => document.fonts.ready);
    const start = await submit.boundingBox();
    const back = page.getByRole('button', { name: 'قبلی' });
    const arrow = (await back.boundingBox())!;
    const title = (await page.getByRole('heading', { name: 'همه دستگاه‌های دفتر وارد شده‌اند' }).boundingBox())!;
    const gap = title.y - arrow.y - arrow.height;
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThanOrEqual(16);
    const brand = await page.locator('.lg-brand').boundingBox();
    if (brand) expect(arrow.y - brand.y - brand.height).toBeLessThanOrEqual(8);
    const devices = page.getByRole('radiogroup').locator('label');
    await expect(devices.first()).toBeInViewport({ ratio: 0.99 });
    const last = devices.last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 0.99 });
    await last.click();
    await expect(last.getByRole('radio')).toBeChecked();
    await expect(submit).toBeInViewport({ ratio: 1 });
    expect(await submit.boundingBox()).toEqual(start);
    expect(await back.boundingBox()).toEqual(arrow);
    await submit.click();
    await expect(page.getByText('ورود موفق', { exact: true })).toBeVisible();
  });
}

test('signup keeps the back button above the title and outside the scrolling fields', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('http://localhost:5277/');
  await page.getByRole('button', { name: 'ثبت‌نام دفتر تازه' }).click();
  const back = page.getByRole('button', { name: 'قبلی', exact: true });
  const title = page.getByRole('heading', { name: 'ثبت‌نام دفتر تازه' });
  const phone = page.locator('input[type=tel]');
  const password = page.getByLabel('رمز عبور', { exact: true });
  const confirmation = page.getByLabel('تکرار رمز عبور', { exact: true });
  await expect(title).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const initial = await back.boundingBox();
  expect(initial!.y + initial!.height).toBeLessThanOrEqual((await title.boundingBox())!.y);
  const checkPosition = async () => {
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await expect(back).toBeInViewport({ ratio: 1 });
    expect(await back.boundingBox()).toEqual(initial);
  };

  // بعضی مرورگرها فقط ارتفاع دیدنی را تغییر می‌دهند و بعضی کل صفحه را.
  await phone.focus();
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, 'height', { configurable: true, value: 480 });
    viewport.dispatchEvent(new Event('resize'));
  });
  await checkPosition();
  await password.focus();
  await page.setViewportSize({ width: 390, height: 520 });
  await checkPosition();
  await confirmation.focus();
  await page.setViewportSize({ width: 390, height: 320 });
  await confirmation.scrollIntoViewIfNeeded();
  await expect(confirmation).toBeInViewport({ ratio: 1 });
  await checkPosition();
  await confirmation.blur();
  await page.setViewportSize({ width: 390, height: 550 });
  await checkPosition();
  await page.evaluate(() => {
    Reflect.deleteProperty(window.visualViewport!, 'height');
    window.visualViewport!.dispatchEvent(new Event('resize'));
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await checkPosition();
  await back.click();
  await expect(page.getByRole('button', { name: 'دریافت کد', exact: true })).toBeVisible();
});

test('changing a verified phone discards the old signup proof and password', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('http://localhost:5277/');
  await page.getByRole('button', { name: 'ثبت‌نام دفتر تازه' }).click();
  await page.locator('input[type=tel]').fill('09120000029');
  const password = page.getByLabel('رمز عبور', { exact: true });
  const confirmation = page.getByLabel('تکرار رمز عبور', { exact: true });
  const title = page.getByRole('heading', { name: 'ثبت‌نام دفتر تازه' });
  const back = page.getByRole('button', { name: 'قبلی', exact: true });
  await page.evaluate(() => document.fonts.ready);
  const checkAbove = async () => {
    const position = await back.boundingBox();
    expect(position!.y + position!.height).toBeLessThanOrEqual((await title.boundingBox())!.y);
  };
  await checkAbove();
  await page.setViewportSize({ width: 320, height: 760 });
  await checkAbove();
  const extraSpace = await page.addStyleTag({ content: '.lg-field { padding-block: 30px; }' });
  await checkAbove();
  await extraSpace.evaluate((el) => el.remove());
  await page.setViewportSize({ width: 320, height: 568 });
  await checkAbove();
  await expect(page.locator('input[type=tel]')).toHaveValue('0912 000 0029');
  for (const field of [page.locator('input[type=tel]'), password, confirmation]) {
    await expect(field).toBeInViewport({ ratio: 1 });
  }
  const last = await confirmation.boundingBox();
  const send = await page.getByRole('button', { name: 'ادامه', exact: true }).boundingBox();
  expect(send!.y).toBeGreaterThan(last!.y + last!.height);
  await password.fill('sample-test-29');
  await confirmation.fill('sample-test-29');
  await page.getByRole('button', { name: 'ادامه', exact: true }).click();
  await page.getByLabel('کد شش‌رقمی').fill('123456');
  await expect(page.getByLabel('نام شما')).toBeVisible();
  await page.getByRole('button', { name: 'قبلی', exact: true }).click();
  await page.locator('input[type=tel]').fill('09120000030');
  await expect(password).toHaveValue('');
  await expect(confirmation).toHaveValue('');
  await expect(page.getByRole('button', { name: 'ادامه', exact: true })).toBeVisible();
});

test('a pending update only appears inside a signed-in office and clears on logout', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 375, height: 667 });
  await page.addInitScript(() => {
    localStorage.setItem('kelid.welcomed', 'true');
    localStorage.setItem('kelid.demo.accounts', JSON.stringify({ '09120000038': { name: 'سارا', office: 'دفتر نمونه', password: 'demo-login-38' } }));
  });
  await page.goto('http://localhost:5277/');
  const signup = page.getByRole('button', { name: 'ثبت‌نام دفتر تازه' });
  const update = page.getByRole('button', { name: 'به‌روزرسانی', exact: true });
  await expect(signup).toBeVisible();
  // در سرور توسعه سرویس‌ورکر نداریم. فقط رسیدن نسخه تازه را شبیه‌سازی می‌کنیم.
  const sendUpdate = () =>
    page.evaluate(async (source) => {
      const { notifyUpdateReady } = await import(source);
      notifyUpdateReady(() => document.documentElement.setAttribute('data-update-applied', 'yes'));
    }, '/src/pwa.tsx');
  await sendUpdate();
  await expect(update).toHaveCount(0);
  await signup.click();
  await expect(page.getByRole('heading', { name: 'ثبت‌نام دفتر تازه' })).toBeVisible();
  await expect(update).toHaveCount(0);
  await page.getByRole('button', { name: 'قبلی', exact: true }).click();
  await page.getByRole('button', { name: 'ورود با رمز عبور', exact: true }).click();
  await page.locator('input[type=tel]').fill('09120000038');
  await page.locator('input[type=password]').fill('demo-login-38');
  await page.getByRole('button', { name: 'ورود', exact: true }).click();
  await expect(page.getByText('ورود موفق', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(update).toBeVisible();
  // اعلان در گوشی بعد از مهلت شش ثانیه‌ای اعلان‌های گذرا هم باید در دسترس بماند.
  await page.waitForTimeout(6500);
  await expect(update).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-update-applied');
  await update.click();
  await expect(page.locator('html')).toHaveAttribute('data-update-applied', 'yes');
  await expect(update).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.reload();
  await expect(signup).toHaveCount(0);
  await page.locator('a[href="/settings"]:visible').first().click();
  await sendUpdate();
  await expect(update).toBeVisible();
  await page.getByRole('button', { name: 'خروج از حساب', exact: true }).click();
  await expect(update).toBeVisible();
  await page.getByRole('button', { name: 'بله، خارج شو' }).click();
  await expect(signup).toBeVisible();
  await expect(update).toHaveCount(0, { timeout: 1000 });
});

test('SMS is the default and switching login methods preserves the phone without requiring a password', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.addInitScript(() => {
    localStorage.setItem('kelid.welcomed', 'true');
    localStorage.setItem('kelid.demo.accounts', JSON.stringify({ '09120000048': { name: 'سارا', office: 'دفتر نمونه' } }));
  });
  await page.goto('http://localhost:5277/');
  const phone = page.getByLabel('شماره موبایل', { exact: true });
  const password = page.locator('input[type=password]');
  await expect(page.getByRole('button', { name: 'دریافت کد' })).toBeInViewport();
  await expect(password).toHaveCount(0);
  await phone.fill('09120000048');
  await page.getByRole('button', { name: 'ورود با رمز عبور' }).click();
  await expect(phone).toHaveValue('0912 000 0048');
  await expect(password).toBeVisible();
  await page.getByRole('button', { name: 'ورود با کد پیامکی' }).click();
  await expect(phone).toHaveValue('0912 000 0048');
  await page.getByRole('button', { name: 'دریافت کد' }).click();
  await page.getByLabel('کد شش‌رقمی').fill('۱۲۳۴۵۶');
  await expect(page.getByText('ورود موفق', { exact: true })).toBeVisible();
  await expect(password).toHaveCount(0);
});
