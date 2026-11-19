"""Scoped Drive byte exchange, zero model turns.

Two backends share one guarded put/readback contract:
- apps_connector (default, unchanged): the existing Apps transport.
- service_account: the VM's attached service account via the GCE metadata
  server, calling Drive v3 REST directly against a shared drive folder.
"""
import importlib.util
import json
from pathlib import Path
import re
import time
import urllib.error
from urllib.parse import quote, urlencode, urlsplit
import urllib.request
import uuid

# Legacy My Drive folder used by the apps_connector backend only.
CACHE_FOLDER = '1ltyzc0kflbXpT1b-7QyjGjf63-IfLfUQ'
BACKENDS = ('apps_connector', 'service_account')
DRIVE_ID = re.compile(r'[A-Za-z0-9_-]{10,256}')
FILE_ID = re.compile(r'[A-Za-z0-9_-]{1,256}')
API = 'https://www.googleapis.com'
API_HOST = 'www.googleapis.com'
TOKEN_URL = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token'
FOLDER_MIME = 'application/vnd.google-apps.folder'
FIELDS = 'id,name,mimeType,parents,driveId,trashed'
MAX_RESPONSE = 8 * 1024 * 1024
REASONS = {
    'DRIVE_SCOPE_INSUFFICIENT': '正式機 VM 的 access scope 沒有 Drive，要停機加 https://www.googleapis.com/auth/drive（保留 cloud-platform）',
    'DRIVE_API_NOT_ENABLED': 'VM 所屬 GCP project 沒有啟用 Drive API（drive.googleapis.com）',
    'DRIVE_FOLDER_NOT_ACCESSIBLE': '資料夾不存在、服務帳號不是共用雲端硬碟成員，或權限不足以讀寫',
    'DRIVE_NOT_SHARED_DRIVE': '資料夾不在共用雲端硬碟（是個人 My Drive），服務帳號不能在裡面擁有新檔',
    'DRIVE_STORAGE_QUOTA_EXCEEDED': '服務帳號沒有儲存空間；目的地必須是共用雲端硬碟',
    'DRIVE_TOKEN_REJECTED': 'Drive 不接受服務帳號 token',
    'DRIVE_TOKEN_UNAVAILABLE': 'metadata server 拿不到服務帳號 token',
    'DRIVE_REDIRECT_REFUSED': '拒絕跟隨轉址，避免授權外送',
    'DRIVE_AUTH_HOST_DENIED': '授權只送 https://www.googleapis.com/',
    'DRIVE_TRANSPORT_ERROR': '連不上 Drive 或 metadata server',
    'DRIVE_RESPONSE_INVALID': 'Drive 回覆格式不符',
    'DRIVE_HTTP_ERROR': 'Drive 回覆未分類錯誤',
}


class DriveStop(RuntimeError):
    """A named, non-retried stop. str() is safe for receipts: it never holds a token."""

    def __init__(self, code, detail=''):
        self.code = code
        super().__init__(f'{code}: {REASONS[code]}' + (f' ({detail})' if detail else ''))


def drive_settings(settings):
    """Return (backend, folder). Default backend keeps the legacy connector and folder.

    service_account requires an explicit folder: the legacy folder is a personal
    My Drive folder, where a service account cannot own new files, so falling
    back to it would only fail later as storageQuotaExceeded.
    """
    backend = settings.get('backend', 'apps_connector')
    if backend not in BACKENDS:
        raise ValueError('TRANSCRIPT_BACKEND_INVALID')
    folder = settings.get('cache_folder_id')
    if backend == 'apps_connector':
        if folder != CACHE_FOLDER:
            raise ValueError('TRANSCRIPT_FOLDER_DENIED')
    elif not isinstance(folder, str) or not DRIVE_ID.fullmatch(folder):
        raise ValueError('TRANSCRIPT_FOLDER_REQUIRED: postrecord_drive.cache_folder_id 要填共用雲端硬碟資料夾 ID')
    return backend, folder


def load_reader():
    spec = importlib.util.spec_from_file_location('transcript_native', Path(__file__).with_name('drive-native-adapter.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """Never follow a redirect: urllib then surfaces the 3xx as HTTPError."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def urllib_transport(method, url, headers, body):
    # No proxies (metadata must be direct) and no redirects (headers stay put).
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect)
    request = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with opener.open(request, timeout=90) as reply:
            return reply.status, reply.read(MAX_RESPONSE + 1)
    except urllib.error.HTTPError as error:
        return error.code, error.read(65536)


def classify(status, raw):
    if 300 <= status < 400:
        return DriveStop('DRIVE_REDIRECT_REFUSED', f'http={status}')
    try:
        error = json.loads(raw)['error']
        error = error if isinstance(error, dict) else {'message': str(error)}
    except (ValueError, KeyError, TypeError):
        error = {}
    reasons = sorted({row.get('reason') for key in ('errors', 'details')
        for row in error.get(key) or [] if isinstance(row, dict) and isinstance(row.get('reason'), str)})
    message = str(error.get('message', ''))[:200]
    detail = f'http={status}; reason={",".join(reasons) or "-"}; google={message or "-"}'
    found = set(reasons)
    if 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' in found or 'insufficient authentication scopes' in message:
        code = 'DRIVE_SCOPE_INSUFFICIENT'
    elif found & {'accessNotConfigured', 'SERVICE_DISABLED'}:
        code = 'DRIVE_API_NOT_ENABLED'
    elif 'storageQuotaExceeded' in found:
        code = 'DRIVE_STORAGE_QUOTA_EXCEEDED'
    elif status == 401:
        code = 'DRIVE_TOKEN_REJECTED'
    elif status == 404 or status == 403 and found & {'notFound', 'forbidden', 'insufficientFilePermissions',
            'insufficientPermissions', 'teamDriveMembershipRequired', 'teamDrivesFolderMoveInNotSupported',
            'cannotAddParent', 'teamDriveFileLimitExceeded'}:
        code = 'DRIVE_FOLDER_NOT_ACCESSIBLE'
    else:
        code = 'DRIVE_HTTP_ERROR'
    return DriveStop(code, detail)


class ServiceAccountDrive:
    """Drive v3 REST as the VM service account. One request per call, no retries."""

    def __init__(self, folder, transport=None):
        self.folder = folder
        self.transport = transport or urllib_transport
        self._token = None
        self._expires = 0.0
        self.drive_id = None

    def __repr__(self):
        return f'ServiceAccountDrive(folder={self.folder!r})'

    def token(self):
        # Kept in memory only; never logged, written or put in an error.
        if self._token is None or time.monotonic() >= self._expires:
            try:
                status, raw = self.transport('GET', TOKEN_URL, {'Metadata-Flavor': 'Google'}, None)
            except Exception as error:
                raise DriveStop('DRIVE_TOKEN_UNAVAILABLE', type(error).__name__) from None
            try:
                value = json.loads(raw) if status == 200 else None
                token, life = value['access_token'], float(value.get('expires_in', 0))
                if not isinstance(token, str) or not token:
                    raise TypeError
            except (ValueError, KeyError, TypeError):
                raise DriveStop('DRIVE_TOKEN_UNAVAILABLE', f'http={status}') from None
            self._token, self._expires = token, time.monotonic() + max(life - 60, 0)
        return self._token

    def request(self, method, url, body=None, content_type=None):
        parts = urlsplit(url)
        if (parts.scheme != 'https' or parts.hostname != API_HOST or parts.port is not None
                or parts.username is not None or parts.password is not None):
            raise DriveStop('DRIVE_AUTH_HOST_DENIED', parts.scheme + '://' + (parts.hostname or ''))
        headers = {'Authorization': 'Bearer ' + self.token()}
        if content_type:
            headers['Content-Type'] = content_type
        try:
            status, raw = self.transport(method, url, headers, body)
        except Exception as error:
            raise DriveStop('DRIVE_TRANSPORT_ERROR', type(error).__name__) from None
        if status != 200:
            raise classify(status, raw)
        if len(raw) > MAX_RESPONSE:
            raise DriveStop('DRIVE_RESPONSE_INVALID', 'too large')
        return raw

    def call(self, method, path, params, body=None, content_type=None):
        query = urlencode({**params, 'supportsAllDrives': 'true'})
        return self.request(method, f'{API}{path}?{query}', body, content_type)

    def json_call(self, *args, **kwargs):
        try:
            value = json.loads(self.call(*args, **kwargs))
        except ValueError:
            raise DriveStop('DRIVE_RESPONSE_INVALID', 'json') from None
        if not isinstance(value, dict):
            raise DriveStop('DRIVE_RESPONSE_INVALID', 'json')
        return value

    @staticmethod
    def file_path(ident, upload=False):
        if not isinstance(ident, str) or not FILE_ID.fullmatch(ident):
            raise DriveStop('DRIVE_RESPONSE_INVALID', 'file id')
        return ('/upload' if upload else '') + '/drive/v3/files/' + quote(ident, safe='')

    @staticmethod
    def row(value):
        return {'id': value.get('id'), 'title': value.get('name'), 'mime_type': value.get('mimeType'),
            'parent_ids': value.get('parents') or [], 'drive_id': value.get('driveId')}

    def shared_drive(self):
        # Confirm the destination is a shared drive folder before any write.
        if self.drive_id is None:
            value = self.json_call('GET', self.file_path(self.folder), {'fields': FIELDS})
            if value.get('id') != self.folder or value.get('mimeType') != FOLDER_MIME or value.get('trashed'):
                raise DriveStop('DRIVE_FOLDER_NOT_ACCESSIBLE', 'not an active folder')
            if not isinstance(value.get('driveId'), str) or not value['driveId']:
                raise DriveStop('DRIVE_NOT_SHARED_DRIVE', 'driveId missing')
            self.drive_id = value['driveId']
        return self.drive_id

    def listing(self, folder):
        if folder != self.folder:
            raise ValueError('TRANSCRIPT_FOLDER_DENIED')
        drive_id = self.shared_drive()
        rows, token = [], None
        for _ in range(100):
            params = {'q': f"'{folder}' in parents and trashed = false", 'corpora': 'drive', 'driveId': drive_id,
                'includeItemsFromAllDrives': 'true', 'pageSize': '1000',
                'fields': f'nextPageToken,files({FIELDS})'}
            if token:
                params['pageToken'] = token
            page = self.json_call('GET', '/drive/v3/files', params)
            rows.extend(self.row(r) for r in page.get('files') or [])
            token = page.get('nextPageToken')
            if not token:
                return {'files': rows}
        raise DriveStop('DRIVE_RESPONSE_INVALID', 'listing page limit')

    def metadata(self, ident):
        return self.row(self.json_call('GET', self.file_path(ident), {'fields': FIELDS}))

    def raw(self, meta):
        if str(meta.get('mime_type', '')).startswith('application/vnd.google-apps.'):
            raise ValueError('DRIVE_NATIVE_DOCUMENT')
        return self.call('GET', self.file_path(meta['id']), {'alt': 'media'})

    def create(self, folder, name, raw, mime):
        self.shared_drive()
        head = json.dumps({'name': name, 'parents': [folder], 'mimeType': mime}).encode()
        boundary = 'jcv' + uuid.uuid4().hex
        while boundary.encode() in raw or boundary.encode() in head:
            boundary = 'jcv' + uuid.uuid4().hex
        mark = b'--' + boundary.encode()
        body = (mark + b'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + head + b'\r\n'
            + mark + b'\r\nContent-Type: ' + mime.encode() + b'\r\n\r\n' + raw + b'\r\n' + mark + b'--\r\n')
        value = self.json_call('POST', '/upload/drive/v3/files', {'uploadType': 'multipart', 'fields': FIELDS},
            body, 'multipart/related; boundary=' + boundary)
        return value.get('id')

    def update(self, ident, raw, mime):
        self.shared_drive()
        value = self.json_call('PATCH', self.file_path(ident, upload=True),
            {'uploadType': 'media', 'fields': FIELDS}, raw, mime)
        return value.get('id')

    def close(self):
        self._token, self._expires = None, 0.0


class TranscriptDrive:
    def __init__(self, spool, *, reader=None, folder=CACHE_FOLDER, backend='apps_connector', transport=None):
        # Connect only after tick has persisted its local attempt. A transport
        # startup failure must leave status just like a later Drive outage.
        self.reader = reader
        self.spool = Path(spool)
        self.ids = set()
        self.folder = folder
        self.backend = backend
        self.transport = transport

    @classmethod
    def from_settings(cls, settings, spool, *, transport=None):
        backend, folder = drive_settings(settings)
        return cls(spool, folder=folder, backend=backend, transport=transport)

    def connect(self):
        if self.reader is None:
            if self.backend == 'service_account':
                self.reader = ServiceAccountDrive(self.folder, self.transport)
            else:
                self.reader = load_reader().NativeDrive()

    def listing(self, folder):
        if folder != self.folder:
            raise ValueError('TRANSCRIPT_FOLDER_DENIED')
        self.connect()
        rows = self.reader.listing(folder)['files']
        self.ids.update(row['id'] for row in rows)
        return rows

    def metadata(self, ident):
        if ident not in self.ids:
            raise ValueError('TRANSCRIPT_FILE_DENIED')
        return self.reader.metadata(ident)

    def raw(self, meta):
        if meta.get('id') not in self.ids or self.folder not in meta.get('parent_ids', []):
            raise ValueError('TRANSCRIPT_FILE_DENIED')
        return self.reader.raw(meta)

    def put(self, folder, name, raw):
        match = re.fullmatch(r'ep([1-9]\d*)-(?:audio\.srt|correction-input\.txt)(?:\.meta\.json)?', name)
        if folder != self.folder or not (name == 'transcript-status.json' or match and int(match[1]) >= 71):
            raise ValueError('TRANSCRIPT_WRITE_DENIED')
        if not raw or len(raw) > 4 * 1024 * 1024:
            raise ValueError('TRANSCRIPT_WRITE_SIZE')

        def find():
            rows = [r for r in self.listing(folder) if r.get('title') == name]
            if len(rows) > 1:
                raise ValueError('DUPLICATE_DRIVE_NAME:' + name)
            if not rows:
                return None
            meta = self.metadata(rows[0]['id'])
            if meta.get('title') != name or folder not in meta.get('parent_ids', []):
                raise ValueError('DRIVE_METADATA_MISMATCH:' + name)
            return meta

        prior = find()
        if prior:
            if self.raw(prior) == raw:
                return prior['id']
            if name != 'transcript-status.json':
                raise ValueError('DRIVE_CONTENT_CONFLICT:' + name)
        mime = 'application/json' if name.endswith('.json') else 'text/plain'
        if self.backend == 'service_account':
            # Same identity as the reads above. A failed reply raises a named
            # DriveStop; the next tick reconciles name + bytes before any write.
            if prior:
                self.reader.update(prior['id'], raw, mime)
            else:
                self.reader.create(folder, name, raw, mime)
        else:
            self.connector_write(folder, name, raw, mime, prior)
        after = find()
        if not after or prior and prior['id'] != after['id'] or self.raw(after) != raw:
            raise ValueError('DRIVE_READBACK_MISMATCH:' + name)
        return after['id']

    def connector_write(self, folder, name, raw, mime, prior):
        self.spool.mkdir(parents=True, exist_ok=True, mode=0o700)
        local = self.spool / name
        if local.is_symlink():
            raise ValueError('SYMLINK_UPLOAD')
        local.write_bytes(raw)
        local.chmod(0o600)
        args = {'file_uri': str(local.resolve()), 'mime_type': mime}
        if prior:
            tool = 'google_drive.update_file'
            args['fileId'] = prior['id']
        else:
            tool = 'google_drive.upload_file'
            args.update(file_name=name, parent_folder_id=folder)
        reply = self.reader.client.rpc('mcpServer/tool/call', {
            'threadId': self.reader.client.thread_id, 'server': 'codex_apps',
            'tool': tool, 'arguments': args}, timeout=90)
        value = reply.get('result', reply)
        if value.get('isError'):
            # Leave the exact provider error in state. Never trust a failed reply
            # as absence: the next tick reconciles name + bytes before any write.
            structured = value.get('structuredContent')
            error = structured.get('error') if isinstance(structured, dict) else None
            if not isinstance(error, str) or not error:
                error = '\n'.join(row['text'] for row in value.get('content', [])
                    if row.get('type') == 'text' and isinstance(row.get('text'), str))
            raise RuntimeError(error or 'DRIVE_WRITE_UNKNOWN')

    def close(self):
        if self.reader is not None:
            self.reader.close()
