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
    const text = assistant.locator('textarea');
    await mic.click();
    await page.clock.fastForward(1500);
    await assistant.getByRole('button', { name: 'لغو' }).click();
    await page.clock.fastForward(56_000);
    await expect(text).toHaveValue('');
    await mic.click();
    await expect(finish).toBeVisible();
    if (mode === 'deadline') {
      await page.clock.fastForward(54_000);
      await expect(finish).toBeVisible();
      await page.clock.fastForward(1000);
    } else {
      await page.clock.fastForward(2000);
      await finish.click();
    }
    await expect(processing).toBeInViewport();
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
