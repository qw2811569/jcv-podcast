"""Read-only Google Drive v3 reader for drive-receive (JP-24). No Codex, no model.

Same interface as the Apps adapter (drive-native-adapter.NativeDrive), so
discover-drive-deliveries / run-drive-receive-tick keep their behaviour and output:
  listing(folder_id, page_token=None) -> {'files': [...], 'next_page_token': None,
                                          'complete': True, 'completeness': 'declared_complete'}
  metadata(file_id) -> {'id', 'title', 'mime_type', 'parent_ids', 'size', 'created_time', 'modified_time', ...}
  raw(metadata) -> original bytes (Google-native documents refused, 4 MiB cap, size must match)
  close()

Transport is the feed's own uploader (lib/drive_api_uploader.py: DriveApi.metadata,
list_children, download; Auth; load_credentials) with the same OAuth file
~/.config/jcv/podcast-drive/oauth.json. This module never opens that file itself and never
prints, logs or stores its content. Listings follow every pageToken and refuse
incompleteSearch; that is the completeness proof, not a bounded top_k scan.

Read-only is enforced below the uploader: the HTTP layer only lets GET through, plus the
single POST that exchanges the refresh token at the credential's token_uri. Any other
request, and every DriveApi write helper, stops before a byte leaves this process.

Reader choice (PODCAST_DRIVE_READER): 'drive-api' (default) or 'codex-apps' (the
previous Apps adapter, kept only as an explicit fallback).
"""
import sys
sys.dont_write_bytecode = True
import importlib.util, os, re
from pathlib import Path

HERE = Path(__file__).resolve().parent
UPLOADER = HERE / 'drive_api_uploader.py'
NATIVE = HERE / 'drive-native-adapter.py'
READER_ENV = 'PODCAST_DRIVE_READER'
READERS = ('drive-api', 'codex-apps')
DEFAULT_READER = 'drive-api'
# Loopback test servers only (the uploader's allowed_endpoint enforces it). None = Google.
API_BASE_ENV = 'DRIVE_API_BASE'
DRIVE_API_BASE = None
FIELDS = 'id,name,mimeType,parents,size,trashed,createdTime,modifiedTime'
RAW_LIMIT = 4 * 1024 * 1024
GOOGLE_NATIVE = 'application/vnd.google-apps.'
FOLDER = 'application/vnd.google-apps.folder'
ID = re.compile(r'[A-Za-z0-9_-]+')


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    value = importlib.util.module_from_spec(spec); spec.loader.exec_module(value); return value


def reader_name(env=None, name=None):
    env = os.environ if env is None else env
    name = name or env.get(READER_ENV) or DEFAULT_READER
    if name not in READERS: raise ValueError('DRIVE_READER_UNKNOWN')
    return name


def open_reader(env=None, name=None):
    """The drive-receive reader: Drive API unless the fallback is named explicitly."""
    if reader_name(env, name) == 'codex-apps':
        return load('drive_native_adapter', NATIVE).NativeDrive()
    return DriveApiReader(env=env)


def _valid_id(value, code):
    if not isinstance(value, str) or not ID.fullmatch(value): raise ValueError(code)
    return value


def normalise(value):
    """Drive v3 file -> the Apps adapter's row shape (title, mime_type, parent_ids, ...)."""
    if not isinstance(value, dict): raise ValueError('DRIVE_API_ROW_INVALID')
    ident = _valid_id(value.get('id'), 'DRIVE_API_ROW_INVALID')
    name, mime, parents = value.get('name'), value.get('mimeType'), value.get('parents')
    if not isinstance(name, str) or not isinstance(mime, str): raise ValueError('DRIVE_API_ROW_INVALID')
    if parents is not None and (not isinstance(parents, list) or any(not isinstance(p, str) for p in parents)):
        raise ValueError('DRIVE_API_ROW_INVALID')
    row = {'id': ident, 'title': name, 'mime_type': mime, 'parent_ids': list(parents or []),
           'file_or_folder': 'folder' if mime == FOLDER else 'file',
           'created_time': value.get('createdTime'), 'modified_time': value.get('modifiedTime')}
    if 'size' in value: row['size'] = value['size']
    return row


class DriveApiReader:
    page_limit = None  # set from the uploader: one more row than a complete listing can hold

    def __init__(self, env=None, *, credentials=None, timeout=60, read_retries=3, backoff=1.0):
        env = os.environ if env is None else env
        self.api = load('drive_api_uploader', UPLOADER)
        api = self.api
        # discover.all_items requires len(files) < page_limit; list_children already
        # refuses anything past MAX_LIST_PAGES pages, so this bound never truncates.
        self.page_limit = api.MAX_LIST_PAGES * api.LIST_PAGE_SIZE + 1
        try:
            base = DRIVE_API_BASE or env.get(API_BASE_ENV) or api.GOOGLE_API_BASE
            base = api.allowed_endpoint(base, api.GOOGLE_API_BASE)
            if base != api.GOOGLE_API_BASE: read_retries, backoff, timeout = 1, 0, min(timeout, 10)
            creds = api.load_credentials(credentials or api.DEFAULT_CREDENTIALS)
            reader = self

            class ReadOnlyHttp(api.Http):
                def request(self, method, url, headers=None, body=None):
                    if not (method == 'GET' or (method == 'POST' and url == reader.auth.token_uri)):
                        raise api.Stop('DRIVE_API_READ_ONLY')
                    return super().request(method, url, headers, body)

            self.http = ReadOnlyHttp(timeout=timeout)
            self.auth = api.Auth(creds, self.http)
            self.drive = api.DriveApi(self.auth, self.http, base, read_retries=read_retries, backoff=backoff)
            self.drive._write = self._refuse_write
        except api.Stop as error:
            raise ValueError(error.code) from None

    @staticmethod
    def _refuse_write(*args, **kwargs):
        raise ValueError('DRIVE_API_READ_ONLY')

    def _call(self, function, *args, **kwargs):
        try:
            return function(*args, **kwargs)
        except self.api.Stop as error:
            # Program-defined code only; Stop.detail (HTTP reason) never leaves this process.
            raise ValueError(error.code) from None

    def listing(self, ident, page_token=None):
        if page_token is not None: raise ValueError('CURSOR_UNSUPPORTED')
        _valid_id(ident, 'INVALID_FOLDER_ID')
        rows = [normalise(row) for row in self._call(self.drive.list_children, ident, fields=FIELDS)]
        if len({row['id'] for row in rows}) != len(rows): raise ValueError('LIST_DUPLICATE_ID')
        return {'files': rows, 'next_page_token': None, 'complete': True, 'completeness': 'declared_complete'}

    def metadata(self, ident):
        _valid_id(ident, 'INVALID_FILE_ID')
        value = normalise(self._call(self.drive.metadata, ident, fields=FIELDS))
        if value['id'] != ident: raise ValueError('METADATA_ID_MISMATCH')
        return value

    def raw(self, meta):
        if not isinstance(meta, dict): raise ValueError('INVALID_FILE_ID')
        if str(meta.get('mime_type', '')).startswith(GOOGLE_NATIVE):
            raise ValueError('NATIVE_DOCUMENT_IS_NOT_ORIGINAL')
        ident = _valid_id(meta.get('id'), 'INVALID_FILE_ID')
        size = meta.get('size')
        try: size = int(size)
        except (TypeError, ValueError): raise ValueError('RAW_SIZE_MISMATCH_OR_LIMIT') from None
        if size < 0 or size > RAW_LIMIT: raise ValueError('RAW_SIZE_MISMATCH_OR_LIMIT')
        raw = self._call(self.drive.download, ident)
        if len(raw) != size: raise ValueError('RAW_SIZE_MISMATCH_OR_LIMIT')
        return raw

    def close(self):
        return None
