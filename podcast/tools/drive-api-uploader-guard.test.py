"""JP-27: the uploader itself refuses real Google Drive writes outside the runtime root.

12/8 07:20-07:23 a test run from a dev worktree on mac-mini wrote EP71 fixture files into the
production Drive inbox, because DriveApi defaulted to Google and load_credentials(None) read the
real HOME. These tests prove the guard sits in the uploader, not in each test:
  1. from a repo checkout, api_base = real Google, readable credentials: every write stops with
     REAL_DRIVE_WRITE_FORBIDDEN_OUTSIDE_RUNTIME before any HTTP (stub opener and socket guard
     both see 0 outbound connections); the account's own OAuth file is refused outright;
  2. writes to a loopback fake server still work;
  3. reads still work (real-Google reads through a stub opener; loopback reads for real);
  4. a module that resolves under the (injected) runtime root may write; git checkouts,
     `.worktrees` and `.tmp` inside it may not.

Nothing here can reach Google: the opener is a stub wherever the base is Google, and every
socket connect outside 127.0.0.1 is refused and counted. Run it with
`env -i HOME=<tmp> TMPDIR=<tmp> DRIVE_API_BASE=http://127.0.0.1:9 PATH=... python3 <this file>`.
"""
import sys
sys.dont_write_bytecode = True
import http.server, importlib.util, io, json, os, socket, tempfile, threading, types, unittest
from pathlib import Path
from unittest.mock import patch

TOOLS = Path(__file__).resolve().parent
REPO = TOOLS.parents[1]
DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive'
FOLDER_ID = 'folderAAAAAAAAAAAA'
FILE_ID = 'fileBBBBBBBBBBBBBB'
FORBIDDEN = 'REAL_DRIVE_WRITE_FORBIDDEN_OUTSIDE_RUNTIME'

# Belt and braces even when started without env -i: never the real HOME, never Google.
os.environ['HOME'] = tempfile.mkdtemp(prefix='jp27-test-home-')
os.environ['DRIVE_API_BASE'] = 'http://127.0.0.1:9'

OUTBOUND = []
_connect, _create = socket.socket.connect, socket.create_connection


def _loopback_only(address):
    host = address[0] if isinstance(address, tuple) else address
    if host not in ('127.0.0.1', 'localhost', '::1'):
        OUTBOUND.append(host)
        raise OSError('JP-27 test: outbound connection refused')


def _guarded_connect(self, address):
    _loopback_only(address)
    return _connect(self, address)


def _guarded_create(address, *args, **kwargs):
    _loopback_only(address)
    return _create(address, *args, **kwargs)


socket.socket.connect = _guarded_connect
socket.create_connection = _guarded_create


def load():
    spec = importlib.util.spec_from_file_location('jp27_drive_api_uploader', TOOLS / 'lib/drive_api_uploader.py')
    value = importlib.util.module_from_spec(spec); spec.loader.exec_module(value); return value


m = load()


def write_credentials(folder, token_uri='https://oauth2.googleapis.com/token'):
    folder.mkdir(parents=True, exist_ok=True); os.chmod(folder, 0o700)
    path = folder / 'oauth.json'
    path.write_text(json.dumps({'client_id': 'fake-id', 'client_secret': 'fake-secret',
                                'refresh_token': 'fake-refresh', 'token_uri': token_uri, 'scope': DRIVE_SCOPE}))
    os.chmod(path, 0o600)
    return path


class Response:
    def __init__(self, status, body, headers=None):
        self.status, self.headers, self._body = status, headers or {}, body

    def read(self):
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class StubOpener:
    """Stands in for urllib's opener when the base is Google: records, never connects."""
    def __init__(self, routes=None):
        self.calls, self.routes = [], routes or {}

    def open(self, request, timeout=None):
        self.calls.append((request.get_method(), request.full_url))
        for prefix, response in self.routes.items():
            if request.full_url.startswith(prefix):
                return response()
        return Response(200, json.dumps({'id': FOLDER_ID, 'name': 'x', 'mimeType': m.FOLDER_MIME,
                                         'parents': ['parentCCCCCCCCCCCC']}).encode())


def google_drive(opener):
    http = m.Http(timeout=5)
    http.opener = opener
    auth = m.Auth(m.load_credentials(write_credentials(Path(tempfile.mkdtemp(prefix='jp27-cred-')) / 'drive')), http)
    auth.access_token, auth.expires_at = 'fake-access', float('inf')  # no token exchange
    return m.DriveApi(auth, http, m.GOOGLE_API_BASE, read_retries=1, backoff=0), http


class FakeDrive(http.server.BaseHTTPRequestHandler):
    """Minimal Drive v3 + token endpoint on 127.0.0.1 for the loopback write/read path."""
    seen = []

    def log_message(self, *args):
        pass

    def reply(self, status, value, headers=None):
        body = json.dumps(value).encode() if not isinstance(value, bytes) else value
        self.send_response(status)
        for key, item in (headers or {}).items():
            self.send_header(key, item)
        self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)

    def body(self):
        return self.rfile.read(int(self.headers.get('Content-Length') or 0))

    def base(self):
        return f'http://127.0.0.1:{self.server.server_address[1]}'

    def do_POST(self):
        self.body(); self.seen.append(('POST', self.path))
        if self.path == '/token':
            return self.reply(200, {'access_token': 'loop-access', 'scope': DRIVE_SCOPE, 'expires_in': 3600})
        if self.path.startswith('/drive/v3/files'):
            return self.reply(200, {'id': FOLDER_ID, 'name': 'new', 'mimeType': m.FOLDER_MIME, 'parents': ['p' * 12]})
        if self.path.startswith('/upload/drive/v3/files'):
            return self.reply(200, {}, {'Location': self.base() + '/session/new'})
        self.reply(404, {})

    def do_PATCH(self):
        self.body(); self.seen.append(('PATCH', self.path))
        self.reply(200, {}, {'Location': self.base() + '/session/update'})

    def do_PUT(self):
        self.body(); self.seen.append(('PUT', self.path))
        self.reply(200, {'id': FILE_ID, 'name': 'a.json', 'mimeType': 'application/json', 'parents': ['p' * 12]})

    def do_GET(self):
        self.seen.append(('GET', self.path))
        if 'alt=media' in self.path:
            return self.reply(200, b'raw-bytes')
        self.reply(200, {'id': FILE_ID, 'name': 'a.json', 'mimeType': 'application/json', 'parents': ['p' * 12],
                         'size': '9', 'trashed': False})


class Base(unittest.TestCase):
    def setUp(self):
        OUTBOUND.clear()

    def tearDown(self):
        self.assertEqual(OUTBOUND, [], 'a test tried to reach a non-loopback host')


class RepoCheckoutRefusesRealWrites(Base):
    """(1) This module file sits in a repo checkout, so real Google writes never leave."""

    def test_module_is_not_a_runtime_install(self):
        self.assertFalse(m.runtime_install())
        self.assertIn('not under', m.real_write_refusal())

    def test_every_write_helper_stops_before_any_http(self):
        opener = StubOpener()
        drive, _ = google_drive(opener)
        for call in (lambda: drive.create_folder('x', 'parentCCCCCCCCCCCC'),
                     lambda: drive.upload('a.json', 'parentCCCCCCCCCCCC', 'application/json', b'{}'),
                     lambda: drive.update(FILE_ID, 'application/json', b'{}')):
            with self.assertRaises(m.Stop) as caught:
                call()
            self.assertEqual(caught.exception.code, FORBIDDEN)
        self.assertEqual(opener.calls, [])
        self.assertEqual(drive.writes_sent, 0)

    def test_http_layer_refuses_any_non_get_to_google(self):
        opener = StubOpener()
        http = m.Http(timeout=5); http.opener = opener
        for method in ('POST', 'PATCH', 'PUT', 'DELETE'):
            with self.assertRaises(m.Stop) as caught:
                http.request(method, m.GOOGLE_API_BASE + '/drive/v3/files/' + FILE_ID)
            self.assertEqual(caught.exception.code, FORBIDDEN)
        self.assertEqual(opener.calls, [])

    def test_cli_upload_stops_not_written_before_credentials_or_token(self):
        tmp = Path(tempfile.mkdtemp(prefix='jp27-cli-'))
        local = tmp / 'a.json'; local.write_bytes(b'{}')
        manifest = tmp / 'manifest.json'
        manifest.write_text(json.dumps({'allowed_root': 'parentCCCCCCCCCCCC', 'files': [{
            'local_path': str(local), 'relative_path': 'a.json', 'mime': 'application/json',
            'bytes': 2, 'sha256': m.digest(b'{}')}]}))
        credentials = write_credentials(tmp / 'drive')
        receipt = tmp / 'receipt.json'
        opened = []
        with patch.object(m.urllib.request.OpenerDirector, 'open', lambda *a, **k: opened.append(a) or 1 / 0), \
                patch.object(m, 'load_credentials', side_effect=AssertionError('credentials opened')), \
                contextlib_redirect():
            code = m.main(['upload', '--manifest', str(manifest), '--receipt', str(receipt),
                           '--credentials', str(credentials)])
        value = json.loads(receipt.read_text())
        self.assertEqual((code, value['status'], value['write_state']), (m.EXIT_NOT_WRITTEN, 'STOPPED', 'NOT_WRITTEN'))
        self.assertEqual(value['error']['code'] if isinstance(value.get('error'), dict) else value.get('error'), FORBIDDEN)
        self.assertEqual(opened, [])

    def test_account_oauth_file_is_refused_even_under_a_temporary_home(self):
        home = Path(tempfile.mkdtemp(prefix='jp27-real-home-'))
        real = write_credentials(home / '.config/jcv/podcast-drive')
        passwd = types.SimpleNamespace(pw_dir=str(home))
        with patch.object(m.pwd, 'getpwuid', return_value=passwd):
            for path in (real, str(real), None):  # explicit, string and the default (HOME = real home)
                with patch.dict(os.environ, {'HOME': str(home)}), self.assertRaises(m.Stop) as caught:
                    m.load_credentials(path)
                self.assertEqual(caught.exception.code, 'REAL_CREDENTIALS_FORBIDDEN_OUTSIDE_RUNTIME')
            # A different HOME cannot launder it: the passwd home decides.
            with patch.dict(os.environ, {'HOME': tempfile.mkdtemp()}), self.assertRaises(m.Stop) as caught:
                m.load_credentials(real)
            self.assertEqual(caught.exception.code, 'REAL_CREDENTIALS_FORBIDDEN_OUTSIDE_RUNTIME')

    def test_fake_credentials_elsewhere_still_load(self):
        path = write_credentials(Path(tempfile.mkdtemp(prefix='jp27-fake-')) / 'drive')
        self.assertEqual(m.load_credentials(path)['client_id'], 'fake-id')


class contextlib_redirect:
    """Swallow the CLI's one-line stdout summary."""
    def __enter__(self):
        self.saved = sys.stdout; sys.stdout = io.StringIO()

    def __exit__(self, *args):
        sys.stdout = self.saved
        return False


class LoopbackServerStillWorks(Base):
    """(2) writes and (3) reads against http://127.0.0.1 behave exactly as before."""

    def setUp(self):
        super().setUp()
        FakeDrive.seen = []
        self.server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), FakeDrive)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.base = f'http://127.0.0.1:{self.server.server_address[1]}'
        http_ = m.Http(timeout=5)
        creds = m.load_credentials(write_credentials(Path(tempfile.mkdtemp(prefix='jp27-loop-')) / 'drive',
                                                     self.base + '/token'))
        self.drive = m.DriveApi(m.Auth(creds, http_), http_, self.base, read_retries=1, backoff=0)

    def tearDown(self):
        self.server.shutdown(); self.server.server_close()
        super().tearDown()

    def test_loopback_writes(self):
        self.assertEqual(self.drive.create_folder('new', 'p' * 12)['id'], FOLDER_ID)
        self.assertEqual(self.drive.upload('a.json', 'p' * 12, 'application/json', b'{}')['id'], FILE_ID)
        self.assertEqual(self.drive.update(FILE_ID, 'application/json', b'{"v":2}')['id'], FILE_ID)
        self.assertEqual(self.drive.writes_sent, 5)  # folder 1 + upload 2 + update 2
        self.assertEqual(FakeDrive.seen[0], ('POST', '/token'))
        self.assertEqual([row[0] for row in FakeDrive.seen[1:]], ['POST', 'POST', 'PUT', 'PATCH', 'PUT'])

    def test_loopback_reads(self):
        self.assertEqual(self.drive.metadata(FILE_ID)['id'], FILE_ID)
        self.assertEqual(self.drive.download(FILE_ID), b'raw-bytes')
        self.assertTrue(all(method in ('GET', 'POST') for method, _ in FakeDrive.seen))


class RealGoogleReadsUnaffected(Base):
    """(3) GET metadata / list / download to the real base pass the guard (stub opener, no network)."""

    def test_reads_go_through(self):
        meta = {'id': FILE_ID, 'name': 'a.json', 'mimeType': 'application/json', 'parents': ['p' * 12],
                'size': '9', 'trashed': False}
        listing = {'files': [meta], 'incompleteSearch': False}
        base = m.GOOGLE_API_BASE + '/drive/v3/files'
        opener = StubOpener({
            base + '/' + FILE_ID + '?alt=media': lambda: Response(200, b'raw-bytes'),
            base + '/' + FILE_ID: lambda: Response(200, json.dumps(meta).encode()),
            base + '?': lambda: Response(200, json.dumps(listing).encode()),
        })
        drive, _ = google_drive(opener)
        self.assertEqual(drive.metadata(FILE_ID)['id'], FILE_ID)
        self.assertEqual(drive.download(FILE_ID), b'raw-bytes')
        self.assertEqual([row['id'] for row in drive.list_children('p' * 12)], [FILE_ID])
        self.assertTrue(opener.calls)
        self.assertEqual({method for method, _ in opener.calls}, {'GET'})


class RuntimeRootAllows(Base):
    """(4) Injected runtime root: a release copy may write; git, .worktrees and .tmp may not."""

    def setUp(self):
        super().setUp()
        self.root = Path(tempfile.mkdtemp(prefix='jp27-runtime-')).resolve()
        self.saved = (m.RUNTIME_ROOT, m.MODULE_PATH)

    def tearDown(self):
        m.RUNTIME_ROOT, m.MODULE_PATH = self.saved
        super().tearDown()

    def place(self, relative):
        module = self.root / relative / 'podcast/tools/lib/drive_api_uploader.py'
        module.parent.mkdir(parents=True, exist_ok=True)
        m.RUNTIME_ROOT, m.MODULE_PATH = self.root, module
        return module

    def test_release_copy_writes_reach_the_opener(self):
        # Real layout: the drive-feed release sits inside the runtime/jcv-podcast git checkout.
        (self.root / 'jcv-podcast/.git').mkdir(parents=True)
        self.place('jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/releases/' + 'a' * 40)
        self.assertIsNone(m.real_write_refusal())
        opener = StubOpener()
        drive, _ = google_drive(opener)
        self.assertEqual(drive.create_folder('x', 'parentCCCCCCCCCCCC')['id'], FOLDER_ID)
        self.assertEqual(opener.calls[0][0], 'POST')
        self.assertTrue(opener.calls[0][1].startswith(m.GOOGLE_API_BASE))

    def test_runtime_install_may_load_the_account_oauth_file(self):
        self.place('podcast-mirror/releases/weekly-market/' + 'b' * 40)
        home = Path(tempfile.mkdtemp(prefix='jp27-real-home-'))
        real = write_credentials(home / '.config/jcv/podcast-drive')
        with patch.object(m.pwd, 'getpwuid', return_value=types.SimpleNamespace(pw_dir=str(home))):
            self.assertEqual(m.load_credentials(real)['client_id'], 'fake-id')

    def test_mirror_release_without_git_may_write(self):
        self.place('podcast-mirror/releases/blocked-data-mirror/' + 'c' * 40)
        self.assertIsNone(m.real_write_refusal())

    def test_git_checkout_worktrees_and_tmp_inside_the_root_are_refused(self):
        for checkout in ('jcv-podcast', 'feed-staging/pin-source-' + 'd' * 40, 'podcast-mirror/src-' + 'e' * 40):
            (self.root / checkout / '.git').mkdir(parents=True)
        linked = self.root / 'linked'; linked.mkdir(); (linked / '.git').write_text('gitdir: /elsewhere\n')
        cases = {'jcv-podcast': 'git checkout', 'feed-staging/pin-source-' + 'd' * 40: 'git checkout',
                 'podcast-mirror/src-' + 'e' * 40: 'git checkout', 'linked': 'linked git worktree',
                 'linked/nested/release': 'linked git worktree',
                 'x/.worktrees/task': 'worktree', 'jcv-podcast-tmp/.tmp/wt': 'worktree'}
        for relative, reason in cases.items():
            self.place(relative)
            self.assertIn(reason, m.real_write_refusal() or '', relative)
            opener = StubOpener()
            drive, _ = google_drive(opener)
            with self.assertRaises(m.Stop) as caught:
                drive.upload('a.json', 'parentCCCCCCCCCCCC', 'application/json', b'{}')
            self.assertEqual(caught.exception.code, FORBIDDEN)
            self.assertEqual(opener.calls, [])

    def test_outside_and_sibling_prefix_are_refused(self):
        m.RUNTIME_ROOT = self.root
        for module in (Path('/Volumes/JCV-Projects/app/jcv-podcast/podcast/tools/lib/drive_api_uploader.py'),
                       Path(str(self.root) + '-evil/podcast/tools/lib/drive_api_uploader.py'),
                       self.root):
            m.MODULE_PATH = module
            self.assertFalse(m.runtime_install(), module)
            self.assertIsNotNone(m.real_write_refusal(), module)

    def test_no_environment_variable_widens_the_root(self):
        source = (TOOLS / 'lib/drive_api_uploader.py').read_text()
        line = next(row for row in source.splitlines() if row.startswith('RUNTIME_ROOT ='))
        self.assertEqual(line, "RUNTIME_ROOT = Path('/Volumes/JCV-Projects/runtime')")


if __name__ == '__main__':
    unittest.main()
