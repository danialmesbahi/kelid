import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cleanPath, webPath } from './webRoutes';

const legacy = (hash: string, pathname = '/', search = '') => cleanPath({ hash, pathname, search });

describe('web routes', () => {
  it('upgrades bookmarks without changing normal paths or page anchors', () => {
    expect(legacy('#/')).toBe('/');
    expect(legacy('#/files/a-1/edit', '/index.html')).toBe('/files/a-1/edit');
    expect(legacy('#/plans?pay=123')).toBe('/plans?pay=123');
    expect(legacy('#/plans?change=1', '/', '?change=0')).toBe('/plans?change=1');
    expect(legacy('#/settings?tab=me#app-version')).toBe('/settings?tab=me#app-version');
    expect(legacy('#/clients', '/', '?c=123')).toBe('/clients?c=123');
    expect(legacy('#/files', '/clients/new')).toBeUndefined();
    expect(legacy('#app-version', '/settings')).toBeUndefined();
  });

  it('keeps legacy navigation inside known pages and excludes unrelated fragment parameters', () => {
    for (const hash of ['#//example.org', '#/\\example.org', '#/files/../api', '#/api', '#/%2fexample.org', '#/files/a.js']) {
      expect(legacy(hash)).toBe('/');
    }
    expect(legacy('#/clients?token=private&c=123#private')).toBe('/clients?c=123');
  });

  it('keeps web, offline navigation and the nginx template in sync', () => {
    const template = readFileSync(new URL('../../../deploy/nginx.conf.template', import.meta.url), 'utf8');
    const host = template.split('server_name app.@DOMAIN@;')[1]!.split('server_name admin.')[0]!;
    expect(host).toContain('location ~ "' + webPath.source.replaceAll('\\/', '/') + '"');
    expect(host).toContain('access_log off;');
    expect(host).toContain('try_files $uri =404;');
    for (const path of ['/', '/plans', '/show', '/clients/new', '/files/abc-123/edit', '/folders', '/folders/abc-123', '/support/ticket_1/']) expect(webPath.test(path)).toBe(true);
    for (const path of ['/api', '/auth/login', '/billing/payments', '/assets/x.js', '/sw.js', '/files/a.json', '/folders/file.js', '/folders/a/b', '/.env']) expect(webPath.test(path)).toBe(false);
  });
});
