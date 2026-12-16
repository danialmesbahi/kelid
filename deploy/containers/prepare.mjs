import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { checkFiles } from '../../scripts/privacy.mjs';

// فقط خروجی کنترل‌شده به Docker می‌رسد. فایل‌های Git، کلیدها و ابزارهای توسعه بیرون می‌مانند.
const src = 'release/delivery';
const dest = 'release/images';
const read = (path) => readFileSync(path, 'utf8');
if (existsSync(dest) || existsSync('release/ci-build/PREVIEW_ONLY') || read(src + '/client.env') !== read('release/ci-build/client.env'))
  throw Error('خروجی تازهٔ CI لازم است.');
checkFiles(src);
const config = read('release/ci-build/boomelk.conf');
mkdirSync(dest + '/conf', { recursive: true });
for (const part of ['core', 'ai', 'site', 'web', 'admin']) {
  if (part === 'core' || part === 'ai') {
    const file = part === 'ai' ? 'apps/server/dist/ai/main.js' : 'apps/server/dist/main.js';
    cpSync(src + '/' + file, dest + '/' + file);
    continue;
  }
  const root = '/srv/boomelk/current/' + part;
  const section = config.split(/^server \{/m).find((s) => s.includes('root ' + root + ';'));
  if (!section) throw Error('قالب وب نامعتبر است.');
  const body = section.replace(/^\s*(listen|ssl_certificate|ssl_certificate_key|server_name) .*?;$/gm, '').replaceAll(root, '/public');
  if (body.includes('@DOMAIN@') || body.includes('proxy_pass') || !body.includes('root /public;')) throw Error('میزبان نامعتبر است.');
  writeFileSync(
    dest + '/conf/' + part + '.conf',
    `worker_processes 1;
pid /tmp/nginx.pid;
error_log /dev/stderr warn;
events { worker_connections 1024; }
http {
  include /etc/nginx/mime.types;
  server_tokens off;
  client_body_temp_path /tmp/body;
  proxy_temp_path /tmp/proxy;
  fastcgi_temp_path /tmp/fastcgi;
  uwsgi_temp_path /tmp/uwsgi;
  scgi_temp_path /tmp/scgi;
  server {
    listen 8080;
    server_name _;
    ${body}
}
`,
  );
  cpSync(resolve(src, part), resolve(dest, part), { recursive: true });
}
cpSync(src + '/node_modules', dest + '/node_modules', { recursive: true, filter: (f) => !f.split('/').at(-1).startsWith('.') });
checkFiles(dest);
