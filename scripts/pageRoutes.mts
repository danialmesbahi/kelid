import type { Connect, Plugin } from 'vite';

// فقط صفحه‌های شناخته‌شدهٔ هر برنامه در توسعه و پیش‌نمایش به index.html می‌رسند.
export function pageRoutes(paths: RegExp): Plugin {
  function servePages(server: { middlewares: Connect.Server }) {
    server.middlewares.use((req, _res, next) => {
      const path = req.url?.split('?', 1)[0];
      if (path && paths.test(path) && (req.method === 'GET' || req.method === 'HEAD')) req.url = '/index.html';
      next();
    });
  }
  return { name: 'boomelk-pages', configureServer: servePages, configurePreviewServer: servePages };
}
