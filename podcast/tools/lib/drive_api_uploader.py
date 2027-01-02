#!/usr/bin/env python3
"""Raw-file uploader that calls the Google Drive v3 REST API directly (JP-21).

Standard library only. Same contract as the blocked-data upload brief (podcast-blocked-data-upload, not shipped with the feed):
  * work only under manifest.allowed_root; walk relative_path one verified parent ID at a time;
  * complete listings (pageToken followed, incompleteSearch refused); same-name ambiguity stops;
  * same name: download raw bytes and compare SHA; equal -> REUSED, different ->
    `<stem>-sha256-<sha><suffix>` version name (reused when it already holds the same SHA);
  * never overwrite, update, delete or create a second file with the same name;
  * explicit MIME (JSON=application/json, PDF=application/pdf, other=text/plain), no conversion;
  * after writing: metadata (parent, MIME, bytes) and raw bytes SHA-256 readback;
  * receipt {"status":"DONE","files":[...]} in the mirror's current format.

Failures write status=STOPPED with write_state:
  NOT_WRITTEN        nothing was created on Drive by this run (exit 2; safe to rerun);
  CONFIRMED_PARTIAL  known creations are listed, no write is in doubt (exit 3; read back first);
  UNKNOWN            a write may or may not have happened (exit 3; read back, never blind resend).

Feed operation mode (JP-23): when manifest rows carry `operation`, every row must, and the
version-name fallback is never used (stricter than the mirror mode):
  create_or_reuse_exact  same name absent -> create; unique with equal SHA -> REUSED; else STOP;
  update_or_create_unique absent -> create; unique equal -> REUSED; unique other bytes -> UPDATED
                          (same ID, media only, before raw saved first);
  update_existing_id     the unique same-name file must be `file_id` with the row MIME; optional
                          expected_before_sha256 must match; equal -> REUSED, else UPDATED;
  existing_id_exact      as update_existing_id, but other bytes STOP instead of updating.
`publish_last` may only be true on the last row. A row may name `root` from manifest
`extra_roots`. Receipt rows then also carry root, name and before_sha256 (update kinds), and
the receipt lists every resolved folder under `folders`. Any update counts as a write.

Authorization: OAuth 2.0 installed-app refresh token read from
~/.config/jcv/podcast-drive/oauth.json (override with --credentials): JSON
{client_id, client_secret, refresh_token, token_uri, scope}, scope = full Drive, file 0600 in a 0700
folder, outside the repo. The refresh token is exchanged at token_uri; access tokens live in memory only. No token, client secret or credential-file content is printed,
logged or written to the receipt.

Production guard (JP-27, allowlist JP-28): every write to the real Google endpoint (any non-GET
Drive call: folder create, upload, update) stops with REAL_DRIVE_WRITE_FORBIDDEN_OUTSIDE_RUNTIME
before any HTTP leaves the process (and before any token request) unless this module file, resolved,
is exactly SOURCE_PATH inside a <40 lower-case hex> folder directly under one of RELEASE_ROOTS
(below RUNTIME_ROOT), that <sha> folder holds a regular SHA256SUMS file (release installer output) and is not a git
worktree. Anything else (staging, .stage-*, pin-source, src-*, checkout copies, .tmp, .worktrees)
is refused. load_credentials refuses the account's own OAuth file (found from the passwd home, not
$HOME) with REAL_CREDENTIALS_FORBIDDEN_OUTSIDE_RUNTIME unless writes are allowed from here or the
module is exactly READ_ONLY_CHECKOUT below RUNTIME_ROOT (the production checkout's own copy,
read-only drive-receive; its writes stay refused). Loopback fake servers (http://127.0.0.1)
and reads are unaffected. Root and release roots are constants: no environment variable or flag
widens them.
"""
import sys
sys.dont_write_bytecode = True
import argparse, base64, hashlib, http.client, http.server, importlib.util, json, os, pwd, re, secrets, stat
import time, urllib.error, urllib.parse, urllib.request
from pathlib import Path, PurePosixPath

DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive'
GOOGLE_API_BASE = 'https://www.googleapis.com'
GOOGLE_TOKEN_URI = 'https://oauth2.googleapis.com/token'
GOOGLE_AUTH_URI = 'https://accounts.google.com/o/oauth2/v2/auth'
FOLDER_MIME = 'application/vnd.google-apps.folder'
DEFAULT_CREDENTIALS = '~/.config/jcv/podcast-drive/oauth.json'
CREDENTIAL_KEYS = ('client_id', 'client_secret', 'refresh_token', 'token_uri', 'scope')
REPO = Path(__file__).resolve().parents[3]
# JP-27/JP-28: real Drive writes only from an installed release under one of the production
# release roots (PR #229 caller table: drive-feed, blocked-data-mirror, weekly-market).
RUNTIME_ROOT = Path('/Volumes/JCV-Projects/runtime')
MODULE_PATH = Path(__file__).resolve()
SOURCE_PATH = Path('podcast/tools/lib/drive_api_uploader.py')  # place inside a release or checkout
RELEASE_ROOTS = (Path('jcv-podcast/.host-runtime/share/jcv-podcast/drive-feed/releases'),
                 Path('podcast-mirror/releases/blocked-data-mirror'),
                 Path('podcast-mirror/releases/weekly-market'))
READ_ONLY_CHECKOUT = Path('jcv-podcast') / SOURCE_PATH  # drive-receive: real OAuth file, never writes
RELEASE_SHA_RE = re.compile(r'^[0-9a-f]{40}$')
ID_RE = re.compile(r'^[A-Za-z0-9_-]{10,200}$')
SHA_RE = re.compile(r'^[0-9a-f]{64}$')
MAX_LIST_PAGES = 200
LIST_PAGE_SIZE = 1000
FILE_FIELDS = 'id,name,mimeType,parents,size,trashed'
EXIT_DONE, EXIT_NOT_WRITTEN, EXIT_READBACK = 0, 2, 3
OPERATIONS = ('create_or_reuse_exact', 'update_or_create_unique', 'update_existing_id', 'existing_id_exact')
# Feed mode MIME (same table as drive-cycle MATERIAL_MIME plus PDF); other extensions are text/plain.
OP_MIME = {'.mjs': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg',
           '.jpeg': 'image/jpeg', '.json': 'application/json', '.md': 'text/markdown', '.csv': 'text/csv',
           '.txt': 'text/plain', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.pdf': 'application/pdf'}


def op_mime_for(name):
    return OP_MIME.get(PurePosixPath(name).suffix.lower(), 'text/plain')


def mime_for(name):
    """Same rule as blocked-data-mirror.mime_for: decided by extension, never guessed."""
    return {'.pdf': 'application/pdf', '.json': 'application/json'}.get(PurePosixPath(name).suffix.lower(), 'text/plain')


def version_name(name, sha):
    path = PurePosixPath(name)
    return path.stem + '-sha256-' + sha + path.suffix


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


class Stop(Exception):
    """A deliberate stop. `unknown` marks a write whose outcome is not known."""
    def __init__(self, code, detail='', unknown=None):
        super().__init__(code)
        self.code, self.detail, self.unknown = code, detail, unknown


class Rejected(Exception):
    """The server answered a write with a definitive refusal: nothing was created."""
    def __init__(self, status, reason):
        super().__init__(f'HTTP_{status}')
        self.status, self.reason = status, reason


class Unknown(Exception):
    """A write was sent and its outcome is not known."""


class Transport(Exception):
    pass


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    # Never forward the Authorization header to another location.
    def redirect_request(self, *args, **kwargs):
        return None


def allowed_endpoint(url, default):
    """Production endpoints are Google's. Overrides exist for the loopback fake server only."""
    if url == default:
        return url
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme == 'http' and parsed.hostname in ('127.0.0.1', 'localhost') and not parsed.username:
        return url
    raise Stop('ENDPOINT_NOT_ALLOWED', 'only Google endpoints or http://127.0.0.1 test servers')


def _loopback(url):
    parsed = urllib.parse.urlsplit(url)
    return parsed.scheme == 'http' and parsed.hostname in ('127.0.0.1', 'localhost')


def _resolved(module):
    """Root and module, both resolved (symlinks, `..`), so the comparison is not lexical."""
    module = MODULE_PATH if module is None else Path(module)
    return RUNTIME_ROOT.resolve(), module.resolve()


def real_write_refusal(module=None):
    """None when real Google writes may leave from here (an allowlisted installed release), else why not."""
    root, module = _resolved(module)
    if module == root or not module.is_relative_to(root):
        return 'uploader is not under ' + str(root)
    relative = module.relative_to(root)
    for release_root in RELEASE_ROOTS:
        if not relative.is_relative_to(release_root):
            continue
        parts = relative.relative_to(release_root).parts
        if len(parts) != len(SOURCE_PATH.parts) + 1 or Path(*parts[1:]) != SOURCE_PATH:
            return 'uploader is not <sha>/' + str(SOURCE_PATH) + ' under ' + str(release_root)
        if not RELEASE_SHA_RE.fullmatch(parts[0]):
            return 'release folder is not a 40-hex commit'
        release = root / release_root / parts[0]
        try:
            sums = os.lstat(release / 'SHA256SUMS')
        except OSError:
            return 'release has no SHA256SUMS'
        if not stat.S_ISREG(sums.st_mode):
            return 'release SHA256SUMS is not a regular file'
        if os.path.lexists(release / '.git'):
            return 'release folder is a git worktree'
        return None
    return 'uploader is not in an allowlisted release root'


def real_credentials_refusal(module=None):
    """None when the account's own OAuth file may be loaded from here, else why not."""
    if real_write_refusal(module) is None:
        return None
    root, module = _resolved(module)
    if module == root / READ_ONLY_CHECKOUT:
        return None
    return 'uploader is not an allowlisted release or ' + str(root / READ_ONLY_CHECKOUT)


def check_real_write(url):
    """Stop a write to the real endpoint before any byte leaves; loopback test servers pass."""
    if _loopback(url):
        return
    reason = real_write_refusal()
    if reason:
        raise Stop('REAL_DRIVE_WRITE_FORBIDDEN_OUTSIDE_RUNTIME', reason)


def real_credentials(path):
    """Is `path` the account's own OAuth file? Uses the passwd home, so a temporary HOME
    cannot hide it. Only stat is used: the file is never opened here."""
    try:
        home = Path(pwd.getpwuid(os.geteuid()).pw_dir)
    except KeyError:
        return True
    real = home / PurePosixPath(DEFAULT_CREDENTIALS).relative_to('~')
    try:
        if path.resolve() == real.resolve():
            return True
        return os.path.lexists(path) and os.path.lexists(real) and os.path.samefile(path, real)
    except OSError:
        return True


def _origin(url):
    parsed = urllib.parse.urlsplit(url)
    return (parsed.scheme, parsed.hostname, parsed.port)


def inside_repo(path):
    try:
        return Path(path).resolve().is_relative_to(REPO)
    except OSError:
        return True


def _cert_verify_failed(error):
    spec = importlib.util.spec_from_file_location('pinned_python_tls', Path(__file__).resolve().with_name('pinned_python.py'))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.certificate_verification_failed(error)


class Http:
    def __init__(self, timeout=60):
        self.timeout = timeout
        self.opener = urllib.request.build_opener(_NoRedirect)

    def request(self, method, url, headers=None, body=None):
        if method != 'GET' and url != GOOGLE_TOKEN_URI:
            check_real_write(url)  # second line behind DriveApi._write, for any future write path
        request = urllib.request.Request(url, data=body, method=method, headers=headers or {})
        try:
            with self.opener.open(request, timeout=self.timeout) as response:
                return response.status, dict(response.headers), response.read()
        except urllib.error.HTTPError as error:
            try:
                data = error.read()
            except (OSError, http.client.HTTPException):
                data = b''
            return error.code, dict(error.headers or {}), data
        except (urllib.error.URLError, http.client.HTTPException, OSError, ValueError) as error:
            raise Transport('CERTIFICATE_VERIFY_FAILED' if _cert_verify_failed(error) else type(error).__name__) from None


def _google_reason(raw):
    """Short error reason from a Google error body; never echoes request data."""
    try:
        value = json.loads(raw)
    except ValueError:
        return ''
    error = value.get('error') if isinstance(value, dict) else None
    if isinstance(error, str):
        return error[:80]
    if isinstance(error, dict):
        return str(error.get('status') or error.get('message') or '')[:200]
    return ''


def load_credentials(path):
    """Refresh-token file outside the repo, regular, owned by us, mode 0600 in a 0700 folder."""
    path = Path(os.path.expanduser(str(path or DEFAULT_CREDENTIALS)))
    if not path.is_absolute():
        raise Stop('CREDENTIALS_PATH_NOT_ABSOLUTE')
    if real_credentials(path):
        reason = real_credentials_refusal()
        if reason:
            raise Stop('REAL_CREDENTIALS_FORBIDDEN_OUTSIDE_RUNTIME', reason)
    if inside_repo(path):
        raise Stop('CREDENTIALS_INSIDE_REPO')
    try:
        folder = os.stat(path.parent)
    except OSError as error:
        raise Stop('CREDENTIALS_UNREADABLE', type(error).__name__) from None
    if stat.S_IMODE(folder.st_mode) != 0o700 or folder.st_uid != os.geteuid():
        raise Stop('CREDENTIALS_FOLDER_NOT_0700', 'folder mode ' + oct(stat.S_IMODE(folder.st_mode)))
    try:
        info = os.lstat(path)
    except OSError as error:
        raise Stop('CREDENTIALS_UNREADABLE', type(error).__name__) from None
    if stat.S_ISLNK(info.st_mode):
        raise Stop('CREDENTIALS_SYMLINK')
    if not stat.S_ISREG(info.st_mode):
        raise Stop('CREDENTIALS_NOT_REGULAR_FILE')
    if stat.S_IMODE(info.st_mode) != 0o600:
        raise Stop('CREDENTIALS_MODE_NOT_0600', 'mode ' + oct(stat.S_IMODE(info.st_mode)))
    if info.st_uid != os.geteuid():
        raise Stop('CREDENTIALS_OWNER_MISMATCH')
    try:
        fd = os.open(path, os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0))
    except OSError as error:
        raise Stop('CREDENTIALS_UNREADABLE', type(error).__name__) from None
    with os.fdopen(fd, 'rb') as handle:
        again = os.fstat(handle.fileno())
        if (again.st_ino, again.st_dev) != (info.st_ino, info.st_dev) or stat.S_IMODE(again.st_mode) != 0o600:
            raise Stop('CREDENTIALS_CHANGED_WHILE_OPENING')
        raw = handle.read(65536)
    try:
        value = json.loads(raw)
    except ValueError:
        raise Stop('CREDENTIALS_INVALID', 'not JSON') from None
    if not isinstance(value, dict):
        raise Stop('CREDENTIALS_INVALID', 'not an object')
    for key in CREDENTIAL_KEYS:
        if not isinstance(value.get(key), str) or not value[key]:
            raise Stop('CREDENTIALS_INVALID', 'missing ' + key)
    if DRIVE_SCOPE not in value['scope'].split():
        raise Stop('CREDENTIALS_SCOPE_NOT_DRIVE', 'scope must be ' + DRIVE_SCOPE)
    allowed_endpoint(value['token_uri'], GOOGLE_TOKEN_URI)
    return {key: value[key] for key in CREDENTIAL_KEYS}


class Auth:
    def __init__(self, credentials, http):
        self.credentials, self.http = credentials, http
        self.token_uri = allowed_endpoint(credentials['token_uri'], GOOGLE_TOKEN_URI)
        self.secrets = [credentials['client_secret'], credentials['refresh_token']]
        self.access_token, self.expires_at = None, 0.0

    def redact(self, text):
        text = str(text)
        for value in self.secrets:
            if value:
                text = text.replace(value, '[REDACTED]')
        return text

    def refresh(self):
        body = urllib.parse.urlencode({'grant_type': 'refresh_token', **{
            key: self.credentials[key] for key in ('client_id', 'client_secret', 'refresh_token')}}).encode()
        try:
            status, _, raw = self.http.request('POST', self.token_uri,
                                               {'Content-Type': 'application/x-www-form-urlencoded'}, body)
        except Transport as error:
            raise Stop('TOKEN_REFRESH_TRANSPORT', str(error)) from None
        if status != 200:
            raise Stop('TOKEN_REFRESH_REJECTED', f'HTTP {status} {_google_reason(raw)}')
        try:
            value = json.loads(raw)
        except ValueError:
            raise Stop('TOKEN_REFRESH_INVALID', 'not JSON') from None
        token = value.get('access_token') if isinstance(value, dict) else None
        if not isinstance(token, str) or not token:
            raise Stop('TOKEN_REFRESH_INVALID', 'no access_token')
        scopes = str(value.get('scope', '')).split()
        if DRIVE_SCOPE not in scopes:
            raise Stop('TOKEN_SCOPE_MISSING', 'refresh token lacks ' + DRIVE_SCOPE)
        self.access_token = token
        self.secrets.append(token)
        expires = value.get('expires_in')
        self.expires_at = time.monotonic() + (float(expires) if isinstance(expires, (int, float)) else 3000) - 120

    def header(self):
        if not self.access_token or time.monotonic() >= self.expires_at:
            self.refresh()
        return {'Authorization': 'Bearer ' + self.access_token}


class DriveApi:
    def __init__(self, auth, http, api_base=GOOGLE_API_BASE, read_retries=3, backoff=1.0):
        self.auth, self.http, self.base = auth, http, api_base.rstrip('/')
        self.read_retries, self.backoff = read_retries, backoff
        self.writes_sent = 0

    def _url(self, path, params=None):
        return self.base + path + ('?' + urllib.parse.urlencode(params) if params else '')

    def _read(self, url):
        """GET with bounded retries; reads are safe to repeat."""
        refreshed, last = False, ''
        for attempt in range(self.read_retries + 1):
            if attempt:
                time.sleep(self.backoff * attempt)
            try:
                status, headers, raw = self.http.request('GET', url, self.auth.header())
            except Transport as error:
                last = 'transport ' + str(error)
                continue
            if status == 200:
                return raw
            if status == 401 and not refreshed:
                refreshed = True
                self.auth.access_token = None
                continue
            if status == 429 or status >= 500:
                last = f'HTTP {status} {_google_reason(raw)}'
                continue
            raise Stop('DRIVE_READ_REJECTED', f'HTTP {status} {_google_reason(raw)}')
        raise Stop('DRIVE_READ_FAILED', last)

    def _json(self, raw, code):
        try:
            value = json.loads(raw)
        except ValueError:
            raise Stop(code, 'not JSON') from None
        if not isinstance(value, dict):
            raise Stop(code, 'not an object')
        return value

    def metadata(self, file_id, fields=FILE_FIELDS):
        # `fields` lets a read-only caller (drive-batch-receipt) also ask for sha256Checksum; writes keep FILE_FIELDS.
        raw = self._read(self._url('/drive/v3/files/' + file_id, {'fields': fields, 'supportsAllDrives': 'true'}))
        value = self._json(raw, 'METADATA_INVALID')
        if value.get('id') != file_id:
            raise Stop('METADATA_ID_MISMATCH', file_id)
        return value

    def download(self, file_id):
        return self._read(self._url('/drive/v3/files/' + file_id, {'alt': 'media', 'supportsAllDrives': 'true'}))

    def list_children(self, parent, fields=FILE_FIELDS):
        """Complete child listing of one folder; every page, no silent truncation."""
        rows, seen_ids, seen_tokens, token = [], set(), set(), None
        for _ in range(MAX_LIST_PAGES):
            params = {'q': f"'{parent}' in parents and trashed = false", 'pageSize': str(LIST_PAGE_SIZE),
                      'fields': 'nextPageToken,incompleteSearch,files(' + fields + ')',
                      'supportsAllDrives': 'true', 'includeItemsFromAllDrives': 'true', 'spaces': 'drive'}
            if token:
                params['pageToken'] = token
            value = self._json(self._read(self._url('/drive/v3/files', params)), 'LIST_INVALID')
            if value.get('incompleteSearch'):
                raise Stop('LIST_INCOMPLETE', parent)
            files = value.get('files')
            if not isinstance(files, list):
                raise Stop('LIST_INVALID', parent)
            for row in files:
                if not isinstance(row, dict) or not isinstance(row.get('id'), str) or not isinstance(row.get('name'), str):
                    raise Stop('LIST_INVALID_ROW', parent)
                if row['id'] in seen_ids:
                    raise Stop('LIST_DUPLICATE_ID', parent)
                if parent not in (row.get('parents') or []):
                    raise Stop('LIST_ROW_OUTSIDE_PARENT', parent)
                seen_ids.add(row['id'])
                if not row.get('trashed'):
                    rows.append(row)
            token = value.get('nextPageToken')
            if not token:
                return rows
            if token in seen_tokens:
                raise Stop('LIST_PAGE_TOKEN_REPEATED', parent)
            seen_tokens.add(token)
        raise Stop('LIST_TOO_MANY_PAGES', parent)

    def _write(self, method, url, headers, body):
        """Send one write exactly once. Unknown outcome is never resent."""
        check_real_write(url)
        check_real_write(self.base)
        auth = self.auth.header()
        if _origin(url) != _origin(self.base):
            raise Stop('WRITE_URL_OUTSIDE_API', '')
        self.writes_sent += 1
        try:
            status, response_headers, raw = self.http.request(method, url, {**auth, **headers}, body)
        except Transport as error:
            raise Unknown('transport ' + str(error)) from None
        if 200 <= status < 300:
            return status, response_headers, raw
        if 400 <= status < 500 and status != 408:
            raise Rejected(status, _google_reason(raw))
        raise Unknown(f'HTTP {status} {_google_reason(raw)}')

    def create_folder(self, name, parent):
        body = json.dumps({'name': name, 'mimeType': FOLDER_MIME, 'parents': [parent]}).encode()
        _, _, raw = self._write('POST', self._url('/drive/v3/files', {'fields': FILE_FIELDS, 'supportsAllDrives': 'true'}),
                                {'Content-Type': 'application/json; charset=UTF-8'}, body)
        try:
            value = json.loads(raw)
        except ValueError:
            raise Unknown('create folder response not JSON') from None
        if not isinstance(value, dict) or not isinstance(value.get('id'), str) or not ID_RE.match(value['id']):
            raise Unknown('create folder response has no id')
        return value

    def update(self, file_id, mime, data):
        """Same-ID media update; the session start changes nothing, the byte PUT replaces content.

        No name, parents or other metadata are sent (never rename or move)."""
        start = self._url('/upload/drive/v3/files/' + file_id, {'uploadType': 'resumable', 'fields': FILE_FIELDS,
                                                               'supportsAllDrives': 'true'})
        try:
            _, headers, _ = self._write('PATCH', start, {'Content-Type': 'application/json; charset=UTF-8',
                                                        'X-Upload-Content-Type': mime,
                                                        'X-Upload-Content-Length': str(len(data))}, b'{}')
        except Unknown as error:
            raise Rejected(0, 'session start failed: ' + str(error)) from None
        location = {key.lower(): value for key, value in headers.items()}.get('location')
        if not location or _origin(location) != _origin(self.base):
            raise Rejected(0, 'session start returned no usable location')
        _, _, raw = self._write('PUT', location, {'Content-Type': mime, 'Content-Length': str(len(data))}, data)
        try:
            value = json.loads(raw)
        except ValueError:
            raise Unknown('update response not JSON') from None
        if not isinstance(value, dict) or value.get('id') != file_id:
            raise Unknown('update response id mismatch')
        return value

    def upload(self, name, parent, mime, data):
        """Resumable upload: the session start creates nothing; the byte PUT creates the file."""
        metadata = json.dumps({'name': name, 'parents': [parent], 'mimeType': mime}).encode()
        start = self._url('/upload/drive/v3/files', {'uploadType': 'resumable', 'fields': FILE_FIELDS,
                                                    'supportsAllDrives': 'true'})
        try:
            _, headers, _ = self._write('POST', start, {'Content-Type': 'application/json; charset=UTF-8',
                                                       'X-Upload-Content-Type': mime,
                                                       'X-Upload-Content-Length': str(len(data))}, metadata)
        except Unknown as error:
            # No bytes were sent: a resumable session start never creates a file.
            raise Rejected(0, 'session start failed: ' + str(error)) from None
        location = {key.lower(): value for key, value in headers.items()}.get('location')
        if not location or _origin(location) != _origin(self.base):
            raise Rejected(0, 'session start returned no usable location')
        _, _, raw = self._write('PUT', location, {'Content-Type': mime, 'Content-Length': str(len(data))}, data)
        try:
            value = json.loads(raw)
        except ValueError:
            raise Unknown('upload response not JSON') from None
        if not isinstance(value, dict) or not isinstance(value.get('id'), str) or not ID_RE.match(value['id']):
            raise Unknown('upload response has no id')
        return value


def load_manifest(path):
    try:
        raw = Path(path).read_bytes()
        manifest = json.loads(raw)
    except (OSError, ValueError) as error:
        raise Stop('MANIFEST_UNREADABLE', type(error).__name__) from None
    if not isinstance(manifest, dict):
        raise Stop('MANIFEST_INVALID', 'not an object')
    root = manifest.get('allowed_root')
    if not isinstance(root, str) or not ID_RE.match(root):
        raise Stop('MANIFEST_ALLOWED_ROOT_INVALID')
    files = manifest.get('files')
    if not isinstance(files, list) or not files:
        raise Stop('MANIFEST_FILES_EMPTY')
    op_mode = any(isinstance(row, dict) and 'operation' in row for row in files)
    extra = manifest.get('extra_roots', [])
    if not op_mode and ('extra_roots' in manifest or 'before_dir' in manifest):
        raise Stop('MANIFEST_FEED_KEYS_WITHOUT_OPERATIONS')
    if not isinstance(extra, list) or any(not isinstance(item, str) or not ID_RE.match(item) or item == root
                                          for item in extra) or len(set(extra)) != len(extra):
        raise Stop('MANIFEST_EXTRA_ROOTS_INVALID')
    before_dir = manifest.get('before_dir')
    if before_dir is not None and (not isinstance(before_dir, str) or not Path(before_dir).is_absolute()):
        raise Stop('MANIFEST_BEFORE_DIR_INVALID')
    seen = set()
    for index, row in enumerate(files):
        if not isinstance(row, dict):
            raise Stop('MANIFEST_ROW_INVALID')
        if op_mode:
            check_operation_row(row, index, len(files), root, extra)
        relative = row.get('relative_path')
        if not isinstance(relative, str) or not relative or relative.startswith('/') or '\\' in relative:
            raise Stop('MANIFEST_RELATIVE_PATH_INVALID', str(relative))
        parts = relative.split('/')
        if any(part in ('', '.', '..') for part in parts):
            raise Stop('MANIFEST_RELATIVE_PATH_INVALID', relative)
        key = (row.get('root', root), relative)
        if key in seen:
            raise Stop('MANIFEST_DUPLICATE_PATH', relative)
        seen.add(key)
        if type(row.get('bytes')) is not int or row['bytes'] < 0 or not SHA_RE.match(str(row.get('sha256', ''))):
            raise Stop('MANIFEST_ROW_INVALID', relative)
        if row.get('mime') != (op_mime_for(relative) if op_mode else mime_for(relative)):
            raise Stop('MANIFEST_MIME_MISMATCH', relative)
        if not isinstance(row.get('local_path'), str):
            raise Stop('MANIFEST_ROW_INVALID', relative)
    return manifest


def check_operation_row(row, index, count, root, extra):
    relative = str(row.get('relative_path'))
    operation = row.get('operation')
    if operation not in OPERATIONS:
        raise Stop('MANIFEST_OPERATION_INVALID', relative)
    if row.get('root', root) not in (root, *extra):
        raise Stop('MANIFEST_ROOT_NOT_ALLOWED', relative)
    if type(row.get('publish_last')) is not bool or row['publish_last'] != (index == count - 1 and row['publish_last']):
        raise Stop('MANIFEST_PUBLISH_LAST_INVALID', relative)
    if operation in ('update_existing_id', 'existing_id_exact'):
        if not isinstance(row.get('file_id'), str) or not ID_RE.match(row['file_id']):
            raise Stop('MANIFEST_FILE_ID_INVALID', relative)
    elif 'file_id' in row:
        raise Stop('MANIFEST_FILE_ID_UNEXPECTED', relative)
    expected = row.get('expected_before_sha256')
    if expected is not None and (operation not in ('update_existing_id', 'existing_id_exact')
                                 or not SHA_RE.match(str(expected))):
        raise Stop('MANIFEST_EXPECTED_BEFORE_INVALID', relative)


def read_local(row):
    path = Path(row['local_path'])
    try:
        if path.is_symlink() or not path.is_file():
            raise Stop('LOCAL_FILE_MISSING_OR_SYMLINK', row['relative_path'])
        data = path.read_bytes()
    except OSError as error:
        raise Stop('LOCAL_FILE_UNREADABLE', row['relative_path'] + ' ' + type(error).__name__) from None
    if len(data) != row['bytes'] or digest(data) != row['sha256']:
        raise Stop('LOCAL_BYTES_DRIFT', row['relative_path'])
    return data


class Uploader:
    def __init__(self, drive, root, before_dir=None):
        self.drive, self.root = drive, root
        self.listings, self.created, self.files = {}, [], []
        self.folders, self.op_mode, self.before_dir = [], False, before_dir

    def children(self, parent, fresh=False):
        if fresh or parent not in self.listings:
            self.listings[parent] = self.drive.list_children(parent)
        return self.listings[parent]

    def check_root(self, root=None):
        root = root or self.root
        meta = self.drive.metadata(root)
        if meta.get('mimeType') != FOLDER_MIME or meta.get('trashed'):
            raise Stop('ALLOWED_ROOT_NOT_A_FOLDER', root)

    def note_folder(self, relative, file_id, parent, name, root, operation):
        if self.op_mode and not any(row['root'] == root and row['relative_path'] == relative for row in self.folders):
            self.folders.append({'relative_path': relative, 'file_id': file_id, 'parent_id': parent, 'name': name,
                                 'root': root, 'operation': operation, 'mime_type': FOLDER_MIME})
        return file_id

    def ensure_folder(self, name, parent, relative, root=None):
        root = root or self.root
        same = [row for row in self.children(parent) if row['name'] == name]
        if len(same) > 1:
            raise Stop('FOLDER_NAME_AMBIGUOUS', relative)
        if same:
            meta = self.drive.metadata(same[0]['id'])
            if meta.get('mimeType') != FOLDER_MIME or meta.get('name') != name \
                    or meta.get('parents') != [parent] or meta.get('trashed'):
                raise Stop('FOLDER_NAME_CONFLICT', relative)
            return self.note_folder(relative, meta['id'], parent, name, root, 'REUSED')
        intent = {'kind': 'folder', 'name': name, 'parent_id': parent, 'relative_path': relative}
        try:
            value = self.drive.create_folder(name, parent)
        except Rejected as error:
            raise Stop('FOLDER_CREATE_REJECTED', f'{relative}: HTTP {error.status} {error.reason}') from None
        except Unknown as error:
            raise Stop('FOLDER_CREATE_UNKNOWN', f'{relative}: {error}', unknown=intent) from None
        self.created.append({**intent, 'file_id': value['id']})
        meta = self.drive.metadata(value['id'])
        if meta.get('mimeType') != FOLDER_MIME or meta.get('name') != name or meta.get('parents') != [parent]:
            raise Stop('FOLDER_CREATE_READBACK_MISMATCH', relative)
        same = [row for row in self.children(parent, fresh=True) if row['name'] == name]
        if len(same) != 1 or same[0]['id'] != value['id']:
            raise Stop('FOLDER_DUPLICATE_AFTER_CREATE', relative)
        return self.note_folder(relative, value['id'], parent, name, root, 'CREATED')

    def verify(self, file_id, name, parent, row):
        meta = self.drive.metadata(file_id)
        if meta.get('name') != name or meta.get('parents') != [parent] or meta.get('trashed'):
            raise Stop('READBACK_SCOPE_MISMATCH', row['relative_path'])
        if meta.get('mimeType') != row['mime']:
            raise Stop('READBACK_MIME_MISMATCH', f"{row['relative_path']}: {meta.get('mimeType')}")
        if str(meta.get('size')) != str(row['bytes']):
            raise Stop('READBACK_BYTES_MISMATCH', row['relative_path'])
        raw = self.drive.download(file_id)
        if len(raw) != row['bytes'] or digest(raw) != row['sha256']:
            raise Stop('READBACK_SHA_MISMATCH', row['relative_path'])
        return meta['mimeType'], digest(raw)

    def one(self, name, parent, row):
        """Matching name in a verified parent: (file_id, sha) or None, ambiguity stops."""
        same = [item for item in self.children(parent) if item['name'] == name]
        if len(same) > 1:
            raise Stop('FILE_NAME_AMBIGUOUS', f"{row['relative_path']}: {name}")
        if not same:
            return None
        if same[0].get('mimeType') == FOLDER_MIME:
            raise Stop('FILE_NAME_IS_FOLDER', f"{row['relative_path']}: {name}")
        return same[0]['id'], digest(self.drive.download(same[0]['id']))

    def place(self, row, data):
        parts = row['relative_path'].split('/')
        parent = self.root
        for index, part in enumerate(parts[:-1]):
            parent = self.ensure_folder(part, parent, '/'.join(parts[:index + 1]))
        name = parts[-1]
        existing = self.one(name, parent, row)
        if existing and existing[1] == row['sha256']:
            return self.receipt_row(row, existing[0], name, parent, 'REUSED')
        if existing:
            name = version_name(name, row['sha256'])
            versioned = self.one(name, parent, row)
            if versioned and versioned[1] == row['sha256']:
                return self.receipt_row(row, versioned[0], name, parent, 'REUSED')
            if versioned:
                raise Stop('VERSION_NAME_HOLDS_OTHER_BYTES', f"{row['relative_path']}: {name}")
        intent = {'kind': 'file', 'name': name, 'parent_id': parent, 'relative_path': row['relative_path']}
        try:
            value = self.drive.upload(name, parent, row['mime'], data)
        except Rejected as error:
            raise Stop('UPLOAD_REJECTED', f"{row['relative_path']}: HTTP {error.status} {error.reason}") from None
        except Unknown as error:
            raise Stop('UPLOAD_RESULT_UNKNOWN', f"{row['relative_path']}: {error}", unknown=intent) from None
        self.created.append({**intent, 'file_id': value['id']})
        result = self.receipt_row(row, value['id'], name, parent, 'CREATED')
        same = [item for item in self.children(parent, fresh=True) if item['name'] == name]
        if len(same) != 1 or same[0]['id'] != value['id']:
            raise Stop('FILE_DUPLICATE_AFTER_CREATE', row['relative_path'])
        return result

    def receipt_row(self, row, file_id, name, parent, operation, before=None):
        mime, readback = self.verify(file_id, name, parent, row)
        value = {'relative_path': row['relative_path'], 'file_id': file_id, 'parent_id': parent,
                 'bytes': row['bytes'], 'sha256': row['sha256'], 'readback_sha256': readback,
                 'operation': operation, 'mime_type': mime}
        if self.op_mode:
            value.update(root=row.get('root', self.root), name=name, requested_operation=row['operation'],
                         before_sha256=before)
        return value

    def save_before(self, raw):
        if not self.before_dir:
            return
        target = Path(self.before_dir) / digest(raw)
        target.parent.mkdir(parents=True, exist_ok=True)
        if target.exists():
            if target.is_symlink() or target.read_bytes() != raw:
                raise Stop('BEFORE_RAW_CONFLICT', target.name)
            return
        with open(target, 'xb') as handle:
            handle.write(raw)
            handle.flush()
            os.fsync(handle.fileno())

    def place_operation(self, row, data):
        """Feed mode: one fixed operation per row, never a version name."""
        root = row.get('root', self.root)
        parts = row['relative_path'].split('/')
        parent = root
        for index, part in enumerate(parts[:-1]):
            parent = self.ensure_folder(part, parent, '/'.join(parts[:index + 1]), root)
        name, operation, relative = parts[-1], row['operation'], row['relative_path']
        same = [item for item in self.children(parent) if item['name'] == name]
        if len(same) > 1:
            raise Stop('FILE_NAME_AMBIGUOUS', f'{relative}: {name}')
        if same and same[0].get('mimeType') == FOLDER_MIME:
            raise Stop('FILE_NAME_IS_FOLDER', f'{relative}: {name}')
        pinned = operation in ('update_existing_id', 'existing_id_exact')
        if pinned and (not same or same[0]['id'] != row['file_id']):
            raise Stop('EXISTING_ID_NOT_UNIQUE_SAME_NAME', relative)
        if not same:
            intent = {'kind': 'file', 'name': name, 'parent_id': parent, 'relative_path': relative}
            try:
                value = self.drive.upload(name, parent, row['mime'], data)
            except Rejected as error:
                raise Stop('UPLOAD_REJECTED', f'{relative}: HTTP {error.status} {error.reason}') from None
            except Unknown as error:
                raise Stop('UPLOAD_RESULT_UNKNOWN', f'{relative}: {error}', unknown=intent) from None
            self.created.append({**intent, 'file_id': value['id']})
            result = self.receipt_row(row, value['id'], name, parent, 'CREATED')
            again = [item for item in self.children(parent, fresh=True) if item['name'] == name]
            if len(again) != 1 or again[0]['id'] != value['id']:
                raise Stop('FILE_DUPLICATE_AFTER_CREATE', relative)
            return result
        file_id = same[0]['id']
        meta = self.drive.metadata(file_id)
        if meta.get('name') != name or meta.get('parents') != [parent] or meta.get('trashed'):
            raise Stop('EXISTING_SCOPE_MISMATCH', relative)
        if meta.get('mimeType') != row['mime']:
            raise Stop('EXISTING_MIME_MISMATCH', f"{relative}: {meta.get('mimeType')}")
        before_raw = self.drive.download(file_id)
        before = digest(before_raw)
        if row.get('expected_before_sha256') and before != row['expected_before_sha256']:
            raise Stop('BEFORE_SHA_MISMATCH', relative)
        if before == row['sha256']:
            return self.receipt_row(row, file_id, name, parent, 'REUSED', before)
        if operation in ('create_or_reuse_exact', 'existing_id_exact'):
            raise Stop('SAME_NAME_DIFFERENT_BYTES', relative)
        self.save_before(before_raw)
        intent = {'kind': 'file_update', 'name': name, 'parent_id': parent, 'relative_path': relative,
                  'file_id': file_id, 'before_sha256': before}
        try:
            self.drive.update(file_id, row['mime'], data)
        except Rejected as error:
            raise Stop('UPDATE_REJECTED', f'{relative}: HTTP {error.status} {error.reason}') from None
        except Unknown as error:
            raise Stop('UPDATE_RESULT_UNKNOWN', f'{relative}: {error}', unknown=intent) from None
        self.created.append(intent)
        result = self.receipt_row(row, file_id, name, parent, 'UPDATED', before)
        again = [item for item in self.children(parent, fresh=True) if item['name'] == name]
        if len(again) != 1 or again[0]['id'] != file_id:
            raise Stop('FILE_DUPLICATE_AFTER_UPDATE', relative)
        return result

    def run(self, rows, payloads, extra_roots=()):
        self.op_mode = any('operation' in row for row in rows)
        self.check_root()
        for root in extra_roots:
            self.check_root(root)
        for row in rows:
            key = (row.get('root', self.root), row['relative_path'])
            self.files.append(self.place_operation(row, payloads[key]) if self.op_mode
                              else self.place(row, payloads[key]))
        if self.op_mode:
            return {'status': 'DONE', 'files': self.files, 'folders': self.folders}
        return {'status': 'DONE', 'files': self.files}


def stopped_receipt(error, uploader=None, redact=str):
    created = list(uploader.created) if uploader else []
    if error.unknown:
        state = 'UNKNOWN'
    elif created:
        state = 'CONFIRMED_PARTIAL'
    else:
        state = 'NOT_WRITTEN'
    value = {'status': 'STOPPED', 'write_state': state, 'error': error.code, 'error_detail': redact(error.detail),
             'files': list(uploader.files) if uploader else [], 'created': created, 'unknown_write': error.unknown}
    if uploader and uploader.op_mode:
        value['folders'] = list(uploader.folders)
    return value


def write_receipt(path, value):
    """Atomic, never replaces an existing receipt."""
    path = Path(path)
    temp = path.with_name('.' + path.name + '.' + secrets.token_hex(6) + '.tmp')
    with open(temp, 'x') as handle:
        handle.write(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
        handle.flush()
        os.fsync(handle.fileno())
    try:
        os.link(temp, path)
    finally:
        os.unlink(temp)


def upload_main(args):
    receipt = Path(args.receipt).resolve() if args.receipt else None
    if receipt and (receipt.exists() or receipt.is_symlink()):
        print('drive-api-uploader: RECEIPT_EXISTS ' + str(receipt), file=sys.stderr)
        return EXIT_NOT_WRITTEN
    uploader, auth = None, None

    def finish(value):
        if receipt is None:
            print(json.dumps(value, ensure_ascii=False), file=sys.stderr)
        else:
            try:
                write_receipt(receipt, value)
            except OSError as error:
                # Keep the evidence on stderr; a lost receipt is never a DONE.
                print('drive-api-uploader: RECEIPT_WRITE_FAILED ' + type(error).__name__, file=sys.stderr)
                print(json.dumps(value, ensure_ascii=False), file=sys.stderr)
                if value['status'] == 'DONE' or value['write_state'] != 'NOT_WRITTEN':
                    return EXIT_READBACK
                return EXIT_NOT_WRITTEN
        print(json.dumps({'status': value['status'], 'write_state': value.get('write_state', 'DONE'),
                          'error': value.get('error'), 'files': len(value['files']),
                          'receipt': str(receipt) if receipt else None}, ensure_ascii=False))
        if value['status'] == 'DONE':
            return EXIT_DONE
        return EXIT_NOT_WRITTEN if value['write_state'] == 'NOT_WRITTEN' else EXIT_READBACK

    try:
        manifest = load_manifest(args.manifest)
        listed = manifest.get('receipt')
        if listed is not None:
            if receipt is None:
                receipt = Path(listed).resolve()
                if receipt.exists() or receipt.is_symlink():
                    print('drive-api-uploader: RECEIPT_EXISTS ' + str(receipt), file=sys.stderr)
                    return EXIT_NOT_WRITTEN
            elif Path(listed).resolve() != receipt:
                raise Stop('MANIFEST_RECEIPT_PATH_MISMATCH')
        api_base = allowed_endpoint(args.api_base, GOOGLE_API_BASE)
        check_real_write(api_base)  # before the OAuth file is opened or a token is requested
        payloads = {(row.get('root', manifest['allowed_root']), row['relative_path']): read_local(row)
                    for row in manifest['files']}
        credentials = load_credentials(args.credentials)
        http = Http(timeout=args.timeout)
        auth = Auth(credentials, http)
        auth.header()
        uploader = Uploader(DriveApi(auth, http, api_base, args.read_retries, args.backoff), manifest['allowed_root'],
                            manifest.get('before_dir'))
        uploader.op_mode = any('operation' in row for row in manifest['files'])
        return finish(uploader.run(manifest['files'], payloads, manifest.get('extra_roots', [])))
    except Stop as error:
        return finish(stopped_receipt(error, uploader, auth.redact if auth else str))
    except Exception as error:  # a bug must not look like a clean "nothing written"
        sent = uploader is not None and uploader.drive.writes_sent > 0
        stop = Stop('UNEXPECTED_' + type(error).__name__, '', unknown={'kind': 'unexpected_error'} if sent else None)
        return finish(stopped_receipt(stop, uploader, auth.redact if auth else str))


def _client_secrets(path):
    try:
        value = json.loads(Path(path).read_bytes())
    except (OSError, ValueError) as error:
        raise Stop('CLIENT_SECRETS_UNREADABLE', type(error).__name__) from None
    client = value.get('installed') if isinstance(value, dict) else None
    if not isinstance(client, dict):
        raise Stop('CLIENT_SECRETS_NOT_INSTALLED_APP', 'download the JSON of a "Desktop app" OAuth client')
    if not all(isinstance(client.get(key), str) and client[key] for key in ('client_id', 'client_secret')):
        raise Stop('CLIENT_SECRETS_INVALID')
    return client['client_id'], client['client_secret']


def authorize_main(args):
    """First-time consent: loopback redirect + PKCE, scope drive only, writes the 0600 file."""
    try:
        out = Path(os.path.expanduser(args.out))
        if not out.is_absolute() or inside_repo(out):
            raise Stop('OUT_PATH_MUST_BE_ABSOLUTE_AND_OUTSIDE_REPO')
        if out.exists() or out.is_symlink():
            raise Stop('OUT_PATH_EXISTS')
        if not out.parent.exists():
            os.makedirs(out.parent, mode=0o700)
            os.chmod(out.parent, 0o700)
        if stat.S_IMODE(os.stat(out.parent).st_mode) != 0o700:
            raise Stop('OUT_FOLDER_NOT_0700', str(out.parent))
        auth_uri = allowed_endpoint(args.auth_uri, GOOGLE_AUTH_URI)
        token_uri = allowed_endpoint(args.token_uri, GOOGLE_TOKEN_URI)
        client_id, client_secret = _client_secrets(args.client_secrets)
        verifier = secrets.token_urlsafe(64)
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b'=').decode()
        state = secrets.token_urlsafe(24)
        received = {}

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
                if 'state' in query or 'error' in query:
                    received.update({key: values[0] for key, values in query.items()})
                self.send_response(200)
                self.send_header('Content-Type', 'text/plain; charset=utf-8')
                self.end_headers()
                self.wfile.write('授權已收到，可以關閉這個分頁，回到終端機。\n'.encode())

            def log_message(self, *args):
                pass

        server = http.server.HTTPServer(('127.0.0.1', args.port), Handler)
        server.timeout = 1
        redirect = f'http://127.0.0.1:{server.server_address[1]}/'
        url = auth_uri + '?' + urllib.parse.urlencode({
            'client_id': client_id, 'redirect_uri': redirect, 'response_type': 'code', 'scope': DRIVE_SCOPE,
            'access_type': 'offline', 'prompt': 'consent', 'state': state,
            'code_challenge': challenge, 'code_challenge_method': 'S256'})
        print('在瀏覽器打開下面網址並同意（只要求 Google Drive 權限）：\n' + url, file=sys.stderr, flush=True)
        if not args.no_browser:
            try:
                import webbrowser
                webbrowser.open(url)
            except Exception:
                pass
        deadline = time.monotonic() + args.wait
        try:
            while not received and time.monotonic() < deadline:
                server.handle_request()
        finally:
            server.server_close()
        if not received:
            raise Stop('AUTHORIZE_TIMEOUT')
        if received.get('error'):
            raise Stop('AUTHORIZE_DENIED', received['error'][:80])
        if received.get('state') != state or not received.get('code'):
            raise Stop('AUTHORIZE_STATE_MISMATCH')
        body = urllib.parse.urlencode({'grant_type': 'authorization_code', 'code': received['code'],
                                       'client_id': client_id, 'client_secret': client_secret,
                                       'redirect_uri': redirect, 'code_verifier': verifier}).encode()
        try:
            status, _, raw = Http(args.timeout).request('POST', token_uri,
                                                        {'Content-Type': 'application/x-www-form-urlencoded'}, body)
        except Transport as error:
            raise Stop('TOKEN_EXCHANGE_TRANSPORT', str(error)) from None
        if status != 200:
            raise Stop('TOKEN_EXCHANGE_REJECTED', f'HTTP {status} {_google_reason(raw)}')
        try:
            value = json.loads(raw)
        except ValueError:
            raise Stop('TOKEN_EXCHANGE_INVALID') from None
        refresh = value.get('refresh_token') if isinstance(value, dict) else None
        if not isinstance(refresh, str) or not refresh:
            raise Stop('NO_REFRESH_TOKEN', 'revoke the app at myaccount.google.com/permissions and retry')
        if DRIVE_SCOPE not in str(value.get('scope', '')).split():
            raise Stop('TOKEN_SCOPE_MISSING', 'consent did not grant ' + DRIVE_SCOPE)
        record = {'client_id': client_id, 'client_secret': client_secret, 'refresh_token': refresh,
                  'token_uri': token_uri, 'scope': DRIVE_SCOPE}
        fd = os.open(out, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, 'O_NOFOLLOW', 0), 0o600)
        with os.fdopen(fd, 'w') as handle:
            os.fchmod(handle.fileno(), 0o600)
            handle.write(json.dumps(record, indent=2) + '\n')
        print(json.dumps({'status': 'AUTHORIZED', 'credentials': str(out), 'mode': '0600', 'scope': DRIVE_SCOPE}))
        return EXIT_DONE
    except Stop as error:
        detail = error.detail
        print(json.dumps({'status': 'STOPPED', 'error': error.code, 'error_detail': detail}), file=sys.stderr)
        return EXIT_NOT_WRITTEN


def main(argv=None):
    parser = argparse.ArgumentParser(description='Google Drive API raw uploader (JP-21).')
    sub = parser.add_subparsers(dest='command', required=True)
    up = sub.add_parser('upload', help='upload a manifest and write the receipt')
    up.add_argument('--manifest', required=True)
    up.add_argument('--receipt', help='receipt path (default: manifest.receipt)')
    up.add_argument('--credentials', default=DEFAULT_CREDENTIALS, help='OAuth file (default: %(default)s)')
    up.add_argument('--timeout', type=float, default=120)
    up.add_argument('--read-retries', type=int, default=3)
    up.add_argument('--backoff', type=float, default=2.0)
    up.add_argument('--api-base', default=GOOGLE_API_BASE, help=argparse.SUPPRESS)
    au = sub.add_parser('authorize', help='first-time consent; writes the refresh-token file (0600)')
    au.add_argument('--client-secrets', required=True, help='Desktop-app OAuth client JSON from Google Cloud')
    au.add_argument('--out', default=DEFAULT_CREDENTIALS, help='OAuth file to create (default: %(default)s)')
    au.add_argument('--port', type=int, default=0, help='fixed loopback port (for ssh -L); default random')
    au.add_argument('--no-browser', action='store_true')
    au.add_argument('--wait', type=float, default=300)
    au.add_argument('--timeout', type=float, default=60)
    au.add_argument('--auth-uri', default=GOOGLE_AUTH_URI, help=argparse.SUPPRESS)
    au.add_argument('--token-uri', default=GOOGLE_TOKEN_URI, help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    return upload_main(args) if args.command == 'upload' else authorize_main(args)


if __name__ == '__main__':
    sys.exit(main())
