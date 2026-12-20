import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it, vi } from 'vitest';
import { build } from 'vite';
import { DEFAULT_CATALOG, TRIAL_DAYS } from '../../../packages/core/src/plans';
import { home, pageMeta, siteOrigin } from './seo';

const site = 'https://boomelk.ir';

it('builds the eNamad verification tag and title while keeping branded social and structured metadata', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'boomelk-site-'));
  const read = (file: string) => readFileSync(join(dir, file), 'utf8');
  try {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VITE_SITE_URL', site);
    vi.stubEnv('VITE_SITE_APP_URL', 'https://app.boomelk.ir');
    vi.stubEnv('VITE_SITE_API_URL', 'https://api.boomelk.ir');
    vi.stubGlobal('fetch', async () => Response.json({ ...DEFAULT_CATALOG, trialDays: TRIAL_DAYS }));
    await build({
      root: fileURLToPath(new URL('../', import.meta.url)),
      mode: 'web-launch',
      logLevel: 'error',
      build: { outDir: dir, copyPublicDir: false },
    });

    const pages = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.html'));
    expect(pages.sort()).toEqual(['404.html', 'index.html']);
    expect(read('404.html')).toContain('name="robots" content="noindex"');
    expect(read('404.html')).not.toContain('name="enamad"');
    const robots = read('robots.txt');
    expect(robots).toContain('User-agent: OAI-SearchBot');
    expect(robots).toContain('User-agent: *\nAllow: /');
    expect(robots).toContain('Sitemap: ' + site + '/sitemap.xml');
    expect(Array.from(read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g), (m) => m[1])).toEqual([site + '/']);

    const html = read('index.html');
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toContain('<title>30260260</title>');
    expect(html).toContain(`property="og:title" content="${home.title}"`);
    expect(html).toContain(`name="description" content="${home.description}"`);
    expect(html).toContain(`name="keywords" content="${home.keywords.join(', ')}"`);
    expect(html).toContain(`rel="canonical" href="${site}/"`);
    expect(html).toContain('name="robots" content="index, follow');
    expect(html.match(/name="enamad"/g)).toHaveLength(1);
    expect(html.match(/<head>[\s\S]*?<\/head>/)?.[0]).toContain('<meta name="enamad" content="30260260" />');
    expect(html).toContain('id="security"');
    expect(html).toContain('/art/privacy-320.webp');
    expect(html).toContain('/art/privacy-960.webp');
    expect(html).toContain('امنیت اطلاعات و حریم خصوصی');
    expect(html).toContain('<h3>چطور یک فایل یا مشتری را فقط خودم ببینم؟</h3>');
    expect(html).not.toMatch(/localhost|{{|<!--@|noindex|href="\/guides/);
    for (const platform of ['windows', 'mac', 'android']) {
      expect(html).toContain('href="https://app.boomelk.ir/?install=' + platform + '"');
    }
    const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]!;
    const graph = JSON.parse(json)['@graph'];
    expect(graph).toContainEqual(expect.objectContaining({ '@type': 'WebPage', name: home.title, description: home.description }));
    expect(graph).toContainEqual(expect.objectContaining({ '@type': 'SoftwareApplication', keywords: home.keywords }));
    expect(graph).toContainEqual(expect.objectContaining({
      '@type': 'FAQPage',
      mainEntity: expect.arrayContaining([expect.objectContaining({ name: 'چطور یک فایل یا مشتری را فقط خودم ببینم؟' })]),
    }));
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);

it('validates site origins and keeps previews out of search', () => {
  const tags = pageMeta('https://preview.example', false);
  for (const meta of [tags, pageMeta(site, false), pageMeta('https://preview.example', true)]) {
    expect(meta).toContain(`<title>${home.title}</title>`);
    expect(meta).not.toContain('name="enamad"');
  }
  expect(tags).toContain('name="robots" content="noindex"');
  for (const url of [site + '?debug', site + '/pricing', 'ftp://boomelk.ir', 'https://user@boomelk.ir']) {
    expect(() => siteOrigin(url)).toThrow();
  }
});
