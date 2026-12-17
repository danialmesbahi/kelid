import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { inspect, privateFile } from './privacy.mjs';

describe('کنترل اطلاعات خصوصی', () => {
  it.each([
    '.env.launch',
    'apps/web/.env.local',
    'admin.key',
    'deploy/backup.env',
    'db.dump.enc',
    'media-2025-01-01.json.enc',
    'archives/object',
    'device.sqlite3',
    'secret.p12',
    'app.dmg',
    'app.dmg.blockmap',
    'setup.msi',
    'apps/server/dist/main.js',
  ])('rejects %s', (path) => {
    expect(privateFile(path)).toBe(true);
  });
  it('blocks known values and private settings without printing the secret', () => {
    const value = randomBytes(32).toString('hex');
    const data = Buffer.from(value);
    expect(() => inspect('bundle', Buffer.concat([Buffer.alloc(100), data]), [data])).toThrow('bundle');
    expect(() => inspect('example', Buffer.from('# FARAZ_API_KEY=' + value), [])).toThrow('example');
    expect(() => inspect('example', Buffer.from('# FARAZ_API_KEY=\n'), [])).not.toThrow();
    expect(() => inspect('example', Buffer.from('-----BEGIN ' + 'PRIVATE KEY-----'), [])).toThrow('example');
    try {
      inspect('bundle', data, [data]);
    } catch (error) {
      expect(error.message).not.toContain(value);
    }
  });
});
