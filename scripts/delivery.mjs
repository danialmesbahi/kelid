import { execFileSync } from 'node:child_process';
import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto';
import { cpSync, lstatSync, mkdtempSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { checkFiles } from './privacy.mjs';

function initialize() {
  const file = '.env.launch';
  if (!lstatSync(file).isFile() || lstatSync(file).mode & 0o077) throw new Error('ابتدا فایل خصوصی تنظیمات انتشار را بررسی کنید.');
  const env = parseEnv(readFileSync(file, 'utf8'));
  const license = createPrivateKey({
    key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(env.LICENSE_PRIVATE_KEY, 'base64url')]),
    format: 'der',
    type: 'pkcs8',
  });
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const settings = [
    'BOOMELK_DOMAIN=' + (env.PUBLIC_URL || '').replace(/^https:\/\/api\./, ''),
    'BOOMELK_LICENSE_PUBLIC_KEY=' + createPublicKey(license).export({ type: 'spki', format: 'der' }).subarray(-32).toString('base64url'),
    'BOOMELK_RELEASE_SIGNING_KEY=' + privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
    'RELEASE_PUBLIC_KEY=' + publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    'GITHUB_READ_TOKEN=',
    '',
  ];
  writeFileSync('.env.delivery', settings.join('\n'), { flag: 'wx', mode: 0o600 });
  console.log('کلید مستقل انتشار در .env.delivery ساخته شد.');
}

function packageRuntime() {
  const src = resolve('release/ci-build');
  // نصب بیرون از workspace مانع ورود وابستگی‌های موبایل و ابزارهای توسعه می‌شود.
  const stage = mkdtempSync(join(tmpdir(), 'boomelk-runtime-'));
  for (const name of ['package.json', 'package-lock.json', 'apps/server/package.json']) cpSync(join(src, name), join(stage, name));
  execFileSync('npm', ['ci', '--workspace', '@kelid/server', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', '--no-bin-links'], {
    cwd: stage,
    stdio: 'inherit',
  });
  for (const item of readdirSync(stage, { recursive: true, withFileTypes: true })) {
    if (item.isSymbolicLink() || item.name === '.package-lock.json') unlinkSync(join(item.parentPath, item.name));
  }
  for (const name of ['package.json', 'package-lock.json']) unlinkSync(join(stage, name));
  for (const name of ['web', 'admin', 'site', 'client.env', 'schema.sha256', 'apps/server/dist'])
    cpSync(join(src, name), join(stage, name), { recursive: true });
  execFileSync(
    process.execPath,
    ['--input-type=module', '-e', `import 'fastify'; import 'pg'; import.meta.resolve('vazirmatn/fonts/webfonts/Vazirmatn[wght].woff2')`],
    {
      cwd: join(stage, 'apps/server'),
    },
  );
  checkFiles(stage);
  cpSync(stage, resolve('release/delivery'), { recursive: true, errorOnExist: true, force: false });
}

if (process.argv[2] === 'init') initialize();
else if (process.argv[2] === 'pack') packageRuntime();
else throw new Error('node scripts/delivery.mjs init | pack');
