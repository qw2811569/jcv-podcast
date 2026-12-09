"""JP-24: drive-receive reads Drive through the Drive API (GET only), never Codex, by default.

Every Drive endpoint here is a local fake Drive v3 server on http://127.0.0.1:<random port>;
the credential file is a fake one under a temporary HOME. Run it with
`env -i HOME=<tmp> TMPDIR=<tmp> DRIVE_API_BASE=http://127.0.0.1:9 PATH=...` so a stray default
can only reach a dead loopback port, never Google.
"""
import sys
sys.dont_write_bytecode = True
import contextlib, copy, datetime as dt, hashlib, http.server, importlib.util, io, json, os, re
import shutil, tempfile, threading, unittest, urllib.parse
from pathlib import Path
from unittest.mock import patch

TOOLS = Path(__file__).resolve().parent
REPO = TOOLS.parents[1]
FOLDER = 'application/vnd.google-apps.folder'
DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive'
CLIENT_SECRET = 'fake-client-secret-DO-NOT-PRINT'
REFRESH = 'fake-refresh-token-DO-NOT-PRINT'
SECRET_MARK = 'DO-NOT-PRINT'


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    value = importlib.util.module_from_spec(spec); spec.loader.exec_module(value); return value


reader_mod = load('jp24_drive_api_reader', TOOLS / 'lib/drive-api-reader.py')
helpers = load('jp24_discover_helpers', TOOLS / 'discover-drive-deliveries.test.py')
discover_mod = helpers.m
tick_tests = load('jp24_tick_tests', TOOLS / 'drive-receive-tick.test.py')


class FakeApi:
    """Drive v3 state built from the Apps-shaped FakeDrive used by discover's own tests."""
    def __init__(self, apps):
        self.files = {}
        self.log, self.issued = [], []
        self.page_size, self.incomplete = 1000, False
        self.add(discover_mod.OUTBOX_ID, 'outbox', None, FOLDER)
        for ident, meta in apps.meta.items():
            self.add(ident, meta['title'], meta['parent_ids'][0], meta['mime_type'], apps.blobs.get(ident),
                     meta.get('modified_time'))

    def add(self, ident, name, parent, mime, data=None, modified=None):
        self.files[ident] = {'id': ident, 'name': name, 'mimeType': mime, 'parents': [parent] if parent else [],
                             'data': data, 'modifiedTime': modified or '2026-12-04T12:28:43.648Z',
                             'createdTime': '2026-12-04T12:28:40.000Z', 'trashed': False}

    def meta(self, ident):
        row = self.files[ident]
        value = {key: row[key] for key in ('id', 'name', 'mimeType', 'parents', 'trashed', 'createdTime', 'modifiedTime')}
        if row['mimeType'] != FOLDER: value['size'] = str(len(row['data'] or b''))
        return value

    def calls(self, method=None):
        return [row for row in self.log if method is None or row[0] == method]


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args): pass

    def reply(self, status, body=b'', content='application/json'):
        if isinstance(body, (dict, list)): body = json.dumps(body).encode()
        self.send_response(status)
        self.send_header('Content-Type', content); self.send_header('Content-Length', str(len(body)))
        self.end_headers(); self.wfile.write(body)

    def route(self, method):
        fake = self.server.fake
        parsed = urllib.parse.urlsplit(self.path)
        query = {k: v[0] for k, v in urllib.parse.parse_qs(parsed.query).items()}
        fake.log.append((method, parsed.path, query))
        if parsed.path == '/token' and method == 'POST':
            form = dict(urllib.parse.parse_qsl(self.rfile.read(int(self.headers.get('Content-Length') or 0)).decode()))
            if form.get('client_secret') != CLIENT_SECRET or form.get('refresh_token') != REFRESH:
                return self.reply(400, {'error': 'invalid_grant'})
            token = f'fake-access-{len(fake.issued)}-{SECRET_MARK}'
            fake.issued.append(token)
            return self.reply(200, {'access_token': token, 'expires_in': 3599, 'scope': DRIVE_SCOPE})
        if self.headers.get('Authorization') not in ['Bearer ' + t for t in fake.issued]:
            return self.reply(401, {'error': {'status': 'UNAUTHENTICATED'}})
        if method != 'GET':
            return self.reply(405, {'error': {'status': 'METHOD_NOT_ALLOWED'}})
        if parsed.path == '/drive/v3/files':
            parent = re.match(r"'([^']+)' in parents and trashed = false", query.get('q', ''))[1]
            rows = sorted(i for i, r in fake.files.items() if parent in r['parents'] and not r['trashed'])
            size = min(int(query.get('pageSize', 100)), fake.page_size)
            start = int(query.get('pageToken', 0))
            page = {'files': [fake.meta(i) for i in rows[start:start + size]]}
            if start + size < len(rows): page['nextPageToken'] = str(start + size)
            if fake.incomplete: page['incompleteSearch'] = True
            return self.reply(200, page)
        ident = parsed.path.rsplit('/', 1)[-1]
        if ident not in fake.files: return self.reply(404, {'error': {'status': 'NOT_FOUND'}})
        if query.get('alt') == 'media': return self.reply(200, fake.files[ident]['data'] or b'', 'application/octet-stream')
        return self.reply(200, fake.meta(ident))

    def do_GET(self): self.route('GET')
    def do_POST(self): self.route('POST')
    def do_PUT(self): self.route('PUT')
    def do_PATCH(self): self.route('PATCH')
    def do_DELETE(self): self.route('DELETE')


class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True
    def handle_error(self, request, client_address): pass


def apps_fixture():
    """EP67 originals: complete r3, partial r4 (no candidate-review), card round r12."""
    apps = helpers.FakeDrive(); apps.revision(3); apps.revision(4, missing=['candidate-review.md'])
    helpers.DiscoverTest.card_fixture(None, apps, 12)
    for meta in apps.meta.values(): meta['modified_time'] = '2026-12-04T12:28:43.648Z'
    lookup = apps.metadata
    def metadata(ident):
        # Like NativeDrive.tool: a provider error is ValueError('DRIVE_TOOL_ERROR'), not the fake's KeyError.
        if ident not in apps.meta: raise ValueError('DRIVE_TOOL_ERROR')
        return lookup(ident)
    apps.metadata = metadata
    return apps


class ReaderTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix='jp24-'))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.apps = apps_fixture()
        self.fake = FakeApi(self.apps)
        self.server = Server(('127.0.0.1', 0), Handler); self.server.fake = self.fake
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close); self.addCleanup(self.server.shutdown)
        self.base = f'http://127.0.0.1:{self.server.server_address[1]}'
        self.home = self.tmp / 'home'
        secret_dir = self.home / '.config/jcv/podcast-drive'; secret_dir.mkdir(parents=True); os.chmod(secret_dir, 0o700)
        self.credentials = secret_dir / 'oauth.json'
        self.credentials.write_text(json.dumps({'client_id': 'fake.apps', 'client_secret': CLIENT_SECRET,
                                                'refresh_token': REFRESH, 'token_uri': self.base + '/token',
                                                'scope': DRIVE_SCOPE}))
        os.chmod(self.credentials, 0o600)

    def env(self, **extra):
        return {'HOME': str(self.home), 'DRIVE_API_BASE': self.base, **extra}

    @contextlib.contextmanager
    def process_env(self, **extra):
        # The default factories read os.environ (HOME for ~/.config/jcv/..., DRIVE_API_BASE).
        with patch.dict(os.environ, self.env(**extra), clear=False):
            if 'PODCAST_DRIVE_READER' not in extra: os.environ.pop('PODCAST_DRIVE_READER', None)
            yield

    def reader(self):
        with self.process_env():
            return reader_mod.open_reader()

    def assertOnlyReads(self):
        methods = {(m, p if m != 'GET' else '*') for m, p, _ in self.fake.log}
        self.assertTrue(methods <= {('GET', '*'), ('POST', '/token')}, methods)

    def assertNoSecrets(self, text):
        self.assertNotIn(SECRET_MARK, text)
        for value in (CLIENT_SECRET, REFRESH, *self.fake.issued): self.assertNotIn(value, text)

    def normalised(self, root, value):
        """Receipt/state content with run-specific values removed (paths, timestamps, provider rows)."""
        text = json.dumps(value, ensure_ascii=False, sort_keys=True).replace(str(root), '<ROOT>')
        value = json.loads(text)
        def walk(node):
            if isinstance(node, dict):
                for key in ('at', 'completeness', 'listing_completeness'): node.pop(key, None)
                if 'files' in node and 'folder_id' in node and 'fully_paginated' in node:
                    node['files'] = sorted(r['id'] for r in node['files'])
                if isinstance(node.get('listing'), list):
                    node['listing'] = sorted(json.dumps(r, sort_keys=True) for r in node['listing'])
                for child in node.values(): walk(child)
            elif isinstance(node, list):
                for child in node: walk(child)
        walk(value)
        return value

    # 1. Same discovery result and receipts as the Apps adapter, from the same Drive content.
    def test_discover_through_drive_api_matches_the_apps_adapter_result_and_receipts(self):
        apps_root, api_root = self.tmp / 'apps', self.tmp / 'api'
        apps_result = discover_mod.discover('ep67', apps_root / 'out', apps_root / 'state', self.apps)
        drive = self.reader()
        api_result = discover_mod.discover('ep67', api_root / 'out', api_root / 'state', drive)
        self.assertEqual(api_result['selected_revision'], 3)
        self.assertEqual(api_result['selection_reason'], 'OLDER_COMPLETE_NEWER_INCOMPLETE')
        self.assertEqual(api_result['latest_seen_revision'], 4)
        self.assertEqual(self.normalised(api_root, api_result), self.normalised(apps_root, apps_result))
        apps_files = sorted(p.relative_to(apps_root) for p in apps_root.rglob('*') if p.is_file())
        api_files = sorted(p.relative_to(api_root) for p in api_root.rglob('*') if p.is_file())
        self.assertEqual(api_files, apps_files)
        for rel in api_files:
            if rel.suffix == '.json' or rel.name == 'warnings.md':
                if rel.name.endswith('.lock'): continue
                if rel.suffix == '.json':
                    self.assertEqual(self.normalised(api_root, json.loads((api_root / rel).read_text())),
                                     self.normalised(apps_root, json.loads((apps_root / rel).read_text())), str(rel))
                else:
                    self.assertEqual((api_root / rel).read_bytes(), (apps_root / rel).read_bytes(), str(rel))
            else:
                self.assertEqual((api_root / rel).read_bytes(), (apps_root / rel).read_bytes(), str(rel))
        receipt = json.loads((api_root / 'out/ep67/r3/receipt.json').read_text())
        self.assertTrue(receipt['complete'])
        self.assertEqual(receipt['revision_listing']['completeness'], 'declared_complete')
        for row in receipt['files']:
            self.assertEqual(sorted(row), ['bytes', 'driveId', 'drive_name', 'mime', 'modifiedTime', 'name', 'parent_ids', 'path', 'sha256'])
            self.assertEqual(row['sha256'], helpers.FIXTURE[row['name']]['sha256'])
            self.assertEqual(row['modifiedTime'], '2026-12-04T12:28:43.648Z')
        self.assertOnlyReads()

    # 2. Listing follows every page token and refuses an incomplete search.
    def test_listing_follows_every_page_and_refuses_incomplete_search(self):
        self.fake.page_size = 1
        drive = self.reader()
        listing = drive.listing('rev-3')
        self.assertEqual(sorted(r['title'] for r in listing['files']),
                         sorted([*helpers.FIXTURE, 'delivery.json']))
        self.assertIsNone(listing['next_page_token'])
        self.assertGreaterEqual(len([c for c in self.fake.calls('GET') if c[1] == '/drive/v3/files']), 4)
        result = discover_mod.discover('ep67', self.tmp / 'out', self.tmp / 'state', drive)
        self.assertEqual(result['selected_revision'], 3)
        self.fake.incomplete = True
        with self.assertRaisesRegex(ValueError, '^LIST_INCOMPLETE$'): drive.listing('rev-3')
        with self.assertRaisesRegex(ValueError, '^CURSOR_UNSUPPORTED$'): drive.listing('rev-3', page_token='1')
        with self.assertRaisesRegex(ValueError, '^INVALID_FOLDER_ID$'): drive.listing("x' or '1")

    # 3. Read-only below the uploader: no write helper and no non-GET request can leave.
    def test_writes_are_refused_before_any_request(self):
        drive = self.reader()
        before = len(self.fake.log)
        with self.assertRaisesRegex(ValueError, '^DRIVE_API_READ_ONLY$'): drive.drive.create_folder('x', 'rev-3')
        with self.assertRaisesRegex(ValueError, '^DRIVE_API_READ_ONLY$'): drive.drive.upload('x', 'rev-3', 'text/plain', b'x')
        with self.assertRaisesRegex(ValueError, '^DRIVE_API_READ_ONLY$'): drive.drive.update('rev-3', 'text/plain', b'x')
        for method in ('POST', 'PUT', 'PATCH', 'DELETE'):
            with self.assertRaises(drive.api.Stop) as caught:
                drive.http.request(method, self.base + '/drive/v3/files', {}, b'{}')
            self.assertEqual(caught.exception.code, 'DRIVE_API_READ_ONLY')
        with self.assertRaises(drive.api.Stop):
            drive.http.request('POST', self.base + '/token-elsewhere', {}, b'')
        self.assertEqual(len(self.fake.log), before)
        drive.metadata('rev-3')
        self.assertOnlyReads()

    # 4. Originals only: Google-native documents, missing or wrong sizes and >4 MiB are refused.
    def test_raw_refuses_native_documents_size_mismatch_and_oversize(self):
        drive = self.reader()
        meta = drive.metadata(helpers.FIXTURE['broadcast-script.md']['id'] + '_3')
        self.assertEqual(drive.raw(meta), helpers.RAW['broadcast-script.md'])
        with self.assertRaisesRegex(ValueError, '^NATIVE_DOCUMENT_IS_NOT_ORIGINAL$'):
            drive.raw({**meta, 'mime_type': 'application/vnd.google-apps.document'})
        with self.assertRaisesRegex(ValueError, '^RAW_SIZE_MISMATCH_OR_LIMIT$'): drive.raw({**meta, 'size': '1'})
        downloads = len([c for c in self.fake.log if c[2].get('alt') == 'media'])
        with self.assertRaisesRegex(ValueError, '^RAW_SIZE_MISMATCH_OR_LIMIT$'): drive.raw({**meta, 'size': str(5 * 1024 * 1024)})
        with self.assertRaisesRegex(ValueError, '^RAW_SIZE_MISMATCH_OR_LIMIT$'): drive.raw({k: v for k, v in meta.items() if k != 'size'})
        self.assertEqual(len([c for c in self.fake.log if c[2].get('alt') == 'media']), downloads)
        with self.assertRaisesRegex(ValueError, '^INVALID_FILE_ID$'): drive.raw({**meta, 'id': '../x'})

    # 5. Default is the Drive API; codex_apps only when named; unknown names stop.
    def test_default_reader_is_drive_api_and_codex_apps_is_only_an_explicit_fallback(self):
        self.assertEqual(reader_mod.reader_name({}), 'drive-api')
        self.assertEqual(reader_mod.reader_name({'PODCAST_DRIVE_READER': ''}), 'drive-api')
        self.assertEqual(reader_mod.reader_name({'PODCAST_DRIVE_READER': 'codex-apps'}), 'codex-apps')
        self.assertEqual(reader_mod.reader_name({'PODCAST_DRIVE_READER': 'codex-apps'}, 'drive-api'), 'drive-api')
        with self.assertRaisesRegex(ValueError, '^DRIVE_READER_UNKNOWN$'): reader_mod.reader_name({'PODCAST_DRIVE_READER': 'codex'})
        self.assertIsInstance(self.reader(), reader_mod.DriveApiReader)
        opened = []
        class Native:
            def __init__(self): opened.append('native')
        with patch.object(reader_mod, 'load', lambda name, path: type('M', (), {'NativeDrive': Native})):
            self.assertIsInstance(reader_mod.open_reader({'PODCAST_DRIVE_READER': 'codex-apps'}), Native)
        self.assertEqual(opened, ['native'])
        source = (TOOLS / 'run-drive-receive-tick.py').read_text()
        self.assertIn("lib/drive-api-reader.py').open_reader", source)
        self.assertNotIn("drive-native-adapter.py').NativeDrive", source)
        self.assertNotIn("drive-native-adapter.py').NativeDrive", (TOOLS / 'discover-drive-deliveries.py').read_text())

    # 6. Credentials stay with the uploader's checks; failures stop with a program code, no secret, no request.
    def test_credential_and_endpoint_failures_stop_before_any_request(self):
        empty = self.tmp / 'empty-home'; empty.mkdir()
        with patch.dict(os.environ, {'HOME': str(empty), 'DRIVE_API_BASE': self.base}):
            with self.assertRaisesRegex(ValueError, '^CREDENTIALS_UNREADABLE$'): reader_mod.open_reader()
        os.chmod(self.credentials, 0o644)
        with self.process_env():
            with self.assertRaisesRegex(ValueError, '^CREDENTIALS_MODE_NOT_0600$'): reader_mod.open_reader()
        os.chmod(self.credentials, 0o600)
        with self.process_env(DRIVE_API_BASE='https://example.com'):
            with self.assertRaisesRegex(ValueError, '^ENDPOINT_NOT_ALLOWED$'): reader_mod.open_reader()
        self.assertEqual(self.fake.log, [])
        self.credentials.write_text(json.dumps({'client_id': 'fake.apps', 'client_secret': 'wrong-' + SECRET_MARK,
                                                'refresh_token': REFRESH, 'token_uri': self.base + '/token', 'scope': DRIVE_SCOPE}))
        os.chmod(self.credentials, 0o600)
        drive = self.reader()
        with self.assertRaises(ValueError) as caught: drive.listing(discover_mod.OUTBOX_ID)
        self.assertEqual(str(caught.exception), 'TOKEN_REFRESH_REJECTED')
        self.assertNoSecrets(repr(caught.exception))

    # 7. The real tick with its default factory: delivered through the Drive API, no Codex.
    def test_tick_default_factory_reads_through_drive_api_and_delivers(self):
        case = tick_tests.TickTests('test_tick_retries_unacked_selection_even_when_discover_dedupes')
        root = self.tmp / 'tick'; root.mkdir()
        m, c, _ = case.fixture(root)
        calls = []
        def deliver(argv):
            calls.append(argv); return {'status': 'DELIVERED'}
        at = dt.datetime.fromisoformat('2026-10-30T06:00:00+00:00')
        with self.process_env(), patch.object(m, 'ROOT', REPO):
            result = m.run_tick(c, root / 'contract.json', now=at, deliver=deliver)
        self.assertEqual(result['status'], 'DELIVERED')
        self.assertEqual(result['selected_revision'], 3)
        self.assertEqual([r['revision'] for r in result['deliveries']], [3, 4])
        self.assertEqual(len(calls), 2)
        self.assertEqual(json.loads((root / 'state/ep67.json').read_text())['selected_revision'], 3)
        self.assertOnlyReads()
        self.assertNoSecrets(json.dumps(result))

    # 8. A tick that cannot read the credential stops at drive_open with the program code, exit 2.
    def test_tick_main_reports_credential_stop_with_stage_and_code(self):
        case = tick_tests.TickTests('test_tick_retries_unacked_selection_even_when_discover_dedupes')
        root = self.tmp / 'tick'; root.mkdir()
        m, c, _ = case.fixture(root)
        trace = {}
        empty = self.tmp / 'empty-home'; empty.mkdir()
        at = dt.datetime.fromisoformat('2026-10-30T06:00:00+00:00')
        with patch.dict(os.environ, {'HOME': str(empty), 'DRIVE_API_BASE': self.base}), patch.object(m, 'ROOT', REPO):
            with self.assertRaises(ValueError) as caught:
                m.run_tick(c, root / 'contract.json', now=at, deliver=lambda argv: self.fail('no delivery'), trace=trace)
        self.assertEqual(trace['stage'], 'drive_open')
        self.assertEqual(m.stop_reason(caught.exception), 'CREDENTIALS_UNREADABLE')
        self.assertEqual(m.failure_detail(caught.exception, trace),
                         {'stage': 'drive_open', 'error': 'ValueError: CREDENTIALS_UNREADABLE'})
        self.assertEqual(self.fake.log, [])

    # 9. The discover CLI uses the Drive API by default and prints the same JSON shape.
    def test_discover_cli_defaults_to_drive_api(self):
        out = io.StringIO()
        with self.process_env(), contextlib.redirect_stdout(out):
            code = discover_mod.main(['--episode', 'ep67', '--output-root', str(self.tmp / 'out'),
                                      '--state-root', str(self.tmp / 'state')])
        self.assertEqual(code, 0, out.getvalue())
        value = json.loads(out.getvalue())
        self.assertEqual(value['selected_revision'], 3)
        self.assertEqual(value['cards']['revisions'][0]['revision'], 12)
        self.assertTrue(value['cards']['revisions'][0]['complete'])
        self.assertOnlyReads()
        self.assertNoSecrets(out.getvalue())


if __name__ == '__main__':
    unittest.main()
