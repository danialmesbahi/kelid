import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderTestPage } from './testPage';
import { heroArt, heroPreload, jsonLd } from './render';

const template = renderTestPage('home');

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
  const metadata = jsonLd({ site, app: '', windows: '', mac: '' }, '۱۴');

  it('keeps the landing copy and video metadata on the current brand', () => {
    for (const html of [template, metadata, renderTestPage('404')]) {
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

it('offers the free trial without a public plan selector or price links', () => {
  expect(template).toContain('<span>۱۴ روز رایگان</span> با بوملک');
  expect(template).toContain('href="#trial">۱۴ روز رایگان</a>');
  expect(template).toContain('href="https://app.boomelk.ir">شروع رایگان در وب');
  expect(template).toContain('href="https://app.boomelk.ir">شروع ۱۴ روز رایگان');
  expect(template).not.toMatch(/تومان|تعرفه|قیمت اشتراک|دیدن قیمت|pricing|name="period"|data-plan-icon/);
});

describe('landing page downloads', () => {
  it('identifies the Safari installation as the PWA on every download button and in the guide', () => {
    const buttons = Array.from(template.matchAll(/(?:data-dev="ios"|popovertarget="ios-guide")>(.*?)<\/(?:a|button)>/g), (m) => m[1]);
    expect(buttons).toHaveLength(3);
    for (const label of buttons) expect(label).toContain('نسخه PWA');
    expect(template).toMatch(/<h3 id="iosg-t">.*نسخه PWA<\/h3>/);
    expect(renderTestPage('404')).toContain('نسخه PWA و اندروید');
  });

  it('links each Android button directly to the offline APK', () => {
    const html = renderTestPage('home', true);
    expect(html.match(/href="\/download\/Boomelk-preview\.apk" download="Boomelk-preview\.apk"/g)).toHaveLength(3);
    expect(html).toContain('این نسخه آزمایشی است');
    expect(html).not.toContain('{{android');
    expect(html).toContain('popovertarget="ios-guide"');
  });

  it('labels the web option honestly when no APK is included', () => {
    const html = renderTestPage('home');
    expect(html).not.toContain('.apk');
    expect(html).not.toContain('{{android');
    expect(html).toMatch(/dl-and" href="https:\/\/app\.boomelk\.ir\/\?install=android">.*نصب نسخه وب اندروید<\/a>/);
  });
});

describe('custom 404', () => {
  it('keeps navigation, styles and footer but omits landing content and tracking metadata', () => {
    const page = renderTestPage('404', true);
    expect(page).toContain('name="robots" content="noindex"');
    expect(page).toContain('class="hdr"');
    expect(page).toContain('id="menu" popover');
    expect(page).toContain('href="/trial"');
    expect(page).toContain('href="/download-phone"');
    expect(page).toContain('class="ftr-enamad"');
    expect(page).toContain('class="ftr"');
    expect(page).toContain('class="lost-number"');
    expect(page).toContain('صفحه‌ای با این نشانی پیدا نشد');
    expect(page).toContain('class="lost-home" href="/"');
    expect(page).not.toMatch(/<a\b[^>]*href="#|<script|rel="canonical"|class="hero"/);
  });
});
