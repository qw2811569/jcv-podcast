import sys
sys.dont_write_bytecode = True
import base64
import importlib.util
import json
import re
import tempfile
import unittest
from unittest import mock
import zlib
from pathlib import Path

spec_disc = importlib.util.spec_from_file_location('discover_drive', Path(__file__).with_name('discover-drive-deliveries.py'))
disc = importlib.util.module_from_spec(spec_disc)
spec_disc.loader.exec_module(disc)

spec_recv = importlib.util.spec_from_file_location('receive_drive', Path(__file__).with_name('receive-drive-drafts.py'))
recv = importlib.util.module_from_spec(spec_recv)
spec_recv.loader.exec_module(recv)

spec_nat = importlib.util.spec_from_file_location('native_adapter', Path(__file__).parent / 'lib/drive-native-adapter.py')
nat = importlib.util.module_from_spec(spec_nat)
spec_nat.loader.exec_module(nat)

spec_batch = importlib.util.spec_from_file_location('batch_receipt', Path(__file__).with_name('drive-batch-receipt.py'))
batch = importlib.util.module_from_spec(spec_batch)
spec_batch.loader.exec_module(batch)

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
    def test_a_p3_03_null_title_row_skipped_in_discover_and_cards(self):
        drive = FakeDrive()
        drive.add_revision(1, complete=True)
        # Inject null title listing rows in episode root & cards folder
        drive.add('null-ep-row', None, 'ep-folder', 'text/plain')
        drive.add('cards-dir', 'cards', 'ep-folder', FOLDER)
        drive.add('null-card-row', None, 'cards-dir', 'text/plain')
        drive.add('cards-r0', 'r0', 'cards-dir', FOLDER)
        drive.add('card-readme', 'README.md', 'cards-r0', 'text/markdown', b'ok')
        drive.add('card-data', 'card-data.json', 'cards-r0', 'application/json', b'{"ok":true}')

        alerts = []
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            result = disc.discover('ep67', root / 'out', root / 'state', drive, notify=lambda t, b: alerts.append((t, b)))
        self.assertEqual(result['selected_revision'], 1)
        self.assertIn('SKIPPED_NON_STRING_TITLE_ROWS:1', result['warnings'])
        self.assertIn('CARD_LISTING_NON_STRING_TITLE_SKIPPED', result['cards']['warnings'])
        self.assertEqual(len(alerts), 1)
        self.assertRegex(alerts[0][1], r'跳過 1 項、共 \d+ 項')

    def test_a_p3_04_null_mime_type_does_not_crash_with_attribute_error(self):
        meta_null_mime = {'id': 'abc123', 'title': 'README.md', 'parent_ids': ['folder1'], 'mime_type': None}

        # 1) receive-drive-drafts ReadonlyDrive.raw
        rd = object.__new__(recv.ReadonlyDrive)
        rd.tool = lambda name, args: {'b64_string': base64.b64encode(b'hello').decode(), 'file_size_bytes': 5}
        self.assertEqual(rd.raw({**meta_null_mime, 'url': 'https://example.invalid'}), b'hello')

        # 2) lib/drive-native-adapter NativeDrive.raw
        ad = object.__new__(nat.NativeDrive)
        ad.tool = lambda name, args: {'b64_string': base64.b64encode(b'hello').decode(), 'file_size_bytes': 5}
        self.assertEqual(ad.raw(meta_null_mime), b'hello')

        # 3) discover-drive-deliveries null mime_type on card original succeeds cleanly
        drive = FakeDrive()
        drive.add_revision(0, complete=True)
        drive.add('cards-dir', 'cards', 'ep-folder', FOLDER)
        drive.add('cards-r0', 'r0', 'cards-dir', FOLDER)
        drive.add('card-readme', 'README.md', 'cards-r0', None, b'card readme')
        drive.add('card-data', 'card-data.json', 'cards-r0', None, b'{"ok":true}')
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            result = disc.discover('ep67', root / 'out', root / 'state', drive)
        self.assertEqual(result['cards']['revisions'][0]['complete'], True)

    def test_c_p3_04_older_failed_revision_skipped_when_strictly_newer_complete_exists(self):
        drive = FakeDrive()
        r0_folder, _ = drive.add_revision(0, complete=True)
        drive.add_revision(1, complete=True)

        orig_collect = disc.collect_revision

        def patched_collect(episode, revision, folder, output_root, d):
            if revision == 0:
                raise RuntimeError('transient corrupt local r0 receipt')
            return orig_collect(episode, revision, folder, output_root, d)

        alerts = []
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with unittest.mock.patch.object(disc, 'collect_revision', side_effect=patched_collect):
                result = disc.discover('ep67', root / 'out', root / 'state', drive, notify=lambda t, b: alerts.append((t, b)))
        self.assertEqual(result['selected_revision'], 1)
        self.assertEqual(result['latest_complete_revision'], 1)
        self.assertTrue(any('r0: REVISION_COLLECT_ERROR:RuntimeError' in w for w in result['warnings']))
        self.assertEqual(len(alerts), 1)
        self.assertRegex(alerts[0][1], r'跳過 1 項、共 \d+ 項')

    def test_c_p3_04_blocks_when_failed_revision_ge_latest_complete_or_incomplete_listing(self):
        # 1) failed revision >= latest_complete (r1 fails while r0 complete) -> raises
        drive = FakeDrive()
        drive.add_revision(0, complete=True)
        drive.add_revision(1, complete=True)
        orig_collect = disc.collect_revision

        def fail_r1(episode, revision, folder, output_root, d):
            if revision == 1:
                raise RuntimeError('newer r1 broken')
            return orig_collect(episode, revision, folder, output_root, d)

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with unittest.mock.patch.object(disc, 'collect_revision', side_effect=fail_r1):
                with self.assertRaises(RuntimeError):
                    disc.discover('ep67', root / 'out', root / 'state', drive)

        # 2) INCOMPLETE_LISTING on older r0 still stops immediately
        def incomplete_r0(episode, revision, folder, output_root, d):
            if revision == 0:
                raise ValueError('INCOMPLETE_LISTING')
            return orig_collect(episode, revision, folder, output_root, d)

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with unittest.mock.patch.object(disc, 'collect_revision', side_effect=incomplete_r0):
                with self.assertRaisesRegex(ValueError, 'INCOMPLETE_LISTING'):
                    disc.discover('ep67', root / 'out', root / 'state', drive)

    def test_c_p3_06_corrupt_older_fri_feed_state_skipped_only_when_newer_done_sha_verified(self):
        brief = {'air_date': '2026-10-02', 'slot_type': 'fri'}
        packet_sha = 'a' * 64
        brief_sha = 'b' * 64
        brief_row = {'drive_ids': ['brief-drive-1'], 'sha256': brief_sha}
        done_state = {
            'status': 'DONE',
            'date': '2026-10-02',
            'slot': 'fri',
            'upload': {
                'status': 'DONE',
                'episode': 'ep60',
                'packet_id': batch.PACKET_ID,
                'packet_raw_sha256': packet_sha,
                'verified_files': [
                    {'drive_id': 'brief-drive-1', 'sha256': brief_sha, 'readback_sha256': brief_sha}
                ],
            },
        }

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / '2026-10-02-fri.json').write_text('{corrupt-legacy-json')
            (root / '2026-10-02-fri-1.json').write_text(json.dumps(done_state))
            alerts = []
            res = batch.check_handoff(root, 'ep60', brief, packet_sha, brief_row, notify=lambda t, b: alerts.append((t, b)))
            self.assertEqual(res['status'], 'VERIFIED')
            self.assertEqual(res['latest'], '2026-10-02-fri-1')
            self.assertEqual(len(res['skipped_feed_states']), 1)
            self.assertEqual(len(alerts), 1)
            self.assertRegex(alerts[0][1], r'跳過 1 項、共 2 項')

            # Notify throwing must not block check_handoff
            res2 = batch.check_handoff(root, 'ep60', brief, packet_sha, brief_row, notify=lambda t, b: (_ for _ in ()).throw(OSError('alert down')))
            self.assertEqual(res2['status'], 'VERIFIED')

            # Negative 1: newer DONE state mismatches packet_sha -> raises
            with self.assertRaises(batch.BatchError):
                batch.check_handoff(root, 'ep60', brief, 'c' * 64, brief_row)

            # Negative 2: newer state STOPPED + older corrupt -> raises
            (root / '2026-10-02-fri-1.json').write_text(json.dumps({**done_state, 'status': 'STOPPED'}))
            with self.assertRaises(batch.BatchError):
                batch.check_handoff(root, 'ep60', brief, packet_sha, brief_row)

            # Negative 3: newer fri-2 corrupt while fri DONE -> raises
            (root / '2026-10-02-fri-1.json').write_text(json.dumps(done_state))
            (root / '2026-10-02-fri-2.json').write_text('{corrupt-newer-json')
            with self.assertRaises(batch.BatchError):
                batch.check_handoff(root, 'ep60', brief, packet_sha, brief_row)


if __name__ == '__main__':
    unittest.main()
