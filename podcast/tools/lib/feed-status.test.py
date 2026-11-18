import sys
sys.dont_write_bytecode = True
import importlib.util, json, tempfile, unittest
from pathlib import Path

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

    def test_corrupt_history_is_never_replaced_with_empty_history(self):
        with tempfile.TemporaryDirectory() as tmp:
            ledger = Path(tmp)/'inbox/feed-status.json'; ledger.parent.mkdir(); ledger.write_text('{broken')
            with self.assertRaises(ValueError):
                m.FeedStatus(tmp, date='2026-11-18', slot='wed').record('environment', 'OK')
            self.assertEqual(ledger.read_text(), '{broken')


if __name__ == '__main__': unittest.main()
