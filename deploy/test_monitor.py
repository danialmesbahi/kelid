import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import monitor as m


def snapshot(ms=12, disk=50):
    return {'at': 1770000000, 'ms': {'core': ms, 'ai': 13}, 'mode': 'host',
            'metrics': {'disk': disk, 'cpu': 2, 'memory': 25, 'backup_hours': 10}}


class MonitorTest(unittest.TestCase):
    def test_alarm_and_recovery_only_on_transitions(self):
        state = {}
        for ms, expected in [(-1, ''), (-1, ''), (-1, 'alarm'), (-1, ''), (20, ''), (20, 'recovery'), (20, '')]:
            state, event = m.transition(state, snapshot(ms))
            self.assertEqual(event, expected)

    def test_menu_needs_a_recent_successful_poll(self):
        for age in [-1, 150, 500, 60]:
            point = snapshot()
            point['metrics']['menu_seconds'] = age
            self.assertEqual('menu_seconds' in m.problems(point), age != 60)

    def test_budget_and_stale_backup(self):
        point = snapshot(2750, 86)
        point['metrics'].update(channel_hours=16, cert_days=12, backup_hours=30, containers=1)
        self.assertEqual(m.problems(point), ['backup_hours', 'cert_days', 'channel_hours', 'containers', 'core', 'disk'])
        self.assertEqual(m.size('2.5GB'), 2500)

    def test_broken_readiness_and_redirects(self):
        with patch.object(m, 'run', side_effect=['{}\n200', 'page\n302', '{"status":"ok"}\n200']):
            self.assertEqual(m.check('core'), -1)
            self.assertEqual(m.check('site', True), -1)
            self.assertGreaterEqual(m.check('ai'), 0)

    def test_state_is_private_bounded_and_contains_no_credentials(self):
        with tempfile.TemporaryDirectory() as d, patch.object(m, 'STATE', Path(d)), patch.object(m, 'collect', return_value=snapshot()), \
                patch.dict(os.environ, {'TELEGRAM_BOT_TOKEN': 'not-part-of-the-report'}):
            m.sample()
            for f in Path(d).iterdir():
                self.assertEqual(f.stat().st_mode & 0o777, 0o640)
                self.assertNotIn('not-part-of-the-report', f.read_text())
            self.assertIn('boomelk_disk 50', (Path(d)/'boomelk.prom').read_text())
            self.assertIn('پایش بوملک', (Path(d)/'dashboard.html').read_text())
