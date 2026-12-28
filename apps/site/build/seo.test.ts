import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it, vi } from 'vitest';
import { build, preview } from 'vite';
import { home, pageMeta, siteOrigin } from './seo';
import { guidePath, guides } from './guides';

const site = 'https://boomelk.ir';
const root = fileURLToPath(new URL('../', import.meta.url));

// Check the public HTML as served, before scripts run or replace links.
async function checkLandingPreview(outDir: string, paths: string[]) {
  const server = await preview({
    root, mode: 'preview-launch', logLevel: 'error', build: { outDir },
    preview: { host: '127.0.0.1', port: 0 },
  });
  try {
    const addr = server.httpServer.address();
    if (!addr || typeof addr === 'string') throw new Error('Missing local preview port');
    const origin = 'http://127.0.0.1:' + addr.port;
    for (const path of ['/30260260.txt', '/۳۰۲۶۰۲۶۰.txt']) {
      const file = await fetch(origin + path, { redirect: 'manual' });
      expect(file.status, path).toBe(404);
    }
    for (const path of ['/pricing', '/pricing/']) {
      const moved = await fetch(origin + path + '?from=old', { redirect: 'manual' });
      expect(moved.status).toBe(301);
      expect(moved.headers.get('location')).toBe('/trial?from=old');
    }
    const links = new Set<string>();
    const assets = new Set<string>();
    for (const path of ['/', ...paths]) {
      if (path !== '/') {
        const alias = await fetch(origin + path + 'index.html?from=link', { redirect: 'manual' });
        expect(alias.status).toBe(301);
        expect(alias.headers.get('location')).toBe(path + '?from=link');
      }
      const response = await fetch(origin + path, { redirect: 'manual' });
      expect(response.status, path).toBe(200);
      const html = await response.text();
      expect(html).toContain('rel="canonical" href="' + site + path + '"');
      expect(html).toContain('<link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png">');
      expect(html).toMatch(/<footer\b[\s\S]*?بوملک \(Boomelk\) نرم‌افزار فایلینگ و مدیریت مشتریان \(CRM\)/);
      const footer = html.match(/<footer\b[\s\S]*?<\/footer>/)?.[0] ?? '';
      expect(footer.match(/href="https:\/\/www\.instagram\.com\/boomelk\.ir\/"/g)).toHaveLength(1);
      const socials = footer.match(/<nav class="ftr-socials"[^>]*>[\s\S]*?<\/nav>/)?.[0] ?? '';
      const instagram = socials.match(/<a href="https:\/\/www\.instagram\.com\/boomelk\.ir\/"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? '';
      expect(instagram).toContain('aria-label="بوملک در اینستاگرام @boomelk.ir');
      expect(socials).not.toContain('href="/mag/"');
      expect(footer.match(/href="\/mag\/"/g)).toHaveLength(1);
      expect(instagram).toContain('<svg');
      expect(socials.replace(/<[^>]+>/g, '').trim()).toBe('');
      expect(html.match(/<h1\b/g), path).toHaveLength(1);
      expect(html).not.toContain('noindex');
      for (const [, href] of html.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) {
        const link = new URL(href!, site + path);
        if (link.origin !== site) continue;
        if (link.hash && link.pathname === path) expect(html).toContain('id="' + link.hash.slice(1) + '"');
        links.add(link.pathname);
      }
      for (const [, src] of html.matchAll(/<(?:img|source|video|script|link)\b[^>]*?\s(?:src|poster|href)="(\/[^"]+)"/g)) {
        assets.add(new URL(src!, site).pathname);
      }
      for (const [, set] of html.matchAll(/\s(?:imagesrcset|srcset)="([^"]+)"/g)) {
        for (const entry of set!.split(',')) assets.add(new URL(entry.trim().split(' ')[0]!, site).pathname);
      }
    }
    for (const path of links) {
      const response = await fetch(origin + path, { method: 'HEAD', redirect: 'manual' });
      expect(response.status, path).toBe(200);
    }
    for (const asset of assets) {
      expect(existsSync(join(outDir, asset)) || existsSync(join(root, 'public', asset)), asset).toBe(true);
    }
  } finally {
    await server.close();
  }
}

it('identifies Boomelk without publishing temporary domain verification tags or files', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'boomelk-site-'));
  const read = (file: string) => readFileSync(join(dir, file), 'utf8');
  try {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VITE_SITE_GA_ID', '');
    vi.stubEnv('VITE_SITE_URL', site);
    vi.stubEnv('VITE_SITE_APP_URL', 'https://app.boomelk.ir');
    vi.stubEnv('VITE_SITE_API_URL', 'https://api.boomelk.ir');
    const requests = vi.fn();
    vi.stubGlobal('fetch', requests);
    await build({
      root,
      mode: 'web-launch',
      logLevel: 'error',
      build: { outDir: dir, copyPublicDir: false },
    });

    expect(requests).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    const pages = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.html'));
    const paths = guides.map(guidePath);
    expect(new Set(paths).size).toBe(3);
    await checkLandingPreview(dir, [...paths, '/mag/']);
    expect(pages.map((p) => p.replaceAll('\\', '/')).sort()).toEqual(['404.html', 'index.html', 'mag/index.html', ...paths.map((p) => p.slice(1) + 'index.html')].sort());
    const sealQuery = 'id=9337962&amp;Code=i7JVsFDlWRrWfBlLYnizR1T6THrceqIp';
    for (const page of pages) {
      const source = read(page);
      expect(source, page).not.toMatch(/href="[/#]pricing|قیمت اشتراک|AggregateOffer|priceCurrency|"offers"|pricing-live|data-plan-icon/);
      expect(source, page).toContain('۱۴ روز استفاده رایگان');
      expect(source, page).toContain(`href="https://trustseal.enamad.ir/?${sealQuery}"`);
      expect(source, page).toContain(`src="https://trustseal.enamad.ir/logo.aspx?${sealQuery}"`);
      expect(source, page).toContain('alt="استعلام اینماد بوملک"');
      expect(source.match(/trustseal\.enamad\.ir\/logo\.aspx/g), page).toHaveLength(1);
    }
    expect(read('404.html')).toContain('name="robots" content="noindex"');
    expect(read('404.html')).not.toContain('name="enamad"');
    const robots = read('robots.txt');
    expect(robots).toContain('User-agent: OAI-SearchBot');
    expect(robots).toContain('User-agent: *\nAllow: /');
    expect(robots).toContain('Sitemap: ' + site + '/sitemap.xml');
    expect(robots).toContain('Sitemap: ' + site + '/mag/sitemap.xml');
    expect(Array.from(read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g), (m) => m[1])).toEqual([site + '/', ...paths.map((path) => site + path), site + '/mag/']);

    const html = read('index.html');
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toContain(`<title>${home.title}</title>`);
    expect(home.title).toContain('بوملک');
    expect(html).not.toMatch(/30260260|۳۰۲۶۰۲۶۰/);
    expect(html).toContain(`property="og:title" content="${home.title}"`);
    expect(html).toContain(`name="description" content="${home.description}"`);
    expect(html).toContain(`name="keywords" content="${home.keywords.join(', ')}"`);
    expect(html).toContain(`rel="canonical" href="${site}/"`);
    expect(html).toContain('name="robots" content="index, follow');
    expect(html).not.toContain('name="enamad"');
    expect(html).toContain('id="security"');
    expect(html).toContain('/art/privacy-320.webp');
    expect(html).toContain('/art/privacy-960.webp');
    expect(html).toContain('امنیت اطلاعات و حریم خصوصی');
    expect(html).toContain('<h3>چطور یک فایل یا مشتری را فقط خودم ببینم؟</h3>');
    expect(html).not.toMatch(/localhost|{{|<!--@|noindex/);
    const publisher = expect.objectContaining({
      '@type': 'Organization', '@id': site + '/#org', name: 'بوملک', alternateName: 'Boomelk',
      url: site + '/', logo: site + '/icons/icon-192.png', sameAs: ['https://www.instagram.com/boomelk.ir/'],
    });
    const software = {
      '@id': site + '/#software', name: 'بوملک', alternateName: expect.arrayContaining(['Boomelk']),
      url: site + '/', description: home.description,
    };
    for (const guide of guides) {
      const path = guidePath(guide);
      const article = read(path.slice(1) + 'index.html');
      expect(path).toMatch(/^\/guides\/[a-z-]+\/$/);
      expect(html).toContain(`class="guide-link" href="${path}"`);
      expect(article).toContain('<style>');
      expect(article).not.toContain('rel="stylesheet"');
      expect(article).not.toContain('href="' + path.slice(0, -1) + '.html"');
      expect(html).toContain(`href="${path}"`);
      expect(article).toContain(`<title>${guide.title} | بوملک</title>`);
      expect(article).not.toContain('name="enamad"');
      expect(article).toContain(`<h1>${guide.title}</h1>`);
      expect(article).toContain(`name="description" content="${guide.description}"`);
      expect(article).toContain(`rel="canonical" href="${site}${path}"`);
      expect(article).toContain(`property="og:url" content="${site}${path}"`);
      const image = guide.slug === 'voice-listing' ? '/ai/poster.jpg' : '/art/' + guide.image + '-860.webp';
      expect(article).toContain(`property="og:image" content="${site}${image}"`);
      expect(existsSync(join(root, 'public', image))).toBe(true);
      expect(article).toContain('name="robots" content="index, follow');
      expect(article).not.toMatch(/localhost|{{|<!--@|noindex|<script src=|googletagmanager/);
      for (const selector of [/<header\b[\s\S]*?(?=<main\b)/, /<footer\b[\s\S]*?<\/footer>/, /<aside class="iosg"[\s\S]*?<\/aside>/]) {
        // Compare full markup, allowing for cross-page links and the local scroll target.
        const markup = (source: string) => source.match(selector)![0].replace(/href="[^"]*"/g, 'href');
        expect(markup(article)).toBe(markup(html));
      }
      expect(article).toContain('class="ftr-up" href="#top"');
      expect(article).toContain('class="btn hdr-cta" href="/download"');
      expect(article).toContain('<script data-navigation>');
      const data = JSON.parse(article.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]!);
      expect(data['@graph']).toContainEqual(expect.objectContaining({
        '@type': 'Article', headline: guide.title, mainEntityOfPage: site + path, image: site + image,
        publisher: { '@id': site + '/#org' }, about: expect.objectContaining(software),
      }));
      expect(data['@graph']).toContainEqual(expect.objectContaining({ '@type': 'BreadcrumbList' }));
      expect(data['@graph']).toContainEqual(publisher);
      for (const other of paths.filter((p) => p !== path)) expect(article).toContain(`href="${other}"`);
    }
    const js = readdirSync(join(dir, 'assets')).filter((name) => name.endsWith('.js')).map((name) => read('assets/' + name)).join('');
    expect(js).not.toContain('/plans');
    expect(html + js).not.toMatch(/googletagmanager\.com|google-analytics\.com|ga-disable-/);
    for (const platform of ['windows', 'mac', 'android']) {
      expect(html).toContain('href="https://app.boomelk.ir/?install=' + platform + '"');
    }
    const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]!;
    const graph = JSON.parse(json)['@graph'];
    expect(graph).toContainEqual(expect.objectContaining({ '@type': 'WebPage', name: home.title, description: home.description }));
    expect(graph).toContainEqual(publisher);
    expect(graph).toContainEqual(expect.objectContaining({
      '@type': 'WebSite', name: 'بوملک', alternateName: expect.arrayContaining(['Boomelk']), url: site + '/',
    }));
    expect(graph).toContainEqual(expect.objectContaining({ '@type': 'SoftwareApplication', ...software, keywords: home.keywords }));
    const film = graph.find((item: { '@type': string }) => item['@type'] === 'VideoObject');
    expect(film?.uploadDate).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/);
    expect(new Date(film.uploadDate).toISOString()).toBe('2026-12-17T12:27:39.000Z');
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

it('ships the declared high-resolution PNG favicon', () => {
  const png = readFileSync(join(root, 'public/icons/icon-192.png'));
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([192, 192]);
});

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
