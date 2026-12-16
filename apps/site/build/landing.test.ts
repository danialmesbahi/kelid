import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { androidLinks } from './android';
import { notFoundHtml } from './notFound';

const template = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

describe('landing page downloads', () => {
  it('identifies the Safari installation as the PWA on every download button and in the guide', () => {
    const links = Array.from(template.matchAll(/(?:data-dev="ios"|popovertarget="ios-guide")>([^<]*)</g), (m) => m[1]);
    expect(links).toHaveLength(4);
    for (const label of links) expect(label).toContain('نسخه PWA');
    expect(template).toMatch(/<h3 id="iosg-t">[^<]*نسخه PWA<\/h3>/);
    expect(notFoundHtml(template)).toContain('نسخه PWA و اندروید');
  });

  it('links each Android button directly to the offline APK', () => {
    const html = androidLinks(template, true);
    expect(html.match(/href="\/download\/Boomelk-preview\.apk" download="Boomelk-preview\.apk"/g)).toHaveLength(4);
    expect(html).toContain('این نسخه آزمایشی است');
    expect(html).not.toContain('{{android');
    expect(html).toContain('popovertarget="ios-guide"');
  });

  it('labels the web option honestly when no APK is included', () => {
    const html = androidLinks(template, false);
    expect(html).not.toContain('.apk');
    expect(html).not.toContain('{{android');
    expect(html).toContain('dl-and" href="{{app}}/?install=android">{{brand:and}}نصب نسخه وب اندروید');
  });
});

describe('custom 404', () => {
  it('keeps navigation, styles and footer but omits landing content and tracking metadata', () => {
    const page = notFoundHtml(androidLinks(template, true));
    expect(page).toContain('name="robots" content="noindex"');
    expect(page).toContain('class="hdr"');
    expect(page).toContain('id="menu" popover');
    expect(page).toContain('href="/pricing"');
    expect(page).toContain('href="/download/Boomelk-preview.apk"');
    expect(page).toContain('class="ftr"');
    expect(page).toContain('class="lost-number"');
    expect(page).toContain('صفحه‌ای با این نشانی پیدا نشد');
    expect(page).toContain('class="lost-home" href="/"');
    expect(page).not.toMatch(/<a\b[^>]*href="#|<script|rel="canonical"|class="hero"/);
  });
});
