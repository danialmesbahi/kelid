import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { safeStorage } from 'electron';

type KeyStorage = Pick<typeof safeStorage, 'isEncryptionAvailable' | 'encryptString' | 'decryptString'>;
const validKey = /^[a-f0-9]{64}$/;

export function loadKey(dir: string, storage: KeyStorage): string {
  if (!storage.isEncryptionAvailable()) throw new Error('Secure storage unavailable');
  const file = join(dir, 'kelid.key');
  const previous = existsSync(file) ? readFileSync(file) : null;
  if (previous && !validKey.test(previous.toString('latin1'))) {
    const decrypted = storage.decryptString(previous);
    if (!validKey.test(decrypted)) throw new Error('Invalid database key');
    return decrypted;
  }
  if (!previous && existsSync(join(dir, 'kelid.db'))) throw new Error('Missing database key');

  // کلید نصب قدیمی فقط پس از آزمون بازیابی با همان کلید رمز شده جایگزین شود.
  const key = previous?.toString('latin1') ?? randomBytes(32).toString('hex');
  const sealed = storage.encryptString(key);
  if (sealed.equals(Buffer.from(key)) || storage.decryptString(sealed) !== key) throw new Error('Database key protection failed');
  const destination = previous ? join(dir, 'kelid.key.' + randomBytes(8).toString('hex')) : file;
  writeFileSync(destination, sealed, { mode: 0o600, flag: 'wx' });
  if (previous) {
    try {
      renameSync(destination, file);
    } catch (error) {
      unlinkSync(destination);
      throw error;
    }
  }
  return key;
}
