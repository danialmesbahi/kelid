import { expect, test } from '@playwright/test';

test('a fresh installation has no example files or clients', async ({ page }) => {
  await page.goto('/files');
  await expect(page.getByText('هنوز فایلی ثبت نشده')).toBeVisible();
  await page.goto('/clients');
  await expect(page.getByText('هنوز مشتری‌ای ثبت نشده')).toBeVisible();
});

test('file filters cover the tab bar throughout the sheet animation without moving the page', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/files');
  // Pause at the first frame and scrub the slide across the sticky bottom bar.
  await page.addStyleTag({ content: '.kp-ov, .kp-sheet { animation-play-state: paused !important }' });
  const tabs = page.locator('.mtab');
  await expect(tabs).toBeVisible();
  const bottom = await tabs.evaluate((el) => el.getBoundingClientRect().bottom);
  for (const label of ['نوع معامله', 'دسترسی فایل']) {
    const trigger = page.getByRole('button', { name: new RegExp('^' + label) });
    const y = await page.evaluate(() => scrollY);
    await trigger.click();
    const sheet = page.getByRole('dialog', { name: label });
    await expect(sheet).toBeVisible();
    await expect(page.locator('.kp-ov')).toHaveCSS('opacity', '1');
    await expect(tabs).toHaveJSProperty('inert', true);
    for (const ms of [0, 20, 80, 280]) {
      const frame = await sheet.evaluate((el, time) => {
        for (const animation of el.getAnimations()) animation.currentTime = time;
        const hit = document.elementFromPoint(innerWidth / 2, innerHeight - 24);
        return { covered: el.contains(hit), overlay: !!hit?.closest('.kp-ov'), y: scrollY };
      }, ms);
      expect(frame.y).toBe(y);
      expect(frame.overlay).toBe(true);
      if (ms === 0 || ms === 280) expect(frame.covered).toBe(ms === 280);
      await expect(tabs).toBeVisible();
      expect(await tabs.evaluate((el) => el.getBoundingClientRect().bottom)).toBe(bottom);
    }
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(tabs).toHaveJSProperty('inert', false);
    await expect(tabs).toBeVisible();
    await expect(trigger).toBeFocused();
    expect(await tabs.evaluate((el) => el.getBoundingClientRect().bottom)).toBe(bottom);
  }
});

test('empty illustrations are reused immediately across offline tab switches', async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 750 });
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'image' && /empty-(clients|files)-/.test(request.url())) requests.push(request.url());
  });
  await page.goto('/files');
  const image = (tab: string) => page.locator(`.empty-art:has(source[srcset*="empty-${tab}-"]) img`);
  const loaded = new Map<string, string>();
  for (const tab of ['files', 'clients']) {
    if (tab === 'clients') await page.locator('a[href="/clients"]:visible').first().click();
    await expect(image(tab)).toHaveJSProperty('loading', 'eager');
    const src = await image(tab).evaluate(async (img: HTMLImageElement) => {
      await img.decode();
      return img.currentSrc;
    });
    expect(src).toContain(`empty-${tab}-`);
    loaded.set(tab, src);
  }
  await context.setOffline(true);
  for (const tab of ['files', 'clients', 'files', 'clients']) {
    await page.locator(`a[href="/${tab}"]:visible`).first().click();
    await expect(page).toHaveURL(new RegExp(`/${tab}$`));
    const src = await image(tab).evaluate((img: HTMLImageElement) => (img.complete && img.naturalWidth > 0 ? img.currentSrc : ''));
    expect(src).toBe(loaded.get(tab));
  }
  expect(requests).toEqual([...loaded.values()]);
});

/** مسیر اصلی یک مشاور: ثبت فایل ← پیدا کردن با Ctrl+K ← بعد از تازه کردن صفحه هنوز هست. */
test('add a file, find it with Ctrl+K, and keep it after reload', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('ذخیره روی همین مرورگر')).toBeVisible();

  await page.getByRole('link', { name: 'ثبت اولین فایل' }).click();
  await page.getByLabel('محله').fill('الهیه');
  await page.getByLabel('خیابان').fill('فرشته');
  await page.getByLabel('متراژ').fill('۱۸۵');
  await page.getByLabel('قیمت کل (تومان)').fill('۶۵۰۰۰۰۰۰۰۰۰');
  // رقم فارسی در فیلد همان لحظه انگلیسی می‌شود
  await expect(page.getByLabel('متراژ')).toHaveValue('185');
  await expect(page.getByLabel('قیمت کل (تومان)')).toHaveValue('65,000,000,000');
  await page.getByRole('button', { name: 'ثبت فایل' }).click();
  await expect(page.getByRole('heading', { name: 'آپارتمان ۱۸۵ متری' })).toBeVisible();
  await expect(page.getByText('۶۵ میلیارد')).toBeVisible();

  const search = async (q: string) => {
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog', { name: 'جستجوی سراسری' });
    await dialog.getByLabel('جستجو').fill(q);
    await expect(dialog.getByRole('option', { name: /آپارتمان ۱۸۵ متری/ })).toBeVisible();
    return dialog;
  };

  const dialog = await search('الهیه');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'آپارتمان ۱۸۵ متری' })).toBeVisible();
  // جستجو با نام خیابان و ارقام فارسی/عربی
  await search('فرشته');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'آپارتمان ۱۸۵ متری' })).toBeVisible();
});

test('personal titles survive reload, show up in searches and can be edited or removed', async ({ page }) => {
  await page.goto('/add');
  const title = page.getByLabel('عنوان فایل', { exact: true });
  await expect(title).toHaveAttribute('maxlength', '80');
  await title.fill('  آفتابگیر   کنار باغ  ');
  await page.getByLabel('محله').fill('ونک');
  await page.getByLabel('متراژ').fill('۱۰۰');
  await page.getByLabel('قیمت کل (تومان)').fill('15000000000');
  await page.getByRole('button', { name: 'ثبت فایل' }).click();
  const heading = page.locator('.fd-title h1');
  await expect(heading).toHaveText('آفتابگیر کنار باغ');
  await page.reload();
  const file = page.url();
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(heading).toHaveText('آفتابگیر کنار باغ');
  await page.goto('/folders');
  await page.getByRole('button', { name: 'پوشه جدید' }).click();
  for (const query of ['افتابگير', 'آپارتمان ۱۰۰ متری']) {
    await page.getByLabel('جستجوی فایل').fill(query);
    await expect(page.locator('.folder-file')).toContainText('آفتابگیر کنار باغ');
  }
  await page.goto(file);
  const edit = page.getByRole('link', { name: 'ویرایش', exact: true });
  const save = page.getByRole('button', { name: 'ذخیره تغییرات' });
  await edit.click();
  await expect(title).toHaveValue('آفتابگیر کنار باغ');
  const long = 'م'.repeat(80);
  await title.fill(long);
  await save.click();
  await expect(heading).toHaveText(long);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await edit.click();
  await title.clear();
  await save.click();
  await expect(heading).toHaveText('آپارتمان ۱۰۰ متری');
  await page.reload();
  await expect(heading).toHaveText('آپارتمان ۱۰۰ متری');
});

test('Files pages share filters, keep position on return and stay bounded in both views', async ({ page, context }) => {
  await page.goto('/import');
  const csv = [
    'نوع معامله,محله,متراژ,قیمت کل,ودیعه',
    ...Array.from({ length: 40 }, (_, i) => 'فروش,ونک,' + (80 + i) + ',۵ میلیارد,'),
    'رهن کامل,ونک,۱۲۵,,۳۰۰ میلیون',
  ].join('\n');
  await page.locator('input[type=file]').setInputFiles({ name: 'pages.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.getByRole('button', { name: 'ثبت ۴۱ فایل' }).click();
  const cards = page.locator('.fl-res .pcard');
  const pager = page.getByRole('navigation', { name: 'صفحه‌بندی فایل‌ها' });
  const next = pager.getByRole('button', { name: 'صفحه بعد' });
  await expect(cards).toHaveCount(20);
  await expect(pager.getByRole('button', { name: 'صفحه قبل' })).toBeDisabled();
  await next.click();
  await expect(pager).toContainText('۲۱ تا ۴۰ از ۴۱');
  await expect(pager.locator('[aria-current="page"]')).toHaveText('۲');
  await expect(page.getByRole('button', { name: /^انتخاب صفحه/ })).toHaveCount(0);
  await expect(cards).toHaveCount(20);
  await expect(cards.first()).toHaveAttribute('aria-pressed', 'true');
  // A last page with a single card must not collapse the old list before the animated return.
  await next.scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    const start = window.scrollY;
    const onScroll = () => {
      if (window.scrollY > 0 && window.scrollY < start) {
        document.documentElement.dataset.scrolledUp = 'yes';
        document.removeEventListener('scroll', onScroll);
      }
    };
    document.addEventListener('scroll', onScroll);
  });
  await next.click();
  await expect(cards).toHaveCount(1);
  await expect(page.locator('html')).toHaveAttribute('data-scrolled-up', 'yes');
  await expect(pager.getByRole('status')).toContainText('فایل ۴۱ از ۴۱');
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(next).toBeDisabled();
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 640 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(cards).toHaveCount(1);
  }
  await page.getByRole('button', { name: /^نوع معامله/ }).click();
  await page.getByRole('option', { name: /فروش/ }).click();
  await expect(pager).toContainText('۱ تا ۲۰ از ۴۰');
  await expect(page.getByRole('button', { name: /^انتخاب صفحه/ })).toHaveCount(0);
  await expect(pager.getByRole('button')).toHaveCount(4);
  await pager.getByRole('button', { name: 'صفحه ۲', exact: true }).click();
  await expect(pager).toContainText('۲۱ تا ۴۰ از ۴۰');
  await page.getByRole('button', { name: 'فهرست', exact: true }).click();
  const rows = page.locator('.filelist button.listgrid');
  await expect(rows).toHaveCount(20);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await context.setOffline(true);
  const reopened = await page.reload();
  expect(reopened?.fromServiceWorker()).toBe(true);
  await expect(rows).toHaveCount(20);
  await context.setOffline(false);
  const checkReturn = async (items: typeof rows) => {
    await page.evaluate(() => document.fonts.ready);
    const item = items.nth(14);
    await item.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const y = await page.evaluate(() => scrollY);
    expect(y).toBeGreaterThan(0);
    await item.click();
    await expect(page).toHaveURL(/\/files\/.+/);
    await page.getByRole('button', { name: 'برگشت' }).click();
    await expect(pager).toContainText('۲۱ تا ۴۰ از ۴۰');
    await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(y, 0);
    await expect(item).toBeInViewport();
  };
  await checkReturn(rows);
  await page.getByRole('button', { name: 'کارت', exact: true }).click();
  await checkReturn(cards);
  await page.getByRole('button', { name: 'فهرست', exact: true }).click();
  await pager.getByRole('button', { name: 'صفحه قبل' }).click();
  await expect(pager).toContainText('۱ تا ۲۰ از ۴۰');
  await page.getByRole('button', { name: /^نوع معامله/ }).click();
  await page.getByRole('option', { name: /رهن کامل/ }).click();
  await expect(rows).toHaveCount(1);
  await expect(pager).toHaveCount(0);
});

test('Files keep the first and last pages accessible across a long result set', async ({ page }) => {
  await page.goto('/import');
  const csv = [
    'نوع معامله,محله,متراژ,قیمت کل',
    ...Array.from({ length: 300 }, (_, i) => 'فروش,ونک,' + (80 + i) + ',۵ میلیارد'),
  ].join('\n');
  await page.locator('input[type=file]').setInputFiles({ name: 'files.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.getByRole('button', { name: 'ثبت ۳۰۰ فایل' }).click();
  const pager = page.getByRole('navigation', { name: 'صفحه‌بندی فایل‌ها' });
  const first = pager.getByRole('button', { name: 'صفحه ۱', exact: true });
  const last = pager.getByRole('button', { name: 'صفحه ۱۵', exact: true });
  const counter = pager.getByRole('status');
  await expect(first).toHaveAttribute('aria-current', 'page');
  await last.click();
  await expect(counter).toContainText('۲۸۱ تا ۳۰۰ از ۳۰۰ فایل');
  await expect(pager.locator('.fl-page-numbers > *')).toHaveText(['۱', '…', '۱۱', '۱۲', '۱۳', '۱۴', '۱۵']);
  await expect(last).toHaveAttribute('aria-current', 'page');
  await first.click();
  await expect(counter).toHaveText('۱ تا ۲۰ از ۳۰۰ فایل');
  await expect(pager.locator('.fl-page-numbers > *')).toHaveText(['۱', '۲', '۳', '۴', '۵', '…', '۱۵']);
  await page.goto('/files?page=8');
  await expect(counter).toHaveText('۱۴۱ تا ۱۶۰ از ۳۰۰ فایل');
  await expect(pager.locator('.fl-page-numbers > *')).toHaveText(['۱', '…', '۷', '۸', '۹', '…', '۱۵']);
  await expect(pager.locator('[aria-current="page"]')).toHaveText('۸');
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 640 });
    const buttons = await pager.getByRole('button').evaluateAll((items) => items.map((item) => item.getBoundingClientRect()));
    expect(buttons).toHaveLength(7);
    expect(buttons.every((b, i) => b.top === buttons[0]!.top && b.left >= 0 && b.right <= width && (!i || b.right <= buttons[i - 1]!.left))).toBe(true);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await last.click();
  await expect(pager.getByRole('button', { name: 'صفحه بعدی' })).toBeDisabled();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  await page.locator('.fl-folders').click();
  await page.getByRole('button', { name: 'پوشه جدید' }).click();
  const picker = page.getByRole('dialog', { name: 'پوشه جدید' });
  await picker.getByRole('button', { name: 'پرش به صفحه' }).click();
  const jump = picker.getByLabel('شماره صفحه');
  await jump.fill('۱۶');
  await expect(jump).toHaveAttribute('aria-invalid', 'true');
  await jump.fill('۸');
  await jump.press('Enter');
  await expect(picker.getByRole('button', { name: 'صفحه ۸', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(picker.locator('.folder-file')).toHaveCount(20);
});

test('a growing to-do list does not stretch the agenda on Today', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.goto('/');
  const agenda = page.getByRole('region', { name: 'برنامه امروز' });
  const tasks = page.getByRole('region', { name: 'کارهای امروز' });
  const entry = tasks.getByLabel('کار تازه', { exact: true });
  await expect(entry).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const initial = await agenda.evaluate(el => el.clientHeight);
  for (let i = 1; i <= 9; i++) {
    await entry.fill('پیگیری بازدید ' + i);
    await entry.press('Enter');
    await expect(entry).toHaveValue('');
  }
  await expect(tasks.getByRole('checkbox')).toHaveCount(9);
  expect(await tasks.evaluate(el => el.clientHeight)).toBeGreaterThan(initial);
  expect(await agenda.evaluate(el => el.clientHeight)).toBe(initial);
});

test('a long agenda scrolls below its header and follows the height of Today tasks', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 920 });
  // The visit form defaults to tomorrow at night.
  await page.clock.setFixedTime(new Date('2026-06-01T10:00:00+03:30'));
  await page.goto('/');
  const agenda = page.getByRole('region', { name: 'برنامه امروز' });
  const tasks = page.getByRole('region', { name: 'کارهای امروز' });
  const addVisit = agenda.getByRole('button', { name: 'بازدید جدید' });
  const dialog = page.getByRole('dialog');
  for (let i = 1; i <= 10; i++) {
    await addVisit.click();
    await dialog.getByLabel('عنوان').fill('بازدید ' + i);
    await dialog.getByRole('button', { name: 'ثبت قرار' }).click();
    await expect(dialog).toBeHidden();
  }
  const list = agenda.locator('.td-agenda-list');
  const checkHeight = async () => {
    const limit = await tasks.evaluate(el => el.clientHeight);
    await expect.poll(() => agenda.evaluate(el => el.clientHeight)).toBe(limit);
    expect(await list.evaluate(el => el.scrollHeight > el.clientHeight && el.clientHeight > 0)).toBe(true);
    return limit;
  };
  const initial = await checkHeight();
  const entry = tasks.getByLabel('کار تازه', { exact: true });
  for (let i = 1; i <= 9; i++) {
    await entry.fill('پیگیری ' + i);
    await entry.press('Enter');
    await expect(entry).toHaveValue('');
  }
  await expect(tasks.getByRole('checkbox')).toHaveCount(9);
  expect(await checkHeight()).toBeGreaterThan(initial);
  const top = await addVisit.evaluate(el => el.getBoundingClientRect().top);
  await list.evaluate(el => { el.scrollTop = el.scrollHeight; });
  expect(await list.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  expect(await addVisit.evaluate(el => el.getBoundingClientRect().top)).toBe(top);
  const mobileList = agenda.locator('.tp-agenda-list');
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(tasks.getByRole('checkbox')).toHaveCount(3);
    expect(await agenda.evaluate(el => el.clientHeight)).toBeLessThanOrEqual(await tasks.evaluate(el => el.clientHeight));
    expect(await mobileList.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
  }
  await mobileList.getByRole('button', { name: /ویرایش قرار/ }).last().click();
  await expect(dialog).toBeVisible();
});

test('phone Today previews three pending tasks and manages the full list in a sheet', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  const tasks = page.getByRole('region', { name: 'کارهای امروز' });
  const all = tasks.getByRole('button', { name: 'مشاهده همه کارها' });
  await tasks.getByRole('button', { name: 'کار تازه' }).click();
  const entry = tasks.getByLabel('کار تازه', { exact: true });
  for (let i = 1; i <= 20; i++) {
    await entry.fill('پیگیری ' + i);
    await entry.press('Enter');
    await expect(entry).toHaveValue('');
    if (i === 3) await expect(all).toHaveCount(0);
  }
  await expect(tasks.getByText('۲۰ کار مانده')).toBeVisible();
  await expect(tasks.getByRole('checkbox')).toHaveCount(3);
  await all.click();
  const sheet = page.getByRole('dialog', { name: 'همه کارهای امروز' });
  await expect(sheet.getByRole('checkbox')).toHaveCount(20);
  const close = sheet.getByRole('button', { name: 'بستن' });
  const list = sheet.locator('.tp-all-todos');
  const last = sheet.getByRole('checkbox', { name: 'انجام شد: پیگیری 20' });
  await sheet.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  expect(await sheet.evaluate(el => el.getBoundingClientRect().height)).toBeLessThanOrEqual(667 / 2 + 1);
  const headerTop = await close.evaluate(el => el.getBoundingClientRect().top);
  const pageTop = await page.evaluate(() => scrollY);
  await expect(last).not.toBeInViewport();
  await list.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(last).toBeInViewport();
  expect(await close.evaluate(el => el.getBoundingClientRect().top)).toBe(headerTop);
  expect(await page.evaluate(() => scrollY)).toBe(pageTop);
  const first = sheet.getByRole('checkbox', { name: 'انجام شد: پیگیری 1', exact: true });
  // Completing a task moves it into the completed group after the database write.
  await first.click();
  await expect(first).toBeChecked();
  await expect(sheet.getByText('۱ کار انجام‌شده')).toBeVisible();
  await sheet.getByRole('button', { name: 'حذف کار: پیگیری 20' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'بله، حذف شود' }).click();
  await expect(sheet.getByRole('checkbox')).toHaveCount(19);
  await close.click();
  await expect(sheet).toBeHidden();
  await expect(tasks.getByText('۱۸ کار مانده')).toBeVisible();
  await expect(tasks.getByRole('checkbox')).toHaveCount(3);
  await expect(tasks.getByText('پیگیری 4')).toBeVisible();
  expect(await tasks.locator('.tp-bar > span').evaluate(el => parseFloat((el as HTMLElement).style.width))).toBeCloseTo(100 / 19);
});

test('Today and Files use the same responsive card grid without nested scrolling', async ({ page }) => {
  for (const area of [85, 90, 120, 180]) {
    await page.goto('/add');
    await page.getByLabel('محله', { exact: true }).fill('الهیه');
    await page.getByLabel('خیابان', { exact: true }).fill('فرشته');
    await page.getByLabel('متراژ').fill(String(area));
    await page.getByLabel('قیمت کل (تومان)').fill('۱۶۵۰۰۰۰۰۰۰۰');
    await page.getByRole('button', { name: 'ثبت فایل', exact: true }).click();
    await expect(page.locator('.lf-listing')).toHaveCount(0);
    await expect(page).toHaveURL(/\/files\/.+/);
  }
  const grid = page.locator('.fgrid');
  const layout = async () => {
    await expect(grid.locator('.pcard')).toHaveCount(4);
    await grid.locator('.pcard').first().scrollIntoViewIfNeeded();
    await page.evaluate(() => document.fonts.ready);
    return grid.evaluate((el) => {
      const first = el.querySelector('.pcard')!;
      const bounds = el.getBoundingClientRect();
      return {
        columns: getComputedStyle(el).gridTemplateColumns,
        gap: getComputedStyle(el).gap,
        cardWidth: first.getBoundingClientRect().width,
        radius: getComputedStyle(first).borderRadius,
        photoWidth: first.querySelector('.pcard-media')!.getBoundingClientRect().width,
        priceRule: getComputedStyle(first.querySelector('.pcard-ft')!).borderTopStyle,
        fits: el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1 &&
          Array.from(el.children).every((card) => {
            const rect = card.getBoundingClientRect();
            const photo = card.querySelector('.pcard-media')!.getBoundingClientRect();
            return rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1 &&
              photo.left >= rect.left - 1 && photo.right <= rect.right + 1;
          }),
      };
    });
  };
  for (const [width, zoom] of [[390, 0], [320, 2], [550, 0], [768, 0], [1024, 0]] as const) {
    await page.setViewportSize({ width, height: 720 });
    await page.evaluate((z) => localStorage.setItem('kelid.textSize', String(z)), zoom);
    await page.goto('/files');
    await expect(page.getByRole('button', { name: 'کارت', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const expected = await layout();
    expect(expected.fits).toBe(true);
    await page.goto('/');
    if (width === 390) await expect(page.locator('.td-recent').getByRole('button', { name: 'کارت' })).toHaveAttribute('aria-pressed', 'true');
    expect(await layout()).toEqual(expected);
    const recent = page.locator('.td-recent');
    const heading = await recent.getByRole('heading', { name: 'تازه‌ترین فایل‌ها' }).boundingBox();
    const control = await recent.getByRole('group', { name: 'نمایش تازه‌ترین فایل‌ها' }).boundingBox();
    expect(control!.y).toBeGreaterThanOrEqual(heading!.y + heading!.height);
    expect(control!.y + control!.height).toBeLessThanOrEqual((await grid.boundingBox())!.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
  }
  for (const width of [320, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 720 });
    await page.goto('/files');
    await page.getByRole('button', { name: 'شبکه‌ای' }).click();
    const small = await layout();
    expect(small.fits).toBe(true);
    if (width < 400) expect(small.columns.split(' ')).toHaveLength(2);
    await page.goto('/');
    await page.locator('.td-recent').getByRole('button', { name: 'شبکه‌ای' }).click();
    expect(await layout()).toEqual(small);
    await page.reload();
    await expect(page.locator('.td-recent .fgrid-small')).toBeVisible();
  }
  await grid.locator('.pcard').last().click();
  await expect(page).toHaveURL(/\/files\/.+/);
});

test('recent files switch layouts in place and keep the phone tabs anchored at every text size', async ({ page }) => {
  await page.goto('/add');
  await page.getByLabel('محله', { exact: true }).fill('الهیه');
  await page.getByLabel('خیابان', { exact: true }).fill('فرشته');
  await page.getByLabel('متراژ').fill('۱۸۵');
  await page.getByLabel('قیمت کل (تومان)').fill('۶۵۰۰۰۰۰۰۰۰۰');
  await page.getByRole('checkbox', { name: 'پارکینگ', exact: true }).check();
  await page.getByRole('button', { name: 'ثبت فایل', exact: true }).click();
  await expect(page.locator('.fd-am .amenity-icon')).toBeVisible();
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  const recent = page.locator('.td-recent');
  const nav = page.locator('.mtab');
  await expect(recent.locator('.pcard')).toBeVisible();
  const href = await recent.locator('.pcard').getAttribute('href');
  await recent.getByRole('button', { name: 'فهرست' }).click();
  await expect(recent.locator('.td-frow')).toHaveAttribute('href', href!);
  await page.reload();
  await expect(recent.locator('.td-frow')).toHaveAttribute('href', href!);
  await recent.getByRole('button', { name: 'کارت' }).click();
  await expect(recent.locator('.pcard')).toHaveAttribute('href', href!);
  await expect(recent.locator('.td-frow')).toHaveCount(0);
  for (const size of [0, 1, 2]) {
    await page.evaluate((n) => localStorage.setItem('kelid.textSize', String(n)), size);
    await page.reload();
    await expect(recent.locator('.pcard')).toBeVisible();
    for (const height of [667, 360, 667]) {
      await page.setViewportSize({ width: 375, height });
      for (const y of [0, 160, 10000, 0]) {
        await page.evaluate((n) => scrollTo({ top: n, behavior: 'instant' }), y);
        await expect.poll(() => nav.evaluate((el) => Math.abs(innerHeight - el.getBoundingClientRect().bottom))).toBeLessThan(2);
        expect(await page.locator('.top').evaluate((el) => Math.abs(el.getBoundingClientRect().top))).toBeLessThan(2);
      }
    }
  }
  await recent.getByRole('button', { name: 'فهرست' }).click();
  await expect(recent.locator('.td-frow')).toHaveAttribute('href', href!);
});

test('legacy folder tab opens the library, creates empty personal folders and keeps the editor compact even on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/files?tab=folders');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('پوشه جدید').click();
  await expect(page.getByLabel('جستجوی فایل')).toHaveCount(0);
  const name = page.getByLabel('نام پوشه');
  const error = page.getByRole('alert').filter({ hasText: 'نام پوشه را وارد کنید.' });
  await expect(error).toHaveCount(0);
  await button('ذخیره پوشه').click();
  await expect(error).toBeVisible();
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await name.fill('آماده بازدید');
  await expect(error).toHaveCount(0);
  await button('طلایی').click();
  await expect(button('ذخیره پوشه')).toBeInViewport({ ratio: 1 });
  await button('ذخیره پوشه').click();
  await page.getByRole('button', { name: /^آماده بازدید.*۰ فایل/ }).click();
  await button('ویرایش پوشه آماده بازدید').click();
  await expect(button('طلایی')).toHaveAttribute('aria-pressed', 'true');
  await button('حذف پوشه').click();
  await button('حذف پوشه').click();
  await expect(page.getByText('هنوز پوشه‌ای نساخته‌اید')).toBeVisible();
  await expect(page).toHaveURL(/\/folders$/);
});

test('personal folders page through files, keep selections while searching and reject a blank name', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/import');
  const csv = ['نوع معامله,محله,متراژ,قیمت کل', ...Array.from({ length: 61 }, (_, i) => 'فروش,ونک,' + (100 + i) + ',۵ میلیارد')].join('\n');
  await page.locator('input[type=file]').setInputFiles({ name: 'pages.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.getByRole('button', { name: 'ثبت ۶۱ فایل' }).click();
  await page.locator('.fl-folders').click();
  await page.evaluate(() => localStorage.setItem('kelid.textSize', '2'));
  await page.reload();
  await page.getByRole('button', { name: 'پوشه جدید' }).click();
  const picker = page.getByRole('dialog', { name: 'پوشه جدید' });
  const files = picker.locator('.folder-file');
  const number = (page: string) => picker.getByRole('button', { name: 'صفحه ' + page, exact: true });
  const save = picker.getByRole('button', { name: 'ذخیره پوشه' });
  const prev = picker.getByRole('button', { name: 'صفحه قبلی' });
  const next = picker.getByRole('button', { name: 'صفحه بعدی' });
  await expect(files).toHaveCount(20);
  await expect(prev).toBeDisabled();
  await files.first().click();
  await files.last().scrollIntoViewIfNeeded();
  await expect(next).toBeInViewport({ ratio: 1 });
  await expect(save).toBeInViewport({ ratio: 1 });
  await next.click();
  await expect(files.first()).toBeInViewport();
  await expect(number('۲')).toHaveAttribute('aria-current', 'page');
  await number('۴').click();
  await expect(files).toHaveCount(1);
  await expect(next).toBeDisabled();
  await files.first().click();
  await prev.click();
  await expect(number('۳')).toHaveAttribute('aria-current', 'page');
  const search = picker.getByLabel('جستجوی فایل');
  await search.fill('۱۳۰ متری');
  await search.press('Enter');
  await expect(files).toHaveCount(1);
  await expect(picker.getByRole('navigation')).toHaveCount(0);
  await files.first().click();
  await search.clear();
  await expect(number('۱')).toHaveAttribute('aria-current', 'page');
  await expect(files.first().getByRole('checkbox')).toBeChecked();
  await expect(picker.locator('.folder-count')).toContainText('۳ انتخاب شده');
  const name = picker.getByLabel('نام پوشه');
  await name.fill('  ‌  ');
  await save.click();
  await expect(name).toBeFocused();
  await expect(name).toHaveAccessibleDescription('نام پوشه را وارد کنید.');
  await expect(save).toBeInViewport({ ratio: 1 });
  await expect(next).toBeInViewport({ ratio: 1 });
  await name.fill('منتخب امروز');
  await save.click();
  await expect(page.getByRole('button', { name: /^منتخب امروز.*۳ فایل/ })).toBeVisible();
});

test('add files directly inside a folder without changing its existing files or settings', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 860 });
  await page.goto('/import');
  const csv = ['نوع معامله,محله,متراژ,قیمت کل', ...Array.from({ length: 23 }, (_, i) => 'فروش,ونک,' + (100 + i) + ',۵ میلیارد')].join('\n');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.locator('input[type=file]').setInputFiles({ name: 'add.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await button('ثبت ۲۳ فایل').click();
  await expect(page).toHaveURL(/\/files$/);
  await page.locator('.side').getByRole('link', { name: 'پوشه‌ها' }).click();
  await button('پوشه جدید').click();
  await page.getByLabel('نام پوشه').fill('بازدید فردا');
  await button('بنفش').click();
  await page.getByLabel('جستجوی فایل').fill('۱۱۰ متری');
  await page.locator('.folder-file').click();
  await button('ذخیره پوشه').click();
  await page.locator('.folder-open').click();
  const add = button('افزودن فایل به پوشه');
  const picker = page.getByRole('dialog', { name: 'افزودن فایل به پوشه' });
  const files = picker.locator('.folder-file');
  const submit = picker.getByRole('button', { name: 'افزودن به پوشه' });
  await add.click();
  await expect(picker.getByLabel('نام پوشه')).toHaveCount(0);
  await expect(submit).toBeDisabled();
  await expect(files).toHaveCount(20);
  await files.first().click();
  await picker.getByRole('button', { name: 'بستن' }).click();
  const members = page.locator('.folder-item');
  await expect(members).toHaveCount(1);
  await page.setViewportSize({ width: 320, height: 568 });
  await add.click();
  await expect(submit).toBeDisabled();
  await files.first().click();
  await picker.getByRole('button', { name: 'صفحه ۲', exact: true }).click();
  await expect(files).toHaveCount(2);
  await files.last().click();
  await picker.getByLabel('جستجوی فایل').fill('۱۱۰ متری');
  await expect(files).toHaveCount(0);
  await expect(picker.locator('.folder-count')).toContainText('۲ انتخاب شده');
  await submit.click();
  await expect(members).toHaveCount(3);
  await page.reload();
  await expect(members).toHaveCount(3);
  await expect(members.filter({ hasText: '۱۱۰ متری' })).toHaveCount(1);
  await button('ویرایش پوشه بازدید فردا').click();
  await expect(button('بنفش')).toHaveAttribute('aria-pressed', 'true');
});

test('personal folders group existing files across pages without moving or deleting the files', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/import');
  const csv = ['نوع معامله,محله,متراژ,قیمت کل', ...Array.from({ length: 24 }, (_, i) => 'فروش,ونک,' + (80 + i) + ',۵ میلیارد')].join('\n');
  await page.locator('input[type=file]').setInputFiles({ name: 'group.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const cards = page.locator('.fl-res .pcard');
  await button('ثبت ۲۴ فایل').click();
  await button('صفحه ۲').click();
  await expect(cards).toHaveCount(4);
  const folders = page.locator('.fl-folders');
  const files = page.locator('.mtab').getByRole('link', { name: 'فایل‌ها' });
  const items = page.locator('.folder-item');
  await folders.click();
  await expect(page).toHaveURL(/\/folders$/);
  await expect(page.getByText('هنوز پوشه‌ای نساخته‌اید')).toBeVisible();
  await page.goBack();
  await expect(cards).toHaveCount(4);
  await folders.click();
  await button('پوشه جدید').click();
  const preview = page.locator('.folder-palette img');
  const tint = page.locator('.folder-palette feColorMatrix');
  const green = await tint.getAttribute('values');
  await button('بنفش').click();
  await expect(button('بنفش')).toHaveAttribute('aria-pressed', 'true');
  await expect(tint).not.toHaveAttribute('values', green!);
  const violet = await tint.getAttribute('values');
  await page.getByLabel('نام پوشه').fill('  بازدید  ');
  await expect.poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  const search = page.getByLabel('جستجوی فایل');
  for (const area of ['۸۰', '۱۰۳']) {
    await search.fill(area + ' متری');
    const option = page.locator('.folder-file');
    await expect(option).toHaveCount(1);
    await expect(option.locator('.folder-file-cover img')).toBeVisible();
    await option.locator('.folder-file-title').click();
    await expect(option.getByRole('checkbox')).toBeChecked();
    await expect(option).toHaveAttribute('data-selected', 'true');
  }
  await expect(page.locator('.folder-count')).toContainText('۲ انتخاب شده');
  await button('ذخیره پوشه').click();
  await expect(page.locator('.folder-open feColorMatrix')).toHaveAttribute('values', violet!);
  await expect.poll(() => page.locator('.folder-open .folder-art').evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThan(130);
  await page.getByRole('button', { name: /^بازدید.*۲ فایل/ }).click();
  await expect(items).toHaveCount(2);
  await expect(page).toHaveURL(/\/folders\/[\w-]+$/);
  const folderUrl = page.url();
  await expect(page.locator('.fl-res, .fl-head')).toHaveCount(0);
  await page.reload();
  await expect(items).toHaveCount(2);
  const folderSearch = page.getByLabel('جستجو در این پوشه');
  await folderSearch.fill('۱۰۳ متری');
  const beforeOpeningFile = await folderSearch.inputValue();
  await expect(items).toHaveCount(1);
  await items.first().click();
  await button('برگشت').click();
  await expect(page).toHaveURL(folderUrl);
  await expect(folderSearch).toHaveValue(beforeOpeningFile);
  await expect(items).toHaveCount(1);
  await folderSearch.clear();
  await expect(items).toHaveCount(2);
  await button('ویرایش پوشه بازدید').click();
  await expect(button('بنفش')).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('رنگ دلخواه').fill('#b21f36');
  await expect(tint).not.toHaveAttribute('values', violet!);
  const custom = await tint.getAttribute('values');
  await page.getByLabel('نام پوشه').fill('منتخب');
  await page.getByRole('checkbox').first().uncheck();
  await button('حذف پوشه').click();
  await button('انصراف').click();
  await button('ذخیره پوشه').click();
  await expect(items).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'منتخب' })).toBeVisible();
  await items.first().click();
  await button('پوشه‌های این فایل').click();
  await expect(button('منتخب')).toHaveAttribute('aria-pressed', 'true');
  await button('پوشه جدید').click();
  await page.getByLabel('نام پوشه').fill('منتخب');
  await expect(button('ذخیره پوشه')).toBeDisabled();
  await button('آبی').click();
  await page.getByLabel('نام پوشه').fill('ویژه');
  await button('ذخیره پوشه').click();
  await expect(page.locator('.folders')).toHaveCount(0);
  await button('پوشه‌های این فایل').click();
  const choices = page.locator('.folder-pick[aria-pressed=true]');
  await expect(choices).toHaveCount(2);
  const [firstChoice, secondChoice] = await choices.evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()));
  expect(firstChoice.y).toBe(secondChoice.y);
  expect(firstChoice.left).toBeGreaterThan(secondChoice.right);
  await button('ویژه').click();
  await expect(page.locator('.folders')).toHaveCount(0);
  await button('پوشه‌های این فایل').click();
  await expect(button('ویژه')).toHaveAttribute('aria-pressed', 'false');
  await expect(button('منتخب')).toHaveAttribute('aria-pressed', 'true');
  await button('ویژه').click();
  await expect(page.locator('.folders')).toHaveCount(0);
  await button('برگشت').click();
  await expect(items).toHaveCount(1);
  await button('بازگشت به پوشه‌ها').click();
  await page.getByRole('button', { name: /بدون پوشه.*۲۳ فایل/ }).click();
  await expect(page).toHaveURL(/\/folders\/unfiled$/);
  await expect(button('افزودن فایل به پوشه')).toHaveCount(0);
  await expect(items).toHaveCount(20);
  await button('صفحه ۲').click();
  await expect(items).toHaveCount(3);
  await items.last().click();
  await button('برگشت').click();
  await expect(items).toHaveCount(3);
  await button('بازگشت به پوشه‌ها').click();
  await expect(page).toHaveURL(/\/folders$/);
  await page.reload();
  await expect(page.locator('.folder-open').filter({ hasText: 'منتخب' }).locator('feColorMatrix')).toHaveAttribute('values', custom!);
  for (const width of [320, 390, 1024, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.getByRole('heading', { name: 'پوشه‌ها' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await expect(page.locator('.folder-tile').first()).toBeInViewport();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await button('ویرایش پوشه منتخب').click();
  await button('حذف پوشه').click();
  await button('حذف پوشه').click();
  await expect(page.locator('.folder-tile')).toHaveCount(1);
  await files.click();
  await expect(cards).toHaveCount(20);
  await expect(page.locator('.fl-pages')).toContainText('از ۲۴ فایل');
  await folders.click();
  await page.getByRole('button', { name: /^ویژه/ }).click();
  await expect(items).toHaveCount(1);
  await files.click();
  await expect(cards).toHaveCount(20);
});

test('personal folders are one tap away on Today, in the sidebar and in the phone menu', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 860 });
  await page.goto('/');
  const shortcut = page.getByRole('region', { name: 'پوشه‌های من' });
  await expect(shortcut.getByRole('link', { name: /پوشه‌های من/ })).toBeInViewport();
  const side = page.locator('.side').getByRole('link', { name: 'پوشه‌ها' });
  await side.click();
  await page.getByRole('button', { name: 'پوشه جدید' }).click();
  await page.getByLabel('نام پوشه').fill('اجاره ونک');
  await page.getByRole('button', { name: 'ذخیره پوشه' }).click();
  await expect(page.locator('.folder-open')).toBeVisible();
  await page.locator('.side').getByRole('link', { name: 'امروز' }).click();
  const direct = shortcut.getByRole('link', { name: /اجاره ونک/ });
  await expect(direct).toBeInViewport();
  await direct.click();
  await expect(side).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'اجاره ونک' })).toBeVisible();
  await expect(page.getByText('این پوشه خالی است')).toBeVisible();
  await page.goBack();
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(direct).toBeInViewport();
  await direct.click();
  await expect(page.getByRole('heading', { name: 'اجاره ونک' })).toBeVisible();
  await page.getByRole('button', { name: 'بازگشت به پوشه‌ها' }).click();
  await expect(page).toHaveURL(/\/folders$/);
  await page.locator('.mtab').getByRole('link', { name: 'بخش‌ها' }).click();
  await page.getByRole('navigation', { name: 'بخش‌ها' }).getByRole('link', { name: 'پوشه‌ها' }).click();
  await expect(page.locator('.folder-open')).toBeVisible();
  await page.goto('/folders/no-longer-present');
  await expect(page).toHaveURL(/\/folders$/);
  await expect(page.locator('.folder-item, .fl-res')).toHaveCount(0);
});
