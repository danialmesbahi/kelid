import type { Page } from '@playwright/test';

// No geodata or external requests in form tests, even with the inline map mounted.
export async function mockMapTiles(page: Page) {
  await page.route('https://tiles.openfreemap.org/**', (route) =>
    route.request().url().endsWith('/planet')
      ? route.fulfill({ json: { tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/{z}/{x}/{y}.pbf'], maxzoom: 14 } })
      : route.fulfill({ contentType: 'application/x-protobuf', body: Buffer.alloc(0) }),
  );
}
