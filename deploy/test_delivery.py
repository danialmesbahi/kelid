import base64
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import zipfile

import delivery as d


SHA = 'a' * 40
RUN = (42, 1)


def archive(files):
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, 'w') as z:
        for name, data in files:
            z.writestr(name, data)
    return stream.getvalue()


class DeliveryTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.conf = self.root / 'nginx.conf'
        self.conf.write_text('initial config')
        self.old = self.root / 'releases/initial'
        self.new = self.root / 'releases/ci-42-1-aaaaaaaaaaaa'
        (self.root / 'slots').mkdir()
        for release in (self.old, self.new):
            for app in ('web', 'admin', 'site'):
                (release / app).mkdir(parents=True)
                (release / app / 'index.html').write_text('<script>boot()</script>')
            (release / 'client.env').write_text('VITE_SITE_URL=https://sample.ir\n')
            (release / 'schema.sha256').write_text('a' * 64)
        (self.root / 'current').symlink_to(self.old)
        config = patch.multiple(d, ROOT=self.root, CONF=self.conf, LIB=Path(__file__).parent)
        config.start()
        self.addCleanup(config.stop)

    def test_http_redirects_except_for_certificate_challenges(self):
        template = (Path(__file__).parent / 'nginx.conf.template').read_text()
        rendered = d.render(template, 'boomelk.ir', self.old, self.new, 3001).decode()
        http = rendered.split('listen 443', 1)[0]
        self.assertIn('location /.well-known/acme-challenge/', http)
        self.assertEqual(http.count('location '), 2)
        self.assertIn('location / { return 308 https://$host$request_uri; }', http)
        self.assertNotIn('@older_assets', http)

    def test_magazine_routes_follow_the_selected_server(self):
        template = (Path(__file__).parent / 'nginx.conf.template').read_text()
        for port in (3000, 3001):
            conf = d.render(template, 'boomelk.ir', self.old, self.new, port).decode()
            for route in ('location = /admin/mag {', 'location ^~ /mag/ {'):
                block = conf.split(route, 1)[1].split('}', 1)[0]
                self.assertIn(f'proxy_pass http://127.0.0.1:{port};', block)
            site = conf.split('server_name boomelk.ir;', 1)[1]
            self.assertIn('Permissions-Policy "camera=(), microphone=(), geolocation=()" always', site)
        with self.assertRaisesRegex(d.Rejected, 'incomplete nginx template'):
            d.render(template.replace('proxy_pass http://127.0.0.1:3000;', '', 1), 'boomelk.ir', self.old, self.new, 3000)

    def test_artifact_origin(self):
        row = dict(head_sha=SHA, head_branch='main', event='push', head_repository=dict(full_name=d.REPO),
                   status='completed', conclusion='success', created_at='2025-01-01T00:00:00Z', id=RUN[0], run_attempt=RUN[1])
        with patch.object(d, 'github', return_value=dict(workflow_runs=[row])):
            self.assertEqual(d.latest(SHA), RUN)
            row['conclusion'] = 'failure'
            self.assertIsNone(d.latest(SHA))
            row['event'] = 'pull_request'
            with self.assertRaises(d.Rejected):
                d.latest(SHA)

    def test_five_minutes_from_push_with_latest_green_build(self):
        row = dict(head_sha=SHA, head_branch='main', event='push', head_repository=dict(full_name=d.REPO),
                   status='completed', conclusion='success', created_at='2025-01-01T00:00:00Z', id=RUN[0], run_attempt=RUN[1])
        with patch.object(d, 'github', return_value=dict(workflow_runs=[row])), patch.object(d.time, 'time') as now:
            now.return_value = 1735689600 + 299
            self.assertIsNone(d.latest(SHA))
            now.return_value += 1
            self.assertEqual(d.latest(SHA), RUN)
            row['status'] = 'in_progress'
            self.assertIsNone(d.latest(SHA))
            row.update(status='completed', head_sha='b' * 40, created_at='2025-01-01T00:04:00Z')
            self.assertIsNone(d.latest('b' * 40))
            now.return_value += 240
            self.assertEqual(d.latest('b' * 40), RUN)

    def test_new_push_during_staging_keeps_previous_release(self):
        with patch.object(d, 'command'), patch.object(d, 'ready'), patch.object(d, 'head', return_value='b' * 40):
            with self.assertRaisesRegex(d.Rejected, 'superseded release'):
                d.activate(self.new, SHA, RUN)
        self.assertEqual((self.root / 'current').resolve(), self.old)
        self.assertEqual(self.conf.read_text(), 'initial config')

    def test_actual_signing_step_and_github_download(self):
        # Sign a throwaway fixture using the exact isolated CI script.
        workflow = (Path(__file__).parent.parent / '.github/workflows/ci.yml').read_text()
        signer = workflow.split("node --input-type=module <<'JS'\n")[1].split('\n          JS')[0]
        bundle = archive([('web/index.html', 'ok')])
        digest = hashlib.sha256(bundle).hexdigest()
        gen = """const {publicKey, privateKey} = require('node:crypto').generateKeyPairSync('ed25519');
        console.log(privateKey.export({format:'der',type:'pkcs8'}).toString('base64'));
        console.log(publicKey.export({format:'der',type:'spki'}).toString('base64'));"""
        secret, public = subprocess.check_output(['node', '-e', gen], text=True).split()
        subprocess.run(['node', '--input-type=module'], input=signer, text=True, check=True, cwd=self.root,
                       env=dict(PATH=os.environ['PATH'], SIGNING_KEY=secret, DIGEST=digest, GITHUB_SHA=SHA,
                                GITHUB_RUN_ID='42', GITHUB_RUN_ATTEMPT='1'))
        sig = (self.root / 'release.sig').read_bytes()
        files = [bundle, archive([('release.sig', sig)])]
        artifacts = [dict(name=name, id=i, size_in_bytes=len(files[i]), expired=False,
                          digest='sha256:' + hashlib.sha256(files[i]).hexdigest())
                     for i, name in enumerate(('boomelk-1', 'signature-1'))]

        def get(path, limit=None):
            return files[int(path.split('/')[-2])] if limit else dict(artifacts=artifacts)

        with patch.dict(os.environ, RELEASE_PUBLIC_KEY=public), patch.object(d, 'github', get), patch.object(d, 'PATH', os.environ['PATH']):
            self.assertEqual(d.download(SHA, RUN), bundle)
            for sha, run, data in [(SHA, RUN, bundle + b'x'), ('b' * 40, RUN, bundle), (SHA, (42, 2), bundle)]:
                with self.assertRaises(subprocess.CalledProcessError):
                    d.verify(sha, run, data, sig)
            artifacts[0]['digest'] = 'sha256:' + '0' * 64
            with self.assertRaises(d.Rejected):
                d.download(SHA, RUN)

    def test_rejects_traversal_links_and_unexpected_files(self):
        symlink = zipfile.ZipInfo('web/link')
        symlink.external_attr = (stat.S_IFLNK | 0o777) << 16
        for name in ['../out', '/etc/bad', 'web/../../out', 'web/.env', 'server.env', 'PREVIEW_ONLY', symlink]:
            with self.assertRaisesRegex(d.Rejected, 'invalid release entry'):
                d.unpack(archive([(name, 'content')]), self.root / 'stage')
        self.assertFalse((self.root / 'out').exists())

    def test_rejects_config_drift_before_start(self):
        for file in ('client.env', 'schema.sha256'):
            shutil.copyfile(self.old / file, self.new / file)
            (self.new / file).write_text('different')
            with patch.object(d, 'command') as cmd, self.assertRaises(d.Rejected):
                d.activate(self.new, SHA, RUN)
            cmd.assert_not_called()
            shutil.copyfile(self.old / file, self.new / file)

    def test_offline_never_touches_current(self):
        with patch.object(d, 'head', side_effect=TimeoutError), patch.object(d, 'command') as cmd:
            with self.assertRaises(TimeoutError):
                d.poll()
            cmd.assert_not_called()
            self.assertEqual(self.conf.read_text(), 'initial config')

    def test_healthy_transition_and_offline_rollback(self):
        with patch.object(d, 'command'), patch.object(d, 'ready'), patch.object(d.time, 'sleep'), \
             patch.object(d, 'head', return_value=SHA), patch.object(d, 'latest', return_value=RUN):
            d.activate(self.new, SHA, RUN)
            self.assertEqual((self.root / 'current').resolve(), self.new)
            self.assertEqual(d.state()['sha'], SHA)
            conf = self.conf.read_text()
            self.assertIn('127.0.0.1:3001', conf)
            self.assertIn(f'root {self.old}/web;', conf)
            self.assertIn(f'root {self.new}/web;', conf)
            self.assertNotIn('@DOMAIN@', conf)
            self.assertIn(base64.b64encode(hashlib.sha256(b'boot()').digest()).decode(), conf)
            with patch.object(d.sys, 'argv', ['delivery.py', '--rollback']), patch.object(d, 'github', side_effect=AssertionError):
                d.poll()
            self.assertEqual(self.conf.read_text(), 'initial config')
            self.assertEqual((self.root / 'current').resolve(), self.old)
            self.assertEqual(json.loads((self.root / 'blocked.json').read_text()), list(RUN))

    def test_bad_live_check_rolls_back_and_blocks_retry(self):
        with patch.object(d, 'command'), patch.object(d, 'ready', side_effect=[None, d.Rejected('bad'), None, None]), \
             patch.object(d, 'head', return_value=SHA), patch.object(d, 'latest', return_value=RUN):
            with self.assertRaises(d.Rejected):
                d.activate(self.new, SHA, RUN)
            self.assertEqual((self.root / 'current').resolve(), self.old)
            self.assertEqual(self.conf.read_text(), 'initial config')
            self.assertFalse((self.root / 'transition.json').exists())
            with patch.object(d, 'download', side_effect=AssertionError):
                d.poll()

    def test_network_loss_before_switch_can_retry(self):
        with patch.object(d, 'command'), patch.object(d, 'ready'), patch.object(d, 'head', side_effect=TimeoutError):
            with self.assertRaises(TimeoutError):
                d.activate(self.new, SHA, RUN)
            self.assertFalse((self.root / 'blocked.json').exists())
            self.assertEqual(self.conf.read_text(), 'initial config')

    def test_crash_recovery_before_polling(self):
        event = dict(old=d.state(), conf='last good', run=RUN, port=3001, domain='sample.ir')
        d.save('transition.json', event)
        d.link(self.root / 'current', self.new)
        with patch.object(d, 'ready'), patch.object(d, 'command'), patch.object(d, 'head', side_effect=AssertionError):
            d.poll()
        self.assertEqual((self.root / 'current').resolve(), self.old)
        self.assertEqual(self.conf.read_text(), 'last good')
