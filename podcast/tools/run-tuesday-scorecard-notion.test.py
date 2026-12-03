"""JP-65 offline tests: every Tuesday Notion attempt lands in feed-status; Wed/Fri rows are unaffected."""
import sys
sys.dont_write_bytecode = True
import importlib.util, json, os, shutil, tempfile, unittest
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('run_tuesday', TOOLS / 'run-tuesday-scorecard-notion.py')
runner = importlib.util.module_from_spec(spec); spec.loader.exec_module(runner)
FeedStatus = runner.feed_status.FeedStatus


def batch(root, date='2026-11-24', episode='ep74'):
    directory = Path(root) / 'out' / date
    directory.mkdir(parents=True)
    (directory / 'tuesday-scorecard-ready.json').write_text(json.dumps({'episode': episode, 'status': 'TUESDAY_DATA_READY'}))
    return directory


def ledger(root):
    return json.loads((Path(root) / 'inbox/feed-status.json').read_text())['attempts']


class TuesdayNotionRunnerTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='jp65-', dir=os.environ.get('TMPDIR'))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.feed, self.work = Path(self.tmp) / 'state', Path(self.tmp) / 'work'

    def deliver(self, directory, sync):
        return runner.deliver(directory, feed_root=self.feed, work_root=self.work, config='/x/config.toml', node='/x/node', sync=sync)

    def test_success_records_started_and_result_with_same_attempt_slot_none_and_tuesday_date(self):
        result = self.deliver(batch(self.tmp), lambda *a: {'ok': True, 'status': 'WRITTEN', 'missing': []})
        rows = ledger(self.feed)
        self.assertEqual([(r['phase'], r['result']) for r in rows], [('upload', 'STARTED'), ('upload', 'WRITTEN')])
        self.assertEqual({r['attempt_id'] for r in rows}, {result['feed_status_attempt_id']})
        self.assertTrue(all(r['slot'] is None and r['date'] == '2026-11-24' and r['episode'] == 'ep74' for r in rows))

    def test_missing_wednesday_page_is_failed_with_reason_and_rerun_appends_new_attempt(self):
        directory = batch(self.tmp)
        self.deliver(directory, lambda *a: {'ok': False, 'status': 'FAILED', 'error_code': 'WEDNESDAY_PAGE_NOT_CREATED',
                                            'reason': '週三節目頁尚未建立', 'error_original': 'POSTRECORD_PAGE_MATCHES_0', 'missing': []})
        self.deliver(directory, lambda *a: {'ok': True, 'status': 'WRITTEN', 'missing': []})
        rows = ledger(self.feed)
        self.assertEqual([r['result'] for r in rows], ['STARTED', 'failed', 'STARTED', 'WRITTEN'])
        self.assertTrue(rows[1]['error'].startswith('週三節目頁尚未建立；WEDNESDAY_PAGE_NOT_CREATED；POSTRECORD_PAGE_MATCHES_0'))
        self.assertNotEqual(rows[1]['attempt_id'], rows[3]['attempt_id'])

    def test_notion_error_original_and_missing_list_are_kept(self):
        self.deliver(batch(self.tmp), lambda *a: {'ok': False, 'error_code': 'NOTION_WRITE_FAILED', 'reason': 'Notion 寫入失敗',
                                                  'error_original': 'PATCH /blocks/x/children -> HTTP 502: bad gateway',
                                                  'missing': ['九檔缺 8086']})
        last = ledger(self.feed)[-1]
        self.assertEqual(last['result'], 'failed')
        self.assertIn('HTTP 502: bad gateway', last['error'])
        self.assertEqual(last['missing'], ['九檔缺 8086'])

    def test_crash_still_closes_the_attempt(self):
        def boom(*a):
            raise RuntimeError('node vanished Bearer abc.def')
        result = self.deliver(batch(self.tmp), boom)
        last = ledger(self.feed)[-1]
        self.assertEqual((result['ok'], last['result']), (False, 'failed'))
        self.assertNotIn('abc.def', last['error'])

    def test_wednesday_and_friday_rows_share_the_ledger_unchanged(self):
        FeedStatus(self.feed, date='2026-11-25', slot='wed', episode='ep74').record('collect', 'OK')
        self.deliver(batch(self.tmp), lambda *a: {'ok': True, 'status': 'ALREADY_DONE', 'missing': []})
        FeedStatus(self.feed, date='2026-11-27', slot='fri', episode='ep75').record('upload', 'DONE')
        rows = ledger(self.feed)
        FeedStatus.validate({'schema': 'feed-status/v1', 'attempts': rows})
        self.assertEqual([r['slot'] for r in rows], ['wed', None, None, 'fri'])
        self.assertEqual([r['sequence'] for r in rows], [1, 2, 3, 4])

    def test_bad_batch_dir_is_still_recorded_and_nothing_is_sent(self):
        directory = Path(self.tmp) / 'out' / 'not-a-date'
        directory.mkdir(parents=True)
        result = self.deliver(directory, lambda *a: self.fail('不得呼叫寫入程式'))
        rows = ledger(self.feed)
        self.assertEqual((result['ok'], result['error_code']), (False, 'TUESDAY_BATCH_DIR_INVALID'))
        self.assertEqual([(r['phase'], r['result'], r['slot']) for r in rows], [('upload', 'failed', None)])
        self.assertIn('批次目錄名稱不是週二日期', rows[0]['error'])

    def test_dry_run_writes_no_ledger(self):
        result = runner.deliver(batch(self.tmp), feed_root=self.feed, work_root=self.work, config='/x', node='/x', dry_run=True,
                                sync=lambda *a: {'ok': True, 'status': 'DRY_RUN', 'missing': []})
        self.assertEqual(result['status'], 'DRY_RUN')
        self.assertFalse((self.feed / 'inbox/feed-status.json').exists())

    def test_jp68_page_created_then_written_records_prepare_and_upload_under_one_attempt(self):
        result = self.deliver(batch(self.tmp), lambda *a: {'ok': True, 'status': 'WRITTEN', 'missing': [],
                                                           'page': {'status': 'CREATED', 'page_id': 'p-1'}})
        rows = ledger(self.feed)
        self.assertEqual([(r['phase'], r['result']) for r in rows],
                         [('upload', 'STARTED'), ('prepare', 'PAGE_CREATED'), ('upload', 'WRITTEN')])
        self.assertEqual({r['attempt_id'] for r in rows}, {result['feed_status_attempt_id']})
        FeedStatus.validate({'schema': 'feed-status/v1', 'attempts': rows})

    def test_jp68_existing_page_is_recorded_as_page_exists(self):
        self.deliver(batch(self.tmp), lambda *a: {'ok': True, 'status': 'ALREADY_DONE', 'missing': [],
                                                  'page': {'status': 'EXISTING', 'title_match': 'near'}})
        rows = ledger(self.feed)
        self.assertEqual([(r['phase'], r['result']) for r in rows][1:], [('prepare', 'PAGE_EXISTS'), ('upload', 'ALREADY_DONE')])
        self.assertIn('near', rows[1]['error'])

    def test_jp68_create_api_error_original_goes_into_feed_status(self):
        original = 'POST /pages -> HTTP 403: restricted_resource: Insufficient permissions for this endpoint.'
        self.deliver(batch(self.tmp), lambda *a: {'ok': False, 'status': 'FAILED', 'error_code': 'WEDNESDAY_PAGE_CREATE_FAILED',
                                                  'reason': '週三節目頁建立失敗', 'error_original': original, 'missing': [],
                                                  'page': {'status': 'CREATE_FAILED', 'error_original': original,
                                                           'unknown_write': False}})
        rows = ledger(self.feed)
        self.assertEqual([(r['phase'], r['result']) for r in rows],
                         [('upload', 'STARTED'), ('prepare', 'failed'), ('upload', 'failed')])
        self.assertIn(original, rows[1]['error'])
        self.assertIn('週三節目頁建立失敗', rows[1]['error'])
        self.assertIn(original, rows[2]['error'])
        self.assertFalse(rows[1]['unknown_write'])

    def test_jp68_uncertain_create_is_flagged_unknown_write(self):
        self.deliver(batch(self.tmp), lambda *a: {'ok': False, 'error_code': 'WEDNESDAY_PAGE_CREATE_FAILED', 'missing': [],
                                                  'error_original': 'POST /pages -> fetch failed (ETIMEDOUT)',
                                                  'page': {'status': 'CREATE_FAILED', 'unknown_write': True,
                                                           'error_original': 'POST /pages -> fetch failed (ETIMEDOUT)'}})
        self.assertTrue(ledger(self.feed)[1]['unknown_write'])

    def test_jp68_wrapper_passes_a_persistent_precreated_dir_to_the_writer(self):
        seen = []
        self.deliver(batch(self.tmp), lambda *a: seen.append(a) or {'ok': True, 'status': 'WRITTEN', 'missing': []})
        self.assertEqual(Path(seen[0][5]), self.work / 'precreated-pages')

    @unittest.skipUnless(shutil.which('node'), 'node required')
    def test_real_node_cli_without_receipt_fails_before_network_and_ledger_says_why(self):
        directory = batch(self.tmp)
        (directory / 'tuesday-scorecard-ready.json').unlink()
        result = runner.deliver(directory, feed_root=self.feed, work_root=self.work, config='/nonexistent/config.toml',
                                node=shutil.which('node'))
        self.assertEqual(result['error_code'], 'TUESDAY_RECEIPT_MISSING')
        self.assertTrue((Path(result['run_dir']) / 'result.json').exists())
        rows = ledger(self.feed)
        self.assertEqual([r['result'] for r in rows], ['STARTED', 'failed'])
        self.assertIsNone(rows[0]['episode'])
        self.assertIn('缺週二資料收據', rows[1]['error'])


if __name__ == '__main__':
    unittest.main()
