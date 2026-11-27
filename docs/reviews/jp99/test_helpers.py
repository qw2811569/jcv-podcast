import importlib.util
import json
import tempfile
import unittest
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import Mock, patch


def load(name):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(name + '.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


dry = load('dry-postrecord')
verify = load('verify-effective')


class DryRunTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(__file__).resolve().parents[3] / 'podcast'
        self.worker = dry.load_worker(self.root)  # import pinned TARGET bytes, no __main__
        self.rss = self.worker.rss_module(self.root)
        self.snapshot = b'fixture'
        self.patches = patch.multiple(self.worker, recording_window=Mock(return_value=False),
                                      rss_module=Mock(return_value=self.rss), verify_runtime=Mock(return_value={}),
                                      dry_run=Mock(return_value={'notion_writes': 0}), notify_event=Mock())
        self.patches.start()
        self.addCleanup(self.patches.stop)
        self.rss.load_rss = Mock(return_value=self.snapshot)
        self.rss.prove = Mock()

    def test_missing_ep76_does_not_plan_or_alert(self):
        self.rss.rss_items = Mock(return_value=[])
        self.assertEqual(dry.plan(self.root, 'ep76', self.worker)['status'], 'JP99_EP76_WAITING_RSS')
        self.rss.prove.assert_not_called()
        self.worker.verify_runtime.assert_not_called()
        self.worker.dry_run.assert_not_called()
        self.worker.notify_event.assert_not_called()

    def item(self, delta, guid='g', enclosure=True, title='EP.76｜x'):
        when = (datetime.now(timezone.utc) + delta).strftime('%a, %d %b %Y %H:%M:%S +0000')
        enc = '<enclosure url="https://example.invalid/a.mp3"/>' if enclosure else ''
        return ET.fromstring(f'<item><title>{title}</title><guid>{guid}</guid><pubDate>{when}</pubDate>{enc}</item>')

    def entry(self, air_date):
        return patch.object(dry, 'registry_entry', Mock(return_value={'episode': 76, 'air_date': air_date}))

    def test_future_and_due_ep76_use_one_snapshot(self):
        today = datetime.now(self.rss.TAIPEI).date().isoformat()
        with self.entry(today):
            self.rss.rss_items = Mock(return_value=[self.item(timedelta(hours=1))])
            self.assertEqual(dry.plan(self.root, 'ep76', self.worker)['status'], 'JP99_EP76_WAITING_RSS')
            self.rss.prove.assert_not_called()
            self.rss.rss_items.return_value = [self.item(-timedelta(hours=1))]
            self.assertEqual(dry.plan(self.root, 'ep76', self.worker)['notion_writes'], 0)
        self.rss.prove.assert_called_once_with(self.root, self.snapshot, 'ep76')
        self.worker.dry_run.assert_called_once_with(self.root, 'ep76', {}, self.snapshot)
        self.worker.notify_event.assert_not_called()

    def test_bad_ep76_item_stops_instead_of_waiting(self):
        today = datetime.now(self.rss.TAIPEI).date()
        cases = {
            'two_days_ahead': ([self.item(timedelta(days=2))], today.isoformat()),
            'before_air_date': ([self.item(-timedelta(hours=1))], (today + timedelta(days=3)).isoformat()),
            'duplicate': ([self.item(timedelta(hours=1)), self.item(timedelta(hours=1), guid='h')], today.isoformat()),
            'missing_guid': ([self.item(timedelta(hours=1), guid='')], today.isoformat()),
            'missing_enclosure': ([self.item(timedelta(hours=1), enclosure=False)], today.isoformat()),
        }
        for name, (items, air_date) in cases.items():
            with self.subTest(name), self.entry(air_date):
                self.rss.rss_items = Mock(return_value=items)
                with self.assertRaises(ValueError):
                    dry.plan(self.root, 'ep76', self.worker)
        with self.subTest('registry_drift'), patch.object(dry, 'registry_entry', Mock(return_value={'episode': 75})):
            self.rss.rss_items = Mock(return_value=[self.item(timedelta(hours=1))])
            with self.assertRaises(ValueError):
                dry.plan(self.root, 'ep76', self.worker)
        self.rss.prove.assert_not_called()
        self.worker.dry_run.assert_not_called()
        self.worker.notify_event.assert_not_called()

    def test_provider_failure_does_not_alert(self):
        self.worker.dry_run.side_effect = RuntimeError('fixture')
        with self.assertRaises(RuntimeError):
            dry.plan(self.root, 'ep73', self.worker)
        self.worker.notify_event.assert_not_called()


class EffectiveTest(unittest.TestCase):
    def test_uses_loaded_pins_for_six_entrypoints(self):
        self.exercise(drift=None)

    def test_rejects_lane_override_or_stale_receiver(self):
        for drift in ('EnvironmentFiles', 'UnsetEnvironment', 'stale_receiver'):
            with self.subTest(drift=drift):
                self.exercise(drift)

    def exercise(self, drift):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp)
            envfile = home / '.config/jcv-podcast/drive-receive-pins.env'
            envfile.parent.mkdir(parents=True)
            expected = ('a' * 64, 'b' * 64)
            pair = dict(zip(verify.KEYS, expected))
            line = ' '.join(f'{k}={v}' for k, v in pair.items())
            envfile.write_text(line.replace(' ', '\n').replace('a' * 64, 'c' * 64)
                               if drift == 'stale_receiver' else line.replace(' ', '\n'))
            calls = []

            def run(cmd, **kwargs):
                if cmd[0] == 'systemctl':
                    receiver = cmd[3] == 'jcv-podcast-drive-receive.service'
                    props = {'LoadState': 'loaded', 'NeedDaemonReload': 'no',
                             'Environment': '' if receiver else line, 'UnsetEnvironment': '',
                             'EnvironmentFiles': f'{envfile} (ignore_errors=no)' if receiver else ''}
                    if drift in ('EnvironmentFiles', 'UnsetEnvironment'):
                        props[drift] = verify.KEYS[0]
                    return ''.join(f'{k}={v}\n' for k, v in props.items() if v or k != 'EnvironmentFiles')
                self.assertEqual({k: kwargs['env'][k] for k in pair}, pair)
                self.assertIn('--verify-only', cmd)
                calls.append(cmd)
                return json.dumps({'status': 'VERIFIED_ONLY', 'ok': True})

            with patch.object(verify.subprocess, 'check_output', side_effect=run):
                self.assertEqual(verify.verify(home, home, expected), 2 if drift else 0)
            self.assertEqual(len(calls), 5 if drift == 'stale_receiver' else 0 if drift else 6)


if __name__ == '__main__':
    unittest.main()
