"""Receive a signed main build. This file is installed separately, never from CI."""
import base64
from datetime import datetime, timezone
import fcntl
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import time
from urllib import request, error, parse
import zipfile

ROOT = Path('/srv/boomelk')
LIB = Path('/usr/local/lib/boomelk')
CONF = Path('/etc/nginx/conf.d/boomelk.conf')
REPO = 'danialmesbahi/kelid'
API = 'https://api.github.com/repos/' + REPO
MIB = 1024 ** 2
LIMIT = 128 * MIB
DEPLOY_DELAY = 5 * 60
PATH = '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'


class Rejected(Exception):
    pass


def require(ok, message):
    if not ok:
        raise Rejected(message)


def command(*args):
    # Never pass the read token to a subprocess or log a signed download URL.
    return subprocess.run(args, check=True, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL, env={'PATH': PATH}, timeout=70).stdout


def write(path, data, mode=0o600):
    tmp = path.with_suffix(path.suffix + '.new')
    tmp.write_bytes(data)
    tmp.chmod(mode)
    os.replace(tmp, path)


def link(path, dest):
    tmp = path.with_name(path.name + '.new')
    tmp.unlink(missing_ok=True)
    tmp.symlink_to(dest)
    os.replace(tmp, path)


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def read_limited(response, limit):
    with response:
        data = response.read(limit + 1)
    require(len(data) <= limit, 'download too large')
    return data


def github(path, binary_limit=None):
    token = os.environ['GITHUB_READ_TOKEN']
    require(token and path.startswith('/'), 'missing read token')
    req = request.Request(API + path, headers={
        'User-Agent': 'Boomelk-delivery',
        'Accept': 'application/vnd.github+json',
        'Authorization': 'Bearer ' + token,
    })
    client = request.build_opener(NoRedirect)
    try:
        response = client.open(req, timeout=30)
    except error.HTTPError as ex:
        if not binary_limit or ex.code != 302:
            raise
        url = ex.headers['Location']
        host = parse.urlsplit(url)
        require(host.scheme == 'https' and host.hostname and not host.username, 'invalid download URL')
        # The second request only uses the short-lived download URL.
        response = client.open(url, timeout=60)
    data = read_limited(response, binary_limit or 2 * MIB)
    return data if binary_limit else json.loads(data)


def head():
    sha = github('/commits/main')['sha']
    require(re.fullmatch('[a-f0-9]{40}', sha), 'invalid commit')
    return sha


def latest(sha):
    runs = github('/actions/workflows/ci.yml/runs?event=push&branch=main&per_page=1&head_sha=' + sha)['workflow_runs']
    if not runs:
        return None
    run = runs[0]
    require(run['head_sha'] == sha and run['head_branch'] == 'main' and run['event'] == 'push'
            and run['head_repository']['full_name'] == REPO, 'wrong workflow source')
    if run['status'] != 'completed' or run['conclusion'] != 'success':
        return None
    # زمان ثبت push در گیت‌هاب، مستقل از تاریخ کامیت و مدت اجرای آزمون‌ها.
    created = datetime.strptime(run['created_at'], '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc)
    if time.time() < created.timestamp() + DEPLOY_DELAY:
        return None
    return (int(run['id']), int(run['run_attempt']))


def verify(sha, run, archive, signature):
    digest = hashlib.sha256(archive).hexdigest()
    message = f'boomelk/v1 {REPO} main {sha} {run[0]} {run[1]} {digest}'
    public = base64.b64decode(os.environ['RELEASE_PUBLIC_KEY'], validate=True)
    require(len(signature) == 64 and len(public) == 44 and public.startswith(bytes.fromhex('302a300506032b6570032100')),
            'invalid signing parameters')
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp)
        (path / 'key').write_bytes(public)
        (path / 'msg').write_text(message)
        (path / 'sig').write_bytes(signature)
        command('openssl', 'pkeyutl', '-verify', '-pubin', '-keyform', 'DER', '-inkey', path / 'key',
                '-rawin', '-in', path / 'msg', '-sigfile', path / 'sig')


def download(sha, run):
    artifacts = github(f'/actions/runs/{run[0]}/artifacts?per_page=100')['artifacts']

    def get(label, limit):
        rows = [a for a in artifacts if a['name'] == f'{label}-{run[1]}' and not a['expired']]
        require(len(rows) == 1 and 0 < rows[0]['size_in_bytes'] <= limit, 'missing or expired artifact')
        item = rows[0]
        data = github('/actions/artifacts/%d/zip' % int(item['id']), limit)
        require(item['digest'] == 'sha256:' + hashlib.sha256(data).hexdigest(), 'wrong artifact checksum')
        return data

    with zipfile.ZipFile(io.BytesIO(get('signature', 65536))) as z:
        require(z.namelist() == ['release.sig'] and z.getinfo('release.sig').file_size == 64, 'invalid signature archive')
        signature = z.read('release.sig')
    archive = get('boomelk', LIMIT)
    verify(sha, run, archive, signature)
    return archive


def unpack(data, path):
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        require(len(z.infolist()) < 16000 and sum(i.file_size for i in z.infolist()) <= 384 * MIB, 'oversize release')
        for item in z.infolist():
            name = item.filename
            parts = name.rstrip('/').split('/')
            require(all(part and not part.startswith('.') and '\\' not in part for part in parts)
                    and (parts[0] in ('web', 'admin', 'site', 'node_modules') or name.startswith('apps/server/')
                         or name in ('client.env', 'schema.sha256'))
                    and stat.S_IFMT(item.external_attr >> 16) in (0, stat.S_IFREG, stat.S_IFDIR), 'invalid release entry')
            if item.is_dir():
                continue
            dst = path.joinpath(*parts)
            dst.parent.mkdir(parents=True, exist_ok=True)
            with dst.open('xb') as f, z.open(item) as source:
                shutil.copyfileobj(source, f)
            dst.chmod(0o644)
    for folder, _, _ in os.walk(path):
        Path(folder).chmod(0o755)
    for file in ('apps/server/dist/main.js', 'apps/server/dist/ai/main.js', 'node_modules/fastify/package.json', 'node_modules/pg/package.json',
                 'schema.sha256', 'client.env', 'site/index.html', 'web/sw.js', 'web/index.html', 'admin/index.html'):
        require((path / file).is_file(), 'incomplete release')


def validate(old, new):
    require((old / 'client.env').read_bytes() == (new / 'client.env').read_bytes(), 'public configuration changed')
    require((old / 'schema.sha256').read_bytes() == (new / 'schema.sha256').read_bytes(), 'manual database review required')
    match = re.search(r'^VITE_SITE_URL=https://([a-z0-9.-]+)$', (old / 'client.env').read_text(), re.M)
    require(match and '.' in match[1] and not match[1].endswith('.example'), 'invalid production domain')
    return match[1]


def render(template, domain, old, new, port):
    # Only the operator's template is trusted for nginx directives.
    require(port in (3000, 3001) and re.fullmatch('[a-z0-9.-]+', domain), 'invalid target')
    for path in (old, new):
        require(path.parent == ROOT / 'releases' and re.fullmatch('[A-Za-z0-9_-]+', path.name), 'invalid release path')
    config = template.replace('@DOMAIN@', domain).replace('127.0.0.1:3000', '127.0.0.1:' + str(port))
    config = config.replace('127.0.0.1:3100', f'127.0.0.1:{port + 100}')
    for app in ('web', 'admin', 'site'):
        if app != 'site':
            scripts = re.findall(rb'<script>(.*?)</script>', (new / app / 'index.html').read_bytes(), re.S)
            require(scripts, 'missing inline script')
            hashes = ' '.join("'sha256-" + base64.b64encode(hashlib.sha256(s).digest()).decode() + "'" for s in scripts)
            config = config.replace('@' + app.upper() + '_HASH@', hashes)
        root = f'root /srv/boomelk/current/{app};'
        require(root in config, 'incompatible local nginx template')
        # Keep lazy imports working in tabs opened before the switch.
        config = config.replace('    location /assets/ { expires 1y; }\n', '')
        config = config.replace(root, f'root {new}/{app};\n'
                                '    location /assets/ { try_files $uri @older_assets; expires 1y; }\n'
                                f'    location @older_assets {{ root {old}/{app}; try_files $uri =404; expires 1y; }}')
    require(config.count(f'proxy_pass http://127.0.0.1:{port};') == 2 and config.count(f'proxy_pass http://127.0.0.1:{port + 100}') == 2
            and not re.search('@[A-Z_]+@', config), 'incomplete nginx template')
    return config.encode()


def probe(domain, path, port, public):
    def get(host, route):
        args = ['curl', '--silent', '--fail', '--noproxy', '*', '--max-time', '4']
        if public:
            return command(*args, '--resolve', f'{host}:443:127.0.0.1', f'https://{host}{route}')
        return command(*args, f'http://127.0.0.1:{port}{route}')

    if public:
        for host, file, route in [(domain, 'site/index.html', '/'), ('app.' + domain, 'web/index.html', '/clients/new'),
                                  ('admin.' + domain, 'admin/index.html', '/payments'), ('app.' + domain, 'web/sw.js', '/sw.js')]:
            require(get(host, route) == (path / file).read_bytes(), 'wrong version served')
    require(json.loads(get('api.' + domain, '/health'))['status'] == 'ok', 'unhealthy API')
    require(json.loads(get('api.' + domain, '/plans'))['plans'], 'missing plans')
    # هنگام بازیابی، قطعی پردازش صوت نباید مانع برگشت هستهٔ سالم شود.
    if not public and (ROOT / 'current').resolve() != path.resolve():
        ai = command('curl', '--silent', '--fail', '--noproxy', '*', '--max-time', '4',
                     f'http://127.0.0.1:{port + 100}/health')
        require(json.loads(ai)['status'] == 'ok', 'unhealthy AI service')


def ready(domain, path, port, public=False):
    for _ in range(12):
        try:
            probe(domain, path, port, public)
            return
        except (Rejected, subprocess.SubprocessError, ValueError, KeyError):
            time.sleep(1)
    raise Rejected('local HTTPS checks failed' if public else 'candidate health checks failed')


def nginx(config):
    write(CONF, config, 0o644)
    command('nginx', '-t')
    command('systemctl', 'reload', 'nginx')


def unit(port):
    return f'boomelk@{port}.service'


def save(name, value):
    write(ROOT / name, json.dumps(value).encode())


def state():
    path = ROOT / 'active.json'
    if path.exists():
        return json.loads(path.read_text())
    return dict(name=(ROOT / 'current').resolve(strict=True).name, port=3000, service='boomelk.service', sha=None)


def restore(event, block=True):
    old = event['old']
    path = ROOT / 'releases' / old['name']
    link(ROOT / 'current', path)
    command('systemctl', 'enable', '--now', old['service'])
    ready(event['domain'], path, old['port'])
    nginx(event['conf'].encode())
    ready(event['domain'], path, old['port'], True)
    save('active.json', old)
    if block:
        save('blocked.json', event['run'])
    command('systemctl', 'disable', '--now', unit(event['port']))
    (ROOT / 'transition.json').unlink(missing_ok=True)
    (ROOT / 'previous.json').unlink(missing_ok=True)
    print('Previous release restored.')


def activate(new, sha, run):
    old = state()
    prior = ROOT / 'releases' / old['name']
    require(prior == (ROOT / 'current').resolve(strict=True), 'unexpected active release')
    domain = validate(prior, new)
    port = 3001 if old['port'] == 3000 else 3000
    config = render((LIB / 'nginx.conf.template').read_text(), domain, prior, new, port)
    event = dict(old=old, domain=domain, conf=CONF.read_text(), port=port, run=run)
    # The journal stays on disk until both live traffic and reboot settings agree.
    save('transition.json', event)
    rechecking = False
    try:
        command('systemctl', 'stop', unit(port))
        link(ROOT / 'slots' / str(port), new)
        command('systemctl', 'restart', unit(port))
        ready(domain, new, port)
        rechecking = True
        require(head() == sha and latest(sha) == run, 'superseded release')
        rechecking = False
        command('systemctl', 'enable', unit(port))
        nginx(config)
        ready(domain, new, port, True)
        time.sleep(3)
        ready(domain, new, port, True)
        link(ROOT / 'current', new)
        save('active.json', dict(name=new.name, port=port, service=unit(port), sha=sha))
        command('systemctl', 'disable', '--now', old['service'])
        save('previous.json', event)
        (ROOT / 'transition.json').unlink()
    except Exception:
        restore(event, block=not rechecking)
        raise
    print('Activated', sha[:12])


def cleanup():
    # Keep the initial install and two successful slots. Only prune updater-owned folders.
    keep = {state()['name']}
    previous = ROOT / 'previous.json'
    if previous.exists():
        keep.add(json.loads(previous.read_text())['old']['name'])
    releases = ROOT / 'releases'
    for entry in releases.iterdir():
        if re.fullmatch(r'ci-[0-9]+-[0-9]+-[0-9a-f]{12}', entry.name) and entry.name not in keep and not entry.is_symlink():
            shutil.rmtree(entry)


def poll():
    journal = ROOT / 'transition.json'
    if journal.exists():
        restore(json.loads(journal.read_text()))
        return
    if sys.argv[1:] == ['--rollback']:
        event = json.loads((ROOT / 'previous.json').read_text())
        save('transition.json', event)
        restore(event)
        return
    if (ROOT / 'pause').exists():
        return
    sha = head()
    if state()['sha'] == sha:
        return
    run = latest(sha)
    blocked = ROOT / 'blocked.json'
    if not run or (blocked.exists() and json.loads(blocked.read_text()) == list(run)):
        return
    cleanup()
    require(shutil.disk_usage(ROOT).free > 2 * 1024 * MIB, 'low disk space')
    archive = download(sha, run)
    new = ROOT / 'releases' / f'ci-{run[0]}-{run[1]}-{sha[:12]}'
    new.mkdir(mode=0o700)
    unpack(archive, new)
    try:
        validate(ROOT / 'current', new)
    except Rejected:
        save('blocked.json', run)
        raise
    activate(new, sha, run)
    cleanup()


if __name__ == '__main__':
    os.umask(0o077)
    try:
        with (ROOT / 'delivery.lock').open('a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            poll()
    except Exception as exc:
        # Never output GitHub credentials, HTTP response bodies or signed URLs.
        print('Delivery stopped:', str(exc) if isinstance(exc, Rejected) else type(exc).__name__, file=sys.stderr)
        sys.exit(1)
