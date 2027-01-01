"""JP-21 Drive API uploader against a local fake Drive v3 server (standard library only).

Never contacts Google: every endpoint is http://127.0.0.1:<random port>.
"""
import sys
sys.dont_write_bytecode = True
import argparse, hashlib, http.server, importlib.util, io, json, os, plistlib, re, shutil, socket, subprocess, tempfile, threading
import unittest, urllib.parse, urllib.request
from contextlib import ExitStack
from unittest.mock import patch
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
UPLOADER = REPO / 'podcast/tools/lib/drive_api_uploader.py'
ROOT_ID = '1VyvBe_EbxINykSCosZ7PgX8FB5_FJgyE'
FOLDER = 'application/vnd.google-apps.folder'
DRIVE = 'https://www.googleapis.com/auth/drive'
CLIENT_SECRET = 'fake-client-secret-DO-NOT-PRINT'
REFRESH = 'fake-refresh-token-DO-NOT-PRINT'
RECEIPT_ROW_KEYS = ['relative_path', 'file_id', 'parent_id', 'bytes', 'sha256', 'readback_sha256', 'operation', 'mime_type']


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


class FakeDrive:
    def __init__(self):
        self.files, self.log, self.sessions = {}, [], {}
        self.counter, self.token_calls, self.issued = 0, 0, []
        self.page_size, self.incomplete, self.drop_put, self.reject_put = 1000, False, False, None
        self.corrupt_uploaded, self.scope = False, DRIVE
        self.add(ROOT_ID, None, FOLDER, ident=ROOT_ID)

    def new_id(self):
        self.counter += 1
        return f'fakeid{self.counter:06d}xx'

    def add(self, name, parent, mime, data=None, ident=None):
        ident = ident or self.new_id()
        self.files[ident] = {'id': ident, 'name': name, 'mimeType': mime, 'parents': [parent] if parent else [],
                             'data': data, 'uploaded': False}
        return ident

    def meta(self, ident):
        row = self.files[ident]
        value = {'id': ident, 'name': row['name'], 'mimeType': row['mimeType'], 'parents': row['parents'], 'trashed': False}
        if row['mimeType'] != FOLDER:
            value['size'] = str(len(row['data']))
        return value

    def by_name(self, parent, name):
        return [ident for ident, row in self.files.items() if parent in row['parents'] and row['name'] == name]

    def calls(self, method, prefix=''):
        return [row for row in self.log if row[0] == method and row[1].startswith(prefix)]


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    @property
    def fake(self):
        return self.server.fake

    def reply(self, status, body=b'', headers=None, content='application/json'):
        if isinstance(body, (dict, list)):
            body = json.dumps(body).encode()
        self.send_response(status)
        self.send_header('Content-Type', content)
        self.send_header('Content-Length', str(len(body)))
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def body(self):
        return self.rfile.read(int(self.headers.get('Content-Length') or 0))

    def route(self, method):
        parsed = urllib.parse.urlsplit(self.path)
        query = {key: values[0] for key, values in urllib.parse.parse_qs(parsed.query).items()}
        self.fake.log.append((method, parsed.path, query))
        if parsed.path == '/token':
            return self.token(dict(urllib.parse.parse_qsl(self.body().decode())))
        if self.headers.get('Authorization') not in ['Bearer ' + token for token in self.fake.issued]:
            return self.reply(401, {'error': {'status': 'UNAUTHENTICATED'}})
        handler = getattr(self, method.lower() + '_drive', None)
        if handler is None:
            return self.reply(405, {'error': {'status': 'METHOD_NOT_ALLOWED'}})
        return handler(parsed.path, query)

    def token(self, form):
        self.fake.token_calls += 1
        if form.get('client_secret') != CLIENT_SECRET:
            return self.reply(401, {'error': 'invalid_client'})
        if form.get('grant_type') == 'refresh_token' and form.get('refresh_token') == REFRESH:
            token = f'fake-access-{len(self.fake.issued)}-DO-NOT-PRINT'
            self.fake.issued.append(token)
            return self.reply(200, {'access_token': token, 'expires_in': 3599, 'scope': self.fake.scope,
                                    'token_type': 'Bearer'})
        if form.get('grant_type') == 'authorization_code' and form.get('code') == 'good-code' \
                and form.get('code_verifier') and form.get('redirect_uri', '').startswith('http://127.0.0.1:'):
            return self.reply(200, {'access_token': 'fake-access-x', 'refresh_token': 'fake-new-refresh-DO-NOT-PRINT',
                                    'expires_in': 3599, 'scope': DRIVE, 'token_type': 'Bearer'})
        return self.reply(400, {'error': 'invalid_grant'})

    def get_drive(self, path, query):
        if path == '/drive/v3/files':
            parent = re.match(r"'([^']+)' in parents", query.get('q', ''))[1]
            rows = sorted((ident for ident, row in self.fake.files.items() if parent in row['parents']))
            size = min(int(query.get('pageSize', 100)), self.fake.page_size)
            start = int(query.get('pageToken', 0))
            page = {'files': [self.fake.meta(ident) for ident in rows[start:start + size]]}
            if start + size < len(rows):
                page['nextPageToken'] = str(start + size)
            if self.fake.incomplete:
                page['incompleteSearch'] = True
            return self.reply(200, page)
        ident = path.rsplit('/', 1)[-1]
        if ident not in self.fake.files:
            return self.reply(404, {'error': {'status': 'NOT_FOUND'}})
        if query.get('alt') == 'media':
            row = self.fake.files[ident]
            data = row['data']
            if self.fake.corrupt_uploaded and row['uploaded']:
                data = data + b'corrupt'
            return self.reply(200, data, content=row['mimeType'])
        return self.reply(200, self.fake.meta(ident))

    def post_drive(self, path, query):
        body = self.body()
        if path == '/drive/v3/files':
            value = json.loads(body)
            ident = self.fake.add(value['name'], value['parents'][0], value['mimeType'])
            return self.reply(200, self.fake.meta(ident))
        if path == '/upload/drive/v3/files' and query.get('uploadType') == 'resumable':
            session = f'session{len(self.fake.sessions)}'
            self.fake.sessions[session] = json.loads(body)
            location = f'http://127.0.0.1:{self.server.server_address[1]}/upload/drive/v3/files?uploadType=resumable&upload_id={session}'
            return self.reply(200, b'', {'Location': location})
        return self.reply(405, {})

    def put_drive(self, path, query):
        data = self.body()
        metadata = self.fake.sessions.get(query.get('upload_id'))
        if metadata is None:
            return self.reply(404, {'error': {'status': 'NOT_FOUND'}})
        if self.fake.reject_put:
            return self.reply(self.fake.reject_put, {'error': {'status': 'PERMISSION_DENIED'}})
        ident = self.fake.add(metadata['name'], metadata['parents'][0], metadata['mimeType'], data)
        self.fake.files[ident]['uploaded'] = True
        if self.fake.drop_put:
            # Server committed the file, then the connection dropped before any response.
            self.close_connection = True
            self.connection.shutdown(socket.SHUT_RDWR)
            return
        return self.reply(200, self.fake.meta(ident))

    def do_GET(self): self.route('GET')
    def do_POST(self): self.route('POST')
    def do_PUT(self): self.route('PUT')
    def do_PATCH(self): self.route('PATCH')
    def do_DELETE(self): self.route('DELETE')


class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        pass


class UploaderTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.mirror = load('blocked_data_mirror_for_jp21', REPO / 'podcast/tools/blocked-data-mirror.py')

    def setUp(self):
        self.fake = FakeDrive()
        self.server = Server(('127.0.0.1', 0), Handler)
        self.server.fake = self.fake
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.base = f'http://127.0.0.1:{self.server.server_address[1]}'
        self.tmp = Path(tempfile.mkdtemp(prefix='jp21-'))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        # HA spec: default ~/.config/jcv/podcast-drive/oauth.json, file 0600, folder 0700.
        self.home = self.tmp / 'home'
        secret_dir = self.home / '.config/jcv/podcast-drive'
        secret_dir.mkdir(parents=True)
        os.chmod(secret_dir, 0o700)
        self.credentials = secret_dir / 'oauth.json'
        self.write_credentials()
        self.runs = 0

    def write_credentials(self, **change):
        record = {'client_id': 'fake-client.apps', 'client_secret': CLIENT_SECRET, 'refresh_token': REFRESH,
                  'token_uri': self.base + '/token', 'scope': DRIVE, **change}
        if self.credentials.exists():
            os.chmod(self.credentials, 0o600)
        self.credentials.write_text(json.dumps(record))
        os.chmod(self.credentials, 0o600)

    def manifest(self, files):
        self.runs += 1
        batch = self.tmp / f'batch{self.runs}'
        cache = self.tmp / 'data-cache'
        rows = []
        for relative, raw in files.items():
            path = cache / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(raw)
            rows.append({'relative_path': relative, 'local_path': str(path), 'bytes': len(raw), 'sha256': sha(raw),
                         'mime': self.mirror.mime_for(relative), 'valid_original': True})
        batch.mkdir()
        receipt = batch / 'upload-receipt.json'
        manifest = batch / 'manifest.json'
        manifest.write_text(json.dumps({'allowed_root': ROOT_ID, 'files': rows, 'receipt': str(receipt)}))
        return manifest, receipt, rows

    def run_cli(self, manifest, receipt, *extra, credentials=None):
        command = [sys.executable, str(UPLOADER), 'upload', '--manifest', str(manifest), '--receipt', str(receipt),
                   '--api-base', self.base, '--backoff', '0', '--read-retries', '1', '--timeout', '10', *extra]
        if credentials is not None:  # otherwise the default path under HOME
            command += ['--credentials', str(credentials)]
        env = {**os.environ, 'HOME': str(self.home)}
        result = subprocess.run(command, capture_output=True, text=True, timeout=60, env=env)
        value = json.loads(receipt.read_text()) if receipt.exists() else None
        self.assertNoSecrets(result.stdout + result.stderr + (receipt.read_text() if receipt.exists() else ''))
        return result.returncode, value, result

    def assertNoSecrets(self, text):
        for secret in [CLIENT_SECRET, REFRESH, *self.fake.issued]:
            self.assertNotIn(secret, text)
        self.assertNotIn('DO-NOT-PRINT', text)

    def assertNoMutationVerbs(self):
        self.assertEqual(self.fake.calls('PATCH') + self.fake.calls('DELETE'), [])

    # 1. new files
    def test_new_files_are_created_with_explicit_mime_and_mirror_receipt(self):
        files = {'twse/2026-12-08/T86-20261208.json': b'{"a":1}\n',
                 'mops/2026-12-08/3711-E001.pdf': b'%PDF-1.4 fake\n',
                 'twse/2026-12-08/notes.md': b'# note\n'}
        manifest, receipt, rows = self.manifest(files)
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual(code, 0)
        self.assertEqual(list(value), ['status', 'files'])
        self.assertEqual(value['status'], 'DONE')
        self.assertEqual([row['relative_path'] for row in value['files']], list(files))
        for row, source in zip(value['files'], rows):
            self.assertEqual(list(row), RECEIPT_ROW_KEYS)
            self.assertEqual(row['operation'], 'CREATED')
            stored = self.fake.files[row['file_id']]
            self.assertEqual(stored['data'], files[row['relative_path']])
            self.assertEqual(stored['mimeType'], source['mime'])
            self.assertEqual(stored['parents'], [row['parent_id']])
            self.assertEqual(row['readback_sha256'], source['sha256'])
        self.assertEqual([self.fake.files[r['file_id']]['mimeType'] for r in value['files']],
                         ['application/json', 'application/pdf', 'text/plain'])
        twse = self.fake.by_name(ROOT_ID, 'twse')
        self.assertEqual(len(twse), 1)
        self.assertEqual(len(self.fake.by_name(twse[0], '2026-12-08')), 1)
        # The mirror's own receipt check accepts it as-is.
        self.assertTrue(self.mirror.validate_upload(value, rows))
        self.assertNoMutationVerbs()

    # 2. reuse same SHA
    def test_same_name_same_sha_reuses_existing_id_without_upload(self):
        raw = b'{"same":true}\n'
        folder = self.fake.add('twse', ROOT_ID, FOLDER)
        existing = self.fake.add('a.json', folder, 'application/json', raw)
        manifest, receipt, rows = self.manifest({'twse/a.json': raw})
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual(code, 0)
        self.assertEqual(value['files'][0]['file_id'], existing)
        self.assertEqual(value['files'][0]['operation'], 'REUSED')
        self.assertEqual(self.fake.calls('POST', '/upload') + self.fake.calls('PUT'), [])
        self.assertEqual(self.fake.calls('POST', '/drive'), [])
        self.assertTrue(self.mirror.validate_upload(value, rows))

    # 3. same name, other SHA -> version file; rerun reuses the version file
    def test_same_name_other_sha_opens_sha_version_then_reuses_it(self):
        folder = self.fake.add('twse', ROOT_ID, FOLDER)
        original = self.fake.add('T86.meta.json', folder, 'application/json', b'old bytes')
        raw = b'{"new":1}\n'
        manifest, receipt, rows = self.manifest({'twse/T86.meta.json': raw})
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual(code, 0)
        row = value['files'][0]
        self.assertEqual(row['operation'], 'CREATED')
        self.assertEqual(self.fake.files[row['file_id']]['name'], f'T86.meta-sha256-{sha(raw)}.json')
        self.assertEqual(self.fake.files[original]['data'], b'old bytes')  # never overwritten
        self.assertTrue(self.mirror.validate_upload(value, rows))
        manifest2, receipt2, rows2 = self.manifest({'twse/T86.meta.json': raw})
        uploads = len(self.fake.calls('PUT'))
        code, value2, _ = self.run_cli(manifest2, receipt2)
        self.assertEqual(code, 0)
        self.assertEqual(value2['files'][0]['file_id'], row['file_id'])
        self.assertEqual(value2['files'][0]['operation'], 'REUSED')
        self.assertEqual(len(self.fake.calls('PUT')), uploads)
        self.assertEqual(len(self.fake.by_name(folder, 'T86.meta.json')), 1)
        self.assertNoMutationVerbs()

    def test_version_name_holding_other_bytes_stops_not_written(self):
        raw = b'{"new":1}\n'
        folder = self.fake.add('twse', ROOT_ID, FOLDER)
        self.fake.add('a.json', folder, 'application/json', b'old')
        self.fake.add(f'a-sha256-{sha(raw)}.json', folder, 'application/json', b'tampered')
        manifest, receipt, _ = self.manifest({'twse/a.json': raw})
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual(code, 2)
        self.assertEqual((value['status'], value['write_state'], value['error']),
                         ('STOPPED', 'NOT_WRITTEN', 'VERSION_NAME_HOLDS_OTHER_BYTES'))
        self.assertEqual(self.fake.calls('PUT'), [])

    # 4. paginated listing
    def test_listing_follows_page_tokens_to_find_existing_folder_and_file(self):
        self.fake.page_size = 2
        for index in range(7):
            self.fake.add(f'decoy{index}', ROOT_ID, FOLDER)
        folder = self.fake.add('twse', ROOT_ID, FOLDER)  # sorts last: page 4 of 4
        raw = b'{"paged":1}\n'
        for index in range(5):
            self.fake.add(f'other{index}.json', folder, 'application/json', b'x')
        existing = self.fake.add('a.json', folder, 'application/json', raw)
        manifest, receipt, _ = self.manifest({'twse/a.json': raw})
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual(code, 0)
        self.assertEqual(value['files'][0]['file_id'], existing)
        self.assertEqual(value['files'][0]['parent_id'], folder)
        tokens = [query.get('pageToken') for method, path, query in self.fake.log if path == '/drive/v3/files' and method == 'GET']
        self.assertIn('6', tokens)  # the root's fourth page was requested
        self.assertEqual(self.fake.calls('POST', '/drive'), [])  # no duplicate folder

    def test_ambiguous_folder_name_stops_before_any_write(self):
        self.fake.add('twse', ROOT_ID, FOLDER)
        self.fake.add('twse', ROOT_ID, FOLDER)
        manifest, receipt, _ = self.manifest({'twse/a.json': b'{}'})
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual(code, 2)
        self.assertEqual((value['write_state'], value['error']), ('NOT_WRITTEN', 'FOLDER_NAME_AMBIGUOUS'))
        self.assertEqual(self.fake.calls('POST', '/drive') + self.fake.calls('POST', '/upload'), [])

    def test_incomplete_listing_stops(self):
        self.fake.incomplete = True
        manifest, receipt, _ = self.manifest({'twse/a.json': b'{}'})
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual(code, 2)
        self.assertEqual(value['error'], 'LIST_INCOMPLETE')

    # 5. disconnect mid-upload -> unknown, never resent
    def test_disconnect_during_upload_is_unknown_and_not_resent(self):
        self.fake.drop_put = True
        manifest, receipt, _ = self.manifest({'twse/a.json': b'{"drop":1}'})
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual(code, 3)
        self.assertEqual((value['status'], value['write_state'], value['error']),
                         ('STOPPED', 'UNKNOWN', 'UPLOAD_RESULT_UNKNOWN'))
        folder = self.fake.by_name(ROOT_ID, 'twse')[0]
        self.assertEqual(value['unknown_write'], {'kind': 'file', 'name': 'a.json', 'parent_id': folder,
                                                  'relative_path': 'twse/a.json'})
        self.assertEqual([row['kind'] for row in value['created']], ['folder'])
        self.assertEqual(len(self.fake.calls('PUT')), 1)
        self.assertEqual(len(self.fake.by_name(folder, 'a.json')), 1)  # it did land: readback needed
        self.assertFalse(self.mirror.validate_upload(value, json.loads(manifest.read_text())['files']))

    # 6. readback SHA mismatch
    def test_readback_sha_mismatch_stops_with_confirmed_partial(self):
        self.fake.corrupt_uploaded = True
        manifest, receipt, _ = self.manifest({'a.json': b'{"r":1}'})
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual(code, 3)
        self.assertEqual((value['write_state'], value['error']), ('CONFIRMED_PARTIAL', 'READBACK_SHA_MISMATCH'))
        self.assertEqual(value['files'], [])
        self.assertEqual(value['created'][0]['name'], 'a.json')
        self.assertEqual(len(self.fake.calls('PUT')), 1)

    def test_rejected_upload_is_not_written(self):
        self.fake.reject_put = 403
        manifest, receipt, _ = self.manifest({'a.json': b'{}'})
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual(code, 2)
        self.assertEqual((value['write_state'], value['error']), ('NOT_WRITTEN', 'UPLOAD_REJECTED'))

    def test_reused_file_with_other_mime_is_not_done(self):
        raw = b'{"m":1}'
        self.fake.add('a.json', ROOT_ID, 'text/plain', raw)
        manifest, receipt, _ = self.manifest({'a.json': raw})
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual(code, 2)
        self.assertEqual(value['error'], 'READBACK_MIME_MISMATCH')

    # 7. token file safety
    def test_token_file_not_0600_is_refused_before_any_request(self):
        os.chmod(self.credentials, 0o644)
        manifest, receipt, _ = self.manifest({'a.json': b'{}'})
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual(code, 2)
        self.assertEqual((value['write_state'], value['error'], value['error_detail']),
                         ('NOT_WRITTEN', 'CREDENTIALS_MODE_NOT_0600', 'mode 0o644'))
        self.assertEqual((self.fake.log, self.fake.token_calls), ([], 0))

    def test_token_file_symlink_or_inside_repo_is_refused(self):
        link = self.tmp / 'link.json'
        link.symlink_to(self.credentials)
        manifest, receipt, _ = self.manifest({'a.json': b'{}'})
        code, value, _ = self.run_cli(manifest, receipt, credentials=link)
        self.assertEqual((code, value['error']), (2, 'CREDENTIALS_SYMLINK'))
        manifest, receipt, _ = self.manifest({'a.json': b'{}'})
        code, value, _ = self.run_cli(manifest, receipt, credentials=REPO / 'no-such-oauth.json')
        self.assertEqual((code, value['error']), (2, 'CREDENTIALS_INSIDE_REPO'))
        self.assertEqual(self.fake.log, [])

    def test_default_credentials_path_is_used(self):
        manifest, receipt, _ = self.manifest({'a.json': b'{}'})
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual((code, value['status']), (0, 'DONE'))
        os.rename(self.credentials, self.credentials.with_name('elsewhere.json'))
        manifest, receipt, _ = self.manifest({'b.json': b'{}'})
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual((code, value['error']), (2, 'CREDENTIALS_UNREADABLE'))
        manifest, receipt, _ = self.manifest({'b.json': b'{}'})
        code, value, _ = self.run_cli(manifest, receipt, credentials=self.credentials.with_name('elsewhere.json'))
        self.assertEqual((code, value['status']), (0, 'DONE'))

    def test_credentials_folder_not_0700_is_refused(self):
        os.chmod(self.credentials.parent, 0o755)
        manifest, receipt, _ = self.manifest({'a.json': b'{}'})
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual((code, value['error'], value['error_detail']),
                         (2, 'CREDENTIALS_FOLDER_NOT_0700', 'folder mode 0o755'))
        self.assertEqual(self.fake.log, [])

    def test_credentials_file_scope_and_token_uri_are_checked(self):
        self.write_credentials(scope='https://www.googleapis.com/auth/drive.file')
        manifest, receipt, _ = self.manifest({'a.json': b'{}'})
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual((code, value['error']), (2, 'CREDENTIALS_SCOPE_NOT_DRIVE'))
        self.write_credentials(token_uri='https://evil.example/token')
        manifest, receipt, _ = self.manifest({'a.json': b'{}'})
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual((code, value['error']), (2, 'ENDPOINT_NOT_ALLOWED'))
        self.write_credentials(token_uri='')
        manifest, receipt, _ = self.manifest({'a.json': b'{}'})
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual((code, value['error'], value['error_detail']), (2, 'CREDENTIALS_INVALID', 'missing token_uri'))
        self.assertEqual(self.fake.log, [])

    def test_token_without_drive_scope_is_refused(self):
        self.fake.scope = 'https://www.googleapis.com/auth/drive.file'
        manifest, receipt, _ = self.manifest({'a.json': b'{}'})
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual((code, value['error']), (2, 'TOKEN_SCOPE_MISSING'))
        self.assertEqual([row[1] for row in self.fake.log], ['/token'])

    # 8. other pre-write guards
    def test_local_bytes_drift_stops_before_any_request(self):
        manifest, receipt, rows = self.manifest({'a.json': b'{"v":1}'})
        Path(rows[0]['local_path']).write_bytes(b'{"v":2}')
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual((code, value['write_state'], value['error']), (2, 'NOT_WRITTEN', 'LOCAL_BYTES_DRIFT'))
        self.assertEqual(self.fake.log, [])

    def test_existing_receipt_is_never_replaced(self):
        manifest, receipt, _ = self.manifest({'a.json': b'{}'})
        receipt.write_text('{"status":"STOPPED"}\n')
        code, value, result = self.run_cli(manifest, receipt)
        self.assertEqual(code, 2)
        self.assertEqual(value, {'status': 'STOPPED'})
        self.assertIn('RECEIPT_EXISTS', result.stderr)
        self.assertEqual(self.fake.log, [])

    def test_non_loopback_override_endpoint_is_refused(self):
        manifest, receipt, _ = self.manifest({'a.json': b'{}'})
        self.base = 'http://example.com'
        code, value, _ = self.run_cli(manifest, receipt)
        self.assertEqual((code, value['error']), (2, 'ENDPOINT_NOT_ALLOWED'))

    # 9. first-time authorization helper (loopback + PKCE), against the fake token endpoint
    def test_authorize_writes_0600_credentials_without_printing_secrets(self):
        client = self.tmp / 'client_secret.json'
        client.write_text(json.dumps({'installed': {'client_id': 'fake-client.apps', 'client_secret': CLIENT_SECRET}}))
        home = self.tmp / 'fresh-home'
        home.mkdir()
        out = home / '.config/jcv/podcast-drive/oauth.json'  # default --out, folder created 0700
        process = subprocess.Popen([sys.executable, str(UPLOADER), 'authorize', '--client-secrets', str(client),
                                    '--no-browser', '--wait', '30',
                                    '--auth-uri', self.base + '/auth', '--token-uri', self.base + '/token'],
                                   stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                                   env={**os.environ, 'HOME': str(home)})
        line = ''
        while 'http' not in line:
            line = process.stderr.readline()
        url = urllib.parse.urlsplit(line.strip())
        query = dict(urllib.parse.parse_qsl(url.query))
        self.assertEqual((query['scope'], query['access_type'], query['code_challenge_method']),
                         (DRIVE, 'offline', 'S256'))
        urllib.request.urlopen(query['redirect_uri'] + '?' + urllib.parse.urlencode(
            {'code': 'good-code', 'state': query['state']}), timeout=10).read()
        stdout, stderr = process.communicate(timeout=30)
        self.assertEqual(process.returncode, 0, stderr)
        self.assertEqual(oct(os.stat(out).st_mode & 0o777), '0o600')
        self.assertEqual(oct(os.stat(out.parent).st_mode & 0o777), '0o700')
        record = json.loads(out.read_text())
        self.assertEqual(record, {'client_id': 'fake-client.apps', 'client_secret': CLIENT_SECRET,
                                  'refresh_token': 'fake-new-refresh-DO-NOT-PRINT',
                                  'token_uri': self.base + '/token', 'scope': DRIVE})
        self.assertNotIn('DO-NOT-PRINT', stdout + stderr + line)


class MirrorDriveApiTest(unittest.TestCase):
    """JP-22: blocked-data-mirror end to end through the real uploader process and the fake Drive server."""
    setUp = UploaderTest.setUp
    write_credentials = UploaderTest.write_credentials
    assertNoSecrets = UploaderTest.assertNoSecrets
    STUCK = '20261207T134003901871+0800'

    @classmethod
    def setUpClass(cls):
        cls.mirror = load('blocked_data_mirror_for_jp22', REPO / 'podcast/tools/blocked-data-mirror.py')

    def state(self, files):
        root = self.tmp / 'state'
        for relative, raw in files.items():
            path = root / 'data-cache' / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(raw)
        self.paths = {'launcher': Path('/nonexistent-no-launcher'), 'coordination': root / 'coordination.md',
                      'tracking': Path('/nonexistent-tracking.md')}
        return root

    def env(self, mirror=None):
        mirror = mirror or self.mirror
        stack = ExitStack()
        self.addCleanup(stack.close)
        # Only the loopback endpoint and fast retries; credentials stay at the uploader's default path under HOME.
        stack.enter_context(patch.object(mirror, 'UPLOADER_EXTRA_ARGS', ('--api-base', self.base, '--backoff', '0',
                                                                         '--read-retries', '1', '--timeout', '10')))
        stack.enter_context(patch.dict(os.environ, {'HOME': str(self.home)}))
        self.stderr = stack.enter_context(patch('sys.stderr', io.StringIO()))
        return stack

    def drive_bytes(self, relative):
        parent = ROOT_ID
        parts = relative.split('/')
        for part in parts[:-1]:
            [parent] = self.fake.by_name(parent, part)
        [ident] = self.fake.by_name(parent, parts[-1])
        return self.fake.files[ident]

    def assertDone(self, root, batch, value, files, mirror=None):
        mirror = mirror or self.mirror
        self.assertEqual(value['status'], 'DONE')
        receipt = json.loads((batch / 'upload-receipt.json').read_text())
        manifest = json.loads((batch / 'manifest.json').read_text())
        self.assertTrue(mirror.validate_upload(receipt, manifest['files']))
        mirror.require_readback(receipt, manifest['files'], batch)
        for relative, raw in files.items():
            row = self.drive_bytes(relative)
            self.assertEqual((row['data'], row['mimeType']), (raw, mirror.mime_for(relative)))
        self.assertEqual(set(mirror.load_state(root / 'state/uploads.json')['done']), set(files))
        self.assertEqual(mirror.load_state(root / 'state/uploads.json')['pending'], {})
        self.assertIsNone(mirror.check_prior_batches(root))
        self.assertEqual(self.fake.calls('PATCH') + self.fake.calls('DELETE'), [])
        self.assertNoSecrets(self.stderr.getvalue() + ''.join(
            path.read_text() for path in batch.rglob('*') if path.is_file()))

    @staticmethod
    def _with_meta(files):
        out = {}
        for relative, raw in files.items():
            out[relative] = raw
            out[relative + '.meta.json'] = (json.dumps({
                'source_endpoint': 'https://example.invalid/fixture',
                'fetched_at': '2026-12-08T08:10:00+08:00',
                'http_status': 200,
                'bytes': len(raw),
                'sha256': sha(raw),
                'error': None,
            }, ensure_ascii=False, indent=2) + '\n').encode()
        return out

    RAW_FILES = {'twse/2026-12-08/T86-20261208.json': b'{"t86":1}\n', 'mops/2026-12-08/9989-E001.pdf': b'%PDF-1.4 x\n'}
    FILES = _with_meta.__func__(RAW_FILES)

    def test_new_batch_uploads_through_real_uploader_and_done_receipt_validates(self):
        root = self.state(self.FILES)
        batch = root / 'batches/20261208T081000000000+0800'
        batch.mkdir(parents=True)
        with self.env():
            value = self.mirror.upload(root, batch, self.paths)
        self.assertDone(root, batch, value, self.FILES)
        self.assertEqual({row['operation'] for row in value['files']}, {'CREATED'})
        self.assertFalse((batch / 'brief.md').exists())
        attempts = list(batch.glob('upload-attempt-*'))
        self.assertEqual(len(attempts), 1)
        self.assertEqual(sorted(p.name for p in attempts[0].iterdir()), ['uploader.stderr.log', 'uploader.stdout.log'])
        intent = json.loads((batch / 'upload-intent.json').read_text())
        self.assertEqual((intent['uploader'], intent['attempt_count'], intent['counted_attempts']), ('drive-api', 1, 1))
        self.assertFalse(self.paths['coordination'].exists())

    def test_bad_credentials_is_retryable_uncounted_then_next_slot_resumes_same_manifest(self):
        root = self.state(self.FILES)
        batch = root / 'batches/20261208T084000000000+0800'
        batch.mkdir(parents=True)
        os.chmod(self.credentials, 0o644)
        with self.env():
            value = self.mirror.upload(root, batch, self.paths)
            self.assertEqual(value, {'status': 'RETRYABLE', 'reason': 'API_NOT_WRITTEN', 'error': 'CREDENTIALS_MODE_NOT_0600'})
            self.assertIn('blocked-data-mirror: DRIVE_API_CREDENTIALS_ERROR CREDENTIALS_MODE_NOT_0600', self.stderr.getvalue())
            self.assertEqual(self.fake.log, [])  # refused before any request
            intent = json.loads((batch / 'upload-intent.json').read_text())
            self.assertEqual((intent['status'], intent['counted_attempts'], intent['api_not_written_attempts']),
                             ('RETRYABLE', 0, 1))
            self.assertFalse((batch / 'upload-receipt.json').exists())
            manifest = (batch / 'manifest.json').read_bytes()
            os.chmod(self.credentials, 0o600)
            resumed = self.mirror.resume_scheduled_upload(root, self.paths)
        self.assertEqual(resumed['batch'], str(batch))
        self.assertEqual((batch / 'manifest.json').read_bytes(), manifest)
        self.assertDone(root, batch, resumed['upload'], self.FILES)
        intent = json.loads((batch / 'upload-intent.json').read_text())
        self.assertEqual((intent['attempt_count'], intent['counted_attempts']), (2, 1))

    def test_rejected_write_after_a_reused_file_is_still_not_written_and_retried(self):
        root = self.state(self.FILES)
        batch = root / 'batches/20261208T090000000000+0800'
        batch.mkdir(parents=True)
        # Both folders exist; the first manifest row (the PDF) is already there with the same bytes.
        self.fake.add('2026-12-08', self.fake.add('twse', ROOT_ID, FOLDER), FOLDER)
        mops = self.fake.add('2026-12-08', self.fake.add('mops', ROOT_ID, FOLDER), FOLDER)
        self.fake.add('9989-E001.pdf', mops, 'application/pdf', self.FILES['mops/2026-12-08/9989-E001.pdf'])
        self.fake.reject_put = 403
        with self.env():
            value = self.mirror.upload(root, batch, self.paths)
            self.assertEqual(value, {'status': 'RETRYABLE', 'reason': 'API_NOT_WRITTEN', 'error': 'UPLOAD_REJECTED'})
            [kept] = batch.glob('upload-attempt-*/upload-receipt.not-written.json')
            stopped = json.loads(kept.read_text())
            self.assertEqual(([row['operation'] for row in stopped['files']], stopped['created']), (['REUSED'], []))
            self.fake.reject_put = None
            resumed = self.mirror.resume_scheduled_upload(root, self.paths)
        self.assertDone(root, batch, resumed['upload'], self.FILES)
        self.assertEqual([row['operation'] for row in resumed['upload']['files']], ['REUSED', 'CREATED', 'CREATED', 'CREATED'])

    def test_unknown_write_escalates_and_is_never_resent(self):
        root = self.state(self._with_meta({'twse/a.json': b'{"drop":1}'}))
        batch = root / 'batches/20261208T091000000000+0800'
        batch.mkdir(parents=True)
        self.fake.drop_put = True
        with self.env():
            with self.assertRaisesRegex(ValueError, 'UPLOAD_UNKNOWN_PRESERVE_INTENT_NO_RETRY: UPLOAD_RESULT_UNKNOWN'):
                self.mirror.upload(root, batch, self.paths)
            intent = json.loads((batch / 'upload-intent.json').read_text())
            self.assertEqual((intent['status'], intent['uploader_exit'], intent['error']),
                             ('UNKNOWN_REVIEW_REQUIRED', 3, 'UPLOAD_RESULT_UNKNOWN'))
            self.fake.drop_put = False
            with self.assertRaisesRegex(ValueError, 'UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED'):
                self.mirror.resume_scheduled_upload(root, self.paths)
            with self.assertRaisesRegex(ValueError, 'PREVIOUS_UPLOAD_NOT_DONE'):
                self.mirror.upload(root, batch, self.paths)
        self.assertEqual(len(self.fake.calls('PUT')), 1)

    USAGE_LIMIT_LOG = ('{"type":"thread.started","thread_id":"00000000-0000-4000-8000-000000000000"}\n'
                       '{"type":"turn.started"}\n'
                       '{"type":"error","message":"You\'ve hit your usage limit. Fixture text."}\n'
                       '{"type":"turn.failed","error":{"message":"You\'ve hit your usage limit. Fixture text."}}\n')

    def stuck_batch(self, root, intent_state):
        """The 12/7 batch as the codex era left it: same manifest format, three zero-write codex attempts."""
        batch = root / 'batches' / self.STUCK
        batch.mkdir(parents=True)
        rows = list(self.mirror.pending_uploads(root)['pending'].values())
        self.mirror.save(batch / 'manifest.json', {'allowed_root': self.mirror.CACHE_ID, 'files': rows,
                                                    'receipt': str(batch / 'upload-receipt.json')})
        (batch / 'brief.md').write_text('codex-era brief\n')
        for index in range(3):
            attempt = batch / f'upload-attempt-old{index}'
            attempt.mkdir()
            (attempt / 'launcher.jsonl').write_text(self.USAGE_LIMIT_LOG)
            (attempt / 'last-message.md').touch()
        base = {'started_at': '2026-12-07T14:40:02+08:00', 'attempt': 'upload-attempt-old2', 'attempt_count': 3,
                'manifest_sha256': self.mirror.digest((batch / 'manifest.json').read_bytes())}
        self.mirror.save(batch / 'upload-intent.json', {**base, **intent_state})
        self.mirror.save(batch / 'collection.json', {'new_files': list(rows and [r['relative_path'] for r in rows])})
        return batch

    def run_scheduled_slot(self, root):
        argv = ['blocked-data-mirror', '--root', str(root), '--content-root', str(root), '--upload']
        out = io.StringIO()
        with patch('sys.argv', argv), patch.object(self.mirror, 'require_development_host'), \
                patch.object(self.mirror, 'require_upload_cutover'), \
                patch.object(self.mirror, 'workspace_paths', return_value=self.paths), \
                patch.object(self.mirror, 'collect', side_effect=AssertionError('NO_COLLECT_WHILE_PINNED')), \
                patch('sys.stdout', out):
            self.mirror.main()
        return json.loads(out.getvalue())

    def test_stuck_retryable_or_escalated_batch_resumes_with_new_uploader(self):
        states = {'jp20_reclassified': {'status': 'RETRYABLE', 'reason': 'USAGE_LIMIT_BEFORE_UPLOAD', 'counted_attempts': 0,
                                        'usage_limit_attempts': 3, 'reclassification_receipt': 'usage-limit-reclassified.json'},
                  'still_escalated': {'status': 'UNKNOWN_REVIEW_REQUIRED', 'reason': 'BATCH_UPLOAD_ATTEMPT_LIMIT'}}
        for name, intent_state in states.items():
            with self.subTest(intent=name):
                self.fake = FakeDrive()
                self.server.fake = self.fake
                shutil.rmtree(self.tmp / 'state', ignore_errors=True)
                root = self.state(self.FILES)
                batch = self.stuck_batch(root, intent_state)
                manifest = (batch / 'manifest.json').read_bytes()
                with self.env():
                    result = self.run_scheduled_slot(root)
                self.assertEqual(result['batch'], str(batch))
                self.assertEqual((batch / 'manifest.json').read_bytes(), manifest)
                self.assertEqual(sorted(p.name for p in (root / 'batches').iterdir()), [self.STUCK])
                self.assertDone(root, batch, result['upload'], self.FILES)
                intent = json.loads((batch / 'upload-intent.json').read_text())
                self.assertEqual((intent['attempt_count'], intent['counted_attempts'], intent['uploader']), (4, 1, 'drive-api'))
                self.assertEqual(json.loads((batch / 'report.json').read_text())['upload']['status'], 'DONE')

    def test_prepared_macos_release_carries_uploader_and_its_mirror_runs_it(self):
        sys.path.insert(0, str(REPO / 'deploy'))
        self.addCleanup(sys.path.remove, str(REPO / 'deploy'))
        mac = load('mirror_weekly_macos_for_jp22', REPO / 'deploy/mirror_weekly_macos.py')
        prepare = load('prepare_mirror_for_jp22', REPO / 'deploy/prepare-blocked-data-mirror.py')
        self.assertIn('podcast/tools/lib/drive_api_uploader.py', prepare.FILES)
        base = self.tmp.resolve()
        repo, home = base / 'repo', base / 'machome'
        for rel in dict.fromkeys((*prepare.FILES, *mac.MAC_FILES)):
            target = repo / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes((REPO / rel).read_bytes())
        git = lambda *a: subprocess.check_output(['git', '-C', str(repo), *a], stderr=subprocess.DEVNULL)
        git('init', '-q'); git('add', '.')
        git('-c', 'user.name=fixture', '-c', 'user.email=fixture@invalid', 'commit', '-qm', 'fixture')
        commit = git('rev-parse', 'HEAD').decode().strip()
        tracking_file = base / 'tracking-universe.md'
        tracking_file.write_text('# fixture\n')
        args = argparse.Namespace(commit=commit, repository=repo, releases_root=base / 'releases', unit_output=base / 'units',
                                  tracking_file=tracking_file, python=Path(sys.executable), runtime_path='/usr/bin:/bin',
                                  env_file=base / 'unused.env', feed_runs_root=base / 'runs', content_root=base / 'content',
                                  dry_run=False)

        def unlock():
            for path in [base / 'releases', *(base / 'releases').rglob('*')]:
                if path.is_dir() and not path.is_symlink():
                    os.chmod(path, 0o755)
        self.addCleanup(unlock)
        # Only the release + plist writing runs: no cutover state, no real ~/Library, no launchctl.
        safe = mac.safe
        legacy = lambda path: path if 'jcv-code-dev' in str(path) else safe(path)  # cutover source: only fed to prepare_state
        with patch.object(mac, 'prepare_state'), patch.object(mac, 'safe', legacy), \
                patch.object(mac, 'sys', argparse.Namespace(platform='darwin')):
            result = mac.prepare('blocked-data-mirror', prepare.FILES, args, home=home)
        self.assertEqual((result['status'], result['activated']), ('PREPARED_ONLY', False))
        release = Path(result['source_root'])
        uploader = release / 'podcast/tools/lib/drive_api_uploader.py'
        self.assertEqual(uploader.read_bytes(), (REPO / 'podcast/tools/lib/drive_api_uploader.py').read_bytes())
        sums = (release / 'SHA256SUMS').read_text().splitlines()
        self.assertIn(sha(uploader.read_bytes()) + '  podcast/tools/lib/drive_api_uploader.py', sums)
        for line in sums:
            digest, rel = line.split('  ', 1)
            self.assertEqual(sha((release / rel).read_bytes()), digest, rel)
        plist = plistlib.loads((base / 'units/jcv-podcast-blocked-data-mirror.plist').read_bytes())
        self.assertEqual(plist['EnvironmentVariables']['PODCAST_TRACKING_FILE'], str(tracking_file))
        self.assertNotIn('PODCAST_WORKSPACE_ROOT', plist['EnvironmentVariables'])
        self.assertTrue((release / 'podcast/tools/lib/mirror_telegram_alert.py').is_file())
        program = plist['ProgramArguments']
        self.assertEqual(program[-2], sha((release / 'SHA256SUMS').read_bytes()))
        wrapper = {'__name__': 'fixture'}
        exec(program[4], wrapper)
        wrapper['verify_release_tree'](release, program[-2])  # what launchd checks before every slot
        # The release's own mirror resolves the release's own uploader and uploads with it.
        pinned = load('blocked_data_mirror_release_jp22', release / 'podcast/tools/blocked-data-mirror.py')
        self.assertEqual(pinned.UPLOADER, uploader)
        root = self.state(self.FILES)
        batch = root / 'batches/20261208T101000000000+0800'
        batch.mkdir(parents=True)
        with self.env(pinned):
            value = pinned.upload(root, batch, self.paths)
        self.assertDone(root, batch, value, self.FILES, pinned)
        wrapper['verify_release_tree'](release, program[-2])  # the run left no __pycache__ or other entry


if __name__ == '__main__':
    unittest.main()
