import { execFileSync, spawn } from 'node:child_process';
import { constants, cpSync, existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import electron from 'electron';

// مک نام منو و Dock را از بسته می‌خواند. نسخه توسعه را جدا می‌سازیم تا Electron نصب‌شده دست‌نخورده بماند.
function macRunner() {
  const { productName } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const source = resolve(dirname(electron), '../..');
  const version = readFileSync(join(dirname(source), 'version'), 'utf8').trim();
  const cache = join('node_modules', '.cache', 'electron', version);
  const bundle = join(cache, productName + '.app');
  if (!existsSync(bundle)) {
    mkdirSync(cache, { recursive: true });
    const staging = join(cache, `build-${process.pid}.app`);
    cpSync(source, staging, { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE });
    for (const key of ['CFBundleName', 'CFBundleDisplayName']) {
      execFileSync('plutil', ['-replace', key, '-string', productName, join(staging, 'Contents', 'Info.plist')]);
    }
    renameSync(staging, bundle);
  }
  return join(bundle, 'Contents', 'MacOS', 'Electron');
}

const child = spawn(process.platform === 'darwin' ? macRunner() : electron, ['.'], { stdio: 'inherit' });
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
