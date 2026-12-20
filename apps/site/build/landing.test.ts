import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CATALOG } from '../../../packages/core/src/plans';
import { androidLinks } from './android';
import { notFoundHtml } from './notFound';
import { heroArt, heroPreload, jsonLd } from './render';

const template = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

it('shares content-versioned hero sources between preload, AVIF and WebP fallback', () => {
  const picture = heroArt();
  const preload = heroPreload();
  const files = Array.from(picture.matchAll(/(\/art\/hero-[\w-]+\.(avif|webp))\?v=([a-f0-9]{12}) \d+w/g));
  expect(files).toHaveLength(12);
  for (const [, path, format, version] of files) {
    const bytes = readFileSync(new URL(`../public${path}`, import.meta.url));
    expect(createHash('sha256').update(bytes).digest('hex').slice(0, 12)).toBe(version);
    if (format === 'avif') expect(preload).toContain(`${path}?v=${version}`);
    else expect(preload).not.toContain(path);
  }
});

describe('Boomelk landing film', () => {
  const site = 'https://boomelk.ir';
  const metadata = jsonLd({ site, app: '', windows: '', mac: '', api: '' }, DEFAULT_CATALOG);

  it('keeps the landing copy and video metadata on the current brand', () => {
    for (const html of [template, metadata, notFoundHtml(template)]) {
      expect(html).toContain('بوملک');
      expect(html).not.toMatch(/k[ei]lid|[کك]ل[یي]د/i);
    }
  });

  it('versions every mobile and desktop source by its file content, including the search preview', () => {
    for (const layout of ['', '-m']) {
      for (const codec of ['-av1', '-hevc', '']) {
        const path = `/ai/film${layout}${codec}.mp4`;
        const film = readFileSync(new URL(`../public${path}`, import.meta.url));
        const version = createHash('sha256').update(film).digest('hex').slice(0, 12);
        const src = `${path}?v=${version}`;
        expect(template).toContain(`<source src="${src}"`);
        if (!layout && !codec) expect(metadata).toContain(`"contentUrl":"${site}${src}"`);
      }
    }
  });
});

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
