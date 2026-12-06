import sys
sys.dont_write_bytecode = True
import contextlib, datetime, hashlib, importlib.util, io, json, subprocess, tempfile, unittest
from pathlib import Path
spec = importlib.util.spec_from_file_location('drive_batch_receipt', Path(__file__).with_name('drive-batch-receipt.py'))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)

NOW = datetime.datetime(2026, 12, 4, 12, 5, tzinfo=datetime.timezone.utc)  # 20:05 Taipei


def sha(raw): return hashlib.sha256(raw).hexdigest()


class Batch:
    """A brief binding two inputs, and an inbox listing that can be edited per test."""
    def __init__(self, root):
        self.root = Path(root)
        self.inputs = {'ep78/editorial-intake-sources/postclose/mops-conferences-sii-202612.json': b'{"sii":1}',
                       'ep78/editorial-intake-sources/postclose/mops-conferences-otc-202612.json': b'{"otc":1}'}
        self.brief = {'schema_version': 'cowork-brief/v1', 'episode': 'ep78', 'air_date': '2026-12-04',
                      'phase': 'research', 'slot_type': 'fri',
                      'required_inputs': [{'role': 'postclose_mops_conferences_%d' % i, 'path': p,
                                           'bytes': len(raw), 'sha256': sha(raw)}
                                          for i, (p, raw) in enumerate(self.inputs.items(), 1)]}
        self.podcast = self.root / 'podcast'
        (self.podcast / 'ep78/cowork').mkdir(parents=True)
        (self.podcast / 'episode-registry.json').write_text(json.dumps({'episodes': {
            'ep77': {'air_date': '2026-12-02'}, 'ep78': {'air_date': '2026-12-04'}}}))
        self.brief_path = self.podcast / 'ep78/cowork/brief.research.json'
        self.write_brief()
        self.rows = [self.row('brief', 'EP78-ep78__cowork__brief.research-%s.json' % self.brief_sha()[:16],
                              self.brief_path.read_bytes())]
        self.rows += [self.row('f%d' % i, 'EP78-%s-%s.json' % (p.replace('/', '__')[:-5], sha(raw)[:16]), raw)
                      for i, (p, raw) in enumerate(self.inputs.items())]

    def write_brief(self): self.brief_path.write_text(json.dumps(self.brief, ensure_ascii=False))
    def brief_sha(self): return sha(self.brief_path.read_bytes())

    @staticmethod
    def row(ident, name, raw, path=None, hashes=True):
        row = {'Path': path or name, 'Name': name, 'Size': len(raw), 'MimeType': 'application/json',
               'ModTime': '2026-12-04T12:00:00Z', 'IsDir': False, 'ID': ident}
        if hashes: row['Hashes'] = {'md5': hashlib.md5(raw).hexdigest(), 'sha256': sha(raw)}
        return row

    def listing(self):
        path = self.root / ('listing-%d.json' % len(list(self.root.glob('listing-*.json'))))
        path.write_text(json.dumps(self.rows)); return str(path)

    def run(self, *extra, listing=True, run=None, now=NOW):
        out = io.StringIO()
        args = ['--brief', str(self.brief_path), '--episode', 'ep78', '--date', '2026-12-04',
                '--out-dir', str(self.root / 'receipts')] + list(extra)
        if listing: args += ['--listing', self.listing()]
        with contextlib.redirect_stdout(out):
            code = m.main(args, now=now, run=run or subprocess.run)
        summary = json.loads(out.getvalue())
        receipt = json.loads(Path(summary['receipt']).read_text()) if summary.get('receipt') else None
        return code, summary, receipt


class BatchReceiptTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.b = Batch(self.tmp.name)
    def tearDown(self): self.tmp.cleanup()

    def test_complete_batch_opens_dispatch_once_and_keeps_immutable_receipts(self):
        code, summary, receipt = self.b.run()
        self.assertEqual(code, 0)
        self.assertEqual((receipt['status'], receipt['expected'], receipt['verified']), ('COMPLETE', 3, 3))
        self.assertEqual(receipt['dispatch'], {'allowed': True, 'reason': 'BATCH_COMPLETE'})
        self.assertEqual(receipt['drive_writes'], 0)
        self.assertEqual(receipt['brief']['drive_ids'], ['brief'])
        marker = Path(summary['complete_marker']); first = marker.read_bytes()
        code2, summary2, receipt2 = self.b.run(now=NOW + datetime.timedelta(minutes=10))
        self.assertEqual(code2, 0); self.assertEqual(receipt2['batch_key'], receipt['batch_key'])
        self.assertNotEqual(summary2['receipt'], summary['receipt'])
        self.assertEqual(marker.read_bytes(), first)  # append-once: first completion stays the record
        self.assertEqual(Path(summary['receipt']).read_text(), json.dumps(receipt, ensure_ascii=False, indent=2) + '\n')
        latest = json.loads((marker.parent / 'latest.json').read_text())
        self.assertEqual(latest['checked_at_utc'], receipt2['checked_at_utc'])

    def test_one_missing_input_keeps_dispatch_closed_and_names_it(self):
        del self.b.rows[2]
        code, summary, receipt = self.b.run()
        self.assertEqual(code, 3)
        self.assertEqual(receipt['dispatch'], {'allowed': False, 'reason': 'BATCH_INCOMPLETE'})
        self.assertEqual([x['path'] for x in receipt['missing']],
                         ['ep78/editorial-intake-sources/postclose/mops-conferences-otc-202612.json'])
        self.assertIsNone(summary['complete_marker'])
        self.assertFalse(list((self.b.root / 'receipts/ep78').glob('complete-*')))

    def test_brief_absent_from_drive_is_its_own_reason(self):
        del self.b.rows[0]
        code, _, receipt = self.b.run()
        self.assertEqual(code, 3)
        self.assertEqual(receipt['dispatch']['reason'], 'BRIEF_NOT_ON_DRIVE')
        self.assertEqual(receipt['brief']['status'], 'MISSING')

    def test_same_name_different_bytes_is_mismatch_not_arrival(self):
        good = self.b.rows[1]
        self.b.rows[1] = {**good, 'Hashes': {'sha256': sha(b'other')}}
        code, _, receipt = self.b.run()
        self.assertEqual(code, 3)
        self.assertEqual(receipt['mismatched'][0]['mismatched'][0]['id'], good['ID'])
        self.assertEqual(receipt['missing'], [])

    def test_size_must_match_drive_sha_alone_is_not_enough(self):
        self.b.rows[1]['Size'] += 1
        self.assertEqual(self.b.run()[0], 3)

    def test_only_direct_inbox_children_with_drive_sha_count(self):
        sub = dict(self.b.rows[1], Path='card-materials/' + self.b.rows[1]['Name'])
        native = dict(self.b.rows[2]); native.pop('Hashes')
        self.b.rows[1:] = [sub, native]
        code, _, receipt = self.b.run()
        self.assertEqual(code, 3); self.assertEqual(receipt['verified'], 1)  # only the brief
        self.assertEqual(len(receipt['missing']) + len(receipt['mismatched']), 2)
        self.assertEqual((receipt['listing']['direct_files'], receipt['listing']['with_sha256']), (2, 1))

    def test_duplicate_copies_on_drive_still_verify_and_list_every_id(self):
        self.b.rows.append(dict(self.b.rows[1], ID='copy'))
        code, _, receipt = self.b.run()
        self.assertEqual(code, 0)
        self.assertEqual(receipt['items'][0]['drive_ids'], ['copy', 'f0'])

    def test_brief_not_produced_yet_is_incomplete_without_listing_drive(self):
        self.b.brief_path.unlink()
        calls = []
        def run(command, **kw): calls.append(command); raise AssertionError('must not list Drive')
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = m.main(['--podcast-root', str(self.b.podcast), '--date', '2026-12-04', '--rclone-remote', 'gdrive:',
                           '--out-dir', str(self.b.root / 'receipts')], now=NOW, run=run)
        receipt = json.loads(Path(json.loads(out.getvalue())['receipt']).read_text())
        self.assertEqual(code, 3); self.assertEqual(calls, [])
        self.assertEqual(receipt['dispatch'], {'allowed': False, 'reason': 'BRIEF_NOT_PRODUCED'})

    def test_registry_resolves_episode_and_live_listing_is_read_only(self):
        calls = []
        rows = json.dumps(self.b.rows).encode()
        def run(command, **kw):
            calls.append(command); return subprocess.CompletedProcess(command, 0, rows, b'')
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = m.main(['--podcast-root', str(self.b.podcast), '--date', '2026-12-04', '--rclone-remote', 'gdrive:',
                           '--out-dir', str(self.b.root / 'receipts')], now=NOW, run=run)
        self.assertEqual(code, 0)
        self.assertEqual(calls, [['rclone', 'lsjson', 'gdrive:', '--drive-root-folder-id', m.INBOX_FOLDER,
                                  '--files-only', '--hash', '-q']])
        receipt = json.loads(Path(json.loads(out.getvalue())['receipt']).read_text())
        self.assertEqual(receipt['listing']['source'], 'rclone')
        self.assertEqual(receipt['listing']['sha256'], sha(rows))

    def test_listing_failure_leaves_error_receipt_and_closed_dispatch(self):
        def run(command, **kw): return subprocess.CompletedProcess(command, 1, b'', b'403 rateLimitExceeded')
        code, summary, receipt = self.b.run('--rclone-remote', 'gdrive:', listing=False, run=run)
        self.assertEqual(code, 2)
        self.assertEqual((receipt['status'], receipt['dispatch']['allowed']), ('ERROR', False))
        self.assertIn('LISTING_FAILED', receipt['error'])

    def test_no_episode_on_date_is_not_due_and_writes_nothing(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = m.main(['--podcast-root', str(self.b.podcast), '--date', '2026-12-05', '--listing', self.b.listing(),
                           '--out-dir', str(self.b.root / 'receipts')], now=NOW)
        self.assertEqual(code, 0); self.assertEqual(json.loads(out.getvalue())['status'], 'NOT_DUE')
        self.assertFalse((self.b.root / 'receipts').exists())

    def test_invalid_inputs_stop_with_error(self):
        cases = {
            'BRIEF_EPISODE_MISMATCH': lambda: self.b.brief.update(episode='ep79'),
            'BRIEF_AIR_DATE_MISMATCH': lambda: self.b.brief.update(air_date='2026-12-02'),
            'BRIEF_REQUIRED_INPUT_DUPLICATE_PATH': lambda: self.b.brief['required_inputs'].append(
                dict(self.b.brief['required_inputs'][0])),
            'BRIEF_REQUIRED_INPUT_INVALID': lambda: self.b.brief['required_inputs'][0].update(sha256='ABC'),
        }
        for reason, mutate in cases.items():
            with self.subTest(reason):
                self.tmp.cleanup(); self.tmp = tempfile.TemporaryDirectory(); self.b = Batch(self.tmp.name)
                mutate(); self.b.write_brief()
                code, _, receipt = self.b.run()
                self.assertEqual(code, 2); self.assertIn(reason, receipt['error'])
                self.assertFalse(receipt['dispatch']['allowed'])
        self.tmp.cleanup(); self.tmp = tempfile.TemporaryDirectory(); self.b = Batch(self.tmp.name)
        with self.subTest('same-second identical rerun reuses the receipt'):
            same = self.b.listing()
            first = self.b.run('--listing', same, listing=False); second = self.b.run('--listing', same, listing=False)
            self.assertEqual(first[1]['receipt'], second[1]['receipt'])
        with self.subTest('duplicate listing id'):
            self.b.rows.append(dict(self.b.rows[0]))
            self.assertIn('LISTING_DUPLICATE', self.b.run()[2]['error'])
        with self.subTest('denied test inbox'):
            self.b.rows.pop()
            code, _, receipt = self.b.run('--folder-id', '1VU0wOKFfaPaPNpw1IZ3250recfAehnoV')
            self.assertEqual(code, 2); self.assertIn('FOLDER_DENIED', receipt['error'])

    def test_batch_key_ignores_drive_noise_and_tracks_brief_content(self):
        key = self.b.run()[2]['batch_key']
        self.b.rows.append(Batch.row('noise', 'unrelated.md', b'x'))
        self.assertEqual(self.b.run(now=NOW + datetime.timedelta(seconds=1))[2]['batch_key'], key)
        self.b.brief['task'] = {'goal': 'new'}; self.b.write_brief()
        self.b.rows[0] = Batch.row('brief', 'b.json', self.b.brief_path.read_bytes())
        self.assertNotEqual(self.b.run()[2]['batch_key'], key)


if __name__ == '__main__':
    unittest.main()
