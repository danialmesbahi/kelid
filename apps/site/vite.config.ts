import { guidePath, guides } from './build/guides';
import { guideHtml, guideLinks } from './build/guideHtml';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import releaseConfig from '../../scripts/releaseConfig.cjs';
import { pageRoutes } from '../../scripts/pageRoutes.mts';
import { sitePath } from './src/siteRoutes';
import { androidPreview } from './build/android';
import { pageMeta, robots, siteOrigin, sitemap } from './build/seo';
import { missingPage, notFoundHtml } from './build/notFound';
import { toFaDigits } from '../../packages/core/src/persian';
import { DEFAULT_CATALOG, TRIAL_DAYS, type Catalog } from '../../packages/core/src/plans';
import { appDesktop, appShot, brand, cities, desktop, faYear, faqArt, faqHtml, finalArt, heroArt, heroPreload, icon, iphone, jsonLd, mark, menuIcon, offlineArt, pricing, qr, skyline, type SiteConfig } from './build/render';

// همان تصویر جایگزین عکس فایل در برنامه (Cover در packages/ui)
const COVER = '<i class="y t2"></i><i class="y t1"></i><i class="y gd"></i><i class="x fl"></i><i class="x w"></i><i class="x lt"></i><i class="x so"></i>';
const root = fileURLToPath(new URL('.', import.meta.url));

// نشانی‌های عمومی را هنگام انتشار می‌گیریم تا پیش‌نمایش به دامنه‌ای خارج از پروژه وصل نشود.
export default defineConfig(async ({ mode, command }) => {
  const env = loadEnv(mode, root, 'VITE_SITE_');
  if (command === 'build') releaseConfig.client('site', { ...env, NODE_ENV: process.env.NODE_ENV }, mode);
  const webOnly = mode === 'preview-launch' || mode === 'web-launch';
  const windows = env.VITE_SITE_WINDOWS_URL?.trim() ?? '';
  const mac = env.VITE_SITE_MAC_URL?.trim() ?? '';
  const desktop = !webOnly && windows && mac;
  const api = env.VITE_SITE_API_URL ?? (mode === 'development' ? 'http://localhost:3000' : '');
  const cfg: SiteConfig = {
    site: env.VITE_SITE_URL ? siteOrigin(env.VITE_SITE_URL) : '',
    app: (env.VITE_SITE_APP_URL || 'http://localhost:5173').replace(/\/+$/, ''),
    windows: desktop ? windows : '',
    mac: desktop ? mac : '',
    api: api === 'off' ? '' : api.replace(/\/+$/, ''),
  };
  const indexable = command === 'build' && mode !== 'preview-launch';
  const gaId = indexable && mode === 'web-launch' ? env.VITE_SITE_GA_ID?.trim() ?? '' : '';
  if (gaId && !/^G-[A-Z0-9]{10}$/.test(gaId)) throw new Error('Invalid public GA4 measurement ID');
  return {
    appType: 'mpa' as const,
    define: { __SITE_GA_ID__: JSON.stringify(gaId) },
    plugins: [pageRoutes(sitePath), androidPreview(command === 'build' || webOnly), site(cfg, indexable, await catalogFor(mode === 'preview-launch' ? '' : cfg.api))],
    server: { port: 5175, strictPort: true },
    preview: { port: 4175, strictPort: true },
    build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0 },
  };
});

/** پلن‌ها و قیمت‌ها از همان سروری که پنل بوملک عوضشان می‌کند؛ بی سرور (توسعه، CI) فهرست پیش‌فرض. */
type SiteCatalog = Catalog & { trialDays: number };
const offline = { ...DEFAULT_CATALOG, trialDays: TRIAL_DAYS };
async function catalogFor(api: string, fallback = offline): Promise<SiteCatalog> {
  if (!api) return fallback;
  try {
    const r = await fetch(`${api}/plans`, { signal: AbortSignal.timeout(4000) });
    const c = (await r.json()) as SiteCatalog;
    if (r.ok && Array.isArray(c.plans) && c.plans.length && Array.isArray(c.terms) && c.terms.length) return { plans: c.plans, terms: c.terms, trialDays: Number.isInteger(c.trialDays) ? c.trialDays : TRIAL_DAYS };
  } catch {
    /* پایین */
  }
  console.warn(`[site] ${api}/plans unreachable; using the last available catalog`);
  return fallback;
}

function site(cfg: SiteConfig, indexable: boolean, catalog: SiteCatalog): Plugin {
  const parts: Record<string, () => string> = { guides: () => guideLinks(), metadata: () => pageMeta(cfg.site, indexable), skyline, appdesk: appDesktop, heroart: heroArt, heropreload: heroPreload, iphone, desktop, qr: () => qr(`${cfg.site}/download`), cities, offline: offlineArt, final: finalArt, faqart: faqArt, pricing: () => pricing(catalog, cfg.api), faq: faqHtml, jsonld: () => jsonLd(cfg, catalog) };
  const vars: Record<string, string> = { cover: COVER, site: cfg.site, app: cfg.app, appHost: new URL(cfg.app).host, windows: cfg.windows, mac: cfg.mac, menu: menuIcon, year: faYear() };
  return {
    name: 'kelid-site',
    enforce: 'pre',
    configResolved(config) {
      // نشانی QR و فراداده حتی با اجرای هم‌زمان دو پیش‌نمایش باید پورت همان سایت را داشته باشد.
      if (!cfg.site) {
        const port = config.command === 'build' ? config.preview.port : config.server.port;
        cfg.site = `http://localhost:${port}`;
        vars.site = cfg.site;
      }
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = req.url?.split('?', 1)[0];
        const guide = guides.find((page) => guidePath(page) === path);
        if (!path || !guide || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
        try {
          const source = guideHtml(guide, cfg.site, false, '<link rel="stylesheet" href="/src/site.css">');
          const html = await server.transformIndexHtml(path, source);
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(req.method === 'HEAD' ? undefined : html);
        } catch (error) {
          next(error);
        }
      });
      return () => {
        server.middlewares.use(missingPage(async () => notFoundHtml(await server.transformIndexHtml('/index.html', readFileSync(root + 'index.html', 'utf8')))));
      };
    },
    configurePreviewServer(server) {
      const path = resolve(server.config.root, server.config.build.outDir, '404.html');
      const handleMissing = missingPage(() => readFileSync(path, 'utf8'));
      server.middlewares.use((req, res, next) => req.url?.split('?')[0] === '/404.html' ? handleMissing(req, res, next) : next());
      return () => { server.middlewares.use(handleMissing); };
    },
    // پوستهٔ تیره همان توکن‌های .app.dark در kelid.css است، این‌جا با ترجیح سیستم؛ بی اسکریپتی که کلاس بگذارد.
    transform(code, id) {
      if (!id.endsWith('/src/site.css')) return;
      const kelid = readFileSync(fileURLToPath(new URL('../../packages/ui/src/kelid.css', import.meta.url)), 'utf8');
      const dark = /\.app\.dark\{([^}]*)\}/.exec(kelid)?.[1];
      if (!dark) throw new Error('dark tokens not found in kelid.css');
      return code.replace('/*@dark*/', `@media (prefers-color-scheme: dark){.app{${dark}}}`);
    },
    async transformIndexHtml(html, ctx) {
      // در پیش‌نمایش پنل، اولین نمایش کارت‌ها هم باید تازه باشد.
      if (ctx.server && cfg.api.endsWith('/__demo')) catalog = await catalogFor(cfg.api, catalog);
      vars.trial = toFaDigits(catalog.trialDays);
      return html
        .replace(/<!--desktop-only-->([\s\S]*?)<!--\/desktop-only-->/g, cfg.windows ? '$1' : '')
        .replace(/<!--web-only-->([\s\S]*?)<!--\/web-only-->/g, cfg.windows ? '' : '$1')
        .replace(/<!--@(\w+)-->/g, (_, k: string) => {
          const fn = parts[k];
          if (!fn) throw new Error(`unknown part: ${k}`);
          return fn();
        })
        .replace(/\{\{icon:(\w+)(?: ([\w ]+))?\}\}/g, (_, n: string, c?: string) => icon(n, c))
        .replace(/\{\{brand:(\w+)\}\}/g, (_, n: string) => brand(n))
        .replace(/\{\{shot:([\w-]+)\}\}/g, (_, n: string) => appShot(n))
        .replace(/\{\{mark:(\w+)\}\}/g, (_, id: string) => mark(id))
        .replace(/\{\{(\w+)\}\}/g, (_, k: string) => {
          const v = vars[k];
          if (v === undefined) throw new Error(`unknown var: ${k}`);
          return v;
        });
    },
    // سبک‌ها درون HTML می‌روند (یک درخواست کمتر پیش از اولین نقاشی) و فونت پیش‌بارگذاری می‌شود.
    writeBundle(opts) {
      const out = opts.dir ?? `${root}dist`;
      const htmlPath = `${out}/index.html`;
      let html = readFileSync(htmlPath, 'utf8');
      const assets = readdirSync(`${out}/assets`);
      for (const css of assets.filter((a) => a.endsWith('.css'))) {
        const text = readFileSync(`${out}/assets/${css}`, 'utf8').replace(/url\(\.\//g, 'url(/assets/');
        html = html.replace(new RegExp(`<link rel="stylesheet"[^>]*href="/assets/${css.replace(/[.[\]]/g, '\\$&')}"[^>]*>`), `<style>${text}</style>`);
        rmSync(`${out}/assets/${css}`);
      }
      const font = assets.find((a) => a.endsWith('.woff2'));
      if (font) html = html.replace('</title>', `</title>\n<link rel="preload" href="/assets/${font}" as="font" type="font/woff2" crossorigin>`);
      writeFileSync(htmlPath, html);
      const styles = html.match(/<style>[\s\S]*?<\/style>/g)?.join('\n');
      if (!styles) throw new Error('Missing landing CSS for guides');
      mkdirSync(resolve(out, 'guides'), { recursive: true });
      for (const guide of guides) {
        writeFileSync(out + guidePath(guide), guideHtml(guide, cfg.site, indexable, styles));
      }
      writeFileSync(`${out}/404.html`, notFoundHtml(html));
      writeFileSync(`${out}/robots.txt`, robots(cfg.site, indexable));
      writeFileSync(`${out}/sitemap.xml`, sitemap(cfg.site));
    },
  };
}
