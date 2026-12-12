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

    def test_corrupt_history_is_archived_and_notified_while_symlink_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            ledger = Path(tmp)/'inbox/feed-status.json'; ledger.parent.mkdir(); ledger.write_text('{broken')
            alerts = []
            entry = m.FeedStatus(tmp, date='2026-11-18', slot='wed', episode='ep73').record(
                'environment', 'OK', notify=lambda title, body: alerts.append((title, body)))
            self.assertEqual(entry['sequence'], 1)
            archived = list((Path(tmp)/'inbox').glob('feed-status.corrupt.*.json'))
            self.assertEqual(len(archived), 1)
            self.assertEqual(archived[0].read_text(), '{broken')
            self.assertEqual(len(alerts), 1)
            self.assertIn('ep73', alerts[0][0])
            self.assertIn('帳本 1／1', alerts[0][1])
            self.assertIn(archived[0].name, alerts[0][1])
            ledger.unlink()
            ledger.symlink_to(archived[0])
            with self.assertRaisesRegex(ValueError, 'FEED_STATUS_SYMLINK'):
                m.FeedStatus(tmp, date='2026-11-18', slot='wed').record('environment', 'OK')

    def test_null_and_dict_gaps_or_status_are_normalized(self):
        with tempfile.TemporaryDirectory() as tmp:
            tracker = m.FeedStatus(tmp, date='2026-11-18', slot='wed', episode='ep73')
            row = tracker.record('prepare', None, error=None, missing=None)
            self.assertEqual((row['result'], row['error'], row['missing']), ('OK', '', []))
            res = tracker.run('prepare', lambda: {'status': None, 'gaps': [{'file': 'a.md'}, None, 'b.json'], 'reason': None}, missing=['fallback'])
            self.assertIsNone(res['status'])
            rows = json.loads(tracker.path.read_text())['attempts']
            self.assertEqual(rows[-1]['result'], 'OK')
            self.assertEqual(rows[-1]['missing'], ['{"file": "a.md"}', 'b.json'])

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
