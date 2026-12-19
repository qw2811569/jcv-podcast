import sys
sys.dont_write_bytecode = True
import datetime as dt
import os
import importlib.util
import json
import tempfile
import unittest
from unittest import mock
from pathlib import Path

spec_disc = importlib.util.spec_from_file_location('discover_drive', Path(__file__).with_name('discover-drive-deliveries.py'))
disc = importlib.util.module_from_spec(spec_disc)
spec_disc.loader.exec_module(disc)

spec_recv = importlib.util.spec_from_file_location('receive_drive', Path(__file__).with_name('receive-drive-drafts.py'))
recv = importlib.util.module_from_spec(spec_recv)
spec_recv.loader.exec_module(recv)

spec_tick = importlib.util.spec_from_file_location('receive_tick', Path(__file__).with_name('run-drive-receive-tick.py'))
tick = importlib.util.module_from_spec(spec_tick)
spec_tick.loader.exec_module(tick)

FOLDER = 'application/vnd.google-apps.folder'


class FakeDrive:
    def __init__(self):
        self.meta = {}
        self.blobs = {}
        self.children = {}
        self.add('ep-folder', 'ep67', disc.OUTBOX_ID, FOLDER)

    def add(self, ident, title, parent, mime, raw=None):
        self.meta[ident] = {'id': ident, 'title': title, 'parent_ids': [parent], 'mime_type': mime}
        self.children.setdefault(parent, []).append(ident)
        if raw is not None:
            self.blobs[ident] = raw

    def add_revision(self, r, *, complete=True, mime='text/markdown'):
        folder = f'rev-{r}'
        self.add(folder, f'r{r}', 'ep-folder', FOLDER)
        ids = {}
        for name in recv.NAMES:
            ident = f'file-{name}-{r}'.replace('.', '_')
            ids[name] = ident
            if complete or name != recv.NAMES[2]:
                self.add(ident, name, folder, mime, f'content {name} r{r}\n'.encode('utf-8'))
        manifest = json.dumps({'episode': 'ep67', 'r': r, 'files': ids, 'data_as_of': '2026-10-28'}).encode('utf-8')
        self.add(f'manifest-{r}', 'delivery.json', folder, 'application/json', manifest)
        return folder, ids

    def metadata(self, ident):
        return dict(self.meta[ident])

    def raw(self, meta):
        return self.blobs[meta['id']]

    def listing(self, ident, page_token=None):
        start = int(page_token or 0)
        ids = self.children.get(ident, [])
        end = start + 1
        return {
            'files': [dict(self.meta[i]) for i in ids[start:end]],
            'next_page_token': str(end) if end < len(ids) else None,
            'complete': end >= len(ids),
        }


class Path3ToleranceTest(unittest.TestCase):
    def corrupt_local_receipt(self, root, revision):
        target = root / 'out' / 'ep67' / f'r{revision}'
        target.mkdir(parents=True, exist_ok=True)
        (target / 'receipt.json').write_text('{corrupt-local-receipt')

    def test_c_p3_04_older_corrupt_local_receipt_skipped_when_strictly_newer_complete_exists(self):
        drive = FakeDrive()
        drive.add_revision(0, complete=True)
        drive.add_revision(1, complete=True)
        alerts = []
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.corrupt_local_receipt(root, 0)
            result = disc.discover('ep67', root / 'out', root / 'state', drive, notify=lambda t, b: alerts.append((t, b)))
            self.assertEqual(result['selected_revision'], 1)
            self.assertEqual(result['latest_complete_revision'], 1)
            self.assertIn('r0: LOCAL_RECEIPT_CORRUPT:JSONDecodeError', result['warnings'])
            self.assertEqual(len(alerts), 1)
            self.assertRegex(alerts[0][1], r'跳過 1 項、共 2 項')
            # The 5-minute tick repeats: the same damaged round must not alert again.
            again = disc.discover('ep67', root / 'out', root / 'state', drive, notify=lambda t, b: alerts.append((t, b)))
            self.assertEqual(again['selected_revision'], 1)
            self.assertEqual(len(alerts), 1)

    def test_c_p3_04_still_stops_when_corrupt_round_is_newest_or_nothing_complete(self):
        for corrupt in (1, 0):
            with self.subTest(corrupt=corrupt):
                drive = FakeDrive()
                drive.add_revision(0, complete=True)
                if corrupt == 1:
                    drive.add_revision(1, complete=True)
                with tempfile.TemporaryDirectory() as tmp:
                    root = Path(tmp)
                    self.corrupt_local_receipt(root, corrupt)
                    with self.assertRaises(json.JSONDecodeError):
                        disc.discover('ep67', root / 'out', root / 'state', drive)

    def test_c_p3_04_ambiguous_round_keeps_the_original_stop(self):
        drive = FakeDrive()
        drive.add_revision(0, complete=True)
        drive.add('rev-1a', 'r1', 'ep-folder', FOLDER)
        drive.add('rev-1b', 'r1', 'ep-folder', FOLDER)
        drive.add_revision(2, complete=True)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.corrupt_local_receipt(root, 0)
            with self.assertRaises(json.JSONDecodeError):
                disc.discover('ep67', root / 'out', root / 'state', drive)
            self.assertFalse((root / 'state' / 'ep67.json').exists())

    def test_b_p3_08_09_old_round_listing_identity_and_path_errors_still_stop(self):
        # RULING-4: an older round hitting any of these must stop; a newer round is never picked instead.
        codes = ['LIST_DUPLICATE_ID', 'INVALID_OR_REPEATED_PAGE_TOKEN', 'LIST_PAGE_LIMIT_REACHED',
                 'UNSAFE_ROOT_OR_PATH', 'INCOMPLETE_LISTING', 'SAVED_ORIGINAL_CONFLICT', 'METADATA_ID_MISMATCH']
        orig_collect = disc.collect_revision
        for code in codes:
            with self.subTest(code=code):
                drive = FakeDrive()
                drive.add_revision(0, complete=True)
                drive.add_revision(1, complete=True)

                def fail_r0(episode, revision, folder, output_root, d, code=code):
                    if revision == 0:
                        raise ValueError(code)
                    return orig_collect(episode, revision, folder, output_root, d)

                with tempfile.TemporaryDirectory() as tmp:
                    root = Path(tmp)
                    with mock.patch.object(disc, 'collect_revision', side_effect=fail_r0):
                        with self.assertRaisesRegex(ValueError, code):
                            disc.discover('ep67', root / 'out', root / 'state', drive)
                    self.assertFalse((root / 'state' / 'ep67.json').exists())

    def test_b_p3_09_real_repeated_page_token_on_old_round_stops(self):
        drive = FakeDrive()
        r0_folder, _ = drive.add_revision(0, complete=True)
        drive.add_revision(1, complete=True)
        real_listing = drive.listing

        def listing(ident, page_token=None):
            page = real_listing(ident, page_token)
            if ident == r0_folder and page.get('next_page_token'):
                page['next_page_token'] = '1'  # Drive hands back the same token again
            return page

        drive.listing = listing
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with self.assertRaisesRegex(ValueError, 'INVALID_OR_REPEATED_PAGE_TOKEN'):
                disc.discover('ep67', root / 'out', root / 'state', drive)

    def test_b_p3_09_corrupt_receipt_does_not_hide_listing_error_on_same_round(self):
        drive = FakeDrive()
        r0_folder, _ = drive.add_revision(0, complete=True)
        drive.add_revision(1, complete=True)
        real_listing = drive.listing
        calls = []

        def listing(ident, page_token=None):
            if ident == r0_folder: calls.append(page_token)
            page = real_listing(ident, page_token)
            if ident == r0_folder and page.get('next_page_token'):
                page['next_page_token'] = '1'
            return page

        drive.listing = listing
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.corrupt_local_receipt(root, 0)
            with self.assertRaisesRegex(ValueError, 'INVALID_OR_REPEATED_PAGE_TOKEN'):
                disc.discover('ep67', root / 'out', root / 'state', drive)
        self.assertGreaterEqual(len(calls), 2)

    def test_a_p3_03_out_of_scope_null_title_listing_row_stops_as_before(self):
        drive = FakeDrive()
        drive.add_revision(1, complete=True)
        drive.add('null-ep-row', None, 'ep-folder', 'text/plain')
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with self.assertRaises(TypeError):
                disc.discover('ep67', root / 'out', root / 'state', drive)

    def test_a_p2_08_card_listing_non_string_title_is_not_skipped(self):
        drive = FakeDrive()
        drive.add_revision(1, complete=True)
        drive.add('cards-dir', 'cards', 'ep-folder', FOLDER)
        drive.add('null-card-row', None, 'cards-dir', 'text/plain')
        drive.add('cards-r0', 'r0', 'cards-dir', FOLDER)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            result = disc.discover('ep67', root / 'out', root / 'state', drive)
        # Original behaviour: the whole card scan fails closed (no card round accepted), drafts unaffected.
        self.assertEqual(result['cards']['revisions'], [])
        self.assertIn('CARD_DISCOVERY_FAILED:TypeError', result['cards']['warnings'])
        self.assertNotIn('CARD_LISTING_NON_STRING_TITLE_SKIPPED', json.dumps(result))

    def test_discover_alert_goes_to_run_spool_when_set(self):
        drive = FakeDrive()
        drive.add_revision(0, complete=True)
        drive.add_revision(1, complete=True)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.corrupt_local_receipt(root, 0)
            spool = root / 'spool.jsonl'
            with mock.patch.dict(os.environ, {'JCV_ROUND_ALERT_SPOOL': str(spool)}), \
                    mock.patch.object(disc.subprocess, 'run', side_effect=AssertionError('must not send directly')):
                disc.discover('ep67', root / 'out', root / 'state', drive)
            rows = [json.loads(line) for line in spool.read_text().splitlines()]
            self.assertEqual(len(rows), 1)
            self.assertRegex(rows[0]['body'], r'跳過 1 項、共 2 項')


    def test_discover_retries_alert_next_tick_when_spool_write_failed(self):
        drive = FakeDrive()
        drive.add_revision(0, complete=True)
        drive.add_revision(1, complete=True)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.corrupt_local_receipt(root, 0)
            broken = root / 'not-a-file'
            broken.mkdir()  # opening a directory for append fails
            with mock.patch.dict(os.environ, {'JCV_ROUND_ALERT_SPOOL': str(broken)}):
                first = disc.discover('ep67', root / 'out', root / 'state', drive)
            self.assertEqual(first['selected_revision'], 1)
            self.assertEqual(first['alerted_skipped_revisions'], [])
            spool = root / 'spool.jsonl'
            with mock.patch.dict(os.environ, {'JCV_ROUND_ALERT_SPOOL': str(spool)}):
                second = disc.discover('ep67', root / 'out', root / 'state', drive)
                third = disc.discover('ep67', root / 'out', root / 'state', drive)
            self.assertEqual(second['alerted_skipped_revisions'], ['r0(LOCAL_RECEIPT_CORRUPT)'])
            self.assertEqual(third['alerted_skipped_revisions'], ['r0(LOCAL_RECEIPT_CORRUPT)'])
            self.assertEqual(len(spool.read_text().splitlines()), 1)

    def test_discover_spool_fifo_fails_fast_without_blocking(self):
        drive = FakeDrive()
        drive.add_revision(0, complete=True)
        drive.add_revision(1, complete=True)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.corrupt_local_receipt(root, 0)
            fifo = root / 'fifo'
            os.mkfifo(fifo)
            with mock.patch.dict(os.environ, {'JCV_ROUND_ALERT_SPOOL': str(fifo)}):
                result = disc.discover('ep67', root / 'out', root / 'state', drive)
            self.assertEqual(result['selected_revision'], 1)
            self.assertEqual(result['alerted_skipped_revisions'], [])


class OneAlertPerDriveTickTest(unittest.TestCase):
    """M8: discover and each delivery child spool; the tick sends at most one alert."""

    def fixture(self, root):
        contract = json.loads((Path(__file__).parents[2] / 'deploy/drive-candidate-runtime.production.json').read_text())
        contract.update(podcast_dir=str(root / 'podcast'), candidate_root=str(root / 'candidates'),
                        received_root=str(root / 'received'), state_root=str(root / 'state'),
                        lock_path=str(root / 'receive.lock'), node_binary=str(root / 'node'))
        (root / 'podcast').mkdir()
        (root / 'podcast/episode-registry.json').write_text(json.dumps({'active_episode': 'ep67'}))
        (root / 'state').mkdir()
        partial = root / 'received/ep67/r3/receipt.json'
        partial.parent.mkdir(parents=True)
        partial.write_text(json.dumps({'episode': 'ep67', 'revision': 3, 'complete': False,
                                       'files': [{'name': 'broadcast-script.md'}, {'name': 'title-and-description.md'}]}))
        selection = {'episode': 'ep67', 'selection_reason': 'OLDER_COMPLETE_NEWER_INCOMPLETE', 'selected_revision': 2,
                     'latest_seen_revision': 3, 'latest_complete_revision': 2, 'ready_receipts': [],
                     'revisions': [{'revision': 2, 'receipt': str(root / 'received/ep67/r2/receipt.json'), 'complete': True},
                                   {'revision': 3, 'receipt': str(partial), 'complete': False, 'missing': ['candidate-review.md']}]}
        return contract, selection

    def run_tick(self, root, steps_that_skip):
        contract, selection = self.fixture(root)
        seen_spools = []

        class Drive:
            def close(self): pass

        def spool_line(label):
            spool = os.environ['JCV_ROUND_ALERT_SPOOL']
            seen_spools.append(spool)
            with open(spool, 'a', encoding='utf-8') as stream:
                stream.write(json.dumps({'path_label': label, 'episode': 'ep67', 'title': 't', 'body': label + ' 跳過 1 項、共 2 項'}) + '\n')

        def discover(*_args):
            if 'discover' in steps_that_skip: spool_line('discover')
            return selection

        def deliver(argv):
            if 'deliver' in steps_that_skip: spool_line('deliver r' + argv[argv.index('--revision') + 1])
            return {'status': 'DELIVERED'}

        sent = []

        def flush(c, spool):
            lines = spool.read_text().splitlines() if spool.exists() else []
            if lines: sent.append(lines)
            spool.unlink(missing_ok=True)

        result = tick.run_tick(contract, root / 'c.json', now=dt.datetime.fromisoformat('2026-10-30T06:00:00+00:00'),
                               drive_factory=Drive, discover=discover, deliver=deliver, flush_alerts=flush)
        return result, sent, seen_spools

    def test_discover_and_two_deliveries_skipping_send_exactly_one_alert(self):
        with tempfile.TemporaryDirectory() as tmp:
            result, sent, spools = self.run_tick(Path(tmp), {'discover', 'deliver'})
        self.assertEqual(result['status'], 'DELIVERED')
        self.assertEqual(len(spools), 3)
        self.assertEqual(len(set(spools)), 1)
        self.assertEqual(len(sent), 1)
        self.assertEqual(len(sent[0]), 3)
        self.assertNotIn('JCV_ROUND_ALERT_SPOOL', os.environ)

    def test_nothing_skipped_sends_nothing(self):
        with tempfile.TemporaryDirectory() as tmp:
            result, sent, _ = self.run_tick(Path(tmp), set())
        self.assertEqual(result['status'], 'DELIVERED')
        self.assertEqual(sent, [])

    def test_alert_is_flushed_once_even_when_the_tick_stops(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            contract, selection = self.fixture(root)
            sent = []

            class Drive:
                def close(self): pass

            def discover(*_args):
                with open(os.environ['JCV_ROUND_ALERT_SPOOL'], 'a', encoding='utf-8') as stream:
                    stream.write(json.dumps({'body': 'discover 跳過 1 項、共 2 項'}) + '\n')
                raise ValueError('INCOMPLETE_LISTING')

            def flush(c, spool):
                sent.append(spool.read_text().splitlines()); spool.unlink()

            with self.assertRaisesRegex(ValueError, 'INCOMPLETE_LISTING'):
                tick.run_tick(contract, root / 'c.json', now=dt.datetime.fromisoformat('2026-10-30T06:00:00+00:00'),
                              drive_factory=Drive, discover=discover, deliver=lambda a: {'status': 'DELIVERED'},
                              flush_alerts=flush)
            self.assertEqual(len(sent), 1)
            self.assertNotIn('JCV_ROUND_ALERT_SPOOL', os.environ)


    def test_each_tick_gets_its_own_regular_spool_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'round-alerts.jsonl').mkdir()  # stale/hostile fixed name is never used
            result, sent, spools = self.run_tick(root, {'discover'})
            self.assertEqual(result['status'], 'DELIVERED')
            self.assertEqual(len(sent), 1)
            self.assertNotEqual(Path(spools[0]).name, 'round-alerts.jsonl')
            self.assertFalse(Path(spools[0]).exists())

    def test_spool_creation_failure_does_not_stop_receiving(self):
        import contextlib, io
        err = io.StringIO()
        with tempfile.TemporaryDirectory() as tmp, contextlib.redirect_stderr(err), \
                mock.patch.object(tick.tempfile, 'mkstemp', side_effect=PermissionError(13, 'denied')):
            result, sent, spools = self.run_tick(Path(tmp), {'discover'})
        self.assertEqual(result['status'], 'DELIVERED')
        self.assertEqual(len(spools), 1)  # children still only record into a spool path
        self.assertEqual(len(sent), 1)
        self.assertIn('spool_create error=PermissionError', err.getvalue())

    def test_unflushed_spool_is_moved_to_pending_not_deleted(self):
        import contextlib, io
        timeout = tick.subprocess.TimeoutExpired('node', 60)
        for failure in (timeout, FileNotFoundError()):
            with self.subTest(failure=type(failure).__name__), tempfile.TemporaryDirectory() as tmp, \
                    contextlib.redirect_stderr(io.StringIO()), \
                    mock.patch.object(tick.subprocess, 'run', side_effect=failure):
                root = Path(tmp)
                spool, pending = root / 'round-alerts-x.jsonl', root / tick.ROUND_ALERT_PENDING
                spool.write_text('{"body":"new"}\n'); pending.write_text('{"body":"old"}\n')
                tick.flush_round_alerts({'node_binary': 'node', 'podcast_dir': tmp}, spool)
                self.assertEqual(pending.read_text(), '{"body":"old"}\n{"body":"new"}\n')
                self.assertFalse(spool.exists())

    def test_delivery_child_alert_diagnostics_are_relayed(self):
        import io, contextlib
        buf = io.StringIO()
        with contextlib.redirect_stderr(buf):
            tick.relay_alert_diagnostics(b'secret noise\n{"status":"OPS_ALERT_SPOOL_ERROR","error":"EACCES"}\n{"status":"OTHER"}\n')
        lines = buf.getvalue().splitlines()
        self.assertEqual(len(lines), 1)
        self.assertIn('OPS_ALERT_SPOOL_ERROR', lines[0])
        self.assertNotIn('secret', buf.getvalue())


if __name__ == '__main__':
    unittest.main()
