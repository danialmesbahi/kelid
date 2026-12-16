import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { adminBookmark, adminPath } from './adminRoutes';

const legacy = (hash: string, pathname = '/', search = '') => adminBookmark({ hash, pathname, search });

describe('admin bookmarks', () => {
  it('restores the destination and keeps only filters for that page', () => {
    expect(legacy('#/tickets/o1/t2', '/index.html')?.url).toBe('/tickets/o1/t2');
    expect(legacy('#/offices/o12')?.url).toBe('/offices/o12');
    expect(legacy('#/payments?s=paid&token=private')?.url).toBe('/payments?s=paid');
    expect(legacy('#/tickets?s=closed')?.url).toBe('/tickets?s=closed');
    expect(legacy('#/beta?t=errors&s=done')?.url).toBe('/beta?t=errors&s=done');
    expect(legacy('#/plans?s=paid&t=errors')?.url).toBe('/plans');
    expect(legacy('#/tickets', '/plans')).toBeUndefined();
    expect(legacy('#/payments?s=private')?.url).toBe('/payments');
  });

  it('keeps office search text out of the new URL', () => {
    expect(legacy('#/?q=09120000000&s=active')).toEqual({ url: '/?s=active', query: '09120000000' });
    expect(legacy('', '/', '?q=private')).toEqual({ url: '/', query: 'private' });
    expect(legacy('#/tickets?q=private')).toEqual({ url: '/tickets', query: '' });
  });

  it('serves only panel pages, using the same rule in nginx and Vite', () => {
    const template = readFileSync(new URL('../../../deploy/nginx.conf.template', import.meta.url), 'utf8');
    const host = template.split('server_name admin.@DOMAIN@;')[1]!.split('server_name @DOMAIN@;')[0]!;
    expect(host).toContain('location ~ "' + adminPath.source.replaceAll('\\/', '/') + '"');
    expect(host).toContain('access_log off;');
    expect(host).toContain('error_page 404 /index.html;');
    expect(host).toContain('try_files $uri =404;');
    for (const path of ['/', '/offices/abc-123', '/payments', '/plans', '/tickets/', '/tickets/o1/t_2', '/beta', '/managers']) expect(adminPath.test(path)).toBe(true);
    for (const path of [
      '//example.org',
      '/\\example.org',
      '/offices/a%2Fb',
      '/tickets/../x',
      '/assets/x.js',
      '/api/health',
      '/admin/offices',
      '/clients/new',
      '/.env',
    ]) {
      expect(adminPath.test(path)).toBe(false);
      expect(legacy('#' + path)?.url).toBe('/');
    }
  });
});
