import sys
sys.dont_write_bytecode = True
import contextlib, datetime, hashlib, importlib.util, io, json, os, shutil, subprocess, tempfile, threading, unittest
from pathlib import Path
from unittest import mock
spec = importlib.util.spec_from_file_location('drive_batch_receipt', Path(__file__).with_name('drive-batch-receipt.py'))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)

NOW = datetime.datetime(2026, 12, 4, 12, 5, tzinfo=datetime.timezone.utc)  # 20:05 Taipei
MINUTE = datetime.timedelta(minutes=1)
SIBLING = Path(__file__).with_name('prepare-drive-session.mjs')


def sha(raw): return hashlib.sha256(raw).hexdigest()


class Batch:
    """A brief binding two inputs, and an inbox listing that each test can edit."""
    def __init__(self, root):
        self.root = Path(root)
        self.inputs = {'ep78/editorial-intake-sources/postclose/mops-conferences-sii-202612.json': b'{"sii":1}',
                       'ep78/editorial-intake-sources/postclose/mops-conferences-otc-202612.json': b'{"otc":1}'}
        self.brief = {'schema_version': 'cowork-brief/v1', 'episode': 'ep78', 'episode_number': 78,
                      'phase': 'research', 'slot_type': 'fri', 'air_date': '2026-12-04',
                      'post_close_witness': {}, 'canonical_contract': {}, 'task': {}, 'guardrails': [],
                      'input_dispositions': {}, 'output_contract': {},
                      'required_inputs': [{'role': 'postclose_mops_%d' % i, 'path': p, 'sha256': sha(raw),
                                           'bytes': len(raw), 'producer_lane': 'none'}
                                          for i, (p, raw) in enumerate(self.inputs.items(), 1)]}
        self.podcast = self.root / 'podcast'
        (self.podcast / 'ep78/cowork').mkdir(parents=True)
        (self.podcast / 'episode-registry.json').write_text(json.dumps({'episodes': {
            'ep77': {'air_date': '2026-12-02'}, 'ep78': {'air_date': '2026-12-04'}}}))
        self.brief_path = self.podcast / 'ep78/cowork/brief.research.json'
        self.out = self.root / 'receipts'
        self.write_brief()

    def write_brief(self):
        self.brief_path.write_text(json.dumps(self.brief, ensure_ascii=False))
        raw = self.brief_path.read_bytes()
        self.rows = [self.row('brief', m.drive_name('ep78', 'ep78/cowork/brief.research.json', sha(raw)), raw)]
        self.rows += [self.row('f%d' % i, m.drive_name('ep78', p, sha(raw)), raw)
                      for i, (p, raw) in enumerate(self.inputs.items())]

    @staticmethod
    def row(ident, name, raw, path=None, hashes=True):
        row = {'Path': path or name, 'Name': name, 'Size': len(raw), 'MimeType': 'application/json',
               'ModTime': '2026-12-04T12:00:00Z', 'IsDir': False, 'ID': ident}
        if hashes: row['Hashes'] = {'md5': hashlib.md5(raw).hexdigest(), 'sha256': sha(raw)}
        return row

    def listing(self):
        path = self.root / ('listing-%d.json' % len(list(self.root.glob('listing-*.json'))))
        path.write_text(json.dumps(self.rows)); return str(path)

    def fake_rclone(self, calls=None):
        rows = json.dumps(self.rows).encode()
        def run(command, **kw):
            if calls is not None: calls.append(command)
            return subprocess.CompletedProcess(command, 0, rows, b'')
        return run

    def main(self, args, now=NOW, run=None):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = m.main(args, now=now, run=run or self.fake_rclone())
        summary = json.loads(out.getvalue())
        receipt = json.loads(Path(summary['receipt']).read_text()) if summary.get('receipt') else None
        self.last = summary
        return code, summary, receipt

    def live(self, *extra, now=NOW, run=None):
        return self.main(['--podcast-root', str(self.podcast), '--date', '2026-12-04', '--rclone-remote', 'gdrive:',
                          '--out-dir', str(self.out)] + list(extra), now=now, run=run)

    def replay(self, *extra, now=NOW):
        return self.main(['--brief', str(self.brief_path), '--episode', 'ep78', '--date', '2026-12-04',
                          '--listing', self.listing(), '--out-dir', str(self.out)] + list(extra), now=now)


class BatchReceiptTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.b = Batch(self.tmp.name)
    def tearDown(self): self.tmp.cleanup()
    def fresh(self):
        self.tmp.cleanup(); self.tmp = tempfile.TemporaryDirectory(); self.b = Batch(self.tmp.name)

    def test_complete_live_batch_is_claimed_once_and_receipts_stay_immutable(self):
        code, summary, receipt = self.b.live()
        self.assertEqual(code, 0)
        self.assertEqual((receipt['status'], receipt['mode'], receipt['expected'], receipt['verified']),
                         ('COMPLETE', 'live', 3, 3))
        self.assertEqual(summary['dispatch'], {'eligible': True, 'reason': 'BATCH_COMPLETE', 'claim': 'ACQUIRED', 'now': True})
        self.assertEqual((receipt['drive_writes'], receipt['brief']['drive_ids']), (0, ['brief']))
        marker = Path(summary['claim_marker']); first = marker.read_bytes()
        self.assertEqual(json.loads(first)['receipt'], Path(summary['receipt']).name)
        code2, summary2, receipt2 = self.b.live(now=NOW + 10 * MINUTE)
        self.assertEqual(code2, 4)
        self.assertEqual(summary2['dispatch']['claim'], 'ALREADY_CLAIMED'); self.assertFalse(summary2['dispatch']['now'])
        self.assertEqual(receipt2['batch_key'], receipt['batch_key'])
        self.assertNotEqual(summary2['receipt'], summary['receipt'])
        self.assertEqual(marker.read_bytes(), first)
        self.assertEqual(Path(summary['receipt']).read_text(), json.dumps(receipt, ensure_ascii=False, indent=2) + '\n')
        latest = json.loads((marker.parent / 'latest.json').read_text())
        self.assertEqual(latest['checked_at_utc'], receipt2['checked_at_utc'])
        self.assertEqual([p.name for p in marker.parent.glob('.tmp-*')], [])

    def test_one_missing_input_keeps_dispatch_closed_and_names_it(self):
        del self.b.rows[2]
        code, summary, receipt = self.b.live()
        self.assertEqual(code, 3)
        self.assertEqual(receipt['dispatch'], {'eligible': False, 'reason': 'BATCH_INCOMPLETE'})
        self.assertEqual([x['path'] for x in receipt['missing']],
                         ['ep78/editorial-intake-sources/postclose/mops-conferences-otc-202612.json'])
        self.assertIsNone(summary['claim_marker'])
        self.assertFalse(list((self.b.out / 'ep78').glob('complete-*')))

    def test_brief_absent_from_drive_is_its_own_reason(self):
        del self.b.rows[0]
        code, _, receipt = self.b.live()
        self.assertEqual((code, receipt['dispatch']['reason'], receipt['brief']['status']), (3, 'BRIEF_NOT_ON_DRIVE', 'MISSING'))

    def test_items_are_found_by_upload_name_not_by_content_alone(self):
        sii, otc = self.b.rows[1], self.b.rows[2]
        with self.subTest('swapped names'):
            self.b.rows[1:] = [dict(sii, Name=otc['Name'], Path=otc['Name']), dict(otc, Name=sii['Name'], Path=sii['Name'])]
            code, _, receipt = self.b.live()
            self.assertEqual((code, receipt['dispatch']['reason'], len(receipt['conflicts'])), (3, 'BATCH_CONFLICT', 2))
            self.assertEqual({c['status'] for c in receipt['conflicts']}, {'MISMATCH'})
        with self.subTest('right bytes under a foreign name do not count'):
            self.b.rows[1:] = [sii, dict(otc, Name='EP78-copy-of-otc.json', Path='EP78-copy-of-otc.json')]
            code, _, receipt = self.b.live(now=NOW + MINUTE)
            self.assertEqual(code, 3); self.assertEqual(len(receipt['missing']), 1)
        with self.subTest('one Drive file cannot stand for two paths'):
            self.b.rows[1:] = [sii]
            code, _, receipt = self.b.live(now=NOW + 2 * MINUTE)
            self.assertEqual((code, receipt['verified']), (3, 2))

    def test_same_name_different_bytes_is_a_conflict_not_arrival(self):
        good = self.b.rows[1]
        self.b.rows[1] = {**good, 'Hashes': {'sha256': sha(b'other')}}
        code, _, receipt = self.b.live()
        self.assertEqual(code, 3)
        self.assertEqual(receipt['conflicts'][0]['conflicts'][0]['id'], good['ID'])
        self.assertEqual(receipt['missing'], [])

    def test_size_must_match_drive_sha_alone_is_not_enough(self):
        self.b.rows[1]['Size'] += 1
        self.assertEqual(self.b.live()[0], 3)

    def test_repeated_upload_name_is_a_conflict_even_with_identical_bytes(self):
        self.b.rows.append(dict(self.b.rows[1], ID='copy'))
        code, _, receipt = self.b.live()
        self.assertEqual(code, 3)
        self.assertEqual(receipt['conflicts'][0]['status'], 'DUPLICATE_NAME')
        self.assertEqual([c['id'] for c in receipt['conflicts'][0]['conflicts']], ['copy', 'f0'])

    def test_only_direct_inbox_children_with_drive_sha_count(self):
        sub = dict(self.b.rows[1], Path='card-materials/' + self.b.rows[1]['Name'])
        native = dict(self.b.rows[2]); native.pop('Hashes')
        self.b.rows[1:] = [sub, native]
        code, _, receipt = self.b.live()
        self.assertEqual(code, 3); self.assertEqual(receipt['verified'], 1)  # only the brief
        self.assertEqual((len(receipt['missing']), len(receipt['conflicts'])), (1, 1))
        self.assertEqual((receipt['listing']['direct_files'], receipt['listing']['with_sha256']), (2, 1))

    def test_brief_not_produced_yet_is_incomplete_without_listing_drive(self):
        self.b.brief_path.unlink()
        def run(command, **kw): raise AssertionError('must not list Drive')
        code, _, receipt = self.b.live(run=run)
        self.assertEqual(code, 3)
        self.assertEqual(receipt['dispatch'], {'eligible': False, 'reason': 'BRIEF_NOT_PRODUCED'})

    def test_live_listing_is_the_pinned_inbox_read_only(self):
        calls = []
        code, _, receipt = self.b.live(run=self.b.fake_rclone(calls))
        self.assertEqual(code, 0)
        self.assertEqual(calls, [['rclone', 'lsjson', 'gdrive:', '--drive-root-folder-id', m.INBOX_FOLDER,
                                  '--files-only', '--hash', '--drive-skip-shortcuts', '-q']])
        self.assertEqual((receipt['listing']['source'], receipt['listing']['sha256']),
                         ('rclone', sha(json.dumps(self.b.rows).encode())))
        with self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
            m.main(['--podcast-root', str(self.b.podcast), '--rclone-remote', 'gdrive:', '--out-dir', str(self.b.out),
                    '--folder-id', '1VU0wOKFfaPaPNpw1IZ3250recfAehnoV'], now=NOW)

    def test_listing_failure_leaves_error_receipt_and_closed_dispatch(self):
        def run(command, **kw): return subprocess.CompletedProcess(command, 1, b'', b'403 rateLimitExceeded')
        code, _, receipt = self.b.live(run=run)
        self.assertEqual((code, receipt['status'], receipt['dispatch']['eligible']), (2, 'ERROR', False))
        self.assertIn('LISTING_FAILED', receipt['error'])

    def test_no_episode_on_date_is_not_due_and_writes_nothing(self):
        code, summary, _ = self.b.main(['--podcast-root', str(self.b.podcast), '--date', '2026-12-05',
                                        '--rclone-remote', 'gdrive:', '--out-dir', str(self.b.out)])
        self.assertEqual((code, summary['status']), (5, 'NOT_DUE'))
        self.assertFalse(self.b.out.exists())

    def test_replay_never_dispatches_and_never_moves_latest(self):
        code, summary, receipt = self.b.replay()
        self.assertEqual(code, 6)
        self.assertEqual(receipt['dispatch'], {'eligible': False, 'reason': 'REPLAY_ONLY'})
        self.assertEqual((summary['dispatch']['claim'], summary['claim_marker']), (None, None))
        self.assertEqual(sorted(p.name for p in (self.b.out / 'ep78').iterdir() if not p.name.startswith('.')),
                         [Path(summary['receipt']).name])
        with self.subTest('same-second identical replay reuses the receipt'):
            listing = self.b.listing()
            args = ['--brief', str(self.b.brief_path), '--episode', 'ep78', '--date', '2026-12-04',
                    '--listing', listing, '--out-dir', str(self.b.out)]
            self.assertEqual(self.b.main(args)[1]['receipt'], self.b.main(args)[1]['receipt'])

    def test_name_tag_is_replay_only_and_accepts_a_manual_batch(self):
        for row in self.b.rows:
            row['Name'] = row['Path'] = row['Name'].replace('EP78-', 'EP78-2131-', 1)
        self.assertEqual(self.b.replay()[0], 3)
        self.assertEqual(self.b.replay('--name-tag', '2131', now=NOW + MINUTE)[0], 6)
        self.b.rows[1]['Name'] = self.b.rows[1]['Path'] = self.b.rows[1]['Name'].replace('-2131-', '-2016-', 1)
        self.assertEqual(self.b.replay('--name-tag', '2131', now=NOW + 2 * MINUTE)[0], 3)
        self.assertEqual(self.b.replay('--name-tag', '2131', '--name-tag', '2016', now=NOW + 3 * MINUTE)[0], 6)
        for extra in (['--name-tag', '21'], ['--name-tag', '2131', '--rclone-remote', 'gdrive:']):
            with self.subTest(extra), self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
                base = ['--podcast-root', str(self.b.podcast), '--out-dir', str(self.b.out)]
                m.main(base + (extra if '--rclone-remote' in extra else extra + ['--listing', self.b.listing()]), now=NOW)

    def test_invalid_brief_stops_with_error(self):
        first = lambda: self.b.brief['required_inputs'][0]
        cases = {
            'BRIEF_EPISODE_MISMATCH': lambda: self.b.brief.update(episode='ep79', episode_number=79),
            'BRIEF_EPISODE_INVALID': lambda: self.b.brief.update(episode_number=77),
            'BRIEF_AIR_DATE_MISMATCH': lambda: self.b.brief.update(air_date='2026-12-02'),
            'BRIEF_PHASE_NOT_RESEARCH': lambda: self.b.brief.update(phase='writing'),
            'BRIEF_SCHEMA_INVALID': lambda: self.b.brief.pop('output_contract'),
            'BRIEF_REQUIRED_INPUTS_INVALID': lambda: self.b.brief.update(required_inputs=[]),
            'BRIEF_REQUIRED_INPUT_DUPLICATE_PATH': lambda: self.b.brief['required_inputs'].append(dict(first())),
            'BRIEF_REQUIRED_INPUT_INVALID': lambda: first().update(sha256='ABC'),
            'BRIEF_REQUIRED_INPUT_INVALID ': lambda: first().pop('role'),
            'BRIEF_REQUIRED_INPUT_INVALID  ': lambda: first().update(extra=1),
            'BRIEF_REQUIRED_INPUT_INVALID   ': lambda: first().update(bytes=0),
        }
        for reason, mutate in cases.items():
            with self.subTest(reason):
                self.fresh(); mutate(); self.b.write_brief()
                code, _, receipt = self.b.live()
                self.assertEqual(code, 2); self.assertIn(reason.strip(), receipt['error'])
                self.assertFalse(receipt['dispatch']['eligible'])

    def test_brief_without_date_is_checked_against_today_and_needs_episode(self):
        args = ['--brief', str(self.b.brief_path), '--episode', 'ep78', '--rclone-remote', 'gdrive:',
                '--out-dir', str(self.b.out)]
        self.assertEqual(self.b.main(args)[0], 0)
        code, _, receipt = self.b.main(args, now=NOW + 24 * 60 * MINUTE)
        self.assertEqual(code, 2); self.assertIn('BRIEF_AIR_DATE_MISMATCH', receipt['error'])
        code, _, receipt = self.b.main(args[:1] + args[1:2] + args[4:])
        self.assertEqual(code, 2); self.assertIn('EPISODE_REQUIRED_WITH_BRIEF', receipt['error'])

    def test_episode_cannot_steer_receipts_out_of_out_dir(self):
        elsewhere = self.b.root / 'elsewhere'
        code, summary, receipt = self.b.main(['--brief', str(self.b.brief_path), '--episode', str(elsewhere),
                                              '--rclone-remote', 'gdrive:', '--out-dir', str(self.b.out)])
        self.assertEqual(code, 2); self.assertIn('EPISODE_INVALID', receipt['error'])
        self.assertEqual(Path(summary['receipt']).parent, self.b.out.resolve() / 'unknown')
        self.assertFalse(elsewhere.exists())

    def test_registry_with_repeated_key_is_an_error_not_not_due(self):
        (self.b.podcast / 'episode-registry.json').write_text(
            '{"episodes": {"ep78": {"air_date": "2026-12-04"}, "ep78": {"air_date": "2026-12-05"}}}')
        code, _, receipt = self.b.live()
        self.assertEqual(code, 2); self.assertIn('REGISTRY_JSON_DUPLICATE_KEY', receipt['error'])

    def test_latest_never_moves_back_and_a_stale_complete_is_superseded(self):
        missing = [r for r in self.b.rows if r['ID'] != 'f1']
        later = subprocess.CompletedProcess([], 0, json.dumps(missing).encode(), b'')
        self.assertEqual(self.b.live(now=NOW + 5 * MINUTE, run=lambda c, **k: later)[0], 3)
        code, summary, receipt = self.b.live(now=NOW)
        self.assertEqual((code, receipt['status'], summary['dispatch']['claim']), (4, 'COMPLETE', 'SUPERSEDED'))
        self.assertIsNone(summary['claim_marker'])
        latest = json.loads((self.b.out / 'ep78/latest.json').read_text())
        self.assertEqual(latest['status'], 'INCOMPLETE')

    def test_concurrent_runs_claim_a_batch_exactly_once(self):
        codes, errors = [], []
        def go(i):
            try:
                out = io.StringIO()
                code = m.main(['--podcast-root', str(self.b.podcast), '--date', '2026-12-04', '--rclone-remote',
                               'gdrive:', '--out-dir', str(self.b.out)], now=NOW + i * datetime.timedelta(seconds=1),
                              run=self.b.fake_rclone())
                codes.append(code)
            except Exception as error:  # pragma: no cover - surfaced below
                errors.append(error)
        with contextlib.redirect_stdout(io.StringIO()):
            threads = [threading.Thread(target=go, args=(i % 3,)) for i in range(8)]
            for t in threads: t.start()
            for t in threads: t.join()
        self.assertEqual(errors, [])
        self.assertEqual(sorted(codes), [0] + [4] * 7)
        self.assertEqual(len(list((self.b.out / 'ep78').glob('complete-*.json'))), 1)

    def test_interrupted_write_publishes_nothing_and_the_next_run_still_claims(self):
        real_write = os.write
        with mock.patch.object(m.os, 'write', side_effect=OSError(28, 'No space left on device')):
            code, summary, _ = self.b.live()
        self.assertEqual(code, 2); self.assertIn('PUBLISH_FAILED', summary['error'])
        self.assertIsNone(summary['receipt'])
        folder = self.b.out / 'ep78'
        self.assertEqual(sorted(p.name for p in folder.iterdir()), ['.publish.lock'])
        with mock.patch.object(m.os, 'write', side_effect=lambda fd, data: real_write(fd, bytes(data[:7]))):
            code, summary, receipt = self.b.live(now=NOW + MINUTE)  # short writes still land whole files
        self.assertEqual((code, summary['dispatch']['claim']), (0, 'ACQUIRED'))
        self.assertEqual(json.loads(Path(summary['claim_marker']).read_text())['batch_key'], receipt['batch_key'])

    def test_batch_key_ignores_drive_noise_and_tracks_brief_content(self):
        key = self.b.live()[2]['batch_key']
        self.b.rows.append(Batch.row('noise', 'unrelated.md', b'x'))
        self.assertEqual(self.b.live(now=NOW + MINUTE)[2]['batch_key'], key)
        self.b.brief['task'] = {'goal': 'new'}; self.b.write_brief()
        self.assertNotEqual(self.b.live(now=NOW + 2 * MINUTE)[2]['batch_key'], key)

    def test_drive_name_matches_the_feed_uploader(self):
        node = shutil.which('node')
        if not node or not SIBLING.is_file():
            self.skipTest('node or prepare-drive-session.mjs unavailable')
        line = next(l for l in SIBLING.read_text().splitlines() if 'const name = `${episode.toUpperCase()}-' in l)
        expression = line.split('const name = ', 1)[1]
        paths = ['ep78/editorial-intake-sources/postclose/mops-conferences-sii-202612.json', 'audience-and-tone.md',
                 'data/raw/%s.json' % ('a' * 64), 'notes/法說 會議(12月).md', 'README', '.hidden', 'a/b.c.d.txt',
                 'x/' + 'y' * 150 + '.json', 'x/' + 'z' * 140 + '.longextension', 'emoji/\U0001F600' * 3 + '.md']
        digest = 'b' * 64
        script = ("const path = require('path'); const episode = 'ep78'; const out = [];"
                  "for (const relative of JSON.parse(process.argv[1])) { const extension = path.extname(relative);"
                  "const sha = () => '%s'; out.push(%s) } console.log(JSON.stringify(out))") % (
                      digest, expression.replace('sha(raw)', 'sha()'))
        expected = json.loads(subprocess.run([node, '-e', script, json.dumps(paths)], capture_output=True, check=True,
                                             text=True).stdout)
        self.assertEqual([m.drive_name('ep78', p, digest) for p in paths], expected)


if __name__ == '__main__':
    unittest.main()
