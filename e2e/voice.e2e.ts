import { expect, test } from '@playwright/test';

for (const mode of ['manual', 'deadline'] as const) {
  test('phone voice fills the form after ' + mode + ' stop, but never on cancel', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      localStorage.setItem('kelid.welcomed', 'true');
      localStorage.setItem('kelid.demo.accounts', JSON.stringify({ '09120000038': { name: 'سارا', office: 'دفتر نمونه', password: 'demo-login-38' } }));
    });
    await page.goto('http://localhost:5277/');
    await page.getByRole('button', { name: 'ورود با رمز عبور', exact: true }).click();
    await page.locator('input[type=tel]').fill('09120000038');
    await page.locator('input[type=password]').fill('demo-login-38');
    await page.getByRole('button', { name: 'ورود', exact: true }).click();
    await expect(page.getByText('ورود موفق', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('region', { name: 'برنامه امروز' })).toBeVisible();
    await page.goto('http://localhost:5277' + (mode === 'deadline' ? '/add' : '/clients/new'));
    await expect(page.locator('.vf')).toBeVisible();
    await page.clock.install();
    // No microphone. The recorder emits its only chunk asynchronously *after* stop.
    await page.evaluate(async (source) => {
      const { encodeWav } = await import(source);
      const data = encodeWav(new Float32Array(16_000).fill(0.1));
      navigator.mediaDevices.getUserMedia = async () => new MediaStream();
      class Recorder {
        static isTypeSupported() { return true; }
        state = 'inactive';
        mimeType = 'audio/wav';
        ondataavailable!: (e: { data: Blob }) => void;
        onstop!: () => void;
        start() { this.state = 'recording'; }
        stop() {
          if (this.state !== 'recording') throw new Error('duplicate stop');
          this.state = 'inactive';
          setTimeout(() => {
            this.ondataavailable({ data });
            this.onstop();
          }, 100);
        }
      }
      Object.defineProperty(window, 'MediaRecorder', { value: Recorder });
    }, '/src/voice/wav.ts');
    const assistant = page.locator('.vf');
    const mic = assistant.getByRole('button', { name: 'با صدا بگویید' });
    const finish = assistant.getByRole('button', { name: 'تمام شد' });
    const processing = assistant.getByRole('status').filter({ hasText: 'در حال پردازش صدا' });
    const timer = assistant.getByRole('progressbar', { name: 'زمان ضبط صدا' });
    const text = assistant.locator('textarea');
    await mic.click();
    await expect(timer).toHaveAttribute('aria-valuemax', '55');
    await page.clock.fastForward(1500);
    await expect(timer).toHaveAttribute('aria-valuenow', '1');
    await assistant.getByRole('button', { name: 'لغو' }).click();
    await expect(timer).toHaveCount(0);
    await page.clock.fastForward(56_000);
    await expect(text).toHaveValue('');
    await mic.click();
    await expect(finish).toBeVisible();
    await expect(timer).toHaveAttribute('aria-valuenow', '0');
    await expect(assistant.getByText('۰ از ۵۵ ثانیه')).toBeVisible();
    await expect(timer).toBeInViewport({ ratio: 1 });
    if (mode === 'deadline') {
      await page.clock.fastForward(27_000);
      await expect(timer).toHaveAttribute('aria-valuetext', '۲۷ از ۵۵ ثانیه');
      const fraction = await timer.evaluate((el) => el.firstElementChild!.getBoundingClientRect().width / el.getBoundingClientRect().width);
      expect(fraction).toBeCloseTo(27 / 55, 2);
      await page.clock.fastForward(27_000);
      await expect(assistant.getByText('۵۴ از ۵۵ ثانیه')).toBeVisible();
      await expect(assistant.locator('.vf-rec')).toHaveAttribute('data-ending', 'true');
      await expect(finish).toBeVisible();
      await page.clock.fastForward(1000);
    } else {
      await page.clock.fastForward(2000);
      await finish.click();
    }
    await expect(processing).toBeInViewport();
    await expect(timer).toHaveCount(0);
    if (mode === 'deadline') {
      await expect(text).toHaveValue(/سعادت‌آباد/);
      await expect(page.getByRole('textbox', { name: 'متراژ', exact: true })).toHaveValue('120');
    } else {
      await expect(text).toHaveValue(/خانم احمدی/);
      await expect(page.locator('input').and(page.getByRole('textbox', { name: /^نام/ })).first()).toHaveValue('خانم احمدی');
    }
    await expect(processing).toHaveCount(0);
  });
}
