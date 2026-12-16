"""پایش محلی و بیرونی بوملک. خروجی فقط شامل سنجه‌های فنی است."""
import concurrent.futures
import datetime
import html
import json
import os
from pathlib import Path
import re
import shutil
import socket
import ssl
import subprocess
import sys
import time
from zoneinfo import ZoneInfo

STATE = Path('/var/lib/boomelk-status')
DOMAIN = 'boomelk.ir'
LABELS = {'site': 'لندینگ', 'web': 'پنل دفتر', 'admin': 'پنل مدیریت', 'core': 'API و پایگاه', 'ai': 'صوت و آگهی'}
TARGETS = {'site': (DOMAIN, '/'), 'web': ('app.' + DOMAIN, '/files'), 'admin': ('admin.' + DOMAIN, '/payments'),
           'core': ('api.' + DOMAIN, '/health'), 'ai': ('api.' + DOMAIN, '/ai/health')}
LIMITS = {'menu_seconds': 150, 'cpu': 90, 'memory': 90, 'disk': 85, 'backup_hours': 28}
METRICS = {'menu_seconds': 'آخرین ارتباط ربات به ثانیه', 'cpu': 'پردازنده ٪', 'memory': 'حافظه ٪', 'disk': 'دیسک ٪', 'backup_hours': 'عمر بکاپ لیارا به ساعت',
           'free_mb': 'فضای آزاد به مگابایت', 'cert_days': 'اعتبار گواهی به روز', 'cache_mb': 'کش ساخت به مگابایت',
           'images_mb': 'حجم ایمیج‌ها به مگابایت', 'restarts': 'راه‌اندازی مجدد', 'containers': 'کانتینر ناسالم',
           'channel_hours': 'عمر آخرین ارسال به کانال به ساعت'}
FA = str.maketrans('0123456789', '۰۱۲۳۴۵۶۷۸۹')


def run(*args, timeout=6):
    return subprocess.check_output(args, timeout=timeout, stderr=subprocess.DEVNULL, text=True).strip()


def check(name, external=False, local=None):
    host, path = TARGETS[name]
    args = ['curl', '--disable', '--silent', '--fail', '--noproxy', '*', '--max-time', '4',
            '--max-filesize', '4000000', '--write-out', '\\n%{http_code}']
    if local:
        url = f'http://127.0.0.1:{local[name]}' + ('/health' if name == 'ai' else path)
    else:
        if not external:
            args += ['--resolve', host + ':443:127.0.0.1']
        url = 'https://' + host + path
    start = time.monotonic()
    try:
        body, code = run(*args, url).rsplit('\n', 1)
        if code != '200':
            return -1
        if name in ('ai', 'core'):
            if json.loads(body).get('status') != 'ok':
                return -1
        elif '<html' not in body.lower():
            return -1
        return round((time.monotonic() - start) * 1000)
    except (ValueError, AttributeError, OSError, subprocess.SubprocessError):
        return -1


def certificate(external):
    try:
        with socket.create_connection((DOMAIN if external else '127.0.0.1', 443), timeout=4) as sock:
            with ssl.create_default_context().wrap_socket(sock, server_hostname=DOMAIN) as tls:
                return int((ssl.cert_time_to_seconds(tls.getpeercert()['notAfter']) - time.time()) // 86400)
    except (ValueError, OSError, KeyError):
        return -1


def age(path):
    try:
        return int((time.time() - Path(path).stat().st_mtime) // 3600)
    except OSError:
        return -1


def cpu():
    v = [int(x) for x in Path('/proc/stat').read_text().splitlines()[0].split()[1:9]]
    return sum(v), v[3] + v[4]


def size(value):
    match = re.fullmatch(r'([\d.]+)\s*([kKMGT]?)B', value)
    if not match:
        raise ValueError()
    return round(float(match[1]) * 1000 ** (' KMGT'.index(match[2].upper() or ' ') - 2))


def docker_stats():
    names = run('docker', 'ps', '-aq', '--filter', 'label=com.docker.compose.project=boomelk').splitlines()
    result = {'containers': max(0, 5 - len(names)), 'restarts': 0}
    for key in names[:12]:
        if not re.fullmatch('[a-f0-9]{12,64}', key):
            raise ValueError()
        state = run('docker', 'inspect', '--format', '{{.State.Status}} {{.State.Health.Status}} {{.RestartCount}}', key)
        result['containers'] += int(not state.startswith('running healthy '))
        result['restarts'] += int(state.split()[-1])
    for row in run('docker', 'system', 'df', '--format', '{{.Type}}|{{.Size}}', timeout=10).splitlines():
        name, raw = row.split('|')
        if name in ('Build Cache', 'Images'):
            result['cache_mb' if name == 'Build Cache' else 'images_mb'] = size(raw)
    return result


def collect(mode, local=None):
    external = mode == 'external'
    standby = mode == 'standby'
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        calls = {name: pool.submit(check, name, external, local) for name in TARGETS if not standby}
        data = {} if local or standby else {'cert_days': certificate(external)}
        if not external and not local:
            before, idle = cpu()
            time.sleep(1)
            total, wait = cpu()
            data['cpu'] = round(100 * (1 - (wait - idle) / max(1, total - before)))
            mem = {l.split(':')[0]: int(l.split()[1]) for l in Path('/proc/meminfo').read_text().splitlines()}
            data['memory'] = round(100 * (1 - mem['MemAvailable'] / mem['MemTotal']))
            disks = [shutil.disk_usage(p) for p in ['/', '/var/lib/postgresql', '/srv/boomelk', '/var/lib/docker'] if Path(p).exists()]
            data['disk'] = max(round(100 * (1 - d.free / d.total)) for d in disks)
            data['free_mb'] = min(d.free // 1048576 for d in disks)
            if os.environ.get('MONITOR_MENU') == '1':
                try:
                    connected = Path('/var/lib/boomelk-menu/connected').stat().st_mtime
                    data['menu_seconds'] = int(time.time() - connected)
                except OSError:
                    data['menu_seconds'] = -1
            if not standby:
                data['backup_hours'] = age('/var/lib/boomelk-backup-status/verified')
            if not standby and os.environ.get('MONITOR_CHANNEL') == '1':
                data['channel_hours'] = age('/var/lib/boomelk-sent/backup')
            try:
                if standby:
                    return {'at': int(time.time()), 'mode': mode, 'ms': {}, 'metrics': data}
                if mode == 'compose':
                    data.update(docker_stats())
                else:
                    data['restarts'] = sum(int(n) for n in run('systemctl', 'show', '-p', 'NRestarts', '--value',
                        'boomelk.service', 'boomelk@3000.service', 'boomelk@3001.service', 'boomelk-ai.service',
                        'boomelk-ai@3000.service', 'boomelk-ai@3001.service').split() if n.isdigit())
            except (OSError, ValueError, subprocess.SubprocessError):
                data['restarts'] = -1
        return {'at': int(time.time()), 'mode': mode, 'ms': {k: v.result() for k, v in calls.items()}, 'metrics': data}


def problems(point):
    bad = [name for name, value in point['ms'].items() if value < 0 or value > 2500]
    for name, value in point['metrics'].items():
        if (value < 0 or value >= {**LIMITS, 'containers': 1, 'channel_hours': 15}.get(name, float('inf'))
                or (name == 'cert_days' and value <= 14) or (name == 'free_mb' and value < 2048)):
            bad.append(name)
    return sorted(bad)


def transition(old, point):
    failures = problems(point)
    count = old.get('count', 0) + 1 if old.get('pending') == failures else 1
    current = old.get('active', [])
    event = ''
    if count >= (3 if failures else 2) and current != failures:
        current = failures
        event = 'alarm' if current else 'recovery'
    return {'active': current, 'pending': failures, 'count': count}, event


def stamp(ts):
    return datetime.datetime.fromtimestamp(ts, ZoneInfo('Asia/Tehran')).strftime('%Y-%m-%d %H:%M').translate(FA)


def text(point):
    bad = problems(point)
    heading = {'standby': 'زیرساخت پیش از انتشار', 'external': 'دید بیرونی', 'host': 'سرور', 'compose': 'کانتینرها', 'drill': 'آزمایش محلی'}[point['mode']]
    lines = [f'بوملک • {heading} • {stamp(point["at"])} تهران', 'نیاز به بررسی' if bad else 'بررسی‌ها موفق بود']
    for name, value in {**point['ms'], **point['metrics']}.items():
        status = 'ناموفق' if value < 0 else str(value) + (' میلی‌ثانیه' if name in LABELS else '')
        lines.append(('⚠ ' if name in bad else '') + (LABELS | METRICS)[name] + '  ' + status)
    return '\n'.join(lines).translate(FA)


def write(name, data):
    tmp = STATE / (name + '.partial')
    tmp.write_text(data, encoding='utf8')
    tmp.chmod(0o640)
    tmp.replace(STATE / name)


def sample():
    mode = os.environ.get('MONITOR_MODE', 'host')
    if mode not in ('host', 'external', 'compose', 'standby'):
        raise ValueError()
    point = collect(mode)
    file = STATE / 'history.json'
    old = json.loads(file.read_text()) if file.exists() else {'points': [], 'alarm': {}}
    state, event = transition(old['alarm'], point)
    rows = [r for r in old['points'][-10079:] if r['at'] > point['at'] - 604800]
    rows.append(point)
    write('history.json', json.dumps({'points': rows, 'alarm': state}, separators=(',', ':')))
    summary = text(point)
    if mode == 'standby':
        summary += '\nسرویس‌ها و بکاپ هنوز فعال نشده‌اند.'
    if mode == 'host':
        name = Path('/srv/boomelk/current').resolve().name
        if re.fullmatch(r'ci-[0-9]+-[0-9]+-[a-f0-9]{12}|[0-9]{8}T[0-9]{6}Z', name):
            summary += '\nنسخهٔ جاری ' + name
    write('status.txt', summary)
    write('menu.json', json.dumps({'at': point['at'], 'summary': summary}, ensure_ascii=False))
    metric = [f'boomelk_probe_duration_ms{{service="{k}"}} {v}' for k, v in point['ms'].items()]
    metric.extend(f'boomelk_{name} {n}' for name, n in point['metrics'].items())
    metric.append('boomelk_sample_timestamp_seconds ' + str(point['at']))
    write('boomelk.prom', '\n'.join(metric) + '\n')
    write('dashboard.html', dashboard(rows))
    if event:
        run('systemctl', 'start', '--no-block', f'boomelk-notify@{event}.service')


def dashboard(rows):
    point = rows[-1]
    bad = problems(point)
    cards = []
    for key, value in {**point['ms'], **point['metrics']}.items():
        samples = [r['ms' if key in LABELS else 'metrics'].get(key, -1) for r in rows[-120:]]
        limit = 100 if key in ('cpu', 'disk', 'memory') else max(1, *samples)
        bars = ''.join(f'<rect x="{i * 360 / len(samples)}" width="{300 / len(samples)}" y="{0 if n < 0 else 42 - round(40 * max(n, 0) / limit)}" height="{44 if n < 0 else 2 + round(40 * max(n, 0) / limit)}" fill="{"#cb6b36" if n < 0 else "currentColor"}"/>' for i, n in enumerate(samples))
        shown = 'ناموفق' if value < 0 else str(value).translate(FA) + (' ms' if key in LABELS else '')
        cards.append(f'<section class="{"warn" if key in bad else ""}"><span>{(LABELS | METRICS)[key]}</span><b dir="ltr">{shown}</b><svg viewBox="0 0 360 44" preserveAspectRatio="none">{bars}</svg></section>')
    status = html.escape(text(point).splitlines()[0])
    font = Path('/usr/local/lib/boomelk/dashboard.woff2')
    if point['mode'] == 'drill':
        font = next(Path('release/delivery/site/assets').glob('Vazirmatn*.woff2'), font)
    face = ''
    if font.is_file():
        import base64
        face = '@font-face{font-family:Vazirmatn;src:url(data:font/woff2;base64,' + base64.b64encode(font.read_bytes()).decode() + ')}'
    note = 'نمونه‌های واقعی تست محلی، شامل توقف عمدی سرویس‌ها. نارنجی یعنی در آن لحظه پاسخ نرسید.' if point['mode'] == 'drill' else 'نمودارها حداکثر ۱۲۰ نمونهٔ اخیر را نشان می‌دهند. تاریخچهٔ هر دقیقه تا هفت روز نگهداری می‌شود.'
    return f"""<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><meta http-equiv="refresh" content="60"><title>پایش بوملک</title>
<style>{face}*{{box-sizing:border-box}}body{{font:16px Vazirmatn,sans-serif;background:#f2f5f3;color:#122e28;margin:5vw auto;width:min(1120px,91vw)}}
main{{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(205px,100%),1fr));gap:16px}}section{{padding:20px;background:white;border-radius:20px;border:1px solid #dfe6e2;color:#116a57}}
b{{display:block;font-size:26px;margin:12px 0;text-align:right}}.warn{{color:#a44920}}svg{{display:block;width:100%;height:44px}}p{{line-height:2}}
@media(prefers-color-scheme:dark){{body{{background:#111b18;color:#f5f6ef}}section{{background:#192924;border-color:#264037;color:#7fddbd}}.warn{{color:#ffc792}}}}</style>
<header><h1>پایش بوملک</h1><p>{status}</p></header><main>{''.join(cards)}</main>
<p>{note}</p></html>"""


if __name__ == '__main__':
    os.umask(0o027)
    if sys.argv[1:] == ['--external']:
        point = collect('external')
        print(text(point))
        sys.exit(int(bool(problems(point))))
    sample()
