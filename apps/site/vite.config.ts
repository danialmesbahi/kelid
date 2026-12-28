import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, normalizePath, type Connect, type Plugin } from 'vite';
import releaseConfig from '../../scripts/releaseConfig.cjs';
import { pageRoutes } from '../../scripts/pageRoutes.mts';
import { sitePath } from './src/siteRoutes';
import { androidPreview, apkAvailable } from './build/android';
import { guidePath, guides } from './build/guides';
import { renderPage, type SitePage } from './build/layout';
import { robots, siteOrigin, sitemap } from './build/seo';
import { protectStaticPage } from './build/policy';
import { platformScript } from './build/home';
import { navigationScript } from './build/navigation';
import { missingPage } from './build/notFound';
import type { SiteConfig } from './build/render';

const root = fileURLToPath(new URL('.', import.meta.url));
const template = normalizePath(resolve(root, 'index.html'));
const pages = new Map<string, SitePage>([['/index.html', 'home'], ['/404.html', '404'], ['/mag/index.html', 'mag']]);
for (const guide of guides) pages.set(guidePath(guide) + 'index.html', guide);
const entries = [...pages.keys()].map((path) => normalizePath(resolve(root, path.slice(1))));

// نشانی‌های عمومی را هنگام انتشار می‌گیریم تا پیش‌نمایش به دامنه‌ای خارج از پروژه وصل نشود.
export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, root, 'VITE_SITE_');
  if (command === 'build') releaseConfig.client('site', { ...env, NODE_ENV: process.env.NODE_ENV }, mode);
  const webOnly = mode === 'preview-launch' || mode === 'web-launch';
  const windows = env.VITE_SITE_WINDOWS_URL?.trim() ?? '';
  const mac = env.VITE_SITE_MAC_URL?.trim() ?? '';
  const desktop = !webOnly && windows && mac;
  const cfg: SiteConfig = {
    site: env.VITE_SITE_URL ? siteOrigin(env.VITE_SITE_URL) : '',
    app: (env.VITE_SITE_APP_URL || 'http://localhost:5173').replace(/\/+$/, ''),
    windows: desktop ? windows : '',
    mac: desktop ? mac : '',
  };
  const proxy = env.VITE_SITE_MAG_SERVER ? { '^/mag(?:/|$)': env.VITE_SITE_MAG_SERVER } : undefined;
  const indexable = command === 'build' && mode !== 'preview-launch';
  const gaId = indexable && mode === 'web-launch' ? env.VITE_SITE_GA_ID?.trim() ?? '' : '';
  if (gaId && !/^G-[A-Z0-9]{10}$/.test(gaId)) throw new Error('Invalid public GA4 measurement ID');
  return {
    appType: 'mpa' as const,
    define: { __SITE_GA_ID__: JSON.stringify(gaId) },
    plugins: [pageRoutes(sitePath), androidPreview(command === 'build' || webOnly), site(cfg, indexable, command === 'build' || webOnly, !!proxy, !!gaId)],
    server: { proxy, port: 5175, strictPort: true },
    preview: { proxy, port: 4175, strictPort: true },
    build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0, rolldownOptions: { input: entries } },
  };
});

// Serve directory URLs from the same entry in dev and preview. Redirect only external aliases.
const siteRedirects = (dynamic: boolean): Connect.NextHandleFunction => (req, res, next) => {
  const url = req.url ?? '';
  const path = url.split('?', 1)[0]!;
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  if (dynamic && (path === '/mag' || path.startsWith('/mag/'))) return next();
  if (path === '/mag' || path === '/mag/index.html') {
    res.writeHead(301, { Location: '/mag/' + url.slice(path.length) });
    return res.end();
  }
  if (path === '/mag/') req.url = '/mag/index.html' + url.slice(path.length);
  if (path === '/pricing' || path === '/pricing/') {
    res.writeHead(301, { Location: '/trial' + url.slice(path.length) });
    return res.end();
  }
  for (const guide of guides) {
    const target = guidePath(guide);
    const base = target.slice(0, -1);
    if (path === target) {
      req.url = target + 'index.html' + url.slice(path.length);
      return next();
    }
    if (path === base || path === base + '.html' || path === target + 'index.html') {
      res.writeHead(301, { Location: target + url.slice(path.length) });
      return res.end();
    }
  }
  next();
};

function site(cfg: SiteConfig, indexable: boolean, webOnly: boolean, dynamic: boolean, analytics: boolean): Plugin {
  return {
    name: 'kelid-site',
    enforce: 'pre',
    configResolved(config) {
      if (!cfg.site) {
        const port = config.command === 'build' ? config.preview.port : config.server.port;
        cfg.site = `http://localhost:${port}`;
      }
    },
    // Vite builds every page from one entry template, including the shared client assets.
    resolveId(id) {
      const entry = normalizePath(id);
      if (entry !== template && entries.includes(entry)) return entry;
    },
    load(id) {
      if (id !== template && entries.includes(id)) return readFileSync(template, 'utf8');
    },
    configureServer(server) {
      const render = (path: string) => server.transformIndexHtml(path, readFileSync(template, 'utf8'));
      server.middlewares.use(siteRedirects(dynamic));
      server.middlewares.use(async (req, res, next) => {
        const path = req.url?.split('?', 1)[0];
        if (!path || (pages.get(path) !== 'mag' && typeof pages.get(path) !== 'object') || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
        try {
          const html = await render(path);
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(req.method === 'HEAD' ? undefined : html);
        } catch (error) {
          next(error);
        }
      });
      return () => { server.middlewares.use(missingPage(() => render('/404.html'))); };
    },
    configurePreviewServer(server) {
      server.middlewares.use(siteRedirects(dynamic));
      const path = resolve(server.config.root, server.config.build.outDir, '404.html');
      const handleMissing = missingPage(() => readFileSync(path, 'utf8'));
      server.middlewares.use((req, res, next) => req.url?.split('?')[0] === '/404.html' ? handleMissing(req, res, next) : next());
      return () => { server.middlewares.use(handleMissing); };
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const page = pages.get(ctx.path);
        if (!page) throw new Error('Unknown site entry ' + ctx.path);
        return renderPage(html, page, cfg, indexable, apkAvailable(webOnly));
      },
    },
    writeBundle(opts) {
      const out = opts.dir ?? resolve(root, 'dist');
      const assets = readdirSync(resolve(out, 'assets'));
      const font = assets.find((name) => name.endsWith('.woff2'));
      const styles = new Map(assets.filter((name) => name.endsWith('.css')).map((name) =>
        [name, readFileSync(resolve(out, 'assets', name), 'utf8').replaceAll('url(./', 'url(/assets/')],
      ));
      for (const entry of pages.keys()) {
        const path = out + entry;
        let html = readFileSync(path, 'utf8').replace(/<link rel="stylesheet"[^>]*href="\/assets\/([^"]+\.css)"[^>]*>/g, (_, name: string) => {
          const css = styles.get(name);
          if (!css) throw new Error('Missing stylesheet ' + name);
          return `<style>${css}</style>`;
        });
        if (font) {
          const after = pages.get(entry) === 'mag' ? '<!--/mag-head-->' : '</title>';
          html = html.replace(after, after + `\n<link rel="preload" href="/assets/${font}" as="font" type="font/woff2" crossorigin>`);
        }
        const page = pages.get(entry);
        // Dynamic magazine responses get their own CSP header from the server.
        if (page !== 'mag') {
          html = protectStaticPage(html, page === '404' ? [] : [platformScript, navigationScript], analytics && page !== '404');
        }
        writeFileSync(path, html);
      }
      for (const name of styles.keys()) rmSync(resolve(out, 'assets', name));
      writeFileSync(resolve(out, 'robots.txt'), robots(cfg.site, indexable));
      writeFileSync(resolve(out, 'sitemap.xml'), sitemap(cfg.site));
    },
  };
}
