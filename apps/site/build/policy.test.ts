import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { guides } from './guides';
import { platformScript } from './home';
import { navigationScript } from './navigation';
import { magazinePolicy, protectStaticPage } from './policy';
import { renderTestPage } from './testPage';

const boot = [platformScript, navigationScript];

it('places the policy before resources and allows exactly the two trusted boot scripts', () => {
  for (const page of ['home' as const, ...guides, '404' as const]) {
    const html = protectStaticPage(renderTestPage(page), page === '404' ? [] : boot, false);
    const meta = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
    expect(meta?.index).toBeLessThan(html.search(/<(?:script|link|style)\b/));
    const policy = meta![1]!;
    const scripts = policy.split('; ').find((item) => item.startsWith('script-src '));
    const allowed = page === '404' ? [] : boot.map((tag) => {
      const code = tag.slice(tag.indexOf('>') + 1, tag.lastIndexOf('<'));
      return "'sha256-" + createHash('sha256').update(code).digest('base64') + "'";
    });
    expect(scripts).toBe(["script-src 'self'", ...allowed].join(' '));
    expect(policy).toContain("connect-src 'self'");
    expect(policy).toContain("img-src 'self' data: https://trustseal.enamad.ir");
    expect(policy).not.toContain('google');
  }
  expect(() => protectStaticPage(renderTestPage('home'), [platformScript], false)).toThrow('Unexpected landing script');
});

it('keeps magazine execution separate from optional landing analytics', () => {
  const mag = magazinePolicy('sample');
  expect(mag).toContain("script-src 'self' 'nonce-sample';");
  expect(mag).toContain("frame-ancestors 'none'");
  expect(mag).toContain("media-src 'self'");
  expect(mag).not.toContain('google');
  const analytics = protectStaticPage(renderTestPage('home'), boot, true);
  expect(analytics).toContain("script-src 'self' https://www.googletagmanager.com");
  for (const value of [mag, analytics]) {
    for (const directive of ['default-src', 'base-uri', 'form-action', 'frame-src', 'object-src', 'script-src-attr']) {
      expect(value).toContain(directive + " 'none'");
    }
  }
});
