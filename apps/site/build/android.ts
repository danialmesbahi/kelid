import { copyFileSync, createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import type { Connect, Plugin } from 'vite';

const file = 'Boomelk-preview.apk';
const url = '/download/' + file;
const apk = fileURLToPath(new URL('../../mobile/release/' + file, import.meta.url));

// فایل آزمایشی خارج از public می‌ماند تا در انتشار مخصوص وب کپی نشود.
export const apkAvailable = (webOnly: boolean) => !webOnly && existsSync(apk);

export function androidDownload(app: string, available: boolean) {
  return available ? {
    attributes: `href="${url}" download="${file}"`,
    label: 'دانلود اندروید آزمایشی',
    note: 'اندروید را با فایل APK نصب کنید. این نسخه آزمایشی است و اطلاعات فقط روی همین گوشی می‌ماند.',
  } : {
    attributes: `href="${app}/?install=android"`,
    label: 'نصب نسخه وب اندروید',
    note: 'در اندروید با کروم نصب کنید.',
  };
}

function serveApk(path: string): Connect.NextHandleFunction {
  return (req, res, next) => {
    if (req.url?.split('?')[0] !== url || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
    const stats = statSync(path, { throwIfNoEntry: false });
    if (!stats?.isFile()) return next();
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
    res.setHeader('Content-Length', stats.size);
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'HEAD') return res.end();
    const stream = createReadStream(path);
    res.on('close', () => stream.destroy());
    stream.on('error', next).pipe(res);
  };
}

export function androidPreview(webOnly: boolean): Plugin {
  return {
    name: 'boomelk-android-preview',
    enforce: 'pre',
    configureServer(server) {
      if (!webOnly) server.middlewares.use(serveApk(apk));
    },
    configurePreviewServer(server) {
      server.middlewares.use(serveApk(resolve(server.config.root, server.config.build.outDir) + url));
    },
    writeBundle({ dir }) {
      if (!dir || !apkAvailable(webOnly)) return;
      mkdirSync(dir + '/download', { recursive: true });
      copyFileSync(apk, dir + url);
    },
  };
}
