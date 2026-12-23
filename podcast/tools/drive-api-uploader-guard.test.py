"""JP-27: the uploader itself refuses real Google Drive writes outside the runtime root.

12/8 07:20-07:23 a test run from a dev worktree on mac-mini wrote EP71 fixture files into the
production Drive inbox, because DriveApi defaulted to Google and load_credentials(None) read the
real HOME. These tests prove the guard sits in the uploader, not in each test:
  1. from a repo checkout, api_base = real Google, readable credentials: every write stops with
     REAL_DRIVE_WRITE_FORBIDDEN_OUTSIDE_RUNTIME before any HTTP (stub opener and socket guard
     both see 0 outbound connections); the account's own OAuth file is refused outright;
  2. writes to a loopback fake server still work;
  3. reads still work (real-Google reads through a stub opener; loopback reads for real);
  4. JP-28 allowlist (injected runtime root): only the three production release roots'
     `<40 hex>/podcast/tools/lib/drive_api_uploader.py` with a regular SHA256SUMS may write or load
     the account's OAuth file; runtime/jcv-podcast's own copy may load it (read-only drive-receive)
     but not write; staging, `.stage-*`, pin-source, src-*, checkout copies, `.tmp`, `.worktrees` and
     linked worktrees get neither. Both root and module are resolved before comparing.
  5. With no access token yet, a refused write stops before any token POST (auth.refresh()).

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

    def test_module_is_not_an_allowlisted_release(self):
        self.assertIn('not under', m.real_write_refusal())
        self.assertIsNotNone(m.real_credentials_refusal())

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


FEED = 'jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/releases'
MIRROR = 'podcast-mirror/releases/blocked-data-mirror'
WEEKLY = 'podcast-mirror/releases/weekly-market'
SHA = 'a' * 40
CRED_FORBIDDEN = 'REAL_CREDENTIALS_FORBIDDEN_OUTSIDE_RUNTIME'


class InjectedRoot(Base):
    """Fake runtime root in a temporary folder: never the real /Volumes/JCV-Projects/runtime."""

    def setUp(self):
        super().setUp()
        self.root = Path(tempfile.mkdtemp(prefix='jp28-runtime-')).resolve()
        self.saved = (m.RUNTIME_ROOT, m.MODULE_PATH)
        m.RUNTIME_ROOT = self.root

    def tearDown(self):
        m.RUNTIME_ROOT, m.MODULE_PATH = self.saved
        super().tearDown()

    def place(self, relative, sums=True):
        """Uploader at <root>/<relative>/podcast/tools/lib/; `sums` adds a release SHA256SUMS file."""
        folder = self.root / relative
        module = folder / 'podcast/tools/lib/drive_api_uploader.py'
        module.parent.mkdir(parents=True, exist_ok=True)
        module.write_text('# copy\n')
        if sums:
            (folder / 'SHA256SUMS').write_text('x  podcast/tools/lib/drive_api_uploader.py\n')
        m.MODULE_PATH = module
        return module

    def assert_write_refused(self, label):
        self.assertIsNotNone(m.real_write_refusal(), label)
        opener = StubOpener()
        drive, _ = google_drive(opener)
        with self.assertRaises(m.Stop, msg=label) as caught:
            drive.upload('a.json', 'parentCCCCCCCCCCCC', 'application/json', b'{}')
        self.assertEqual(caught.exception.code, FORBIDDEN, label)
        self.assertEqual(opener.calls, [], label)

    def real_oauth(self):
        home = Path(tempfile.mkdtemp(prefix='jp28-real-home-'))
        return write_credentials(home / '.config/jcv/podcast-drive'), types.SimpleNamespace(pw_dir=str(home))

    def assert_real_credentials(self, allowed, label):
        real, passwd = self.real_oauth()
        with patch.object(m.pwd, 'getpwuid', return_value=passwd):
            if allowed:
                self.assertEqual(m.load_credentials(real)['client_id'], 'fake-id', label)
                return
            with self.assertRaises(m.Stop, msg=label) as caught:
                m.load_credentials(real)
            self.assertEqual(caught.exception.code, CRED_FORBIDDEN, label)


class AllowlistedReleasesWrite(InjectedRoot):
    """(4) Only <release root>/<40 hex>/podcast/tools/lib/drive_api_uploader.py with SHA256SUMS writes."""

    def test_three_release_roots_may_write_and_load_the_oauth_file(self):
        # Real layout: the drive-feed release sits inside the runtime/jcv-podcast git checkout.
        (self.root / 'jcv-podcast/.git').mkdir(parents=True)
        for release_root, sha in ((FEED, 'd63b963e' + '0' * 32), (MIRROR, 'a5dfb2ef' + '1' * 32), (WEEKLY, 'f' * 40)):
            self.place(release_root + '/' + sha)
            self.assertIsNone(m.real_write_refusal(), release_root)
            opener = StubOpener()
            drive, _ = google_drive(opener)
            self.assertEqual(drive.create_folder('x', 'parentCCCCCCCCCCCC')['id'], FOLDER_ID)
            self.assertEqual(opener.calls[0][0], 'POST')
            self.assertTrue(opener.calls[0][1].startswith(m.GOOGLE_API_BASE))
            self.assert_real_credentials(True, release_root)

    def test_symlinked_runtime_root_and_dotdot_module_resolve_first(self):
        module = self.place(WEEKLY + '/' + SHA)
        link = Path(tempfile.mkdtemp(prefix='jp28-link-')) / 'runtime'
        link.symlink_to(self.root)
        m.RUNTIME_ROOT = link  # the root constant reached through a symlink
        self.assertIsNone(m.real_write_refusal())
        m.RUNTIME_ROOT = self.root
        m.MODULE_PATH = link / module.relative_to(self.root)  # module reached through the symlink
        self.assertIsNone(m.real_write_refusal())
        dotdot = self.root / 'x/..' / module.relative_to(self.root)
        self.assertIsNone(m.real_write_refusal(dotdot))
        escape = module.parent / '../../../../../../../jcv-podcast/podcast/tools/lib/drive_api_uploader.py'
        self.assertEqual(escape.resolve(), self.root.resolve() / m.READ_ONLY_CHECKOUT)  # really lands on the checkout
        self.assertIsNotNone(m.real_write_refusal(escape))

    def test_release_folder_name_with_trailing_newline_is_refused(self):
        self.place(WEEKLY + '/' + SHA + '\n')
        self.assertIsNotNone(m.real_write_refusal())

    def test_no_environment_variable_widens_the_allowlist(self):
        source = (TOOLS / 'lib/drive_api_uploader.py').read_text()
        line = next(row for row in source.splitlines() if row.startswith('RUNTIME_ROOT ='))
        self.assertEqual(line, "RUNTIME_ROOT = Path('/Volumes/JCV-Projects/runtime')")
        self.assertEqual(m.RELEASE_ROOTS, (Path(FEED), Path(MIRROR), Path(WEEKLY)))
        with patch.dict(os.environ, {'RUNTIME_ROOT': str(self.root), 'RELEASE_ROOTS': 'x'}):
            self.place('x/' + SHA)
            self.assertIsNotNone(m.real_write_refusal())


class EverythingElseUnderTheRootIsRefused(InjectedRoot):
    """(4) Staging, .stage-*, pin-source, src-*, checkout copies, .tmp, .worktrees, worktrees: refused."""

    REFUSED = {
        'feed release without SHA256SUMS': (FEED + '/' + SHA, False),
        'mirror release without SHA256SUMS': (MIRROR + '/' + SHA, False),
        'weekly release without SHA256SUMS': (WEEKLY + '/' + SHA, False),
        'short sha': (FEED + '/' + 'a' * 39, True),
        'upper-case sha': (MIRROR + '/' + 'A' * 40, True),
        'non-hex sha': (WEEKLY + '/' + 'g' * 40, True),
        'named release dir': (FEED + '/current', True),
        'installer stage dir': (FEED + '/.stage-' + SHA, True),
        'nested under a release': (WEEKLY + '/' + SHA + '/old', True),
        'release root itself': (MIRROR, True),
        'other mirror job': ('podcast-mirror/releases/other-job/' + SHA, True),
        'staging release': ('jcv-podcast-feed-jp21-staging-20261209/releases/' + SHA, True),
        'staging pin-source': ('jcv-podcast-feed-jp21-staging-20261209/pin-source-' + SHA, True),
        'mirror src': ('podcast-mirror/src-' + SHA, True),
        'production checkout copy': ('jcv-podcast/.host-runtime/copy', True),
        'production .tmp': ('jcv-podcast/.tmp/wt-jp90', True),
        'worktrees': ('jcv-podcast/.worktrees/task', True),
    }

    def test_every_other_location_cannot_write(self):
        for label, (relative, sums) in self.REFUSED.items():
            self.place(relative, sums)
            self.assert_write_refused(label)

    def test_every_other_location_cannot_load_the_oauth_file(self):
        for label, (relative, sums) in self.REFUSED.items():
            self.place(relative, sums)
            self.assert_real_credentials(False, label)

    def test_sha256sums_must_be_a_regular_file(self):
        module = self.place(FEED + '/' + SHA, sums=False)
        release = module.parents[3]
        (release / 'SHA256SUMS').mkdir()
        self.assert_write_refused('SHA256SUMS directory')
        (release / 'SHA256SUMS').rmdir()
        elsewhere = Path(tempfile.mkdtemp(prefix='jp28-sums-')) / 'SHA256SUMS'; elsewhere.write_text('x\n')
        (release / 'SHA256SUMS').symlink_to(elsewhere)
        self.assert_write_refused('SHA256SUMS symlink')

    def test_linked_worktree_at_a_release_path_is_refused(self):
        module = self.place(MIRROR + '/' + SHA)
        (module.parents[3] / '.git').write_text('gitdir: /elsewhere\n')
        self.assert_write_refused('linked worktree')
        self.assert_real_credentials(False, 'linked worktree')

    def test_release_dir_symlinked_out_of_the_root_is_refused(self):
        outside = Path(tempfile.mkdtemp(prefix='jp28-outside-')).resolve() / SHA
        (outside / 'podcast/tools/lib').mkdir(parents=True)
        (outside / 'podcast/tools/lib/drive_api_uploader.py').write_text('# copy\n')
        (outside / 'SHA256SUMS').write_text('x\n')
        (self.root / WEEKLY).mkdir(parents=True)
        (self.root / WEEKLY / SHA).symlink_to(outside)
        m.MODULE_PATH = self.root / WEEKLY / SHA / 'podcast/tools/lib/drive_api_uploader.py'
        self.assert_write_refused('release symlinked outside')

    def test_outside_sibling_prefix_and_root_itself_are_refused(self):
        for module in (Path('/Volumes/JCV-Projects/app/jcv-podcast/podcast/tools/lib/drive_api_uploader.py'),
                       Path(str(self.root) + '-evil') / WEEKLY / SHA / 'podcast/tools/lib/drive_api_uploader.py',
                       self.root):
            m.MODULE_PATH = module
            self.assertIsNotNone(m.real_write_refusal(), module)
            self.assert_real_credentials(False, module)


class ReadOnlyCheckoutCredentials(InjectedRoot):
    """(B) runtime/jcv-podcast's own copy (JP-24 drive-receive) reads with the real OAuth file, never writes."""

    def test_exact_checkout_copy_loads_credentials_but_cannot_write(self):
        (self.root / 'jcv-podcast/.git').mkdir(parents=True)
        self.place('jcv-podcast', sums=False)
        self.assert_real_credentials(True, 'read-only checkout')
        self.assert_write_refused('read-only checkout')

    def test_checkout_copy_with_sha256sums_still_cannot_write(self):
        self.place('jcv-podcast', sums=True)
        self.assert_write_refused('read-only checkout with SHA256SUMS')

    def test_other_checkout_shaped_paths_get_no_credentials(self):
        for relative in ('jcv-podcast/sub', 'jcv-podcast-old', 'other/jcv-podcast'):
            self.place(relative, sums=False)
            self.assert_real_credentials(False, relative)


class RealWritesStopBeforeTokenExchange(InjectedRoot):
    """(1) With no access token yet, a refused write stops before auth.refresh() POSTs to the token URI."""

    def fresh_drive(self):
        opener = StubOpener({m.GOOGLE_TOKEN_URI: lambda: Response(200, json.dumps({
            'access_token': 'stub-access', 'scope': DRIVE_SCOPE, 'expires_in': 3600}).encode())})
        drive, _ = google_drive(opener)
        drive.auth.access_token, drive.auth.expires_at = None, 0.0
        return drive, opener

    def test_refused_locations_send_no_token_post(self):
        for label, setup in (('repo checkout', lambda: setattr(m, 'MODULE_PATH', self.saved[1])),
                             ('staging pin-source', lambda: self.place('feed-staging/pin-source-' + SHA)),
                             ('release without SHA256SUMS', lambda: self.place(FEED + '/' + SHA, sums=False))):
            setup()
            for call in ('create_folder', 'upload', 'update'):
                drive, opener = self.fresh_drive()
                args = {'create_folder': ('x', 'parentCCCCCCCCCCCC'),
                        'upload': ('a.json', 'parentCCCCCCCCCCCC', 'application/json', b'{}'),
                        'update': (FILE_ID, 'application/json', b'{}')}[call]
                with self.assertRaises(m.Stop, msg=label + ' ' + call) as caught:
                    getattr(drive, call)(*args)
                self.assertEqual(caught.exception.code, FORBIDDEN, label + ' ' + call)
                self.assertEqual(opener.calls, [], label + ' ' + call)  # not even the token POST
                self.assertIsNone(drive.auth.access_token)
                self.assertEqual(drive.writes_sent, 0)

    def test_control_allowlisted_release_does_post_the_token_first(self):
        self.place(FEED + '/' + SHA)
        drive, opener = self.fresh_drive()
        drive.create_folder('x', 'parentCCCCCCCCCCCC')
        self.assertEqual(opener.calls[0], ('POST', m.GOOGLE_TOKEN_URI))


if __name__ == '__main__':
    unittest.main()
