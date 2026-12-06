import sys
sys.dont_write_bytecode = True
import contextlib, copy, datetime, hashlib, importlib.util, io, json, os, shutil, subprocess, tempfile, threading, unittest
from pathlib import Path
from unittest import mock
spec = importlib.util.spec_from_file_location('drive_batch_receipt', Path(__file__).with_name('drive-batch-receipt.py'))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)

PODCAST = Path(__file__).resolve().parent.parent
BRIEF = json.loads((PODCAST / 'ep60/cowork/brief.research.json').read_text())  # a schema-valid Friday brief
NOW = datetime.datetime(2026, 10, 2, 12, 5, tzinfo=datetime.timezone.utc)   # 20:05 Taipei on its air date
MINUTE = datetime.timedelta(minutes=1)


def sha(raw): return hashlib.sha256(raw).hexdigest()


def registry_bytes(status):
    """A Friday registry; the publish-only successor differs from the pin only by ep59's status."""
    return (json.dumps({'active_episode': 'ep60', 'episodes': {
        'ep59': {'air_date': '2026-09-30', 'slot_type': 'wed', 'status': status},
        'ep60': {'air_date': '2026-10-02', 'slot_type': 'fri'}}}, indent=2) + '\n').encode()


class Batch:
    """The EP60 brief in a scratch podcast root, plus inbox and method listings each test can edit."""
    def __init__(self, root):
        self.root = Path(root)
        self.brief = copy.deepcopy(BRIEF)
        self.podcast = self.root / 'podcast'
        (self.podcast / 'ep60/cowork').mkdir(parents=True)
        (self.podcast / 'episode-registry.json').write_text(json.dumps({'episodes': {
            'ep59': {'air_date': '2026-09-30'}, 'ep60': {'air_date': '2026-10-02'}}}))
        self.brief_path = self.podcast / 'ep60/cowork/brief.research.json'
        self.out = self.root / 'receipts'
        self.files = {}  # inbox name -> bytes, served by `rclone cat`
        self.write_brief()

    def write_brief(self):
        self.brief_path.write_text(json.dumps(self.brief, ensure_ascii=False, indent=2))
        raw = self.brief_path.read_bytes()
        plan = m.contract({'mode': 'plan', 'brief': raw.decode(), 'brief_sha256': sha(raw), 'schema_root': str(PODCAST)})
        assert plan['valid'], plan['errors']
        self.plan = plan
        self.inbox = [self.row('brief', plan['brief_name'], len(raw), sha(raw))]
        self.methods = []
        for ref, item in zip(self.brief['required_inputs'], plan['items']):
            if item['route'] == 'inbox':
                self.inbox.append(self.row('i%d' % len(self.inbox), item['inbox_name'], ref['bytes'], ref['sha256']))
            elif item['route'] == 'method':
                self.methods.append(self.row('m%d' % len(self.methods), ref['path'], ref['bytes'], ref['sha256']))

    def ref(self, path): return next(r for r in self.brief['required_inputs'] if r['path'] == path)
    def item(self, path): return next(i for i in self.plan['items'] if i['path'] == path)
    def inbox_row(self, path): return next(r for r in self.inbox if r['Name'] == self.item(path)['inbox_name'])

    @staticmethod
    def row(ident, name, size, digest, path=None, hashes=True):
        row = {'Path': path or name, 'Name': name, 'Size': size, 'MimeType': 'application/json',
               'ModTime': '2026-10-02T12:00:00Z', 'IsDir': False, 'ID': ident}
        if hashes: row['Hashes'] = {'sha256': digest}
        return row

    def save(self, rows, label):
        path = self.root / ('%s-%d.json' % (label, len(list(self.root.glob(label + '-*.json')))))
        path.write_text(json.dumps(rows)); return str(path)

    def fake_rclone(self, calls=None):
        inbox, methods, files = json.dumps(self.inbox).encode(), json.dumps(self.methods).encode(), dict(self.files)
        def run(command, **kw):
            if calls is not None: calls.append(command)
            remote = command[2]
            if command[1] == 'lsjson':
                rows = inbox if 'root_folder_id=' + m.INBOX_FOLDER in remote else methods
                return subprocess.CompletedProcess(command, 0, rows, b'')
            name = remote.rsplit(':', 1)[1]
            return subprocess.CompletedProcess(command, 0, files[name], b'')
        return run

    def main(self, args, now=NOW, run=None):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = m.main(args, now=now, run=run or self.fake_rclone())
        summary = json.loads(out.getvalue())
        receipt = json.loads(Path(summary['receipt']).read_text()) if summary.get('receipt') else None
        return code, summary, receipt

    def live(self, *extra, now=NOW, run=None):
        return self.main(['--podcast-root', str(self.podcast), '--schema-root', str(PODCAST), '--date', '2026-10-02',
                          '--rclone-remote', 'gdrive:', '--out-dir', str(self.out)] + list(extra), now=now, run=run)

    def replay(self, *extra, now=NOW, methods=True):
        args = ['--brief', str(self.brief_path), '--episode', 'ep60', '--date', '2026-10-02', '--schema-root', str(PODCAST),
                '--listing', self.save(self.inbox, 'inbox'), '--out-dir', str(self.out)]
        if methods: args += ['--method-listing', self.save(self.methods, 'methods')]
        return self.main(args + list(extra), now=now)


class BatchReceiptTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.b = Batch(self.tmp.name)
    def tearDown(self): self.tmp.cleanup()
    def fresh(self):
        self.tmp.cleanup(); self.tmp = tempfile.TemporaryDirectory(); self.b = Batch(self.tmp.name)

    def test_normal_feed_delivery_is_complete_and_claimed_once(self):
        code, summary, receipt = self.b.live()
        self.assertEqual(code, 0)
        self.assertEqual((receipt['status'], receipt['mode']), ('COMPLETE', 'live'))
        self.assertEqual((receipt['expected'], receipt['verified']), (155, 155))  # brief + 149 inbox + 5 method
        self.assertEqual(sorted(receipt['not_transported']), ['.tmp/post-close/latest.json', 'tools/episode-types.json'])
        self.assertEqual(summary['dispatch'], {'eligible': True, 'reason': 'BATCH_COMPLETE', 'claim': 'ACQUIRED', 'now': True})
        self.assertEqual((receipt['drive_writes'], receipt['brief']['drive_ids']), (0, ['brief']))
        marker = Path(summary['claim_marker']); first = marker.read_bytes()
        self.assertEqual(json.loads(first)['receipt'], Path(summary['receipt']).name)
        code2, summary2, receipt2 = self.b.live(now=NOW + 10 * MINUTE)
        self.assertEqual((code2, summary2['dispatch']['claim'], summary2['dispatch']['now']), (4, 'ALREADY_CLAIMED', False))
        self.assertEqual(receipt2['batch_key'], receipt['batch_key'])
        self.assertEqual(marker.read_bytes(), first)
        self.assertEqual(Path(summary['receipt']).read_bytes(), m._encode(receipt))
        self.assertEqual(json.loads((marker.parent / 'latest.json').read_text())['checked_at_utc'], receipt2['checked_at_utc'])
        self.assertEqual([p.name for p in marker.parent.glob('.tmp-*')], [])

    def test_one_missing_inbox_input_keeps_dispatch_closed_and_names_it(self):
        path = 'ep60/editorial-intake.json' if any(r['path'] == 'ep60/editorial-intake.json' for r in self.b.brief['required_inputs']) \
            else next(i['path'] for i in self.b.plan['items'] if i['route'] == 'inbox')
        self.b.inbox.remove(self.b.inbox_row(path))
        code, summary, receipt = self.b.live()
        self.assertEqual(code, 3)
        self.assertEqual(receipt['dispatch'], {'eligible': False, 'reason': 'BATCH_INCOMPLETE'})
        self.assertEqual([x['path'] for x in receipt['missing']], [path])
        self.assertIsNone(summary['claim_marker'])

    def test_method_files_are_checked_in_the_method_folder(self):
        with self.subTest('missing method'):
            self.b.methods.pop()
            code, _, receipt = self.b.live()
            self.assertEqual((code, receipt['missing'][0]['route']), (3, 'method'))
        self.fresh()
        with self.subTest('changed method'):
            self.b.methods[0]['Hashes']['sha256'] = sha(b'edited')
            code, _, receipt = self.b.live()
            self.assertEqual((code, receipt['conflicts'][0]['route'], receipt['conflicts'][0]['status']), (3, 'method', 'MISMATCH'))
        with self.subTest('replay without a method listing cannot be complete'):
            self.fresh()
            code, _, receipt = self.b.replay(methods=False)
            self.assertEqual(code, 3); self.assertEqual({x['status'] for x in receipt['missing']}, {'METHOD_NOT_LISTED'})

    def test_brief_absent_from_drive_is_its_own_reason(self):
        del self.b.inbox[0]
        code, _, receipt = self.b.live()
        self.assertEqual((code, receipt['dispatch']['reason'], receipt['brief']['status']), (3, 'BRIEF_NOT_ON_DRIVE', 'MISSING'))

    def test_items_are_found_by_upload_name_not_by_content_alone(self):
        a, b = [r for r in self.b.inbox[1:3]]
        with self.subTest('swapped names'):
            a_name, b_name = a['Name'], b['Name']
            a['Name'] = a['Path'] = b_name; b['Name'] = b['Path'] = a_name
            code, _, receipt = self.b.live()
            self.assertEqual((code, receipt['dispatch']['reason'], len(receipt['conflicts'])), (3, 'BATCH_CONFLICT', 2))
        self.fresh()
        with self.subTest('right bytes under a foreign name do not count'):
            row = self.b.inbox[1]; row['Name'] = row['Path'] = 'EP60-copy.json'
            code, _, receipt = self.b.live()
            self.assertEqual((code, len(receipt['missing'])), (3, 1))

    def test_size_or_sha_difference_is_a_conflict(self):
        self.b.inbox[1]['Size'] += 1
        self.assertEqual(self.b.live()[0], 3)
        self.fresh(); self.b.inbox[1]['Hashes'] = {'sha256': sha(b'other')}
        code, _, receipt = self.b.live()
        self.assertEqual((code, receipt['conflicts'][0]['conflicts'][0]['id']), (3, self.b.inbox[1]['ID']))

    def test_repeated_upload_name_is_a_conflict_even_with_identical_bytes(self):
        self.b.inbox.append(dict(self.b.inbox[1], ID='copy'))
        code, _, receipt = self.b.live()
        self.assertEqual((code, receipt['conflicts'][0]['status']), (3, 'DUPLICATE_NAME'))

    def test_only_direct_children_with_drive_sha_count_and_shortcuts_are_skipped(self):
        sub = dict(self.b.inbox[1], Path='card-materials/' + self.b.inbox[1]['Name'])
        native = dict(self.b.inbox[2]); native.pop('Hashes')
        shortcut = dict(self.b.inbox[3], ID='target1\tshortcut1')
        self.b.inbox[1:4] = [sub, native, shortcut]
        code, _, receipt = self.b.live()
        self.assertEqual(code, 3)
        self.assertEqual((len(receipt['missing']), len(receipt['conflicts'])), (2, 1))
        self.assertEqual(receipt['listing']['shortcuts_skipped'], 1)

    def test_friday_registry_may_be_the_feed_accepted_publish_successor(self):
        pinned, published = registry_bytes('in_production'), registry_bytes('published')
        ref = self.b.ref('episode-registry.json'); ref.update(sha256=sha(pinned), bytes=len(pinned))
        self.b.write_brief()
        self.b.inbox.remove(self.b.inbox_row('episode-registry.json'))
        name = self.b.plan['registry_probe'].replace('0' * 16, sha(published)[:16])
        self.b.inbox.append(Batch.row('reg', name, len(published), sha(published)))
        self.b.files[name] = published
        calls = []
        code, _, receipt = self.b.live(run=self.b.fake_rclone(calls))
        self.assertEqual(code, 0)
        self.assertEqual(next(i for i in receipt['items'] if i['path'] == 'episode-registry.json')['status'], 'VERIFIED_FRIDAY_PUBLISH')
        self.assertEqual([c[1] for c in calls], ['lsjson', 'lsjson', 'cat'])
        with self.subTest('an unrelated registry is a conflict'):
            self.b.files[name] = registry_bytes('cancelled')
            self.b.inbox[-1].update(Size=len(self.b.files[name]), Hashes={'sha256': sha(self.b.files[name])},
                                    Name=self.b.plan['registry_probe'].replace('0' * 16, sha(self.b.files[name])[:16]))
            self.b.files[self.b.inbox[-1]['Name']] = self.b.files.pop(name)
            code, _, receipt = self.b.live(now=NOW + MINUTE)
            self.assertEqual((code, receipt['conflicts'][0]['path']), (3, 'episode-registry.json'))
        with self.subTest('bytes that differ from Drive metadata stop the run'):
            self.b.files[self.b.inbox[-1]['Name']] = published
            code, _, receipt = self.b.live(now=NOW + 2 * MINUTE)
            self.assertEqual(code, 2); self.assertIn('REGISTRY_CANDIDATE_DRIFT', receipt['error'])
        with self.subTest('a replay cannot read the candidate'):
            self.assertEqual(self.b.replay(now=NOW + 3 * MINUTE)[2]['missing'][0]['status'], 'REGISTRY_NOT_READ')

    def test_brief_not_produced_yet_is_incomplete_without_listing_drive(self):
        self.b.brief_path.unlink()
        def run(command, **kw): raise AssertionError('must not list Drive')
        code, _, receipt = self.b.live(run=run)
        self.assertEqual((code, receipt['dispatch']), (3, {'eligible': False, 'reason': 'BRIEF_NOT_PRODUCED'}))

    def test_live_listings_pin_folder_and_query_options(self):
        calls = []
        self.assertEqual(self.b.live(run=self.b.fake_rclone(calls))[0], 0)
        options = 'shared_with_me=false,starred_only=false,trashed_only=false,skip_shortcuts=true:'
        self.assertEqual(calls, [
            ['rclone', 'lsjson', 'gdrive,root_folder_id=%s,%s' % (m.INBOX_FOLDER, options), '--files-only', '--hash', '-q'],
            ['rclone', 'lsjson', 'gdrive,root_folder_id=%s,%s' % (m.METHOD_FOLDER, options), '--files-only', '--hash', '-q']])
        for extra in (['--folder-id', '1VU0wOKFfaPaPNpw1IZ3250recfAehnoV'], ['--name-tag', '2131'], ['--method-listing', 'x']):
            with self.subTest(extra), self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
                m.main(['--podcast-root', str(self.b.podcast), '--rclone-remote', 'gdrive:', '--out-dir', str(self.b.out)] + extra, now=NOW)
        code, _, receipt = self.b.main(['--podcast-root', str(self.b.podcast), '--schema-root', str(PODCAST),
                                        '--date', '2026-10-02', '--rclone-remote', 'gdrive:/elsewhere', '--out-dir', str(self.b.out)])
        self.assertEqual(code, 2); self.assertIn('RCLONE_REMOTE_INVALID', receipt['error'])

    def test_listing_failure_leaves_error_receipt_and_closed_dispatch(self):
        def run(command, **kw): return subprocess.CompletedProcess(command, 1, b'', b'403 rateLimitExceeded')
        code, _, receipt = self.b.live(run=run)
        self.assertEqual((code, receipt['status'], receipt['dispatch']['eligible']), (2, 'ERROR', False))
        self.assertIn('LISTING_FAILED', receipt['error'])

    def test_no_episode_on_date_is_not_due_and_writes_nothing(self):
        code, summary, _ = self.b.main(['--podcast-root', str(self.b.podcast), '--date', '2026-10-03',
                                        '--rclone-remote', 'gdrive:', '--out-dir', str(self.b.out)])
        self.assertEqual((code, summary['status']), (5, 'NOT_DUE'))
        self.assertFalse(self.b.out.exists())

    def test_impossible_dates_are_refused(self):
        for date in ('2026-02-31', '2026-13-01', '20261002'):
            with self.subTest(date), self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
                m.main(['--podcast-root', str(self.b.podcast), '--date', date, '--rclone-remote', 'gdrive:',
                        '--out-dir', str(self.b.out)], now=NOW)

    def test_replay_never_dispatches_and_never_moves_latest(self):
        code, summary, receipt = self.b.replay()
        self.assertEqual(code, 6)
        self.assertEqual(receipt['dispatch'], {'eligible': False, 'reason': 'REPLAY_ONLY'})
        self.assertEqual((summary['dispatch']['claim'], summary['claim_marker']), (None, None))
        self.assertEqual(sorted(p.name for p in (self.b.out / 'ep60').iterdir() if not p.name.startswith('.')),
                         [Path(summary['receipt']).name])

    def test_name_tag_is_replay_only_and_accepts_manual_batches(self):
        for row in self.b.inbox:
            row['Name'] = row['Path'] = row['Name'].replace('EP60-', 'EP60-2131-', 1)
        self.assertEqual(self.b.replay()[0], 3)
        self.assertEqual(self.b.replay('--name-tag', '2131', now=NOW + MINUTE)[0], 6)
        self.b.inbox[1]['Name'] = self.b.inbox[1]['Path'] = self.b.inbox[1]['Name'].replace('-2131-', '-2016-', 1)
        self.assertEqual(self.b.replay('--name-tag', '2131', now=NOW + 2 * MINUTE)[0], 3)
        self.assertEqual(self.b.replay('--name-tag', '2131', '--name-tag', '2016', now=NOW + 3 * MINUTE)[0], 6)
        with self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
            self.b.replay('--name-tag', '21')

    def test_brief_failing_the_producer_schema_stops_with_error(self):
        first = lambda: self.b.brief['required_inputs'][0]
        cases = {
            'output_contract is not an object': lambda: self.b.brief.update(output_contract=0),
            'research inputs emptied': lambda: self.b.brief.update(required_inputs=[]),
            'input loses its role': lambda: first().pop('role'),
            'input gains a field': lambda: first().update(extra=1),
            'input lane is not a string': lambda: first().update(producer_lane=[]),
            'zero bytes': lambda: first().update(bytes=0),
            'bad sha': lambda: first().update(sha256='ABC'),
        }
        for label, mutate in cases.items():
            with self.subTest(label):
                self.fresh(); mutate()
                self.b.brief_path.write_text(json.dumps(self.b.brief, ensure_ascii=False))
                code, _, receipt = self.b.live()
                self.assertEqual(code, 2); self.assertIn('BRIEF_SCHEMA_INVALID', receipt['error'])
                self.assertFalse(receipt['dispatch']['eligible'])

    def test_valid_brief_with_the_wrong_identity_stops_with_error(self):
        self.b.brief.update(phase='writing'); self.b.brief['output_contract']['title_and_description_path'] = 'ep60/cowork/staged/title-and-description.md'
        self.b.brief_path.write_text(json.dumps(self.b.brief, ensure_ascii=False))
        code, _, receipt = self.b.live()
        self.assertEqual(code, 2); self.assertRegex(receipt['error'], 'BRIEF_PHASE_NOT_RESEARCH|BRIEF_SCHEMA_INVALID')
        self.fresh()
        args = ['--brief', str(self.b.brief_path), '--episode', 'ep60', '--schema-root', str(PODCAST),
                '--rclone-remote', 'gdrive:', '--out-dir', str(self.b.out)]
        self.assertEqual(self.b.main(args)[0], 0)  # no --date: today in Taipei, which is the air date
        code, _, receipt = self.b.main(args, now=NOW + 24 * 60 * MINUTE)
        self.assertEqual(code, 2); self.assertIn('BRIEF_AIR_DATE_MISMATCH', receipt['error'])
        code, _, receipt = self.b.main(args[:2] + args[4:])
        self.assertEqual(code, 2); self.assertIn('EPISODE_REQUIRED_WITH_BRIEF', receipt['error'])
        code, _, receipt = self.b.main(args[:3] + ['ep61'] + args[4:])
        self.assertEqual(code, 2); self.assertIn('BRIEF_EPISODE_MISMATCH', receipt['error'])

    def test_receipts_cannot_leave_out_dir(self):
        elsewhere = self.b.root / 'elsewhere'
        code, summary, receipt = self.b.main(['--brief', str(self.b.brief_path), '--episode', str(elsewhere),
                                              '--rclone-remote', 'gdrive:', '--out-dir', str(self.b.out)])
        self.assertEqual(code, 2); self.assertIn('EPISODE_INVALID', receipt['error'])
        self.assertEqual(Path(summary['receipt']).parent, self.b.out.resolve() / 'unknown')
        with self.subTest('episode folder is a symlink out'):
            elsewhere.mkdir(); self.b.out.mkdir(exist_ok=True); (self.b.out / 'ep60').symlink_to(elsewhere)
            code, summary, _ = self.b.live()
            self.assertEqual(code, 2); self.assertIn('OUT_DIR_ESCAPE', summary['error'])
            self.assertEqual(list(elsewhere.iterdir()), [])

    def test_bad_published_state_and_bad_json_are_errors_not_crashes(self):
        (self.b.out / 'ep60').mkdir(parents=True)
        (self.b.out / 'ep60/latest.json').write_text(json.dumps({'schema': m.SCHEMA}))
        code, summary, _ = self.b.live()
        self.assertEqual(code, 2); self.assertIn('PUBLISHED_RECEIPT_INVALID', summary['error'])
        self.fresh()
        (self.b.podcast / 'episode-registry.json').write_text(
            '{"episodes": {"ep60": {"air_date": "2026-10-02"}, "ep60": {"air_date": "2026-10-09"}}}')
        code, _, receipt = self.b.live()
        self.assertEqual(code, 2); self.assertIn('REGISTRY_JSON_DUPLICATE_KEY', receipt['error'])

    def test_latest_never_moves_back_and_a_stale_complete_is_superseded(self):
        missing = [r for r in self.b.inbox if r['ID'] != 'i1']
        later_rows, methods = json.dumps(missing).encode(), json.dumps(self.b.methods).encode()
        def later(command, **kw):
            rows = later_rows if m.INBOX_FOLDER in command[2] else methods
            return subprocess.CompletedProcess(command, 0, rows, b'')
        self.assertEqual(self.b.live(now=NOW + 5 * MINUTE, run=later)[0], 3)
        code, summary, receipt = self.b.live(now=NOW)
        self.assertEqual((code, receipt['status'], summary['dispatch']['claim']), (4, 'COMPLETE', 'SUPERSEDED'))
        self.assertIsNone(summary['claim_marker'])
        self.assertEqual(json.loads((self.b.out / 'ep60/latest.json').read_text())['status'], 'INCOMPLETE')

    def test_concurrent_runs_claim_a_batch_exactly_once(self):
        codes, errors = [], []
        def go(i):
            try:
                codes.append(m.main(['--podcast-root', str(self.b.podcast), '--schema-root', str(PODCAST), '--date',
                                     '2026-10-02', '--rclone-remote', 'gdrive:', '--out-dir', str(self.b.out)],
                                    now=NOW + i * datetime.timedelta(seconds=1), run=self.b.fake_rclone()))
            except Exception as error:  # pragma: no cover - surfaced below
                errors.append(error)
        with contextlib.redirect_stdout(io.StringIO()):
            threads = [threading.Thread(target=go, args=(i % 3,)) for i in range(6)]
            for t in threads: t.start()
            for t in threads: t.join()
        self.assertEqual(errors, [])
        self.assertEqual(sorted(codes), [0] + [4] * 5)
        self.assertEqual(len(list((self.b.out / 'ep60').glob('complete-*.json'))), 1)

    def test_interrupted_write_publishes_nothing_and_the_next_run_still_claims(self):
        real_write, synced = os.write, []
        with mock.patch.object(m.os, 'write', side_effect=OSError(28, 'No space left on device')):
            code, summary, _ = self.b.live()
        self.assertEqual(code, 2); self.assertIn('PUBLISH_FAILED', summary['error'])
        self.assertEqual(sorted(p.name for p in (self.b.out / 'ep60').iterdir()), ['.publish.lock'])
        real_sync = m._sync_dir
        with mock.patch.object(m.os, 'write', side_effect=lambda fd, data: real_write(fd, bytes(data[:7]))), \
                mock.patch.object(m, '_sync_dir', side_effect=lambda folder: (synced.append(folder), real_sync(folder))):
            code, summary, receipt = self.b.live(now=NOW + MINUTE)  # short writes still land whole files
        self.assertEqual((code, summary['dispatch']['claim']), (0, 'ACQUIRED'))
        self.assertEqual(json.loads(Path(summary['claim_marker']).read_text())['batch_key'], receipt['batch_key'])
        self.assertEqual(len(synced), 3)  # receipt, latest and claim entries each reach the disk

    def test_lone_surrogate_in_a_name_still_writes_a_valid_receipt(self):
        data = m._encode({'name': 'x\ud83d'})
        self.assertEqual(json.loads(data)['name'], 'x\ud83d')

    def test_batch_key_ignores_drive_noise_and_tracks_brief_content(self):
        key = self.b.live()[2]['batch_key']
        self.b.inbox.append(Batch.row('noise', 'unrelated.md', 1, sha(b'x')))
        self.assertEqual(self.b.live(now=NOW + MINUTE)[2]['batch_key'], key)
        self.b.brief['task']['goal'] = 'new goal'; self.b.write_brief()
        self.assertNotEqual(self.b.live(now=NOW + 2 * MINUTE)[2]['batch_key'], key)

    def test_contract_reuses_the_uploader_rules(self):
        node = shutil.which('node')
        script = ("import { inboxName, routedOutsidePacket } from %s;"
                  "const p = JSON.parse(process.argv[1]);"
                  "console.log(JSON.stringify(p.map(r => [inboxName('ep78', r, 'b'.repeat(64)), routedOutsidePacket(r, 'ep78', 'fri')])))"
                  ) % json.dumps((PODCAST / 'tools/prepare-drive-session.mjs').as_uri())
        paths = ['ep78/...foo', 'notes/法說 會議(12月).md', 'README', '.hidden', 'a/b.c.d.txt', 'x/' + 'y' * 150 + '.json',
                 'emoji/' + '\U0001F600' * 80 + '.md', 'tools/episode-types.json', 'ep78/sector-board.json']
        expected = json.loads(subprocess.run([node, '--input-type=module', '-e', script, json.dumps(paths)],
                                             capture_output=True, check=True, text=True).stdout)
        brief = copy.deepcopy(BRIEF); brief.update(episode='ep78', episode_number=78)
        template = brief['required_inputs'][0]
        brief['required_inputs'] = [dict(template, path=p, sha256='b' * 64) for p in paths]
        plan = m.contract({'mode': 'plan', 'brief': json.dumps(brief, ensure_ascii=False), 'brief_sha256': 'c' * 64,
                           'schema_root': str(PODCAST)})
        if not plan['valid']:
            self.skipTest('fixture paths outside schema: %s' % plan['errors'])
        self.assertEqual([[i['inbox_name'], i['route'] != 'inbox'] for i in plan['items']], expected)
        self.assertEqual(m._encode(plan)[-1:], b'\n')


if __name__ == '__main__':
    unittest.main()
