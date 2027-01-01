#!/usr/bin/env python3
"""One Taipei Wednesday/Friday feed slot; no formal write or Notion access."""
import sys
sys.dont_write_bytecode = True
import argparse
import base64
from contextlib import contextmanager
from contextvars import ContextVar
import datetime
import errno
import fcntl
import hashlib
import importlib.util
import json
import os
import platform
import stat
import subprocess
import re
import threading
import time
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
adapter_spec = importlib.util.spec_from_file_location('drive_listing_adapter', Path(__file__).parent/'lib/drive-native-adapter.py')
drive_listing = importlib.util.module_from_spec(adapter_spec); adapter_spec.loader.exec_module(drive_listing)
roots_spec = importlib.util.spec_from_file_location('workspace_roots', Path(__file__).parent/'lib/workspace_roots.py')
roots = importlib.util.module_from_spec(roots_spec); roots_spec.loader.exec_module(roots)
status_spec = importlib.util.spec_from_file_location('feed_status', Path(__file__).parent/'lib/feed-status.py')
feed_status = importlib.util.module_from_spec(status_spec); status_spec.loader.exec_module(feed_status)
refusal_spec = importlib.util.spec_from_file_location('codex_refusal', Path(__file__).parent/'lib/codex_refusal.py')
refusal = importlib.util.module_from_spec(refusal_spec); refusal_spec.loader.exec_module(refusal)
formal_spec = importlib.util.spec_from_file_location('formal_reader', Path(__file__).parent/'lib/drive-session/formal-reader.py')
formal_reader = importlib.util.module_from_spec(formal_spec); formal_spec.loader.exec_module(formal_reader)
NODE = 'node'
TAIPEI = datetime.timezone(datetime.timedelta(hours=8))
METHOD_FOLDER = '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'
OPTIONAL_NEW_METHODS = {'app-card-rules.md', 'app-writing-rules.md', 'delivery-contract.md'}


UPLOADER = Path(__file__).parent / 'lib/drive_api_uploader.py'
API_TRANSPORT = 'drive-api/v1'
PACKET_ID = '1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt'
NARRATIVE_FOLDER = '14CwPIq1n58fOtDxBNmY9DWzhEWkAlOPz'
NARRATIVE_GAP = ('週評缺件：本批由 controller 以 Drive API 直接上傳，不經模型讀 market-narrative；請 app 自讀 '
                 'https://drive.google.com/drive/folders/' + NARRATIVE_FOLDER
                 + ' 當週最新週評，記原檔名與一句主命題；缺檔照列 gap，不猜內容。')
# Test seam only: a loopback fake Drive server. Production passes nothing, so the uploader and
# the read-only checks use Google's endpoint and the uploader's default credential path.
DRIVE_API_BASE = None
_API = None


def api_module():
    global _API
    if _API is None:
        spec = importlib.util.spec_from_file_location('drive_api_uploader', UPLOADER)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        _API = module
    return _API


def google_reason(detail):
    # Google may return free text (even a file name). Only forward known short reasons.
    reason = re.sub(r'^HTTP [0-9]{3} ', '', feed_status.redact(str(detail)))
    if 'CERTIFICATE_VERIFY_FAILED' in reason:
        return 'CERTIFICATE_VERIFY_FAILED'
    if reason in {'invalid_grant', 'invalid_client', 'invalid_request', 'invalid_scope',
                  'unauthorized_client', 'access_denied', 'unsupported_grant_type',
                  'temporarily_unavailable', 'server_error', 'UNAUTHENTICATED', 'PERMISSION_DENIED',
                  'NOT_FOUND', 'RESOURCE_EXHAUSTED', 'INVALID_ARGUMENT', 'UNAVAILABLE'}:
        return reason
    return None


class ApiReader:
    """Read-only Drive API view with the NativeDrive interface (listing/metadata/raw/close).

    Uses only the uploader's GET helpers; it has no write method."""
    def __init__(self, *, deadline=None, max_timeout=None, read_retries=None):
        api = api_module()
        try:
            if deadline is not None:
                cap = float(max_timeout or 30)
                class DeadlineHttp(api.Http):
                    def request(self, *args, **kwargs):
                        rem = deadline - time.monotonic()
                        if rem <= 0:
                            raise TimeoutError('AMBUSH_READ_DEADLINE')
                        self.timeout = min(cap, rem)
                        return super().request(*args, **kwargs)
                http = DeadlineHttp(timeout=cap)
                reads = 1 if read_retries is None else read_retries
                backoff = 1.0 if DRIVE_API_BASE is None else 0
            else:
                retry = slot_retry.get()
                if retry and retry.attempt > 1:
                    class BoundedHttp(api.Http):
                        def request(self, *args, **kwargs):
                            self.timeout = retry.timeout(120)
                            return super().request(*args, **kwargs)
                    http = BoundedHttp()
                else:
                    http = api.Http(timeout=120)
                reads = 0 if retry and retry.attempt > 1 else (3 if DRIVE_API_BASE is None else 1)
                backoff = 2.0 if DRIVE_API_BASE is None else 0
            auth = api.Auth(api.load_credentials(api.DEFAULT_CREDENTIALS), http)
            base = api.allowed_endpoint(DRIVE_API_BASE or api.GOOGLE_API_BASE, api.GOOGLE_API_BASE)
            self.drive = api.DriveApi(auth, http, base, read_retries=reads, backoff=backoff)
        except api.Stop as error:
            raise ValueError('DRIVE_API_' + error.code) from None

    def call(self, method, *args):
        try:
            return method(*args)
        except api_module().Stop as error:
            detail = google_reason(error.detail)
            suffix = ': CERTIFICATE_VERIFY_FAILED' if detail == 'CERTIFICATE_VERIFY_FAILED' else ''
            failure = ValueError('DRIVE_API_' + error.code + suffix)
            failure.google_reason = detail
            failure.temporary = temporary_api_error(error.code, error.detail)
            raise failure from None

    @staticmethod
    def row(value):
        return {'id': value.get('id'), 'name': value.get('name'), 'title': value.get('name'),
                'mime_type': value.get('mimeType'), 'parent_ids': value.get('parents'), 'size': value.get('size'),
                'trashed': value.get('trashed', False)}

    def children(self, ident):
        return [self.row(value) for value in self.call(self.drive.list_children, ident)]

    def listing(self, ident):
        # list_children follows every page and refuses incompleteSearch; nothing is truncated.
        return {'files': self.children(ident), 'completeness': 'declared_complete', 'next_page_token': None}

    def metadata(self, ident):
        return self.row(self.call(self.drive.metadata, ident))

    def raw(self, meta):
        return self.call(self.drive.download, meta['id'])

    def close(self):
        pass


def feed_reader():
    """Read-only Drive access for the feed's method gate, second-feed packet check, and failure-notice readback."""
    return ApiReader()


def ambush_feed_reader(deadline):
    """Bounded read-only Drive reader for ambush preflight and relist (<=30s, <=remaining, <=1 retry)."""
    return ApiReader(deadline=deadline, max_timeout=30, read_retries=1)


INBOX_FOLDER = '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ'
DENIED_FOLDERS = {'1VU0wOKFfaPaPNpw1IZ3250recfAehnoV'}
FOLDER_MIME = 'application/vnd.google-apps.folder'
MATERIAL_MIME = {'.mjs': 'text/javascript', '.html': 'text/html', '.png': 'image/png',
                 '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.json': 'application/json',
                 '.md': 'text/markdown', '.csv': 'text/csv', '.txt': 'text/plain',
                 '.ttf': 'font/ttf', '.woff2': 'font/woff2'}


def card_material_rows(manifest):
    """Verify the bound inventory and every local original before any uploader runs."""
    binding = manifest.get('card_materials')
    if binding is None:
        return [], [], None  # Existing frozen research-only receipts remain verifiable.
    episode = manifest.get('episode')
    prefix = 'card-materials/' + str(episode)
    if not re.fullmatch(r'ep[1-9][0-9]*', str(episode)) or binding.get('episode') != episode \
            or binding.get('slot') not in {'wed', 'fri'} or binding.get('folder_path') != prefix + '/originals' \
            or binding.get('file_name') != 'card-materials-manifest.json' \
            or binding.get('mime_type') != 'application/json' or binding.get('publish_last') is not False \
            or binding.get('operation') != 'upload_or_reuse_exact' or 'folder_id' in binding:
        raise ValueError('CARD_MANIFEST_BINDING_INVALID')
    local = Path(binding['local_path'])
    if local.parts[-4:] != ('card-materials', episode, 'originals', 'card-materials-manifest.json'):
        raise ValueError('CARD_MANIFEST_LOCAL_INVALID')
    if local.is_symlink() or not local.is_file() or local.stat().st_size > 4 * 1024 * 1024:
        raise ValueError('CARD_MANIFEST_LOCAL_INVALID')
    raw = local.read_bytes()
    if len(raw) != binding.get('bytes') or hashlib.sha256(raw).hexdigest() != binding.get('sha256'):
        raise ValueError('CARD_MANIFEST_SHA_MISMATCH')
    cards = json.loads(raw)
    if cards.get('schema') != 'drive-card-materials/v1' or cards.get('episode') != episode \
            or cards.get('slot') != binding['slot'] or not isinstance(cards.get('files'), list) \
            or len(cards['files']) > 1000 or cards.get('gaps') != manifest.get('card_materials_gaps'):
        raise ValueError('CARD_MANIFEST_IDENTITY_MISMATCH')
    packet = json.loads(Path(manifest['files'][-1]['local_path']).read_bytes())
    air = datetime.date.fromisoformat(packet['air_date'])
    if packet['episode'] != episode or packet['slot'] != binding['slot'] \
            or cards.get('air_date') != air.strftime('%Y-%m-%d(%a)'):
        raise ValueError('CARD_PACKET_IDENTITY_MISMATCH')
    rows, folders, sources, total = [], set(), set(), 0
    def ancestors(folder):
        while folder:
            folders.add(folder)
            folder = str(Path(folder).parent) if '/' in folder else ''
    for row in cards['files']:
        source = row.get('source')
        if not isinstance(source, str) or '\\' in source or any(ord(c) < 32 for c in source) \
                or source.startswith('/') or any(p in {'', '.', '..'} for p in source.split('/')) or source in sources:
            raise ValueError('CARD_SOURCE_PATH_INVALID')
        sources.add(source)
        target = prefix + '/originals/' + source
        extension = Path(source).suffix
        if row.get('folder_path') != str(Path(target).parent) or row.get('file_name') != Path(target).name \
                or extension not in MATERIAL_MIME or row.get('mime_type') != MATERIAL_MIME[extension] \
                or row.get('operation') != 'upload_or_reuse_exact' or row.get('publish_last') is not False or 'folder_id' in row:
            raise ValueError('CARD_DESTINATION_OR_MIME_INVALID')
        expected = local.parent / source
        if Path(row['local_path']) != expected:
            raise ValueError('CARD_LOCAL_PATH_INVALID')
        for part in (expected, *expected.parents):
            if part.is_symlink(): raise ValueError('CARD_LOCAL_SYMLINK')
        if not expected.is_file() or expected.stat().st_size > 32 * 1024 * 1024:
            raise ValueError('CARD_FILE_CAPACITY_OR_MISSING')
        content = expected.read_bytes(); total += len(content)
        if len(content) != row.get('bytes') or hashlib.sha256(content).hexdigest() != row.get('sha256') \
                or total > 128 * 1024 * 1024:
            raise ValueError('CARD_LOCAL_BYTES_DRIFT_OR_CAPACITY')
        rows.append(row); ancestors(row['folder_path'])
    registries = [r for r in rows if r['source'] == 'episode-registry.json']
    root_registry = [r for r in manifest['files'] if r.get('source') == 'episode-registry.json']
    if len(registries) != 1 or len(root_registry) != 1 or registries[0]['sha256'] != cards.get('registry_sha256') \
            or root_registry[0]['sha256'] != cards['registry_sha256']:
        raise ValueError('CARD_REGISTRY_BINDING_MISMATCH')
    rows.append({**binding, 'source': 'generated card materials inventory'})
    ancestors(prefix + '/originals')
    return rows, sorted(folders, key=lambda p: (p.count('/'), p)), cards


def resolve_card_destinations(manifest, delivered):
    rows, paths, cards = card_material_rows(manifest)
    if cards is None:
        if delivered.get('verified_card_materials') or delivered.get('card_material_folders'):
            raise ValueError('UNBOUND_CARD_RECEIPT')
        return [], {}, []
    if delivered.get('card_materials_manifest_sha256') != manifest['card_materials']['sha256'] \
            or delivered.get('card_materials_gaps') != cards['gaps']:
        raise ValueError('CARD_RECEIPT_BINDING_MISMATCH')
    folders = delivered.get('card_material_folders')
    if not isinstance(folders, list) or len(folders) != len(paths):
        raise ValueError('CARD_FOLDER_READBACK_INCOMPLETE')
    by_path, by_id = {}, {}
    forbidden = {INBOX_FOLDER, METHOD_FOLDER, *DENIED_FOLDERS, delivered['packet_id']}
    for path in paths:
        matches = [row for row in folders if row.get('folder_path') == path]
        if len(matches) != 1: raise ValueError('CARD_FOLDER_PATH_DUPLICATE_OR_MISSING')
        row = matches[0]; ident = row.get('drive_id')
        parent = INBOX_FOLDER if '/' not in path else by_path[str(Path(path).parent)]['drive_id']
        if not isinstance(ident, str) or not re.fullmatch('[A-Za-z0-9_-]+', ident) or ident in by_id or ident in forbidden \
                or row.get('parent_id') != parent or row.get('name') != Path(path).name or row.get('mime_type') != FOLDER_MIME:
            raise ValueError('CARD_FOLDER_ANCESTRY_INVALID')
        by_path[path] = row; by_id[ident] = row
    witnesses = delivered.get('verified_card_materials')
    if not isinstance(witnesses, list) or len(witnesses) != len(rows):
        raise ValueError('CARD_READBACK_INCOMPLETE')
    resolved = []
    for row, witness in zip(rows, witnesses):
        folder = by_path[row['folder_path']]['drive_id']
        if any(witness.get(k) != row[k] for k in ('source', 'local_path', 'mime_type', 'bytes', 'sha256')) \
                or witness.get('parent_id') != folder or witness.get('readback_sha256') != row['sha256']:
            raise ValueError('CARD_READBACK_INCOMPLETE')
        resolved.append({**row, 'folder_id': folder})
    return resolved, by_id, witnesses


def slot_for(now, completed_slots=()):
    if now.tzinfo is None or now.utcoffset() is None:
        raise ValueError('AWARE_CLOCK_REQUIRED')
    local = now.astimezone(TAIPEI)
    slot = {2: 'wed', 4: 'fri'}.get(local.weekday())
    if not slot or (local.hour, local.minute) < ({'wed': (15, 35), 'fri': (15, 35)}[slot]):
        return None
    date = local.date().isoformat()
    return None if f'{date}:{slot}' in completed_slots or f'{date}:{slot}:{feed_number_for(now)}' in completed_slots else (date, slot)


def feed_number_for(now):
    local = now.astimezone(TAIPEI)
    return 2 if local.weekday() == 4 and (local.hour, local.minute) >= (18, 40) else 1


def first_feed(state_root, date, *, mainline_only=False):
    """Only a proved pre-upload stop or absence permits a late first delivery."""
    state = Path(state_root) / (date + '-fri-1.json')
    claimed = any(p.exists() or p.is_symlink() for p in (
        Path(state_root) / (date + '-fri-1' + suffix) for suffix in
        ('.prepare-resume-claim.json', '.before-prepare-resume.json', '.prepare-resume-request.json')))
    if state.is_symlink():
        raise ValueError('FIRST_FEED_STATE_UNSAFE')
    if not state.exists():
        if claimed and not mainline_only:
            raise ValueError('FIRST_FEED_RESUME_REQUIRES_READBACK')
        return None, None
    if not state.is_file():
        raise ValueError('FIRST_FEED_STATE_UNSAFE')
    first = json.loads(state.read_bytes())
    if first.get('date') != date or first.get('slot') != 'fri' or first.get('feed_number') != 1:
        raise ValueError('FIRST_FEED_IDENTITY_INVALID')
    # The supplement never writes a packet or retries the first batch. Only a
    # completed first batch can provide a verified episode and manifest here.
    if mainline_only and first.get('status') in {'STOPPED', 'UPLOAD_INTENT_UNKNOWN', 'RETRYABLE'}:
        return None, None
    if first.get('status') != 'DONE' and (first.get('resume') or claimed):
        raise ValueError('FIRST_FEED_RESUME_REQUIRES_READBACK')
    if first.get('status') == 'STOPPED' and first.get('stage') in {'prepare', 'method_preflight'} and 'upload' not in first:
        preparation = first.get('preparation') or {}
        if first.get('source_route') == formal_reader.MAC_LOCAL:
            window_closed = (first.get('reason') == 'FEED_RETRY_DEADLINE'
                             and first.get('stage') == 'method_preflight'
                             and first.get('retry_exhausted') is True
                             and first.get('external_mutations') == 0
                             and preparation.get('status') in {'READY', 'READY_PARTIAL'}
                             and re.fullmatch(r'ep[1-9][0-9]*', str(preparation.get('episode'))))
            if not window_closed and (preparation.get('pointer') or {}).get('late_first_allowed') is not True:
                raise ValueError('FIRST_FEED_PREPARE_REQUIRES_READBACK')
            return preparation.get('episode'), None
        return None, None
    exhausted = (first.get('status') == 'STOPPED' and first.get('stage') == 'upload'
                 and first.get('retry_exhausted') is True)
    if (first.get('status') == 'RETRYABLE' or exhausted) and retryable_no_upload(first.get('upload', {})):
        preparation = first.get('preparation') or {}
        if first.get('source_route') == formal_reader.MAC_LOCAL:
            return preparation['episode'], None
        return None, None
    if first.get('status') != 'DONE':
        raise ValueError('FIRST_FEED_UPLOAD_UNKNOWN_REQUIRES_READBACK')
    ready = first['preparation']
    verify_upload_receipt(ready, first['upload'])
    final = Path(first['upload']['final_manifest_path'])
    manifest = json.loads(final.read_bytes())
    if manifest.get('feed_number') != 1:
        raise ValueError('FIRST_FEED_IDENTITY_INVALID')
    return ready['episode'], str(final)


def no_slot_receipt(now):
    local = now.astimezone(TAIPEI)
    date = local.date().isoformat()
    reason = 'NON_FEED_DAY' if local.weekday() not in (2, 4) else 'BEFORE_FEED_TIME'
    # 休市日照常錄音，所以照常放料；資料日由 prepare-drive-session 依休市表寫成最後交易日。
    if slot_for(now) is not None:
        return None
    return {'status': 'NO_SLOT', 'reason': reason,
            'date': date, 'date_label': local.strftime('%Y-%m-%d(%a)'), 'external_mutations': 0}


def proved_no_upload(result):
    return (result.get('status') == 'CAPACITY' and result.get('pre_execution') is True
            and type(result.get('external_mutations')) is int and result['external_mutations'] == 0)


def retryable_usage_limit(result):
    attempts = result.get('model_attempts', [])
    return (result.get('status') == 'RETRYABLE' and bool(attempts) and all(proved_no_upload(a) for a in attempts)
            and any(a.get('reason') == 'USAGE_LIMIT' for a in attempts))


def api_not_written(result):
    """Drive API uploader exit 2 with a NOT_WRITTEN receipt: proved that nothing was written."""
    return (result.get('status') == 'RETRYABLE' and result.get('transport') == API_TRANSPORT
            and result.get('reason') == 'DRIVE_API_NOT_WRITTEN' and result.get('pre_execution') is True
            and result.get('write_state') == 'NOT_WRITTEN' and result.get('api_exit_code') == 2
            and type(result.get('external_mutations')) is int and result['external_mutations'] == 0)


def retryable_no_upload(result):
    """Either proved no-upload outcome; both follow the existing RETRYABLE rules."""
    return retryable_usage_limit(result) or api_not_written(result)


# Bound to one locked natural slot only. Replay, explicit resume and readback
# retain their existing budgets. All three phases share the two extra attempts.
slot_retry = ContextVar('slot_retry', default=None)


class RetryWindowClosed(Exception):
    """Raised before starting a writer, never after the subprocess was launched."""


class SlotRetry:
    def __init__(self, deadline):
        self.deadline = deadline
        self.attempt = 1
        self.previous_upload = None
        self.reserve = 120  # allow at least one normal Drive request, or the last attempt's elapsed time
        self.episode = None

    def wait(self, *, upload=False):
        if self.attempt >= 3:
            return False
        delay = 5 * self.attempt
        reserve = self.reserve if upload else 0
        if time.monotonic() + delay + reserve >= self.deadline:
            return False
        time.sleep(delay)
        if time.monotonic() + reserve >= self.deadline:
            return False
        self.attempt += 1
        return True

    def reserve_files(self, count):
        # Serial session, PUT, metadata, raw readback and listing. Five seconds
        # per row is an admission estimate, never an extension of the deadline.
        self.reserve = max(self.reserve, 5 * count)

    def check_writer(self):
        if self.attempt > 1 and time.monotonic() + self.reserve >= self.deadline:
            raise RetryWindowClosed('FEED_RETRY_DEADLINE')

    def timeout(self, maximum):
        # Preserve the original first invocation, including cutoff partials.
        if self.attempt == 1:
            return maximum
        left = self.deadline - time.monotonic()
        if left <= 0:
            raise TimeoutError('FEED_RETRY_DEADLINE')
        return min(maximum, left)


def temporary_api_error(code, detail):
    return (code in {'DRIVE_READ_FAILED', 'TOKEN_REFRESH_TRANSPORT', 'LOCAL_FILE_UNREADABLE'}
            or code in {'TOKEN_REFRESH_REJECTED', 'DRIVE_READ_REJECTED', 'UPLOAD_REJECTED',
                        'UPDATE_REJECTED', 'FOLDER_CREATE_REJECTED'}
            and bool(re.search(r'\bHTTP (?:408|429|5[0-9]{2})\b|HTTP 0 session start failed: transport ', detail or '')))


def temporary_read(error, stage):
    # A timed-out collector may still have children running. Only the read-only
    # method preflight can repeat a subprocess timeout.
    if isinstance(error, subprocess.TimeoutExpired):
        return stage == 'method_preflight'
    return (isinstance(error, (FileNotFoundError, TimeoutError, ConnectionError))
            or isinstance(error, OSError) and error.errno in {
                errno.EAGAIN, errno.EBUSY, errno.ESTALE, errno.EIO, errno.ECONNRESET, errno.ECONNREFUSED,
                errno.ENETUNREACH, errno.EHOSTUNREACH, errno.ETIMEDOUT, errno.EPIPE}
            or getattr(error, 'temporary', False)
            or str(error).partition(':')[0] in {
                'SOURCE_REQUIRED_MISSING', 'SOURCE_CHANGED_DURING_READ', 'LOCAL_SOURCE_IO_EAGAIN',
                'LOCAL_SOURCE_IO_EBUSY', 'LOCAL_SOURCE_IO_ESTALE', 'LOCAL_SOURCE_IO_ETIMEDOUT',
                'LOCAL_SOURCE_IO_ENOENT', 'LOCAL_SOURCE_IO_EIO',
                'DRIVE_API_DRIVE_READ_FAILED', 'DRIVE_API_TOKEN_REFRESH_TRANSPORT',
                'BOUNDED_RPC_METADATA_DEADLINE', 'RPC_ERROR_CODE_429', 'RPC_ERROR_CODE_500',
                'RPC_ERROR_CODE_502', 'RPC_ERROR_CODE_503', 'RPC_ERROR_CODE_504'})


def not_written_receipt(code, value):
    return (code == 2 and isinstance(value, dict) and value.get('status') == 'STOPPED'
            and value.get('write_state') == 'NOT_WRITTEN' and value.get('created') == []
            and value.get('unknown_write') is None
            and all(isinstance(row, dict) and row.get('operation') == 'REUSED'
                    for group in ('files', 'folders') for row in value.get(group, [])))


def temporary_no_upload(result):
    if retryable_usage_limit(result):
        return result.get('external_mutations', 0) == 0 and not result.get('write_state')
    # A deterministic conflict or credential failure is not a transient outage.
    return api_not_written(result) and (not result.get('error') or result.get('temporary') is True
                                        or temporary_api_error(result['error'], None))


def attempt_models(ready, attempt, max_attempts=3, tracker=None):
    """Retry only a proved pre-execution capacity refusal; keep one packet identity."""
    history = []
    if type(max_attempts) is not int or not 1 <= max_attempts <= 3:
        raise ValueError('MODEL_ATTEMPT_BUDGET_INVALID')
    for model in ('gpt-6.1-sol', 'gpt-6-sol', 'gpt-5.6-sol')[:max_attempts]:
        result = (tracker.run('upload', lambda: attempt(model, ready), missing=ready.get('gaps', []), unknown_write=True)
                  if tracker else attempt(model, ready))
        history.append({'model': model, **result})
        if result.get('status') == 'DONE' and result.get('episode') == ready.get('episode'):
            return {**result, 'model_attempts': history}
        if not proved_no_upload(result):
            break
    retry = {'status': 'RETRYABLE', 'reason': 'USAGE_LIMIT_BEFORE_UPLOAD', 'model_attempts': history, 'external_mutations': 0}
    if retryable_usage_limit(retry):
        return retry
    return {'status': 'STOPPED', 'reason': 'model failed or external mutation not proven absent',
            'model_attempts': history}


def pre_execution_capacity(raw):
    return refusal.pre_execution_refusal(raw) is not None


def validate_destinations(manifest):
    # market-narrative (the third brief folder) is read-only, never a destination.
    for group, folder in (('files', INBOX_FOLDER), ('method_candidates', METHOD_FOLDER)):
        for row in manifest.get(group, []):
            if row.get('folder_id') in DENIED_FOLDERS:
                raise ValueError('DRIVE_FOLDER_OUTSIDE_SCOPE: DRIVE_FOLDER_DENIED')
            if row.get('folder_id') != folder:
                raise ValueError('DRIVE_FOLDER_OUTSIDE_SCOPE')
    card_material_rows(manifest)


def status_projection(row):
    return (row.get('source') == 'generated feed status' and row.get('file_name') == 'feed-status.json'
            and row.get('folder_id') == INBOX_FOLDER and row.get('mime_type') == 'application/json'
            and row.get('operation') == 'update_or_create_unique' and row.get('publish_last') is False)


AMBUSH_FEED_MIMES = {
    '6-選股料-0-先看說明.md': 'text/markdown',
    '6-選股料-0-資料說明.json': 'application/json',
    '6-選股料-1-全市場.csv': 'text/csv',
    '6-選股料-2-下週事件.csv': 'text/csv',
    '6-選股料-3-財報.csv': 'text/csv',
    '6-選股料-4-重大公告.csv': 'text/csv',
    '6-選股料-5-備用輕量.csv': 'text/csv',
}


def ambush_feed_projection(row):
    name = row.get('file_name')
    return (name in AMBUSH_FEED_MIMES
            and row.get('source') == 'generated ambush data:' + name
            and row.get('folder_id') == INBOX_FOLDER
            and row.get('mime_type') == AMBUSH_FEED_MIMES[name]
            and row.get('operation') == 'update_or_create_unique'
            and row.get('publish_last') is False)


def verify_upload_events(ready, delivered, final):
    """Replay frozen Apps call envelopes, never invoke an uploader or trust DONE alone.

    This validates recorded evidence, not its external authenticity. Native acceptance
    must retain the original launcher/tool transcript independently of this file.
    """
    validate_destinations(final)
    path = Path(delivered.get('event_log_path', ''))
    if path.is_symlink() or path.resolve().parent != Path(ready['manifest']).resolve().parent or not path.is_file():
        raise ValueError('UPLOAD_EVENT_LOG_MISSING_OR_OUTSIDE_ATTEMPT')
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != delivered.get('event_log_sha256'):
        raise ValueError('UPLOAD_EVENT_LOG_SHA_MISMATCH')
    trace = json.loads(raw)
    if not isinstance(trace, dict) or trace.get('schema') != 'drive-upload-events/v1' or trace.get('episode') != ready['episode'] \
            or trace.get('source_manifest_sha256') != ready['manifest_sha256']:
        raise ValueError('UPLOAD_EVENT_IDENTITY_MISMATCH')
    card_rows, card_folders, card_witnesses = resolve_card_destinations(final, delivered)
    selected = {row['file_name'] for row in ready['method_plan']['methods']} if 'method_plan' in ready else None
    methods = [row for row in final.get('method_candidates', [])
               if selected is None or row['file_name'] in selected]
    # Only roots present in this validated run may be inspected; this grants no mutation rights.
    metadata_roots = {row['folder_id'] for row in final['files'] + final.get('method_candidates', [])}
    rows = final['files'] + methods + card_rows
    witnesses = delivered['verified_files'] + delivered['verified_methods'] + card_witnesses
    expected = {}
    for row, witness in zip(rows, witnesses):
        ident = witness.get('drive_id')
        if not isinstance(ident, str) or not re.fullmatch(r'[A-Za-z0-9_-]+', ident) or ident in expected \
                or ident in card_folders or ident in {INBOX_FOLDER, METHOD_FOLDER, *DENIED_FOLDERS}:
            raise ValueError('EVENT_DRIVE_ID_MISSING_OR_REUSED')
        expected[ident] = row
    packet_id = delivered['packet_id']
    if expected.get(packet_id) != final['files'][-1]:
        raise ValueError('PACKET_WITNESS_ID_MISMATCH')
    packet = json.loads(Path(final['files'][-1]['local_path']).read_bytes())
    if set(packet) not in ({'episode', 'air_date', 'slot', 'data_as_of', 'phase'}, {'episode', 'air_date', 'slot', 'data_as_of', 'phase', 'feed_number'}) or (packet.get('feed_number') is not None and (packet['slot'] != 'fri' or type(packet['feed_number']) is not int or packet['feed_number'] not in (1, 2) or packet['feed_number'] != final.get('feed_number'))) or packet['episode'] != ready['episode'] \
            or packet['phase'] != 'writing' or packet['slot'] not in {'wed', 'fri'}:
        raise ValueError('PACKET_FIVE_FIELD_IDENTITY_MISMATCH')
    if final.get('feed_number') == 2 and (packet.get('feed_number') != 2 or packet.get('slot') != 'fri'):
        raise ValueError('SECOND_FEED_PACKET_NUMBER_MISMATCH')
    air = datetime.date.fromisoformat(packet['air_date'])
    data = datetime.date.fromisoformat(packet['data_as_of'])
    if air.weekday() != {'wed': 2, 'fri': 4}[packet['slot']] or data > air:
        raise ValueError('PACKET_DATE_OR_SLOT_MISMATCH')
    dependencies = set(expected) - {packet_id}
    verified, metadata, listings, mutations, before_raw = set(), {}, {}, set(), set()
    pending_scans = {}
    # Last complete listing per folder in this trace; unlike `listings` it survives a
    # relist in progress, so a relist may restart just above that proven count.
    proven_listings = {}
    created_files, pending_readbacks = set(), set()
    verified_folders, created_folders = set(), set()
    packet_complete = False
    events = trace.get('events')
    if not isinstance(events, list) or not events:
        raise ValueError('UPLOAD_EVENTS_EMPTY')
    for event in events:
        if not isinstance(event, dict) or not isinstance(event.get('arguments'), dict) or not isinstance(event.get('result', {}), dict):
            raise ValueError('EVENT_ENVELOPE_INVALID')
        tool, args = event.get('tool'), event['arguments']
        if tool != 'google_drive.list_folder' and pending_scans:
            raise ValueError('EVENT_LIST_INCOMPLETE')
        result = event.get('result', {})
        value = result.get('structuredContent') if not result.get('isError') else None
        if tool == 'google_drive.list_folder':
            match = re.fullmatch(r'https://drive.google.com/drive/folders/([A-Za-z0-9_-]+)', args.get('url', ''))
            if not match or set(args) != {'url', 'top_k'}:
                raise ValueError('EVENT_LIST_INCOMPLETE')
            if match[1] not in {INBOX_FOLDER, METHOD_FOLDER, *verified_folders}:
                raise ValueError('EVENT_FOLDER_NOT_VERIFIED')
            try:
                complete = drive_listing.listing_scan(value, args['top_k'], pending_scans.get(match[1]),
                                                      proven_listings.get(match[1]))
            except ValueError as error:
                raise ValueError('EVENT_LIST_INCOMPLETE') from error
            if complete:
                listings[match[1]] = value['files']
                proven_listings[match[1]] = value['files']
                pending_scans.pop(match[1], None)
                # An early raw read is provisional until a later complete listing
                # proves the newly uploaded ID is the only file with that name.
                for ident in list(pending_readbacks):
                    row = expected[ident]
                    if row['folder_id'] != match[1]:
                        continue
                    same = [x for x in value['files'] if (x.get('name') or x.get('title')) == row['file_name']]
                    if len(same) != 1 or same[0].get('id') != ident:
                        raise ValueError('EVENT_MISSING_OR_DUPLICATE_NAME')
                    pending_readbacks.remove(ident)
                    verified.add(ident)
            else:
                listings.pop(match[1], None)
                pending_scans[match[1]] = (args['top_k'], value['files'])
        elif tool == 'google_drive.get_file_metadata':
            if not isinstance(value, dict) or value.get('id') != args.get('fileId'):
                raise ValueError('EVENT_METADATA_ID_MISMATCH')
            ident = args['fileId']
            if ident in metadata_roots:
                if set(args) != {'fileId'} or value.get('mime_type') != FOLDER_MIME:
                    raise ValueError('EVENT_ROOT_FOLDER_METADATA_MISMATCH')
            elif ident in card_folders:
                row = card_folders[ident]
                same = [x for x in listings.get(row['parent_id'], []) if (x.get('name') or x.get('title')) == row['name']]
                if row['parent_id'] not in {INBOX_FOLDER, *verified_folders} or len(same) != 1 or same[0].get('id') != ident \
                        or (value.get('title') or value.get('name')) != row['name'] \
                        or value.get('parent_ids') != [row['parent_id']] or value.get('mime_type') != FOLDER_MIME:
                    raise ValueError('EVENT_CARD_FOLDER_METADATA_MISMATCH')
                verified_folders.add(ident)
            elif ident not in expected:
                raise ValueError('EVENT_METADATA_OUTSIDE_SCOPE')
            metadata[args['fileId']] = value
            verified.discard(args['fileId'])
            pending_readbacks.discard(args['fileId'])
        elif tool == 'google_drive.create_folder':
            if packet_complete: raise ValueError('MUTATION_AFTER_PACKET_READBACK')
            matches = [ident for ident, row in card_folders.items() if row['name'] == args.get('name')
                       and row['parent_id'] == args.get('parent_folder')]
            if len(matches) != 1: raise ValueError('EVENT_FOLDER_CREATE_OUTSIDE_SCOPE')
            ident = matches[0]; row = card_folders[ident]
            if set(args) != {'name', 'parent_folder'} or row['parent_id'] not in {INBOX_FOLDER, *verified_folders} \
                    or row['parent_id'] not in listings or ident in created_folders \
                    or any((x.get('name') or x.get('title')) == row['name'] for x in listings[row['parent_id']]) \
                    or (value is not None and (not isinstance(value, dict) or value.get('id') != ident)):
                raise ValueError('EVENT_FOLDER_CREATE_NOT_ABSENT_OR_REPEATED')
            created_folders.add(ident)
            verified_folders.discard(ident)
        elif tool in {'google_drive.update_file', 'google_drive.upload_file'}:
            if packet_complete:
                raise ValueError('MUTATION_AFTER_PACKET_READBACK')
            if tool.endswith('update_file'):
                ident = args.get('fileId')
            else:
                matches = [ident for ident, row in expected.items() if row['file_name'] == args.get('file_name')
                           and row['folder_id'] == args.get('parent_folder_id')]
                ident = value.get('id') if isinstance(value, dict) else None
                if not ident or len(matches) != 1 or ident != matches[0]:
                    raise ValueError('EVENT_UPLOAD_ID_MISMATCH')
                if ident == packet_id or expected.get(ident, {}).get('folder_id') not in {INBOX_FOLDER, *verified_folders}:
                    raise ValueError('EVENT_CREATE_OUTSIDE_SCOPE')
            if ident not in expected or ident in mutations:
                raise ValueError('EVENT_MUTATION_OUTSIDE_SCOPE_OR_REPEATED')
            if ident == packet_id and (not dependencies <= verified or verified_folders != set(card_folders)):
                raise ValueError('PACKET_PUBLISHED_BEFORE_RAW_READBACK')
            row = expected[ident]
            if row['folder_id'] in DENIED_FOLDERS or args.get('parent_folder_id') in DENIED_FOLDERS:
                raise ValueError('DRIVE_FOLDER_OUTSIDE_SCOPE: DRIVE_FOLDER_DENIED')
            if row['folder_id'] not in {INBOX_FOLDER, METHOD_FOLDER, *verified_folders}:
                raise ValueError('DRIVE_FOLDER_OUTSIDE_SCOPE')
            same = [x for x in listings.get(row['folder_id'], []) if (x.get('name') or x.get('title')) == row['file_name']]
            if tool.endswith('upload_file'):
                if row['folder_id'] not in listings or same:
                    raise ValueError('EVENT_CREATE_REQUIRES_ABSENT_UNIQUE_NAME')
            elif len(same) != 1 or same[0].get('id') != ident or ident not in before_raw:
                raise ValueError('EVENT_UPDATE_REQUIRES_UNIQUE_BEFORE_RAW')
            elif ident != packet_id and final.get('feed_number') == 2 and not status_projection(row) and not ambush_feed_projection(row):
                raise ValueError('SECOND_FEED_IMMUTABLE_SOURCE_UPDATE')
            elif ident != packet_id and row['folder_id'] != '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW' and row.get('source') != 'generated routing note' and not status_projection(row) and not ambush_feed_projection(row):
                raise ValueError('EVENT_IMMUTABLE_SOURCE_UPDATE')
            if args.get('file_uri') != row['local_path'] or args.get('mime_type') != row['mime_type'] \
                    or any(args.get(key) for key in ('name', 'addParents', 'removeParents')) \
                    or (tool.endswith('update_file') and args.get('parent_folder_id')):
                raise ValueError('EVENT_MUTATION_BYTES_OR_SCOPE_MISMATCH')
            if ident == packet_id: packet_complete = True
            mutations.add(ident)
            if tool.endswith('upload_file'):
                created_files.add(ident)
            verified.discard(ident)
            metadata.pop(ident, None)
        elif tool == 'google_drive.fetch':
            match = re.fullmatch(r'https://drive.google.com/file/d/([A-Za-z0-9_-]+)/view', args.get('url', ''))
            ident = match[1] if match else None
            if ident not in expected or args.get('download_raw_file') is not True or args.get('include_base64') is not True \
                    or not isinstance(value, dict) or value.get('id', ident) != ident:
                raise ValueError('EVENT_RAW_READBACK_MISSING')
            row, meta = expected[ident], metadata.get(ident, {})
            if row['folder_id'] not in {INBOX_FOLDER, METHOD_FOLDER, *verified_folders}:
                raise ValueError('EVENT_FOLDER_NOT_VERIFIED')
            same = [x for x in listings.get(row['folder_id'], []) if (x.get('name') or x.get('title')) == row['file_name']]
            early_created = not same and ident in created_files
            if not early_created and (len(same) != 1 or same[0].get('id') != ident):
                raise ValueError('EVENT_MISSING_OR_DUPLICATE_NAME')
            if (meta.get('title') or meta.get('name')) != row['file_name'] or meta.get('parent_ids') != [row['folder_id']] \
                    or meta.get('mime_type') != row['mime_type']:
                raise ValueError('EVENT_METADATA_SCOPE_MISMATCH')
            content = base64.b64decode(value.get('b64_string', ''), validate=True)
            if type(value.get('file_size_bytes')) is not int or value['file_size_bytes'] != len(content) or str(meta.get('size')) != str(len(content)):
                raise ValueError('EVENT_RAW_SIZE_MISMATCH')
            if ident == packet_id and ident not in mutations and final.get('feed_number') == 2 and hashlib.sha256(content).hexdigest() != final.get('previous_feed_packet_sha256'):
                raise ValueError('SECOND_FEED_IMMEDIATE_BEFORE_PACKET_CHANGED')
            before_raw.add(ident)
            if len(content) != row['bytes'] or hashlib.sha256(content).hexdigest() != row['sha256']:
                # Before raw is preserved for an allowed update, never counted as final readback.
                if ident not in mutations and (ident == packet_id or row['folder_id'] == '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'
                                               or row.get('source') == 'generated routing note' or status_projection(row) or ambush_feed_projection(row)):
                    continue
                raise ValueError('EVENT_RAW_BYTES_MISMATCH')
            if early_created:
                verified.discard(ident)
                pending_readbacks.add(ident)
            elif ident != packet_id or (dependencies <= verified and verified_folders == set(card_folders)):
                verified.add(ident)
                if ident == packet_id: packet_complete = True
        else:
            raise ValueError('EVENT_TOOL_OUTSIDE_SCOPE')
    for ident, row in expected.items():
        same = [x for x in listings.get(row['folder_id'], []) if (x.get('name') or x.get('title')) == row['file_name']]
        if len(same) != 1 or same[0].get('id') != ident:
            raise ValueError('EVENT_FINAL_MISSING_OR_DUPLICATE_NAME')
    for ident, row in card_folders.items():
        same = [x for x in listings.get(row['parent_id'], []) if (x.get('name') or x.get('title')) == row['name']]
        if len(same) != 1 or same[0].get('id') != ident:
            raise ValueError('EVENT_FINAL_CARD_FOLDER_DUPLICATE_OR_MISSING')
    if pending_scans:
        raise ValueError('EVENT_LIST_INCOMPLETE')
    if verified != set(expected) or verified_folders != set(card_folders) \
            or delivered['external_mutations'] != len(mutations) + len(created_folders):
        raise ValueError('EVENT_READBACK_OR_MUTATION_COUNT_INCOMPLETE')


def plan_method_updates(manifest, inventory):
    """Plan existing-ID updates only from a complete, raw-readback inventory.

    The uploader still performs the existing before/update/readback sequence.
    This function has no transport and cannot create missing Drive files.
    """
    validate_destinations(manifest)
    folder = '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'
    if inventory.get('folder_id') != folder or inventory.get('complete') is not True \
            or not isinstance(inventory.get('files'), list):
        raise ValueError('METHOD_INVENTORY_INCOMPLETE')
    plan, gaps = [], []
    for expected in manifest.get('method_candidates', []):
        name = expected['file_name']
        local = Path(expected['local_path'])
        if local.is_symlink() or not local.is_file() or local.stat().st_size != expected['bytes'] \
                or hashlib.sha256(local.read_bytes()).hexdigest() != expected['sha256']:
            raise ValueError('METHOD_LOCAL_BYTES_DRIFT: ' + name)
        found = [row for row in inventory['files'] if row.get('name') == name]
        if not found and name in OPTIONAL_NEW_METHODS:
            gaps.append({'file_name': name, 'reason': '規則未接線：Drive method 缺檔，等 Claude 首次建立'})
            continue
        if len(found) != 1:
            raise ValueError('METHOD_EXISTING_UNIQUE_REQUIRED: ' + name)
        existing = found[0]
        if not existing.get('id') or existing.get('parents') != [folder] \
                or existing.get('mime_type') != expected['mime_type'] \
                or not re.fullmatch(r'[a-f0-9]{64}', existing.get('raw_sha256', '')):
            raise ValueError('METHOD_RAW_INVENTORY_INVALID: ' + name)
        plan.append({'file_name': name, 'file_id': existing['id'], 'folder_id': folder,
                     'operation': 'reuse' if existing['raw_sha256'] == expected['sha256'] else 'update',
                     'before_sha256': existing['raw_sha256'], 'sha256': expected['sha256'],
                     'before_path': existing.get('before_path')})
    return {'status': 'PLANNED_EXISTING_IDS_ONLY', 'external_mutations': 0,
            'methods': plan, 'method_gaps': manifest.get('method_gaps', []) + gaps}


def check_methods(manifest, evidence_root, *, read_only=None):
    """Read actual native metadata/raw bytes, then plan; no model-supplied hashes."""
    validate_destinations(manifest)
    candidates = manifest.get('method_candidates', [])
    inventory = {'folder_id': METHOD_FOLDER, 'complete': True, 'files': []}
    read = read_only or (lambda call: call())
    if candidates:
        drive = read(feed_reader)
        try:
            # NativeDrive rejects bounded/full/incomplete listings instead of guessing completeness.
            listing = read(lambda: drive.listing(METHOD_FOLDER))
            if listing.get('next_page_token') or not isinstance(listing.get('files'), list):
                raise ValueError('METHOD_INVENTORY_INCOMPLETE')
            names = {row['file_name'] for row in candidates}
            for row in listing['files']:
                name = row.get('name', row.get('title'))
                if name not in names:
                    continue
                meta = read(lambda: drive.metadata(row['id']))
                if meta.get('id') != row['id'] or meta.get('name', meta.get('title')) != name \
                        or meta.get('parent_ids') != [METHOD_FOLDER] or meta.get('mime_type') != 'text/markdown':
                    raise ValueError('METHOD_RAW_INVENTORY_INVALID: ' + name)
                raw = read(lambda: drive.raw(meta))
                digest = hashlib.sha256(raw).hexdigest()
                # Address saved bytes by their digest, never a remote name/path.
                before = Path(evidence_root) / 'method-before' / digest
                before.parent.mkdir(parents=True, exist_ok=True)
                before.write_bytes(raw)
                inventory['files'].append({'id': meta['id'], 'name': name, 'parents': meta['parent_ids'],
                    'mime_type': meta['mime_type'], 'raw_sha256': digest, 'before_path': str(before.resolve())})
        finally:
            drive.close()
    root = Path(evidence_root)
    root.mkdir(parents=True, exist_ok=True)
    (root / 'method-inventory.json').write_text(json.dumps(inventory, ensure_ascii=False, indent=2) + '\n')
    plan = plan_method_updates(manifest, inventory)
    (root / 'method-plan.json').write_text(json.dumps(plan, ensure_ascii=False, indent=2) + '\n')
    return plan


def preflight_upload(ready):
    def read_only(call):
        if slot_retry.get():  # the scheduled controller owns the entire preflight retry budget
            return call()
        # Only transport failures may repeat a read. Schema, completeness, local
        # bytes and identity checks remain single-attempt deterministic gates.
        for attempt in range(3):
            try:
                return call()
            except (OSError, RuntimeError, subprocess.TimeoutExpired) as error:
                temporary = (isinstance(error, (TimeoutError, ConnectionError, subprocess.TimeoutExpired))
                    or isinstance(error, OSError) and error.errno in {
                        errno.EAGAIN, errno.ECONNRESET, errno.ECONNREFUSED,
                        errno.ENETUNREACH, errno.EHOSTUNREACH, errno.ETIMEDOUT, errno.EPIPE}
                    or type(error) is RuntimeError and str(error) in {
                        'BOUNDED_RPC_METADATA_DEADLINE', 'RPC_ERROR_CODE_429',
                        'RPC_ERROR_CODE_500', 'RPC_ERROR_CODE_502',
                        'RPC_ERROR_CODE_503', 'RPC_ERROR_CODE_504'})
                if not temporary or attempt == 2:
                    raise
                time.sleep(0.25 * (attempt + 1))

    manifest_path = Path(ready['manifest'])
    raw = manifest_path.read_bytes()
    if manifest_path.is_symlink() or hashlib.sha256(raw).hexdigest() != ready['manifest_sha256']:
        raise ValueError('MANIFEST_CHANGED_BEFORE_METHOD_CHECK')
    manifest = json.loads(raw)
    root = manifest_path.resolve().parent
    if manifest.get('feed_number') in (2, 'supplement'):
        # Refuse a packet changed by recording/adoption or another writer since feed 1.
        drive = read_only(feed_reader)
        try:
            meta = read_only(lambda: drive.metadata('1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt'))
            if meta.get('id') != '1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt' or meta.get('parent_ids') != [INBOX_FOLDER] or meta.get('name', meta.get('title')) != 'session-packet.json' or meta.get('mime_type') != 'application/json':
                raise ValueError('SECOND_FEED_CURRENT_PACKET_SCOPE_MISMATCH')
            packet_raw = read_only(lambda: drive.raw(meta))
            if hashlib.sha256(packet_raw).hexdigest() != manifest.get('previous_feed_packet_sha256'):
                raise ValueError('SECOND_FEED_CURRENT_PACKET_CHANGED')
            (root / 'first-packet-before-supplement.raw.json').write_bytes(packet_raw)
        finally:
            drive.close()
    plan = check_methods(manifest, root, read_only=read_only)
    if plan['method_gaps']:
        existing_gaps = manifest.get('method_gaps', [])
        manifest['method_gaps'] = plan['method_gaps']
        manifest['research_ready'] = False
        ready = {**ready, 'research_ready': False}
        notes = [row for row in manifest['files'] if row.get('source') == 'generated routing note']
        if len(notes) != 1:
            raise ValueError('METHOD_GAPS_ROUTING_NOTE_REQUIRED')
        note = notes[0]
        source = Path(note['local_path'])
        note_raw = source.read_bytes()
        if source.is_symlink() or len(note_raw) != note['bytes'] or hashlib.sha256(note_raw).hexdigest() != note['sha256']:
            raise ValueError('METHOD_GAPS_ROUTING_NOTE_DRIFT')
        extra = '\n' + '\n'.join(
            '- 未讀到：method: ' + gap['file_name'] + '：' + gap['reason'] for gap in plan['method_gaps'] if gap not in existing_gaps) + '\n研究原料與 packet 照常交付；app 需等規則接線才製作。\n'
        text = note_raw.decode()
        marker = '\n## 本集固定單元'
        if marker in text:
            text = text.replace(marker, extra + marker, 1)
        else:
            text = '## 本次缺件（第一屏）\n' + extra + '\n' + text
        text = text.replace('research_ready=true', 'research_ready=false')
        updated = text.encode()
        manifest['gaps'] = list(dict.fromkeys(manifest.get('gaps', []) + ['method: '+gap['file_name']+'：'+gap['reason'] for gap in plan['method_gaps']]))
        ready = {**ready, 'gaps': manifest['gaps']}
        target = root / 'START-HERE-method-checked.md'
        target.write_bytes(updated)
        note.update(local_path=str(target), bytes=len(updated), sha256=hashlib.sha256(updated).hexdigest())
        # Keep the preparation's original manifest and five-field packet bytes intact.
        manifest_path = root / 'method-checked-upload-manifest.json'
        raw = (json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode()
        manifest_path.write_bytes(raw)
    return {**ready, 'manifest': str(manifest_path), 'manifest_sha256': hashlib.sha256(raw).hexdigest(),
            'method_plan': plan, 'method_plan_path': str(root / 'method-plan.json')}


def verify_upload_receipt(ready, delivered):
    if delivered.get('status') != 'DONE' or delivered.get('episode') != ready['episode'] \
            or delivered.get('source_manifest_sha256') != ready['manifest_sha256'] \
            or delivered.get('packet_id') != '1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt':
        raise ValueError('UPLOAD_RECEIPT_IDENTITY_MISMATCH')
    if hashlib.sha256(Path(ready['manifest']).read_bytes()).hexdigest() != ready['manifest_sha256']:
        raise ValueError('SOURCE_MANIFEST_CHANGED')
    original = json.loads(Path(ready['manifest']).read_text())
    validate_destinations(original)
    final_path = Path(delivered['final_manifest_path']).resolve()
    if final_path.name != 'final-upload-manifest.json' or final_path.parent != Path(ready['manifest']).resolve().parent:
        raise ValueError('FINAL_MANIFEST_OUTSIDE_ATTEMPT')
    raw = final_path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != delivered.get('final_manifest_sha256'):
        raise ValueError('FINAL_MANIFEST_SHA_MISMATCH')
    final = json.loads(raw)
    if {key: value for key, value in final.items() if key != 'files'} != {key: value for key, value in original.items() if key != 'files'} \
            or len(final['files']) != len(original['files']):
        raise ValueError('FINAL_MANIFEST_STRUCTURE_CHANGED')
    seen = set()
    verified = delivered.get('verified_files')
    if not isinstance(verified, list) or len(verified) != len(final['files']):
        raise ValueError('DRIVE_READBACK_INCOMPLETE')
    for before, after, witness in zip(original['files'], final['files'], verified):
        if before['source'] == 'generated routing note':
            if any(before.get(key) != after.get(key) for key in before if key not in {'local_path', 'bytes', 'sha256'}):
                raise ValueError('FINAL_NOTE_SCOPE_CHANGED')
        elif before != after:
            raise ValueError('SOURCE_MANIFEST_CHANGED')
        if Path(after['local_path']).is_symlink():
            raise ValueError('LOCAL_FINAL_SYMLINK')
        local = Path(after['local_path']).resolve()
        if before['source'] == 'generated routing note':
            if local.name != 'START-HERE-final.md' or local.parent != final_path.parent:
                raise ValueError('FINAL_NOTE_OUTSIDE_ATTEMPT')
            note = local.read_text()
            if not (('當週最新週評檔名：' in note and '一句主命題：' in note) or '週評缺件：' in note):
                raise ValueError('NARRATIVE_SOURCE_OR_GAP_MISSING')
            first_screen = note.split('## 本集固定單元', 1)[0]
            if original.get('method_gaps') and any(
                    gap['file_name'] not in first_screen or gap['reason'] not in first_screen
                    for gap in original['method_gaps']):
                raise ValueError('METHOD_GAPS_ROUTING_NOTE_MISSING')
        if not local.is_file() or hashlib.sha256(local.read_bytes()).hexdigest() != after['sha256'] \
                or local.stat().st_size != after['bytes']:
            raise ValueError('LOCAL_FINAL_BYTES_DRIFT')
        if after['folder_id'] != '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ':
            raise ValueError('DRIVE_FOLDER_OUTSIDE_SCOPE')
        if witness.get('local_path') != after['local_path'] or witness.get('bytes') != after['bytes'] \
                or witness.get('sha256') != after['sha256'] or witness.get('readback_sha256') != after['sha256'] \
                or not witness.get('drive_id') or witness['drive_id'] in seen:
            raise ValueError('DRIVE_READBACK_INCOMPLETE')
        seen.add(witness['drive_id'])
    plan = ready.get('method_plan', {'methods': [], 'method_gaps': []})
    if original.get('method_candidates') and 'method_plan' not in ready:
        raise ValueError('METHOD_PREFLIGHT_REQUIRED')
    if delivered.get('method_gaps', []) != plan['method_gaps'] or original.get('method_gaps', []) != plan['method_gaps']:
        raise ValueError('METHOD_GAPS_RECEIPT_MISMATCH')
    selected = {row['file_name']: row for row in plan['methods']}
    expected_methods = [row for row in original.get('method_candidates', []) if row['file_name'] in selected]
    methods = delivered.get('verified_methods')
    if not isinstance(methods, list) or len(methods) != len(expected_methods):
        raise ValueError('METHOD_READBACK_INCOMPLETE')
    for expected, witness in zip(expected_methods, methods):
        method_path = Path(expected['local_path'])
        if method_path.is_symlink() or not method_path.is_file() \
                or len(method_path.read_bytes()) != expected['bytes'] \
                or hashlib.sha256(method_path.read_bytes()).hexdigest() != expected['sha256']:
            raise ValueError('METHOD_LOCAL_BYTES_DRIFT')
        if witness.get('file_id') != selected[expected['file_name']]['file_id'] \
                or witness.get('before_sha256') != selected[expected['file_name']]['before_sha256'] \
                or witness.get('file_name') != expected['file_name'] or witness.get('bytes') != expected['bytes'] \
                or witness.get('sha256') != expected['sha256'] or witness.get('readback_sha256') != expected['sha256']:
            raise ValueError('METHOD_READBACK_INCOMPLETE')
    packet = final['files'][-1]
    if not packet.get('publish_last') or packet.get('file_id') != delivered['packet_id'] \
            or delivered.get('packet_raw_sha256') != packet['sha256']:
        raise ValueError('PACKET_LAST_READBACK_MISMATCH')
    if type(delivered.get('external_mutations')) is not int or delivered['external_mutations'] < 0:
        raise ValueError('EXTERNAL_MUTATION_COUNT_MISSING')
    if delivered.get('transport') == API_TRANSPORT:
        verify_api_evidence(ready, delivered, final)
    elif 'transport' in delivered:
        raise ValueError('UPLOAD_TRANSPORT_UNKNOWN')
    else:
        verify_upload_events(ready, delivered, final)
    return delivered


def sha256(raw):
    return hashlib.sha256(raw).hexdigest()


def write_new(path, raw):
    with Path(path).open('xb') as output:
        output.write(raw)
        output.flush()
        os.fsync(output.fileno())
    return sha256(raw)


def finalize_manifest(ready):
    """Deterministic replacement for the model's note step: START-HERE-final.md + final manifest.

    Only the generated routing note changes (its local_path/bytes/sha256); every original,
    the packet and the source manifest stay byte-for-byte."""
    source = Path(ready['manifest'])
    raw = source.read_bytes()
    if source.is_symlink() or sha256(raw) != ready['manifest_sha256']:
        raise ValueError('MANIFEST_CHANGED_BEFORE_UPLOAD')
    manifest = json.loads(raw)
    validate_destinations(manifest)
    notes = [row for row in manifest['files'] if row.get('source') == 'generated routing note']
    if len(notes) != 1:
        raise ValueError('ROUTING_NOTE_REQUIRED')
    note = notes[0]
    local = Path(note['local_path'])
    note_raw = local.read_bytes()
    if local.is_symlink() or len(note_raw) != note['bytes'] or sha256(note_raw) != note['sha256']:
        raise ValueError('ROUTING_NOTE_DRIFT')
    text = note_raw.decode()
    if '週評缺件：' not in text and not ('當週最新週評檔名：' in text and '一句主命題：' in text):
        text = text.rstrip('\n') + '\n\n' + NARRATIVE_GAP + '\n'
    updated = text.encode()
    target = source.resolve().parent / 'START-HERE-final.md'
    note.update(local_path=str(target), bytes=len(updated), sha256=write_new(target, updated))
    final = source.resolve().parent / 'final-upload-manifest.json'
    final_raw = (json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode()
    return final, write_new(final, final_raw)


def api_upload_manifest(ready, final, attempt_dir):
    """Strict projection of the final feed manifest onto the uploader's operation manifest.

    Every row keeps its local path, bytes, SHA and MIME; each feed operation maps to one
    uploader operation that is never looser (no version names, no create of a pinned ID)."""
    api = api_module()
    validate_destinations(final)
    feed_two = final.get('feed_number') == 2
    is_supplement = final.get('feed_number') == 'supplement'
    files = final['files']
    packet = files[-1]
    if packet.get('publish_last') is not True or packet.get('file_id') != PACKET_ID \
            or packet.get('file_name') != 'session-packet.json' or packet.get('operation') != 'update' \
            or packet.get('mime_type') != 'application/json' or any(row.get('publish_last') for row in files[:-1]):
        raise ValueError('API_PACKET_ROW_INVALID')
    rows = []

    def add(row, relative, operation, root=INBOX_FOLDER, **extra):
        name = relative.rsplit('/', 1)[-1]
        if not isinstance(row.get('file_name'), str) or row['file_name'] != name or not name \
                or any(ord(c) < 32 for c in relative) or '\\' in relative:
            raise ValueError('API_FILE_NAME_INVALID: ' + str(row.get('file_name')))
        if row.get('mime_type') != api.op_mime_for(name):
            raise ValueError('API_MIME_MISMATCH: ' + name)
        rows.append({'relative_path': relative, 'local_path': row['local_path'], 'bytes': row['bytes'],
                     'sha256': row['sha256'], 'mime': row['mime_type'], 'operation': operation, 'publish_last': False,
                     **({'root': root} if root != INBOX_FOLDER else {}), **extra})

    for row in files[:-1]:
        operation = row.get('operation')
        if row.get('file_id') is not None or row.get('folder_id') != INBOX_FOLDER:
            raise ValueError('API_ORIGINAL_ROW_INVALID: ' + str(row.get('file_name')))
        if operation == 'upload_or_reuse_exact':
            add(row, row['file_name'], 'create_or_reuse_exact')
        elif operation == 'update_or_create_unique' and (status_projection(row) or ambush_feed_projection(row) or (
                row.get('source') == 'generated routing note' and not feed_two)):
            add(row, row['file_name'], 'update_or_create_unique')
        else:
            raise ValueError('API_OPERATION_UNSUPPORTED: ' + str(operation))
    for row in card_material_rows(final)[0]:
        if row.get('operation') != 'upload_or_reuse_exact' or row.get('publish_last') is not False or 'folder_id' in row:
            raise ValueError('CARD_DESTINATION_OR_MIME_INVALID')
        add(row, row['folder_path'] + '/' + row['file_name'], 'create_or_reuse_exact')
    candidates = final.get('method_candidates', [])
    if candidates and 'method_plan' not in ready:
        raise ValueError('METHOD_PREFLIGHT_REQUIRED')
    plan = ready.get('method_plan', {'methods': [], 'method_gaps': []})
    selected = {row['file_name']: row for row in plan['methods']}
    gaps = {row['file_name'] for row in plan['method_gaps']}
    if len(selected) != len(plan['methods']) or not set(selected) <= {row['file_name'] for row in candidates}:
        raise ValueError('METHOD_PLAN_OUTSIDE_MANIFEST')
    for row in candidates:
        planned = selected.get(row['file_name'])
        if planned is None:
            if row['file_name'] not in gaps:
                raise ValueError('METHOD_PLAN_INCOMPLETE: ' + row['file_name'])
            continue
        if row.get('operation') != 'update_existing_id_only_if_raw_sha_differs' or row.get('folder_id') != METHOD_FOLDER \
                or planned.get('folder_id') != METHOD_FOLDER or planned.get('sha256') != row['sha256'] \
                or planned.get('operation') not in {'reuse', 'update'}:
            raise ValueError('METHOD_PLAN_ROW_INVALID: ' + row['file_name'])
        if feed_two and planned['operation'] != 'reuse':
            raise ValueError('SECOND_FEED_IMMUTABLE_SOURCE_UPDATE: ' + row['file_name'])
        add(row, row['file_name'], 'existing_id_exact' if feed_two else 'update_existing_id', root=METHOD_FOLDER,
            file_id=planned['file_id'], expected_before_sha256=planned['before_sha256'])
    extra = {'file_id': PACKET_ID}
    if feed_two or is_supplement:
        if not re.fullmatch(r'[0-9a-f]{64}', str(final.get('previous_feed_packet_sha256'))):
            raise ValueError('SECOND_FEED_PREVIOUS_PACKET_SHA_REQUIRED')
        extra['expected_before_sha256'] = final['previous_feed_packet_sha256']
    if is_supplement:
        if packet.get('sha256') != final['previous_feed_packet_sha256']:
            raise ValueError('SUPPLEMENT_PACKET_MUST_MATCH_FIRST_FEED')
        add(packet, 'session-packet.json', 'existing_id_exact', **extra)
    else:
        add(packet, 'session-packet.json', 'update_existing_id', **extra)
    rows[-1]['publish_last'] = True
    attempt = Path(attempt_dir).resolve()
    return {'schema': 'drive-api-feed-upload/v1', 'episode': ready['episode'], 'allowed_root': INBOX_FOLDER,
            'extra_roots': [METHOD_FOLDER] if any(row.get('root') == METHOD_FOLDER for row in rows) else [],
            'before_dir': str(attempt / 'before-raw'), 'receipt': str(attempt / 'upload-receipt.json'), 'files': rows}


ALLOWED_RESULTS = {'create_or_reuse_exact': {'CREATED', 'REUSED'},
                   'update_or_create_unique': {'CREATED', 'REUSED', 'UPDATED'},
                   'update_existing_id': {'REUSED', 'UPDATED'}, 'existing_id_exact': {'REUSED'}}


def verify_api_rows(plan_manifest, receipt):
    rows, got = plan_manifest['files'], receipt.get('files')
    if receipt.get('status') != 'DONE' or not isinstance(got, list) or len(got) != len(rows) \
            or not isinstance(receipt.get('folders'), list):
        raise ValueError('API_RECEIPT_INCOMPLETE')
    seen = set()
    for row, item in zip(rows, got):
        root = row.get('root', INBOX_FOLDER)
        if not isinstance(item, dict) or item.get('relative_path') != row['relative_path'] or item.get('root') != root \
                or item.get('name') != row['relative_path'].rsplit('/', 1)[-1] \
                or item.get('bytes') != row['bytes'] or item.get('sha256') != row['sha256'] \
                or item.get('readback_sha256') != row['sha256'] or item.get('mime_type') != row['mime'] \
                or item.get('requested_operation') != row['operation'] \
                or item.get('operation') not in ALLOWED_RESULTS[row['operation']]:
            raise ValueError('API_RECEIPT_ROW_MISMATCH: ' + row['relative_path'])
        if not isinstance(item.get('file_id'), str) or not re.fullmatch(r'[A-Za-z0-9_-]+', item['file_id']) \
                or item['file_id'] in seen or item['file_id'] in {INBOX_FOLDER, METHOD_FOLDER, *DENIED_FOLDERS}:
            raise ValueError('API_RECEIPT_DRIVE_ID_MISSING_OR_REUSED')
        seen.add(item['file_id'])
        if 'file_id' in row and item['file_id'] != row['file_id']:
            raise ValueError('API_RECEIPT_PINNED_ID_MISMATCH: ' + row['relative_path'])
        if row.get('expected_before_sha256') and item.get('before_sha256') != row['expected_before_sha256']:
            raise ValueError('API_RECEIPT_BEFORE_SHA_MISMATCH: ' + row['relative_path'])
        if item['operation'] == 'UPDATED' and not re.fullmatch(r'[0-9a-f]{64}', str(item.get('before_sha256'))):
            raise ValueError('API_RECEIPT_BEFORE_SHA_MISSING: ' + row['relative_path'])
        if '/' not in row['relative_path'] and item.get('parent_id') != root:
            raise ValueError('API_RECEIPT_PARENT_MISMATCH: ' + row['relative_path'])
    return rows, got


def api_delivered(ready, final, plan_manifest, receipt):
    """Project a DONE uploader receipt onto the existing feed receipt fields (ledger-compatible)."""
    rows, got = verify_api_rows(plan_manifest, receipt)
    count = len(final['files']) - 1
    card_rows = card_material_rows(final)[0]
    plan = ready.get('method_plan', {'methods': [], 'method_gaps': []})
    selected = {row['file_name'] for row in plan['methods']}
    method_rows = [row for row in final.get('method_candidates', []) if row['file_name'] in selected]
    if count + len(card_rows) + len(method_rows) + 1 != len(rows):
        raise ValueError('API_RECEIPT_GROUPS_MISMATCH')
    files_got, card_got = got[:count] + got[-1:], got[count:count + len(card_rows)]
    method_got = got[count + len(card_rows):-1]
    delivered = {
        'status': 'DONE', 'transport': API_TRANSPORT, 'episode': ready['episode'],
        'source_manifest_sha256': ready['manifest_sha256'], 'packet_id': PACKET_ID,
        'packet_raw_sha256': got[-1]['readback_sha256'],
        'verified_files': [{'local_path': row['local_path'], 'drive_id': item['file_id'], 'parent_id': item['parent_id'],
                            'mime_type': item['mime_type'], 'bytes': row['bytes'], 'sha256': row['sha256'],
                            'readback_sha256': item['readback_sha256'], 'operation': item['operation']}
                           for row, item in zip(final['files'], files_got)],
        'verified_methods': [{'file_name': row['file_name'], 'file_id': item['file_id'], 'drive_id': item['file_id'],
                              'before_sha256': item['before_sha256'], 'bytes': row['bytes'], 'sha256': row['sha256'],
                              'readback_sha256': item['readback_sha256'], 'operation': item['operation']}
                             for row, item in zip(method_rows, method_got)],
        'external_mutations': sum(item['operation'] in {'CREATED', 'UPDATED'} for item in got)
                              + sum(folder.get('operation') == 'CREATED' for folder in receipt['folders']),
        'gaps': final.get('gaps', []), 'method_gaps': plan['method_gaps'], 'model_attempts': []}
    if final.get('card_materials') is not None:
        delivered.update(
            card_materials_manifest_sha256=final['card_materials']['sha256'],
            card_materials_gaps=final.get('card_materials_gaps'),
            card_material_folders=[{'folder_path': folder['relative_path'], 'drive_id': folder['file_id'],
                                    'parent_id': folder['parent_id'], 'name': folder['name'],
                                    'mime_type': folder['mime_type']}
                                   for folder in receipt['folders'] if folder.get('root') == INBOX_FOLDER],
            verified_card_materials=[{'source': row['source'], 'local_path': row['local_path'],
                                      'mime_type': row['mime_type'], 'bytes': row['bytes'], 'sha256': row['sha256'],
                                      'drive_id': item['file_id'], 'parent_id': item['parent_id'],
                                      'readback_sha256': item['readback_sha256'], 'operation': item['operation']}
                                     for row, item in zip(card_rows, card_got)])
    elif receipt['folders']:
        raise ValueError('API_RECEIPT_UNEXPECTED_FOLDERS')
    return delivered


def independent_readback(plan_manifest, receipt, reader=None):
    """Fresh read-only check of every folder and file in the receipt: parent, name, MIME,
    bytes, raw SHA-256 and that the ID is the only one with that name in its parent."""
    # Once the uploader reports success, use the original read-only transport
    # budget, even when the last write finished at the retry cutoff.
    token = slot_retry.set(None)
    try:
        drive = reader or feed_reader()
    finally:
        slot_retry.reset(token)
    listings = {}

    def only(parent, name, ident, code):
        if parent not in listings:
            listings[parent] = drive.children(parent)
        same = [row['id'] for row in listings[parent] if row.get('name') == name]
        if same != [ident]:
            raise ValueError(code)

    folders, evidence = {}, {'schema': 'drive-api-readback/v1',
                             'checked_at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
                             'folders': [], 'files': []}
    for folder in receipt['folders']:
        relative, root = folder.get('relative_path'), folder.get('root')
        parent = root if '/' not in relative else folders.get((root, relative.rsplit('/', 1)[0]))
        meta = drive.metadata(folder['file_id'])
        if parent is None or folder.get('parent_id') != parent or meta.get('id') != folder['file_id'] \
                or meta.get('name') != relative.rsplit('/', 1)[-1] or meta.get('name') != folder.get('name') \
                or meta.get('parent_ids') != [parent] or meta.get('mime_type') != FOLDER_MIME or meta.get('trashed'):
            raise ValueError('READBACK_FOLDER_MISMATCH: ' + str(relative))
        only(parent, meta['name'], folder['file_id'], 'READBACK_FOLDER_DUPLICATE_OR_MISSING: ' + relative)
        folders[(root, relative)] = folder['file_id']
        evidence['folders'].append({'relative_path': relative, 'root': root, 'file_id': folder['file_id'],
                                    'parent_id': parent, 'name': meta['name'], 'mime_type': FOLDER_MIME})
    for row, item in zip(plan_manifest['files'], receipt['files']):
        relative, root = row['relative_path'], row.get('root', INBOX_FOLDER)
        parent = root if '/' not in relative else folders.get((root, relative.rsplit('/', 1)[0]))
        name = relative.rsplit('/', 1)[-1]
        meta = drive.metadata(item['file_id'])
        if parent is None or item.get('parent_id') != parent or meta.get('id') != item['file_id'] \
                or meta.get('parent_ids') != [parent] or meta.get('name') != name or meta.get('trashed'):
            raise ValueError('READBACK_PARENT_OR_NAME_MISMATCH: ' + relative)
        if meta.get('mime_type') != row['mime']:
            raise ValueError('READBACK_MIME_MISMATCH: ' + relative)
        if str(meta.get('size')) != str(row['bytes']):
            raise ValueError('READBACK_BYTES_MISMATCH: ' + relative)
        raw = drive.raw(meta)
        if len(raw) != row['bytes'] or sha256(raw) != row['sha256']:
            raise ValueError('READBACK_SHA_MISMATCH: ' + relative)
        only(parent, name, item['file_id'], 'READBACK_DUPLICATE_OR_MISSING_NAME: ' + relative)
        evidence['files'].append({'relative_path': relative, 'root': root, 'file_id': item['file_id'], 'parent_id': parent,
                                  'name': name, 'mime_type': meta['mime_type'], 'bytes': len(raw), 'sha256': sha256(raw)})
    return evidence


def pinned_json(path, expected_sha, code):
    path = Path(path)
    if path.is_symlink() or not path.is_file():
        raise ValueError(code + '_MISSING')
    raw = path.read_bytes()
    if sha256(raw) != expected_sha:
        raise ValueError(code + '_SHA_MISMATCH')
    return json.loads(raw)


def verify_api_evidence(ready, delivered, final):
    """Offline replay of the frozen Drive API evidence (manifest, uploader receipt, readback).

    Like the Apps event replay it checks recorded evidence and local bytes, not the remote
    state today; the live independent readback ran once before DONE was recorded."""
    validate_destinations(final)
    attempt = Path(delivered.get('api_manifest_path', '')).resolve().parent
    if attempt.parent != Path(ready['run']).resolve() or not attempt.name.startswith('drive-api-'):
        raise ValueError('API_EVIDENCE_OUTSIDE_ATTEMPT')
    plan_manifest = pinned_json(delivered['api_manifest_path'], delivered.get('api_manifest_sha256'), 'API_MANIFEST')
    if plan_manifest != api_upload_manifest(ready, final, attempt):
        raise ValueError('API_MANIFEST_NOT_FROM_FINAL_MANIFEST')
    if Path(delivered.get('receipt', '')).resolve() != attempt / 'upload-receipt.json' \
            or Path(delivered.get('readback_path', '')).resolve() != attempt / 'drive-api-readback.json':
        raise ValueError('API_EVIDENCE_OUTSIDE_ATTEMPT')
    receipt = pinned_json(delivered['receipt'], delivered.get('receipt_sha256'), 'API_RECEIPT')
    expected = api_delivered(ready, final, plan_manifest, receipt)
    if any(delivered.get(key) != value for key, value in expected.items()):
        raise ValueError('API_DELIVERED_NOT_FROM_RECEIPT')
    readback = pinned_json(delivered['readback_path'], delivered.get('readback_sha256'), 'API_READBACK')
    if not isinstance(readback, dict) or readback.get('schema') != 'drive-api-readback/v1' \
            or not isinstance(readback.get('files'), list) or not isinstance(readback.get('folders'), list) \
            or len(readback['files']) != len(plan_manifest['files']) or len(readback['folders']) != len(receipt['folders']):
        raise ValueError('API_READBACK_INCOMPLETE')
    for row, item, seen in zip(plan_manifest['files'], receipt['files'], readback['files']):
        if seen != {'relative_path': row['relative_path'], 'root': row.get('root', INBOX_FOLDER), 'file_id': item['file_id'],
                    'parent_id': item['parent_id'], 'name': item['name'], 'mime_type': row['mime'],
                    'bytes': row['bytes'], 'sha256': row['sha256']}:
            raise ValueError('API_READBACK_ROW_MISMATCH: ' + row['relative_path'])
    for folder, seen in zip(receipt['folders'], readback['folders']):
        if seen != {'relative_path': folder['relative_path'], 'root': folder['root'], 'file_id': folder['file_id'],
                    'parent_id': folder['parent_id'], 'name': folder['name'], 'mime_type': FOLDER_MIME}:
            raise ValueError('API_READBACK_FOLDER_MISMATCH: ' + str(folder.get('relative_path')))
    resolve_card_destinations(final, delivered)


def run_api_uploader(manifest, receipt, log, *, timeout=5400, mainline=False):
    """The only Drive writer: `<this python> -I drive_api_uploader.py upload` (no model, no codex)."""
    retry = slot_retry.get()
    if retry:
        retry.check_writer()
        timeout = retry.timeout(timeout)
    command = [sys.executable, '-I', str(UPLOADER), 'upload', '--manifest', str(manifest), '--receipt', str(receipt)]
    if DRIVE_API_BASE is not None:
        command += ['--api-base', DRIVE_API_BASE, '--backoff', '0', '--read-retries', '1', '--timeout', '10']
    elif mainline:
        # A stalled GET must finish with a receipt before the 420s outer limit.
        command += ['--timeout', '30', '--read-retries', '1']
    elif retry and retry.attempt > 1:
        # Budget the initial GET, including a token request and one refresh
        # after a 401. Leave 10s for startup and the receipt. Default GETs
        # have four attempts with 2+4+6s backoff. In a shorter window keep
        # one retry (2s backoff). The outer deadline still bounds the batch.
        if timeout < (4 + 2) * 120 + 12 + 10:
            request_timeout = min(120, int((timeout - 2 - 10) / 4))
            command += ['--timeout', str(request_timeout), '--read-retries', '1']
    try:
        result = subprocess.run(command, capture_output=True, text=True, timeout=timeout)
        output, code = result.stdout + result.stderr, result.returncode
    except subprocess.TimeoutExpired as error:
        output, code = f'{error.stdout or ""}{error.stderr or ""}\nUPLOADER_TIMEOUT', None
    Path(log).write_text(feed_status.redact(output if isinstance(output, str) else str(output)))
    return code


BATCH_RECEIPT = Path(__file__).with_name('drive-batch-receipt.py')
# inbox/batch-receipts/<episode>/<receipt>.json: where the integration end (MacBook n8n, QOP-28) reads A's receipts.
BATCH_RECEIPT_DRIVE_FOLDER = 'batch-receipts'
# Bounds for the whole post-feed step (check + copy <= ~10 min), so a slow Drive cannot reach the next slot.
BATCH_CHECK_TIMEOUT = 300
BATCH_COPY_TIMEOUT = 300


def batch_receipt_after_feed(state_root, date, *, podcast_root=None):
    """QOP-28: after a DONE feed run, the batch arrival check (drive-batch-receipt.py, PR #215) runs live
    through the Drive API and its receipt is copied into the inbox for the integration end.

    The check itself is read only (drive_writes 0) and leaves its immutable receipt in
    <state_root>/../batch-receipts/<episode>/. The copy goes through the same uploader, the feed's only
    Drive writer, in JP-21 mode (create; a same-name same-SHA file is reused; nothing is updated) under a
    name that is unique per receipt, holding drive-writer.lock like every other feed write (busy: skipped).
    The outcome is one summary dict for stderr; an incomplete or failed check is the receipt's own status
    (receipt_status), not a feed failure. Dispatching a batch once (by batch_key) is the integration end's job."""
    root = Path(state_root)
    out_dir = (root.parent / 'batch-receipts').resolve()
    command = [sys.executable, '-I', str(BATCH_RECEIPT), '--podcast-root', str(podcast_root or formal_reader.MAC_FORMAL_ROOT),
               '--date', date, '--drive-api', '--feed-state', str(root), '--out-dir', str(out_dir)]
    if DRIVE_API_BASE is not None:
        command += ['--api-base', DRIVE_API_BASE]
    out = {'status': 'BATCH_RECEIPT', 'date': date}
    try:
        result = subprocess.run(command, capture_output=True, text=True, timeout=BATCH_CHECK_TIMEOUT)
    except (OSError, subprocess.SubprocessError) as error:
        return {**out, 'receipt_status': None, 'error': 'CHECK_NOT_RUN ' + type(error).__name__}
    lines = [line for line in result.stdout.splitlines() if line.startswith('{')]
    try:
        summary = json.loads(lines[-1]) if lines else {}
    except ValueError:
        summary = {}
    summary = summary if isinstance(summary, dict) else {}
    out.update(exit=result.returncode, receipt_status=summary.get('status'),
               **{key: summary.get(key) for key in ('episode', 'batch_key', 'dispatch', 'receipt', 'error')})
    if result.returncode not in (0, 3, 5, 6):
        out['stderr_tail'] = feed_status.redact(result.stderr[-400:])
    if not summary.get('receipt'):  # NOT_DUE (exit 5) writes nothing; so does a failed local publish
        return out
    path = Path(summary['receipt'])
    episode = summary.get('episode') if re.fullmatch(r'ep[1-9][0-9]*', str(summary.get('episode'))) else 'unknown'
    # Only a receipt A itself just published may travel: <out_dir>/<episode>/<name>.json, a regular file.
    if path.is_symlink() or not path.is_file() or path.suffix != '.json' or path.parent.name != episode \
            or path.parent.parent != out_dir or path.resolve() != path:
        out['drive'] = {'status': 'NOT_COPIED', 'error': 'RECEIPT_PATH_UNEXPECTED'}
        return out
    with writer_lock(root, 'batch-receipt-copy') as acquired:
        if not acquired:
            out['drive'] = {'status': 'NOT_COPIED', 'error': 'DRIVE_WRITER_BUSY'}
            return out
        raw = path.read_bytes()
        relative = f'{BATCH_RECEIPT_DRIVE_FOLDER}/{episode}/{path.name}'
        attempt = path.with_name(path.stem + '.drive')
        attempt.mkdir()
        upload_receipt, manifest, log = attempt / 'upload-receipt.json', attempt / 'upload-manifest.json', attempt / 'uploader.log'
        write_new(manifest, (json.dumps({'allowed_root': INBOX_FOLDER, 'receipt': str(upload_receipt), 'files': [
            {'relative_path': relative, 'local_path': str(path), 'bytes': len(raw), 'sha256': sha256(raw),
             'mime': 'application/json'}]}, ensure_ascii=False, indent=2) + '\n').encode())
        upload = [sys.executable, '-I', str(UPLOADER), 'upload', '--manifest', str(manifest), '--receipt', str(upload_receipt),
                  '--timeout', '30', '--read-retries', '1', '--backoff', '1']
        if DRIVE_API_BASE is not None:
            upload += ['--api-base', DRIVE_API_BASE, '--backoff', '0']
        try:
            done = subprocess.run(upload, capture_output=True, text=True, timeout=BATCH_COPY_TIMEOUT)
            code, output = done.returncode, done.stdout + done.stderr
        except subprocess.TimeoutExpired as error:
            code, output = None, f'{error.stdout or ""}{error.stderr or ""}\nUPLOADER_TIMEOUT'
        log.write_text(feed_status.redact(output if isinstance(output, str) else str(output)))
    value = json.loads(upload_receipt.read_bytes()) if upload_receipt.is_file() else {}
    value = value if isinstance(value, dict) else {}
    files = value.get('files') if isinstance(value.get('files'), list) else []
    row = files[0] if value.get('status') == 'DONE' and files and isinstance(files[0], dict) else {}
    out['drive'] = {'exit': code, 'status': value.get('status'), 'write_state': value.get('write_state'),
                    'relative_path': 'inbox/' + relative, 'file_id': row.get('file_id'), 'parent_id': row.get('parent_id'),
                    'sha256': row.get('readback_sha256'), 'upload_receipt': str(upload_receipt)}
    return out


AMBUSH_BUILDER = Path(__file__).parent / 'build-ambush-data.py'
AMBUSH_BUILD_DEADLINE_SECONDS = 240
AMBUSH_WAIT_SECONDS = 360
AMBUSH_UPLOAD_TIMEOUT = 120
AMBUSH_EARLY_UPLOAD_TIMEOUT = 120
DEFAULT_AMBUSH_BUILDER = AMBUSH_BUILDER
# Test seams only (production leaves these None).
AMBUSH_1620_NOW = None
AMBUSH_1620_WAIT = None
AMBUSH_ALERT_RUNNER = None
AMBUSH_NOTIFICATION_ROOT = None
_AMBUSH_SENT_ACTIONS = {'sent', 'notified', 'deduped'}


def _skip_mainline_alert(episode, date=None):
    """EP86+ picks ambush stocks on the writer side; no Friday 17:20 mainline wait or alert."""
    match = re.fullmatch(r'ep([1-9][0-9]*)', str(episode or ''))
    if match:
        return int(match[1]) >= 86
    return isinstance(date, str) and date >= '2027-01-01'


def start_ambush_build(air_date, run_root, *, feed_number, cache_dir=None, spawner=subprocess.Popen, deadline_seconds=AMBUSH_BUILD_DEADLINE_SECONDS):
    """Launch build-ambush-data.py alongside the Friday slot; never blocks or raises into the main pack."""
    base = Path(run_root)
    base.mkdir(parents=True, exist_ok=True)
    name = f'{air_date}-ambush-feed-{feed_number}'
    out_dir = base / name
    if out_dir.exists() or out_dir.is_symlink():
        stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
        out_dir = base / f'{name}-{stamp}'
    log_path = out_dir.with_suffix('.log')
    cache = Path(cache_dir) if cache_dir else (base / 'ambush-cache')
    cmd = [
        sys.executable, '-I', str(AMBUSH_BUILDER),
        '--air-date', air_date, '--out', str(out_dir),
        '--cache-dir', str(cache), '--feed-number', str(feed_number),
        '--deadline-seconds', str(deadline_seconds),
    ]
    job = {
        'proc': None, 'log_fh': None, 'log_path': log_path, 'out_dir': out_dir,
        'started': time.monotonic(), 'air_date': air_date, 'feed_number': feed_number,
        'spawn_error': None,
    }
    try:
        fh = log_path.open('wb')
        job['log_fh'] = fh
        job['proc'] = spawner(cmd, stdout=fh, stderr=subprocess.STDOUT)
    except OSError as error:
        job['spawn_error'] = f'{type(error).__name__}: {error}'
        if job['log_fh'] is not None:
            try: job['log_fh'].close()
            except OSError: pass
            job['log_fh'] = None
    return job


def stop_ambush_job(job):
    if not job:
        return
    proc = job.get('proc')
    if proc is not None and proc.poll() is None:
        try:
            proc.terminate()
            proc.wait(timeout=3)
        except Exception:
            try:
                proc.kill()
                proc.wait(timeout=3)
            except Exception:
                pass
    fh = job.get('log_fh')
    if fh is not None:
        try: fh.close()
        except OSError: pass
        job['log_fh'] = None


def ambush_alert_marker_path(state_root, air_date):
    return Path(state_root) / 'ambush-alerts' / f'{air_date}-fri-1-alert.json'


def ambush_arrived_marker_path(state_root, air_date):
    return Path(state_root) / 'ambush-alerts' / f'{air_date}-fri-1-arrived.json'


def _valid_ep(episode):
    return episode if isinstance(episode, str) and re.fullmatch(r'ep[1-9][0-9]*', episode) else None


def _call_cb(cb):
    if cb is not None:
        try:
            cb()
        except Exception:
            pass


def _write_ambush_marker_once(path, payload):
    try:
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        create_prepare_claim(Path(path), payload)
        return True
    except (FileExistsError, OSError, ValueError):
        return False


def _join_bounded(threads, budget):
    deadline = time.monotonic() + budget
    for t in threads:
        rem = deadline - time.monotonic()
        if rem <= 0:
            break
        try:
            t.join(timeout=rem)
        except Exception:
            pass


def _send_ambush_ops_alert(title, body, *, notification_root=None, runner=None):
    """Best-effort Telegram send via send-ops-alert.mjs (30s timeout; never raises)."""
    eff = runner if runner is not None else AMBUSH_ALERT_RUNNER
    if os.environ.get('PODCAST_DISABLE_TELEGRAM_ALERT') == '1' and eff is None:
        return {'action': 'disabled_by_env'}
    root = notification_root if notification_root is not None else (
        AMBUSH_NOTIFICATION_ROOT if AMBUSH_NOTIFICATION_ROOT is not None else formal_reader.MAC_FORMAL_ROOT
    )
    if eff is None and platform.system() == 'Darwin' and not valid_notification_root(root):
        return {'action': 'root_unavailable'}
    script = (
        'import {sendOpsAlert} from ' + json.dumps((ROOT / 'podcast/tools/send-ops-alert.mjs').as_uri()) + ';'
        'console.log(JSON.stringify(await sendOpsAlert({podcastDir:process.argv[1],'
        'title:' + json.dumps(title, ensure_ascii=False) + ',body:process.argv[2],once:true})))'
    )
    try:
        sent = (eff or subprocess.run)(
            [NODE, '--input-type=module', '-e', script, str(root), body],
            capture_output=True, text=True, timeout=30, check=True,
        )
        raw = sent.stdout.strip()
        if not raw:
            return {'action': 'error', 'error_type': 'EmptyOutput'}
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {'action': 'error', 'error_type': 'InvalidOutput'}
    except Exception as error:
        return {'action': 'error', 'error_type': type(error).__name__}


def alert_ambush_failure(summary, *, notification_root=None, runner=None, state_root=None, on_alerted=None, is_mixed_alerted=None):
    """Best-effort Telegram alert for ambush batch failure/timeout using existing send-ops-alert.mjs."""
    ep = summary.get('episode') or 'unknown'
    ep_label = '今天這集' if ep == 'unknown' else ep
    air_date = summary.get('air_date')
    is_mixed = bool(summary.get('mixed_state'))
    already_mixed = False
    if is_mixed and is_mixed_alerted is not None:
        try:
            already_mixed = bool(is_mixed_alerted())
        except Exception:
            already_mixed = False
    is_fri1_dated = state_root is not None and summary.get('feed_number') == 1 and re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', str(air_date))
    marker = ambush_alert_marker_path(state_root, air_date) if is_fri1_dated else None
    if already_mixed or (marker is not None and marker.is_file() and not is_mixed):
        _call_cb(on_alerted)
        return {'action': 'deduped_by_marker'}
    mixed = 'Drive 上的選股料現在半新半舊，不能用。' if is_mixed else ''
    state_label = summary.get('state_label') or summary.get('status') or '失敗'
    body = f"{ep_label}（{air_date} 第 {summary.get('feed_number')} 包）選股料{state_label}：{feed_status.redact(str(summary.get('reason') or '未知'))}。{mixed}主包不受影響。"
    result = _send_ambush_ops_alert('週五選股料未送出', body, notification_root=notification_root, runner=runner)
    if isinstance(result, dict) and result.get('action') in _AMBUSH_SENT_ACTIONS:
        if marker is not None:
            _write_ambush_marker_once(marker, {'air_date': air_date, 'episode': ep, 'kind': 'ambush_failure'})
        _call_cb(on_alerted)
    return result


class Ambush1620Watchdog:
    """Single-process 16:20 Taipei daemon watchdog for Friday feed-1 ambush data."""
    def __init__(self, state_root, air_date, ambush_job, *, started_at, episode=None,
                 now_fn=None, wait_fn=None, alert_runner=None, notification_root=None):
        self.state_root = Path(state_root)
        self.air_date = air_date
        self.ambush_job = ambush_job
        self._started_at = started_at.astimezone(TAIPEI)
        self._cutoff = datetime.datetime.fromisoformat(air_date + 'T16:20:00').replace(tzinfo=TAIPEI)
        self._now_fn = now_fn or AMBUSH_1620_NOW or (lambda: datetime.datetime.now(TAIPEI))
        self._wait_fn = wait_fn or AMBUSH_1620_WAIT or (lambda ev, sec: ev.wait(sec))
        self._alert_runner = alert_runner
        self._notification_root = notification_root
        self._lock = threading.Lock()
        self._mixed_send_lock = threading.Lock()
        self._cancel = threading.Event()
        self._phase = 'main_pack'
        self._episode = _valid_ep(episode)
        self._delivered = self._alerted = self._mixed_alerted = False
        self._mixed_state = self._in_flight = self.alarm_armed = False
        self._delivered_at = self._last_summary = self._frozen_poll = self._thread = None

    def start(self):
        try:
            if self._started_at < self._cutoff:
                t = threading.Thread(target=self._run, name='ambush-1620-watchdog', daemon=True)
                t.start()
                self._thread = t
                self.alarm_armed = True
        except Exception:
            self._thread = None
            self.alarm_armed = False

    def _run(self):
        try:
            delay = (self._cutoff - self._now_fn().astimezone(TAIPEI)).total_seconds()
            if (delay > 0 and self._wait_fn(self._cancel, delay)) or self._cancel.is_set():
                return
            self._fire_missing(trigger='alarm_1620')
        except Exception:
            pass

    def set_phase(self, phase):
        try:
            with self._lock:
                self._phase = phase
                if phase in {'ambush_build', 'ambush_upload'}:
                    self._last_summary = None
        except Exception:
            pass

    def set_episode(self, episode):
        if _valid_ep(episode):
            with self._lock:
                self._episode = episode

    def mark_mixed(self):
        with self._lock:
            self._mixed_state = True
            self._delivered = False

    def mark_alerted(self):
        with self._lock:
            self._alerted = True
            if self._mixed_state:
                self._mixed_alerted = True

    def has_mixed_alerted(self):
        with self._lock:
            return self._mixed_alerted

    def freeze_job_poll(self):
        try:
            proc = (self.ambush_job or {}).get('proc')
            val = proc.poll() if proc is not None else None
            with self._lock:
                self._frozen_poll = val
        except Exception:
            pass

    def record_ambush_result(self, summary):
        if not isinstance(summary, dict):
            return
        with self._lock:
            self._last_summary = dict(summary)
            self._mixed_state = self._mixed_state or bool(summary.get('mixed_state'))
            if _valid_ep(summary.get('episode')):
                self._episode = summary['episode']

    def mark_delivered(self, episode=None):
        with self._lock:
            self._delivered = True
            self._mixed_state = False
            if _valid_ep(episode):
                self._episode = episode
            if self._delivered_at is None:
                try:
                    self._delivered_at = self._now_fn().astimezone(TAIPEI)
                except Exception:
                    self._delivered_at = datetime.datetime.now(TAIPEI)
            self._cancel.set()

    def _stuck_detail_locked(self):
        last = self._last_summary
        job = self.ambush_job or {}
        if self._mixed_state or (last and last.get('mixed_state')):
            return '半新半舊', ''
        if last is not None:
            return ('產料失敗' if last.get('status') in {'BUILD_FAILED', 'VERIFY_FAILED', 'TIMEOUT'} else '上傳失敗'), ''
        if self._phase in {'main_pack', 'main_pack_stopped'}:
            return '主包還沒送完', ''
        if job.get('spawn_error'):
            return '產料失敗', ''
        proc = job.get('proc')
        poll_val = self._frozen_poll
        if poll_val is None and proc is not None:
            try:
                poll_val = proc.poll()
            except Exception:
                poll_val = None
        if poll_val not in (None, 0):
            return '產料失敗', ''
        if self._phase == 'ambush_build':
            return '產料還沒好', ''
        if self._phase == 'ambush_upload':
            return '上傳失敗', ''
        if self._phase == 'supplement':
            label = '產料還沒好' if (proc is not None and poll_val is None) else '主包還沒送完'
            return label, '（研究補送還在等）'
        return '主包還沒送完', ''

    def _resolve_episode(self):
        with self._lock:
            if self._episode:
                return self._episode
        ep = None
        try:
            p = self.state_root / f'{self.air_date}-fri-1.json'
            if p.is_file():
                rec = json.loads(p.read_bytes())
                ep = _valid_ep((rec.get('upload') or {}).get('episode') or (rec.get('preparation') or {}).get('episode') or rec.get('episode'))
        except Exception:
            pass
        if not ep:
            try:
                ep = _valid_ep(mainline_stop_episode(self.air_date, 'fri'))
            except Exception:
                pass
        if ep:
            self.set_episode(ep)
            return ep
        return 'unknown'

    def _fire_missing(self, *, trigger):
        marker = ambush_alert_marker_path(self.state_root, self.air_date)
        with self._lock:
            if self._delivered or self._in_flight:
                return {'action': 'skipped'}
            stuck, note = self._stuck_detail_locked()
            is_mixed = (stuck == '半新半舊')
            if is_mixed and self._mixed_alerted:
                return {'action': 'skipped'}
            if not is_mixed and (self._alerted or marker.is_file()):
                self._alerted = True
                return {'action': 'skipped'}
            self._in_flight = True
        send_lock = self._mixed_send_lock if is_mixed else None
        if send_lock is not None: send_lock.acquire()
        try:
            if send_lock is not None:
                with self._lock:
                    if self._mixed_alerted:
                        return {'action': 'skipped'}
            ep = self._resolve_episode()
            ep_label = '今天這集' if ep == 'unknown' else ep
            try:
                now_tp = self._now_fn().astimezone(TAIPEI)
            except Exception:
                now_tp = datetime.datetime.now(TAIPEI)
            title = '週五選股料還沒到' if (trigger == 'early_exit' and now_tp < self._cutoff) else '週五選股料 16:20 還沒到'
            body = f'{ep_label}（{self.air_date}）選股料還沒送到，現在卡在：{stuck}{note}。寫稿端會寫空手，要救就現在。'
            res = _send_ambush_ops_alert(title, body, notification_root=self._notification_root, runner=self._alert_runner)
            if isinstance(res, dict) and res.get('action') in _AMBUSH_SENT_ACTIONS:
                with self._lock:
                    self._alerted = True
                    if is_mixed:
                        self._mixed_alerted = True
                _write_ambush_marker_once(marker, {'air_date': self.air_date, 'episode': ep, 'kind': trigger, 'stuck': stuck})
            return res
        finally:
            if send_lock is not None: send_lock.release()
            with self._lock:
                self._in_flight = False

    def _send_arrived_if_needed(self):
        am = ambush_alert_marker_path(self.state_root, self.air_date)
        ar = ambush_arrived_marker_path(self.state_root, self.air_date)
        with self._lock:
            if not self._delivered or not (self._alerted or am.is_file()) or ar.is_file():
                return {'action': 'skipped'}
            delivered_at = self._delivered_at
        ep = self._resolve_episode()
        ep_label = '今天這集' if ep == 'unknown' else ep
        hhmm = (delivered_at or self._now_fn()).astimezone(TAIPEI).strftime('%H:%M')
        res = _send_ambush_ops_alert('選股料到了', f'{ep_label}（{self.air_date}）選股料已於 {hhmm} 送到。', notification_root=self._notification_root, runner=self._alert_runner)
        if isinstance(res, dict) and res.get('action') in _AMBUSH_SENT_ACTIONS:
            _write_ambush_marker_once(ar, {'air_date': self.air_date, 'episode': ep, 'time': hhmm})
        return res

    def finish(self, *, suppress_alert=False, extra_threads=()):
        try:
            self._cancel.set()
            with self._lock:
                thread = self._thread
                in_flight = self._in_flight
            wait_list = ([thread] if (thread is not None and in_flight) else []) + list(extra_threads)
            if wait_list:
                _join_bounded(wait_list, 32.0)
            with self._lock:
                delivered = self._delivered
                in_flight = self._in_flight
            if delivered:
                self._send_arrived_if_needed()
            elif not suppress_alert and not in_flight:
                self._fire_missing(trigger='early_exit')
        except Exception:
            pass


def deliver_ambush_batch(job, state_root, *, episode=None, wait_seconds=AMBUSH_WAIT_SECONDS,
                         upload_timeout=AMBUSH_UPLOAD_TIMEOUT, reader_factory=None,
                         lock_retries=6, lock_interval=10, sleep=time.sleep,
                         unknown_wait=5, notify_on_failure=True,
                         uploader_runner=subprocess.run, alert_runner=None, notification_root=None,
                         on_stage=None, on_mixed=None, on_alerted=None, is_mixed_alerted=None,
                         alert_dispatcher=None, prior_mixed=False, allow_retry=True, notify_non_retryable=True):
    """Wait in-process after main pack upload finishes, verify SHA, and upload ambush CSVs as a separate batch."""
    if not job:
        return None
    base = {'episode': episode, 'air_date': job['air_date'], 'feed_number': job['feed_number']}

    def fail(status, state_label, reason, *, mixed_state=False, non_retryable=False):
        effective_mixed = bool(mixed_state or prior_mixed)
        if effective_mixed:
            _call_cb(on_mixed)
        summary = {
            **base, 'status': status, 'state_label': state_label,
            'reason': feed_status.redact(str(reason)), 'mixed_state': effective_mixed,
            'non_retryable': bool(non_retryable),
        }
        if notify_on_failure or (non_retryable and notify_non_retryable):
            def _send():
                return alert_ambush_failure(
                    summary, notification_root=notification_root,
                    runner=alert_runner, state_root=state_root,
                    on_alerted=on_alerted, is_mixed_alerted=is_mixed_alerted,
                )
            summary['notification'] = alert_dispatcher(_send) if alert_dispatcher is not None else _send()
        else:
            summary['notification'] = {'action': 'deferred_to_final_attempt'}
        return summary

    if job.get('pre_built'):
        rc = 0
    else:
        if job.get('spawn_error'):
            return fail('BUILD_FAILED', '失敗', job['spawn_error'], non_retryable=True)
        proc = job.get('proc')
        if proc is None:
            return fail('BUILD_FAILED', '失敗', 'AMBUSH_PROCESS_MISSING', non_retryable=True)
        if on_stage is not None:
            _call_cb(lambda: on_stage('ambush_build'))
        rem = max(0.0, wait_seconds - (time.monotonic() - job['started']))
        try:
            rc = proc.wait(timeout=rem)
        except subprocess.TimeoutExpired:
            stop_ambush_job(job)
            return fail('TIMEOUT', '逾時已停止', f'AMBUSH_BUILD_TIMEOUT ({int(wait_seconds)}s)')
        finally:
            fh = job.get('log_fh')
            if fh is not None:
                try: fh.close()
                except OSError: pass
                job['log_fh'] = None
        if rc != 0:
            detail = f'exit={rc}'
            try:
                lines = [ln.strip() for ln in job['log_path'].read_text(errors='replace').splitlines() if ln.strip()]
                if lines:
                    detail = lines[-1][:300]
            except OSError:
                pass
            return fail('BUILD_FAILED', '失敗', detail, non_retryable=True)

    out_dir = Path(job['out_dir'])
    meta_path = out_dir / '6-選股料-0-資料說明.json'
    try:
        if meta_path.is_symlink() or not meta_path.is_file():
            raise ValueError('AMBUSH_MANIFEST_MISSING')
        meta_raw = meta_path.read_bytes()
        meta = json.loads(meta_raw.decode('utf-8'))
        if not isinstance(meta, dict) or meta.get('schema') != 'ambush-data/v1' or not isinstance(meta.get('files'), dict):
            raise ValueError('AMBUSH_SCHEMA_INVALID')
        rows = []
        for key in ('market', 'events', 'financials', 'news', 'light'):
            if key not in meta['files']:
                if key in ('news', 'light'):
                    continue
                raise ValueError('AMBUSH_FILE_MISSING: ' + key)
            ent = meta['files'][key]
            if not isinstance(ent, dict):
                raise ValueError('AMBUSH_FILE_ENTRY_INVALID: ' + key)
            fname = ent.get('name')
            if fname not in AMBUSH_FEED_MIMES:
                raise ValueError('AMBUSH_FILE_NAME_UNEXPECTED: ' + str(fname))
            fpath = out_dir / fname
            if fpath.is_symlink() or not fpath.is_file():
                raise ValueError('AMBUSH_FILE_MISSING: ' + fname)
            raw = fpath.read_bytes()
            if sha256(raw) != str(ent.get('sha256')).lower():
                raise ValueError('AMBUSH_SHA_MISMATCH: ' + fname)
            rows.append({
                'relative_path': fname, 'local_path': str(fpath.resolve()),
                'bytes': len(raw), 'sha256': sha256(raw),
                'mime': AMBUSH_FEED_MIMES[fname], 'operation': 'update_or_create_unique',
                'publish_last': False,
            })
        guide_path = out_dir / '6-選股料-0-先看說明.md'
        if guide_path.is_file() and not guide_path.is_symlink():
            g_raw = guide_path.read_bytes()
            if isinstance(episode, str) and re.fullmatch(r'ep[1-9][0-9]*', episode):
                g_text = g_raw.decode('utf-8')
                if g_text.startswith('# 選股料（'):
                    g_raw = ('# ' + episode.upper() + ' 選股料（' + g_text[len('# 選股料（'):]).encode('utf-8')
                    guide_path.write_bytes(g_raw)
            rows.append({
                'relative_path': guide_path.name, 'local_path': str(guide_path.resolve()),
                'bytes': len(g_raw), 'sha256': sha256(g_raw),
                'mime': AMBUSH_FEED_MIMES[guide_path.name], 'operation': 'update_or_create_unique',
                'publish_last': False,
            })
        # Always upload 資料說明.json LAST so a partial update never pairs a new manifest with old CSVs.
        rows.append({
            'relative_path': meta_path.name, 'local_path': str(meta_path.resolve()),
            'bytes': len(meta_raw), 'sha256': sha256(meta_raw),
            'mime': AMBUSH_FEED_MIMES[meta_path.name], 'operation': 'update_or_create_unique',
            'publish_last': False,
        })
    except (OSError, ValueError, KeyError, TypeError) as error:
        return fail('VERIFY_FAILED', '失敗', f'{type(error).__name__}: {error}', non_retryable=True)

    def _run_uploader(target_rows, attempt_dir, timeout_budget):
        attempt_dir.mkdir(parents=True, exist_ok=False)
        upload_receipt = attempt_dir / 'upload-receipt.json'
        manifest = attempt_dir / 'upload-manifest.json'
        log = attempt_dir / 'uploader.log'
        write_new(manifest, (json.dumps({
            'allowed_root': INBOX_FOLDER,
            'before_dir': str(attempt_dir / 'before-raw'),
            'receipt': str(upload_receipt),
            'files': target_rows,
        }, ensure_ascii=False, indent=2) + '\n').encode('utf-8'))
        req_timeout = max(5, min(30, int(timeout_budget)))
        upload_cmd = [
            sys.executable, '-I', str(UPLOADER), 'upload',
            '--manifest', str(manifest), '--receipt', str(upload_receipt),
            '--timeout', str(req_timeout), '--read-retries', '1', '--backoff', '1',
        ]
        if DRIVE_API_BASE is not None:
            upload_cmd += ['--api-base', DRIVE_API_BASE, '--backoff', '0']
        try:
            done = uploader_runner(upload_cmd, capture_output=True, text=True, timeout=max(1.0, timeout_budget))
            code, output = done.returncode, (done.stdout or '') + (done.stderr or '')
        except subprocess.TimeoutExpired as error:
            code, output = None, f'{error.stdout or ""}{error.stderr or ""}\nUPLOADER_TIMEOUT'
        except OSError as error:
            code, output = None, f'{type(error).__name__}: {error}'
        log.write_text(feed_status.redact(output if isinstance(output, str) else str(output)))
        value = {}
        if upload_receipt.is_file():
            try:
                loaded = json.loads(upload_receipt.read_bytes())
                if isinstance(loaded, dict):
                    value = loaded
            except (OSError, ValueError):
                value = {}
        if google_reason(value.get('error_detail')) == 'CERTIFICATE_VERIFY_FAILED':
            value['error'] = f"{value.get('error') or 'UPLOAD_FAILED'} CERTIFICATE_VERIFY_FAILED"
        return code, value, upload_receipt

    def _is_non_retryable(code_name):
        text = str(code_name or '')
        return any(tok in text for tok in (
            'FILE_NAME_AMBIGUOUS', 'EXISTING_MIME_MISMATCH', 'FILE_NAME_IS_FOLDER',
            'MANIFEST_', 'AUTH_', 'OAUTH_', 'CREDENTIALS', 'invalid_grant',
            'TOKEN_REFRESH_REJECTED',
        ))

    def _open_reader(deadline):
        if reader_factory is None or reader_factory is feed_reader:
            return ambush_feed_reader(deadline)
        return reader_factory()

    upload_deadline = time.monotonic() + max(1.0, float(upload_timeout))
    if on_stage is not None:
        _call_cb(lambda: on_stage('ambush_upload'))
    for lock_try in range(max(0, int(lock_retries)) + 1):
        with writer_lock(Path(state_root), 'ambush-data-upload') as acquired:
            if not acquired:
                if lock_try >= lock_retries or time.monotonic() + lock_interval >= upload_deadline:
                    return fail('LOCK_BUSY', '寫入鎖忙碌，未上傳', 'DRIVE_WRITER_BUSY')
                sleep(lock_interval)
                continue
            # Pre-flight inbox listing: check all filenames before writing a single byte, and skip unchanged files.
            drive = None
            upload_rows = []
            skipped = []
            try:
                drive = _open_reader(upload_deadline)
                children = [item for item in drive.children(INBOX_FOLDER) if not item.get('trashed')]
                for row in rows:
                    fname = row['relative_path']
                    same = [item for item in children if item.get('name') == fname]
                    if len(same) > 1:
                        return fail('PREFLIGHT_FAILED', '失敗', f'FILE_NAME_AMBIGUOUS: {fname}', non_retryable=True)
                    if len(same) == 1:
                        existing = same[0]
                        if existing.get('mime_type') == FOLDER_MIME:
                            return fail('PREFLIGHT_FAILED', '失敗', f'FILE_NAME_IS_FOLDER: {fname}', non_retryable=True)
                        if existing.get('mime_type') != row['mime']:
                            return fail('PREFLIGHT_FAILED', '失敗', f'EXISTING_MIME_MISMATCH: {fname}', non_retryable=True)
                        existing_raw = drive.raw(existing)
                        if sha256(existing_raw) == row['sha256']:
                            skipped.append(fname)
                            continue
                    upload_rows.append(row)
            except Exception as error:
                return fail('UPLOAD_FAILED', '失敗', f'{type(error).__name__}: {error}', non_retryable=_is_non_retryable(error))
            finally:
                if drive is not None:
                    try:
                        drive.close()
                    except Exception:
                        pass

            if not upload_rows:
                return {**base, 'status': 'DONE', 'files': [], 'skipped': skipped}

            # Preflight counts against upload_timeout; stop cleanly if < 10s remain.
            if (upload_deadline - time.monotonic()) < 10.0:
                to_reason = ('動手前檢查逾時（前次上傳已留下半新半舊，不能用）'
                             if prior_mixed else '動手前檢查逾時，沒動到 Drive')
                return fail('PREFLIGHT_TIMEOUT', '失敗', to_reason, mixed_state=False, non_retryable=False)

            attempt = out_dir / 'drive-api-upload'
            if attempt.exists() or attempt.is_symlink():
                stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
                attempt = out_dir / f'drive-api-upload-{stamp}'
            code, value, upload_receipt = _run_uploader(upload_rows, attempt, max(1.0, upload_deadline - time.monotonic()))
            if code == 0 and value.get('status') == 'DONE':
                return {**base, 'status': 'DONE', 'files': [r['relative_path'] for r in upload_rows], 'skipped': skipped, 'receipt': str(upload_receipt)}
            reason = value.get('error') or value.get('reason') or value.get('code') or (f'uploader exit={code}' if code is not None else 'UPLOADER_TIMEOUT')
            partial = (code is None) or (value.get('write_state') in {'CONFIRMED_PARTIAL', 'UNKNOWN'}) or bool(value.get('created'))
            if partial:
                _call_cb(on_mixed)
            wait_relist = (code is None) or (value.get('write_state') == 'UNKNOWN') or (reason == 'FILE_DUPLICATE_AFTER_CREATE')
            needs_relist = partial or wait_relist
            non_retry, did_retry = _is_non_retryable(reason), False
            # Retry once from the beginning if within budget and error is not structural/auth.
            if not non_retry and allow_retry:
                retry_rows = list(upload_rows)
                already_landed = []
                if needs_relist:
                    if (upload_deadline - time.monotonic()) < ((unknown_wait if wait_relist else 0) + 10.0):
                        return fail('UPLOAD_FAILED', '失敗', reason, mixed_state=partial, non_retryable=False)
                    if wait_relist:
                        sleep(unknown_wait)
                    drive_re = None
                    try:
                        drive_re = _open_reader(upload_deadline)
                        children_re = [item for item in drive_re.children(INBOX_FOLDER) if not item.get('trashed')]
                        retry_rows = []
                        already_landed = []
                        for row in upload_rows:
                            fname = row['relative_path']
                            same = [item for item in children_re if item.get('name') == fname]
                            if len(same) > 1:
                                return fail('UPLOAD_FAILED', '失敗', f'FILE_NAME_AMBIGUOUS: {fname}', mixed_state=True, non_retryable=True)
                            if len(same) == 1:
                                existing = same[0]
                                if existing.get('mime_type') == FOLDER_MIME:
                                    return fail('UPLOAD_FAILED', '失敗', f'FILE_NAME_IS_FOLDER: {fname}', mixed_state=True, non_retryable=True)
                                if existing.get('mime_type') != row['mime']:
                                    return fail('UPLOAD_FAILED', '失敗', f'EXISTING_MIME_MISMATCH: {fname}', mixed_state=True, non_retryable=True)
                                if sha256(drive_re.raw(existing)) == row['sha256']:
                                    already_landed.append(fname)
                                    continue
                            retry_rows.append(row)
                    except Exception as error:
                        return fail('UPLOAD_FAILED', '失敗', f'{type(error).__name__}: {error}', mixed_state=True, non_retryable=_is_non_retryable(error))
                    finally:
                        if drive_re is not None:
                            try:
                                drive_re.close()
                            except Exception:
                                pass
                    if not retry_rows:
                        return {**base, 'status': 'DONE', 'files': [], 'skipped': skipped + already_landed, 'retried': True}
                if (upload_deadline - time.monotonic()) >= 10.0:
                    did_retry = True
                    retry_attempt = attempt.with_name(attempt.name + '-retry')
                    code2, value2, receipt2 = _run_uploader(retry_rows, retry_attempt, max(1.0, upload_deadline - time.monotonic()))
                    if code2 == 0 and value2.get('status') == 'DONE':
                        return {**base, 'status': 'DONE', 'files': [r['relative_path'] for r in retry_rows], 'skipped': skipped + already_landed, 'receipt': str(receipt2), 'retried': True}
                    reason = value2.get('error') or value2.get('reason') or value2.get('code') or (f'uploader exit={code2}' if code2 is not None else 'UPLOADER_TIMEOUT')
                    partial = partial or (code2 is None) or (value2.get('write_state') in {'CONFIRMED_PARTIAL', 'UNKNOWN'}) or bool(value2.get('created'))
                    non_retry = _is_non_retryable(reason)
            out = fail('UPLOAD_FAILED', '失敗', reason, mixed_state=partial, non_retryable=non_retry)
            if did_retry:
                out['retried'] = True
            return out
    return fail('LOCK_BUSY', '寫入鎖忙碌，未上傳', 'DRIVE_WRITER_BUSY')


def needs_twse_1617_refetch(first_out_dir, air_date, *, today=None):
    """True only when v1 finished and is missing solely today's TWSE institutional flows."""
    mp = Path(first_out_dir) / '6-選股料-0-資料說明.json'
    try:
        meta = None if (mp.is_symlink() or not mp.is_file()) else json.loads(mp.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return False
    days = meta.get('week_days') if isinstance(meta, dict) else None
    if not days or not isinstance(days, list) or meta.get('schema') != 'ambush-data/v1' or meta.get('institutional_complete') is not False:
        return False
    d1 = meta.get('last_close_date')
    if d1 != days[-1] or d1 != air_date or (today is not None and d1 != today) or not isinstance(meta.get('sources'), list):
        return False
    st = {s.get('欄位'): s.get('狀態') for s in meta['sources'] if isinstance(s, dict)}
    return (st.get(f'上市三大法人 {d1}') == 'failed'
            and all(st.get(f'上櫃三大法人 {d}') not in (None, 'failed') for d in days)
            and all(st.get(f'上市三大法人 {d}') not in (None, 'failed') for d in days[:-1]))


def run_ambush_1617_refetch(first_job, state_root, run_root, *, episode=None, watchdog=None,
                            prior_mixed=False, now_fn=None, refetch_runner=None,
                            deliver_fn=None, alert_runner=None, notification_root=None):
    """Run synchronous 16:17 TWSE T86 refetch after main pack, supplement, and batch receipt."""
    if not first_job or first_job.get('spawn_error') or first_job.get('proc') is None or first_job['proc'].poll() != 0:
        return None
    air_date = first_job['air_date']
    now_tp = (now_fn or AMBUSH_1620_NOW or (lambda: datetime.datetime.now(TAIPEI)))().astimezone(TAIPEI)
    first_out = Path(first_job['out_dir'])
    if not needs_twse_1617_refetch(first_out, air_date, today=now_tp.date().isoformat()):
        return None
    emit = lambda payload: print(json.dumps({'ambush_refetch': payload}, ensure_ascii=False), file=sys.stderr, flush=True)
    t_1645 = datetime.datetime.fromisoformat(air_date + 'T16:45:00').replace(tzinfo=TAIPEI)
    if now_tp > t_1645:
        out = {'status': 'SKIPPED', 'air_date': air_date, 'reason': 'after_1645'}
        emit(out); return out
    ref_dir = first_out.with_name(first_out.name + '-refetch')
    if ref_dir.exists() or ref_dir.is_symlink():
        ref_dir = first_out.with_name(f"{first_out.name}-refetch-{datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')}")
    cmd = [sys.executable, '-I', str(AMBUSH_BUILDER), '--refetch-from', str(first_out), '--out', str(ref_dir),
           '--air-date', air_date, '--cache-dir', str(Path(run_root) / 'ambush-cache')]
    if _valid_ep(episode):
        cmd += ['--episode', episode]
    try:
        done = (refetch_runner or subprocess.run)(cmd, capture_output=True, text=True, timeout=min(5400.0, max(60.0, (t_1645 - now_tp).total_seconds() + 90.0)))
    except Exception as error:
        out = {'status': 'REFETCH_ERROR', 'air_date': air_date, 'reason': feed_status.redact(f'{type(error).__name__}: {error}')}
        emit(out); return out
    if done.returncode != 0 or not (ref_dir / '6-選股料-0-資料說明.json').is_file():
        lines = [ln.strip() for ln in (done.stderr or '').splitlines() if ln.strip()]
        out = {'status': 'NO_UPDATE', 'air_date': air_date, 'returncode': done.returncode, 'detail': feed_status.redact(lines[-1][:300]) if lines else ''}
        emit(out); return out
    deliver, mixed = deliver_fn or deliver_ambush_batch, bool(prior_mixed)
    def _on_mixed():
        nonlocal mixed
        mixed = True
        if watchdog is not None: watchdog.mark_mixed()
    ref_job = {'pre_built': True, 'out_dir': ref_dir, 'air_date': air_date, 'feed_number': 1, 'started': time.monotonic()}
    kw = {'episode': episode, 'upload_timeout': AMBUSH_UPLOAD_TIMEOUT, 'notify_on_failure': False,
          'notify_non_retryable': False, 'on_stage': watchdog.set_phase if watchdog is not None else None,
          'on_mixed': _on_mixed, 'on_alerted': watchdog.mark_alerted if watchdog is not None else None,
          'is_mixed_alerted': watchdog.has_mixed_alerted if watchdog is not None else None,
          'alert_runner': alert_runner, 'notification_root': notification_root, 'prior_mixed': mixed}
    res = deliver(ref_job, state_root, **kw)
    if res is not None and res.get('status') != 'DONE' and res.get('mixed_state'):
        _on_mixed()
        if not res.get('non_retryable') and not res.get('retried'):
            kw.update(prior_mixed=True, allow_retry=False)
            res = deliver(ref_job, state_root, **kw)
    if res is not None and res.get('status') == 'DONE':
        if watchdog is not None: watchdog.mark_delivered(episode)
    elif res is not None and res.get('mixed_state') and (res.get('notification') or {}).get('action') not in _AMBUSH_SENT_ACTIONS:
        lk = watchdog._mixed_send_lock if watchdog is not None else None
        if lk is not None: lk.acquire()
        try:
            res['notification'] = alert_ambush_failure(
                res, notification_root=notification_root, runner=alert_runner, state_root=state_root,
                on_alerted=watchdog.mark_alerted if watchdog is not None else None,
                is_mixed_alerted=watchdog.has_mixed_alerted if watchdog is not None else None,
            )
        finally:
            if lk is not None: lk.release()
    emit(res); return res


def after_feed(result, state_root, date, *, replay=False, run=batch_receipt_after_feed):
    """Run the post-feed batch check only for a DONE/ALREADY_DONE feed (never for STOPPED, RETRYABLE or a replay).
    Nothing it does can raise into the feed: any failure becomes the returned summary."""
    if replay or not date or result.get('status') not in {'DONE', 'ALREADY_DONE'}:
        return None
    try:
        return run(state_root, date)
    except Exception as error:  # the feed result is already decided and printed
        return {'status': 'BATCH_RECEIPT', 'date': date, 'receipt_status': None,
                'error': 'POST_FEED_STEP_FAILED ' + type(error).__name__}


def api_upload(ready, reader=None):
    """Upload the frozen feed through the Drive API uploader, then prove DONE independently.

    exit 0 + DONE receipt + independent readback + offline replay -> DONE;
    exit 2 + NOT_WRITTEN receipt -> RETRYABLE (proved no upload, existing rules);
    exit 3, any other exit or any failed check -> STOPPED, readback required, never resent."""
    manifest = Path(ready['manifest'])
    if manifest.is_symlink() or sha256(manifest.read_bytes()) != ready['manifest_sha256']:
        raise ValueError('MANIFEST_CHANGED_BEFORE_UPLOAD')
    retry = slot_retry.get()
    previous = retry.previous_upload if retry else None
    number = retry.attempt if previous else 1
    attempt = Path(ready['run']).resolve() / f'drive-api-{number}'
    attempt.mkdir(exist_ok=False)
    if previous:
        final_path, final_sha = previous['final_manifest_path'], previous['final_manifest_sha256']
    else:
        final_path, final_sha = finalize_manifest(ready)
    final = pinned_json(final_path, final_sha, 'FINAL_MANIFEST')
    plan_manifest = api_upload_manifest(ready, final, attempt)
    if retry:
        # The final operation list includes card material and selected methods.
        retry.reserve_files(len(plan_manifest['files']))
        retry.check_writer()
    plan_path, receipt, log = attempt / 'upload-manifest.json', attempt / 'upload-receipt.json', attempt / 'uploader.log'
    plan_sha = write_new(plan_path, (json.dumps(plan_manifest, ensure_ascii=False, indent=2) + '\n').encode())
    base = {'transport': API_TRANSPORT, 'episode': ready['episode'], 'source_manifest_sha256': ready['manifest_sha256'],
            'final_manifest_path': str(final_path), 'final_manifest_sha256': final_sha,
            'api_manifest_path': str(plan_path), 'api_manifest_sha256': plan_sha, 'receipt': str(receipt),
            'log': str(log), 'model_attempts': []}
    code = run_api_uploader(plan_path, receipt, log)
    value, receipt_sha = None, None
    if receipt.is_file() and not receipt.is_symlink():
        raw = receipt.read_bytes()
        receipt_sha = sha256(raw)
        try:
            value = json.loads(raw)
        except ValueError:
            value = None
    base.update(api_exit_code=code, receipt_sha256=receipt_sha)
    if not isinstance(value, dict):
        return {**base, 'status': 'STOPPED', 'reason': 'DRIVE_API_RESULT_UNKNOWN_READBACK_REQUIRED',
                'write_state': None, 'error': 'RECEIPT_MISSING'}
    error = value.get('error') if isinstance(value.get('error'), str) else None
    detail = google_reason(value.get('error_detail'))
    if not_written_receipt(code, value):
        return {**base, 'status': 'RETRYABLE', 'reason': 'DRIVE_API_NOT_WRITTEN', 'error': error,
                **({'google_reason': detail} if detail == 'CERTIFICATE_VERIFY_FAILED' else {}),
                'temporary': temporary_api_error(error, value.get('error_detail')),
                'write_state': 'NOT_WRITTEN', 'pre_execution': True, 'external_mutations': 0}
    if code != 0 or value.get('status') != 'DONE':
        return {**base, 'status': 'STOPPED', 'reason': 'DRIVE_API_RESULT_UNKNOWN_READBACK_REQUIRED',
                **({'google_reason': detail} if detail else {}),
                'write_state': value.get('write_state'), 'error': error, 'created': value.get('created')}
    try:
        delivered = {**base, **api_delivered(ready, final, plan_manifest, value),
                     'final_manifest_path': str(final_path), 'final_manifest_sha256': final_sha}
        evidence = independent_readback(plan_manifest, value, reader)
        readback = attempt / 'drive-api-readback.json'
        delivered.update(readback_path=str(readback), readback_sha256=write_new(
            readback, (json.dumps(evidence, ensure_ascii=False, indent=2) + '\n').encode()))
        return verify_upload_receipt(ready, delivered)
    except (KeyError, ValueError, OSError, TypeError, IndexError) as failure:
        detail = getattr(failure, 'google_reason', None)
        return {**base, 'status': 'STOPPED', 'reason': 'DRIVE_API_DONE_NOT_PROVEN: ' + feed_status.redact(str(failure)),
                **({'google_reason': detail} if detail else {}),
                'write_state': 'DONE_UNPROVEN'}


def mainline_inbox_name(episode, source, digest):
    """inboxName for the two fixed epNN/*.json paths, checked against drive-batch-plan in tests."""
    return f"{episode.upper()}-{episode}__{Path(source).stem}-{digest[:16]}.json"


def prepare_mainline(date, state_root, run_root):
    """Freeze only the same-episode Friday decision and its inbox pointer (or gap)."""
    if (Path(state_root) / f'{date}-fri.json').exists():
        raise ValueError('LEGACY_FRIDAY_STATE_REQUIRES_READBACK')
    expected, previous = first_feed(state_root, date, mainline_only=True)
    # Retry only a publisher still committing, before freezing anything or starting an upload.
    limit = datetime.datetime.fromisoformat(date + 'T17:29:00').replace(tzinfo=TAIPEI)
    for attempt in range(10):
        try:
            snapshot = formal_reader.collect({'air_date': date, 'slot': 'fri'}, mac_local=True, mainline_only=True)
            break
        except ValueError as error:
            if str(error) != 'SOURCE_MAINLINE_COMMIT_PENDING' or attempt == 9 \
                    or datetime.datetime.now(TAIPEI) + datetime.timedelta(seconds=10) >= limit:
                raise
            time.sleep(10)
    episode = snapshot['episode']
    if expected and expected != episode:
        raise ValueError('FIRST_FEED_EPISODE_MISMATCH')
    run = Path(run_root).resolve() / f'{date}-fri-mainline'
    # Do not publish a half-built directory. Local IO retries get a fresh
    # staging area, while successful plans still bind the canonical run paths.
    run.parent.mkdir(parents=True, exist_ok=True)
    if run.exists() or run.is_symlink():
        raise FileExistsError(run)
    staging = Path(tempfile.mkdtemp(prefix=run.name + '.prepare-', dir=run.parent))
    rows = []

    def freeze(relative, raw):
        target = run / Path(relative).name
        rows.append({'relative_path': relative, 'local_path': str(target), 'bytes': len(raw),
                     'sha256': write_new(staging / target.name, raw), 'mime': MATERIAL_MIME[target.suffix],
                     'operation': 'create_or_reuse_exact', 'publish_last': False})

    issuance = f'{episode}/{formal_reader.MAINLINE_ISSUANCE}'
    settlement = f'{episode}/{formal_reader.MAINLINE_SETTLEMENT}'
    files = {row['path']: row for row in snapshot['files']}
    source = files.get(issuance) or files.get(settlement)
    if source:
        raw = base64.b64decode(source['base64'], validate=True)
        if len(raw) != source['bytes'] or sha256(raw) != source['sha256']:
            raise ValueError('SOURCE_MAINLINE_BINDING_MISMATCH')
        value = json.loads(raw)
        if value.get('episode') != episode:
            raise ValueError('SOURCE_MAINLINE_EPISODE_MISMATCH')
        if source['path'] == issuance:
            calls = value.get('calls')
            if value.get('selection_date') != date or value.get('status') != 'FROZEN' \
                    or not isinstance(calls, list) or not calls or not (
                        all(call.get('kind') == 'STOCK' for call in calls)
                        or len(calls) == 1 and calls[0].get('kind') == 'CASH'):
                raise ValueError('SOURCE_MAINLINE_ISSUANCE_INVALID')
            status = '已發行空手決策（CASH）。' if calls[0]['kind'] == 'CASH' else '已發行名單（STOCK）。'
        elif value.get('status') in ('MISSED_ISSUANCE', 'VOID_CALENDAR', 'VOID_SOURCE') \
                and 'issuance_ref' in value and value['issuance_ref'] is None:
            status = f"已登記終局（{value['status']}），這週沒有名單。"
        else:
            source = None
    if previous:
        for row in json.loads(Path(previous).read_bytes())['files']:
            if row.get('source') in (issuance, settlement) and (
                    not source or row['source'] != source['path'] or row['sha256'] != source['sha256']):
                raise ValueError('FIRST_FEED_MAINLINE_DRIFT')
    try:
        supp_rows = delivered_supplement(state_root, date, episode, slot='fri')
    except Exception as error:
        print(json.dumps({'status': 'MAINLINE_SUPPLEMENT_CHECK_IGNORED', 'date': date,
                          'error_type': type(error).__name__}, ensure_ascii=False), file=sys.stderr, flush=True)
        supp_rows = None
    if supp_rows:
        for row in supp_rows:
            if row.get('source') in (issuance, settlement) and (
                    not source or row['source'] != source['path'] or row['sha256'] != source['sha256']):
                raise ValueError('FIRST_FEED_MAINLINE_DRIFT')
    gaps = []
    if source:
        relative = mainline_inbox_name(episode, source['path'], source['sha256'])
        freeze(relative, raw)
        body = f"{status}\n\n原件：{relative}\n\nbytes={len(raw)} sha256={source['sha256']}"
    else:
        if int(episode[2:]) >= 86:
            body = 'EP86 起「偷偷埋伏」由寫稿端依 6-選股料-0-先看說明.md 選股，不待研究主線發行。'
        else:
            gaps.append('研究主線名單未發行')
            body = '## 本次缺件\n\n- ' + gaps[0]
    note = f"# {episode.upper()} 週五研究主線補件\n\n{date}（五）17:20 台北時間\n\n{body}\n"
    freeze(f'START-HERE-{episode.upper()}-mainline.md', note.encode())
    rows[-1]['publish_last'] = True
    plan = {'allowed_root': INBOX_FOLDER, 'receipt': str(run / 'upload-receipt.json'), 'files': rows}
    path = run / 'upload-manifest.json'
    digest = write_new(staging / path.name, json.dumps(plan).encode())
    staging.rename(run)
    return {'status': 'READY_PARTIAL' if gaps else 'READY', 'episode': episode, 'gaps': gaps,
            'manifest': str(path), 'manifest_sha256': digest}


def upload_mainline(ready):
    path = Path(ready['manifest'])
    plan = pinned_json(path, ready['manifest_sha256'], 'MANIFEST')
    retry = slot_retry.get()
    attempt = path.parent
    if retry and retry.previous_upload:
        # Keep the canonical manifest and readback paths for downstream verification.
        attempt = path.parent / f'drive-api-{retry.attempt}'
        attempt.mkdir()
        plan = {**plan, 'receipt': str(attempt / 'upload-receipt.json')}
        write_new(attempt / path.name, json.dumps(plan).encode())
    receipt = attempt / 'upload-receipt.json'
    if receipt.exists() or receipt.is_symlink():
        raise ValueError('DRIVE_MAINLINE_READBACK_REQUIRED')
    code = run_api_uploader(attempt / path.name, receipt, attempt / 'uploader.log', timeout=420, mainline=True)
    if not receipt.is_file() or receipt.is_symlink():
        raise ValueError('DRIVE_MAINLINE_READBACK_REQUIRED')
    raw = receipt.read_bytes()
    value = json.loads(raw)
    if not_written_receipt(code, value) and temporary_api_error(value.get('error'), value.get('error_detail')):
        return {'status': 'RETRYABLE', 'transport': API_TRANSPORT, 'reason': 'DRIVE_API_NOT_WRITTEN',
                'error': value['error'], 'temporary': True, 'api_exit_code': code, 'write_state': 'NOT_WRITTEN',
                'external_mutations': 0, 'pre_execution': True, 'receipt': str(receipt), 'receipt_sha256': sha256(raw)}
    if code != 0:
        raise ValueError('DRIVE_MAINLINE_READBACK_REQUIRED')
    verify_api_rows(plan, value)
    evidence = independent_readback(plan, value)
    readback = path.parent / 'drive-api-readback.json'
    return {'status': 'DONE', 'episode': ready['episode'], 'receipt': str(receipt), 'receipt_sha256': sha256(raw),
            'readback_path': str(readback), 'readback_sha256': write_new(readback, json.dumps(evidence).encode())}


def delivered_mainline(state_root, date, episode):
    """Only a read-back decision counts as delivered. A gap note leaves feed 2 free to supply it."""
    state = Path(state_root) / f'{date}-fri-mainline.json'
    if not state.exists():
        return None
    result = json.loads(state.read_bytes())
    if result.get('status') != 'DONE':
        return None
    upload = result['upload']
    if result.get('date') != date or result.get('feed_number') != 'mainline' or result.get('slot') != 'fri' \
            or upload.get('episode') != episode or upload.get('status') != 'DONE':
        raise ValueError('MAINLINE_READBACK_IDENTITY_MISMATCH')
    evidence = pinned_json(upload['readback_path'], upload['readback_sha256'], 'MAINLINE_READBACK')
    for name in (formal_reader.MAINLINE_ISSUANCE, formal_reader.MAINLINE_SETTLEMENT):
        source = f'{episode}/{name}'
        for row in evidence['files']:
            if row['root'] == INBOX_FOLDER and row['relative_path'] == mainline_inbox_name(episode, source, row['sha256']):
                return {'source': source, 'sha256': row['sha256']}
    return None


def delivered_supplement(state_root, date, episode, *, slot='fri'):
    """Only a DONE supplement with verified readback may deduct files from Friday feed 2."""
    state = Path(state_root) / f'{date}-{slot}-supplement.json'
    if state.is_symlink() or not state.is_file():
        return None
    record = json.loads(state.read_bytes())
    if record.get('status') != 'DONE':
        return None
    if record.get('date') != date or record.get('slot') != slot or record.get('feed_number') != 'supplement':
        raise ValueError('SUPPLEMENT_READBACK_IDENTITY_MISMATCH')
    verify_upload_receipt(record['preparation'], record['upload'])
    final = json.loads(Path(record['upload']['final_manifest_path']).read_bytes())
    if final.get('episode') != episode or final.get('feed_number') != 'supplement':
        raise ValueError('SUPPLEMENT_READBACK_IDENTITY_MISMATCH')
    return [row for row in final.get('files', [])
            if not row.get('publish_last') and row.get('source') not in ('generated routing note', 'generated feed status')]


def build_prior_deliveries(state_root, date, episode, previous_manifest, out_path, *, mac_local=False):
    """Derived manifest merging pack 1 and DONE supplement (and mainline receipt on Mac).

    Never mutates pack 1's manifest. Revised files re-sent by the supplement take the
    supplement's SHA; the last row remains pack 1's session-packet.json."""
    extra = {}
    supp_rows = None
    try:
        supp_rows = delivered_supplement(state_root, date, episode, slot='fri')
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        supp_rows = None
    if mac_local:
        try:
            supplement = delivered_mainline(state_root, date, episode)
            if supplement:
                extra['mainline_supplement'] = supplement
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            # An unreadable proof cannot authorize a second upload or stop unrelated files.
            extra['mainline_readback_failed'] = True
    if not supp_rows and not extra:
        return previous_manifest
    prior = json.loads(Path(previous_manifest).read_bytes())
    if supp_rows:
        merged = {}
        for row in prior['files'][:-1]:
            source = row.get('source')
            if source not in ('generated routing note', 'generated feed status'):
                merged[source] = row
        for row in supp_rows:
            merged[row.get('source')] = row
        prior = {**prior, 'files': [*merged.values(), prior['files'][-1]]}
        extra['supplement_delivered'] = True
    target = Path(out_path)
    payload = json.dumps({**prior, **extra}).encode()
    if os.path.lexists(target):
        if not target.is_symlink() and target.is_file() and target.read_bytes() == payload:
            return str(target)
        stamp = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
        target = target.with_name(f'{target.stem}-{stamp}{target.suffix}')
    write_new(target, payload)
    return str(target)


def mainline_stop_episode(date, slot='fri'):
    # A busy writer has no preparation receipt. Read only the verified registry.
    try:
        _, root = formal_reader.source_context(True)
        with formal_reader.open_original(root, root / 'episode-registry.json', True) as source:
            registry = json.loads(source.read(formal_reader.MAX_FILE))
        episode = registry['active_episode']
        entry = registry['episodes'][episode]
        if entry['air_date'] == date and entry['slot_type'] == slot and re.fullmatch(r'ep[1-9][0-9]{0,8}', episode):
            return episode
    except Exception:
        pass  # A missing identity must not suppress the STOP.
    return 'unknown'


def execute_mainline(now, state_root, run_root, *, started=None):
    local = now.astimezone(TAIPEI)
    started = time.monotonic() if started is None else started
    date = local.date().isoformat()
    if local.weekday() != 4 or not (datetime.time(17, 20) <= local.time() < datetime.time(17, 30)):
        return {'status': 'NO_SLOT', 'date': date, 'external_mutations': 0}
    skipped = no_slot_receipt(now)
    if skipped:
        return skipped
    key = date + '-fri-mainline'
    identity = {'date': date, 'slot': 'fri', 'feed_number': 'mainline', 'source_route': formal_reader.MAC_LOCAL}
    deadline = started + (local.replace(hour=17, minute=29, second=0, microsecond=0) - local).total_seconds()
    retries, interval = 6, 10
    for attempt in range(retries + 1):
        result = execute_once(state_root, key, identity, lambda: prepare_mainline(date, state_root, run_root),
                              upload_mainline, deadline=deadline)
        if result['status'] != 'BUSY':
            return result
        # Another writer may already have finished this slot. Never replace its intent.
        state = Path(state_root) / (key + '.json')
        if not state.is_symlink() and state.is_file():
            try:
                previous = json.loads(state.read_bytes())
            except (OSError, ValueError):
                previous = None
            if isinstance(previous, dict) and previous.get('status') == 'DONE':
                return {'status': 'ALREADY_DONE', **identity, 'previous': previous}
        if attempt == retries or time.monotonic() + interval >= deadline:
            break
        time.sleep(interval)
        if time.monotonic() >= deadline:
            break
    # No writer lock: persist the STOP only in runs via record_stop_alert.
    return {'status': 'STOPPED', **identity, 'stage': 'lock', 'reason': 'DRIVE_WRITER_BUSY',
            'episode': mainline_stop_episode(date), 'external_mutations': 0}


def execute_slot(now, state_root, prepare, upload, *, source_route=None, started=None):
    """Persist the slot intent before any uploader can mutate Drive."""
    started = time.monotonic() if started is None else started
    skipped = no_slot_receipt(now)
    if skipped is not None:
        receipt = Path(state_root) / 'noops' / (skipped['date'] + '.json')
        receipt.parent.mkdir(parents=True, exist_ok=True)
        # Immutable daily receipt; never replace a previous slot outcome or lock.
        try:
            with receipt.open('x') as output:
                output.write(json.dumps(skipped, ensure_ascii=False, indent=2) + '\n')
        except FileExistsError:
            pass
        return {**skipped, 'receipt': str(receipt)}
    slot = slot_for(now)
    date, kind = slot
    number = feed_number_for(now)
    key = f'{date}-{kind}' if kind == 'wed' else f'{date}-{kind}-{number}'
    identity = {'date': date, 'slot': kind, **({'feed_number': number} if kind == 'fri' else {})}
    if source_route is not None:
        identity['source_route'] = source_route
    def preparation():
        if kind == 'wed':
            return prepare(date, kind)
        # Preserve pre-upgrade terminal/unknown state; never use a new key to reset an attempt.
        if (Path(state_root) / f'{date}-fri.json').exists():
            raise ValueError('LEGACY_FRIDAY_STATE_REQUIRES_READBACK')
        if number == 1:
            return prepare(date, kind, feed_number=1)
        episode, manifest = first_feed(state_root, date)
        if manifest is None:
            identity.update(feed_number=1, fallback_first=True)
            return prepare(date, kind, feed_number=1, attempt_key=key + '-first',
                           **({'expected_episode': episode} if episode else {}))
        result = prepare(date, kind, feed_number=2, previous_manifest=manifest, expected_episode=episode)
        if result.get('episode') != episode:
            raise ValueError('SECOND_FEED_EPISODE_CHANGED')
        return result
    # Same Taipei cutoffs as wait-drive-session.slot_window, even for a late first.
    local = now.astimezone(TAIPEI)
    hour, minute = (16, 30) if kind == 'wed' else (16, 0) if number == 1 else (19, 35)
    cutoff = local.replace(hour=hour, minute=minute, second=0, microsecond=0)
    result = execute_once(state_root, key, identity, preparation, upload,
                          deadline=started + (cutoff - local).total_seconds())
    if result.get('status') == 'ALREADY_PUBLISHED':
        return _save_noop_receipt(state_root, key, {**result, 'date_label': local.strftime('%Y-%m-%d(%a)')})
    return result


def first_pack_needs_supplement(result):
    """True only when a Wednesday/Friday first feed (not late-first) is DONE without core_ready."""
    if not isinstance(result, dict) or result.get('status') not in {'DONE', 'ALREADY_DONE'}:
        return False
    record = result.get('previous', result) if result.get('status') == 'ALREADY_DONE' else result
    if not isinstance(record, dict) or record.get('status') != 'DONE':
        return False
    slot = record.get('slot')
    if slot not in {'wed', 'fri'} or record.get('fallback_first') is True:
        return False
    if slot == 'fri' and record.get('feed_number') != 1:
        return False
    if slot == 'wed' and record.get('feed_number') not in (None, 1):
        return False
    prep = record.get('preparation') or {}
    core_ready = prep.get('core_ready')
    if core_ready is None:
        final_path = (record.get('upload') or {}).get('final_manifest_path')
        if final_path and Path(final_path).is_file():
            try:
                core_ready = json.loads(Path(final_path).read_bytes()).get('core_ready')
            except (OSError, ValueError):
                core_ready = None
    return core_ready is not True


def pack_numbers_ready(record):
    prep = record.get('preparation') or {}
    if prep.get('numbers_ready') is True:
        return True
    if prep.get('numbers_ready') is False:
        return False
    final_path = (record.get('upload') or {}).get('final_manifest_path')
    if final_path and Path(final_path).is_file():
        try:
            return json.loads(Path(final_path).read_bytes()).get('numbers_ready') is True
        except (OSError, ValueError):
            return False
    return False


FRIDAY_SUPPLEMENT_SECONDS_PER_FILE = 7


ALREADY_PUBLISHED_MSG = '這集已上架，不用再放'
NO_BRIEF_UPLOAD_FROM = '2027-01-08'


def is_already_published(ready):
    return (ready.get('reason') == 'EPISODE_ALREADY_PUBLISHED'
            or (ready.get('pointer') or {}).get('failure_reason') == 'EPISODE_ALREADY_PUBLISHED')


def _save_noop_receipt(state_root, key, payload):
    receipt = Path(state_root) / 'noops' / (key + '.json')
    receipt.parent.mkdir(parents=True, exist_ok=True)
    try:
        with receipt.open('x') as output:
            output.write(json.dumps(payload, ensure_ascii=False, indent=2) + '\n')
            output.flush()
            os.fsync(output.fileno())
        sync_directory(receipt.parent)
    except FileExistsError:
        pass
    return {**payload, 'receipt': str(receipt)}


def _prep_brief_missing(record):
    core_gaps = (record.get('preparation') or {}).get('core_gaps') or []
    return any(isinstance(g, str) and g.endswith('/cowork/brief.research.json: missing producer brief') for g in core_gaps)


def _existing_supplement_noop(state_root, key, date, kind):
    noop = Path(state_root) / 'noops' / (key + '.json')
    if noop.is_symlink() or not noop.is_file():
        return None
    try:
        saved = json.loads(noop.read_bytes())
    except (OSError, ValueError):
        return None
    if isinstance(saved, dict) and saved.get('status') == 'NO_NEW_FILES' \
            and saved.get('date') == date and saved.get('slot') == kind \
            and saved.get('feed_number') == 'supplement':
        return {**saved, 'receipt': str(noop)}
    return None


def execute_supplement(now, state_root, prepare, upload, first_result, *, source_route=None, started=None):
    """Run one same-process research supplement after a DONE pack 1 missing research."""
    started = time.monotonic() if started is None else started
    record = first_result.get('previous', first_result) if first_result.get('status') == 'ALREADY_DONE' else first_result
    verify_upload_receipt(record['preparation'], record['upload'])
    date, kind = record['date'], record['slot']
    episode = record['upload']['episode']
    previous_manifest = record['upload']['final_manifest_path']
    key = f'{date}-{kind}-supplement'
    identity = {'date': date, 'slot': kind, 'feed_number': 'supplement',
                'first_pack_numbers_ready': pack_numbers_ready(record)}
    if source_route is not None:
        identity['source_route'] = source_route
    state_file = Path(state_root) / (key + '.json')
    if not os.path.lexists(state_file):
        existing_noop = _existing_supplement_noop(state_root, key, date, kind)
        if existing_noop is not None:
            return existing_noop
    local = now.astimezone(TAIPEI)
    hour, minute = (17, 10) if kind == 'wed' else (16, 30)
    cutoff = local.replace(hour=hour, minute=minute, second=0, microsecond=0)
    deadline = started + (cutoff - local).total_seconds()
    retries, interval = 6, 10
    result = None
    for attempt in range(retries + 1):
        result = execute_once(
            state_root, key, identity,
            lambda: prepare(date, kind, feed_number=1, previous_manifest=previous_manifest,
                            expected_episode=episode, supplement=True),
            upload, deadline=deadline,
        )
        if result['status'] != 'BUSY':
            break
        if not state_file.is_symlink() and state_file.is_file():
            try:
                previous = json.loads(state_file.read_bytes())
            except (OSError, ValueError):
                previous = None
            if isinstance(previous, dict) and previous.get('status') == 'DONE':
                return {'status': 'ALREADY_DONE', **identity, 'previous': previous}
        existing_noop = _existing_supplement_noop(state_root, key, date, kind)
        if existing_noop is not None:
            return existing_noop
        if attempt == retries or time.monotonic() + interval >= deadline:
            return {'status': 'STOPPED', **identity, 'stage': 'lock', 'reason': 'DRIVE_WRITER_BUSY',
                    'episode': episode, 'external_mutations': 0}
        time.sleep(interval)
        if time.monotonic() >= deadline:
            return {'status': 'STOPPED', **identity, 'stage': 'lock', 'reason': 'DRIVE_WRITER_BUSY',
                    'episode': episode, 'external_mutations': 0}
    if result.get('status') == 'ALREADY_PUBLISHED':
        return _save_noop_receipt(state_root, key, {
            **result, 'episode': result.get('episode') or episode,
            'date_label': local.strftime('%Y-%m-%d(%a)'),
        })
    if result.get('status') == 'NO_NEW_FILES':
        payload = {**result, 'episode': result.get('episode') or episode,
                   'date_label': local.strftime('%Y-%m-%d(%a)'), 'external_mutations': 0}
        return _save_noop_receipt(state_root, key, payload)
    return result


@contextmanager
def writer_lock(root, key):
    """All keys share one writer before taking their persistent per-key lock."""
    with (root / 'drive-writer.lock').open('a+b') as global_lock:
        try:
            fcntl.flock(global_lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            yield False
            return
        with (root / (key + '.lock')).open('a+b') as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                yield False
                return
            yield True


def sync_directory(root):
    directory = os.open(root, os.O_RDONLY)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)


def save_intent(state_file, value):
    gaps = (value.get('preparation') or {}).get('method_plan', {}).get('method_gaps')
    if gaps is not None:
        value['method_gaps'] = gaps
    with tempfile.NamedTemporaryFile(mode='w', dir=state_file.parent, prefix=state_file.name + '.',
                                     suffix='.tmp', delete=False) as output:
        output.write(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
        output.flush()
        os.fsync(output.fileno())
    os.replace(output.name, state_file)
    sync_directory(state_file.parent)
    return value


def create_prepare_claim(claim_file, value):
    """Publish a complete reservation atomically without replacing an old claim."""
    with tempfile.NamedTemporaryFile(mode='w', dir=claim_file.parent, prefix=claim_file.name + '.',
                                     suffix='.tmp', delete=False) as output:
        output.write(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
        output.flush()
        os.fsync(output.fileno())
    try:
        # Same-filesystem link is exclusive: readers see either no claim or the
        # complete fsynced accounting/charged record, never a partially written one.
        os.link(output.name, claim_file)
        sync_directory(claim_file.parent)
    finally:
        os.unlink(output.name)  # Scratch name only; the immutable claim stays.


def attach_feed_status(ready, history):
    """Freeze the local history before upload; the only packet remains last."""
    source = Path(ready['manifest'])
    raw = source.read_bytes()
    if source.is_symlink() or hashlib.sha256(raw).hexdigest() != ready['manifest_sha256']:
        raise ValueError('MANIFEST_CHANGED_BEFORE_FEED_STATUS')
    manifest = json.loads(raw)
    frozen = source.parent/'feed-status-upload.json'
    frozen.parent.mkdir(parents=True, exist_ok=True)
    status_snapshot = json.loads(history.path.read_bytes())
    feed_status.FeedStatus.validate(status_snapshot)
    with frozen.open('xb') as output:
        output.write((json.dumps(feed_status.redact_history(status_snapshot), ensure_ascii=False, indent=2)+'\n').encode())
    raw = frozen.read_bytes()
    row = {'source':'generated feed status', 'local_path':str(frozen.resolve()), 'folder_id':INBOX_FOLDER,
           'file_name':'feed-status.json', 'mime_type':'application/json', 'bytes':len(raw),
           'sha256':hashlib.sha256(raw).hexdigest(), 'operation':'update_or_create_unique',
           'file_id':None, 'publish_last':False}
    manifest['files'].insert(max(0, len(manifest['files'])-1), row)
    target = source.parent/'status-upload-manifest.json'
    raw = (json.dumps(manifest, ensure_ascii=False, indent=2)+'\n').encode()
    with target.open('xb') as output: output.write(raw)
    return {**ready, 'manifest':str(target), 'manifest_sha256':hashlib.sha256(raw).hexdigest()}


def safe_alert_name(name):
    return isinstance(name, str) and re.fullmatch(r'[\w ()+.,@【】（）-]{1,240}\.[A-Za-z0-9]{1,10}', name)


def unsent_names(ready, delivered, reason, mainline, missing=None, *, supplement=False, date=None):
    """Freeze only basenames from pinned local inputs. Never forward paths or API error text."""
    names, hidden = [], 0
    def add(name):
        nonlocal hidden
        if safe_alert_name(name):
            names.append(name)
        else:
            hidden += 1
    try:
        if delivered.get('api_manifest_path'):
            manifest = pinned_json(delivered['api_manifest_path'], delivered['api_manifest_sha256'], 'API_MANIFEST')
        else:
            manifest = pinned_json(ready['manifest'], ready['manifest_sha256'], 'MANIFEST')
        reused = set()
        if delivered.get('receipt_sha256'):
            receipt = pinned_json(delivered['receipt'], delivered['receipt_sha256'], 'API_RECEIPT')
            reused = {row['relative_path'] for row in receipt.get('files', []) if row.get('operation') == 'REUSED'}
        for row in manifest['files']:
            if supplement and row.get('publish_last'):
                continue
            if row.get('relative_path') not in reused:
                add(row.get('file_name') or Path(row['relative_path']).name)
        for row in manifest.get('method_candidates', []):
            add(row.get('file_name'))
        if manifest.get('card_materials'):
            for row in card_material_rows(manifest)[0]:
                add(row.get('file_name'))
    except (ValueError, OSError, KeyError, TypeError, AttributeError):
        pass  # Preparation may have failed before a manifest existed.
    if not names:
        if isinstance(missing, str):
            add(Path(missing).name)
        pointer = ready.get('pointer') or {}
        for detail in (reason, pointer.get('failure_reason'), pointer.get('source_gap')):
            match = re.search(r'SOURCE_(?:REQUIRED_MISSING|CHANGED_DURING_READ): ([^\r\n]+)$', str(detail))
            if match:
                add(Path(match[1]).name)
        if supplement:
            if not (isinstance(date, str) and date >= NO_BRIEF_UPLOAD_FROM):
                add('brief.research.json')
        elif not mainline:
            add('session-packet.json')
        elif not names:
            add(formal_reader.MAINLINE_ISSUANCE)
    return list(dict.fromkeys(names)), hidden


def run_preparation(identity, prepare, upload, save, history=None):
    ready = None
    stage = 'prepare'
    mainline = identity.get('feed_number') == 'mainline'
    supplement = identity.get('feed_number') == 'supplement'
    retry = slot_retry.get()

    def stopped(reason, delivered=None, *, exhausted=False, missing=None, **extra):
        state = {'status': 'STOPPED', **identity, 'stage': stage, 'reason': reason, 'preparation': ready, **extra}
        if delivered is not None:
            state['upload'] = delivered
        if retry and exhausted:
            state['retry_exhausted'] = True
            names, hidden = unsent_names(ready or {}, delivered or {}, reason, mainline, missing, supplement=supplement, date=identity.get('date'))
            state['unsent_files'] = names
            if hidden:
                state['hidden_file_count'] = hidden
            if not (ready or {}).get('episode'):
                state['episode'] = retry.episode or mainline_stop_episode(identity['date'], identity['slot'])
        return save(state)

    try:
        # Only these two read-only phases may retry on an exception.
        while True:
            try:
                if retry:
                    retry.timeout(5700)
                if stage == 'prepare':
                    ready = history.run(stage, prepare) if history else prepare()
                    if retry:
                        if retry.episode and ready.get('episode') and ready['episode'] != retry.episode:
                            raise ValueError('PINNED_EPISODE_CHANGED')
                        retry.episode = retry.episode or ready.get('episode')
                    if is_already_published(ready) and identity.get('feed_number') in (2, 'supplement') \
                            and identity.get('fallback_first') is not True:
                        print(f'{ready.get("episode") or "unknown"} {identity.get("date")}-{identity.get("slot")}: {ALREADY_PUBLISHED_MSG}',
                              file=sys.stderr, flush=True)
                        return {'status': 'ALREADY_PUBLISHED', **identity, 'episode': ready.get('episode'),
                                'reason': 'EPISODE_ALREADY_PUBLISHED', 'message': ALREADY_PUBLISHED_MSG,
                                'external_mutations': 0}
                    if supplement and ready.get('status') == 'NO_NEW_FILES':
                        return {'status': 'NO_NEW_FILES', **identity, 'episode': ready.get('episode'),
                                'reason': ready.get('reason', 'NO_NEW_FILES'),
                                **({'brief_missing': True} if ready.get('brief_missing') is True else {}),
                                'external_mutations': 0}
                    if ready.get('status') not in {'READY', 'READY_PARTIAL'}:
                        reason = ready.get('reason', 'preparation did not return a ready packet')
                        if retry and ' Taipei cutoff;' in reason:
                            return stopped(reason, exhausted=True)
                        # wait-drive-session can retain a previous source gap
                        # as the reason even when the collector timed out.
                        if retry and (ready.get('pointer') or {}).get('late_first_allowed') is False:
                            return stopped(reason)
                        if retry and temporary_read(reason, stage):
                            if retry.wait():
                                continue
                            return stopped(reason, exhausted=True)
                        return stopped(reason)
                    if mainline:
                        break
                    stage = 'method_preflight'
                ready = (history.run(stage, lambda: preflight_upload(ready), missing=ready.get('gaps', []))
                         if history else preflight_upload(ready))
                break
            except Exception as error:
                if not retry or not temporary_read(error, stage) or not retry.wait():
                    raise

        # Preserve one status snapshot and one frozen packet across proven no-write attempts.
        if retry and 'manifest' in ready:
            manifest = pinned_json(ready['manifest'], ready['manifest_sha256'], 'MANIFEST')
            retry.reserve_files(len(manifest['files']) + (0 if mainline else 1))  # feed status
        if supplement and identity.get('slot') == 'fri' and 'manifest' in ready:
            manifest = pinned_json(ready['manifest'], ready['manifest_sha256'], 'MANIFEST')
            has_status = any(status_projection(r) for r in manifest['files'])
            file_count = len(manifest['files']) + (1 if history and not identity.get('replay') and not has_status else 0)
            guard_1708 = datetime.datetime.fromisoformat(identity['date'] + 'T17:08:00').replace(tzinfo=TAIPEI)
            if datetime.datetime.now(TAIPEI) + datetime.timedelta(seconds=FRIDAY_SUPPLEMENT_SECONDS_PER_FILE * file_count) > guard_1708:
                return stopped('SUPPLEMENT_DEFERRED_TO_SECOND_FEED', external_mutations=0)
        stage = 'upload'
        def start_upload():
            nonlocal ready
            if history and 'manifest' in ready and not identity.get('replay') and not mainline \
                    and not (retry and retry.previous_upload):
                ready = attach_feed_status(ready, history)
            if retry:
                retry.check_writer()
            save({'status': 'UPLOAD_INTENT_UNKNOWN', **identity, 'stage': stage, 'preparation': ready})
            return upload(ready)

        local_stop = {'status': 'STOPPED', 'reason': 'FEED_RETRY_DEADLINE', 'external_mutations': 0}
        def deliver():
            try:
                return start_upload()
            except RetryWindowClosed:
                # The last check, just before spawning the child, can still
                # refuse the local plan. Record a known non-write in history.
                return local_stop

        while True:
            if retry:
                retry.check_writer()
            began = time.monotonic()
            delivered = (history.run(stage, deliver, missing=ready.get('gaps', []), unknown_write=True)
                         if history else deliver())
            if retry and delivered is local_stop:
                raise RetryWindowClosed('FEED_RETRY_DEADLINE')
            if not retry or not temporary_no_upload(delivered):
                break
            # A crash while sleeping must leave the proved non-write available
            # to the existing late-first rule, never an ambiguous write intent.
            save({'status': 'RETRYABLE', **identity, 'stage': stage, 'reason': delivered['reason'],
                  'preparation': ready, 'upload': delivered})
            retry.previous_upload = delivered
            retry.reserve = max(retry.reserve, time.monotonic() - began)
            if not retry.wait(upload=True):
                return stopped(delivered['reason'], delivered, exhausted=True)
        if retryable_no_upload(delivered):
            return save({'status': 'RETRYABLE', **identity, 'stage': stage, 'reason': delivered['reason'],
                         'preparation': ready, 'upload': delivered})
        if delivered.get('status') != 'DONE' or delivered.get('episode') != ready.get('episode'):
            return stopped('upload did not prove same-episode DONE; inspect external readback', delivered)
        return save({'status': 'DONE', **identity, 'preparation': ready, 'upload': delivered})
    except RetryWindowClosed:
        if retry.previous_upload:
            return stopped(retry.previous_upload['reason'], retry.previous_upload, exhausted=True)
        stage = 'prepare' if mainline else 'method_preflight'
        return stopped('FEED_RETRY_DEADLINE', exhausted=True, external_mutations=0)
    except Exception as error:
        detail = getattr(error, 'google_reason', None)
        return stopped(feed_status.redact(f'{type(error).__name__}: {error}'),
                       exhausted=stage != 'upload' and temporary_read(error, stage), missing=getattr(error, 'filename', None),
                       **({'google_reason': detail} if detail else {}))


def execute_once(state_root, key, identity, prepare, upload, *, deadline=None):
    """One persistent intent per natural slot or approved replay, including unknown outcomes."""
    root = Path(state_root)
    root.mkdir(parents=True, exist_ok=True)
    state_file = root / (key + '.json')
    with writer_lock(root, key) as acquired:
        if not acquired:
            return {'status': 'BUSY', **identity}
        if state_file.exists():
            previous = json.loads(state_file.read_text())
            return {'status': {'DONE': 'ALREADY_DONE', 'RETRYABLE': 'RETRYABLE'}.get(previous.get('status'), 'ALREADY_STOPPED'),
                    **identity, 'previous': previous}

        history = feed_status.FeedStatus(root, date=identity.get('date') or datetime.datetime.now(TAIPEI).date().isoformat(),
                                        slot=identity.get('slot'), episode=identity.get('episode'))
        token = slot_retry.set(SlotRetry(deadline) if deadline is not None else None)
        try:
            return run_preparation(identity, prepare, upload, lambda value: save_intent(state_file, value), history)
        finally:
            slot_retry.reset(token)


def failure_notice_plan(key, state):
    match = re.fullmatch(r'([0-9]{4}-[0-9]{2}-[0-9]{2})-(wed|fri)(?:-(1|2|supplement))?', key)
    if not match:
        raise ValueError('FAILURE_NOTICE_SLOT_INVALID')
    date, slot, window = match.groups()
    local_date = datetime.date.fromisoformat(date)
    if local_date.isoformat() != date or local_date.weekday() != {'wed': 2, 'fri': 4}[slot]:
        raise ValueError('FAILURE_NOTICE_SLOT_INVALID')
    if window == 'supplement':
        scheduled = '15:35'
        number = 'supplement'
        if state.get('date') != date or state.get('slot') != slot or state.get('feed_number') != 'supplement':
            raise ValueError('FAILURE_NOTICE_SLOT_INVALID')
    else:
        scheduled = '18:40' if window == '2' else '15:35'
        number = 1 if state.get('fallback_first') is True else int(window or 1)
        if bool(window) != (slot == 'fri') or state.get('date') != date or state.get('slot') != slot or state.get('feed_number', 1) != number:
            raise ValueError('FAILURE_NOTICE_SLOT_INVALID')
    if state.get('status') not in {'STOPPED', 'RETRYABLE', 'UPLOAD_INTENT_UNKNOWN'}:
        return None
    preparation = state.get('preparation') or {}
    episode = preparation.get('episode')
    if not isinstance(episode, str) or not re.fullmatch(r'ep[1-9][0-9]*', episode):
        episode = None
    stage = state.get('stage')
    if stage == 'upload':
        upload = state.get('upload', {})
        clear = retryable_no_upload(upload)
        outcome = 'PROVED_NONE' if clear else 'UNKNOWN'
        reason = ('DRIVE_API_NOT_WRITTEN' if api_not_written(upload) else 'USAGE_LIMIT_BEFORE_UPLOAD') if clear \
            else 'UPLOAD_RESULT_UNKNOWN_READBACK_REQUIRED'
    elif stage in {'prepare', 'method_preflight'} and 'upload' not in state:
        outcome = 'NOT_STARTED'
        witness = preparation.get('pointer') or {}
        detail = witness.get('failure_reason') if witness.get('episode') == episode else None
        reason = ('METHOD_PREFLIGHT_STOPPED' if stage == 'method_preflight' else 'PREPARATION_STOPPED')
        if state.get('reason') == 'FEED_RETRY_DEADLINE' and state.get('retry_exhausted') is True:
            reason = 'FEED_RETRY_DEADLINE'
        if stage == 'method_preflight':
            raw_reason = state.get('reason') or ''
            code = raw_reason.partition(': ')[2] if ': ' in raw_reason else raw_reason
            if re.fullmatch(r'(?:METHOD_[A-Z_]+|MANIFEST_CHANGED_BEFORE_METHOD_CHECK|SECOND_FEED_[A-Z_]+|SUPPLEMENT_[A-Z_]+|BOUNDED_RPC_METADATA_DEADLINE|RPC_ERROR_CODE_[45]\d{2})', code):
                reason = code
        if isinstance(detail, str) and re.fullmatch(r'[A-Z][A-Z0-9_]{3,95}(?:: [^/\r\n][^\r\n]{0,399})?', detail):
            reason = feed_status.redact(detail)
    else:
        return None
    return {'schema': 'drive-feed-failure/v1', 'key': key, 'episode': episode, 'air_date': date,
            'slot': slot, 'scheduled_taipei': scheduled, 'feed_number': number, 'stage': stage,
            'status': state['status'], 'reason': reason, 'feed_write_outcome': outcome,
            'feed_readback_required': outcome == 'UNKNOWN'}


FAILURE_NOTICE_UPLOAD_TIMEOUT = 120


def publish_failure_notice(state_root, key, *, reader=None):
    """At most one create for this slot via Drive API; reconcile by metadata and exact raw bytes."""
    if not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}-(?:wed(?:-supplement)?|fri-(?:[12]|supplement))', key):
        raise ValueError('FAILURE_NOTICE_SLOT_INVALID')
    root = Path(state_root)
    with writer_lock(root, key) as acquired:
        if not acquired:
            return {'status': 'FAILURE_NOTICE_BUSY', 'key': key}
        state_path = root / (key + '.json')
        if not state_path.is_file() or state_path.is_symlink():
            raise ValueError('FAILURE_NOTICE_STATE_MISSING')
        plan = failure_notice_plan(key, json.loads(state_path.read_bytes()))
        if plan is None:
            return None
        work = root / 'failure-notices' / key
        attempt = work / 'drive-api-1'
        plan_path, claim, confirmed = (work / name for name in ('plan.json', 'dispatch.json', 'readback.json'))
        if any(p.is_symlink() for p in (root, work.parent, work, attempt, plan_path, claim, confirmed)):
            raise ValueError('FAILURE_NOTICE_UNSAFE_PATH')
        work.mkdir(parents=True, exist_ok=True, mode=0o700)
        if not plan_path.exists():
            create_prepare_claim(plan_path, plan)
        raw = plan_path.read_bytes()
        if json.loads(raw) != plan:
            return {'status': 'FAILURE_NOTICE_PLAN_CONFLICT', 'key': key}
        if not plan['episode']:
            return {'status': 'FAILURE_NOTICE_LOCAL_ONLY_EPISODE_UNVERIFIED', 'key': key}
        name = f"FEED-FAILURE-{plan['episode'].upper()}-{key}.json"
        binding = {'key': key, 'file_name': name, 'sha256': hashlib.sha256(raw).hexdigest()}
        if confirmed.exists():
            saved = json.loads(confirmed.read_bytes())
            if any(saved.get(k) != v for k, v in binding.items()):
                raise ValueError('FAILURE_NOTICE_READBACK_PIN_MISMATCH')
            return {**saved, 'status': 'FAILURE_NOTICE_ALREADY_CONFIRMED'}
        if claim.exists():
            if json.loads(claim.read_bytes()) != {**binding, 'status': 'REQUESTED_UNCONFIRMED'}:
                raise ValueError('FAILURE_NOTICE_INTENT_PIN_MISMATCH')
            drive = None
            try:
                drive = (reader or feed_reader)()
                listing = drive.listing(INBOX_FOLDER)
                if listing.get('completeness') not in {'declared_complete', 'below_top_k_no_flags'} \
                        or listing.get('next_page_token'):
                    raise ValueError('FAILURE_NOTICE_LISTING_INCOMPLETE')
                rows = [r for r in listing['files']
                        if r.get('name', r.get('title')) == name]
                if len(rows) > 1:
                    raise ValueError('FAILURE_NOTICE_DUPLICATE_NAME')
                if not rows:
                    return {**binding, 'status': 'FAILURE_NOTICE_UNKNOWN_DO_NOT_RESEND'}
                ident = rows[0]['id']
                if not isinstance(ident, str) or not re.fullmatch(r'[A-Za-z0-9_-]+', ident):
                    raise ValueError('FAILURE_NOTICE_DRIVE_ID_INVALID')
                meta = drive.metadata(ident)
                if meta.get('id') != ident or meta.get('parent_ids') != [INBOX_FOLDER] \
                        or meta.get('name', meta.get('title')) != name or meta.get('mime_type') != 'application/json' \
                        or meta.get('trashed') or drive.raw(meta) != raw:
                    raise ValueError('FAILURE_NOTICE_READBACK_CONFLICT')
                result = {**binding, 'status': 'FAILURE_NOTICE_CONFIRMED', 'drive_id': ident, 'transport': API_TRANSPORT}
                create_prepare_claim(confirmed, result)
                return result
            except (OSError, ValueError, TypeError, AttributeError, RuntimeError, KeyError, subprocess.SubprocessError) as error:
                # Never expose raw exception messages that could hold auth/provider payloads.
                return {**binding, 'status': 'FAILURE_NOTICE_UNKNOWN_DO_NOT_RESEND', 'error_type': type(error).__name__}
            finally:
                if drive is not None:
                    try:
                        drive.close()
                    except (OSError, subprocess.SubprocessError):
                        pass

        create_prepare_claim(claim, {**binding, 'status': 'REQUESTED_UNCONFIRMED'})
        attempt.mkdir(mode=0o700, exist_ok=False)
        manifest_path = attempt / 'upload-manifest.json'
        upload_receipt = attempt / 'upload-receipt.json'
        log_path = attempt / 'uploader.log'
        write_new(manifest_path, (json.dumps({
            'allowed_root': INBOX_FOLDER,
            'receipt': str(upload_receipt),
            'files': [{
                'relative_path': name,
                'local_path': str(plan_path.resolve()),
                'bytes': len(raw),
                'sha256': binding['sha256'],
                'mime': 'application/json',
                'operation': 'create_or_reuse_exact',
                'publish_last': False,
            }],
        }, ensure_ascii=False, indent=2) + '\n').encode())
        command = [sys.executable, '-I', str(UPLOADER), 'upload',
                   '--manifest', str(manifest_path), '--receipt', str(upload_receipt),
                   '--timeout', '10' if DRIVE_API_BASE is not None else '30',
                   '--read-retries', '1',
                   '--backoff', '0' if DRIVE_API_BASE is not None else '1']
        if DRIVE_API_BASE is not None:
            command += ['--api-base', DRIVE_API_BASE]
        try:
            done = subprocess.run(command, capture_output=True, text=True, timeout=FAILURE_NOTICE_UPLOAD_TIMEOUT)
            code, output = done.returncode, done.stdout + done.stderr
        except subprocess.TimeoutExpired as error:
            code, output = None, f'{error.stdout or ""}{error.stderr or ""}\nUPLOADER_TIMEOUT'
        except (OSError, subprocess.SubprocessError) as error:
            code, output = None, f'UPLOADER_RUN_ERROR {type(error).__name__}\n'
        log_path.write_text(feed_status.redact(output if isinstance(output, str) else str(output)))
        value = None
        if upload_receipt.is_file() and not upload_receipt.is_symlink():
            try:
                loaded = json.loads(upload_receipt.read_bytes())
                if isinstance(loaded, dict):
                    value = loaded
            except (OSError, ValueError):
                value = None
        error = value.get('error') if isinstance(value, dict) and isinstance(value.get('error'), str) else None
        if code == 0 and isinstance(value, dict) and value.get('status') == 'DONE':
            files = value.get('files')
            row = files[0] if isinstance(files, list) and len(files) == 1 and isinstance(files[0], dict) else None
            ident = row.get('file_id') if row else None
            if row is not None and row.get('relative_path') == name and row.get('name') == name \
                    and row.get('root') == INBOX_FOLDER and row.get('parent_id') == INBOX_FOLDER \
                    and row.get('mime_type') == 'application/json' and row.get('bytes') == len(raw) \
                    and row.get('sha256') == binding['sha256'] and row.get('readback_sha256') == binding['sha256'] \
                    and row.get('requested_operation') == 'create_or_reuse_exact' \
                    and row.get('operation') in {'CREATED', 'REUSED'} \
                    and isinstance(ident, str) and re.fullmatch(r'[A-Za-z0-9_-]+', ident):
                result = {**binding, 'status': 'FAILURE_NOTICE_CONFIRMED', 'drive_id': ident,
                          'operation': row['operation'], 'transport': API_TRANSPORT,
                          'upload_receipt': str(upload_receipt)}
                create_prepare_claim(confirmed, result)
                return result
        if code == 2 and isinstance(value, dict) and value.get('status') == 'STOPPED' \
                and value.get('write_state') == 'NOT_WRITTEN' \
                and value.get('created') == [] and value.get('unknown_write') is None:
            return {**binding, 'status': 'FAILURE_NOTICE_NOT_WRITTEN', 'transport': API_TRANSPORT,
                    'api_exit_code': code, 'write_state': 'NOT_WRITTEN', 'error': error,
                    'upload_receipt': str(upload_receipt)}
        return {**binding, 'status': 'FAILURE_NOTICE_UNKNOWN_DO_NOT_RESEND', 'transport': API_TRANSPORT,
                'api_exit_code': code,
                'write_state': value.get('write_state') if isinstance(value, dict) else None,
                'error': error, 'upload_receipt': str(upload_receipt)}


def pinned_bytes(binding, limit=4 * 1024 * 1024):
    path = Path(binding['path'])
    if not path.is_absolute() or any(p.is_symlink() for p in (path, *path.parents)) or not path.is_file():
        raise ValueError('RESUME_EVIDENCE_PATH_UNSAFE')
    with path.open('rb') as source:
        raw = source.read(limit + 1)
    if len(raw) > limit or hashlib.sha256(raw).hexdigest() != binding['sha256']:
        raise ValueError('RESUME_EVIDENCE_PIN_MISMATCH')
    return raw


RESUME_SNAPSHOT_LIMIT = 480 * 1024 * 1024  # a 352 MiB transport snapshot as base64 JSON (JP-40)


def pinned_snapshot(binding):
    """The resume snapshot only: same path and SHA pins as pinned_bytes(), but going over its
    limit stops with SOURCE_CAPACITY_EXCEEDED and the actual MiB. Every other resume
    evidence keeps pinned_bytes() with its own limit and code."""
    path = Path(binding['path'])
    if not path.is_absolute() or any(p.is_symlink() for p in (path, *path.parents)) or not path.is_file():
        raise ValueError('RESUME_EVIDENCE_PATH_UNSAFE')
    with path.open('rb') as source:
        size = os.fstat(source.fileno()).st_size
        raw = source.read(RESUME_SNAPSHOT_LIMIT + 1)
    if len(raw) > RESUME_SNAPSHOT_LIMIT:
        actual = -(-max(size, len(raw)) * 10 // 1048576) / 10  # rounded up to 0.1 MiB
        raise ValueError(f'SOURCE_CAPACITY_EXCEEDED: resume snapshot ({actual:.1f}/{RESUME_SNAPSHOT_LIMIT / 1048576:.1f} MiB)')
    if hashlib.sha256(raw).hexdigest() != binding['sha256']:
        raise ValueError('RESUME_EVIDENCE_PIN_MISMATCH')
    return raw


def validate_prepare_resume(now, key, previous, original, request):
    match = re.fullmatch(r'(\d{4}-\d{2}-\d{2})-(wed|fri-1)', key)
    if not match or not isinstance(request, dict) or request.get('schema') != 'drive-prepare-resume/v1' or request.get('key') != key:
        raise ValueError('RESUME_KEY_INVALID')
    date, slot = match[1], match[2].split('-')[0]
    if now.tzinfo is None or now.utcoffset() is None or now.astimezone(TAIPEI).date().isoformat() != date \
            or slot_for(now) != (date, slot) or no_slot_receipt(now) is not None:
        raise ValueError('RESUME_SAME_OPEN_MARKET_DAY_REQUIRED')
    episode = request.get('episode')
    if not re.fullmatch(r'ep[1-9][0-9]*', str(episode)) or not isinstance(request.get('reason'), str) or not request['reason'].strip():
        raise ValueError('RESUME_EPISODE_OR_REASON_REQUIRED')
    if hashlib.sha256(original).hexdigest() != request.get('original_state_sha256'):
        raise ValueError('RESUME_ORIGINAL_STATE_PIN_MISMATCH')
    if hashlib.sha256(Path(__file__).read_bytes()).hexdigest() != request.get('runtime_sha256'):
        raise ValueError('RESUME_RUNTIME_PIN_MISMATCH')
    preparation = previous.get('preparation') or {}
    pointer = preparation.get('pointer') or {}
    if previous.get('status') != 'STOPPED' or previous.get('stage') != 'prepare' \
            or previous.get('date') != date or previous.get('slot') != slot \
            or previous.get('reason') != 'READINESS_ERROR_STOP_SEE_LOG' \
            or preparation.get('status') != 'STOPPED' or preparation.get('reason') != 'READINESS_ERROR_STOP_SEE_LOG' \
            or pointer.get('status') != 'STOPPED' \
            or pointer.get('reason') != 'READINESS_ERROR_STOP_SEE_LOG' \
            or pointer.get('air_date') != date or pointer.get('slot') != slot \
            or type(pointer.get('feed_number')) is not int or pointer['feed_number'] != 1 \
            or (slot == 'fri' and (type(previous.get('feed_number')) is not int or previous['feed_number'] != 1)) \
            or pointer.get('episode') not in (None, episode) or 'upload' in previous or 'resume' in previous \
            or any(type(pointer.get(k)) is not int or pointer[k] != 0 for k in ('models', 'external_mutations')):
        raise ValueError('RESUME_PROVEN_PREPARE_STOP_REQUIRED')
    old_run = Path(pointer['run'])
    witness = json.loads(pinned_bytes(request['stop_witness']))
    log = pinned_bytes(request['stop_log']).decode()
    if Path(request['stop_witness']['path']).parent != old_run or Path(request['stop_log']['path']).parent != old_run \
            or witness.get('stage') != 'plan' or witness.get('closedObserved') is not True \
            or type(witness.get('exitCode')) is not int or witness['exitCode'] != 1 \
            or witness.get('isolated_output') != request['stop_log']['path'] \
            or log.rstrip().splitlines()[-1:] != [f'ValueError: SOURCE_REQUIRED_MISSING: {episode}/cowork/brief.research.json']:
        raise ValueError('RESUME_MISSING_BRIEF_STOP_WITNESS_REQUIRED')
    snapshot = json.loads(pinned_snapshot(request['snapshot']))
    captured = datetime.datetime.fromisoformat(snapshot['at_utc'].replace('Z', '+00:00'))
    if captured.tzinfo is None or captured.astimezone(TAIPEI).date().isoformat() != date or captured > now \
            or snapshot.get('episode') != episode or snapshot.get('registry_entry', {}).get('air_date') != date \
            or snapshot['registry_entry'].get('slot_type') != slot:
        raise ValueError('RESUME_SOURCE_IDENTITY_MISMATCH')
    briefs = [row for row in snapshot['files'] if row.get('path') == f'{episode}/cowork/brief.research.json']
    if len(briefs) != 1 or briefs[0]['sha256'] != request['brief_sha256']:
        raise ValueError('RESUME_BRIEF_PIN_MISMATCH')
    raw = base64.b64decode(briefs[0]['base64'], validate=True)
    if len(raw) != briefs[0]['bytes'] or hashlib.sha256(raw).hexdigest() != request['brief_sha256']:
        raise ValueError('RESUME_BRIEF_PIN_MISMATCH')
    brief = json.loads(raw)
    checker = json.loads(pinned_bytes(request['checker']))
    checked = datetime.datetime.fromisoformat(checker['checked_at'].replace('Z', '+00:00'))
    expected = f'COWORK_BRIEF_PASS {episode} phase=research inputs={len(brief["required_inputs"])} path={episode}/cowork/brief.research.json'
    if checker.get('schema') != 'drive-prepare-check/v1' or checker.get('episode') != episode \
            or checker.get('air_date') != date or checker.get('brief_sha256') != request['brief_sha256'] \
            or checker.get('snapshot_sha256') != request['snapshot']['sha256'] \
            or type(checker.get('exit_code')) is not int or checker['exit_code'] != 0 \
            or checker.get('stdout', '').strip() != expected or checked.tzinfo is None or not captured <= checked <= now:
        raise ValueError('RESUME_BOUND_CHECKER_PASS_REQUIRED')
    accounting = json.loads(pinned_bytes(request['accounting']))
    if accounting.get('schema') != 'drive-prepare-accounting/v1' or accounting.get('key') != key \
            or accounting.get('original_state_sha256') != request['original_state_sha256'] \
            or any(not isinstance(accounting.get(k), str) or not accounting[k].strip() for k in ('source_id', 'owner')) \
            or not pinned_bytes(accounting['authority']):
        raise ValueError('RESUME_SOURCE_ACCOUNTING_REQUIRED')
    used, limits, reserve = (accounting[k] for k in ('used', 'limits', 'reserve'))
    counters = {'service_starts', 'prepare_resumes', 'models', 'external_mutations'}
    if not all(isinstance(v, dict) for v in (used, limits, reserve)) or not counters <= used.keys() \
            or used.keys() != limits.keys() or used.keys() != reserve.keys() \
            or any(type(v[k]) is not int or v[k] < 0 for v in (used, limits, reserve) for k in used) \
            or any(used[k] + reserve[k] > limits[k] for k in used) \
            or reserve['prepare_resumes'] != 1 \
            or reserve['service_starts'] != 0 or not 1 <= reserve['models'] <= 3:
        raise ValueError('RESUME_REMAINING_BUDGET_UNPROVEN_OR_EXHAUSTED')
    return accounting, snapshot, brief


def resume_prepare(now, state_root, run_root, key, request_path, request_sha, upload):
    """Owner-pinned one-shot continuation; never clears a STOP marker or resets a key.

    The accounting/checker envelopes are operator evidence, like readback recovery;
    local SHA validation does not authenticate an external approval or formal run.
    """
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}-(?:wed|fri-1)', key):
        return {'status': 'STOPPED', 'reason': 'RESUME_KEY_INVALID', 'key': key}
    root, runs = Path(state_root).absolute(), Path(run_root).absolute()
    state_file = root / (key + '.json')
    for path in (root, runs, state_file, root / 'drive-writer.lock', root / (key + '.lock')):
        if any(p.is_symlink() for p in (path, *path.parents)):
            return {'status': 'STOPPED', 'reason': 'RESUME_STATE_PATH_UNSAFE', 'key': key}
    if not state_file.is_file():
        return {'status': 'STOPPED', 'reason': 'RESUME_EXISTING_INTENT_REQUIRED', 'key': key}
    with writer_lock(root, key) as acquired:
        if not acquired:
            return {'status': 'BUSY', 'key': key}
        original = state_file.read_bytes()
        try:
            previous = json.loads(original)
            if previous.get('status') == 'DONE':
                return {'status': 'ALREADY_DONE', 'previous': previous}
            # A late Friday fallback may already have claimed or delivered feed 1
            # under its scheduled second-slot key. Never race it by reviving slot 1.
            if key.endswith('-fri-1') and any(p.exists() or p.is_symlink() for p in
                    (root / (key[:-1] + '2.json'), root / (key[:-2] + '.json'))):
                raise ValueError('RESUME_FRIDAY_SIBLING_INTENT_REQUIRES_READBACK')
            request_raw = pinned_bytes({'path': str(request_path), 'sha256': request_sha})
            request = json.loads(request_raw)
            accounting, snapshot, brief = validate_prepare_resume(now, key, previous, original, request)
            retained = root / (key + '.before-prepare-resume.json')
            request_copy = root / (key + '.prepare-resume-request.json')
            claim = root / (key + '.prepare-resume-claim.json')
            run = runs / key / 'prepare-resume-1'
            if any(p.is_symlink() for p in (run, *run.parents)):
                raise ValueError('RESUME_RUN_PATH_UNSAFE')
            if any(path.exists() or path.is_symlink() for path in (retained, request_copy, claim, run)):
                raise ValueError('RESUME_ALREADY_CLAIMED_REQUIRES_READBACK')
        except (ValueError, KeyError, OSError, TypeError, AttributeError, IndexError) as error:
            result = {'status': 'STOPPED', 'mode': 'PREPARE_RESUME_REJECTED', 'key': key,
                'reason': str(error), 'original_state_sha256': hashlib.sha256(original).hexdigest(),
                'request_sha256': request_sha, 'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
                'new_models': 0, 'new_external_mutations': 0}
            number = 1
            while (root / f'{key}.prepare-resume-rejected-{number}.json').exists():
                number += 1
            audit = root / f'{key}.prepare-resume-rejected-{number}.json'
            with audit.open('x') as output:
                json.dump(result, output, ensure_ascii=False, indent=2)
                output.flush(); os.fsync(output.fileno())
            sync_directory(root)
            return {**result, 'audit': str(audit)}
        started = datetime.datetime.now(datetime.timezone.utc).isoformat()
        context = {'original_state': str(retained), 'request': str(request_copy), 'request_sha256': request_sha,
            'claim': str(claim),
            'original_state_sha256': request['original_state_sha256'], 'run': str(run),
            'original_run': (previous['preparation']['pointer']['run']), 'reason': request['reason'],
            'started_at': started, 'ended_at': None, 'admission': request, 'accounting': accounting,
            'charged': {k: accounting['used'][k] + accounting['reserve'][k] for k in accounting['used']}}
        # Every consumer, including Friday fallback, observes this durable claim
        # even if the process exits before archiving the STOP or updating state.
        create_prepare_claim(claim, context)
        for path, raw in ((retained, original), (request_copy, request_raw)):
            with path.open('xb') as output:
                output.write(raw); output.flush(); os.fsync(output.fileno())
        sync_directory(root)
        identity = {k: previous[k] for k in ('date', 'slot', 'feed_number') if k in previous}
        def save(value):
            if value['status'] in {'DONE', 'STOPPED'}:
                context['ended_at'] = datetime.datetime.now(datetime.timezone.utc).isoformat()
            return save_intent(state_file, {**value, 'resume': context})
        save({'status': 'PREPARE_RESUME_INTENT_UNKNOWN', **identity, 'stage': 'prepare'})

        def prepare():
            run.mkdir(parents=True, exist_ok=False)
            # Reuse the actual packet producer, with full core readiness required.
            command = [NODE, str(ROOT / 'podcast/tools/prepare-drive-session.mjs'),
                '--snapshot', request['snapshot']['path'], '--out', str(run / 'packet'),
                '--data-as-of', brief.get('data_as_of') or previous['date'], '--method-root', str(ROOT / 'podcast')]
            result = subprocess.run(command, capture_output=True, text=True, timeout=30)
            (run / 'preparation.log').write_text(result.stdout + result.stderr)
            pinned_snapshot(request['snapshot'])
            if result.returncode != 0:
                raise ValueError('RESUME_PRODUCER_NOT_READY_SEE_LOG')
            manifest = run / 'packet/upload-manifest.json'
            raw = manifest.read_bytes()
            value = json.loads(raw)
            if value.get('episode') != request['episode'] or value.get('dryrun') is not False \
                    or value.get('ready') is not True or value.get('core_ready') is not True \
                    or value.get('bound_input_count', 0) < 1 or value.get('core_gaps') != []:
                raise ValueError('RESUME_FULL_CORE_READINESS_REQUIRED')
            return {'status': value['status'], 'episode': value['episode'], 'manifest': str(manifest),
                'manifest_sha256': hashlib.sha256(raw).hexdigest(), 'run': str(run),
                'formal_snapshot': request['snapshot']['path'], 'formal_snapshot_sha256': request['snapshot']['sha256'],
                'resume_max_model_attempts': accounting['reserve']['models']}

        def bounded_upload(ready):
            manifest = json.loads(Path(ready['manifest']).read_bytes())
            for row in [*manifest['files'], *manifest.get('method_candidates', [])]:
                raw = pinned_bytes({'path': row['local_path'], 'sha256': row['sha256']}, 32 * 1024 * 1024)
                if len(raw) != row['bytes']:
                    raise ValueError('RESUME_LOCAL_SOURCE_BYTES_MISMATCH')
            rows, folders, _ = card_material_rows(manifest)
            maximum = len(manifest['files']) + len(ready['method_plan']['methods']) + len(rows) + len(folders)
            if maximum > accounting['reserve']['external_mutations']:
                raise ValueError('RESUME_MUTATION_BUDGET_EXHAUSTED')
            context['maximum_external_mutations'] = maximum
            delivered = upload(ready)
            context['observed_model_attempts'] = len(delivered['model_attempts']) if isinstance(delivered.get('model_attempts'), list) else 'unknown'
            context['observed_external_mutations'] = delivered.get('external_mutations', 'unknown')
            for counter, observed in (('models', context['observed_model_attempts']),
                                      ('external_mutations', context['observed_external_mutations'])):
                if type(observed) is int and observed > accounting['reserve'][counter]:
                    context['charged'][counter] = accounting['used'][counter] + observed
                    delivered = {**delivered, 'status': 'STOPPED', 'reason': 'RESUME_OBSERVED_BUDGET_EXCEEDED'}
            return delivered
        history = feed_status.FeedStatus(root, date=identity['date'], slot=identity['slot'], episode=request['episode'])
        return run_preparation(identity, prepare, bounded_upload, save, history)


def recover_readback(state_root, key, receipt_path, expected_sha):
    """Explicit offline verification of existing results; no prepare/upload/model seam.

    The operator supplies a frozen external readback receipt, bound by SHA. This
    never retries a mutation and cannot recover legacy intents without preparation.
    """
    if not re.fullmatch(r'(?:\d{4}-\d{2}-\d{2}-(?:wed(?:-supplement)?|fri(?:-(?:[12]|supplement))?)|ep68-2026-10-30-replay)', key):
        raise ValueError('RECOVERY_KEY_INVALID')
    root = Path(state_root)
    state_file = root / (key + '.json')
    if not state_file.is_file() or state_file.is_symlink():
        raise ValueError('RECOVERY_EXISTING_INTENT_REQUIRED')
    with writer_lock(root, key) as acquired:
        if not acquired:
            return {'status': 'BUSY', 'key': key}
        original = state_file.read_bytes()
        previous = json.loads(original)
        if previous.get('status') == 'DONE':
            return {'status': 'ALREADY_DONE', 'previous': previous}
        if previous.get('status') not in {'STOPPED', 'UPLOAD_INTENT_UNKNOWN'} or not previous.get('preparation'):
            raise ValueError('RECOVERY_BOUND_PREPARATION_REQUIRED')
        supp_key = re.fullmatch(r'(\d{4}-\d{2}-\d{2})-(wed|fri)-supplement', key)
        if supp_key:
            prepared = previous['preparation']
            manifest = json.loads(Path(prepared['manifest']).read_bytes())
            if previous.get('date') != supp_key[1] or previous.get('slot') != supp_key[2] \
                    or previous.get('feed_number') != 'supplement' or manifest.get('feed_number') != 'supplement':
                raise ValueError('RECOVERY_STAGE_IDENTITY_MISMATCH')
            row = manifest['files'][-1]
            packet = json.loads(Path(row['local_path']).read_bytes())
            if packet.get('slot') != supp_key[2] or packet.get('air_date') != supp_key[1] \
                    or (supp_key[2] == 'fri' and packet.get('feed_number') != 1) \
                    or (supp_key[2] == 'wed' and 'feed_number' in packet):
                raise ValueError('RECOVERY_STAGE_IDENTITY_MISMATCH')
        staged = re.fullmatch(r'(\d{4}-\d{2}-\d{2})-fri-([12])', key)
        if staged:
            number = 1 if staged[2] == '2' and previous.get('fallback_first') is True else int(staged[2])
            prepared = previous['preparation']
            manifest = json.loads(Path(prepared['manifest']).read_bytes())
            if previous.get('date') != staged[1] or previous.get('slot') != 'fri' or previous.get('feed_number') != number or manifest.get('feed_number') != number:
                raise ValueError('RECOVERY_STAGE_IDENTITY_MISMATCH')
            row = manifest['files'][-1]
            packet = json.loads(Path(row['local_path']).read_bytes())
            if packet.get('slot') != 'fri' or packet.get('air_date') != staged[1] or packet.get('feed_number') != number:
                raise ValueError('RECOVERY_STAGE_IDENTITY_MISMATCH')
        if previous['status'] == 'STOPPED':
            upload = previous.get('upload')
            candidates = ([upload, *upload.get('model_attempts', [])]
                          if isinstance(upload, dict) else [])
            has_receipt = any(isinstance(item, dict) and (item.get('receipt') or
                              (item.get('final_manifest_path') and item.get('final_manifest_sha256')))
                              for item in candidates)
            if previous.get('stage') != 'upload' or not has_receipt:
                raise ValueError('RECOVERY_UPLOAD_STAGE_REQUIRED')
        ready = previous['preparation']
        if ready.get('status') not in {'READY', 'READY_PARTIAL'}:
            raise ValueError('RECOVERY_UPLOAD_STAGE_REQUIRED')
        path = Path(receipt_path)
        result = {'status': 'STOPPED', 'key': key, 'mode': 'READBACK_ONLY',
                  'new_external_mutations': 0, 'models': 0,
                  'original_state_sha256': hashlib.sha256(original).hexdigest(),
                  'readback_source': {'kind': 'OPERATOR_SHA_PINNED_LOCAL_RECEIPT',
                                      'path': str(path.resolve()), 'expected_sha256': expected_sha,
                                      'actual_sha256': None}}
        try:
            raw = path.read_bytes()
            result['readback_source']['actual_sha256'] = hashlib.sha256(raw).hexdigest()
            if path.is_symlink() or result['readback_source']['actual_sha256'] != expected_sha:
                raise ValueError('RECOVERY_RECEIPT_PIN_MISMATCH')
            delivered = verify_upload_receipt(ready, json.loads(raw))
            if delivered.get('transport') == API_TRANSPORT:
                result['readback_source'].update(api_readback_path=delivered['readback_path'],
                                                  api_readback_sha256=delivered['readback_sha256'])
            else:
                result['readback_source'].update(event_log_path=delivered['event_log_path'],
                                                  event_log_sha256=delivered['event_log_sha256'])
            if 'date' in previous:
                manifest = json.loads(Path(delivered['final_manifest_path']).read_text())
                packet = json.loads(Path(manifest['files'][-1]['local_path']).read_text())
                if packet['air_date'] != previous['date'] or packet['slot'] != previous['slot']:
                    raise ValueError('RECOVERY_SLOT_IDENTITY_MISMATCH')
            result.update(status='DONE', receipt=str(path.resolve()), receipt_sha256=expected_sha)
        except Exception as error:
            result['reason'] = f'{type(error).__name__}: {error}'
        # Retain each read-only attempt. Failure leaves the original intent byte-for-byte.
        number = 1
        while (root / f'{key}.readback-{number}.json').exists():
            number += 1
        audit = root / f'{key}.readback-{number}.json'
        with audit.open('x') as output:
            output.write(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
            output.flush(); os.fsync(output.fileno())
        if result['status'] == 'DONE':
            retained = root / (key + '.before-readback.json')
            if retained.exists():
                if retained.is_symlink() or retained.read_bytes() != original:
                    raise ValueError('RECOVERY_ORIGINAL_STATE_CHANGED')
            else:
                with retained.open('xb') as output:
                    output.write(original); output.flush(); os.fsync(output.fileno())
            completed = {**previous, 'status': 'DONE', 'upload': delivered,
                         'recovery': {**result, 'audit': str(audit), 'original_state': str(retained)}}
            temporary = state_file.with_suffix('.json.tmp')
            with temporary.open('w') as output:
                output.write(json.dumps(completed, ensure_ascii=False, indent=2) + '\n')
                output.flush(); os.fsync(output.fileno())
            os.replace(temporary, state_file)
        directory = os.open(root, os.O_RDONLY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
        return result


def replay_ready(manifest_path, expected_sha):
    """Only the approved EP68 raw manifest; no new collection or changed source bytes."""
    if manifest_path.is_symlink() or hashlib.sha256(manifest_path.read_bytes()).hexdigest() != expected_sha:
        raise ValueError('REPLAY_MANIFEST_PIN_MISMATCH')
    manifest = json.loads(manifest_path.read_bytes())
    if manifest.get('episode') != 'ep68' or manifest.get('ready') is not True or manifest.get('dryrun') is not False \
            or manifest.get('status') not in {'READY', 'READY_PARTIAL'}:
        raise ValueError('REPLAY_EP68_READY_REQUIRED')
    validate_destinations(manifest)
    files = manifest.get('files', [])
    if not files or not files[-1].get('publish_last') or files[-1].get('file_id') != '1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt':
        raise ValueError('REPLAY_PACKET_REQUIRED')
    for row in files + manifest.get('method_candidates', []):
        path = Path(row['local_path'])
        if path.is_symlink() or not path.is_file() or path.stat().st_size != row['bytes'] \
                or hashlib.sha256(path.read_bytes()).hexdigest() != row['sha256']:
            raise ValueError('REPLAY_LOCAL_BYTES_DRIFT')
    packet = json.loads(Path(files[-1]['local_path']).read_bytes())
    if set(packet) != {'episode', 'air_date', 'slot', 'data_as_of', 'phase'} or packet['episode'] != 'ep68' \
            or packet['air_date'] != '2026-10-30' or packet['slot'] != 'fri' or packet['phase'] != 'writing' \
            or datetime.date.fromisoformat(packet['data_as_of']) > datetime.date(2026, 10, 30):
        raise ValueError('REPLAY_PACKET_IDENTITY_MISMATCH')
    return {'status': manifest['status'], 'episode': 'ep68', 'manifest': str(manifest_path.resolve()),
            'manifest_sha256': expected_sha}


def execute_replay(now, state_root, ready, upload):
    if ready.get('episode') != 'ep68':
        raise ValueError('REPLAY_EP68_READY_REQUIRED')
    # The key excludes manifest SHA and invocation date: changing either cannot reset quota.
    return execute_once(state_root, 'ep68-2026-10-30-replay',
        {'episode': 'ep68', 'replay': True, 'invoked_at': now.astimezone(TAIPEI).strftime('%Y-%m-%d(%a) %H:%M:%S%z')},
        lambda: ready, upload)


def verify_only(date, registry_path, source_root, expected_episode=None):
    """Offline path inventory only. Never invokes Bridge, Drive, a model, or a lane."""
    day = datetime.date.fromisoformat(date)
    # Inventory uses the slot start only to classify no-slot receipts; it never runs a feed.
    start = datetime.time(18, 40) if day.weekday() == 4 else datetime.time(15, 35)
    now = datetime.datetime.combine(day, start, TAIPEI)
    registry = json.loads(registry_path.read_text()) if registry_path.is_file() else {}
    matches = [(key, entry) for key, entry in registry.get('episodes', {}).items()
               if entry.get('air_date') == date and entry.get('status') != 'cancelled']
    if len(matches) > 1:
        raise ValueError('REGISTRY_DATE_AMBIGUOUS')
    selected, entry = matches[0] if matches else (None, {})
    episode = selected or expected_episode
    if episode is not None and not re.fullmatch(r'ep[1-9][0-9]*', episode):
        raise ValueError('INVALID_EPISODE')
    if selected and expected_episode and selected != expected_episode:
        raise ValueError('EXPECTED_EPISODE_MISMATCH')
    slot = {2: 'wed', 4: 'fri'}.get(day.weekday())
    blockers = []
    if not selected:
        blockers.append('REGISTRY_TARGET_MISSING')
    elif registry.get('active_episode') != selected or entry.get('status') != 'in_production' or entry.get('slot_type') != slot:
        blockers.append('REGISTRY_NOT_CURRENT_WRITABLE_SLOT')
    paths = [f'{episode}/cowork/brief.research.json', f'{episode}/weekly-scorecard-delivery.json'] if episode else []
    if slot == 'wed' and episode:
        paths.append(f'{episode}/sector-board.json')
    brief = source_root / f'{episode}/cowork/brief.research.json' if episode else None
    if brief and brief.is_file():
        paths += [row['path'] for row in json.loads(brief.read_text()).get('required_inputs', [])]
    inventory = []
    for relative in dict.fromkeys(paths):
        path = Path(relative)
        if path.is_absolute() or '..' in path.parts:
            raise ValueError('SOURCE_PATH_ESCAPE')
        local = source_root / relative
        inventory.append({'path': relative,
                          'formal_path': '/home/chenkuichen/app/jcv-podcast/podcast/' + relative,
                          'local_mirror_path': str(local), 'available_in_local_mirror': local.is_file()})
    skipped = no_slot_receipt(now)
    return {'status': 'VERIFIED_ONLY', 'mode': 'OFFLINE_PATH_INVENTORY', 'date': date,
            'date_label': day.strftime('%Y-%m-%d(%a)'), 'slot': slot,
            'selected_episode': selected, 'expected_episode': expected_episode,
            'registry_path': str(registry_path), 'registry_sha256': hashlib.sha256(registry_path.read_bytes()).hexdigest() if registry_path.is_file() else None,
            'blockers': blockers, 'slot_result': skipped or {'status': 'FEED_SLOT'},
            'inputs': inventory, 'missing_inputs': [row['path'] for row in inventory if not row['available_in_local_mirror']],
            'formal_readback': False, 'external_mutations': 0, 'models': 0}


def require_development_host():
    if platform.system() == 'Darwin':
        formal_reader.require_mac_host(Path.home())
        return
    expected = {'instance/name': 'jcv-code-dev', 'project/project-id': 'serious-courage-498515-g0'}
    for key, value in expected.items():
        request = urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/' + key,
                                         headers={'Metadata-Flavor': 'Google'})
        with urllib.request.urlopen(request, timeout=5) as response:
            if response.read().decode() != value:
                raise ValueError('DEVELOPMENT_HOST_REQUIRED')


def valid_notification_root(root):
    try:
        if not root.is_absolute() or root.resolve(strict=True) != root:
            return False
        mode = root.lstat().st_mode
        return stat.S_ISDIR(mode) and stat.S_IMODE(mode) in {0o700, 0o755}
    except (OSError, RuntimeError, ValueError):
        return False


def stop_reason_code(stopped):
    # Never interpolate exception messages, paths or arbitrary identifiers into Telegram.
    stage = stopped.get('stage')
    reason = stopped.get('reason')
    if stage == 'upload':
        reason = (stopped.get('upload') or {}).get('reason') or reason
    if 'CERTIFICATE_VERIFY_FAILED' in str(reason):
        return 'CERTIFICATE_VERIFY_FAILED'
    code = re.sub(r'^(?:(?:ValueError|RuntimeError): |\d{2}:\d{2} Taipei cutoff; )', '', str(reason)).partition(':')[0]
    if re.fullmatch(r'(?:DRIVE|METHOD|MANIFEST|SECOND|FIRST|LEGACY|SOURCE|LOCAL|FORMAL|MAC|'
                    r'READINESS|RESUME|API|CARD|RPC|BOUNDED|UPLOAD|PREPARATION|FEED|PACKET|SUPPLEMENT|'
                    r'RESEARCH|REQUIRED|PRECLOSE|PREPARE|PINNED|WITHOUT|EPISODE|BRIEF)'
                    r'(?:_[A-Z0-9]{1,16}){1,10}', code):
        return code
    return {'prepare': 'PREPARATION_STOPPED', 'method_preflight': 'METHOD_PREFLIGHT_STOPPED',
            'upload': 'UPLOAD_STOPPED', 'preflight': 'PREFLIGHT_STOPPED'}.get(stage, 'UNKNOWN_STOP_REASON')


def alert_friday_stop(result, *, coordination=None, notification_root=None, runner=None):
    """Keep the launchd entry name. Both scheduled days share sendOpsAlert's lock and key."""
    stopped = result.get('previous', result)
    slot = result.get('slot') or stopped.get('slot')
    is_supplement = result.get('feed_number') == 'supplement' or stopped.get('feed_number') == 'supplement'
    is_late_first = stopped.get('fallback_first') is True or result.get('fallback_first') is True
    is_friday_second = slot == 'fri' and (stopped.get('feed_number') == 2 or result.get('feed_number') == 2 or is_late_first)
    status = result.get('status')
    alertable_retryable = status == 'RETRYABLE' and (is_supplement or slot == 'wed' or is_friday_second)
    raw_date = result.get('date') or stopped.get('date')
    no_brief_upload = isinstance(raw_date, str) and raw_date >= NO_BRIEF_UPLOAD_FROM
    brief_withheld = (stopped.get('preparation') or {}).get('brief_withheld')
    is_brief_withheld = bool(brief_withheld) and status in {'DONE', 'ALREADY_DONE'} and (is_supplement or is_friday_second)
    is_brief_missing = (no_brief_upload and not is_brief_withheld and (is_supplement or is_friday_second)
                        and ((status == 'NO_NEW_FILES' and (result.get('brief_missing') is True or stopped.get('brief_missing') is True))
                             or (status in {'DONE', 'ALREADY_DONE'} and _prep_brief_missing(stopped))))
    if slot not in {'wed', 'fri'} or (status not in {'STOPPED', 'ALREADY_STOPPED'} and not alertable_retryable and not is_brief_withheld and not is_brief_missing):
        return None
    mac = platform.system() == 'Darwin'
    if mac:
        local = Path.home() / '.local/state/jcv-podcast/drive-feed'
        coordination = coordination or local / 'logs/session-coordination.md'
        notification_root = notification_root or formal_reader.MAC_FORMAL_ROOT
    else:
        coordination = coordination or Path.home() / 'app/test/.tmp/session-coordination.md'
        notification_root = notification_root or Path.home() / 'app/jcv-podcast/podcast'
    if is_brief_withheld:
        reason = stop_reason_code({'reason': brief_withheld, 'stage': 'prepare'})
    elif is_brief_missing:
        reason = 'BRIEF_NOT_PRODUCED'
    else:
        reason = stop_reason_code(stopped)
    episode = (stopped.get('preparation') or {}).get('episode') or stopped.get('episode')
    if not re.fullmatch(r'ep[1-9][0-9]{0,8}', str(episode)):
        episode = 'unknown'
    date = result.get('date')
    if not re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', str(date)):
        date = 'unknown'
    key = f'{date}-{slot}'
    number = None
    if is_supplement:
        key += '-supplement'
    elif slot == 'fri':
        # The late fallback still belongs to the second window, even if it prepared feed 1.
        number = 2 if is_late_first else result.get('feed_number')
        key += '-' + (str(number) if number in (1, 2, 'mainline') else '?')
    unsent = []
    if is_brief_withheld:
        if no_brief_upload:
            body = f'{episode} {date}-{slot} reason={reason} 研究重點核對不過，它帶的原件這次沒送'
        else:
            body = f'{episode} {key} reason={reason} 研究重點這次核對不過，這一批沒送它（當天前面送過的仍在）；其他新檔已送'
        if (stopped.get('preparation') or {}).get('numbers_ready') is not True:
            body += ' 今天的數字也還沒送到'
        busy = False
    elif is_brief_missing:
        body = f'{episode} {date}-{slot} reason={reason} 研究重點沒產出，它帶的原件這次沒送'
        numbers_missing = ((status == 'NO_NEW_FILES' and (stopped.get('first_pack_numbers_ready') is False or result.get('first_pack_numbers_ready') is False))
                           or (status in {'DONE', 'ALREADY_DONE'} and (stopped.get('preparation') or {}).get('numbers_ready') is False))
        if numbers_missing:
            body += ' 今天的數字也還沒送到'
        busy = False
    elif reason == 'EPISODE_ALREADY_PUBLISHED':
        body = f'{episode} {key} reason={reason} 這集已上架，第一包沒送過'
        busy = False
    else:
        detail = google_reason(stopped.get('google_reason') or (stopped.get('upload') or {}).get('google_reason'))
        body = f'{episode} {key} reason={reason}' + (f' google={detail}' if detail else '')
        unsent = [name for name in stopped.get('unsent_files', []) if safe_alert_name(name)]
        if unsent:
            scheduled = '補送' if is_supplement else ({'mainline': '17:20', 2: '18:40'}.get(number, '15:35') if slot == 'fri' else '15:35')
            scope = '整批未送，已知檔名' if stopped.get('stage') == 'prepare' else '沒送到'
            body += f' {scheduled} {scope}：'
            # The Telegram transport clips at 3900 UTF-16 units. Keep whole names
            # and point to the immutable slot record for a large batch.
            for index, name in enumerate(unsent):
                if len((body + name).encode('utf-16-le')) > 7500:
                    body += f'…另有 {len(unsent) - index} 個檔，完整清單見 {key}.json 的 unsent_files'
                    break
                body += ('、' if index else '') + name
            hidden = stopped.get('hidden_file_count')
            if type(hidden) is int and hidden > 0:
                body += f'（另有 {hidden} 個檔名不顯示）'
        if is_supplement and (stopped.get('first_pack_numbers_ready') is False or result.get('first_pack_numbers_ready') is False):
            body += ' 今天的數字也還沒送到'
        busy = slot == 'fri' and result.get('feed_number') == 'mainline' and reason == 'DRIVE_WRITER_BUSY'
        if busy:
            body = f'{date} {episode} 本週研究主線名單沒送到寫稿端，原因是鎖忙。請 t11 處理。'
    day = 'FRIDAY' if slot == 'fri' else 'WEDNESDAY'
    receipt_kind = ('_FEED_BRIEF_WITHHELD' if is_brief_withheld
                    else '_FEED_BRIEF_MISSING' if is_brief_missing else '_FEED_STOPPED')
    receipt = {'status': day + receipt_kind, 'key': key, 'reason': reason}
    if busy:
        receipt['episode'] = episode
    try:
        with coordination.open('a') as output:
            stage = stopped.get('stage', 'unknown')
            tag = 'BRIEF_WITHHELD' if is_brief_withheld else ('BRIEF_MISSING' if is_brief_missing else 'STOPPED')
            output.write(f'podcast:drive-feed {tag} {episode} {key} stage={stage} reason={reason}\n')
            output.flush(); os.fsync(output.fileno())
        receipt['coordination'] = 'APPENDED'
    except OSError as error:
        receipt['coordination_error'] = type(error).__name__
    if mac and not valid_notification_root(notification_root):
        receipt['notification'] = {'action': 'root_unavailable'}
    else:
        module = (ROOT / 'podcast/tools/send-ops-alert.mjs').as_uri()
        is_deferred_to_second = (is_supplement and slot == 'fri' and not is_brief_withheld and not is_brief_missing
                                 and reason == 'SUPPLEMENT_DEFERRED_TO_SECOND_FEED')
        label = '缺研究重點' if (is_brief_withheld or is_brief_missing) else ('RETRYABLE' if alertable_retryable else 'STOPPED')
        if is_deferred_to_second:
            title = '週五放料補送改跟第 2 包一起送'
            body = ('還缺的原件會在 18:40 那包送。' if no_brief_upload else '研究重點會在 18:40 那包送。') + body
        elif is_supplement and not (no_brief_upload and (is_brief_withheld or is_brief_missing)):
            title = f'週五放料補送 {label}' if slot == 'fri' else f'週三放料補送 {label}'
        else:
            title = f'週五放料 {label}' if slot == 'fri' else f'週三放料 {label}'
        once_flag = is_supplement or alertable_retryable or is_brief_withheld or is_brief_missing or busy or bool(unsent)
        script = ('import {sendOpsAlert} from ' + json.dumps(module) + ';'
                  'console.log(JSON.stringify(await sendOpsAlert({podcastDir:process.argv[1],'
                  'title:' + json.dumps(title) + ',body:process.argv[2],once:' + json.dumps(once_flag) + '})))')
        try:
            sent = (runner or subprocess.run)([NODE, '--input-type=module', '-e', script, str(notification_root), body],
                                             capture_output=True, text=True, timeout=30, check=True)
            receipt['notification'] = json.loads(sent.stdout)
        except (OSError, subprocess.SubprocessError, ValueError) as error:
            receipt['notification_error'] = type(error).__name__
    print(json.dumps(receipt, ensure_ascii=False), file=sys.stderr)
    return receipt


def record_stop_alert(result, run_root):
    alert = alert_friday_stop(result)
    if not isinstance(alert, dict):
        return
    for field in ('notification', 'notification_error'):
        if field in alert:
            result[field] = alert[field]
    # One observation per invocation. Never rewrite the intent pinned by readback/resume.
    try:
        with tempfile.NamedTemporaryFile(mode='w', dir=run_root, prefix=alert['key'] + '.',
                                         suffix='.alert.json', delete=False) as output:
            json.dump({**alert, 'status': result['status']}, output, ensure_ascii=False)
            output.write('\n')
            output.flush()
            os.fsync(output.fileno())
    except OSError as error:
        result['alert_receipt_error'] = type(error).__name__


def main(argv=None):
    repo = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--state-root', type=Path)
    parser.add_argument('--run-root', type=Path)
    parser.add_argument('--verify-only', '--dry-run', action='store_true')
    parser.add_argument('--air-date')
    parser.add_argument('--registry', type=Path)
    parser.add_argument('--source-root', type=Path)
    parser.add_argument('--expected-episode')
    parser.add_argument('--replay-manifest', type=Path)
    parser.add_argument('--replay-manifest-sha256')
    parser.add_argument('--recover-key', help='Existing intent key; readback verification only, never upload')
    parser.add_argument('--readback-receipt', type=Path)
    parser.add_argument('--readback-receipt-sha256')
    parser.add_argument('--resume-prepare-key', help='Explicit same-day missing-brief STOP continuation')
    parser.add_argument('--resume-prepare-request', type=Path)
    parser.add_argument('--resume-prepare-request-sha256')
    parser.add_argument('--method-update-manifest', type=Path)
    parser.add_argument('--mainline-only', action='store_true', help='Mac Friday mainline supplement only')
    args = parser.parse_args(argv)
    if args.mainline_only and (platform.system() != 'Darwin' or not args.state_root or not args.run_root
            or any(value for key, value in vars(args).items() if key not in ('mainline_only', 'state_root', 'run_root'))):
        parser.error('mainline supplement requires only Mac state and run roots')
    if platform.system() == 'Darwin':
        # State (FeedStatus ledger/locks), run and slot roots are isolated before any mode's first write.
        for target in (args.state_root, args.run_root):
            if target is None: continue
            try:
                formal_reader.require_output_outside_formal(target)
            except ValueError as error:
                print(json.dumps({'status': 'STOPPED', 'reason': str(error), 'external_mutations': 0}))
                return 3
    resume_args = (args.resume_prepare_key, args.resume_prepare_request, args.resume_prepare_request_sha256)
    if any(resume_args):
        if not all(resume_args) or args.state_root is None or args.run_root is None:
            parser.error('prepare continuation requires state/run roots, key, request and exact SHA256')
        if any((args.method_update_manifest, args.verify_only, args.air_date, args.registry, args.source_root,
                args.expected_episode, args.replay_manifest, args.replay_manifest_sha256,
                args.recover_key, args.readback_receipt, args.readback_receipt_sha256)):
            parser.error('prepare continuation cannot combine with inventory, replay, method plan or readback')
    if args.method_update_manifest:
        if any((args.state_root, args.run_root,
                args.verify_only, args.air_date, args.registry, args.source_root, args.expected_episode,
                args.replay_manifest, args.replay_manifest_sha256,
                args.recover_key, args.readback_receipt, args.readback_receipt_sha256)):
            parser.error('method plan requires only --method-update-manifest')
        try:
            result = check_methods(json.loads(args.method_update_manifest.read_bytes()),
                                   args.method_update_manifest.resolve().parent)
        except (ValueError, KeyError, OSError, TypeError, RuntimeError) as error:
            print(json.dumps({'status': 'STOPPED', 'reason': str(error), 'external_mutations': 0}))
            return 3
        print(json.dumps(result, ensure_ascii=False))
        return 0
    recovery_args = (args.recover_key, args.readback_receipt, args.readback_receipt_sha256)
    if any(recovery_args):
        if not all(recovery_args) or args.state_root is None:
            parser.error('recovery requires --state-root --recover-key --readback-receipt --readback-receipt-sha256')
        if args.method_update_manifest or args.verify_only or args.replay_manifest or args.replay_manifest_sha256 or args.run_root or args.air_date or args.registry or args.source_root or args.expected_episode:
            parser.error('readback recovery cannot prepare, replay, or upload')
        result = recover_readback(args.state_root, args.recover_key, args.readback_receipt, args.readback_receipt_sha256)
        print(json.dumps(result, ensure_ascii=False), flush=True)
        recovered = re.match(r'(\d{4}-\d{2}-\d{2})-(?:wed|fri)', args.recover_key)
        if platform.system() == 'Darwin' and recovered:
            # A readback-proven recovery is the feed's own retry path: the batch check follows it as after a DONE slot.
            summary = after_feed(result, args.state_root, recovered[1])
            if summary is not None:
                print(json.dumps(summary, ensure_ascii=False), file=sys.stderr, flush=True)
        return 0 if result['status'] in {'DONE', 'ALREADY_DONE'} else 3
    if bool(args.replay_manifest) != bool(args.replay_manifest_sha256):
        parser.error('replay requires manifest and exact SHA256 together')
    if args.verify_only and args.replay_manifest:
        parser.error('verify-only and replay are mutually exclusive')
    if args.verify_only:
        if not args.air_date:
            parser.error('--verify-only requires --air-date YYYY-MM-DD')
        result = verify_only(args.air_date, args.registry or repo / 'podcast/episode-registry.json',
                             args.source_root or repo / 'podcast', args.expected_episode)
        print(json.dumps(result, ensure_ascii=False))
        return 0
    if args.air_date or args.registry or args.source_root or args.expected_episode:
        parser.error('date/registry/source overrides are verify-only')
    if args.state_root is None or args.run_root is None:
        parser.error('--state-root and --run-root are required for execution')
    started = time.monotonic()
    now = datetime.datetime.now(datetime.timezone.utc)
    local = now.astimezone(TAIPEI)
    slot = slot_for(now)
    history = feed_status.FeedStatus(args.state_root, date=local.date().isoformat(), slot=slot[1] if slot else None)
    history.run('environment', require_development_host)
    if not args.replay_manifest and not args.resume_prepare_key and no_slot_receipt(now) is not None:
        result = execute_slot(now, args.state_root, None, None)
        print(json.dumps(result, ensure_ascii=False))
        return 0
    mac_local = platform.system() == 'Darwin'
    bridge = None if mac_local else repo / 'podcast/tools/lib/drive-session/bridge-exec.mjs'
    def dependencies():
        # The Drive API uploader is the only writer; no model launcher, brief template or codex.
        for required in (UPLOADER, *((bridge,) if bridge else ())):
            if not required.is_file():
                raise SystemExit(f'FIXED_DEPENDENCY_MISSING: {required}')
    history.run('environment', dependencies)
    replay = replay_ready(args.replay_manifest, args.replay_manifest_sha256) if args.replay_manifest else None
    args.run_root.mkdir(parents=True, exist_ok=True)
    if args.mainline_only:
        result = execute_mainline(now, args.state_root, args.run_root, started=started)
        record_stop_alert(result, args.run_root)
        print(json.dumps(result, ensure_ascii=False), flush=True)
        return 0 if result['status'] in {'DONE', 'ALREADY_DONE', 'NO_SLOT'} else 3
    if replay:
        replay_run = args.run_root / 'ep68-2026-10-30-replay'
        # Model attempt directories remain under this fixed root, never reset for new hashes.
        replay_run.mkdir(exist_ok=True)
        replay['run'] = str(replay_run)

    def prepare(date, slot, feed_number=1, previous_manifest=None, expected_episode=None, attempt_key=None, supplement=False):
        run = args.run_root / (f'{date}-{slot}-supplement' if supplement else (attempt_key or (f'{date}-{slot}' + (f'-{feed_number}' if slot == 'fri' else ''))))
        retry = slot_retry.get()
        if retry and retry.attempt > 1:
            # wait-drive-session keeps an immutable STOP marker in its own root.
            run = run / f'prepare-{retry.attempt}'
            expected_episode = expected_episode or retry.episode
        run.mkdir(parents=True, exist_ok=True)
        route_args = ['--mac-local'] if mac_local else ['--bridge-exec', str(bridge)]
        command = [sys.executable, str(repo / 'podcast/tools/wait-drive-session.py'),
                   *route_args, '--root', str(run),
                   '--method-root', str(repo / 'podcast'), '--episode', expected_episode or 'auto', '--air-date', date, '--slot', slot, '--feed-number', str(feed_number),
                   '--feed-status-root', str(args.state_root)]
        if attempt_key:
            command.append('--late-first')
        if supplement:
            command.append('--supplement')
        if previous_manifest:
            if feed_number == 2 and not supplement:
                previous_manifest = build_prior_deliveries(
                    args.state_root, date, expected_episode, previous_manifest,
                    run / 'prior-deliveries.json', mac_local=mac_local,
                )
            command += ['--previous-manifest', previous_manifest]
        result = subprocess.run(command, capture_output=True, text=True, timeout=retry.timeout(5700) if retry else 5700)
        (run / 'preparation.log').write_text(feed_status.redact(result.stdout + result.stderr))
        lines = [line for line in result.stdout.splitlines() if line.startswith('{')]
        pointer = json.loads(lines[-1]) if lines else {}
        if supplement and result.returncode == 0 and pointer.get('status') == 'NO_NEW_FILES':
            return {'status': 'NO_NEW_FILES', 'episode': pointer.get('episode'),
                    'reason': pointer.get('reason', 'NO_NEW_FILES'),
                    **({'brief_missing': True} if pointer.get('brief_missing') is True else {}),
                    'pointer': pointer, 'log': str(run / 'preparation.log')}
        if result.returncode != 0 or pointer.get('status') not in {'READY', 'READY_PARTIAL'}:
            return {'status': 'STOPPED', 'reason': pointer.get('reason', f'readiness exit={result.returncode}'),
                    'episode':pointer.get('episode'), 'gaps':pointer.get('gaps', []),
                    'pointer': pointer, 'log': str(run / 'preparation.log')}
        manifest = Path(pointer['manifest'])
        if retry:
            retry.episode = retry.episode or pointer.get('episode')
        if ambush_watchdog and pointer.get('episode'):
            ambush_watchdog.set_episode(pointer.get('episode'))
        if not manifest.exists():
            raise FileNotFoundError(errno.ENOENT, 'READINESS_MANIFEST_MISSING', str(manifest))
        if not manifest.is_file() or pointer.get('episode') != json.loads(manifest.read_text()).get('episode'):
            raise ValueError('READINESS_MANIFEST_IDENTITY_MISMATCH')
        return {**pointer, 'run': str(run), 'manifest_sha256': hashlib.sha256(manifest.read_bytes()).hexdigest()}

    def upload(ready):
        history.episode = ready['episode']
        return api_upload(ready)

    is_friday_slot = (not replay and not args.resume_prepare_key and not args.mainline_only
                      and slot is not None and slot[1] == 'fri')
    is_friday_first = is_friday_slot and feed_number_for(now) == 1
    ambush_job = ambush_watchdog = main_status = None
    early_alerts = []
    def _dispatch_early(fn):
        try:
            t = threading.Thread(target=fn, name='ambush-early-alert', daemon=True)
            t.start()
            early_alerts.append(t)
            return {'action': 'dispatched_async'}
        except Exception as error:
            return {'action': 'error', 'error_type': type(error).__name__}
    if is_friday_slot and (DRIVE_API_BASE is None or AMBUSH_BUILDER != DEFAULT_AMBUSH_BUILDER):
        ambush_job = start_ambush_build(
            slot[0], args.run_root, feed_number=feed_number_for(now),
            cache_dir=args.run_root / 'ambush-cache',
        )
    if is_friday_first and ambush_job is not None:
        try:
            ambush_watchdog = Ambush1620Watchdog(args.state_root, slot[0], ambush_job, started_at=now.astimezone(TAIPEI))
            ambush_watchdog.start()
        except Exception as error:
            ambush_watchdog = None
            try:
                print(json.dumps({'ambush_1620_init_error': type(error).__name__}, ensure_ascii=False), file=sys.stderr, flush=True)
            except Exception:
                pass
    exit_code = 3
    supp_already_published = False
    try:
      try:
        if args.resume_prepare_key:
            result = resume_prepare(now, args.state_root, args.run_root, args.resume_prepare_key,
                                    args.resume_prepare_request, args.resume_prepare_request_sha256, upload)
        else:
            result = (execute_replay(now, args.state_root, replay, upload) if replay else
                      execute_slot(now, args.state_root, prepare, upload, started=started,
                                   source_route=formal_reader.MAC_LOCAL if mac_local else None))
        main_status = result.get('status')
        if mac_local and not replay and not args.resume_prepare_key and result['status'] in {'STOPPED', 'ALREADY_STOPPED', 'RETRYABLE'}:
            date, kind = slot
            key = f'{date}-{kind}' + (f'-{feed_number_for(now)}' if kind == 'fri' else '')
            try:
                notice = publish_failure_notice(args.state_root, key)
            except Exception as error:
                notice = {'status': 'FAILURE_NOTICE_LOCAL_ERROR', 'key': key, 'error_type': type(error).__name__}
            if notice is not None:
                print(json.dumps(notice, ensure_ascii=False), file=sys.stderr, flush=True)
        record_stop_alert(result, args.run_root)
        exit_code = 0 if result['status'] in {'DONE', 'ALREADY_DONE', 'NO_SLOT', 'ALREADY_PUBLISHED'} else 3
        needs_supp = (not replay and not args.resume_prepare_key and first_pack_needs_supplement(result))
        can_ambush = (is_friday_slot and ambush_job is not None and result.get('status') in {'DONE', 'ALREADY_DONE'})
        rec_main = result.get('previous', result) if result.get('status') == 'ALREADY_DONE' else result
        ep_main = ((rec_main.get('upload') or {}).get('episode')
                   or (rec_main.get('preparation') or {}).get('episode')
                   or rec_main.get('episode'))
        if ambush_watchdog:
            ambush_watchdog.set_episode(ep_main)
            if result.get('status') not in {'DONE', 'ALREADY_DONE'}:
                ambush_watchdog.set_phase('main_pack_stopped')
        ambush_delivered = False
        ambush_mixed = False

        def _deliver_ambush(timeout_limit, *, notify_on_failure=True, async_alert=False):
            nonlocal ambush_delivered, ambush_mixed
            wd = ambush_watchdog

            def _mark_mixed():
                nonlocal ambush_mixed
                ambush_mixed = True
                if wd is not None:
                    wd.mark_mixed()
            try:
                ambush_summary = deliver_ambush_batch(
                    ambush_job, args.state_root, episode=ep_main,
                    upload_timeout=timeout_limit, notify_on_failure=notify_on_failure,
                    on_stage=wd.set_phase if wd is not None else None, on_mixed=_mark_mixed,
                    on_alerted=wd.mark_alerted if wd is not None else None,
                    is_mixed_alerted=wd.has_mixed_alerted if wd is not None else None,
                    alert_dispatcher=_dispatch_early if async_alert else None, prior_mixed=ambush_mixed,
                )
            except Exception as error:
                ambush_summary = {
                    'episode': ep_main, 'air_date': slot[0], 'feed_number': feed_number_for(now),
                    'status': 'POST_BATCH_ERROR', 'state_label': '失敗',
                    'reason': f'{type(error).__name__}: {error}', 'mixed_state': ambush_mixed, 'non_retryable': False,
                }
                if notify_on_failure:
                    ambush_summary['notification'] = alert_ambush_failure(
                        ambush_summary, state_root=args.state_root,
                        on_alerted=wd.mark_alerted if wd is not None else None,
                        is_mixed_alerted=wd.has_mixed_alerted if wd is not None else None,
                    )
                else:
                    ambush_summary['notification'] = {'action': 'deferred_to_final_attempt'}
            if ambush_summary is not None:
                if ambush_summary.get('status') == 'DONE':
                    ambush_delivered = True
                    ambush_mixed = False
                    if wd is not None:
                        wd.mark_delivered(ep_main)
                else:
                    ambush_mixed = ambush_mixed or bool(ambush_summary.get('mixed_state'))
                    if ambush_summary.get('non_retryable') is True:
                        ambush_delivered = True
                    if wd is not None:
                        wd.record_ambush_result(ambush_summary)
                print(json.dumps({'ambush_batch': ambush_summary}, ensure_ascii=False), file=sys.stderr, flush=True)

        if can_ambush:
            if not needs_supp:
                _deliver_ambush(AMBUSH_UPLOAD_TIMEOUT, notify_on_failure=True)
            else:
                spawn_failed = bool(ambush_job.get('spawn_error')) or ambush_job.get('proc') is None
                ready_now = spawn_failed or ambush_job['proc'].poll() is not None
                early_cutoff = datetime.datetime.fromisoformat(slot[0] + 'T16:20:00').replace(tzinfo=TAIPEI)
                if spawn_failed or (ready_now and datetime.datetime.now(TAIPEI) <= early_cutoff):
                    _deliver_ambush(AMBUSH_EARLY_UPLOAD_TIMEOUT, notify_on_failure=False, async_alert=True)
        if needs_supp:
            if ambush_watchdog:
                ambush_watchdog.set_phase('supplement')
            record = rec_main
            supp_key = f"{record['date']}-{record['slot']}-supplement"
            try:
                supp_result = execute_supplement(
                    datetime.datetime.now(datetime.timezone.utc), args.state_root, prepare, upload, result,
                    source_route=formal_reader.MAC_LOCAL if mac_local else None, started=time.monotonic(),
                )
            except Exception as error:
                supp_result = {
                    'status': 'STOPPED', 'date': record['date'], 'slot': record['slot'],
                    'feed_number': 'supplement', 'stage': 'supplement',
                    'first_pack_numbers_ready': pack_numbers_ready(record),
                    'reason': feed_status.redact(f'{type(error).__name__}: {error}'),
                    'episode': (record.get('upload') or {}).get('episode'),
                }
            if supp_result.get('status') == 'ALREADY_PUBLISHED':
                supp_already_published = True
                exit_code = 0
            elif supp_result.get('status') in {'STOPPED', 'ALREADY_STOPPED', 'RETRYABLE'}:
                exit_code = 3
                if mac_local and (Path(args.state_root) / (supp_key + '.json')).is_file():
                    try:
                        notice = publish_failure_notice(args.state_root, supp_key)
                    except Exception as error:
                        notice = {'status': 'FAILURE_NOTICE_LOCAL_ERROR', 'key': supp_key, 'error_type': type(error).__name__}
                    if notice is not None:
                        print(json.dumps(notice, ensure_ascii=False), file=sys.stderr, flush=True)
                try:
                    record_stop_alert(supp_result, args.run_root)
                except Exception as error:
                    supp_result['alert_error'] = type(error).__name__
            elif supp_result.get('status') in {'DONE', 'ALREADY_DONE'} \
                    and ((supp_result.get('previous', supp_result).get('preparation') or {}).get('brief_withheld')
                         or (record['date'] >= NO_BRIEF_UPLOAD_FROM
                             and _prep_brief_missing(supp_result.get('previous', supp_result)))):
                try:
                    record_stop_alert(supp_result, args.run_root)
                except Exception as error:
                    supp_result['alert_error'] = type(error).__name__
            elif supp_result.get('status') == 'NO_NEW_FILES' and record['date'] >= NO_BRIEF_UPLOAD_FROM \
                    and supp_result.get('brief_missing') is True:
                try:
                    record_stop_alert(supp_result, args.run_root)
                except Exception as error:
                    supp_result['alert_error'] = type(error).__name__
            result = {**result, 'supplement': supp_result}
        if can_ambush and not ambush_delivered and not supp_already_published:
            _deliver_ambush(AMBUSH_UPLOAD_TIMEOUT)
      finally:
        if ambush_watchdog:
            ambush_watchdog.freeze_job_poll()
        stop_ambush_job(ambush_job)
      print(json.dumps(result, ensure_ascii=False), flush=True)
      if mac_local and not supp_already_published:
        # After the feed result is printed: the batch check never changes it or the exit code.
        resumed = re.match(r'\d{4}-\d{2}-\d{2}', args.resume_prepare_key or '')
        date = result.get('date') or (resumed[0] if resumed else slot[0] if slot else None)
        rec_rcpt = result.get('previous', result) if result.get('status') == 'ALREADY_DONE' else result
        ep_rcpt = ((rec_rcpt.get('upload') or {}).get('episode')
                   or (rec_rcpt.get('preparation') or {}).get('episode')
                   or rec_rcpt.get('episode'))
        if is_friday_first and result.get('status') in {'DONE', 'ALREADY_DONE'} \
                and not _skip_mainline_alert(ep_rcpt, date) \
                and datetime.datetime.now(TAIPEI) >= datetime.datetime.fromisoformat(date + 'T17:08:00').replace(tzinfo=TAIPEI):
            print(json.dumps({'status': 'BATCH_RECEIPT', 'date': date, 'receipt_status': 'SKIPPED_BEFORE_MAINLINE'},
                             ensure_ascii=False), file=sys.stderr, flush=True)
        else:
            summary = after_feed(result, args.state_root, date, replay=bool(replay))
            if summary is not None:
                print(json.dumps(summary, ensure_ascii=False), file=sys.stderr, flush=True)
      if mac_local and is_friday_first and not supp_already_published:
        date = result.get('date') or slot[0]
        if datetime.datetime.now(TAIPEI) >= datetime.datetime.fromisoformat(date + 'T17:20:00').replace(tzinfo=TAIPEI) \
                and not (Path(args.state_root) / f'{date}-fri-mainline.json').exists():
            record = result.get('previous', result) if result.get('status') == 'ALREADY_DONE' else result
            ep = ((record.get('upload') or {}).get('episode')
                  or (record.get('preparation') or {}).get('episode')
                  or record.get('episode')
                  or 'unknown')
            if not _skip_mainline_alert(ep, date):
                try:
                    record_stop_alert({
                        'status': 'STOPPED', 'date': date, 'slot': 'fri', 'feed_number': 'mainline',
                        'stage': 'lock', 'reason': 'DRIVE_WRITER_BUSY', 'episode': ep, 'external_mutations': 0,
                    }, args.run_root)
                except Exception as error:
                    print(json.dumps({'status': 'MAINLINE_BUSY_ALERT_ERROR', 'date': date,
                                      'error_type': type(error).__name__}, ensure_ascii=False), file=sys.stderr, flush=True)
      if is_friday_first and ambush_job is not None and main_status in {'DONE', 'ALREADY_DONE'} and not supp_already_published:
        try:
            run_ambush_1617_refetch(ambush_job, args.state_root, args.run_root, episode=ep_main, watchdog=ambush_watchdog, prior_mixed=ambush_mixed)
        except Exception as error:
            print(json.dumps({'ambush_refetch_error': feed_status.redact(f'{type(error).__name__}: {error}')}, ensure_ascii=False), file=sys.stderr, flush=True)
    finally:
        if ambush_watchdog:
            ambush_watchdog.finish(suppress_alert=(main_status == 'BUSY' or supp_already_published), extra_threads=early_alerts)
        elif early_alerts:
            _join_bounded(early_alerts, 32.0)
    return exit_code


if __name__ == '__main__':
    raise SystemExit(main())
