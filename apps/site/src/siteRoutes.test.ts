import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderTestPage } from '../build/testPage';
import { sectionPath, siteBookmark, sitePath } from './siteRoutes';

describe('landing page sections', () => {
  it('gives every internal link a reloadable path and keeps old bookmarks working', () => {
    const source = renderTestPage('home');
    const ids = new Set(Array.from(source.matchAll(/href="#([\w-]+)"/g), (m) => m[1]!));
    expect(ids.has('trial')).toBe(true);
    expect(sectionPath('pricing')).toBeUndefined();
    for (const id of ids) {
      expect(source).toContain(`id="${id}"`);
      const path = sectionPath(id)!;
      expect(sitePath.test(path)).toBe(true);
      expect(siteBookmark({ pathname: '/', hash: '#' + id })).toBe(id);
      expect(siteBookmark({ pathname: path, hash: '' })).toBe(path === '/' ? 'top' : id);
    }
  });

  it('recognizes direct links and old QR targets without promoting arbitrary fragments to paths', () => {
    expect(siteBookmark({ pathname: '/trial/', hash: '' })).toBe('trial');
    expect(siteBookmark({ pathname: '/', hash: '#pricing' })).toBe('trial');
    expect(siteBookmark({ pathname: '/', hash: '#/pricing/' })).toBe('trial');
    expect(siteBookmark({ pathname: '/index.html', hash: '#download' })).toBe('download');
    expect(siteBookmark({ pathname: '/trial', hash: '#/faq' })).toBe('faq');
    expect(siteBookmark({ pathname: '/', hash: '#//example.org' })).toBe('top');
    expect(siteBookmark({ pathname: '/', hash: '#/pricing?x=1' })).toBe('top');
  });

  it('matches the deployed site and leaves file requests alone', () => {
    const template = readFileSync(new URL('../../../deploy/nginx.conf.template', import.meta.url), 'utf8');
    const site = template.split('server_name @DOMAIN@;')[1]!;
    expect(site).toContain('location ~ "' + sitePath.source.replaceAll('\\/', '/') + '"');
    expect(site).toContain('location ~ "^/pricing/?$" { return 301 /trial$is_args$args; }');
    for (const file of ['/download/Boomelk.dmg', '/download/Boomelk-Setup.exe', '/ai/film.mp4', '/assets/index.js', '/unknown', '//']) {
      expect(sitePath.test(file)).toBe(false);
    }
  });
});
