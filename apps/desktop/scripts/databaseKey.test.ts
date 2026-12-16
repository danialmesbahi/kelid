import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadKey } from '../src/databaseKey';

const storage = {
  isEncryptionAvailable: () => true,
  encryptString: (key: string) => Buffer.from(key, 'hex'),
  decryptString: (buffer: Buffer) => buffer.toString('hex'),
};

describe('desktop database key', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'boomelk-key-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('persists only protected bytes and reuses the key across launches', () => {
    const key = loadKey(dir, storage);
    expect(key).toMatch(/^[a-f0-9]{64}$/);
    expect(readFileSync(join(dir, 'kelid.key'))).toEqual(storage.encryptString(key));
    expect(loadKey(dir, storage)).toBe(key);
  });

  it('does not create a key if protection is unavailable or returns plaintext', () => {
    expect(() => loadKey(dir, { ...storage, isEncryptionAvailable: () => false })).toThrow();
    expect(() => loadKey(dir, { ...storage, encryptString: (key) => Buffer.from(key) })).toThrow();
    expect(readdirSync(dir)).toEqual([]);
  });

  it('does not replace missing or unreadable keys for existing databases', () => {
    writeFileSync(join(dir, 'kelid.db'), '');
    expect(() => loadKey(dir, storage)).toThrow();
    const file = join(dir, 'kelid.key');
    writeFileSync(file, 'invalid');
    expect(() => loadKey(dir, storage)).toThrow();
    expect(readFileSync(file, 'utf8')).toBe('invalid');
  });

  it('protects a legacy key only after a successful round trip', () => {
    const file = join(dir, 'kelid.key');
    const key = 'ab'.repeat(32);
    writeFileSync(file, key);
    expect(() => loadKey(dir, { ...storage, decryptString: () => '' })).toThrow();
    expect(readFileSync(file, 'utf8')).toBe(key);
    expect(loadKey(dir, storage)).toBe(key);
    expect(readFileSync(file)).toEqual(storage.encryptString(key));
    expect(readdirSync(dir)).toEqual(['kelid.key']);
  });
});
