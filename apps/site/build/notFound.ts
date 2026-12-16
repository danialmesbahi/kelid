import { readFileSync } from 'node:fs';
import type { Connect } from 'vite';
import { sectionPath } from '../src/siteRoutes';
import { icon } from './icon';

// نوار بالا، منوی گوشی و فوتر از همان خروجی لندینگ می‌آیند تا لینک‌های دانلود همیشه یکسان باشند.
export function notFoundHtml(landing: string): string {
  const header = landing.match(/<header\b[\s\S]*?(?=<main\b)/)?.[0];
  const footer = landing.match(/<footer\b[\s\S]*?<\/footer>/)?.[0];
  const styles = landing.split('</head>')[0]?.match(/<style>[\s\S]*?<\/style>|<link rel="stylesheet"[^>]*>/g);
  if (!header || !footer || !styles) throw new Error('Missing landing layout for 404');
  const links = (html: string) => html.replace(/href="#([\w-]+)"/g, (_, id: string) => `href="${sectionPath(id) ?? '/'}"`);
  return `<!doctype html>
<html lang="fa-IR" dir="rtl" class="app">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>۴۰۴ | بوملک</title>
<link rel="icon" type="image/svg+xml" href="/logo.svg">
${styles.join('\n')}
</head>
<body class="not-found">
${links(header)}
<main>
  ${readFileSync(new URL('./lostMap.html', import.meta.url), 'utf8')}
  <h1><span class="visually-hidden">۴۰۴، </span>صفحه‌ای با این نشانی پیدا نشد</h1>
  <a class="lost-home" href="/">برگشت به صفحه اصلی${icon('chl', 's')}</a>
</main>
${links(footer)}
</body>
</html>`;
}

// بعد از فایل‌های استاتیک و قبل از پاسخ خالی Vite، فقط درخواست صفحه را پاسخ می‌دهیم.
export function missingPage(render: () => string | Promise<string>): Connect.NextHandleFunction {
  return async (req, res, next) => {
    const path = req.url?.split('?', 1)[0];
    if (path === '/index.html' || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
    if (path?.includes('.') && !req.headers.accept?.includes('text/html') && !path.endsWith('.html')) return next();
    try {
      const page = await render();
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : page);
    } catch (error) {
      next(error);
    }
  };
}
