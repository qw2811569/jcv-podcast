import sys
sys.dont_write_bytecode = True
import os, tempfile
# Isolate HOME before any module is loaded: the Mac running this holds production Drive credentials,
# and the Drive API tests below load the uploader and drive-cycle.py.
os.environ['HOME'] = tempfile.mkdtemp(prefix='qop28-test-home-')
import base64, contextlib, copy, datetime, gzip, hashlib, importlib.util, io, json, shutil, subprocess, threading, unittest
from pathlib import Path
from unittest import mock
spec = importlib.util.spec_from_file_location('drive_batch_receipt', Path(__file__).with_name('drive-batch-receipt.py'))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)

PODCAST = Path(__file__).resolve().parent.parent
BRIEF = json.loads((PODCAST / 'ep60/cowork/brief.research.json').read_text())  # a schema-valid Friday brief
NOW = datetime.datetime(2026, 10, 2, 12, 5, tzinfo=datetime.timezone.utc)   # 20:05 Taipei on its air date
MINUTE = datetime.timedelta(minutes=1)
PACKET = (json.dumps({'episode': 'ep60', 'air_date': '2026-10-02', 'slot': 'fri', 'data_as_of': '2026-10-02',
                      'phase': 'writing', 'feed_number': 1}, indent=2) + '\n').encode()
REMOTES = json.dumps([{'name': 'gdrive', 'type': 'drive', 'source': 'file', 'description': ''}]).encode()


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
        self.remotes = REMOTES
        self.feed = self.root / 'feed-state'; self.feed.mkdir()
        self.write_brief()

    def write_brief(self):
        self.brief_path.write_text(json.dumps(self.brief, ensure_ascii=False, indent=2))
        raw = self.brief_path.read_bytes()
        plan = m.contract({'mode': 'plan', 'brief': raw.decode(), 'brief_sha256': sha(raw), 'schema_root': str(PODCAST)})
        assert plan['valid'], plan['errors']
        self.plan = plan
        self.inbox = [self.row('brief', plan['brief_name'], len(raw), sha(raw)),
                      self.row(m.PACKET_ID, m.PACKET_NAME, len(PACKET), sha(PACKET))]
        self.files[m.PACKET_NAME] = PACKET
        self.methods = []
        for ref, item in zip(self.brief['required_inputs'], plan['items']):
            if item['route'] == 'inbox':
                self.inbox.append(self.row('i%d' % len(self.inbox), item['inbox_name'], ref['bytes'], ref['sha256']))
            elif item['route'] == 'method':
                self.methods.append(self.row('m%d' % len(self.methods), ref['path'], ref['bytes'], ref['sha256']))
        self.set_feed('2026-10-02-fri-1', self.feed_done())  # the feed delivered and read back this brief

    def feed_done(self, packet=PACKET, feed=1, brief=True):
        """A drive-cycle DONE state: the run read back the brief (first feed) and wrote these packet bytes last."""
        raw = self.brief_path.read_bytes()
        witness = {'local_path': '/feed/run/brief.research.json', 'bytes': len(raw), 'sha256': sha(raw),
                   'readback_sha256': sha(raw), 'drive_id': 'brief'}
        return {'status': 'DONE', 'date': '2026-10-02', 'slot': 'fri', 'feed_number': feed,
                'preparation': {'status': 'READY', 'episode': 'ep60'},
                'upload': {'status': 'DONE', 'episode': 'ep60', 'packet_id': m.PACKET_ID, 'packet_raw_sha256': sha(packet),
                           'verified_files': [witness] if brief else []}}

    def set_feed(self, key, state):
        (self.feed / (key + '.json')).write_text(json.dumps(state))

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
        remotes = self.remotes
        def run(command, **kw):
            if calls is not None: calls.append(command)
            if command[1] == 'listremotes':
                return subprocess.CompletedProcess(command, 0, remotes, b'')
            if command[1:3] == ['backend', 'copyid']:
                assert command[4] == m.PACKET_ID
                if m.PACKET_NAME in files: (Path(command[5]) / m.PACKET_NAME).write_bytes(files[m.PACKET_NAME])
                return subprocess.CompletedProcess(command, 0, b'', b'')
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
                          '--rclone-remote', 'gdrive:', '--feed-state', str(self.feed), '--out-dir', str(self.out)]
                         + list(extra), now=now, run=run)

    def replay(self, *extra, now=NOW, methods=True, packet=True):
        args = ['--brief', str(self.brief_path), '--episode', 'ep60', '--date', '2026-10-02', '--schema-root', str(PODCAST),
                '--listing', self.save(self.inbox, 'inbox'), '--feed-state', str(self.feed), '--out-dir', str(self.out)]
        if methods: args += ['--method-listing', self.save(self.methods, 'methods')]
        if packet:
            path = self.root / 'packet.json'; path.write_bytes(self.files[m.PACKET_NAME]); args += ['--packet', str(path)]
        return self.main(args + list(extra), now=now)


class BatchReceiptTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.b = Batch(self.tmp.name)
    def tearDown(self): self.tmp.cleanup()
    def fresh(self):
        self.tmp.cleanup(); self.tmp = tempfile.TemporaryDirectory(); self.b = Batch(self.tmp.name)

    def test_normal_feed_delivery_is_complete_on_every_live_check(self):
        code, summary, receipt = self.b.live()
        self.assertEqual(code, 0)
        self.assertEqual((receipt['status'], receipt['mode']), ('COMPLETE', 'live'))
        self.assertEqual((receipt['expected'], receipt['verified']), (155, 155))  # brief + 149 inbox + 5 method
        self.assertEqual(sorted(receipt['not_transported']), ['.tmp/post-close/latest.json', 'tools/episode-types.json'])
        self.assertEqual(summary['dispatch'], {'eligible': True, 'reason': 'BATCH_COMPLETE', 'now': True})
        self.assertEqual((receipt['drive_writes'], receipt['brief']['drive_ids']), (0, ['brief']))
        self.assertEqual(receipt['packet']['status'], 'VERIFIED')
        self.assertEqual(Path(summary['receipt']).read_bytes(), m._encode(receipt))
        # No local claim: the caller dispatches once per batch_key, so the same batch reports the same key again.
        code2, summary2, receipt2 = self.b.live(now=NOW + 10 * MINUTE)
        self.assertEqual((code2, receipt2['batch_key']), (0, receipt['batch_key']))
        folder = Path(summary['receipt']).parent
        self.assertEqual(sorted(p.name for p in folder.iterdir()),
                         sorted([Path(summary['receipt']).name, Path(summary2['receipt']).name]))

    def test_one_missing_inbox_input_keeps_dispatch_closed_and_names_it(self):
        path = 'ep60/editorial-intake.json' if any(r['path'] == 'ep60/editorial-intake.json' for r in self.b.brief['required_inputs']) \
            else next(i['path'] for i in self.b.plan['items'] if i['route'] == 'inbox')
        self.b.inbox.remove(self.b.inbox_row(path))
        code, summary, receipt = self.b.live()
        self.assertEqual(code, 3)
        self.assertEqual(receipt['dispatch'], {'eligible': False, 'reason': 'BATCH_INCOMPLETE'})
        self.assertEqual([x['path'] for x in receipt['missing']], [path])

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
        a, b = [r for r in self.b.inbox[2:4]]
        with self.subTest('swapped names'):
            a_name, b_name = a['Name'], b['Name']
            a['Name'] = a['Path'] = b_name; b['Name'] = b['Path'] = a_name
            code, _, receipt = self.b.live()
            self.assertEqual((code, receipt['dispatch']['reason'], len(receipt['conflicts'])), (3, 'BATCH_CONFLICT', 2))
        self.fresh()
        with self.subTest('right bytes under a foreign name do not count'):
            row = self.b.inbox[2]; row['Name'] = row['Path'] = 'EP60-copy.json'
            code, _, receipt = self.b.live()
            self.assertEqual((code, len(receipt['missing'])), (3, 1))

    def test_size_or_sha_difference_is_a_conflict(self):
        self.b.inbox[2]['Size'] += 1
        self.assertEqual(self.b.live()[0], 3)
        self.fresh(); self.b.inbox[2]['Hashes'] = {'sha256': sha(b'other')}
        code, _, receipt = self.b.live()
        self.assertEqual((code, receipt['conflicts'][0]['conflicts'][0]['id']), (3, self.b.inbox[2]['ID']))

    def test_repeated_upload_name_is_a_conflict_even_with_identical_bytes(self):
        self.b.inbox.append(dict(self.b.inbox[2], ID='copy'))
        code, _, receipt = self.b.live()
        self.assertEqual((code, receipt['conflicts'][0]['status']), (3, 'DUPLICATE_NAME'))

    def test_only_direct_children_with_drive_sha_count_and_shortcuts_are_skipped(self):
        sub = dict(self.b.inbox[2], Path='card-materials/' + self.b.inbox[2]['Name'])
        native = dict(self.b.inbox[3]); native.pop('Hashes')
        shortcut = dict(self.b.inbox[4], ID='target1\tshortcut1')
        self.b.inbox[2:5] = [sub, native, shortcut]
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
        self.assertEqual([c[1] for c in calls], ['listremotes', 'lsjson', 'lsjson', 'cat', 'backend'])
        self.assertEqual(calls[3][2].rsplit(':', 1)[1], name)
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
            ['rclone', 'listremotes', '--json'],
            ['rclone', 'lsjson', 'gdrive,root_folder_id=%s,%s' % (m.INBOX_FOLDER, options), '--files-only', '--hash', '-q'],
            ['rclone', 'lsjson', 'gdrive,root_folder_id=%s,%s' % (m.METHOD_FOLDER, options), '--files-only', '--hash', '-q'],
            ['rclone', 'backend', 'copyid', 'gdrive,root_folder_id=%s,%s' % (m.INBOX_FOLDER, options), m.PACKET_ID,
             calls[-1][5], '-q']])
        self.assertTrue(calls[-1][5].endswith('/'))  # the packet is read by its fixed ID into a private folder
        for extra in (['--folder-id', '1VU0wOKFfaPaPNpw1IZ3250recfAehnoV'], ['--name-tag', '2131'], ['--method-listing', 'x'],
                      ['--packet', 'x'], ['--method-listing', ''], ['--packet', '']):
            with self.subTest(extra), self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
                m.main(['--podcast-root', str(self.b.podcast), '--rclone-remote', 'gdrive:', '--feed-state', str(self.b.feed),
                        '--out-dir', str(self.b.out)] + extra, now=NOW)
        with self.subTest('live without the feed state'), self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
            m.main(['--podcast-root', str(self.b.podcast), '--rclone-remote', 'gdrive:', '--out-dir', str(self.b.out)], now=NOW)
        code, _, receipt = self.b.main(['--podcast-root', str(self.b.podcast), '--schema-root', str(PODCAST), '--date', '2026-10-02',
                                        '--rclone-remote', 'gdrive:/elsewhere', '--feed-state', str(self.b.feed),
                                        '--out-dir', str(self.b.out)])
        self.assertEqual(code, 2); self.assertIn('RCLONE_REMOTE_INVALID', receipt['error'])

    def test_listing_failure_leaves_error_receipt_and_closed_dispatch(self):
        def run(command, **kw):
            if command[1] == 'listremotes': return subprocess.CompletedProcess(command, 0, REMOTES, b'')
            return subprocess.CompletedProcess(command, 1, b'', b'403 rateLimitExceeded')
        code, _, receipt = self.b.live(run=run)
        self.assertEqual((code, receipt['status'], receipt['dispatch']['eligible']), (2, 'ERROR', False))
        self.assertIn('LISTING_FAILED', receipt['error'])

    def test_no_episode_on_date_is_not_due_and_writes_nothing(self):
        code, summary, _ = self.b.main(['--podcast-root', str(self.b.podcast), '--date', '2026-10-03',
                                        '--rclone-remote', 'gdrive:', '--feed-state', str(self.b.feed), '--out-dir', str(self.b.out)])
        self.assertEqual((code, summary['status']), (5, 'NOT_DUE'))
        self.assertFalse(self.b.out.exists())

    def test_impossible_dates_are_refused(self):
        for date in ('2026-02-31', '2026-13-01', '20261002'):
            with self.subTest(date), self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
                m.main(['--podcast-root', str(self.b.podcast), '--date', date, '--rclone-remote', 'gdrive:',
                        '--feed-state', str(self.b.feed), '--out-dir', str(self.b.out)], now=NOW)

    def test_replay_never_dispatches(self):
        code, summary, receipt = self.b.replay()
        self.assertEqual(code, 6)
        self.assertEqual(receipt['dispatch'], {'eligible': False, 'reason': 'REPLAY_ONLY'})
        self.assertFalse(summary['dispatch']['now'])
        self.assertEqual(sorted(p.name for p in (self.b.out / 'ep60').iterdir()), [Path(summary['receipt']).name])

    def test_name_tag_is_replay_only_and_accepts_manual_batches(self):
        for row in self.b.inbox[:1] + self.b.inbox[2:]:
            row['Name'] = row['Path'] = row['Name'].replace('EP60-', 'EP60-2131-', 1)
        self.assertEqual(self.b.replay()[0], 3)
        self.assertEqual(self.b.replay('--name-tag', '2131', now=NOW + MINUTE)[0], 6)
        self.b.inbox[2]['Name'] = self.b.inbox[2]['Path'] = self.b.inbox[2]['Name'].replace('-2131-', '-2016-', 1)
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
                '--rclone-remote', 'gdrive:', '--feed-state', str(self.b.feed), '--out-dir', str(self.b.out)]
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
                                              '--rclone-remote', 'gdrive:', '--feed-state', str(self.b.feed),
                                              '--out-dir', str(self.b.out)])
        self.assertEqual(code, 2); self.assertIn('EPISODE_INVALID', receipt['error'])
        self.assertEqual(Path(summary['receipt']).parent, self.b.out.resolve() / 'unknown')
        with self.subTest('episode folder is a symlink out'):
            elsewhere.mkdir(); self.b.out.mkdir(exist_ok=True); (self.b.out / 'ep60').symlink_to(elsewhere)
            code, summary, _ = self.b.live()
            self.assertEqual(code, 2); self.assertIn('OUT_DIR_ESCAPE', summary['error'])
            self.assertEqual(list(elsewhere.iterdir()), [])

    def test_out_dir_may_not_overlap_the_feed_state_or_the_podcast_root(self):
        before = sorted(p.name for p in self.b.feed.iterdir())
        for out in (self.b.feed, self.b.feed / 'receipts', self.b.podcast / 'receipts', self.b.root):
            with self.subTest(str(out)), self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
                m.main(['--podcast-root', str(self.b.podcast), '--schema-root', str(PODCAST), '--date', '2026-10-02',
                        '--rclone-remote', 'gdrive:', '--feed-state', str(self.b.feed), '--out-dir', str(out)],
                       now=NOW, run=self.b.fake_rclone())
        self.assertEqual(sorted(p.name for p in self.b.feed.iterdir()), before)
        self.assertFalse((self.b.podcast / 'receipts').exists())

    def test_out_dir_guard_covers_every_input_by_name_and_by_identity(self):
        def refused(*args):
            with self.assertRaises(SystemExit) as stop, contextlib.redirect_stderr(io.StringIO()):
                m.main(list(args), now=NOW, run=self.b.fake_rclone())
            self.assertEqual(stop.exception.code, 2)
        live = ['--podcast-root', str(self.b.podcast), '--date', '2026-10-02', '--rclone-remote', 'gdrive:',
                '--feed-state', str(self.b.feed)]
        brief = ['--brief', str(self.b.brief_path), '--episode', 'ep60', '--date', '2026-10-02',
                 '--listing', self.b.save(self.b.inbox, 'inbox'), '--feed-state', str(self.b.feed)]
        link = self.b.root / 'feed-link'; link.symlink_to(self.b.feed)
        with self.subTest('an explicit schema root'):
            schema = self.b.root / 'schema'; schema.mkdir()
            refused(*live, '--schema-root', str(schema), '--out-dir', str(schema / 'receipts'))
        with self.subTest('the default schema root of a --brief run'):
            own = self.b.root / 'own-podcast'; own.mkdir()
            with mock.patch.object(m, 'OWN_PODCAST_ROOT', own):
                refused(*brief, '--out-dir', str(own / 'receipts'))
        with self.subTest('the brief folder'):
            loose = self.b.root / 'loose'; loose.mkdir(); shutil.copy(self.b.brief_path, loose / 'brief.json')
            refused('--brief', str(loose / 'brief.json'), *brief[2:], '--schema-root', str(PODCAST),
                    '--out-dir', str(loose / 'receipts'))
        with self.subTest('the podcast root holding a --brief'):
            refused(*brief, '--schema-root', str(PODCAST), '--out-dir', str(self.b.podcast / 'ep61' / 'receipts'))
        with self.subTest('a feed state named through a symlink'):
            refused('--podcast-root', str(self.b.podcast), '--schema-root', str(PODCAST), '--date', '2026-10-02',
                    '--rclone-remote', 'gdrive:', '--feed-state', str(link), '--out-dir', str(self.b.feed / 'receipts'))
        with self.subTest('one folder under a spelling the name check cannot reduce'):
            # resolve() left as spelled stands in for case on a case-insensitive volume or a macOS firmlink
            with mock.patch.object(Path, 'resolve', Path.absolute):
                refused(*live, '--schema-root', str(PODCAST), '--out-dir', str(link / 'receipts'))
        self.assertEqual(sorted(p.name for p in self.b.root.rglob('receipts')), [])
        self.assertEqual(sorted(p.name for p in self.b.feed.iterdir()), ['2026-10-02-fri-1.json'])

    def test_bad_registry_json_is_an_error_not_a_crash(self):
        (self.b.podcast / 'episode-registry.json').write_text(
            '{"episodes": {"ep60": {"air_date": "2026-10-02"}, "ep60": {"air_date": "2026-10-09"}}}')
        code, _, receipt = self.b.live()
        self.assertEqual(code, 2); self.assertIn('REGISTRY_JSON_DUPLICATE_KEY', receipt['error'])

    def test_concurrent_runs_each_leave_a_whole_receipt(self):
        codes, errors = [], []
        def go(i):
            try:
                codes.append(m.main(['--podcast-root', str(self.b.podcast), '--schema-root', str(PODCAST), '--date',
                                     '2026-10-02', '--rclone-remote', 'gdrive:', '--feed-state', str(self.b.feed),
                                     '--out-dir', str(self.b.out)],
                                    now=NOW + i * datetime.timedelta(seconds=1), run=self.b.fake_rclone()))
            except Exception as error:  # pragma: no cover - surfaced below
                errors.append(error)
        with contextlib.redirect_stdout(io.StringIO()):
            threads = [threading.Thread(target=go, args=(i % 3,)) for i in range(6)]
            for t in threads: t.start()
            for t in threads: t.join()
        self.assertEqual((errors, codes), ([], [0] * 6))
        receipts = list((self.b.out / 'ep60').iterdir())
        self.assertTrue(all(not p.name.startswith('.tmp-') for p in receipts))
        self.assertEqual(len({json.loads(p.read_text())['batch_key'] for p in receipts}), 1)

    def test_interrupted_write_publishes_nothing_and_short_writes_land_whole(self):
        real_write, synced = os.write, []
        with mock.patch.object(m.os, 'write', side_effect=OSError(28, 'No space left on device')):
            code, summary, _ = self.b.live()
        self.assertEqual(code, 2); self.assertIn('PUBLISH_FAILED', summary['error'])
        self.assertEqual(list((self.b.out / 'ep60').iterdir()), [])
        real_sync = m._sync_dir
        with mock.patch.object(m.os, 'write', side_effect=lambda fd, data: real_write(fd, bytes(data[:7]))), \
                mock.patch.object(m, '_sync_dir', side_effect=lambda folder: (synced.append(folder), real_sync(folder))):
            code, summary, receipt = self.b.live(now=NOW + MINUTE)
        self.assertEqual(code, 0)
        self.assertEqual(Path(summary['receipt']).read_bytes(), m._encode(receipt))
        self.assertEqual(len(synced), 1)  # the receipt's directory entry reaches the disk

    def test_an_existing_receipt_is_never_read_or_replaced(self):
        code, summary, receipt = self.b.live()
        first = Path(summary['receipt']); first.write_text('tampered')
        code2, summary2, _ = self.b.live()  # same check time and inputs
        self.assertEqual((code, code2), (0, 0))
        self.assertNotEqual(Path(summary2['receipt']), first)
        self.assertEqual(first.read_text(), 'tampered')

    def test_lone_surrogate_in_a_name_still_writes_a_valid_receipt(self):
        data = m._encode({'name': 'x\ud83d'})
        self.assertEqual(json.loads(data)['name'], 'x\ud83d')

    def test_batch_key_ignores_drive_noise_and_tracks_brief_content(self):
        key = self.b.live()[2]['batch_key']
        self.b.inbox.append(Batch.row('noise', 'unrelated.md', 1, sha(b'x')))
        self.assertEqual(self.b.live(now=NOW + MINUTE)[2]['batch_key'], key)
        self.b.brief['task']['goal'] = 'new goal'; self.b.write_brief()
        self.assertNotEqual(self.b.live(now=NOW + 2 * MINUTE)[2]['batch_key'], key)

    def test_only_a_trusted_validator_runs_and_from_the_hashed_bytes(self):
        foreign = self.b.root / 'foreign'
        (foreign / 'tools/vendor').mkdir(parents=True)
        canary = self.b.root / 'canary'
        source = (PODCAST / 'tools/vendor/cowork-brief-validator.mjs').read_text()
        (foreign / 'tools/vendor/cowork-brief-validator.mjs').write_text(
            "import fs from 'node:fs'; fs.writeFileSync(%s, 'ran');\n" % json.dumps(str(canary)) + source)
        code, _, receipt = self.b.main(['--podcast-root', str(self.b.podcast), '--schema-root', str(foreign), '--date',
                                        '2026-10-02', '--rclone-remote', 'gdrive:', '--feed-state', str(self.b.feed),
                                        '--out-dir', str(self.b.out)])
        self.assertEqual(code, 2); self.assertIn('VALIDATOR_UNTRUSTED', receipt['error'])
        self.assertFalse(canary.exists())
        node = shutil.which('node')
        listed = subprocess.run([node, '--input-type=module', '-e',
                                 'import { TRUSTED_VALIDATORS } from %s; console.log(JSON.stringify([...TRUSTED_VALIDATORS]))'
                                 % json.dumps((PODCAST / 'tools/drive-batch-plan.mjs').as_uri())],
                                capture_output=True, check=True, text=True).stdout
        own = sha((PODCAST / 'tools/vendor/cowork-brief-validator.mjs').read_bytes())
        trusted = dict(json.loads(listed))
        self.assertEqual(trusted.get(own), sha((PODCAST / 'tools/cowork-brief.schema.json').read_bytes()))
        # Each listed validator is a committed version of this repo's vendored file, embedding that schema hash.
        commits = {'624b3f722b33e45e5824efd565e020a15ba06439d2609802b71267c08ee072e5': '7ced365d',
                   '1f97e6395263cabdf6f12a86d9cafecf7051c491ab56fb3c37fb1886b8aba8d3': '87676705',
                   'ccb8c23702a93e2ed2c377073e81bd3b4c93e6eebec4775246b7ec13104ee95b': '7b7236f6'}
        self.assertEqual(set(trusted), set(commits))
        for digest, commit in commits.items():
            with self.subTest(commit):
                # Never skipped. An ancestor of this branch is read from Git; any other commit keeps its exact bytes
                # as a fixture, so the check cannot vanish with a deleted branch.
                fixture = PODCAST / 'tools/fixtures/trusted-validators' / (commit + '-cowork-brief-validator.mjs.gz')
                ancestor = subprocess.run(['git', '-C', str(PODCAST), 'merge-base', '--is-ancestor', commit, 'HEAD']).returncode == 0
                if ancestor:
                    blob = subprocess.run(['git', '-C', str(PODCAST), 'show', commit + ':podcast/tools/vendor/cowork-brief-validator.mjs'],
                                          capture_output=True, check=True).stdout
                else:
                    self.assertTrue(fixture.is_file(), 'commit %s is not an ancestor: keep its bytes at %s' % (commit, fixture))
                    blob = gzip.decompress(fixture.read_bytes())
                self.assertEqual(sha(blob), digest)
                self.assertIn(('SCHEMA_SHA256 = "%s"' % trusted[digest]).encode(), blob)

    def test_only_a_drive_type_remote_may_list(self):
        for kind in ('alias', 'union', 'crypt'):
            with self.subTest(kind):
                self.b.remotes = json.dumps([{'name': 'gdrive', 'type': kind, 'source': 'file'}]).encode()
                calls = []
                code, _, receipt = self.b.live(run=self.b.fake_rclone(calls))
                self.assertEqual(code, 2); self.assertIn('RCLONE_REMOTE_NOT_DRIVE', receipt['error'])
                self.assertEqual([c[1] for c in calls], ['listremotes'])
        self.b.remotes = json.dumps([{'name': 'other', 'type': 'drive'}]).encode()
        code, _, receipt = self.b.live(now=NOW + MINUTE)
        self.assertEqual(code, 2); self.assertIn('RCLONE_REMOTE_NOT_DRIVE', receipt['error'])

    def test_friday_registry_successor_under_a_repeated_name_is_a_conflict(self):
        pinned, published = registry_bytes('in_production'), registry_bytes('published')
        ref = self.b.ref('episode-registry.json'); ref.update(sha256=sha(pinned), bytes=len(pinned))
        self.b.write_brief()
        self.b.inbox.remove(self.b.inbox_row('episode-registry.json'))
        name = self.b.plan['registry_probe'].replace('0' * 16, sha(published)[:16])
        self.b.inbox += [Batch.row('reg1', name, len(published), sha(published)),
                         Batch.row('reg2', name, len(published), sha(published))]
        self.b.files[name] = published
        code, _, receipt = self.b.live()
        self.assertEqual(code, 3)
        self.assertEqual((receipt['conflicts'][0]['path'], receipt['conflicts'][0]['status']),
                         ('episode-registry.json', 'DUPLICATE_NAME'))

    def test_brief_the_uploader_would_hold_is_an_error(self):
        boundary = self.b.ref('tools/episode-types.json')
        with self.subTest('nothing transportable'):
            self.b.brief['required_inputs'] = [boundary]
            self.b.brief_path.write_text(json.dumps(self.b.brief, ensure_ascii=False))
            code, _, receipt = self.b.live()
            self.assertEqual(code, 2); self.assertIn('BRIEF_NO_TRANSPORTABLE_INPUTS', receipt['error'])
        self.fresh()
        with self.subTest('size beyond a safe integer, even on an input that never travels'):
            self.b.ref('tools/episode-types.json')['bytes'] = 9007199254740992
            self.b.brief_path.write_text(json.dumps(self.b.brief, ensure_ascii=False))
            code, _, receipt = self.b.live()
            self.assertEqual(code, 2); self.assertIn('RESEARCH_BRIEF_INPUT_INVALID', receipt['error'])
        self.fresh()
        with self.subTest('unsafe path'):
            self.b.brief['required_inputs'].append(dict(boundary, path='tools/../missing.md'))
            self.b.brief_path.write_text(json.dumps(self.b.brief, ensure_ascii=False))
            code, _, receipt = self.b.live()
            self.assertEqual(code, 2); self.assertIn('UNSAFE_SOURCE_PATH', receipt['error'])

    def test_dispatch_waits_for_the_packet_to_name_this_batch(self):
        packet_row = lambda: next(r for r in self.b.inbox if r['Name'] == m.PACKET_NAME)
        def set_packet(value):
            raw = (json.dumps(value, indent=2) + '\n').encode()
            self.b.files[m.PACKET_NAME] = raw
            packet_row().update(Size=len(raw), Hashes={'sha256': sha(raw)})
        previous = {'episode': 'ep59', 'air_date': '2026-09-30', 'slot': 'wed', 'data_as_of': '2026-09-30', 'phase': 'writing'}
        cases = [
            ('missing', lambda: self.b.inbox.remove(packet_row()), 3, 'PACKET_MISSING'),
            ('still the previous episode', lambda: set_packet(previous), 3, 'PACKET_OTHER_BATCH'),
            ('another file under the name', lambda: packet_row().update(ID='other'), 3, 'PACKET_ID_MISMATCH'),
            ('two packets', lambda: self.b.inbox.append(dict(packet_row(), ID='second')), 3, 'PACKET_DUPLICATE'),
            ('same episode, not in writing', lambda: set_packet(dict(json.loads(PACKET), phase='published')), 3,
             'PACKET_OTHER_BATCH'),
        ]
        for label, mutate, code_expected, status in cases:
            with self.subTest(label):
                self.fresh(); mutate()
                code, summary, receipt = self.b.live()
                self.assertEqual((code, receipt['packet']['status'], receipt['dispatch']['reason']),
                                 (code_expected, status, 'PACKET_NOT_HANDED_OFF'))
        with self.subTest('bytes differ from the listing'):
            self.fresh(); self.b.files[m.PACKET_NAME] = PACKET.replace(b'ep60', b'ep61')
            code, _, receipt = self.b.live()
            self.assertEqual(code, 2); self.assertIn('PACKET_DRIFT', receipt['error'])
        with self.subTest('not a packet'):
            self.fresh(); set_packet({'episode': 'ep60'})
            code, _, receipt = self.b.live()
            self.assertEqual(code, 2); self.assertIn('PACKET_INVALID', receipt['error'])
        with self.subTest('a replay without the packet bytes cannot be complete'):
            self.fresh()
            code, _, receipt = self.b.replay(packet=False)
            self.assertEqual((code, receipt['packet']['status']), (3, 'PACKET_NOT_READ'))
        with self.subTest('an oversized packet is refused before any download'):
            self.fresh(); packet_row()['Size'] = 8 * 1024 * 1024 + 1
            calls = []
            code, _, receipt = self.b.live(run=self.b.fake_rclone(calls))
            self.assertEqual(code, 2); self.assertIn('PACKET_LISTING_INVALID', receipt['error'])
            self.assertNotIn('backend', [c[1] for c in calls])

    def test_handoff_is_the_feeds_own_done_record_of_these_packet_bytes(self):
        def run(): return self.b.live(now=NOW + MINUTE * len(list(self.b.out.glob('ep60/*'))))
        with self.subTest('the second Friday feed is still uploading'):
            self.b.set_feed('2026-10-02-fri-2', {'status': 'UPLOAD_INTENT_UNKNOWN', 'date': '2026-10-02', 'slot': 'fri'})
            code, _, receipt = run()
            self.assertEqual((code, receipt['handoff']['status'], receipt['handoff']['latest']), (3, 'FEED_NOT_DONE', '2026-10-02-fri-2'))
            self.assertEqual(receipt['dispatch']['reason'], 'PACKET_NOT_HANDED_OFF')
        with self.subTest('it finished and rewrote the packet: Drive must hold those bytes'):
            second = PACKET.replace(b'"feed_number": 1', b'"feed_number": 2')
            self.b.set_feed('2026-10-02-fri-2', self.b.feed_done(second, feed=2, brief=False))  # new files only
            code, _, receipt = run()
            self.assertEqual((code, receipt['handoff']['status']), (3, 'FEED_PACKET_MISMATCH'))
            self.b.files[m.PACKET_NAME] = second
            next(r for r in self.b.inbox if r['Name'] == m.PACKET_NAME).update(Size=len(second), Hashes={'sha256': sha(second)})
            code, _, receipt = run()
            self.assertEqual((code, receipt['handoff']['status'], receipt['handoff']['brief_delivered_by']),
                             (0, 'VERIFIED', ['2026-10-02-fri-1']))
        with self.subTest('a brief the feed never delivered is not handed off'):
            self.fresh()
            delivered = (self.b.feed / '2026-10-02-fri-1.json').read_text()
            self.b.brief['task']['goal'] = 'another brief for the same day'; self.b.write_brief()
            (self.b.feed / '2026-10-02-fri-1.json').write_text(delivered)
            code, _, receipt = self.b.live()
            self.assertEqual((code, receipt['handoff']['status']), (3, 'FEED_BRIEF_NOT_DELIVERED'))
        for label, change in (('the same bytes under another Drive file', {'drive_id': 'not-the-brief'}),
                              ('a read-back that differs', {'readback_sha256': '0' * 64})):
            with self.subTest('a witness with ' + label + ' does not deliver this brief'):
                self.fresh()
                state = self.b.feed_done(); state['upload']['verified_files'][0].update(change)
                self.b.set_feed('2026-10-02-fri-1', state)
                code, _, receipt = self.b.live()
                self.assertEqual((code, receipt['handoff']['status']), (3, 'FEED_BRIEF_NOT_DELIVERED'))
        cases = {
            'no feed run recorded': (lambda: (self.b.feed / '2026-10-02-fri-1.json').unlink(), 'FEED_STATE_MISSING'),
            'the run stopped': (lambda: self.b.set_feed('2026-10-02-fri-1', dict(self.b.feed_done(), status='STOPPED')),
                                'FEED_NOT_DONE'),
            'a run for another episode': (lambda: self.b.set_feed('2026-10-02-fri-1', {**self.b.feed_done(), 'upload': {
                **self.b.feed_done()['upload'], 'episode': 'ep61'}}), 'FEED_OTHER_BATCH'),
        }
        for label, (mutate, status) in cases.items():
            with self.subTest(label):
                self.fresh(); mutate()
                code, _, receipt = self.b.live()
                self.assertEqual((code, receipt['handoff']['status']), (3, status))
        with self.subTest('a replay may omit the feed state but then cannot be complete'):
            self.fresh()
            args = ['--brief', str(self.b.brief_path), '--episode', 'ep60', '--date', '2026-10-02', '--schema-root', str(PODCAST),
                    '--listing', self.b.save(self.b.inbox, 'inbox'), '--out-dir', str(self.b.out)]
            code, _, receipt = self.b.main(args)
            self.assertEqual((code, receipt['handoff']['status']), (3, 'FEED_STATE_NOT_READ'))

    def test_new_folders_and_the_receipt_reach_the_disk(self):
        real_sync, synced = m._sync_dir, []
        with mock.patch.object(m, '_sync_dir', side_effect=lambda folder: (synced.append(Path(folder)), real_sync(folder))):
            self.assertEqual(self.b.live()[0], 0)
        out = self.b.out.resolve()
        self.assertEqual(synced, [out.parent, out, out / 'ep60'])  # receipts/, ep60/, then the receipt itself

    def test_error_summary_keeps_the_air_date(self):
        self.b.brief.update(output_contract=0); self.b.brief_path.write_text(json.dumps(self.b.brief))
        code, summary, receipt = self.b.live()
        self.assertEqual((code, summary['air_date'], receipt['air_date']), (2, '2026-10-02', '2026-10-02'))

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


fake_drive_spec = importlib.util.spec_from_file_location('jp21_fake_drive', PODCAST / 'tests/test_drive_api_uploader.py')
fake_drive = importlib.util.module_from_spec(fake_drive_spec); fake_drive_spec.loader.exec_module(fake_drive)
SHORTCUT = 'application/vnd.google-apps.shortcut'


class ShaDrive(fake_drive.FakeDrive):
    """The JP-21 fake Drive, plus the server-side sha256Checksum and shortcut targets that real Drive reports.
    Rows added with data=None stand for inputs whose bytes the test never downloads (size/sha given)."""
    def meta(self, ident):
        row = self.files[ident]
        value = {'id': ident, 'name': row['name'], 'mimeType': row['mimeType'], 'parents': row['parents'], 'trashed': False}
        if row['mimeType'] == fake_drive.FOLDER:
            return value
        if row['mimeType'] == SHORTCUT:
            return {**value, 'shortcutDetails': {'targetId': row['target']}}
        data = row['data']
        return {**value, 'size': str(row['size'] if data is None else len(data)),
                'sha256Checksum': row['sha'] if data is None else sha(data)}


class FakeDriveCase(unittest.TestCase):
    """The EP60 batch on a loopback fake Drive with a fake OAuth file in a scratch HOME."""
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.b = Batch(self.tmp.name)
        self.fake = ShaDrive(); self.fake.files.clear()
        self.server = fake_drive.Server(('127.0.0.1', 0), fake_drive.Handler); self.server.fake = self.fake
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close); self.addCleanup(self.server.shutdown)
        self.base = 'http://127.0.0.1:%d' % self.server.server_address[1]
        home = Path(self.tmp.name) / 'home'; secret = home / '.config/jcv/podcast-drive'; secret.mkdir(parents=True)
        os.chmod(secret, 0o700)
        (secret / 'oauth.json').write_text(json.dumps({'client_id': 'fake', 'client_secret': fake_drive.CLIENT_SECRET,
                                                       'refresh_token': fake_drive.REFRESH, 'token_uri': self.base + '/token',
                                                       'scope': fake_drive.DRIVE}))
        os.chmod(secret / 'oauth.json', 0o600)
        env = mock.patch.dict(os.environ, {'HOME': str(home)}); env.start(); self.addCleanup(env.stop)

    def load(self):
        """Put the Batch's inbox and method rows on the fake Drive under their own IDs."""
        self.fake.files.clear()
        self.fake.add('inbox', None, fake_drive.FOLDER, ident=m.INBOX_FOLDER)
        self.fake.add('method', None, fake_drive.FOLDER, ident=m.METHOD_FOLDER)
        for folder, rows in ((m.INBOX_FOLDER, self.b.inbox), (m.METHOD_FOLDER, self.b.methods)):
            for row in rows:
                data = self.b.files.get(row['Name']) if folder == m.INBOX_FOLDER else None
                ident = self.fake.add(row['Name'], folder, row.get('MimeType', 'application/json'), data, ident=row['ID'])
                self.fake.files[ident].update(size=row['Size'], sha=(row.get('Hashes') or {}).get('sha256'))

    def live(self, *extra, now=NOW, load=True):
        if load: self.load()
        return self.b.main(['--podcast-root', str(self.b.podcast), '--schema-root', str(PODCAST), '--date', '2026-10-02',
                            '--drive-api', '--api-base', self.base, '--feed-state', str(self.b.feed),
                            '--out-dir', str(self.b.out)] + list(extra), now=now, run=self.no_rclone)

    @staticmethod
    def no_rclone(command, **kw):
        raise AssertionError('the Drive API source must not run ' + str(command[:2]))

    def writes(self):
        return [row for row in self.fake.log if row[0] not in ('GET',) and row[1] != '/token']


class DriveApiLiveTest(FakeDriveCase):
    """--drive-api: the production live source. Same batch, same verdict as the rclone listing, read only."""

    def test_complete_batch_matches_the_rclone_verdict_and_only_reads(self):
        code, summary, receipt = self.live()
        self.assertEqual(code, 0, receipt.get('error'))
        self.assertEqual((receipt['status'], receipt['mode'], receipt['expected'], receipt['verified']), ('COMPLETE', 'live', 155, 155))
        self.assertEqual(summary['dispatch'], {'eligible': True, 'reason': 'BATCH_COMPLETE', 'now': True})
        self.assertEqual((receipt['listing']['source'], receipt['listing']['folder_id']), ('drive-api', m.INBOX_FOLDER))
        self.assertEqual((receipt['method_listing']['source'], receipt['method_listing']['folder_id']), ('drive-api', m.METHOD_FOLDER))
        self.assertEqual((receipt['packet']['status'], receipt['handoff']['status'], receipt['drive_writes']), ('VERIFIED', 'VERIFIED', 0))
        self.assertEqual(self.writes(), [])
        # The packet is read by its pinned ID (metadata, then media), never by name.
        self.assertIn(('GET', '/drive/v3/files/' + m.PACKET_ID, {'alt': 'media', 'supportsAllDrives': 'true'}), self.fake.log)
        rclone = self.b.live(now=NOW + MINUTE)[2]
        self.assertEqual(receipt['batch_key'], rclone['batch_key'])
        self.assertEqual([(i['path'], i['status']) for i in receipt['items']], [(i['path'], i['status']) for i in rclone['items']])
        self.assertNotIn(fake_drive.REFRESH, Path(summary['receipt']).read_text())
        self.assertFalse(any('fake-access' in p.read_text() for p in self.b.out.rglob('*.json')))

    def test_missing_changed_or_repeated_inputs_keep_dispatch_closed(self):
        path = next(i['path'] for i in self.b.plan['items'] if i['route'] == 'inbox')
        row = self.b.inbox_row(path)
        self.b.inbox.remove(row)
        code, _, receipt = self.live()
        self.assertEqual((code, receipt['dispatch']['reason'], [x['path'] for x in receipt['missing']]), (3, 'BATCH_INCOMPLETE', [path]))
        self.b.inbox.append(dict(row, Hashes={'sha256': sha(b'other')}))
        code, _, receipt = self.live(now=NOW + MINUTE)
        self.assertEqual((code, receipt['conflicts'][0]['status']), (3, 'MISMATCH'))
        self.b.inbox[-1] = row; self.b.inbox.append(dict(row, ID='again'))
        code, _, receipt = self.live(now=NOW + 2 * MINUTE)
        self.assertEqual((code, receipt['conflicts'][0]['status']), (3, 'DUPLICATE_NAME'))

    def test_folders_shortcuts_and_files_without_drive_sha_do_not_count(self):
        native = self.b.inbox[3]; native.pop('Hashes')          # a Google-native file has no sha256Checksum
        shortcut = self.b.inbox[4]
        self.load()
        self.fake.files[shortcut['ID']].update(mimeType=SHORTCUT, target='target1')
        self.fake.add('card-materials', m.INBOX_FOLDER, fake_drive.FOLDER, ident='cardfolder')
        code, _, receipt = self.live(load=False)
        self.assertEqual(code, 3)
        self.assertEqual((len(receipt['missing']), len(receipt['conflicts'])), (1, 1))
        self.assertEqual((receipt['listing']['shortcuts_skipped'], receipt['listing']['direct_files']),
                         (1, len(self.b.inbox) - 1))

    def test_packet_must_be_the_pinned_id_in_the_inbox(self):
        with self.subTest('a second file with the packet name'):
            self.b.inbox.append(Batch.row('otherpacket', m.PACKET_NAME, len(PACKET), sha(PACKET)))
            code, _, receipt = self.live()
            self.assertEqual((code, receipt['packet']['status']), (3, 'PACKET_DUPLICATE'))
            self.b.inbox.pop()
        with self.subTest('the pinned packet moved out of the inbox'):
            self.load()
            self.fake.files[m.PACKET_ID]['parents'] = ['elsewhere']
            code, _, receipt = self.live(load=False, now=NOW + MINUTE)
            self.assertEqual((code, receipt['packet']['status']), (3, 'PACKET_MISSING'))

    def test_friday_registry_successor_is_read_through_the_api(self):
        pinned, published = registry_bytes('in_production'), registry_bytes('published')
        ref = self.b.ref('episode-registry.json'); ref.update(sha256=sha(pinned), bytes=len(pinned))
        self.b.write_brief()
        self.b.inbox.remove(self.b.inbox_row('episode-registry.json'))
        name = self.b.plan['registry_probe'].replace('0' * 16, sha(published)[:16])
        self.b.inbox.append(Batch.row('reg', name, len(published), sha(published)))
        self.b.files[name] = published
        code, _, receipt = self.live()
        self.assertEqual(code, 0, receipt.get('error'))
        self.assertEqual(next(i for i in receipt['items'] if i['path'] == 'episode-registry.json')['status'], 'VERIFIED_FRIDAY_PUBLISH')
        self.assertIn(('GET', '/drive/v3/files/reg', {'alt': 'media', 'supportsAllDrives': 'true'}), self.fake.log)
        self.assertEqual(self.writes(), [])

    def test_jp23_ledger_with_drive_api_fields_is_a_handoff(self):
        """The JP-23 DONE ledger adds transport, evidence paths and per-row parent/MIME/operation; A reads it as is."""
        state = self.b.feed_done()
        state['upload'].update(transport='drive-api/v1', api_exit_code=0, model_attempts=[], external_mutations=3,
                               readback_path='/run/drive-api-1/drive-api-readback.json', readback_sha256='a' * 64,
                               api_manifest_path='/run/drive-api-1/upload-manifest.json', api_manifest_sha256='b' * 64,
                               receipt='/run/drive-api-1/upload-receipt.json', receipt_sha256='c' * 64,
                               verified_methods=[], gaps=[], method_gaps=[])
        state['upload']['verified_files'][0].update(parent_id=m.INBOX_FOLDER, mime_type='application/json', operation='CREATED')
        self.b.set_feed('2026-10-02-fri-1', state)
        code, _, receipt = self.live()
        self.assertEqual(code, 0, receipt.get('error'))
        self.assertEqual({k: receipt['handoff'][k] for k in ('status', 'latest', 'feed_number', 'transport', 'brief_delivered_by')},
                         {'status': 'VERIFIED', 'latest': '2026-10-02-fri-1', 'feed_number': 1, 'transport': 'drive-api/v1',
                          'brief_delivered_by': ['2026-10-02-fri-1']})

    def test_credentials_or_drive_failures_leave_an_error_receipt(self):
        with self.subTest('no OAuth file'):
            os.unlink(Path(os.environ['HOME']) / '.config/jcv/podcast-drive/oauth.json')
            code, _, receipt = self.live()
            self.assertEqual((code, receipt['status'], receipt['dispatch']['eligible']), (2, 'ERROR', False))
            self.assertIn('DRIVE_API_', receipt['error'])
        with self.subTest('a non-loopback override is refused'):
            code, _, receipt = self.b.main(['--podcast-root', str(self.b.podcast), '--schema-root', str(PODCAST), '--date', '2026-10-02',
                                            '--drive-api', '--api-base', 'https://example.com', '--feed-state', str(self.b.feed),
                                            '--out-dir', str(self.b.out)], now=NOW + MINUTE, run=self.no_rclone)
            self.assertEqual(code, 2)

    def test_drive_api_is_exclusive_with_other_sources(self):
        for other in (['--rclone-remote', 'gdrive:'], ['--listing', self.b.save(self.b.inbox, 'inbox')]):
            with self.subTest(other[0]), self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
                m.main(['--podcast-root', str(self.b.podcast), '--drive-api', *other, '--feed-state', str(self.b.feed),
                        '--out-dir', str(self.b.out)])


class FeedHookTest(FakeDriveCase):
    """drive-cycle.batch_receipt_after_feed: after a DONE feed, A runs live and its receipt is copied into the inbox."""
    def setUp(self):
        super().setUp()
        vendor = self.b.podcast / 'tools/vendor'; vendor.mkdir(parents=True)
        shutil.copy(PODCAST / 'tools/vendor/cowork-brief-validator.mjs', vendor)  # the producer root's own validator
        spec = importlib.util.spec_from_file_location('drive_cycle_hook', PODCAST / 'tools/drive-cycle.py')
        self.dc = importlib.util.module_from_spec(spec); spec.loader.exec_module(self.dc)
        base = mock.patch.object(self.dc, 'DRIVE_API_BASE', self.base); base.start(); self.addCleanup(base.stop)
        self.load()

    def test_jp65_late_brief_finds_the_supplement_without_resending_it(self):
        date, episode = '2026-10-02', 'ep60'
        source = episode + '/research-mainline-shadow-issuance.json'
        raw = json.dumps({'episode': episode, 'selection_date': date, 'status': 'FROZEN',
                          'calls': [{'kind': 'CASH'}]}).encode()
        # No brief in feed 1. Feed 2 delivers a brief that pins the 17:20 decision.
        self.b.brief['required_inputs'].append({'path': source, 'bytes': len(raw), 'sha256': sha(raw),
            'role': 'current_research_mainline_issuance', 'producer_lane': 'none'})
        self.b.write_brief()
        self.b.inbox.remove(self.b.inbox_row(source))
        second = PACKET.replace(b'"feed_number": 1', b'"feed_number": 2')
        self.b.set_feed(date + '-fri-1', self.b.feed_done(brief=False))
        self.b.set_feed(date + '-fri-2', self.b.feed_done(second, feed=2))
        self.b.files[m.PACKET_NAME] = second
        next(r for r in self.b.inbox if r['Name'] == m.PACKET_NAME).update(
            Size=len(second), Hashes={'sha256': sha(second)})
        self.load()
        snapshot = {'episode': episode, 'files': [{'path': source, 'bytes': len(raw),
                    'sha256': sha(raw), 'base64': base64.b64encode(raw).decode()}]}
        # Use the real supplement uploader, independent readback and batch matching code.
        root = Path(self.tmp.name)
        with mock.patch.object(self.dc.formal_reader, 'collect', return_value=snapshot):
            result = self.dc.execute_mainline(NOW.replace(hour=9, minute=21), root / 'state', root / 'runs')
        self.assertEqual(result['status'], 'DONE', result.get('reason'))
        code, summary, receipt = self.live(load=False)
        self.assertEqual((code, receipt['status']), (0, 'COMPLETE'))
        self.assertTrue(summary['dispatch']['eligible'])
        self.assertEqual(receipt['handoff']['brief_delivered_by'], [date + '-fri-2'])

    def hook(self, date='2026-10-02'):
        return self.dc.batch_receipt_after_feed(self.b.feed, date, podcast_root=self.b.podcast)

    def folder(self, name, parent):
        hits = self.fake.by_name(parent, name)
        self.assertEqual(len(hits), 1, name); return hits[0]

    def test_done_feed_leaves_a_local_receipt_and_its_inbox_copy(self):
        out = self.hook()
        self.assertEqual((out['status'], out['exit'], out['receipt_status'], out['episode'], out['dispatch']['now']),
                         ('BATCH_RECEIPT', 0, 'COMPLETE', 'ep60', True))
        local = Path(out['receipt'])
        self.assertEqual(local.parent, Path(self.tmp.name) / 'batch-receipts/ep60')  # beside, not inside, the feed state
        drive = out['drive']
        self.assertEqual((drive['exit'], drive['status']), (0, 'DONE'))
        self.assertEqual(drive['relative_path'], 'inbox/batch-receipts/ep60/' + local.name)
        receipts = self.folder('batch-receipts', m.INBOX_FOLDER); episode = self.folder('ep60', receipts)
        self.assertEqual((drive['parent_id'], self.fake.files[drive['file_id']]['data']), (episode, local.read_bytes()))
        self.assertEqual(drive['sha256'], sha(local.read_bytes()))
        # Writes: the two folders and the one receipt file; nothing existing is updated.
        self.assertEqual(sorted(row[0] for row in self.writes()), ['POST', 'POST', 'POST', 'PUT'])
        self.assertFalse([row for row in self.fake.log if row[0] in ('PATCH', 'DELETE')])
        with self.subTest('the next check adds a new receipt in the same folders'):
            second = self.hook()
            self.assertEqual(second['drive']['parent_id'], episode)
            self.assertEqual(len(self.fake.by_name(episode, Path(second['receipt']).name)), 1)
            self.assertEqual(len([i for i, r in self.fake.files.items() if episode in r['parents']]), 2)

    def test_incomplete_batch_is_still_reported_but_closed(self):
        self.b.inbox.remove(self.b.inbox_row(next(i['path'] for i in self.b.plan['items'] if i['route'] == 'inbox')))
        self.load()
        out = self.hook()
        self.assertEqual((out['exit'], out['receipt_status'], out['dispatch']['eligible']), (3, 'INCOMPLETE', False))
        self.assertEqual(out['drive']['status'], 'DONE')

    def test_no_episode_on_the_date_copies_nothing(self):
        out = self.hook('2026-10-03')
        self.assertEqual((out['exit'], out['receipt']), (5, None)); self.assertNotIn('drive', out)
        self.assertEqual(self.writes(), [])

    def test_copy_waits_for_no_other_drive_writer(self):
        lock = (self.b.feed / 'drive-writer.lock').open('a+b'); self.addCleanup(lock.close)
        self.dc.fcntl.flock(lock, self.dc.fcntl.LOCK_EX | self.dc.fcntl.LOCK_NB)
        out = self.hook()
        self.assertEqual((out['exit'], out['drive']), (0, {'status': 'NOT_COPIED', 'error': 'DRIVE_WRITER_BUSY'}))
        self.assertEqual(self.writes(), [])

    def test_only_a_receipt_inside_out_dir_is_copied(self):
        fake = Path(self.tmp.name) / 'fake-check.py'
        fake.write_text('import json; print(json.dumps({"status": "COMPLETE", "episode": "ep60", "receipt": %r}))'
                        % str(self.b.brief_path))  # a real file, but not one of A's receipts
        with mock.patch.object(self.dc, 'BATCH_RECEIPT', fake):
            out = self.hook()
        self.assertEqual(out['drive'], {'status': 'NOT_COPIED', 'error': 'RECEIPT_PATH_UNEXPECTED'})
        self.assertEqual(self.writes(), [])

    def test_a_check_that_dies_keeps_the_marker_and_its_stderr(self):
        fake = Path(self.tmp.name) / 'dying-check.py'
        fake.write_text('import sys; sys.exit("REFUSED_FOR_TEST")')
        with mock.patch.object(self.dc, 'BATCH_RECEIPT', fake):
            out = self.hook()
        self.assertEqual((out['status'], out['exit'], out['receipt_status']), ('BATCH_RECEIPT', 1, None))
        self.assertIn('REFUSED_FOR_TEST', out['stderr_tail']); self.assertNotIn('drive', out)

    def test_after_feed_runs_only_for_a_done_feed_and_never_raises(self):
        calls = []
        def run(root, date): calls.append(date); return {'status': 'BATCH_RECEIPT', 'date': date}
        for status in ('STOPPED', 'ALREADY_STOPPED', 'RETRYABLE', 'UPLOAD_INTENT_UNKNOWN', 'NO_SLOT', 'BUSY'):
            self.assertIsNone(self.dc.after_feed({'status': status}, self.b.feed, '2026-10-02', run=run))
        self.assertIsNone(self.dc.after_feed({'status': 'DONE'}, self.b.feed, '2026-10-02', replay=True, run=run))
        self.assertIsNone(self.dc.after_feed({'status': 'DONE'}, self.b.feed, None, run=run))
        self.assertEqual(calls, [])
        for status in ('DONE', 'ALREADY_DONE'):
            self.assertEqual(self.dc.after_feed({'status': status}, self.b.feed, '2026-10-02', run=run)['date'], '2026-10-02')
        def boom(root, date): raise AttributeError('x')
        self.assertEqual(self.dc.after_feed({'status': 'DONE'}, self.b.feed, '2026-10-02', run=boom)['error'],
                         'POST_FEED_STEP_FAILED AttributeError')

    def test_a_refused_copy_is_reported_and_never_raises(self):
        self.fake.reject_put = 403
        out = self.hook()
        self.assertEqual(out['exit'], 0)
        # The folders were made before the refused file: a confirmed partial write, never a DONE copy.
        self.assertEqual((out['drive']['exit'], out['drive']['status'], out['drive']['write_state'], out['drive']['file_id']),
                         (3, 'STOPPED', 'CONFIRMED_PARTIAL', None))


class FailureNoticeDriveApiTest(FakeDriveCase):
    """drive-cycle.publish_failure_notice via Drive API uploader (zero codex_apps / app-server)."""

    def setUp(self):
        super().setUp()
        spec = importlib.util.spec_from_file_location('drive_cycle_failure_notice', PODCAST / 'tools/drive-cycle.py')
        self.dc = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.dc)
        base = mock.patch.object(self.dc, 'DRIVE_API_BASE', self.base)
        base.start()
        self.addCleanup(base.stop)
        self.load()

    def write_stopped_state(self, state_root, key='2026-12-04-fri-1', episode='ep78'):
        state_root.mkdir(parents=True, exist_ok=True)
        payload = {
            'status': 'STOPPED',
            'stage': 'prepare',
            'date': '2026-12-04',
            'slot': 'fri',
            'feed_number': 1,
            'reason': 'SOURCE_REFERENCE_BINDING_MISMATCH: ep78/source.json',
            'preparation': {
                'status': 'STOPPED',
                'episode': episode,
                'pointer': {
                    'episode': episode,
                    'failure_reason': 'SOURCE_REFERENCE_BINDING_MISMATCH: ep78/source.json',
                },
            },
        }
        state_path = state_root / f'{key}.json'
        raw = (json.dumps(payload, ensure_ascii=False, indent=2) + '\n').encode()
        state_path.write_bytes(raw)
        return raw

    def run_mac_stopped_main(self, state_root, run_root, key='2026-12-04-fri-1', episode='ep78'):
        class Clock(datetime.datetime):
            @classmethod
            def now(cls, tz=None):
                return cls(2026, 12, 4, 7, 35, tzinfo=datetime.timezone.utc).astimezone(tz)

        pointer = {
            'status': 'STOPPED',
            'reason': 'READINESS_ERROR_STOP_SEE_LOG',
            'episode': episode,
            'failure_reason': 'SOURCE_REFERENCE_BINDING_MISMATCH: ep78/source.json',
            'late_first_allowed': False,
        }
        real_run = subprocess.run

        def dispatch_run(command, **kwargs):
            if len(command) > 1 and str(command[1]).endswith('/wait-drive-session.py'):
                return subprocess.CompletedProcess(command, 3, json.dumps(pointer), '')
            return real_run(command, **kwargs)

        stdout_buf, stderr_buf = io.StringIO(), io.StringIO()
        with mock.patch.object(self.dc.datetime, 'datetime', Clock), \
                mock.patch.object(self.dc.platform, 'system', return_value='Darwin'), \
                mock.patch.object(self.dc, 'require_development_host'), \
                mock.patch.object(self.dc, 'alert_friday_stop'), \
                mock.patch.object(self.dc.subprocess, 'run', side_effect=dispatch_run), \
                contextlib.redirect_stdout(stdout_buf), contextlib.redirect_stderr(stderr_buf):
            code = self.dc.main(['--state-root', str(state_root), '--run-root', str(run_root)])
        return code, stdout_buf.getvalue(), stderr_buf.getvalue()

    def test_failure_notice_created_reused_and_confirmed_without_codex(self):
        state_root = Path(self.tmp.name).resolve() / 'fn-ok'
        original = self.write_stopped_state(state_root)
        key = '2026-12-04-fri-1'
        name = 'FEED-FAILURE-EP78-2026-12-04-fri-1.json'
        with mock.patch.dict(os.environ, {'PATH': ''}):
            receipt = self.dc.publish_failure_notice(state_root, key)
        self.assertEqual((receipt['status'], receipt['operation'], receipt['transport'], receipt['file_name']),
                         ('FAILURE_NOTICE_CONFIRMED', 'CREATED', 'drive-api/v1', name))
        hits = self.fake.by_name(m.INBOX_FOLDER, name)
        self.assertEqual(hits, [receipt['drive_id']])
        stored = self.fake.files[receipt['drive_id']]
        plan_bytes = (state_root / 'failure-notices' / key / 'plan.json').read_bytes()
        self.assertEqual((stored['mimeType'], stored['data']), ('application/json', plan_bytes))
        self.assertEqual(receipt['sha256'], sha(plan_bytes))
        self.assertFalse([row for row in self.fake.log if row[0] in ('PATCH', 'DELETE')])
        self.assertFalse(any('-sha256-' in row['name'] for row in self.fake.files.values()))
        log_text = (state_root / 'failure-notices' / key / 'drive-api-1/uploader.log').read_text()
        upload_receipt_text = Path(receipt['upload_receipt']).read_text()
        for text in (json.dumps(receipt), log_text, upload_receipt_text):
            self.assertNotIn(fake_drive.CLIENT_SECRET, text)
            self.assertNotIn(fake_drive.REFRESH, text)
            self.assertNotIn('fake-access', text)
        self.assertEqual((state_root / f'{key}.json').read_bytes(), original)

        log_len = len(self.fake.log)
        second = self.dc.publish_failure_notice(state_root, key)
        self.assertEqual(second['status'], 'FAILURE_NOTICE_ALREADY_CONFIRMED')
        self.assertEqual(second['drive_id'], receipt['drive_id'])
        self.assertEqual(len(self.fake.log), log_len)

        # Fresh state directory with identical plan reuses the existing Drive file (no PUT).
        puts_before = len([row for row in self.fake.log if row[0] == 'PUT'])
        state_root_reuse = Path(self.tmp.name).resolve() / 'fn-reuse'
        self.write_stopped_state(state_root_reuse)
        reused = self.dc.publish_failure_notice(state_root_reuse, key)
        self.assertEqual((reused['status'], reused['operation'], reused['drive_id']),
                         ('FAILURE_NOTICE_CONFIRMED', 'REUSED', receipt['drive_id']))
        self.assertEqual(len([row for row in self.fake.log if row[0] == 'PUT']), puts_before)

    def test_failure_notice_rejected_keeps_feed_result_and_logs_stderr(self):
        key = '2026-12-04-fri-1'
        name = 'FEED-FAILURE-EP78-2026-12-04-fri-1.json'
        with self.subTest('http_403_rejected'):
            state_root = Path(self.tmp.name).resolve() / 'fn-rej-403'
            original = self.write_stopped_state(state_root)
            self.fake.reject_put = 403
            try:
                receipt = self.dc.publish_failure_notice(state_root, key)
            finally:
                self.fake.reject_put = None
            self.assertEqual((receipt['status'], receipt['write_state'], receipt['api_exit_code'], receipt['error']),
                             ('FAILURE_NOTICE_NOT_WRITTEN', 'NOT_WRITTEN', 2, 'UPLOAD_REJECTED'))
            self.assertEqual(self.fake.by_name(m.INBOX_FOLDER, name), [])
            self.assertFalse((state_root / 'failure-notices' / key / 'readback.json').exists())
            self.assertEqual((state_root / f'{key}.json').read_bytes(), original)

        with self.subTest('same_name_different_bytes'):
            state_root = Path(self.tmp.name).resolve() / 'fn-rej-conflict'
            self.write_stopped_state(state_root)
            self.fake.add(name, m.INBOX_FOLDER, 'application/json', b'{"other":true}\n')
            writes_before = len(self.writes())
            receipt = self.dc.publish_failure_notice(state_root, key)
            self.assertEqual((receipt['status'], receipt['write_state'], receipt['api_exit_code'], receipt['error']),
                             ('FAILURE_NOTICE_NOT_WRITTEN', 'NOT_WRITTEN', 2, 'SAME_NAME_DIFFERENT_BYTES'))
            self.assertEqual(len(self.writes()), writes_before)
            self.assertFalse(any('-sha256-' in row['name'] for row in self.fake.files.values()))

        with self.subTest('main_preserves_feed_result_on_rejection'):
            self.load()
            state_root = Path(self.tmp.name).resolve() / 'fn-main-rej-state'
            run_root = Path(self.tmp.name).resolve() / 'fn-main-rej-runs'
            self.fake.reject_put = 403
            try:
                code, stdout_text, stderr_text = self.run_mac_stopped_main(state_root, run_root)
            finally:
                self.fake.reject_put = None
            self.assertEqual(code, 3)
            feed_out = json.loads(stdout_buf_line := stdout_text.strip().splitlines()[-1])
            self.assertEqual((feed_out['status'], feed_out['stage'], feed_out['reason']),
                             ('STOPPED', 'prepare', 'READINESS_ERROR_STOP_SEE_LOG'))
            saved_state = json.loads((state_root / f'{key}.json').read_bytes())
            self.assertEqual(saved_state['status'], 'STOPPED')
            self.assertEqual(saved_state['reason'], 'READINESS_ERROR_STOP_SEE_LOG')
            stderr_lines = [json.loads(line) for line in stderr_text.splitlines() if line.startswith('{')]
            notice_line = next(row for row in stderr_lines if row.get('key') == key)
            self.assertEqual((notice_line['status'], notice_line['write_state'], notice_line['error']),
                             ('FAILURE_NOTICE_NOT_WRITTEN', 'NOT_WRITTEN', 'UPLOAD_REJECTED'))

    def test_failure_notice_drive_unreachable_keeps_feed_result_and_logs_stderr(self):
        key = '2026-12-04-fri-1'
        with self.subTest('api_base_unreachable'):
            state_root = Path(self.tmp.name).resolve() / 'fn-unreach'
            original = self.write_stopped_state(state_root)
            with mock.patch.object(self.dc, 'DRIVE_API_BASE', 'http://127.0.0.1:9'):
                receipt = self.dc.publish_failure_notice(state_root, key)
            self.assertEqual((receipt['status'], receipt['write_state'], receipt['api_exit_code'], receipt['error']),
                             ('FAILURE_NOTICE_NOT_WRITTEN', 'NOT_WRITTEN', 2, 'DRIVE_READ_FAILED'))
            self.assertEqual((state_root / f'{key}.json').read_bytes(), original)

        with self.subTest('main_preserves_feed_result_when_unreachable'):
            state_root = Path(self.tmp.name).resolve() / 'fn-main-unreach-state'
            run_root = Path(self.tmp.name).resolve() / 'fn-main-unreach-runs'
            with mock.patch.object(self.dc, 'DRIVE_API_BASE', 'http://127.0.0.1:9'):
                code, stdout_text, stderr_text = self.run_mac_stopped_main(state_root, run_root)
            self.assertEqual(code, 3)
            feed_out = json.loads(stdout_text.strip().splitlines()[-1])
            self.assertEqual((feed_out['status'], feed_out['stage'], feed_out['reason']),
                             ('STOPPED', 'prepare', 'READINESS_ERROR_STOP_SEE_LOG'))
            saved_state = json.loads((state_root / f'{key}.json').read_bytes())
            self.assertEqual(saved_state['status'], 'STOPPED')
            stderr_lines = [json.loads(line) for line in stderr_text.splitlines() if line.startswith('{')]
            notice_line = next(row for row in stderr_lines if row.get('key') == key)
            self.assertEqual((notice_line['status'], notice_line['write_state'], notice_line['error']),
                             ('FAILURE_NOTICE_NOT_WRITTEN', 'NOT_WRITTEN', 'DRIVE_READ_FAILED'))

    def test_failure_notice_unknown_write_recovers_via_api_readback_without_resending(self):
        state_root = Path(self.tmp.name).resolve() / 'fn-unknown'
        self.write_stopped_state(state_root)
        key = '2026-12-04-fri-1'
        name = 'FEED-FAILURE-EP78-2026-12-04-fri-1.json'
        self.fake.drop_put = True
        try:
            first = self.dc.publish_failure_notice(state_root, key)
        finally:
            self.fake.drop_put = False
        self.assertEqual((first['status'], first['api_exit_code'], first['write_state'], first['error']),
                         ('FAILURE_NOTICE_UNKNOWN_DO_NOT_RESEND', 3, 'UNKNOWN', 'UPLOAD_RESULT_UNKNOWN'))
        puts_after_first = len([row for row in self.fake.log if row[0] == 'PUT'])
        self.assertEqual(puts_after_first, 1)

        second = self.dc.publish_failure_notice(state_root, key)
        self.assertEqual(second['status'], 'FAILURE_NOTICE_CONFIRMED')
        self.assertEqual(self.fake.by_name(m.INBOX_FOLDER, name), [second['drive_id']])
        self.assertEqual(len([row for row in self.fake.log if row[0] == 'PUT']), puts_after_first)

        log_len = len(self.fake.log)
        third = self.dc.publish_failure_notice(state_root, key)
        self.assertEqual((third['status'], third['drive_id']), ('FAILURE_NOTICE_ALREADY_CONFIRMED', second['drive_id']))
        self.assertEqual(len(self.fake.log), log_len)

    def test_failure_notice_unexpected_exception_preserves_feed_result_and_logs_stderr(self):
        state_root = Path(self.tmp.name).resolve() / 'fn-main-exc-state'
        run_root = Path(self.tmp.name).resolve() / 'fn-main-exc-runs'
        key = '2026-12-04-fri-1'
        with mock.patch.object(self.dc, 'publish_failure_notice',
                               side_effect=RuntimeError('secret-sentinel-should-not-leak')):
            code, stdout_text, stderr_text = self.run_mac_stopped_main(state_root, run_root)
        self.assertEqual(code, 3)
        feed_out = json.loads(stdout_text.strip().splitlines()[-1])
        self.assertEqual((feed_out['status'], feed_out['stage'], feed_out['reason']),
                         ('STOPPED', 'prepare', 'READINESS_ERROR_STOP_SEE_LOG'))
        saved_state = json.loads((state_root / f'{key}.json').read_bytes())
        self.assertEqual(saved_state['status'], 'STOPPED')
        self.assertEqual(saved_state['reason'], 'READINESS_ERROR_STOP_SEE_LOG')
        stderr_lines = [json.loads(line) for line in stderr_text.splitlines() if line.startswith('{')]
        notice_line = next(row for row in stderr_lines if row.get('key') == key)
        self.assertEqual(notice_line, {'status': 'FAILURE_NOTICE_LOCAL_ERROR', 'key': key, 'error_type': 'RuntimeError'})
        self.assertNotIn('secret-sentinel-should-not-leak', stdout_text)
        self.assertNotIn('secret-sentinel-should-not-leak', stderr_text)


class SupplementHandoffTest(unittest.TestCase):
    """JP-82 test #13: FEED_KEYS includes -supplement; DONE verifies brief, STOPPED -> FEED_NOT_DONE."""

    def test_jp82_feed_keys_order(self):
        self.assertEqual(m.FEED_KEYS['wed'], ['{date}-wed-supplement', '{date}-wed'])
        self.assertEqual(m.FEED_KEYS['fri'], ['{date}-fri-2', '{date}-fri-supplement', '{date}-fri-1', '{date}-fri'])

    def test_jp82_handoff_supplement_done_and_stopped(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            date, episode = '2026-11-04', 'ep69'
            brief = {'air_date': date, 'slot_type': 'wed'}
            brief_sha = sha(b'brief')
            pkt_sha = sha(b'packet')
            brief_row = {'drive_ids': ['brief-id-1'], 'sha256': brief_sha}
            pack1 = {
                'status': 'DONE', 'date': date, 'slot': 'wed',
                'upload': {'status': 'DONE', 'episode': episode, 'transport': 'drive-api/v1',
                           'packet_id': m.PACKET_ID, 'packet_raw_sha256': pkt_sha, 'verified_files': []},
            }
            (root / f'{date}-wed.json').write_text(json.dumps(pack1))
            supp_done = {
                'status': 'DONE', 'date': date, 'slot': 'wed', 'feed_number': 'supplement',
                'upload': {'status': 'DONE', 'episode': episode, 'transport': 'drive-api/v1',
                           'packet_id': m.PACKET_ID, 'packet_raw_sha256': pkt_sha,
                           'verified_files': [{'drive_id': 'brief-id-1', 'sha256': brief_sha, 'readback_sha256': brief_sha}]},
            }
            (root / f'{date}-wed-supplement.json').write_text(json.dumps(supp_done))
            handoff = m.check_handoff(root, episode, brief, pkt_sha, brief_row)
            self.assertEqual(handoff['status'], 'VERIFIED')
            self.assertEqual(handoff['latest'], f'{date}-wed-supplement')
            self.assertEqual(handoff['brief_delivered_by'], [f'{date}-wed-supplement'])
            # STOPPED supplement closes dispatch with FEED_NOT_DONE even though pack 1 is DONE.
            (root / f'{date}-wed-supplement.json').write_text(json.dumps({
                'status': 'STOPPED', 'date': date, 'slot': 'wed', 'feed_number': 'supplement',
            }))
            handoff_stopped = m.check_handoff(root, episode, brief, pkt_sha, brief_row)
            self.assertEqual(handoff_stopped['status'], 'FEED_NOT_DONE')
            self.assertEqual(handoff_stopped['latest'], f'{date}-wed-supplement')

    def test_jp82_r2_brief_withheld_done_receipt_is_incomplete(self):
        with tempfile.TemporaryDirectory() as tmp:
            b = Batch(tmp)
            # Remove the brief from Drive inbox (simulating --without-brief delivery).
            b.inbox = [r for r in b.inbox if r['ID'] != 'brief']
            b.set_feed('2026-10-02-fri-1', {
                **b.feed_done(brief=False),
                'preparation': {'status': 'READY_PARTIAL', 'episode': 'ep60', 'brief_withheld': 'SOURCE_REFERENCE_BINDING_MISMATCH'},
            })
            b.set_feed('2026-10-02-fri-supplement', {
                'status': 'DONE', 'date': '2026-10-02', 'slot': 'fri', 'feed_number': 'supplement',
                'preparation': {'status': 'READY_PARTIAL', 'episode': 'ep60', 'brief_withheld': 'SOURCE_REFERENCE_BINDING_MISMATCH'},
                'upload': {'status': 'DONE', 'episode': 'ep60', 'packet_id': m.PACKET_ID,
                           'packet_raw_sha256': sha(PACKET), 'verified_files': []},
            })
            receipt = m.evaluate(
                'ep60', '2026-10-02', b.brief_path,
                {'inbox': lambda: (json.dumps(b.inbox).encode(), {'source': 'fixture'}),
                 'method': lambda: (json.dumps(b.methods).encode(), {'source': 'fixture'})},
                NOW, False, fetch_packet=lambda: PACKET, feed_state=b.feed,
            )
            self.assertEqual((receipt['status'], receipt['complete']), ('INCOMPLETE', False))
            self.assertEqual((receipt['dispatch']['eligible'], receipt['dispatch']['reason']), (False, 'BRIEF_NOT_ON_DRIVE'))


class NoBriefUploadReceiptTest(unittest.TestCase):
    """JP-122 part B: starting 2027-01-08, brief.research.json is not expected on Drive inbox."""

    def _setup(self, tmp, *, brief_withheld=False, drop_input=False):
        b = Batch(tmp)
        air_date = '2027-01-08'
        episode = 'ep88'
        # Rebuild synthetic EP88 batch on 2027-01-08 reusing the valid EP60 brief schema.
        b.brief['episode'] = episode
        b.brief['episode_number'] = 88
        b.brief['air_date'] = air_date
        b.brief['slot_type'] = 'fri'
        b.brief.pop('data_as_of', None)
        (b.podcast / episode / 'cowork').mkdir(parents=True, exist_ok=True)
        (b.podcast / 'episode-registry.json').write_text(json.dumps({'episodes': {
            'ep87': {'air_date': '2027-01-06'}, episode: {'air_date': air_date}}}))
        b.brief_path = b.podcast / episode / 'cowork/brief.research.json'
        b.brief_path.write_text(json.dumps(b.brief, ensure_ascii=False, indent=2))
        raw = b.brief_path.read_bytes()
        plan = m.contract({'mode': 'plan', 'brief': raw.decode(), 'brief_sha256': sha(raw), 'schema_root': str(PODCAST)})
        assert plan['valid'], plan['errors']
        assert plan['brief_uploaded'] is False and plan['brief_name'] is None
        packet = (json.dumps({'episode': episode, 'air_date': air_date, 'slot': 'fri', 'data_as_of': air_date,
                              'phase': 'writing', 'feed_number': 1}, indent=2) + '\n').encode()
        inbox = [Batch.row(m.PACKET_ID, m.PACKET_NAME, len(packet), sha(packet))]
        methods = []
        for ref, item in zip(b.brief['required_inputs'], plan['items']):
            if item['route'] == 'inbox':
                inbox.append(Batch.row(f'i{len(inbox)}', item['inbox_name'], ref['bytes'], ref['sha256']))
            elif item['route'] == 'method':
                methods.append(Batch.row(f'm{len(methods)}', ref['path'], ref['bytes'], ref['sha256']))
        if drop_input:
            inbox.pop()
        prep = {'status': 'READY_PARTIAL' if brief_withheld else 'READY', 'episode': episode}
        if brief_withheld:
            prep['brief_withheld'] = 'SOURCE_REFERENCE_BINDING_MISMATCH'
        (b.feed / f'{air_date}-fri-1.json').write_text(json.dumps({
            'status': 'DONE', 'date': air_date, 'slot': 'fri', 'feed_number': 1,
            'preparation': prep,
            'upload': {'status': 'DONE', 'episode': episode, 'packet_id': m.PACKET_ID,
                       'packet_raw_sha256': sha(packet), 'verified_files': []},
        }))
        return b, episode, air_date, inbox, methods, packet

    def test_jp122_complete_without_brief_and_incomplete_when_other_input_missing_or_withheld(self):
        now = datetime.datetime(2027, 1, 8, 12, 5, tzinfo=datetime.timezone.utc)
        with tempfile.TemporaryDirectory() as tmp:
            b, episode, air_date, inbox, methods, packet = self._setup(tmp)
            receipt = m.evaluate(
                episode, air_date, b.brief_path,
                {'inbox': lambda: (json.dumps(inbox).encode(), {'source': 'fixture'}),
                 'method': lambda: (json.dumps(methods).encode(), {'source': 'fixture'})},
                now, False, fetch_packet=lambda: packet, feed_state=b.feed,
            )
            self.assertEqual((receipt['status'], receipt['complete']), ('COMPLETE', True))
            self.assertEqual((receipt['dispatch']['eligible'], receipt['dispatch']['reason']), (True, 'BATCH_COMPLETE'))
            self.assertEqual(receipt['brief']['status'], 'NOT_TRANSPORTED')
            self.assertIn(f'{episode}/cowork/brief.research.json', receipt['not_transported'])
            self.assertEqual(receipt['expected'], receipt['verified'])
            self.assertIn('brief_delivered_by', receipt['handoff'])
            self.assertEqual(receipt['handoff']['brief_delivered_by'], [])

        with tempfile.TemporaryDirectory() as tmp:
            b, episode, air_date, inbox, methods, packet = self._setup(tmp, drop_input=True)
            receipt = m.evaluate(
                episode, air_date, b.brief_path,
                {'inbox': lambda: (json.dumps(inbox).encode(), {'source': 'fixture'}),
                 'method': lambda: (json.dumps(methods).encode(), {'source': 'fixture'})},
                now, False, fetch_packet=lambda: packet, feed_state=b.feed,
            )
            self.assertEqual((receipt['status'], receipt['complete']), ('INCOMPLETE', False))
            self.assertEqual((receipt['dispatch']['eligible'], receipt['dispatch']['reason']), (False, 'BATCH_INCOMPLETE'))
            self.assertEqual(len(receipt['missing']), 1)

        with tempfile.TemporaryDirectory() as tmp:
            b, episode, air_date, inbox, methods, packet = self._setup(tmp, brief_withheld=True)
            receipt = m.evaluate(
                episode, air_date, b.brief_path,
                {'inbox': lambda: (json.dumps(inbox).encode(), {'source': 'fixture'}),
                 'method': lambda: (json.dumps(methods).encode(), {'source': 'fixture'})},
                now, False, fetch_packet=lambda: packet, feed_state=b.feed,
            )
            self.assertEqual((receipt['status'], receipt['complete']), ('INCOMPLETE', False))
            self.assertEqual(receipt['handoff']['status'], 'FEED_BRIEF_NOT_DELIVERED')


if __name__ == '__main__':
    unittest.main()
