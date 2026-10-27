#!/usr/bin/env python3
"""Tests-only narrow IO reference. Never imports the candidate or its validators."""
import base64
import datetime
import hashlib
import json
import os
from pathlib import Path
import selectors
import signal
import stat
import subprocess
import time
import tomllib
import urllib.parse
import uuid

BASE = 'https://chatgpt.com/backend-api'
EXCHANGE = '1z9p5pYnf_iBeao-UhsngptOIPf2tWZw2'
MIMES = {'application/json', 'application/octet-stream'}


class ReferenceError(Exception):
    def __init__(self, code, cleanup=None):
        super().__init__(code)
        self.code = code
        self.cleanup = cleanup


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def _effective_context_home():
    raise ReferenceError('REFERENCE_REQUIRES_SYNTHETIC_HOME')


def _http_connection(url):
    raise ReferenceError('REFERENCE_REQUIRES_LOCAL_ROUTE')


def regular(path):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        if not stat.S_ISREG(before.st_mode) or before.st_size > 1024 * 1024:
            raise ReferenceError('INPUT_FILE_INVALID')
        raw = stream.read(1024 * 1024 + 1)
        after = os.fstat(stream.fileno())
        if (before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns) != (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns):
            raise ReferenceError('INPUT_DRIFT')
        return raw


def physical(value):
    if type(value) is not str or not value.startswith('/'):
        raise ReferenceError('CONFIG_PATH_INVALID')
    path = Path(value)
    if path.resolve(strict=True) != path:
        raise ReferenceError('CONFIG_PATH_INVALID')
    return path


def load_config(source):
    raw = regular(physical(os.fspath(source))) if isinstance(source, (str, os.PathLike)) else canonical(source)
    cfg = json.loads(raw)
    required = {'schema', 'codex_binary', 'codex_home', 'chatgpt_base_url', 'exchange_id',
                'journal_root', 'snapshot_root', 'allowed_output_roots', 'protected_roots'}
    if type(cfg) is not dict or set(cfg) != required or cfg['schema'] != 'podcast-apps-transport-config/v2':
        raise ReferenceError('CONFIG_SCHEMA_INVALID')
    if cfg['chatgpt_base_url'] != BASE or cfg['exchange_id'] != EXCHANGE:
        raise ReferenceError('CONFIG_SCHEMA_INVALID')
    if physical(cfg['codex_home']) != _effective_context_home():
        raise ReferenceError('CONFIG_HOME_MISMATCH')
    binary = physical(cfg['codex_binary'])
    if not binary.is_file() or not os.access(binary, os.X_OK):
        raise ReferenceError('CONFIG_BINARY_INVALID')
    for key in ('journal_root', 'snapshot_root'):
        if not physical(cfg[key]).is_dir():
            raise ReferenceError('CONFIG_ROOT_INVALID')
    for key in ('allowed_output_roots', 'protected_roots'):
        if type(cfg[key]) is not list or not cfg[key]:
            raise ReferenceError('CONFIG_ROOT_INVALID')
        for item in cfg[key]:
            physical(item)
    return cfg, raw, dict(cfg)


def _auth(cfg):
    home = physical(cfg['codex_home'])
    if home != _effective_context_home():
        raise ReferenceError('CONFIG_HOME_MISMATCH')
    auth = json.loads(regular(home / 'auth.json'))
    config = tomllib.loads(regular(home / 'config.toml').decode())
    if config.get('cli_auth_credentials_store', 'file') != 'file' or config.get('profile'):
        raise ReferenceError('AUTH_CONFIG_UNSUPPORTED')
    if config.get('chatgpt_base_url', BASE).rstrip('/') != BASE:
        raise ReferenceError('AUTH_CONFIG_UNSUPPORTED')
    for name in ('HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY', 'https_proxy', 'http_proxy', 'all_proxy'):
        if os.environ.get(name):
            raise ReferenceError('AUTH_PROXY_UNSUPPORTED')
    if os.environ.get('CODEX_CLOUD_TASKS_BASE_URL') not in (None, '', BASE):
        raise ReferenceError('AUTH_BASE_UNSUPPORTED')
    tokens = auth.get('tokens')
    if auth.get('auth_mode') != 'chatgpt' or type(tokens) is not dict:
        raise ReferenceError('AUTH_INVALID')
    token, account = tokens.get('access_token'), tokens.get('account_id')
    if type(token) is not str or not token or type(account) is not str or not account:
        raise ReferenceError('AUTH_INVALID')
    return token, account


def http(method, url, headers, body):
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password or parsed.fragment:
        raise ReferenceError('HTTP_URL_INVALID')
    connection = _http_connection(url)
    try:
        path = parsed.path + ('?' + parsed.query if parsed.query else '')
        connection.request(method, path, body=body, headers=headers)
        response = connection.getresponse()
        raw = response.read(1024 * 1024 + 1)
        if len(raw) > 1024 * 1024 or not 200 <= response.status < 300:
            raise ReferenceError('HTTP_RESPONSE_REJECTED')
        return raw
    finally:
        connection.close()


def files_upload(cfg, name, raw, step, jroot):
    token, account = _auth(cfg)
    headers = {'Authorization': 'Bearer ' + token, 'ChatGPT-Account-Id': account,
               'Content-Type': 'application/json', 'User-Agent': 'codex_cli_rs/0.161.0'}
    create = {'file_name': name, 'file_size': len(raw), 'use_case': 'codex'}
    result = json.loads(http('POST', BASE + '/files', headers, canonical(create)))
    fid, url = result['file_id'], result['upload_url']
    http('PUT', url, {'x-ms-blob-type': 'BlockBlob', 'x-ms-client-request-id': str(uuid.uuid4()),
                     'Content-Length': str(len(raw))}, raw)
    body = {'pdf_c2pa_create_request': create} if result.get('pdf_c2pa_reservation') is True else {}
    for index in range(8):
        final = json.loads(http('POST', BASE + '/files/' + fid + '/uploaded', headers, canonical(body)))
        if final.get('status') == 'success':
            if type(final.get('download_url')) is not str:
                raise ReferenceError('FINALIZE_DOWNLOAD_MISSING')
            if type(final.get('file_size_bytes', len(raw))) is not int or final.get('file_size_bytes', len(raw)) != len(raw):
                raise ReferenceError('FINALIZE_SIZE')
            return fid, final['download_url']
        if final.get('status') != 'retry':
            raise ReferenceError('FINALIZE_STATUS')
        if index < 7:
            time.sleep(0.25)
    raise ReferenceError('FINALIZE_PENDING')


class AppServer:
    def __init__(self, binary):
        self.p = None
        self.selector = None
        self.pending = bytearray()
        self.stderr = bytearray()
        self.counter = 0
        self.thread = None
        self.closed = False
        try:
            version = subprocess.run([binary, '--version'], capture_output=True, timeout=3, check=False)
            if version.returncode or version.stdout.strip() != b'codex-cli 0.161.0':
                raise ReferenceError('VERSION')
            self.p = subprocess.Popen([binary, 'app-server', '--stdio'], stdin=subprocess.PIPE,
                                      stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True)
            self.selector = selectors.DefaultSelector()
            self.selector.register(self.p.stdout, selectors.EVENT_READ, 'out')
            self.selector.register(self.p.stderr, selectors.EVENT_READ, 'err')
            self.rpc('initialize', {'clientInfo': {'name': 'LOCAL_SYNTHETIC_REFERENCE', 'version': '2'},
                                  'capabilities': {'experimentalApi': True, 'explicitGatewayOauth': True,
                                                   'requestAttestation': False}})
            self.send({'method': 'initialized', 'params': {}})
            result = self.rpc('thread/start', {'ephemeral': True, 'approvalPolicy': 'never', 'sandbox': 'read-only'})
            if result.get('thread', {}).get('ephemeral') is not True:
                raise ReferenceError('EPHEMERAL')
            self.thread = result['thread']['id']
            inventory = self.rpc('mcpServerStatus/list', {'threadId': self.thread, 'limit': 50, 'detail': 'toolsAndAuthOnly'})
            servers = inventory.get('data')
            if type(servers) is not list:
                raise ReferenceError('INVENTORY')
            selected = [item for item in servers if item.get('name') == 'codex_apps']
            if len(selected) != 1 or inventory.get('nextCursor'):
                raise ReferenceError('INVENTORY')
            tools = selected[0].get('tools')
            if type(tools) is not dict:
                raise ReferenceError('INVENTORY')
            for name in ('google_drive.upload_file', 'google_drive.get_file_metadata', 'google_drive.fetch'):
                item = tools.get(name)
                if type(item) is not dict or item.get('name') != name:
                    raise ReferenceError('INVENTORY_TOOL')
                schema = item.get('inputSchema')
                required = {'google_drive.upload_file': 'file_uri', 'google_drive.get_file_metadata': 'fileId',
                            'google_drive.fetch': 'url'}[name]
                if type(schema) is not dict or required not in schema.get('required', []) or required not in schema.get('properties', {}):
                    raise ReferenceError('INVENTORY_SCHEMA')
            if 'file_uri' not in tools['google_drive.upload_file'].get('_meta', {}).get('openai/fileParams', []):
                raise ReferenceError('INVENTORY_FILEPARAMS')
        except BaseException as primary:
            try:
                self.close()
            except BaseException as secondary:
                setattr(primary, 'cleanup_secondary', type(secondary).__name__)
            raise

    def send(self, value):
        self.p.stdin.write(canonical(value) + b'\n')
        self.p.stdin.flush()

    def rpc(self, method, params):
        self.counter += 1
        ident = self.counter
        self.send({'jsonrpc': '2.0', 'id': ident, 'method': method, 'params': params})
        deadline = time.monotonic() + 4
        while time.monotonic() < deadline:
            while b'\n' in self.pending:
                line, _, remaining = self.pending.partition(b'\n')
                self.pending = bytearray(remaining)
                row = json.loads(line)
                if row.get('id') != ident:
                    if 'method' in row:
                        continue
                    raise ReferenceError('RPC_ID')
                if 'error' in row:
                    raise ReferenceError('RPC_PUBLIC_ERROR')
                if type(row.get('result')) is not dict:
                    raise ReferenceError('RPC_RESULT')
                return row['result']
            for key, _ in self.selector.select(0.05):
                raw = os.read(key.fileobj.fileno(), 65536)
                if not raw:
                    if key.data == 'out':
                        raise ReferenceError('RPC_EOF')
                    self.selector.unregister(key.fileobj)
                    continue
                if key.data == 'out':
                    self.pending.extend(raw)
                else:
                    self.stderr.extend(raw)
                if len(self.pending) > 1024 * 1024 or len(self.stderr) > 65536:
                    raise ReferenceError('RPC_BOUND')
        raise ReferenceError('RPC_TIMEOUT')

    def tool(self, name, arguments):
        response = self.rpc('mcpServer/tool/call', {'server': 'codex_apps', 'threadId': self.thread,
                                                 'tool': name, 'arguments': arguments})
        if response.get('isError') is True:
            raise ReferenceError('TOOL_PUBLIC_ERROR')
        view = response.get('structuredContent')
        if type(view) is not dict:
            raise ReferenceError('TOOL_RESULT')
        return view

    def close(self):
        if self.closed:
            return
        self.closed = True
        primary = None
        secondary = []
        try:
            if self.p is not None:
                if self.p.stdin and not self.p.stdin.closed:
                    self.p.stdin.close()
                try:
                    self.p.wait(timeout=1)
                except subprocess.TimeoutExpired:
                    for sig in (signal.SIGTERM, signal.SIGKILL):
                        try:
                            os.killpg(self.p.pid, sig)
                        except ProcessLookupError:
                            pass
                        try:
                            self.p.wait(timeout=1)
                            break
                        except subprocess.TimeoutExpired:
                            continue
                    if self.p.returncode is None:
                        raise ReferenceError('CHILD_NOT_REAPED')
        except BaseException as error:
            primary = error
        finally:
            if self.selector is not None:
                try:
                    self.selector.close()
                except BaseException as error:
                    secondary.append(type(error).__name__)
            if self.p is not None:
                for name in ('stdin', 'stdout', 'stderr'):
                    stream = getattr(self.p, name)
                    if stream and not stream.closed:
                        try:
                            stream.close()
                        except BaseException as error:
                            secondary.append(name + ':' + type(error).__name__)
        if primary is not None:
            if secondary:
                setattr(primary, 'cleanup_secondary', secondary)
            raise primary
        if secondary:
            raise ReferenceError('REFERENCE_PIPE_CLEANUP', cleanup=secondary)


def meta(app, fid):
    return app.tool('google_drive.get_file_metadata', {'fileId': fid,
                    'fields': 'id,name,mimeType,size,webViewLink,parents,trashed'})


def fetch(app, url):
    result = app.tool('google_drive.fetch', {'url': url, 'download_raw_file': True, 'include_base64': True})
    if type(result.get('b64_string')) is not str or type(result.get('file_size_bytes')) is not int:
        raise ReferenceError('RAW_FIELDS')
    raw = base64.b64decode(result['b64_string'], validate=True)
    if len(raw) != result['file_size_bytes']:
        raise ReferenceError('RAW_SIZE')
    return raw, {'raw_ref': {'bytes': len(raw), 'sha256': sha(raw)}}


def verify_remote(app, remote, want):
    item = meta(app, remote['file_id'])
    if (item.get('id') != remote['file_id'] or item.get('title') != remote['remote_name']
            or item.get('parent_ids') != [EXCHANGE] or item.get('mime_type') not in MIMES
            or item.get('mime_type') != remote['mime_type'] or int(item.get('size')) != want['bytes']):
        raise ReferenceError('METADATA')
    raw, _ = fetch(app, item['url'])
    if len(raw) != want['bytes'] or sha(raw) != want['sha256']:
        raise ReferenceError('RAW_BYTES')
    return raw


def make_remote(app, cfg, jroot, prefix, index, raw, digest, app_mime):
    folder = meta(app, EXCHANGE)
    if folder.get('id') != EXCHANGE or folder.get('mime_type') != 'application/vnd.google-apps.folder':
        raise ReferenceError('FOLDER')
    name = 'p3r-' + prefix + '-' + str(index).zfill(4) + '-' + digest
    fid, url = files_upload(cfg, name, raw, prefix + '.' + str(index), jroot)
    result = app.tool('google_drive.upload_file', {'file_uri': {'download_url': url, 'file_id': fid},
                     'parent_folder_id': EXCHANGE, 'file_name': name, 'mime_type': 'application/octet-stream'})
    drive_id = result['id']
    observed = meta(app, drive_id)
    if observed.get('mime_type') not in MIMES:
        raise ReferenceError('MIME')
    remote = {'index': index, 'remote_name': name, 'file_id': drive_id, 'preload_file_id': fid,
              'encoding': 'raw-bytes/v1', 'bytes': len(raw), 'sha256': digest,
              'raw_ref': {'bytes': len(raw), 'sha256': digest}, 'mime_type': observed['mime_type']}
    verify_remote(app, remote, {'bytes': len(raw), 'sha256': digest})
    return remote
