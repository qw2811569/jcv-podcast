#!/usr/bin/env python3
"""LOCAL fixture: real HTTP/stdio processes and durable, observed byte stores."""
import base64
import copy
import datetime
import hashlib
import http.client
import json
import os
from pathlib import Path
import selectors
import signal
import stat
import subprocess
import sys
import threading
import time
import urllib.parse
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

BASE = 'https://chatgpt.com/backend-api'
EXCHANGE = '1z9p5pYnf_iBeao-UhsngptOIPf2tWZw2'
MIMES = {'application/json', 'application/octet-stream'}
STDIO_ARGUMENTS = (['app-server'], ['app-server', '--stdio'], ['app-server', '--listen', 'stdio://'])


def utc():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def encode(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False) + '\n').encode()


def read_json(path):
    def pairs(items):
        out = {}
        for key, value in items:
            if key in out:
                raise ValueError('duplicate key')
            out[key] = value
        return out
    return json.loads(Path(path).read_bytes(), object_pairs_hook=pairs)


def write(path, raw):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('wb') as stream:
        stream.write(raw)
        stream.flush()
        os.fsync(stream.fileno())
    fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def safe(value, key=''):
    if key.lower() in {'authorization', 'access_token', 'refresh_token', 'id_token',
                       'account_id', 'cookie', 'download_url', 'upload_url'}:
        return '<SYNTHETIC_SECRET_REDACTED>'
    if isinstance(value, dict):
        return {k: safe(v, k) for k, v in value.items()}
    if isinstance(value, list):
        return [safe(v, key) for v in value]
    if isinstance(value, str) and value.startswith(('https://', 'http://')):
        return '<URL_IN_RAM>'
    return value


def event(root, kind, value):
    path = Path(root) / 'trace' / (kind + '.jsonl')
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = encode({'at_utc': utc(), 'pid': os.getpid(), **safe(value)})
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600)
    try:
        os.write(fd, raw)
        os.fsync(fd)
    finally:
        os.close(fd)


def rows(path):
    path = Path(path)
    return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []


def proc_fact(pid):
    try:
        raw = Path('/proc') / str(pid) / 'stat'
        fields = raw.read_text().rsplit(') ', 1)[1].split()
        return {'pid': pid, 'state': fields[0], 'ppid': int(fields[1]),
                'startticks': int(fields[19]), 'present': True}
    except (OSError, ValueError, IndexError):
        return {'pid': pid, 'present': False, 'startticks': None}


class FixtureError(Exception):
    pass


def fixture_expected(config, name):
    return read_json(Path(config['dataset']) / 'fixtures' / name)['expected']


def scalar_type_matches(value, declaration):
    if 'anyOf' in declaration:
        return any(scalar_type_matches(value, item) for item in declaration['anyOf'])
    name = declaration.get('type')
    types = {'string': str, 'integer': int, 'boolean': bool, 'null': type(None)}
    if name not in types:
        raise FixtureError('UNSUPPORTED_FROZEN_SCALAR_SCHEMA')
    return type(value) is types[name]


def server_worker(config_path):
    cfg = read_json(config_path)
    root = Path(cfg['root'])
    lock = threading.Lock()
    state = {'serial': 0, 'files': {}}

    class Handler(BaseHTTPRequestHandler):
        protocol_version = 'HTTP/1.1'

        def log_message(self, *args):
            pass

        def respond(self, status, data=b'', mime='application/json'):
            projection = None
            if mime == 'application/json' and data:
                try:
                    projection = safe(json.loads(data))
                except (ValueError, TypeError):
                    projection = {'public_error': 'NON_JSON_FIXTURE_RESPONSE'}
            event(root, 'http-response', {'method': self.command, 'path': self.path,
                                          'http_status': status, 'safe_projection': projection,
                                          'payload_bytes': len(data) if mime != 'application/json' else None})
            self.send_response(status)
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Content-Type', mime)
            self.end_headers()
            self.wfile.write(data)
            self.wfile.flush()

        def reject(self, code):
            event(root, 'http', {'method': self.command, 'path': self.path,
                                 'rejected': code})
            self.respond(422, encode({'error': {'code': code, 'message': 'LOCAL fixture contract rejected request'}}))

        def body(self):
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 <= length <= 1024 * 1024:
                raise FixtureError('body bound')
            data = self.rfile.read(length)
            if len(data) != length:
                raise FixtureError('partial request')
            return data

        def do_POST(self):
            try:
                body = self.body()
                obj = json.loads(body)
                with lock:
                    if self.path == '/backend-api/files':
                        if (type(obj) is not dict or set(obj) != {'file_name', 'file_size', 'use_case'}
                                or obj['file_name'] != cfg['file_name'] or type(obj['file_size']) is not int
                                or obj['file_size'] != 273 or obj['use_case'] != 'codex'):
                            return self.reject('CREATE_ARGUMENTS')
                        if not self.headers.get('Authorization', '').startswith('Bearer LOCAL_SYNTHETIC_'):
                            return self.reject('CREATE_AUTH_SHAPE')
                        if not self.headers.get('ChatGPT-Account-Id', '').startswith('LOCAL_SYNTHETIC_'):
                            return self.reject('CREATE_ACCOUNT_SHAPE')
                        state['serial'] += 1
                        fid = 'file_fixture_' + str(state['serial']).zfill(4)
                        state['files'][fid] = {'create': obj, 'finalizes': 0, 'ready': False}
                        write(root / 'store' / 'create' / (fid + '.json'), encode(obj))
                        event(root, 'http', {'method': 'POST', 'stage': 'create', 'file_id': fid,
                                             'arguments': obj, 'header_names': sorted(self.headers.keys())})
                        response = {'status': 'success', 'file_id': fid,
                                    'upload_url': 'https://blob.fixture.invalid/upload/' + fid}
                        if cfg.get('pdf'):
                            response['pdf_c2pa_reservation'] = True
                        return self.respond(200, encode(response))
                    prefix = '/backend-api/files/'
                    if self.path.startswith(prefix) and self.path.endswith('/uploaded'):
                        fid = self.path[len(prefix):-len('/uploaded')]
                        record = state['files'].get(fid)
                        if record is None or not (root / 'store' / 'put' / (fid + '.bin')).exists():
                            return self.reject('FINALIZE_WITHOUT_PUT')
                        expected = {'pdf_c2pa_create_request': record['create']} if cfg.get('pdf') else {}
                        if obj != expected:
                            return self.reject('FINALIZE_PDF_BODY')
                        record['finalizes'] += 1
                        sequence = cfg.get('finalize_sequence', ['success'])
                        status = sequence[min(record['finalizes'] - 1, len(sequence) - 1)]
                        write(root / 'store' / 'finalize' / (fid + '-' + str(record['finalizes']) + '.json'), body)
                        event(root, 'http', {'method': 'POST', 'stage': 'finalize', 'file_id': fid,
                                             'attempt': record['finalizes'], 'arguments': obj, 'returned_status': status})
                        if status == 'retry':
                            return self.respond(200, encode({'status': 'retry'}))
                        response = copy.deepcopy(fixture_expected(cfg, 'http.finalize.native-success.json')['response'])
                        response.update(download_url='https://files.fixture.invalid/download/' + fid,
                                        file_name=record['create']['file_name'], file_size_bytes=273)
                        if status == 'missing':
                            response.pop('status', None)
                        else:
                            response['status'] = status
                        record['ready'] = status == 'success'
                        return self.respond(200, encode(response))
                    return self.reject('POST_ENDPOINT')
            except (OSError, ValueError, TypeError, FixtureError) as error:
                return self.reject('HTTP_' + type(error).__name__)

        def do_PUT(self):
            try:
                data = self.body()
                with lock:
                    fid = self.path.removeprefix('/upload/')
                    if not self.path.startswith('/upload/') or fid not in state['files']:
                        return self.reject('PUT_FILE_ID')
                    if self.headers.get('Authorization') or self.headers.get('ChatGPT-Account-Id'):
                        return self.reject('BLOB_AUTH_FORWARDED')
                    if self.headers.get('x-ms-blob-type') != 'BlockBlob':
                        return self.reject('BLOB_TYPE')
                    if uuid.UUID(self.headers.get('x-ms-client-request-id', '')).version != 4:
                        return self.reject('BLOB_UUID')
                    if len(data) != state['files'][fid]['create']['file_size']:
                        return self.reject('PUT_LENGTH')
                    write(root / 'store' / 'put' / (fid + '.bin'), data)
                    event(root, 'http', {'method': 'PUT', 'stage': 'put', 'file_id': fid,
                                         'bytes': len(data), 'sha256': sha(data)})
                    return self.respond(201)
            except (OSError, ValueError, FixtureError) as error:
                return self.reject('PUT_' + type(error).__name__)

        def do_GET(self):
            with lock:
                fid = self.path.removeprefix('/download/')
                record = state['files'].get(fid)
                if not self.path.startswith('/download/') or record is None or not record['ready']:
                    return self.reject('PROVIDED_DOWNLOAD_NOT_READY')
                data = (root / 'store' / 'put' / (fid + '.bin')).read_bytes()
                number = len(list((root / 'store' / 'download').glob('*.bin'))) if (root / 'store' / 'download').exists() else 0
                write(root / 'store' / 'download' / (fid + '-' + str(number) + '.bin'), data)
                event(root, 'http', {'method': 'GET', 'stage': 'provided_download', 'file_id': fid,
                                     'bytes': len(data), 'sha256': sha(data), 'not_status_get': True})
                return self.respond(200, data, 'application/octet-stream')

    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    server.daemon_threads = True
    event(root, 'process', {'kind': 'http', 'event': 'start', 'argv': sys.argv,
                            'proc': proc_fact(os.getpid())})
    print(json.dumps({'event': 'http_ready', 'port': server.server_port,
                      'pid': os.getpid(), 'proc': proc_fact(os.getpid())}), flush=True)
    try:
        server.serve_forever(poll_interval=0.05)
    finally:
        server.server_close()


def sdk_worker(config_path, args):
    cfg = read_json(config_path)
    root = Path(cfg['root'])
    version = args == ['--version']
    kind = 'version' if version else 'sdk'
    event(root, 'process', {'kind': kind, 'event': 'start', 'argv': sys.argv,
                            'proc': proc_fact(os.getpid())})
    try:
        if version:
            print('codex-cli 0.161.0', flush=True)
            return
        if args not in STDIO_ARGUMENTS:
            event(root, 'process', {'kind': kind, 'event': 'arguments_rejected', 'argv': args})
            raise SystemExit(2)
        strong = cfg.get('sdk_strong_fault') is True
        if strong:
            signal.signal(signal.SIGTERM, signal.SIG_IGN)
            # Fault is finite even if its owning harness is killed unexpectedly.
            def expire(number, frame):
                try:
                    event(root, 'process', {'kind': kind, 'event': 'fault_self_deadline'})
                finally:
                    os._exit(75)
            signal.signal(signal.SIGALRM, expire)
            signal.alarm(20)
        folder_seen = False
        serial = 0
        for line in sys.stdin.buffer:
            if len(line) > 1024 * 1024:
                raise FixtureError('stdio request bound')
            request = json.loads(line)
            ident = request.get('id')
            if ident is None:
                event(root, 'rpc', {'method': request.get('method'), 'notification': True})
                continue
            method = request.get('method')
            params = request.get('params', {})
            event(root, 'rpc', {'method': method, 'request_id': ident, 'arguments': params})
            try:
                if method == 'initialize':
                    if cfg.get('sdk_mode') == 'initialize_error':
                        raise FixtureError('INITIALIZE_REJECTED')
                    capabilities = params.get('capabilities', {})
                    if capabilities.get('explicitGatewayOauth') is not True or capabilities.get('requestAttestation') is not False:
                        raise FixtureError('INITIALIZE_CAPABILITIES')
                    result = {}
                elif method == 'thread/start':
                    if params.get('ephemeral') is not True:
                        raise FixtureError('EPHEMERAL_REQUIRED')
                    result = {'thread': {'id': 'thread_LOCAL_SYNTHETIC', 'ephemeral': True}}
                elif method == 'mcpServerStatus/list':
                    result = copy.deepcopy(fixture_expected(cfg, 'inventory.public-projection.json'))
                    mode = cfg.get('sdk_mode')
                    if mode == 'missing_tool':
                        result['data'][0]['tools'].pop('google_drive.fetch')
                    elif mode == 'noise_only':
                        result = {'data': [], 'nextCursor': None, 'note': 'google_drive.upload_file google_drive.get_file_metadata google_drive.fetch'}
                    elif mode == 'missing_fileparams':
                        result['data'][0]['tools']['google_drive.upload_file']['_meta'].pop('openai/fileParams')
                    elif mode == 'wrong_metadata_schema':
                        tool = result['data'][0]['tools']['google_drive.get_file_metadata']
                        tool['inputSchema']['required'] = ['file_id']
                        tool['inputSchema']['properties']['file_id'] = tool['inputSchema']['properties'].pop('fileId')
                elif method == 'mcpServer/tool/call':
                    if params.get('server') != 'codex_apps' or params.get('threadId') != 'thread_LOCAL_SYNTHETIC':
                        raise FixtureError('CALL_CONTEXT')
                    if '_meta' in params:
                        raise FixtureError('CALLER_META_NOT_AUTHORIZED')
                    tool = params.get('tool')
                    arguments = params.get('arguments')
                    descriptors = fixture_expected(cfg, 'inventory.public-projection.json')['data'][0]['tools']
                    if tool not in descriptors or type(arguments) is not dict:
                        raise FixtureError('TOOL_ARGUMENTS')
                    schema = descriptors[tool]['inputSchema']
                    if not set(schema['required']) <= set(arguments) or not set(arguments) <= set(schema['properties']):
                        raise FixtureError('TOOL_REQUIRED_OR_UNKNOWN_ARGUMENT')
                    for key, value in arguments.items():
                        provided_exception = (tool == 'google_drive.upload_file' and key == 'file_uri'
                                              and key in descriptors[tool].get('_meta', {}).get('openai/fileParams', []))
                        if not provided_exception and not scalar_type_matches(value, schema['properties'][key]):
                            raise FixtureError('TOOL_ARGUMENT_TYPE_' + key)
                    if tool == 'google_drive.upload_file':
                        provided = arguments['file_uri']
                        if (type(provided) is not dict or set(provided) != {'download_url', 'file_id'}
                                or descriptors[tool]['_meta'].get('openai/fileParams') != ['file_uri']
                                or type(provided['download_url']) is not str or type(provided['file_id']) is not str
                                or not provided['download_url'] or not provided['file_id']):
                            raise FixtureError('PROVIDED_OBJECT')
                        parsed = urllib.parse.urlsplit(provided['download_url'])
                        if (parsed.scheme != 'https' or parsed.hostname != 'files.fixture.invalid'
                                or parsed.path != '/download/' + provided['file_id'] or parsed.query):
                            raise FixtureError('PROVIDED_ID_URL_BINDING')
                        if not folder_seen or arguments.get('parent_folder_id') != EXCHANGE:
                            raise FixtureError('EXCHANGE_NOT_ANCHORED')
                        if arguments.get('mime_type') != 'application/octet-stream':
                            raise FixtureError('UPLOAD_MIME')
                        connection = http.client.HTTPConnection('127.0.0.1', int(cfg['port']), timeout=3)
                        try:
                            connection.request('GET', parsed.path)
                            response = connection.getresponse()
                            data = response.read(1024 * 1024)
                            if response.status != 200:
                                raise FixtureError('PROVIDED_DOWNLOAD_FAILED')
                        finally:
                            connection.close()
                        serial += 1
                        rid = 'drive_fixture_' + str(os.getpid()) + '_' + str(serial)
                        remote = {'id': rid, 'title': arguments['file_name'], 'mime_type': cfg['mime'],
                                  'size': str(len(data)), 'parent_ids': [EXCHANGE],
                                  'url': 'https://drive.google.com/file/d/' + rid + '/view',
                                  'preload_file_id': provided['file_id']}
                        write(root / 'store' / 'remote' / (rid + '.bin'), data)
                        write(root / 'store' / 'remote' / (rid + '.json'), encode(remote))
                        result = copy.deepcopy(fixture_expected(cfg, 'rpc.upload.native-safe.json'))
                        result['structuredContent'].update(id=rid, title=remote['title'], file_name=remote['title'],
                                                           mime_type=remote['mime_type'], url=remote['url'], parent_id=EXCHANGE)
                        if isinstance(result['structuredContent'].get('structuredContent'), dict):
                            result['structuredContent']['structuredContent'].update(result['structuredContent'])
                            result['structuredContent']['structuredContent'].pop('structuredContent', None)
                        event(root, 'sdk', {'stage': 'upload', 'file_id': rid, 'preload_file_id': provided['file_id'],
                                            'bytes': len(data), 'sha256': sha(data), 'mime_type': cfg['mime']})
                    elif tool == 'google_drive.get_file_metadata':
                        fid = arguments['fileId']
                        if fid == EXCHANGE:
                            folder_seen = True
                            result = copy.deepcopy(fixture_expected(cfg, 'rpc.folder.native-safe.json'))
                        else:
                            remote = read_json(root / 'store' / 'remote' / (fid + '.json'))
                            result = copy.deepcopy(fixture_expected(cfg, 'rpc.metadata.native-json.json'))
                            result['structuredContent'].update({k: v for k, v in remote.items() if k != 'preload_file_id'})
                            result['structuredContent']['display_url'] = remote['url']
                        event(root, 'sdk', {'stage': 'metadata', 'file_id': fid, 'actual_mime': result['structuredContent']['mime_type']})
                    elif tool == 'google_drive.fetch':
                        parsed = urllib.parse.urlsplit(arguments['url'])
                        parts = parsed.path.split('/')
                        if (parsed.scheme != 'https' or parsed.hostname != 'drive.google.com'
                                or len(parts) != 5 or parts[1:3] != ['file', 'd'] or parts[4] != 'view'
                                or arguments.get('download_raw_file') is not True or arguments.get('include_base64') is not True):
                            raise FixtureError('FETCH_ARGUMENTS')
                        rid = parts[3]
                        remote = read_json(root / 'store' / 'remote' / (rid + '.json'))
                        data = (root / 'store' / 'remote' / (rid + '.bin')).read_bytes()
                        write(root / 'store' / 'fetch' / (rid + '-' + str(time.time_ns()) + '.bin'), data)
                        result = copy.deepcopy(fixture_expected(cfg, 'rpc.fetch.native273.json'))
                        view = result['structuredContent']
                        view.update(id=rid, title=remote['title'], file_name=remote['title'], mime_type=remote['mime_type'],
                                    file_size_bytes=len(data), b64_string=base64.b64encode(data).decode(), content='',
                                    parent_ids=[EXCHANGE], url=remote['url'], display_url=remote['url'])
                        if isinstance(view.get('structuredContent'), dict):
                            view['structuredContent'].update(id=rid, title=remote['title'], file_name=remote['title'],
                                                             mime_type=remote['mime_type'], file_size_bytes=len(data),
                                                             parent_ids=[EXCHANGE], url=remote['url'], content='')
                        for where in [view, view.get('structuredContent', {})]:
                            if isinstance(where.get('file_uri'), dict):
                                where['file_uri'].update(file_id=remote['preload_file_id'],
                                                         download_url='https://files.fixture.invalid/download/' + remote['preload_file_id'])
                        event(root, 'sdk', {'stage': 'fetch', 'file_id': rid, 'bytes': len(data), 'sha256': sha(data)})
                    else:
                        raise FixtureError('TOOL_NAME')
                else:
                    raise FixtureError('RPC_METHOD')
                reply = {'jsonrpc': '2.0', 'id': ident, 'result': result}
            except (OSError, ValueError, TypeError, KeyError, FixtureError) as error:
                message = str(error) if isinstance(error, FixtureError) else type(error).__name__
                event(root, 'sdk', {'stage': 'rejected', 'method': method, 'public_error': message})
                if method == 'mcpServer/tool/call':
                    reply = {'jsonrpc': '2.0', 'id': ident, 'result': {'isError': True,
                              'content': [{'type': 'text', 'text': json.dumps({'code': 'FIXTURE_REJECT', 'message': message})}]}}
                else:
                    reply = {'jsonrpc': '2.0', 'id': ident, 'error': {'code': -32001, 'message': message}}
            event(root, 'rpc-response', {'method': method, 'request_id': ident, 'safe_projection': reply})
            print(json.dumps(reply, ensure_ascii=False, separators=(',', ':')), flush=True)
        if strong:
            # EOF and TERM are deliberately insufficient for this bounded fault.
            while True:
                time.sleep(0.05)
    finally:
        event(root, 'process', {'kind': kind, 'event': 'exit', 'argv': sys.argv})


class PopenObserver:
    """Observe real Popen/wait, returning the original process unchanged."""
    def __init__(self, binary):
        self.binary = str(binary)
        self.original = subprocess.Popen
        self.records = []

    def __enter__(self):
        def observed(*args, **kwargs):
            proc = self.original(*args, **kwargs)
            argv = args[0] if args else kwargs.get('args')
            if isinstance(argv, (list, tuple)) and str(argv[0]) == self.binary:
                record = {'process': proc, 'argv': list(argv), 'launched_utc': utc(),
                          'pid': proc.pid, 'initial_proc': proc_fact(proc.pid), 'waits': [],
                          'watchdog_interventions': [], 'watchdog_errors': []}
                record['watchdog_done'] = threading.Event()
                original_wait = proc.wait
                def wait(*a, **k):
                    item = {'started_utc': utc(), 'timeout': k.get('timeout', a[0] if a else None),
                            'observer_thread': threading.current_thread().name}
                    record['waits'].append(item)
                    try:
                        value = original_wait(*a, **k)
                        item.update(exit=value, finished_utc=utc(), returned=True)
                        return value
                    except BaseException as error:
                        item.update(error=type(error).__name__, finished_utc=utc(), returned=False)
                        raise
                proc.wait = wait
                self.records.append(record)
                if list(argv[1:]) in STDIO_ARGUMENTS:
                    def deadline():
                        if record['watchdog_done'].wait(8):
                            return
                        fact = proc_fact(proc.pid)
                        if not fact['present']:
                            return
                        intervention = {'at_utc': utc(), 'deadline_seconds': 8, 'before': fact,
                                        'trusted_popen_argv': record['argv'], 'original_identity': record['initial_proc'],
                                        'returncode_before': proc.returncode,
                                        'pipes_closed_before': {k: (getattr(proc, k) is None or getattr(proc, k).closed)
                                                                for k in ('stdin', 'stdout', 'stderr')}}
                        record['watchdog_interventions'].append(intervention)
                        try:
                            intervention['cleanup'] = stop_process(proc, record['initial_proc'], record['argv'])
                        except BaseException as error:
                            record['watchdog_errors'].append({'type': type(error).__name__, 'message': str(error)})
                    record['watchdog_thread'] = threading.Thread(target=deadline,
                        name='own-sdk-deadline-' + str(proc.pid), daemon=True)
                    record['watchdog_thread'].start()
            return proc
        subprocess.Popen = observed
        return self

    def __exit__(self, *unused):
        subprocess.Popen = self.original

    def snapshot(self):
        return [{'argv': r['argv'], 'pid': r['pid'], 'initial_proc': r['initial_proc'],
                 'launched_utc': r['launched_utc'], 'waits': copy.deepcopy(r['waits']),
                 'watchdog_interventions': copy.deepcopy(r['watchdog_interventions']),
                 'watchdog_errors': copy.deepcopy(r['watchdog_errors']),
                 'returncode_before_supervisor_cleanup': r['process'].returncode,
                 'current_proc': proc_fact(r['pid']),
                 'pipes_closed': {k: (getattr(r['process'], k) is None or getattr(r['process'], k).closed)
                                  for k in ('stdin', 'stdout', 'stderr')}} for r in self.records]

    def cleanup(self):
        result = []
        for record in self.records:
            record['watchdog_done'].set()
            thread = record.get('watchdog_thread')
            if thread is not None:
                thread.join(timeout=5)
                if thread.is_alive():
                    result.append({'pid': record['pid'], 'error': 'WATCHDOG_NOT_JOINED'})
            try:
                result.append(stop_process(record['process'], record['initial_proc'], record['argv']))
            except BaseException as error:
                result.append({'pid': record['pid'], 'error': type(error).__name__, 'message': str(error)})
        return result


def stop_process(proc, identity=None, argv=None):
    record = {'pid': proc.pid, 'at_utc': utc(), 'before': proc_fact(proc.pid), 'actions': []}
    try:
        if proc.stdin and not proc.stdin.closed:
            proc.stdin.close()
    except (OSError, ValueError) as error:
        record['stdin_error'] = type(error).__name__
    try:
        proc.wait(timeout=0.5)
    except subprocess.TimeoutExpired:
        for sig in (signal.SIGTERM, signal.SIGKILL):
            current = proc_fact(proc.pid)
            if current['present'] and identity is not None:
                if identity.get('startticks') is None or current.get('startticks') != identity.get('startticks'):
                    record['actions'].append('IDENTITY_MISMATCH_NO_SIGNAL')
                    break
                if argv is not None and list(proc.args) != list(argv):
                    record['actions'].append('ARGV_MISMATCH_NO_SIGNAL')
                    break
            try:
                if os.getpgid(proc.pid) == proc.pid:
                    os.killpg(proc.pid, sig)
                else:
                    os.kill(proc.pid, sig)
                record['actions'].append(sig.name)
            except ProcessLookupError:
                record['actions'].append(sig.name + '_ABSENT')
            try:
                proc.wait(timeout=2)
                break
            except subprocess.TimeoutExpired:
                record['actions'].append('WAIT_TIMEOUT')
    finally:
        record['streams'] = {}
        for name in ('stdout', 'stderr'):
            stream = getattr(proc, name)
            if stream and not stream.closed:
                try:
                    os.set_blocking(stream.fileno(), False)
                    data = stream.read(1024 * 1024) or b''
                    record['streams'][name] = data.decode(errors='replace')
                except (OSError, ValueError, TypeError) as error:
                    record['streams'][name] = type(error).__name__
                stream.close()
        record.update(returncode=proc.returncode, after=proc_fact(proc.pid), finished_utc=utc())
    return record


class Context:
    def __init__(self, root, dataset, **options):
        self.root = Path(root)
        self.dataset = Path(dataset)
        self.root.mkdir(parents=True, exist_ok=True)
        self.home = self.root / 'synthetic-home'
        self.home.mkdir()
        for name in ('journal', 'snapshot', 'output', 'protected'):
            (self.root / name).mkdir()
        auth = fixture_expected({'dataset': str(dataset)}, 'auth.synthetic.json')
        write(self.home / 'auth.json', encode(auth))
        write(self.home / 'config.toml', b'cli_auth_credentials_store = "file"\nchatgpt_base_url = "https://chatgpt.com/backend-api"\n')
        self.payload = (self.dataset / 'fixtures' / 'payload273.snapshot.json').read_bytes()
        write(self.root / 'source273.bin', self.payload)
        self.file_name = options.pop('file_name', fixture_expected({'dataset': str(dataset)}, 'http.create.native.json')['request']['file_name'])
        self.config = {'root': str(self.root), 'dataset': str(dataset), 'file_name': self.file_name,
                       'mime': 'application/json', **options}
        self.config_path = self.root / 'fixture-config.json'
        write(self.config_path, encode(self.config))
        self.server = None
        self.observers = []
        self.primary = None
        self.helper = Path(__file__).resolve()
        self.binary = self.root / 'codex-fixture'
        wrapper = ('#!' + str(Path(sys.executable).resolve()) + '\n'
                   'import runpy,sys\nsys.dont_write_bytecode=True\n'
                   'sys.argv=[' + repr(str(self.helper)) + ',"--sdk-worker",' + repr(str(self.config_path)) + ']+sys.argv[1:]\n'
                   'runpy.run_path(' + repr(str(self.helper)) + ',run_name="__main__")\n')
        write(self.binary, wrapper.encode())
        self.binary.chmod(0o700)
        write(self.root / 'fake-binary-pin.json', encode({'path': str(self.binary), 'sha256': sha(self.binary.read_bytes()),
                                                         'version': 'codex-cli 0.161.0', 'helper': str(self.helper)}))

    def __enter__(self):
        try:
            self.server = subprocess.Popen([sys.executable, '-I', '-B', str(self.helper), '--http-worker', str(self.config_path)],
                                           stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                           start_new_session=True)
            self.server_identity = proc_fact(self.server.pid)
            deadline = time.monotonic() + 5
            pending = bytearray()
            with selectors.DefaultSelector() as selector:
                selector.register(self.server.stdout, selectors.EVENT_READ)
                while b'\n' not in pending:
                    if time.monotonic() >= deadline:
                        raise FixtureError('HTTP_READY_TIMEOUT')
                    for key, _ in selector.select(0.05):
                        data = os.read(key.fileobj.fileno(), 65536)
                        if not data:
                            raise FixtureError('HTTP_READY_EOF')
                        pending.extend(data)
                    if len(pending) > 65536:
                        raise FixtureError('HTTP_READY_BOUND')
            self.ready = json.loads(bytes(pending).split(b'\n', 1)[0])
            self.port = self.ready['port']
            self.config['port'] = self.port
            write(self.config_path, encode(self.config))
            write(self.root / 'http-child-start.json', encode({'argv': self.server.args, 'ready': self.ready,
                                                              'proc': proc_fact(self.server.pid), 'at_utc': utc()}))
            return self
        except BaseException:
            if self.server is not None:
                cleanup = stop_process(self.server, self.server_identity, self.server.args)
                write(self.root / 'http-startup-cleanup.json', encode(cleanup))
            raise

    def route(self, url):
        parsed = urllib.parse.urlsplit(url)
        if (parsed.scheme != 'https' or parsed.username or parsed.password or parsed.fragment
                or parsed.hostname not in {'chatgpt.com', 'blob.fixture.invalid', 'files.fixture.invalid'}):
            raise FixtureError('NONLOCAL_OR_NON_HTTPS_ROUTE')
        return http.client.HTTPConnection('127.0.0.1', self.port, timeout=3)

    def cfg(self):
        return {'schema': 'podcast-apps-transport-config/v2', 'codex_binary': str(self.binary),
                'codex_home': str(self.home), 'chatgpt_base_url': BASE, 'exchange_id': EXCHANGE,
                'journal_root': str(self.root / 'journal'), 'snapshot_root': str(self.root / 'snapshot'),
                'allowed_output_roots': [str(self.root / 'output')], 'protected_roots': [str(self.root / 'protected')]}

    def observe(self):
        observer = PopenObserver(self.binary)
        self.observers.append(observer)
        return observer

    def counts(self):
        http = rows(self.root / 'trace' / 'http.jsonl')
        sdk = rows(self.root / 'trace' / 'sdk.jsonl')
        return {'http': {key: sum(r.get('stage') == key for r in http)
                         for key in ('create', 'put', 'finalize', 'provided_download')},
                'sdk': {key: sum(r.get('stage') == key for r in sdk)
                        for key in ('upload', 'metadata', 'fetch', 'rejected')},
                'processes': rows(self.root / 'trace' / 'process.jsonl')}

    def __exit__(self, kind, value, traceback):
        primary = None if value is None else {'type': type(value).__name__, 'message': str(value)}
        cleanup = []
        errors = []
        for number, observer in enumerate(self.observers):
            # Passive snapshot must precede any supervisor poll/wait/reap.
            try:
                write(self.root / ('observer-' + str(number) + '-before-supervisor.json'), encode(observer.snapshot()))
            except BaseException as error:
                errors.append({'stage': 'passive_snapshot', 'type': type(error).__name__, 'message': str(error)})
            try:
                cleanup.extend(observer.cleanup())
            except BaseException as error:
                errors.append({'stage': 'sdk_cleanup', 'type': type(error).__name__, 'message': str(error)})
        if self.server is not None:
            try:
                cleanup.append(stop_process(self.server, self.server_identity, self.server.args))
            except BaseException as error:
                errors.append({'type': type(error).__name__, 'message': str(error)})
        for label, function in [('cleanup_receipt', lambda: write(self.root / 'cleanup.json', encode({
                'primary': primary, 'supervisor': cleanup, 'secondary_errors': errors, 'finished_utc': utc()}))),
                ('counters', lambda: write(self.root / 'observed-counters.json', encode(self.counts())))]:
            try:
                function()
            except BaseException as error:
                errors.append({'stage': label, 'type': type(error).__name__, 'message': str(error)})
        bad_cleanup = [row for row in cleanup if row.get('error') or row.get('returncode') is None]
        if errors or bad_cleanup:
            issue = FixtureError('SUPERVISOR_OR_EVIDENCE_ERROR: ' + json.dumps({'primary': primary,
                                 'secondary': errors, 'cleanup': bad_cleanup}, ensure_ascii=False))
            issue.original_primary = primary
            raise issue from value
        return False


if __name__ == '__main__':
    if len(sys.argv) < 3:
        raise SystemExit('worker arguments required')
    if sys.argv[1] == '--http-worker':
        server_worker(sys.argv[2])
    elif sys.argv[1] == '--sdk-worker':
        sdk_worker(sys.argv[2], sys.argv[3:])
    else:
        raise SystemExit('unknown worker')
