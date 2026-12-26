"""JP-23 feed upload through the Drive API uploader, end to end against a loopback fake Drive.

Never contacts Google or reads the real OAuth file: HOME is a temp folder holding a fake
oauth.json whose token_uri is the fake server, and drive-cycle's API base is the fake server.
"""
import sys
sys.dont_write_bytecode = True
import os, tempfile
# Isolate HOME before any module is loaded: the Mac running this holds production credentials.
os.environ['HOME'] = tempfile.mkdtemp(prefix='jp23-test-home-')
import contextlib, datetime, hashlib, importlib.util, io, json, re, shutil, subprocess, threading, unittest
from pathlib import Path
from unittest.mock import patch

TOOLS = Path(__file__).resolve().parent
REPO = TOOLS.parents[1]


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


fake_drive = load('jp21_fake_drive', REPO / 'podcast/tests/test_drive_api_uploader.py')
route = load('jp23_route_harness', TOOLS / 'drive-agent-route.test.py')
m = load('jp23_drive_cycle', TOOLS / 'drive-cycle.py')
api = load('jp23_uploader', TOOLS / 'lib/drive_api_uploader.py')
INBOX, METHOD, PACKET = m.INBOX_FOLDER, m.METHOD_FOLDER, m.PACKET_ID
STATUS_ID = 'statusfileid000001'
FOLDER = fake_drive.FOLDER
sha = lambda raw: hashlib.sha256(raw).hexdigest()
POLLUTED_PACKET = b'{"episode":"ep71","air_date":"2026-11-11","slot":"wed","data_as_of":"2026-11-11","phase":"writing"}\n'


class FeedHandler(fake_drive.Handler):
    """JP-21 fake plus same-ID resumable media update (PATCH start, PUT bytes)."""
    def get_drive(self, path, query):
        if path == '/drive/v3/files/' + INBOX and getattr(self.fake, 'root_failures', 0):
            self.fake.root_failures -= 1
            return self.reply(503, {'error': {'status': 'UNAVAILABLE'}})
        return super().get_drive(path, query)

    def patch_drive(self, path, query):
        match = re.fullmatch(r'/upload/drive/v3/files/([A-Za-z0-9_-]+)', path)
        body = self.body()
        if not match or query.get('uploadType') != 'resumable':
            return self.reply(405, {})
        if match[1] not in self.fake.files:
            return self.reply(404, {'error': {'status': 'NOT_FOUND'}})
        if json.loads(body) != {}:
            return self.reply(400, {'error': {'status': 'METADATA_NOT_ALLOWED'}})
        session = f'update{len(self.fake.sessions)}'
        self.fake.sessions[session] = {'update': match[1]}
        location = f'http://127.0.0.1:{self.server.server_address[1]}/upload/drive/v3/files/{match[1]}?uploadType=resumable&upload_id={session}'
        return self.reply(200, b'', {'Location': location})

    def put_drive(self, path, query):
        session = self.fake.sessions.get(query.get('upload_id'))
        if not session or 'update' not in session:
            return super().put_drive(path, query)
        data = self.body()
        ident = session['update']
        if self.fake.drop_put:
            self.fake.files[ident]['data'] = data
            self.close_connection = True
            self.connection.shutdown(fake_drive.socket.SHUT_RDWR)
            return
        self.fake.files[ident]['data'] = data
        self.fake.updated.append(ident)
        return self.reply(200, self.fake.meta(ident))


class _FeedApiFixture:
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix='jp23-'))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.fake = fake_drive.FakeDrive()
        self.fake.updated = []
        self.fake.files.clear()
        self.fake.add('韭菜之聲-Claude製稿交換-inbox', None, FOLDER, ident=INBOX)
        self.fake.add('method', None, FOLDER, ident=METHOD)
        self.fake.add('session-packet.json', INBOX, 'application/json', POLLUTED_PACKET, ident=PACKET)
        self.fake.add('feed-status.json', INBOX, 'application/json', b'{"old":"status"}\n', ident=STATUS_ID)
        self.server = fake_drive.Server(('127.0.0.1', 0), FeedHandler)
        self.server.fake = self.fake
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.base = f'http://127.0.0.1:{self.server.server_address[1]}'
        self.home = self.tmp / 'home'
        secret = self.home / '.config/jcv/podcast-drive'
        secret.mkdir(parents=True)
        os.chmod(secret, 0o700)
        credentials = secret / 'oauth.json'
        credentials.write_text(json.dumps({'client_id': 'fake', 'client_secret': fake_drive.CLIENT_SECRET,
                                           'refresh_token': fake_drive.REFRESH, 'token_uri': self.base + '/token',
                                           'scope': fake_drive.DRIVE}))
        os.chmod(credentials, 0o600)
        env = patch.dict(os.environ, {'HOME': str(self.home)})
        env.start(); self.addCleanup(env.stop)
        base = patch.object(m, 'DRIVE_API_BASE', self.base)
        base.start(); self.addCleanup(base.stop)


class FeedApiTest(_FeedApiFixture, unittest.TestCase):

    # ---------- helpers ----------
    def prepare(self, episode='ep69', date='2026-11-04', slot='wed', method_change='editorial-method.md'):
        root = self.tmp / 'feed'
        route.source_tree(root, episode, date, slot)
        rc, pointer, _ = route.run_wait(root, episode, date, slot)
        self.assertEqual(rc, 0, pointer)
        manifest = Path(pointer['manifest'])
        run = root / 'controller-run'
        run.mkdir(exist_ok=True)
        ready = {**pointer, 'run': str(run), 'manifest_sha256': sha(manifest.read_bytes())}
        self.manifest = json.loads(manifest.read_bytes())
        self.method_ids = {}
        for index, row in enumerate(self.manifest['method_candidates']):
            raw = Path(row['local_path']).read_bytes()
            if row['file_name'] == method_change:
                raw = b'older remote rule\n'
            self.method_ids[row['file_name']] = self.fake.add(row['file_name'], METHOD, 'text/markdown', raw,
                                                              ident=f'methodfileid{index:06d}')
        self.root = root
        return ready

    def run_slot(self, ready, key='2026-11-04-wed', identity=None):
        return m.execute_once(self.root / 'state', key, identity or {'date': '2026-11-04', 'slot': 'wed'},
                              lambda: ready, m.api_upload)

    def names(self, parent):
        return sorted(row['name'] for row in self.fake.files.values() if parent in row['parents'])

    def patched_ids(self):
        return [path.rsplit('/', 1)[-1] for method, path, query in self.fake.log if method == 'PATCH']

    def puts(self):
        return [row for row in self.fake.log if row[0] == 'PUT']

    def assert_untouched_packet(self):
        self.assertEqual(self.fake.files[PACKET]['data'], POLLUTED_PACKET)

    # ---------- end-to-end ----------
    def mainline_tree(self, kind):
        root = self.tmp / 'source'
        route.source_tree(root, 'ep78', '2026-12-04', 'fri')
        (root / 'ep78/friday-release-route.json').write_text(json.dumps({
            'schema': 'friday-release-route/v1', 'route': 'app-owner-ruled', 'episode': 'ep78',
            'air_date': '2026-12-04', 'producer': 'post-close-trigger', 'adoption': 'R075/G15-2026-11-02',
            'declared_at': '2026-12-04T07:30:00Z', 'configuration_scope': 'route-fields/v1',
            'configuration_sha256': 'a'*64,
            'registry_identity': {'episode': 78, 'air_date': '2026-12-04', 'slot_type': 'fri'}}))
        if kind is None:
            return root, None
        if kind == 'MISSED_ISSUANCE':
            value = {'episode': 'ep78', 'status': kind, 'issuance_ref': None}
            source = root / 'ep78/research-mainline-shadow-settlement.json'
        else:
            call = {'kind': kind}
            if kind == 'STOCK':
                call.update(stock_id='0001', name='測試一號')
            value = {'episode': 'ep78', 'selection_date': '2026-12-04', 'status': 'FROZEN', 'calls': [call],
                     'source_refs': [{'path': 'ep78/other.json', 'sha256': sha(b'{}')}]}
            (root / 'ep78/other.json').write_bytes(b'{}')
            source = root / 'ep78/research-mainline-shadow-issuance.json'
        source.write_text(json.dumps(value, ensure_ascii=False, indent=2) + chr(10))
        return root, source

    def test_jp65_friday_app_session(self):
        for kind in ('STOCK', 'CASH', 'MISSED_ISSUANCE', None):
            with self.subTest(kind=kind), tempfile.TemporaryDirectory(dir=self.tmp) as tmp:
                with patch.object(self, 'tmp', Path(tmp)):
                    root, source = self.mainline_tree(kind)
                    rc, pointer, _ = route.run_wait(root, 'ep78', '2026-12-04', 'fri')
                    self.assertEqual(rc, 0, pointer)
                    manifest = json.loads(Path(pointer['manifest']).read_bytes())
                    note = Path(manifest['files'][-2]['local_path']).read_text()
                    self.assertEqual('- 研究主線名單：' in note, kind is None)
                    self.assertEqual('研究主線名單未發行' in str(manifest['gaps']), kind is None)
                    self.assertIn('START-HERE-EP78-mainline.md', note)
                    cards = json.loads(Path(manifest['card_materials']['local_path']).read_bytes())
                    for rows in (manifest['files'], cards['files']):
                        self.assertNotIn('ep78/other.json', [r['source'] for r in rows])
                        results = [r for r in rows if r['source'].startswith('ep78/research-mainline-shadow-')]
                        self.assertEqual(len(results), int(source is not None))
                        if source:
                            self.assertEqual(results[0]['source'], source.relative_to(root).as_posix())
                            self.assertEqual(results[0]['sha256'], sha(source.read_bytes()))
                            self.assertEqual(Path(results[0]['local_path']).read_bytes(), source.read_bytes())

    def supplement(self, root):
        now = datetime.datetime(2026, 12, 4, 17, 20, tzinfo=m.TAIPEI)
        with patch.object(m.formal_reader, 'source_context', return_value=({'kind': m.formal_reader.MAC_LOCAL}, root)), \
                patch.object(m.formal_reader, 'open_original', side_effect=lambda base, path, mac: path.open('rb')):
            return m.execute_mainline(now, self.tmp / 'state', self.tmp / 'runs')

    def test_scheduled_retry_keeps_frozen_feed_and_distinct_evidence(self):
        ready = self.prepare()
        now = datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI)
        self.fake.root_failures = 2  # both GETs in the first uploader process
        with patch.object(m, 'time', wraps=m.time) as timer:
            timer.sleep.return_value = None
            result = m.execute_slot(now, self.root / 'state', lambda *args: ready, m.api_upload)
        self.assertEqual(result['status'], 'DONE', result.get('reason'))
        timer.sleep.assert_called_once()
        run = Path(ready['run'])
        first = json.loads((run / 'drive-api-1/upload-receipt.json').read_bytes())
        self.assertEqual((first['write_state'], first['error']), ('NOT_WRITTEN', 'DRIVE_READ_FAILED'))
        self.assertEqual(Path(result['upload']['receipt']), run.resolve() / 'drive-api-2/upload-receipt.json')
        self.assertEqual(self.patched_ids().count(PACKET), 1)
        m.verify_upload_receipt(result['preparation'], result['upload'])

    def test_mainline_retry_preserves_plan_and_readback(self):
        root, source = self.mainline_tree('CASH')
        self.fake.root_failures = 2
        with patch.object(m, 'time', wraps=m.time) as timer:
            timer.sleep.return_value = None
            result = self.supplement(root)
        self.assertEqual(result['status'], 'DONE', result.get('reason'))
        timer.sleep.assert_called_once()
        self.assertEqual(len(self.puts()), 2)
        self.assertEqual(m.delivered_mainline(self.tmp/'state', '2026-12-04', 'ep78')['sha256'],
                         sha(source.read_bytes()))

    def test_jp65_supplement_independent_of_incomplete_first_feed(self):
        root, source = self.mainline_tree('STOCK')
        for status, stage in [('STOPPED', 'prepare'), ('UPLOAD_INTENT_UNKNOWN', 'upload')]:
            with self.subTest(status=status), tempfile.TemporaryDirectory(dir=self.tmp) as tmp:
                with patch.object(self, 'tmp', Path(tmp)):
                    first = self.tmp / 'state/2026-12-04-fri-1.json'
                    first.parent.mkdir()
                    original = json.dumps({'date': '2026-12-04', 'slot': 'fri', 'feed_number': 1,
                        'source_route': m.formal_reader.MAC_LOCAL, 'status': status, 'stage': stage}).encode()
                    first.write_bytes(original)
                    result = self.supplement(root)
                    self.assertEqual(result['status'], 'DONE', result.get('reason'))
                    self.assertEqual(first.read_bytes(), original)
                    self.assertEqual(m.delivered_mainline(first.parent, '2026-12-04', 'ep78')['sha256'],
                                     sha(source.read_bytes()))
                    with self.assertRaisesRegex(ValueError, 'REQUIRES_READBACK'):
                        m.first_feed(first.parent, '2026-12-04')
        self.assertEqual(len(self.puts()), 2)
        self.assertEqual(self.patched_ids(), [])

    def test_jp65_bad_decision_does_not_stop_other_originals(self):
        for kind in ('invalid', 'pending', 'drift'):
            with self.subTest(kind=kind), tempfile.TemporaryDirectory(dir=self.tmp) as tmp:
                with patch.object(self, 'tmp', Path(tmp)):
                    root, source = self.mainline_tree('STOCK')
                    relative = source.relative_to(root).as_posix()
                    if kind == 'pending':
                        journal = root / 'data/mainline-jobs/ep78/commit-journal.json'
                        journal.parent.mkdir(parents=True)
                        journal.write_text(json.dumps({'phase': 'WRITTEN'}))
                    elif kind == 'drift':
                        path = root / 'ep78/cowork/brief.research.json'
                        brief = json.loads(path.read_bytes())
                        brief['required_inputs'].append({'path': relative, 'sha256': '0'*64,
                                                         'bytes': source.stat().st_size})
                        path.write_text(json.dumps(brief))
                    else:
                        source.write_bytes(b'{')
                    rc, pointer, _ = route.run_wait(root, 'ep78', '2026-12-04', 'fri')
                    self.assertEqual(rc, 0, pointer)
                    manifest = json.loads(Path(pointer['manifest']).read_bytes())
                    sources = [row['source'] for row in manifest['files']]
                    self.assertIn('ep78/editorial-intake-sources/research/research-news.json', sources)
                    self.assertNotIn(relative, sources)
                    note = Path(manifest['files'][-2]['local_path']).read_text()
                    self.assertIn('- 研究主線名單：', note)
                    self.assertNotIn('ep78/research-mainline-shadow-settlement.json', note)

    def test_jp65_supplement_only_exact_mainline_and_note_once(self):
        root, source = self.mainline_tree('STOCK')
        self.fake.add('research.json', INBOX, 'application/json', b'first feed')
        old = {key: row['data'] for key, row in self.fake.files.items() if row['mimeType'] != FOLDER}
        result = self.supplement(root)
        self.assertEqual(result['status'], 'DONE', result)
        self.assertEqual(self.patched_ids(), [])
        self.assertEqual(len(self.puts()), 2)
        for key, raw in old.items():
            self.assertEqual(self.fake.files[key]['data'], raw)
        name = f'EP78-ep78__{source.stem}-{sha(source.read_bytes())[:16]}.json'
        ident, = self.fake.by_name(INBOX, name)
        self.assertEqual(self.fake.files[ident]['data'], source.read_bytes())
        note, = self.fake.by_name(INBOX, 'START-HERE-EP78-mainline.md')
        self.assertIn(sha(source.read_bytes()), self.fake.files[note]['data'].decode())
        self.assertEqual(self.supplement(root)['status'], 'ALREADY_DONE')
        self.assertEqual(len(self.puts()), 2)
        self.assertEqual(m.first_feed(self.tmp / 'state', '2026-12-04'), (None, None))
        self.assertEqual(m.delivered_mainline(self.tmp / 'state', '2026-12-04', 'ep78'),
                         {'source': source.relative_to(root).as_posix(), 'sha256': sha(source.read_bytes())})
        Path(result['upload']['readback_path']).write_bytes(b'{}')
        with self.assertRaisesRegex(ValueError, 'MAINLINE_READBACK_SHA_MISMATCH'):
            m.delivered_mainline(self.tmp / 'state', '2026-12-04', 'ep78')

    def test_jp65_supplement_missing_visible(self):
        root, _ = self.mainline_tree(None)
        result = self.supplement(root)
        self.assertEqual(result['status'], 'DONE', result)
        note, = self.fake.by_name(INBOX, 'START-HERE-EP78-mainline.md')
        self.assertIn('研究主線名單未發行', self.fake.files[note]['data'].decode())
        self.assertEqual(len(self.puts()), 1)
        self.assertEqual(self.patched_ids(), [])
        self.assertIsNone(m.delivered_mainline(self.tmp / 'state', '2026-12-04', 'ep78'))

    def test_jp65_supplement_reuses_same_bytes(self):
        root, source = self.mainline_tree('MISSED_ISSUANCE')
        name = f'EP78-ep78__{source.stem}-{sha(source.read_bytes())[:16]}.json'
        self.fake.add(name, INBOX, 'application/json', source.read_bytes())
        result = self.supplement(root)
        self.assertEqual(result['status'], 'DONE', result)
        self.assertEqual(len(self.puts()), 1)
        self.assertEqual(self.patched_ids(), [])
        note, = self.fake.by_name(INBOX, 'START-HERE-EP78-mainline.md')
        self.assertIn('這週沒有名單', self.fake.files[note]['data'].decode())

    def test_jp65_supplement_refuses_wrong_episode_or_date(self):
        root, source = self.mainline_tree('STOCK')
        original = json.loads(source.read_bytes())
        for bad in ({'episode': 'ep76'}, {'selection_date': '2026-11-27'}, {'status': 'DRAFT'}):
            with self.subTest(bad=bad), tempfile.TemporaryDirectory(dir=self.tmp) as tmp:
                source.write_text(json.dumps({**original, **bad}))
                with patch.object(self, 'tmp', Path(tmp)):
                    self.assertEqual(self.supplement(root)['status'], 'STOPPED')
                self.assertEqual(self.puts(), [])

    def test_jp65_pending_commit_is_not_an_issuance(self):
        root, source = self.mainline_tree('CASH')
        journal = root / 'data/mainline-jobs/ep78/commit-journal.json'
        journal.parent.mkdir(parents=True)
        commit = {'phase': 'COMMITTED', 'issuance_path': source.relative_to(root).as_posix(),
                  'issuance_sha256': sha(source.read_bytes())}
        request = {'air_date': '2026-12-04', 'slot': 'fri'}
        for fault in ({'phase': 'WRITTEN'}, {'issuance_sha256': 'a'*64}):
            journal.write_text(json.dumps({**commit, **fault}))
            snapshot = route.collect_local(root, request)
            self.assertNotIn(commit['issuance_path'], [r['path'] for r in snapshot['files']])
            self.assertIn('研究主線名單未發行', str(snapshot['card_gaps']))
        journal.write_text(json.dumps(commit))
        paths = [r['path'] for r in route.collect_local(root, request)['files']]
        self.assertIn(commit['issuance_path'], paths)
        self.assertNotIn(journal.relative_to(root).as_posix(), paths)

    def test_jp65_pending_publisher_retried_before_any_upload(self):
        root, source = self.mainline_tree('CASH')
        journal = root / 'data/mainline-jobs/ep78/commit-journal.json'
        journal.parent.mkdir(parents=True)
        journal.write_text('{"phase":"WRITTEN"}')

        class Clock(datetime.datetime):
            @classmethod
            def now(cls, tz):
                return cls(2026, 12, 4, 17, 21, tzinfo=m.TAIPEI).astimezone(tz)

        def commit(delay):
            self.assertEqual(self.puts(), [])
            journal.write_text(json.dumps({'phase': 'COMMITTED', 'issuance_path': 'ep78/' + source.name,
                                           'issuance_sha256': sha(source.read_bytes())}))

        with patch.object(m.datetime, 'datetime', Clock), patch.object(m, 'time', wraps=m.time) as timer:
            timer.sleep.side_effect = commit
            self.assertEqual(self.supplement(root)['status'], 'DONE')
            timer.sleep.assert_called_once_with(10)
        self.assertEqual(len(self.puts()), 2)

    def test_jp65_supplement_conflict_no_overwrite_or_retry(self):
        root, source = self.mainline_tree('CASH')
        name = f'EP78-ep78__{source.stem}-{sha(source.read_bytes())[:16]}.json'
        old = self.fake.add(name, INBOX, 'application/json', b'first feed')
        self.assertEqual(self.supplement(root)['status'], 'STOPPED')
        self.assertEqual(self.supplement(root)['status'], 'ALREADY_STOPPED')
        self.assertEqual(self.fake.files[old]['data'], b'first feed')
        self.assertEqual(self.puts(), [])
        self.assertEqual(self.patched_ids(), [])

    def test_new_files_then_status_and_packet_updated_in_place_and_ledger_done(self):
        ready = self.prepare()
        result = self.run_slot(ready)
        self.assertEqual(result['status'], 'DONE', result.get('reason'))
        upload = result['upload']
        self.assertEqual((upload['transport'], upload['model_attempts'], upload['packet_id']), ('drive-api/v1', [], PACKET))
        # Both publish-last pointer files now hold this run's bytes, in place (same IDs, no second copy).
        final = json.loads(Path(upload['final_manifest_path']).read_bytes())
        packet_row, status_row = final['files'][-1], next(r for r in final['files'] if r['file_name'] == 'feed-status.json')
        self.assertEqual(self.fake.files[PACKET]['data'], Path(packet_row['local_path']).read_bytes())
        self.assertEqual(json.loads(self.fake.files[PACKET]['data'])['episode'], 'ep69')
        self.assertEqual(self.fake.files[STATUS_ID]['data'], Path(status_row['local_path']).read_bytes())
        self.assertEqual(self.names(INBOX).count('session-packet.json'), 1)
        self.assertEqual(self.names(INBOX).count('feed-status.json'), 1)
        # Narrow update path: only the pointer files and the one planned method changed in place.
        self.assertEqual(sorted(set(self.patched_ids())), sorted({PACKET, STATUS_ID, self.method_ids['editorial-method.md']}))
        self.assertEqual(sorted(self.fake.updated), sorted([PACKET, STATUS_ID, self.method_ids['editorial-method.md']]))
        self.assertEqual(self.patched_ids()[-1], PACKET)  # packet last
        # Every original was created once with its exact bytes; no version names anywhere.
        for row in final['files'][:-1]:
            ids = self.fake.by_name(INBOX, row['file_name'])
            self.assertEqual(len(ids), 1, row['file_name'])
            self.assertEqual(self.fake.files[ids[0]]['data'], Path(row['local_path']).read_bytes())
            self.assertEqual(self.fake.files[ids[0]]['mimeType'], row['mime_type'])
        self.assertFalse(any('-sha256-' in row['name'] for row in self.fake.files.values()))
        note = Path(final['files'][[r['source'] for r in final['files']].index('generated routing note')]['local_path'])
        self.assertEqual(note.name, 'START-HERE-final.md')
        self.assertIn('週評缺件：', note.read_text())
        # Card tree lives only under the inbox; its folders are recorded and read back.
        self.assertEqual({f['folder_path'] for f in upload['card_material_folders']}, set(m.card_material_rows(final)[1]))
        self.assertIn('card-materials/ep69/originals', {f['folder_path'] for f in upload['card_material_folders']})
        # Ledger state keeps the existing fields and passes the offline replay used by first_feed/recovery.
        state = json.loads((self.root / 'state/2026-11-04-wed.json').read_bytes())
        self.assertEqual(state['status'], 'DONE')
        for key in ('episode', 'source_manifest_sha256', 'final_manifest_path', 'final_manifest_sha256', 'packet_id',
                    'packet_raw_sha256', 'verified_files', 'verified_methods', 'external_mutations', 'method_gaps'):
            self.assertIn(key, state['upload'])
        self.assertEqual(m.verify_upload_receipt(state['preparation'], state['upload'])['status'], 'DONE')
        readback = json.loads(Path(upload['readback_path']).read_bytes())
        self.assertEqual(len(readback['files']), len(json.loads(Path(upload['api_manifest_path']).read_bytes())['files']))
        # A second tick never re-uploads.
        puts = len(self.puts())
        self.assertEqual(self.run_slot(ready)['status'], 'ALREADY_DONE')
        self.assertEqual(len(self.puts()), puts)

    def test_same_sha_originals_card_tree_and_packet_are_reused_without_upload(self):
        ready = self.prepare()
        manifest = self.manifest
        reused = [row for row in manifest['files'] if row['source'] not in {'generated routing note'}]
        for row in reused:
            if row['file_name'] == 'session-packet.json':
                self.fake.files[PACKET]['data'] = Path(row['local_path']).read_bytes()
            else:
                self.fake.add(row['file_name'], INBOX, row['mime_type'], Path(row['local_path']).read_bytes())
        card_rows = m.card_material_rows(manifest)[0]
        self.assertTrue(card_rows)
        for row in card_rows:
            parent = INBOX
            for part in row['folder_path'].split('/'):
                existing = self.fake.by_name(parent, part)
                parent = existing[0] if existing else self.fake.add(part, parent, FOLDER)
            self.fake.add(row['file_name'], parent, row['mime_type'], Path(row['local_path']).read_bytes())
        folders_before = len([r for r in self.fake.files.values() if r['mimeType'] == FOLDER])
        result = self.run_slot(ready)
        self.assertEqual(result['status'], 'DONE', result.get('reason'))
        upload = result['upload']
        by_local = {row['local_path']: row for row in upload['verified_files']}
        for row in reused:
            self.assertEqual(by_local[row['local_path']]['operation'], 'REUSED', row['file_name'])
        self.assertEqual(upload['verified_files'][-1]['operation'], 'REUSED')  # packet already EP69: no write
        self.assertTrue(all(row['operation'] == 'REUSED' for row in upload['verified_card_materials']))
        self.assertEqual(self.fake.calls('POST', '/drive/v3/files'), [])  # no folder created
        self.assertEqual(len([r for r in self.fake.files.values() if r['mimeType'] == FOLDER]), folders_before)
        # Only the routing note is new; status and the changed method are same-ID updates.
        self.assertEqual(len(self.fake.calls('POST', '/upload')), 1)
        self.assertEqual(sorted(self.fake.updated), sorted([STATUS_ID, self.method_ids['editorial-method.md']]))
        self.assertEqual(upload['external_mutations'], 3)
        for row in reused + card_rows:
            parent_names = self.fake.by_name(INBOX, row['file_name']) if 'folder_path' not in row else None
            if parent_names is not None:
                self.assertEqual(len(parent_names), 1)

    def test_same_name_other_bytes_never_gets_a_version_name_and_stops_not_written(self):
        ready = self.prepare()
        first = self.manifest['files'][0]
        self.fake.add(first['file_name'], INBOX, first['mime_type'], b'other bytes under the same name')
        result = self.run_slot(ready)
        self.assertEqual(result['status'], 'RETRYABLE')
        upload = result['upload']
        self.assertEqual((upload['reason'], upload['api_exit_code'], upload['error'], upload['external_mutations']),
                         ('DRIVE_API_NOT_WRITTEN', 2, 'SAME_NAME_DIFFERENT_BYTES', 0))
        self.assertTrue(m.retryable_no_upload(upload))
        self.assertEqual((self.puts(), self.patched_ids()), ([], []))
        self.assert_untouched_packet()
        self.assertFalse(any('-sha256-' in row['name'] for row in self.fake.files.values()))
        plan = m.failure_notice_plan('2026-11-04-wed', json.loads((self.root / 'state/2026-11-04-wed.json').read_bytes()))
        self.assertEqual((plan['feed_write_outcome'], plan['reason']), ('PROVED_NONE', 'DRIVE_API_NOT_WRITTEN'))
        self.assertEqual(self.run_slot(ready)['status'], 'RETRYABLE')  # same key is not re-run
        self.assertEqual(self.puts(), [])

    def test_exit2_on_friday_first_feed_allows_existing_late_first_rule(self):
        state = {'status': 'RETRYABLE', 'date': '2026-12-04', 'slot': 'fri', 'feed_number': 1, 'stage': 'upload',
                 'source_route': 'mac-local/v1', 'preparation': {'episode': 'ep78'},
                 'upload': {'status': 'RETRYABLE', 'transport': 'drive-api/v1', 'reason': 'DRIVE_API_NOT_WRITTEN',
                            'pre_execution': True, 'write_state': 'NOT_WRITTEN', 'api_exit_code': 2,
                            'external_mutations': 0}}
        root = self.tmp / 'fri'; root.mkdir()
        (root / '2026-12-04-fri-1.json').write_text(json.dumps(state))
        self.assertEqual(m.first_feed(root, '2026-12-04'), ('ep78', None))
        for bad in ({'api_exit_code': 3}, {'write_state': 'CONFIRMED_PARTIAL'}, {'external_mutations': 1}):
            (root / '2026-12-04-fri-1.json').write_text(json.dumps({**state, 'upload': {**state['upload'], **bad}}))
            with self.assertRaisesRegex(ValueError, 'FIRST_FEED_UPLOAD_UNKNOWN'):
                m.first_feed(root, '2026-12-04')

    def test_exit3_partial_write_stops_for_readback_and_never_resends(self):
        ready = self.prepare()
        card = m.card_material_rows(self.manifest)[0][0]
        real = m.run_api_uploader
        def conflict_after_inbox(manifest, receipt, log):
            # A same-name card file with other bytes appears after the inbox originals were created.
            plan = json.loads(Path(manifest).read_bytes())
            parent = INBOX
            for part in card['folder_path'].split('/'):
                existing = self.fake.by_name(parent, part)
                parent = existing[0] if existing else self.fake.add(part, parent, FOLDER)
            self.fake.add(card['file_name'], parent, card['mime_type'], b'conflicting card bytes')
            return real(manifest, receipt, log)
        with patch.object(m, 'run_api_uploader', side_effect=conflict_after_inbox):
            result = self.run_slot(ready)
        self.assertEqual(result['status'], 'STOPPED')
        upload = result['upload']
        self.assertEqual((upload['api_exit_code'], upload['write_state'], upload['error'], upload['reason']),
                         (3, 'CONFIRMED_PARTIAL', 'SAME_NAME_DIFFERENT_BYTES', 'DRIVE_API_RESULT_UNKNOWN_READBACK_REQUIRED'))
        self.assertFalse(m.retryable_no_upload(upload))
        self.assert_untouched_packet()
        plan = m.failure_notice_plan('2026-11-04-wed', json.loads((self.root / 'state/2026-11-04-wed.json').read_bytes()))
        self.assertEqual((plan['feed_write_outcome'], plan['feed_readback_required']), ('UNKNOWN', True))
        puts = len(self.puts())
        self.assertEqual(self.run_slot(ready)['status'], 'ALREADY_STOPPED')
        self.assertEqual(len(self.puts()), puts)

    def test_disconnect_is_unknown_exit3_and_packet_not_reached(self):
        ready = self.prepare()
        self.fake.drop_put = True
        result = self.run_slot(ready)
        upload = result['upload']
        self.assertEqual((result['status'], upload['api_exit_code'], upload['write_state'], upload['error']),
                         ('STOPPED', 3, 'UNKNOWN', 'UPLOAD_RESULT_UNKNOWN'))
        self.assertEqual(len(self.puts()), 1)
        self.assert_untouched_packet()

    def test_done_receipt_alone_is_not_done_when_independent_readback_sha_differs(self):
        ready = self.prepare()
        real = m.run_api_uploader
        def tamper_after_done(manifest, receipt, log):
            code = real(manifest, receipt, log)
            self.assertEqual(code, 0)
            plan = json.loads(Path(manifest).read_bytes())
            target = self.fake.by_name(INBOX, plan['files'][0]['relative_path'])[0]
            self.fake.files[target]['data'] = self.fake.files[target]['data'][:-1] + b'X'  # same size, other SHA
            return code
        with patch.object(m, 'run_api_uploader', side_effect=tamper_after_done):
            result = self.run_slot(ready)
        self.assertEqual(result['status'], 'STOPPED')
        self.assertTrue(result['upload']['reason'].startswith('DRIVE_API_DONE_NOT_PROVEN: READBACK_SHA_MISMATCH'),
                        result['upload']['reason'])
        self.assertEqual(json.loads(Path(result['upload']['receipt']).read_bytes())['status'], 'DONE')
        self.assertFalse((Path(ready['run']) / 'drive-api-1/drive-api-readback.json').exists())

    def test_done_receipt_with_wrong_parent_or_extra_same_name_is_not_done(self):
        for fault in ('parent', 'duplicate'):
            with self.subTest(fault=fault):
                self.setUp()
                ready = self.prepare()
                real = m.run_api_uploader
                def fault_after_done(manifest, receipt, log):
                    code = real(manifest, receipt, log)
                    name = json.loads(Path(manifest).read_bytes())['files'][1]['relative_path']
                    ident = self.fake.by_name(INBOX, name)[0]
                    if fault == 'parent':
                        self.fake.files[ident]['parents'] = [METHOD]
                    else:
                        self.fake.add(name, INBOX, self.fake.files[ident]['mimeType'], self.fake.files[ident]['data'])
                    return code
                with patch.object(m, 'run_api_uploader', side_effect=fault_after_done):
                    result = self.run_slot(ready)
                self.assertEqual(result['status'], 'STOPPED')
                self.assertRegex(result['upload']['reason'],
                                 'READBACK_PARENT_OR_NAME_MISMATCH' if fault == 'parent' else 'READBACK_DUPLICATE_OR_MISSING_NAME')

    def test_offline_replay_rejects_tampered_evidence(self):
        ready = self.prepare()
        result = self.run_slot(ready)
        self.assertEqual(result['status'], 'DONE', result.get('reason'))
        prepared, delivered = result['preparation'], result['upload']
        self.assertEqual(m.verify_upload_receipt(prepared, delivered)['status'], 'DONE')
        cases = {
            'API_READBACK_SHA_MISMATCH': lambda d: Path(d['readback_path']).write_text('{}'),
            'API_RECEIPT_SHA_MISMATCH': lambda d: Path(d['receipt']).write_text('{}'),
            'API_DELIVERED_NOT_FROM_RECEIPT': lambda d: d['verified_files'][0].update(drive_id='otheridxxxxxx'),
            'UPLOAD_TRANSPORT_UNKNOWN': lambda d: d.update(transport='other'),
        }
        for code, change in cases.items():
            with self.subTest(code=code):
                copy = json.loads(json.dumps(delivered))
                saved = {p: Path(copy[p]).read_bytes() for p in ('readback_path', 'receipt')}
                try:
                    change(copy)
                    with self.assertRaisesRegex(ValueError, code):
                        m.verify_upload_receipt(prepared, copy)
                finally:
                    for p, raw in saved.items():
                        Path(copy[p]).write_bytes(raw)

    def test_credentials_missing_is_proved_not_written(self):
        ready = self.prepare()
        # Method gate already read with the file; remove it right before the uploader starts.
        real = m.run_api_uploader
        def without_credentials(manifest, receipt, log):
            (self.home / '.config/jcv/podcast-drive/oauth.json').unlink()
            return real(manifest, receipt, log)
        with patch.object(m, 'run_api_uploader', side_effect=without_credentials):
            result = self.run_slot(ready)
        self.assertEqual((result['status'], result['upload']['error']), ('RETRYABLE', 'CREDENTIALS_UNREADABLE'))
        self.assertEqual(self.puts(), [])


class ProjectionTest(unittest.TestCase):
    """The feed->uploader conversion is never looser than the feed's existing rules."""
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix='jp23-proj-'))
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def final(self, feed_number=1):
        packet = self.tmp / 'session-packet.json'
        packet.write_text(json.dumps({'episode': 'ep79', 'air_date': '2026-12-09', 'slot': 'wed',
                                      'data_as_of': '2026-12-09', 'phase': 'writing'}))
        rows = []
        for name, source, op, mime in (('EP79-a-0011223344556677.json', 'ep79/a.json', 'upload_or_reuse_exact', 'application/json'),
                                       ('START-HERE-EP79.md', 'generated routing note',
                                        'update_or_create_unique' if feed_number == 1 else 'upload_or_reuse_exact', 'text/markdown'),
                                       ('feed-status.json', 'generated feed status', 'update_or_create_unique', 'application/json')):
            path = self.tmp / name; path.write_bytes(name.encode())
            rows.append({'local_path': str(path), 'folder_id': INBOX, 'file_name': name, 'mime_type': mime,
                         'bytes': len(name.encode()), 'sha256': sha(name.encode()), 'source': source,
                         'operation': op, 'file_id': None, 'publish_last': False})
        rows.append({'local_path': str(packet), 'folder_id': INBOX, 'file_name': 'session-packet.json',
                     'mime_type': 'application/json', 'bytes': packet.stat().st_size, 'sha256': sha(packet.read_bytes()),
                     'source': 'registry', 'operation': 'update', 'file_id': PACKET, 'publish_last': True})
        method = self.tmp / 'editorial-method.md'; method.write_bytes(b'rule\n')
        value = {'episode': 'ep79', 'feed_number': feed_number, 'files': rows, 'method_candidates': [
            {'local_path': str(method), 'folder_id': METHOD, 'file_name': 'editorial-method.md', 'mime_type': 'text/markdown',
             'bytes': 5, 'sha256': sha(b'rule\n'), 'operation': 'update_existing_id_only_if_raw_sha_differs'}]}
        if feed_number == 2:
            value['previous_feed_packet_sha256'] = 'a' * 64
        return value

    def ready(self, operation='update'):
        return {'episode': 'ep79', 'method_plan': {'methods': [{'file_name': 'editorial-method.md', 'file_id': 'methodid0000001',
                'folder_id': METHOD, 'operation': operation, 'before_sha256': 'b' * 64, 'sha256': sha(b'rule\n')}],
                'method_gaps': []}}

    def test_feed_one_and_two_operations(self):
        plan = m.api_upload_manifest(self.ready(), self.final(1), self.tmp / 'attempt')
        self.assertEqual([(r['relative_path'], r['operation'], r.get('file_id'), r['publish_last']) for r in plan['files']], [
            ('EP79-a-0011223344556677.json', 'create_or_reuse_exact', None, False),
            ('START-HERE-EP79.md', 'update_or_create_unique', None, False),
            ('feed-status.json', 'update_or_create_unique', None, False),
            ('editorial-method.md', 'update_existing_id', 'methodid0000001', False),
            ('session-packet.json', 'update_existing_id', PACKET, True)])
        self.assertEqual(plan['files'][3]['expected_before_sha256'], 'b' * 64)
        self.assertNotIn('expected_before_sha256', plan['files'][-1])
        self.assertEqual((plan['allowed_root'], plan['extra_roots']), (INBOX, [METHOD]))
        two = m.api_upload_manifest(self.ready('reuse'), self.final(2), self.tmp / 'attempt')
        self.assertEqual([r['operation'] for r in two['files']], ['create_or_reuse_exact', 'create_or_reuse_exact',
                         'update_or_create_unique', 'existing_id_exact', 'update_existing_id'])
        self.assertEqual(two['files'][-1]['expected_before_sha256'], 'a' * 64)
        with self.assertRaisesRegex(ValueError, 'SECOND_FEED_IMMUTABLE_SOURCE_UPDATE'):
            m.api_upload_manifest(self.ready('update'), self.final(2), self.tmp / 'attempt')

    def test_unknown_operations_ids_and_destinations_are_refused(self):
        changes = {
            'API_OPERATION_UNSUPPORTED': lambda f: f['files'][0].update(operation='update_or_create_unique'),
            'API_ORIGINAL_ROW_INVALID': lambda f: f['files'][0].update(file_id='someidxxxxxxxx'),
            'API_PACKET_ROW_INVALID': lambda f: f['files'][-1].update(file_id='otherpacketidxx'),
            'API_MIME_MISMATCH': lambda f: f['files'][0].update(mime_type='text/plain'),
            'DRIVE_FOLDER_OUTSIDE_SCOPE': lambda f: f['files'][0].update(folder_id='1VU0wOKFfaPaPNpw1IZ3250recfAehnoV'),
        }
        for code, change in changes.items():
            with self.subTest(code=code):
                final = self.final(1); change(final)
                with self.assertRaisesRegex(ValueError, code):
                    m.api_upload_manifest(self.ready(), final, self.tmp / 'attempt')
        with self.assertRaisesRegex(ValueError, 'METHOD_PREFLIGHT_REQUIRED'):
            m.api_upload_manifest({'episode': 'ep79'}, self.final(1), self.tmp / 'attempt')


class UploaderOperationModeTest(fake_drive.UploaderTest):
    """Uploader-level proof of the feed operations (same harness as JP-21, plus PATCH update)."""
    def setUp(self):
        super().setUp()
        self.server.RequestHandlerClass = FeedHandler
        self.fake.updated = []

    def op_manifest(self, rows, **top):
        self.runs += 1
        batch = self.tmp / f'op{self.runs}'; batch.mkdir()
        files = []
        for relative, raw, operation, extra in rows:
            path = batch / ('local-' + relative.replace('/', '_'))
            path.write_bytes(raw)
            files.append({'relative_path': relative, 'local_path': str(path), 'bytes': len(raw), 'sha256': sha(raw),
                          'mime': api.op_mime_for(relative), 'operation': operation, 'publish_last': False, **extra})
        files[-1]['publish_last'] = top.pop('last', True)
        receipt = batch / 'receipt.json'
        manifest = batch / 'manifest.json'
        manifest.write_text(json.dumps({'allowed_root': fake_drive.ROOT_ID, 'files': files, 'receipt': str(receipt),
                                        'before_dir': str(batch / 'before'), **top}))
        return manifest, receipt

    def test_update_touches_only_the_pinned_id_and_saves_before_raw(self):
        packet = self.fake.add('session-packet.json', fake_drive.ROOT_ID, 'application/json', b'{"episode":"ep71"}')
        other = self.fake.add('EP71-x.json', fake_drive.ROOT_ID, 'application/json', b'{"x":1}')
        manifest, receipt = self.op_manifest([('EP79-new.json', b'{"n":1}', 'create_or_reuse_exact', {}),
                                              ('session-packet.json', b'{"episode":"ep79"}', 'update_existing_id', {'file_id': packet})])
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual(code, 0, value)
        self.assertEqual([r['operation'] for r in value['files']], ['CREATED', 'UPDATED'])
        self.assertEqual(value['files'][1]['before_sha256'], sha(b'{"episode":"ep71"}'))
        self.assertEqual(self.fake.files[packet]['data'], b'{"episode":"ep79"}')
        self.assertEqual(self.fake.files[other]['data'], b'{"x":1}')
        self.assertEqual(self.fake.updated, [packet])
        self.assertEqual([p.rsplit('/', 1)[-1] for meth, p, q in self.fake.log if meth == 'PATCH'], [packet])
        self.assertEqual(self.fake.calls('DELETE'), [])
        self.assertEqual((manifest.parent / 'before' / sha(b'{"episode":"ep71"}')).read_bytes(), b'{"episode":"ep71"}')

    def test_exact_modes_stop_instead_of_versioning_or_updating(self):
        self.fake.add('a.json', fake_drive.ROOT_ID, 'application/json', b'old')
        manifest, receipt = self.op_manifest([('a.json', b'{"new":1}', 'create_or_reuse_exact', {})])
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual((code, value['write_state'], value['error']), (2, 'NOT_WRITTEN', 'SAME_NAME_DIFFERENT_BYTES'))
        method = self.fake.add('rule.md', fake_drive.ROOT_ID, 'text/markdown', b'old rule')
        manifest, receipt = self.op_manifest([('rule.md', b'new rule', 'existing_id_exact', {'file_id': method})])
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual((code, value['error']), (2, 'SAME_NAME_DIFFERENT_BYTES'))
        self.assertEqual(self.fake.calls('PUT') + self.fake.calls('PATCH'), [])
        self.assertFalse(any('-sha256-' in row['name'] for row in self.fake.files.values()))

    def test_pinned_id_must_be_the_unique_same_name_file_and_before_sha_must_match(self):
        packet = self.fake.add('session-packet.json', fake_drive.ROOT_ID, 'application/json', b'{"episode":"ep78"}')
        manifest, receipt = self.op_manifest([('session-packet.json', b'{"episode":"ep79"}', 'update_existing_id',
                                               {'file_id': 'notthepacketid00'})])
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual((code, value['error']), (2, 'EXISTING_ID_NOT_UNIQUE_SAME_NAME'))
        manifest, receipt = self.op_manifest([('session-packet.json', b'{"episode":"ep79"}', 'update_existing_id',
                                               {'file_id': packet, 'expected_before_sha256': 'c' * 64})])
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual((code, value['error']), (2, 'BEFORE_SHA_MISMATCH'))
        self.fake.add('session-packet.json', fake_drive.ROOT_ID, 'application/json', b'{}')
        manifest, receipt = self.op_manifest([('session-packet.json', b'{"episode":"ep79"}', 'update_existing_id',
                                               {'file_id': packet})])
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual((code, value['error']), (2, 'FILE_NAME_AMBIGUOUS'))
        self.assertEqual(self.fake.calls('PUT') + self.fake.calls('PATCH'), [])

    def test_update_disconnect_is_unknown_exit3(self):
        packet = self.fake.add('session-packet.json', fake_drive.ROOT_ID, 'application/json', b'{"episode":"ep78"}')
        self.fake.drop_put = True
        manifest, receipt = self.op_manifest([('session-packet.json', b'{"episode":"ep79"}', 'update_existing_id', {'file_id': packet})])
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual((code, value['write_state'], value['error']), (3, 'UNKNOWN', 'UPDATE_RESULT_UNKNOWN'))
        self.assertEqual(value['unknown_write']['kind'], 'file_update')

    def test_manifest_shape_rules(self):
        cases = [
            ('MANIFEST_OPERATION_INVALID', [('a.json', b'{}', 'overwrite', {})], {}),
            ('MANIFEST_PUBLISH_LAST_INVALID', [('a.json', b'{}', 'create_or_reuse_exact', {'publish_last': True}),
                                               ('b.json', b'{}', 'create_or_reuse_exact', {})], {}),
            ('MANIFEST_FILE_ID_INVALID', [('a.json', b'{}', 'update_existing_id', {})], {}),
            ('MANIFEST_FILE_ID_UNEXPECTED', [('a.json', b'{}', 'create_or_reuse_exact', {'file_id': 'abcdefghijkl'})], {}),
            ('MANIFEST_ROOT_NOT_ALLOWED', [('a.json', b'{}', 'create_or_reuse_exact', {'root': 'someotherrootid'})], {}),
            ('MANIFEST_MIME_MISMATCH', [('a.md', b'x', 'create_or_reuse_exact', {'mime': 'text/plain'})], {}),
        ]
        for code, rows, top in cases:
            with self.subTest(code=code):
                manifest, receipt = self.op_manifest(rows, **top)
                if code == 'MANIFEST_PUBLISH_LAST_INVALID':
                    value = json.loads(manifest.read_text()); value['files'][-1]['publish_last'] = False
                    manifest.write_text(json.dumps(value))
                exit_code, value, _ = self.run_cli(manifest, receipt)
                self.assertEqual((exit_code, value['write_state'], value['error']), (2, 'NOT_WRITTEN', code))
        self.assertEqual(self.fake.log, [])

    def test_extra_root_for_methods_is_checked_and_receipt_lists_folders(self):
        method_root = self.fake.add('method', None, FOLDER, ident='methodrootfolder01')
        rule = self.fake.add('rule.md', method_root, 'text/markdown', b'old rule')
        manifest, receipt = self.op_manifest([
            ('card-materials/ep79/originals/x.json', b'{}', 'create_or_reuse_exact', {}),
            ('rule.md', b'new rule', 'update_existing_id', {'file_id': rule, 'root': method_root}),
            ('session-packet.json', b'{}', 'update_or_create_unique', {})], extra_roots=[method_root])
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual(code, 0, value)
        self.assertEqual([f['relative_path'] for f in value['folders']],
                         ['card-materials', 'card-materials/ep79', 'card-materials/ep79/originals'])
        self.assertEqual(value['files'][1]['root'], method_root)
        self.assertEqual(self.fake.files[rule]['data'], b'new rule')

    # The JP-21 cases are inherited unchanged; they keep proving the mirror (version-name) mode.


class ReleaseTest(unittest.TestCase):
    def test_release_contains_the_uploader_covered_by_sha256sums(self):
        installer = load('jp23_installer', REPO / 'deploy/install-drive-feed.py')
        self.assertIn('podcast/tools/lib/drive_api_uploader.py', installer.FILES)
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp); repo = base / 'checkout'; repo.mkdir()
            for rel in installer.FILES:
                p = repo / rel; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes((REPO / rel).read_bytes())
            git = lambda *a: subprocess.check_output(['git', '-C', str(repo), *a], stderr=subprocess.DEVNULL, text=True).strip()
            git('init')
            objects = subprocess.check_output(['git', '-C', str(REPO), 'rev-parse', '--path-format=absolute', '--git-path', 'objects'], text=True).strip()
            (repo / '.git/objects/info/alternates').write_text(objects + '\n')
            git('add', '.'); git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'fixture')
            release = git('rev-parse', 'HEAD')
            result = installer.materialize(repo, release, base / 'releases', base / 'units')
            self.assertEqual(result['status'], 'PREPARED_ONLY')
            pinned = base / 'releases' / release
            uploader = pinned / 'podcast/tools/lib/drive_api_uploader.py'
            self.assertEqual(uploader.read_bytes(), (REPO / 'podcast/tools/lib/drive_api_uploader.py').read_bytes())
            sums = dict(reversed(line.split('  ', 1)) for line in (pinned / 'SHA256SUMS').read_text().splitlines())
            self.assertEqual(sums['podcast/tools/lib/drive_api_uploader.py'], sha(uploader.read_bytes()))
            for rel, digest in sums.items():
                self.assertEqual(sha((pinned / rel).read_bytes()), digest, rel)
            # The released drive-cycle resolves the uploader inside the release, and it runs isolated.
            cycle = load('jp23_released_cycle', pinned / 'podcast/tools/drive-cycle.py')
            self.assertEqual(cycle.UPLOADER, uploader)
            run = subprocess.run([sys.executable, '-I', str(uploader), 'upload', '--help'], capture_output=True, text=True)
            self.assertEqual(run.returncode, 0, run.stderr)


class SupplementApiUploadTest(_FeedApiFixture, unittest.TestCase):
    """JP-82: supplement uploads via api_upload with REUSED identical packet and readback verification."""

    def test_jp82_supplement_api_upload_reuses_packet_and_passes_readback(self):
        episode, date, slot = 'ep69', '2026-11-04', 'wed'
        root = self.tmp / 'supp-api'
        root.mkdir()
        pkt_raw = (json.dumps({'episode': episode, 'air_date': date, 'slot': slot, 'data_as_of': date, 'phase': 'writing'}) + '\n').encode()
        self.fake.files[PACKET]['data'] = pkt_raw
        pkt_sha = sha(pkt_raw)
        rev_raw = b'{"v":2}\n'
        new_raw = b'{"code":"9991"}\n'
        note_raw = b'# EP69 supplement\n'
        def make_row(name, raw, mime, source, op, *, file_id=None, last=False):
            p = root / name
            p.write_bytes(raw)
            return {'local_path': str(p), 'folder_id': INBOX, 'file_name': name, 'mime_type': mime,
                    'bytes': len(raw), 'sha256': sha(raw), 'source': source, 'operation': op,
                    'file_id': file_id, 'publish_last': last}
        rows = [
            make_row(f'EP69-data__industry-map-series-state-{sha(rev_raw)[:16]}.json', rev_raw, 'application/json',
                     'data/industry-map-series-state.json', 'upload_or_reuse_exact'),
            make_row(f'EP69-new-{sha(new_raw)[:16]}.json', new_raw, 'application/json',
                     'ep69/new.json', 'upload_or_reuse_exact'),
            make_row('START-HERE-EP69-supplement.md', note_raw, 'text/markdown',
                     'generated routing note', 'upload_or_reuse_exact'),
            make_row('session-packet.json', pkt_raw, 'application/json',
                     'registry + verified source period', 'update', file_id=PACKET, last=True),
        ]
        manifest = {'schema': 'drive-agent-upload/v1', 'episode': episode, 'feed_number': 'supplement',
                    'previous_feed_packet_sha256': pkt_sha, 'dryrun': False, 'ready': True, 'status': 'READY',
                    'core_ready': True, 'gaps': [], 'method_candidates': [], 'method_gaps': [], 'files': rows}
        mp = root / 'upload-manifest.json'
        mp.write_text(json.dumps(manifest))
        ready = {'status': 'READY', 'episode': episode, 'feed_number': 'supplement',
                 'manifest': str(mp), 'manifest_sha256': sha(mp.read_bytes()), 'run': str(root), 'gaps': []}
        ready = m.preflight_upload(ready)
        delivered = m.api_upload(ready)
        self.assertEqual(delivered['status'], 'DONE', delivered)
        self.assertEqual(delivered['packet_raw_sha256'], pkt_sha)
        receipt = json.loads(Path(delivered['receipt']).read_text())
        pkt_row = receipt['files'][-1]
        self.assertEqual((pkt_row['requested_operation'], pkt_row['operation'], pkt_row['before_sha256']),
                         ('existing_id_exact', 'REUSED', pkt_sha))
        self.assertNotIn(PACKET, self.fake.updated)
        # Packet drift on Drive before supplement stops before upload.
        root2 = self.tmp / 'supp-drift'
        root2.mkdir()
        self.fake.files[PACKET]['data'] = b'{"drifted":true}\n'
        with self.assertRaisesRegex(ValueError, 'SECOND_FEED_CURRENT_PACKET_CHANGED'):
            m.preflight_upload({**ready, 'run': str(root2)})


if __name__ == '__main__':
    unittest.main()
