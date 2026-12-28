import { createHash } from 'node:crypto';

// The public site uses inline CSS and two small boot scripts. Media and live
// magazine updates come from this origin. The trust seal is only an image.
function policy(scripts: string[], analytics: boolean) {
  const metrics = analytics ? ' https://*.google-analytics.com https://*.analytics.google.com' : '';
  const tag = analytics ? ' https://www.googletagmanager.com' : '';
  return [
    "default-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "worker-src 'none'",
    "script-src 'self'" + tag + (scripts.length ? ' ' + scripts.join(' ') : ''),
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "manifest-src 'self'",
    "img-src 'self' data: https://trustseal.enamad.ir" + metrics + tag,
    "media-src 'self'",
    "connect-src 'self'" + metrics + tag,
  ].join('; ');
}

// Hash only trusted shell code, never article content. Use the final build
// bytes and fail the build if Vite changes or adds an inline script.
export function protectStaticPage(html: string, trusted: string[], analytics: boolean) {
  const charset = '<meta charset="utf-8">';
  if (!html.includes(charset)) throw Error('Missing landing charset');
  const scripts = Array.from(html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))
    .filter(([, attrs]) => !/\bsrc=|type="application\/ld\+json"/i.test(attrs!));
  if (scripts.length !== trusted.length || trusted.some((tag) => !scripts.some(([full]) => full === tag))) {
    throw Error('Unexpected landing script');
  }
  const hashes = scripts.map(([, , body]) => "'sha256-" + createHash('sha256').update(body!.replace(/\r\n?/g, '\n')).digest('base64') + "'");
  const meta = '<meta http-equiv="Content-Security-Policy" content="' + policy(hashes, analytics) + '">';
  return html.replace(charset, charset + '\n' + meta);
}

// /mag/ is rendered by Fastify. Only the shell receives the per-response nonce.
export function magazinePolicy(nonce: string) {
  return policy(["'nonce-" + nonce + "'"], false) + "; frame-ancestors 'none'";
}
