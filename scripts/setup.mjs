// راه‌اندازی یک‌بارهٔ پروژه روی سیستم تازه: `npm run setup`
// نصب وابستگی‌ها، git hookها و یک بررسی کامل.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const ok = (m) => console.log(`  ✓ ${m}`);
const warn = (m) => console.log(`  ! ${m}`);
const step = (m) => console.log(`\n▸ ${m}`);
const run = (cmd) => execSync(cmd, { cwd: root, stdio: 'inherit' });

step('Node');
const major = Number(process.versions.node.split('.')[0]);
if (major < 22) {
  console.error(`  ✗ Node ${process.versions.node}; Node 22 or newer is required (https://nodejs.org).`);
  process.exit(1);
}
ok(`Node ${process.versions.node}`);

step('Dependencies (npm ci)');
run('npm ci');
ok('installed — a warning that better-sqlite3-multiple-ciphers "node-gyp rebuild" was blocked is expected; do not approve it');

step('Git hooks');
const hooks = execSync('git rev-parse --path-format=absolute --git-path hooks', { cwd: root, encoding: 'utf8' }).trim();
if (existsSync(hooks)) {
  // GitHub رایگان برای مخزن خصوصی قفل شاخه ندارد؛ این hook جلوی push مستقیم به main را می‌گیرد.
  const prePush = join(hooks, 'pre-push');
  const marker = '# kelid: protect main';
  const guard = `${marker}
while read local_ref local_sha remote_ref remote_sha; do
  if [ "$remote_ref" = "refs/heads/main" ]; then
    echo "kelid: do not push to main directly. Push your branch and open a PR (gh pr create)."
    exit 1
  fi
done
`;
  const current = existsSync(prePush) ? readFileSync(prePush, 'utf8') : '';
  if (!current.includes(marker)) {
    writeFileSync(prePush, current ? `${current.trimEnd()}\n\n${guard}` : `#!/bin/sh\n${guard}`);
    chmodSync(prePush, 0o755);
  }
  ok('pre-push guard for main');
  const preCommit = join(hooks, 'pre-commit');
  if (!existsSync(preCommit)) {
    writeFileSync(preCommit, '#!/bin/sh\nif [ -f scripts/privacy.mjs ]; then exec node scripts/privacy.mjs; fi\n', { flag: 'wx', mode: 0o755 });
    ok('pre-commit privacy check');
  } else warn('existing pre-commit hook preserved');
} else warn('not a git clone; skipped hooks');

step('Checks (lint + typecheck + tests)');
run('npm run lint');
run('npm run typecheck');
run('npm test');

console.log(`
✓ Ready.
  npm run dev           web app on http://localhost:5173
  npm run dev:desktop   Windows app
  Next task:            git switch develop && git pull --ff-only
`);
