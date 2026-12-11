import sys
sys.dont_write_bytecode = True
import importlib.util, json, multiprocessing, tempfile, unittest
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('feed_status', Path(__file__).with_name('feed-status.py'))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)


class FeedStatusTest(unittest.TestCase):
    def test_restart_keeps_failures_and_unknown_write_before_later_success(self):
        with tempfile.TemporaryDirectory() as tmp:
            first = m.FeedStatus(tmp, date='2026-11-18', slot='wed', episode='ep73')
            first.record('collect', 'ERROR', error='SOURCE_REQUIRED_MISSING: ep73/cowork/brief.research.json',
                         missing=['ep73/cowork/brief.research.json'])
            second = m.FeedStatus(tmp, date='2026-11-18', slot='wed', episode='ep73')
            second.record('upload', 'STARTED', unknown_write=True)
            second.record('upload', 'DONE')
            value = json.loads((Path(tmp)/'inbox/feed-status.json').read_text())
            self.assertEqual(value['schema'], 'feed-status/v1')
            self.assertEqual([a['result'] for a in value['attempts']], ['ERROR', 'STARTED', 'DONE'])
            self.assertTrue(value['attempts'][1]['unknown_write'])
            self.assertEqual(value['attempts'][0]['missing'], ['ep73/cowork/brief.research.json'])
            self.assertTrue(all(a['time_taipei'].endswith('+08:00') for a in value['attempts']))
            self.assertEqual([a['sequence'] for a in value['attempts']], [1,2,3])

    def test_corrupt_history_archives_original_and_alerts(self):
        with tempfile.TemporaryDirectory() as tmp:
            ledger = Path(tmp)/'inbox/feed-status.json'; ledger.parent.mkdir(); ledger.write_text('{broken')
            alerts = []
            entry = m.FeedStatus(tmp, date='2026-11-18', slot='wed', notify=lambda t, b: alerts.append((t, b))).record('environment', 'OK')
            self.assertEqual(entry['sequence'], 1)
            archived = list((Path(tmp)/'inbox').glob('feed-status.corrupt.*.json'))
            self.assertEqual(len(archived), 1)
            self.assertEqual(archived[0].read_text(), '{broken')
            self.assertEqual(len(json.loads(ledger.read_text())['attempts']), 1)
            self.assertEqual(len(alerts), 1)
            self.assertRegex(alerts[0][1], r'跳過 1 項、共 1 項')

    def test_unhashable_corrupt_types_archive_and_pass_notification_root(self):
        with tempfile.TemporaryDirectory() as tmp:
            ledger = Path(tmp)/'inbox/feed-status.json'; ledger.parent.mkdir()
            bad_payload = json.dumps({
                'schema': 'feed-status/v1',
                'attempts': [{
                    'sequence': 1, 'attempt_id': '00000000-0000-0000-0000-000000000001',
                    'time_taipei': '2026-11-18T15:35:00+08:00', 'date': '2026-11-18',
                    'slot': ['wed'], 'episode': 'ep73', 'phase': {'bad': 1}, 'result': 'OK',
                    'error': '', 'missing': [], 'unknown_write': False,
                }],
            })
            ledger.write_text(bad_payload)
            calls = []
            class Completed:
                returncode = 0
                stdout = '{"action":"notified"}'
                stderr = ''
            def fake_runner(cmd, **kw):
                calls.append(cmd)
                return Completed()
            notif_root = Path(tmp)/'notify-root'
            entry = m.FeedStatus(tmp, date='2026-11-18', slot='wed',
                                 notification_root=notif_root, runner=fake_runner).record('environment', 'OK')
            self.assertEqual(entry['sequence'], 1)
            self.assertEqual(len(list((Path(tmp)/'inbox').glob('feed-status.corrupt.*.json'))), 1)
            self.assertEqual(len(calls), 1)
            self.assertEqual(calls[0][4], str(notif_root))

    def test_concurrent_attempts_are_all_kept_and_failed_replace_keeps_history(self):
        with tempfile.TemporaryDirectory() as tmp:
            tracker = m.FeedStatus(tmp, date='2026-11-18', slot='wed')
            jobs = [multiprocessing.get_context('fork').Process(target=tracker.record, args=('collect','OK')) for _ in range(4)]
            for job in jobs: job.start()
            for job in jobs:
                job.join(10); self.assertEqual(job.exitcode, 0)
            self.assertEqual(len(json.loads(tracker.path.read_text())['attempts']), 4)
            before = tracker.path.read_bytes()
            with patch.object(m.os, 'replace', side_effect=OSError('fixture disk failure')), self.assertRaises(OSError):
                tracker.record('upload', 'DONE')
            self.assertEqual(tracker.path.read_bytes(), before)

    def test_interrupted_upload_leaves_unknown_intent_and_error_with_same_attempt(self):
        with tempfile.TemporaryDirectory() as tmp:
            tracker = m.FeedStatus(tmp, date='2026-11-18', slot='wed', episode='ep73')
            def interrupted(): raise TimeoutError('fixture upload timed out')
            with self.assertRaises(TimeoutError): tracker.run('upload', interrupted, unknown_write=True)
            rows = json.loads(tracker.path.read_text())['attempts']
            self.assertEqual(rows[0]['attempt_id'], rows[1]['attempt_id'])
            self.assertTrue(all(row['unknown_write'] for row in rows))
            self.assertEqual(rows[1]['error'], 'fixture upload timed out')

    def test_wrong_episode_done_never_records_a_success(self):
        with tempfile.TemporaryDirectory() as tmp:
            tracker=m.FeedStatus(tmp, date='2026-11-18', slot='wed', episode='ep73')
            tracker.run('upload', lambda: {'status':'DONE','episode':'ep72'}, unknown_write=True)
            row=json.loads(tracker.path.read_text())['attempts'][-1]
            self.assertEqual(row['result'], 'ERROR')
            self.assertEqual(row['episode'], 'ep73')
            self.assertTrue(row['unknown_write'])


if __name__ == '__main__': unittest.main()
