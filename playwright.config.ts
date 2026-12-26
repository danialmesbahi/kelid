import { defineConfig, devices } from '@playwright/test';

/**
 * تست سرتاسری روی خروجی ساخته‌شدهٔ وب (همان چیزی که کاربر می‌گیرد): npm run e2e
 * دیتابیس وب روی OPFS است؛ هر تست زمینهٔ مرورگر تازه و دیتابیس خالی دارد.
 */
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    // Keep local pages independent of the live seal service. The footer tests
    // supply both the successful image and the 403 response via page.route.
    launchOptions: { args: ['--host-resolver-rules=MAP trustseal.enamad.ir ~NOTFOUND'] },
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
    trace: 'retain-on-failure',
    // آشنایی بار اول را رد می‌کند؛ تست خود آشنایی این را خالی می‌کند.
    storageState: { cookies: [], origins: [{ origin: 'http://localhost:4173', localStorage: [{ name: 'kelid.welcomed', value: 'true' }] }] },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npm run build -w @kelid/web -- --mode e2e && npm run preview -w @kelid/web -- --outDir dist-e2e --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      // پنل با دادهٔ نمونه روی پورتی جدا از پنل واقعی اجرا می‌شود.
      command: 'npm run dev -w @kelid/admin -- --port 5275',
      env: { VITE_ADMIN_API_URL: 'demo' },
      url: 'http://localhost:5275',
      reuseExistingServer: false,
    },
    {
      command: 'npm run dev -w @kelid/site -- --port 5276',
      env: { VITE_SITE_API_URL: 'http://localhost:5275/__demo' },
      url: 'http://localhost:5276',
      reuseExistingServer: false,
    },
    {
      command: 'npm run dev -w @kelid/web -- --port 5277',
      env: { VITE_KELID_API_URL: 'demo', VITE_E2E_OTP: '123456', VITE_DEMO_CATALOG_URL: 'http://localhost:5275/__demo' },
      url: 'http://localhost:5277',
      reuseExistingServer: false,
    },
  ],
});
