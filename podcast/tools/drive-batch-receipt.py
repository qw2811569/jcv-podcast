#!/usr/bin/env python3
"""整批到齊回執（drive-batch-receipt/v1）. Read-only: never writes to Drive.

One batch is one episode's research brief plus every input the brief binds by
path, bytes and SHA-256, delivered the way the feed delivers it. The contract
half (schema, route, inbox name, Friday registry rule) runs in
drive-batch-plan.mjs on the uploader's and validator's own modules:

- inbox inputs and the brief must sit exactly once, directly in the pinned
  inbox, under the uploader's file name, with the bytes and SHA-256 Drive reports;
  a Friday registry may instead be the publish-only variant the feed accepts;
- method files must sit exactly once in the pinned method folder by name;
- boundary inputs (tools/, vendor/, dot paths, Friday sector board) never
  travel through Drive and are listed as not transported;
- the pinned session-packet.json (read by its fixed ID) must name this
  episode in phase writing, and the feed's own state (drive-cycle
  --state-root) must show that the day's latest feed run for this slot is
  DONE and wrote exactly these packet bytes, and that a DONE feed run of that
  day read back this very brief (Drive ID and SHA-256); a run still
  uploading, stopped, for another batch, or a brief the feed never delivered
  means the handoff is not finished;
- anything else, missing, duplicated or different keeps dispatch closed.

The brief is validated only by a vendored validator on the trusted list in
drive-batch-plan.mjs, and live listings only go through an rclone remote of
type drive, so neither the schema root nor the remote can widen what counts.

`--drive-api` is the production live source (QOP-28 on the JP-23 feed): the
same listings, downloads and packet-by-ID read go through the read-only GET
helpers of the feed's own uploader (lib/drive_api_uploader.py) with its
default OAuth file, so the receipt needs no rclone authorization of its own.
The folder listing is turned into the rclone lsjson shape and parsed by the
same parse_listing, so both sources are judged by one rule.

Every run with an episode due leaves one new immutable receipt (NOT_DUE
writes nothing) and never reads earlier ones.
Only a live listing can report a batch ready to dispatch, and it does so on
every live check while the batch stays complete: dispatching it once is the
caller's job, keyed on batch_key (n8n's Remove Duplicates node). A saved
listing (--listing) is a replay and never reports ready.

Exit codes: 0 complete and handed off (live), 2 error, 3 incomplete,
5 no episode due on the date, 6 replay complete (never dispatch).
`rclone` only lists and reads; the one local side effect it may have is
refreshing the remote's OAuth token in rclone's own config. The Drive API
source keeps its access token in memory only and writes nothing anywhere.
"""
import sys
sys.dont_write_bytecode = True
import argparse
import base64
import contextlib
import datetime
import hashlib
import importlib.util
import json
import os
import platform
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

SCHEMA = 'drive-batch-receipt/v1'
INBOX_FOLDER = '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ'
METHOD_FOLDER = '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'
PACKET_ID = '1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt'
PACKET_NAME = 'session-packet.json'
PLAN = Path(__file__).with_name('drive-batch-plan.mjs')
OWN_PODCAST_ROOT = Path(__file__).resolve().parent.parent
TAIPEI = datetime.timezone(datetime.timedelta(hours=8))
# drive-cycle state keys for one air date, newest feed first (execute_slot; legacy Friday last).
FEED_KEYS = {'wed': ['{date}-wed'], 'fri': ['{date}-fri-2', '{date}-fri-1', '{date}-fri']}
SHA256 = re.compile(r'[0-9a-f]{64}')
EPISODE = re.compile(r'ep[1-9][0-9]*')
DATE = re.compile(r'[0-9]{4}-[0-9]{2}-[0-9]{2}')
DRIVE_ID = re.compile(r'[A-Za-z0-9_-]+')
NAME_TAG = re.compile(r'[0-9]{4}')
REMOTE = re.compile(r'[A-Za-z0-9_-]+:')
# Connection-string options outrank flags and the config file, so a remote set
# to shared-with-me, starred-only or trashed-only cannot widen the listing.
PINNED_OPTIONS = 'shared_with_me=false,starred_only=false,trashed_only=false,skip_shortcuts=true'
LISTING_TIMEOUT = 180
FETCH_MAX = 8 * 1024 * 1024
VERIFIED = {'VERIFIED', 'VERIFIED_FRIDAY_PUBLISH'}
EXIT = {'DISPATCH': 0, 'ERROR': 2, 'INCOMPLETE': 3, 'NOT_DUE': 5, 'REPLAY_COMPLETE': 6}
UPLOADER = Path(__file__).with_name('lib') / 'drive_api_uploader.py'
# sha256Checksum is the server-side SHA-256 Drive keeps for binary content (what rclone reports as Hashes.sha256).
API_FIELDS = 'id,name,mimeType,parents,size,trashed,sha256Checksum,shortcutDetails(targetId)'
FOLDER_MIME = 'application/vnd.google-apps.folder'
SHORTCUT_MIME = 'application/vnd.google-apps.shortcut'
# Test seam only: a loopback fake Drive server. Production passes nothing, so reads use Google's
# endpoint and the uploader's default credential path (~/.config/jcv/podcast-drive/oauth.json).
DRIVE_API_BASE = None


class BatchError(ValueError):
    pass


def sha256_bytes(raw):
    return hashlib.sha256(raw).hexdigest()


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'))


def _unique_keys(pairs):
    out = {}
    for key, value in pairs:
        if key in out:
            raise BatchError('DUPLICATE_KEY')
        out[key] = value
    return out


def load_json(raw, label):
    """Strict decode: a repeated key would let a later value silently win."""
    try:
        return json.loads(raw, object_pairs_hook=_unique_keys)
    except BatchError:
        raise BatchError(label + '_JSON_DUPLICATE_KEY') from None
    except ValueError:
        raise BatchError(label + '_JSON_INVALID') from None


def contract(request):
    """One call into drive-batch-plan.mjs (node, same modules as the uploader)."""
    node = shutil.which('node')
    if not node:
        raise BatchError('NODE_UNAVAILABLE')
    result = subprocess.run([node, str(PLAN)], input=json.dumps(request).encode(), capture_output=True, timeout=60)
    if result.returncode != 0:
        lines = result.stderr.decode('utf-8', 'replace').strip().splitlines()
        raise BatchError('CONTRACT_FAILED ' + (lines[-1] if lines else 'rc=%d' % result.returncode))
    return load_json(result.stdout, 'CONTRACT')


def resolve_episode(registry_path, date):
    """Exact registry air_date only; an absent day is not a batch."""
    registry = load_json(Path(registry_path).read_bytes(), 'REGISTRY')
    episodes = registry.get('episodes') if isinstance(registry, dict) else None
    if not isinstance(episodes, dict):
        raise BatchError('REGISTRY_INVALID')
    hits = sorted(key for key, row in episodes.items() if isinstance(row, dict) and row.get('air_date') == date)
    if len(hits) > 1:
        raise BatchError('REGISTRY_DATE_AMBIGUOUS')
    if hits and not EPISODE.fullmatch(hits[0]):
        raise BatchError('REGISTRY_EPISODE_INVALID')
    return hits[0] if hits else None


def load_brief(path, episode, air_date, schema_root):
    """The research brief: the producer's full cowork-brief schema first, then identity."""
    raw = Path(path).read_bytes()
    brief = load_json(raw, 'BRIEF')
    plan = contract({'mode': 'plan', 'brief': raw.decode('utf-8'), 'brief_sha256': sha256_bytes(raw),
                     'schema_root': str(schema_root)})
    if plan.get('valid') is not True:
        raise BatchError(str(plan.get('error_code') or 'BRIEF_SCHEMA_INVALID') + ' '
                         + '; '.join(map(str, plan.get('errors') or [])))
    if brief['episode'] != episode:
        raise BatchError('BRIEF_EPISODE_MISMATCH')
    if brief['air_date'] != air_date:
        raise BatchError('BRIEF_AIR_DATE_MISMATCH')
    if brief['phase'] != 'research':
        raise BatchError('BRIEF_PHASE_NOT_RESEARCH')
    paths = [ref['path'] for ref in brief['required_inputs']]
    if len(set(paths)) != len(paths):
        raise BatchError('BRIEF_REQUIRED_INPUT_DUPLICATE_PATH')
    if [item.get('path') for item in plan['items']] != paths:
        raise BatchError('CONTRACT_ITEMS_MISMATCH')
    if plan.get('transportable') == 0:
        raise BatchError('BRIEF_NO_TRANSPORTABLE_INPUTS')  # the uploader holds such a brief as not ready
    items = [{'role': ref['role'], 'path': ref['path'], 'bytes': ref['bytes'], 'sha256': ref['sha256'],
              'route': item['route'], 'inbox_name': item['inbox_name']}
             for ref, item in zip(brief['required_inputs'], plan['items'])]
    brief_item = {'role': 'brief', 'path': episode + '/cowork/brief.research.json', 'bytes': len(raw),
                  'sha256': sha256_bytes(raw), 'route': 'inbox', 'inbox_name': plan['brief_name']}
    return brief, brief_item, items, plan['registry_probe']


def parse_listing(raw):
    """rclone `lsjson --files-only --hash` rows; only direct children count, shortcuts never do."""
    rows = load_json(raw, 'LISTING')
    if not isinstance(rows, list):
        raise BatchError('LISTING_NOT_A_LIST')
    files, ids, shortcuts = [], set(), 0
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get('Name'), str) or not isinstance(row.get('ID'), str):
            raise BatchError('LISTING_ROW_INVALID')
        parts = row['ID'].split('\t')
        if len(parts) > 2 or not all(DRIVE_ID.fullmatch(p) for p in parts) or row['ID'] in ids:
            raise BatchError('LISTING_DUPLICATE_OR_INVALID_ID')
        ids.add(row['ID'])
        if len(parts) == 2:  # rclone writes a shortcut as "<target id>\t<shortcut id>"
            shortcuts += 1
            continue
        path_value = row.get('Path', row['Name'])
        if row.get('IsDir') is True or not isinstance(path_value, str) or '/' in path_value:
            continue
        hashes = row.get('Hashes') if isinstance(row.get('Hashes'), dict) else {}
        digest = hashes.get('sha256')
        size = row.get('Size')
        files.append({'id': row['ID'], 'name': row['Name'], 'bytes': size if type(size) is int else None,
                      'sha256': digest if isinstance(digest, str) and SHA256.fullmatch(digest) else None})
    return files, shortcuts


def pinned_remote(remote, folder):
    if not isinstance(remote, str) or not REMOTE.fullmatch(remote):
        raise BatchError('RCLONE_REMOTE_INVALID')
    return remote[:-1] + ',root_folder_id=' + folder + ',' + PINNED_OPTIONS + ':'


def verify_remote(remote, run):
    """Only a Drive backend honours the pinned root_folder_id; an alias, union or crypt remote lists its own target."""
    rows = load_json(rclone(run, ['rclone', 'listremotes', '--json'], 'REMOTES'), 'REMOTES')
    hits = [r for r in rows if isinstance(r, dict) and r.get('name') == remote[:-1]] if isinstance(rows, list) else []
    if len(hits) != 1 or hits[0].get('type') != 'drive':
        raise BatchError('RCLONE_REMOTE_NOT_DRIVE')


def rclone(run, command, label):
    result = run(command, capture_output=True, timeout=LISTING_TIMEOUT)
    if result.returncode != 0:
        raise BatchError(label + '_FAILED rc=' + str(result.returncode))
    return result.stdout


def list_folder(remote, folder, run):
    """A live read-only listing of one pinned folder."""
    command = ['rclone', 'lsjson', pinned_remote(remote, folder), '--files-only', '--hash', '-q']
    return rclone(run, command, 'LISTING'), ' '.join(command)


def fetch_inbox_file(remote, name, run):
    """Read-only download of one inbox file by a name the listing showed exactly once."""
    raw = rclone(run, ['rclone', 'cat', pinned_remote(remote, INBOX_FOLDER) + name, '-q'], 'FETCH')
    if len(raw) > FETCH_MAX:
        raise BatchError('FETCH_TOO_LARGE')
    return raw


def fetch_packet_by_id(remote, run):
    """Read-only download of the pinned packet by its Drive ID, not by whatever holds its name."""
    with tempfile.TemporaryDirectory(prefix='drive-batch-packet-') as folder:
        rclone(run, ['rclone', 'backend', 'copyid', pinned_remote(remote, INBOX_FOLDER), PACKET_ID, folder + '/', '-q'],
               'PACKET_FETCH')
        got = list(Path(folder).iterdir())
        if len(got) != 1 or got[0].name != PACKET_NAME or got[0].is_symlink() or got[0].stat().st_size > FETCH_MAX:
            raise BatchError('PACKET_FETCH_UNEXPECTED')
        return got[0].read_bytes()


class DriveApiSource:
    """Live read-only Drive access through the feed uploader's own GET helpers (list_children,
    metadata, download) and its default OAuth file. It calls no write method, and its access
    token stays in memory only."""

    def __init__(self, api_base=None):
        spec = importlib.util.spec_from_file_location('drive_api_uploader', UPLOADER)
        api = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(api)
        self.api = api
        self.names = None  # inbox name -> [(id, bytes)] from the latest inbox listing
        try:
            http = api.Http(timeout=120)
            auth = api.Auth(api.load_credentials(api.DEFAULT_CREDENTIALS), http)
            override = api_base or DRIVE_API_BASE
            base = api.allowed_endpoint(override or api.GOOGLE_API_BASE, api.GOOGLE_API_BASE)
            self.drive = api.DriveApi(auth, http, base, read_retries=3 if override is None else 1,
                                      backoff=2.0 if override is None else 0)
        except api.Stop as error:
            raise BatchError('DRIVE_API_' + error.code) from None

    def call(self, method, *args, **kwargs):
        try:
            return method(*args, **kwargs)
        except self.api.Stop as error:
            raise BatchError('DRIVE_API_' + error.code) from None

    def listing(self, folder):
        """Every direct child of one pinned folder in the rclone lsjson shape, so parse_listing rules both sources."""
        rows = []
        for value in self.call(self.drive.list_children, folder, fields=API_FIELDS):
            if value.get('parents') != [folder]:
                raise BatchError('LISTING_PARENT_UNEXPECTED')
            mime = value.get('mimeType')
            size = value.get('size')
            row = {'Path': value['name'], 'Name': value['name'], 'MimeType': mime, 'IsDir': mime == FOLDER_MIME,
                   'ID': value['id'], 'Size': int(size) if isinstance(size, str) and size.isdigit() else -1}
            if mime == SHORTCUT_MIME:
                target = (value.get('shortcutDetails') or {}).get('targetId')
                row['ID'] = (target if isinstance(target, str) and DRIVE_ID.fullmatch(target) else value['id']) + '\t' + value['id']
            if isinstance(value.get('sha256Checksum'), str):
                row['Hashes'] = {'sha256': value['sha256Checksum']}
            rows.append(row)
        rows.sort(key=lambda r: (r['Name'], r['ID']))
        if folder == INBOX_FOLDER:
            self.names = {}
            for r in rows:
                if not r['IsDir'] and '\t' not in r['ID']:
                    self.names.setdefault(r['Name'], []).append((r['ID'], r['Size']))
        raw = json.dumps(rows, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode()
        return raw, {'source': 'drive-api', 'folder_id': folder, 'fields': API_FIELDS}

    def fetch_inbox(self, name):
        """Read-only download of one inbox file by a name the listing showed exactly once."""
        hits = (self.names or {}).get(name, [])
        if len(hits) != 1:
            raise BatchError('FETCH_NAME_NOT_UNIQUE')
        ident, size = hits[0]
        if size < 0 or size > FETCH_MAX:
            raise BatchError('FETCH_TOO_LARGE')
        raw = self.call(self.drive.download, ident)
        if len(raw) > FETCH_MAX:
            raise BatchError('FETCH_TOO_LARGE')
        return raw

    def fetch_packet(self):
        """Read-only download of the pinned packet by its Drive ID, after checking it still sits in the inbox."""
        meta = self.call(self.drive.metadata, PACKET_ID, fields=API_FIELDS)
        size = meta.get('size')
        if meta.get('name') != PACKET_NAME or meta.get('parents') != [INBOX_FOLDER] or meta.get('trashed') \
                or not (isinstance(size, str) and size.isdigit()) or int(size) > FETCH_MAX:
            raise BatchError('PACKET_FETCH_UNEXPECTED')
        raw = self.call(self.drive.download, PACKET_ID)
        if len(raw) != int(size):
            raise BatchError('PACKET_FETCH_UNEXPECTED')
        return raw


def locate(names, by_name, item):
    found = sorted((f for name in names for f in by_name.get(name, [])), key=lambda f: f['id'])
    good = [f for f in found if f['sha256'] == item['sha256'] and f['bytes'] == item['bytes']]
    bad = [f for f in found if f not in good]
    repeated = [name for name in names if len(by_name.get(name, [])) > 1]
    status = 'MISMATCH' if bad else 'DUPLICATE_NAME' if repeated else 'VERIFIED' if good else 'MISSING'
    return {'status': status, 'expected_names': names, 'drive_ids': [f['id'] for f in good],
            'names': [f['name'] for f in good],
            'conflicts': [{'id': f['id'], 'name': f['name'], 'bytes': f['bytes'], 'sha256': f['sha256']}
                          for f in (found if repeated else bad)]}


def friday_registry(episode, item, probe, inbox, fetch):
    """The feed may carry the publish-only successor of the pinned Friday registry."""
    pattern = re.compile(re.escape(probe).replace('0' * 16, '([0-9a-f]{16})', 1))
    candidates = [f for f in inbox if pattern.fullmatch(f['name'])]
    if not candidates:
        return None
    if len({f['name'] for f in candidates}) != len(candidates):
        return {'status': 'DUPLICATE_NAME', 'expected_names': [probe], 'drive_ids': [], 'names': [],
                'conflicts': [{'id': f['id'], 'name': f['name'], 'bytes': f['bytes'], 'sha256': f['sha256']}
                              for f in sorted(candidates, key=lambda f: f['id'])]}
    if fetch is None:
        return {'status': 'REGISTRY_NOT_READ', 'expected_names': [probe], 'drive_ids': [], 'names': [],
                'conflicts': [{'id': f['id'], 'name': f['name'], 'bytes': f['bytes'], 'sha256': f['sha256']}
                              for f in candidates]}
    raws = []
    for f in candidates:
        raw = fetch(f['name'])
        digest = sha256_bytes(raw)
        if digest != f['sha256'] or len(raw) != f['bytes'] or pattern.fullmatch(f['name']).group(1) != digest[:16]:
            raise BatchError('REGISTRY_CANDIDATE_DRIFT ' + f['name'])
        raws.append(base64.b64encode(raw).decode())
    verdict = contract({'mode': 'registry', 'episode': episode, 'sha256': item['sha256'], 'bytes': item['bytes'],
                        'candidates': raws}).get('compatible')
    if not isinstance(verdict, list) or len(verdict) != len(candidates):
        raise BatchError('CONTRACT_REGISTRY_INVALID')
    good = [f for f, ok in zip(candidates, verdict) if ok is True]
    rest = [f for f, ok in zip(candidates, verdict) if ok is not True]
    return {'status': 'VERIFIED_FRIDAY_PUBLISH' if good and not rest else 'MISMATCH',
            'expected_names': [probe], 'drive_ids': [f['id'] for f in good], 'names': [f['name'] for f in good],
            'conflicts': [{'id': f['id'], 'name': f['name'], 'bytes': f['bytes'], 'sha256': f['sha256']} for f in rest]}


def check_packet(episode, brief, inbox, fetch):
    """The pinned packet, read by its ID, must name this episode in phase writing."""
    rows = [f for f in inbox if f['name'] == PACKET_NAME]
    out = {'drive_id': PACKET_ID, 'found_ids': sorted(f['id'] for f in rows)}
    if len(rows) != 1:
        return {**out, 'status': 'PACKET_DUPLICATE' if rows else 'PACKET_MISSING'}
    row = rows[0]
    if row['id'] != PACKET_ID:
        return {**out, 'status': 'PACKET_ID_MISMATCH'}
    if row['bytes'] is None or row['bytes'] > FETCH_MAX or row['sha256'] is None:
        raise BatchError('PACKET_LISTING_INVALID')
    raw = fetch() if fetch else None
    if raw is None:
        return {**out, 'status': 'PACKET_NOT_READ'}
    if sha256_bytes(raw) != row['sha256'] or len(raw) != row['bytes']:
        raise BatchError('PACKET_DRIFT')
    verdict = contract({'mode': 'packet', 'packet': load_json(raw, 'PACKET')})
    if verdict.get('valid') is not True:
        raise BatchError('PACKET_INVALID ' + str(verdict.get('error')))
    packet = verdict['packet']
    out.update(sha256=row['sha256'], packet=packet)
    same = (packet['episode'] == episode and packet['air_date'] == brief['air_date']
            and packet['slot'] == brief['slot_type'] and brief.get('data_as_of') in (None, packet['data_as_of'])
            and packet['phase'] == 'writing')
    return {**out, 'status': 'VERIFIED' if same else 'PACKET_OTHER_BATCH'}


def _emit_batch_skip_alert(episode, skipped_count, total_count, items, *, state_root=None, notify=None):
    if skipped_count <= 0:
        return
    title = f'韭菜之聲｜drive-receive batch-receipt 本輪跳過部分項目（{episode}）'
    detail = '、'.join(items[:10])
    body = f'本輪 drive-feed batch-receipt（{episode}）跳過異常項目：狀態檔 {skipped_count}／{total_count}。項目：{detail}'
    try:
        if notify is not None:
            notify(title, body)
            return
        spec = importlib.util.spec_from_file_location('feed_status', Path(__file__).with_name('lib') / 'feed-status.py')
        feed_status = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(feed_status)
        root = Path(state_root) if state_root is not None else Path.home() / '.local/state/jcv-podcast/drive-feed'
        state_dir = root.parent if root.name == 'state' else root
        default_state = Path.home() / '.local/state/jcv-podcast/drive-feed'
        use_fallback = platform.system() == 'Darwin' and (state_dir == default_state or default_state in state_dir.parents)
        sent = feed_status.send_ops_alert(state_dir, title, body, formal_fallback=use_fallback)
        if 'notification_error' in sent:
            print(json.dumps({'status': 'BATCH_RECEIPT_ALERT_FAILED',
                              'config_source': sent.get('config_source'),
                              'error': sent['notification_error']}, ensure_ascii=False), file=sys.stderr)
        else:
            action = (sent.get('notification') or {}).get('action')
            if action in {'no_channel', 'no_channel_volume_unmounted', 'send_failed', 'config_invalid'}:
                print(json.dumps({'status': 'BATCH_RECEIPT_ALERT_UNSENT',
                                  'config_source': sent.get('config_source'),
                                  'notification': sent['notification']}, ensure_ascii=False), file=sys.stderr)
    except Exception as exc:
        print(json.dumps({'status': 'BATCH_RECEIPT_ALERT_ERROR', 'error': type(exc).__name__}, ensure_ascii=False), file=sys.stderr)


def check_handoff(state_root, episode, brief, packet_sha, brief_row, notify=None):
    """The feed writes the packet last and records it: the day's newest feed run for this slot must
    be DONE, for this episode, and must have written exactly the packet bytes Drive now holds; and
    one of the day's DONE runs for this episode must have read back this brief by Drive ID and SHA
    (a second Friday feed carries only new files, so the brief may come from the first)."""
    out = {'feed_state': str(state_root) if state_root is not None else None}
    if state_root is None:
        return {**out, 'status': 'FEED_STATE_NOT_READ'}
    root = Path(state_root)
    if not root.is_dir():
        raise BatchError('FEED_STATE_ROOT_MISSING')
    keys = [key.format(date=brief['air_date']) for key in FEED_KEYS[brief['slot_type']]]
    states = {}
    parse_errors = []
    for key in keys:
        path = root / (key + '.json')
        if os.path.lexists(path):
            try:
                state = load_json(path.read_bytes(), 'FEED_STATE')
                if not isinstance(state, dict):
                    raise BatchError('FEED_STATE_INVALID ' + key)
                states[key] = state
            except BatchError as error:
                parse_errors.append((key, error))
    out['runs'] = {key: state.get('status') for key, state in states.items()}
    latest = next((key for key in keys if key in states), None)
    if latest is None:
        if parse_errors:
            raise parse_errors[0][1]
        return {**out, 'status': 'FEED_STATE_MISSING'}
    for bad_key, bad_error in parse_errors:
        if keys.index(bad_key) < keys.index(latest):
            raise bad_error
    state = states[latest]
    upload = state.get('upload') if isinstance(state.get('upload'), dict) else {}
    # feed_number (Friday 1 or 2; a late first batch at 18:40 keeps 1) and transport identify which feed run handed off.
    out.update(latest=latest, feed_number=state.get('feed_number'), transport=upload.get('transport'),
               packet_raw_sha256=upload.get('packet_raw_sha256'))
    if state.get('status') != 'DONE' or upload.get('status') != 'DONE':
        if parse_errors:
            raise parse_errors[0][1]
        return {**out, 'status': 'FEED_NOT_DONE'}
    if state.get('date') != brief['air_date'] or state.get('slot') != brief['slot_type'] or upload.get('episode') != episode:
        if parse_errors:
            raise parse_errors[0][1]
        return {**out, 'status': 'FEED_OTHER_BATCH'}
    if upload.get('packet_id') != PACKET_ID or packet_sha is None or upload.get('packet_raw_sha256') != packet_sha:
        if parse_errors:
            raise parse_errors[0][1]
        return {**out, 'status': 'FEED_PACKET_MISMATCH'}
    delivered_by = []
    for key, run in states.items():
        done = run.get('upload') if isinstance(run.get('upload'), dict) else {}
        if run.get('status') != 'DONE' or done.get('status') != 'DONE' or done.get('episode') != episode:
            continue
        witnesses = done.get('verified_files') if isinstance(done.get('verified_files'), list) else []
        if any(isinstance(w, dict) and w.get('drive_id') in brief_row['drive_ids'] and w.get('sha256') == brief_row['sha256']
               and w.get('readback_sha256') == brief_row['sha256'] for w in witnesses):
            delivered_by.append(key)
    out['brief_delivered_by'] = delivered_by
    if not delivered_by:
        if parse_errors:
            raise parse_errors[0][1]
        return {**out, 'status': 'FEED_BRIEF_NOT_DELIVERED'}
    if parse_errors:
        out['skipped_feed_states'] = [{'key': bad_key, 'reason': str(bad_error)} for bad_key, bad_error in parse_errors]
        _emit_batch_skip_alert(
            episode,
            len(parse_errors),
            len(states) + len(parse_errors),
            [f'{bad_key}({bad_error})' for bad_key, bad_error in parse_errors],
            state_root=root,
            notify=notify,
        )
    return {**out, 'status': 'VERIFIED'}


def match(episode, slot, expected, inbox, methods, probe, tags=(), fetch=None):
    by_name, by_method, owners, rows = {}, {}, {}, []
    for f in inbox:
        by_name.setdefault(f['name'], []).append(f)
    for f in methods or []:
        by_method.setdefault(f['name'], []).append(f)
    for item in expected:
        if item['route'] == 'boundary':
            result = {'status': 'NOT_TRANSPORTED', 'expected_names': [], 'drive_ids': [], 'names': [], 'conflicts': []}
        elif item['route'] == 'method':
            if methods is None:
                result = {'status': 'METHOD_NOT_LISTED', 'expected_names': [item['path']], 'drive_ids': [],
                          'names': [], 'conflicts': []}
            else:
                result = locate([item['path']], by_method, item)
        elif item['route'] != 'inbox':
            result = {'status': 'UNSUPPORTED_ROUTE', 'expected_names': [], 'drive_ids': [], 'names': [], 'conflicts': []}
        else:
            prefix = episode.upper() + '-'
            names = [item['inbox_name']] + [prefix + tag + '-' + item['inbox_name'][len(prefix):] for tag in tags]
            for name in names:
                if name in owners:
                    raise BatchError('BRIEF_DRIVE_NAME_COLLISION')
                owners[name] = item['path']
            result = locate(names, by_name, item)
            if result['status'] == 'MISSING' and slot == 'fri' and item['path'] == 'episode-registry.json':
                result = friday_registry(episode, item, probe, inbox, fetch) or result
        rows.append({k: item[k] for k in ('role', 'path', 'bytes', 'sha256', 'route')} | result)
    return rows


def evaluate(episode, air_date, brief_path, listings, now, replay, tags=(), fetch=None, schema_root=OWN_PODCAST_ROOT,
             fetch_packet=None, feed_state=None):
    base = {'schema': SCHEMA, 'mode': 'replay' if replay else 'live', 'episode': episode, 'air_date': air_date,
            'folder_id': INBOX_FOLDER, 'method_folder_id': METHOD_FOLDER,
            'checked_at_utc': now.astimezone(datetime.timezone.utc).isoformat(),
            'checked_at_taipei': now.astimezone(TAIPEI).isoformat(), 'drive_writes': 0}
    if not Path(brief_path).is_file():
        return {**base, 'status': 'INCOMPLETE', 'complete': False,
                'brief': {'local_path': str(brief_path), 'status': 'NOT_PRODUCED'},
                'dispatch': {'eligible': False, 'reason': 'BRIEF_NOT_PRODUCED'}}
    brief, brief_item, inputs, probe = load_brief(brief_path, episode, air_date, schema_root)
    inbox_raw, inbox_source = listings['inbox']()
    inbox, shortcuts = parse_listing(inbox_raw)
    method_raw, method_source = listings['method']()
    methods = parse_listing(method_raw)[0] if method_raw is not None else None
    rows = match(episode, brief['slot_type'], [brief_item] + inputs, inbox, methods, probe, tags, fetch)
    brief_row, input_rows = rows[0], rows[1:]
    packet = check_packet(episode, brief, inbox, fetch_packet)
    handoff = check_handoff(feed_state, episode, brief, packet.get('sha256') if packet['status'] == 'VERIFIED' else None,
                            brief_row)
    missing = [{k: r[k] for k in ('role', 'path', 'route', 'bytes', 'sha256', 'status')} for r in input_rows
               if r['status'] in ('MISSING', 'METHOD_NOT_LISTED', 'REGISTRY_NOT_READ', 'UNSUPPORTED_ROUTE')]
    conflicts = [{k: r[k] for k in ('role', 'path', 'route', 'bytes', 'sha256', 'status', 'conflicts')}
                 for r in input_rows if r['status'] in ('MISMATCH', 'DUPLICATE_NAME')]
    arrived = all(r['status'] in VERIFIED or r['status'] == 'NOT_TRANSPORTED' for r in rows)
    complete = arrived and packet['status'] == 'VERIFIED' and handoff['status'] == 'VERIFIED'
    if complete:
        reason = 'REPLAY_ONLY' if replay else 'BATCH_COMPLETE'
    elif brief_row['status'] != 'VERIFIED':
        reason = 'BRIEF_NOT_ON_DRIVE'
    elif conflicts:
        reason = 'BATCH_CONFLICT'
    elif not arrived:
        reason = 'BATCH_INCOMPLETE'
    else:
        reason = 'PACKET_NOT_HANDED_OFF'
    batch_key = sha256_bytes(canonical({
        'episode': episode, 'brief_sha256': brief_item['sha256'],
        'inputs': sorted([i['path'], i['bytes'], i['sha256']] for i in inputs)}).encode())
    counted = [r for r in rows if r['status'] != 'NOT_TRANSPORTED']
    return {**base, 'phase': brief['phase'], 'slot_type': brief['slot_type'],
            'status': 'COMPLETE' if complete else 'INCOMPLETE', 'complete': complete,
            'batch_key': batch_key, 'name_tags': list(tags), 'schema_root': str(schema_root),
            'brief': {'local_path': str(brief_path), 'sha256': brief_item['sha256'], 'bytes': brief_item['bytes'],
                      **{k: brief_row[k] for k in ('status', 'expected_names', 'drive_ids', 'names', 'conflicts')}},
            'listing': {**inbox_source, 'sha256': sha256_bytes(inbox_raw), 'direct_files': len(inbox),
                        'with_sha256': sum(1 for f in inbox if f['sha256']), 'shortcuts_skipped': shortcuts},
            'method_listing': {**method_source, **({'sha256': sha256_bytes(method_raw), 'files': len(methods)}
                                                   if method_raw is not None else {})},
            'expected': len(counted), 'verified': sum(1 for r in counted if r['status'] in VERIFIED),
            'not_transported': [r['path'] for r in rows if r['status'] == 'NOT_TRANSPORTED'],
            'packet': packet, 'handoff': handoff, 'missing': missing, 'conflicts': conflicts, 'items': input_rows,
            'dispatch': {'eligible': complete and not replay, 'reason': reason}}


def _encode(value):
    # A lone surrogate (a name cut mid-pair) stays a valid JSON escape instead of failing the write.
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode('utf-8', 'backslashreplace')


def _sync_dir(folder):
    fd = os.open(folder, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def _staged(folder, data):
    """Complete, fsynced bytes under a private name, linked into place by the caller."""
    path = folder / ('.tmp-%d-%s' % (os.getpid(), os.urandom(6).hex()))
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    try:
        view = memoryview(data)
        while view:
            view = view[os.write(fd, view):]
        os.fsync(fd)
    except BaseException:
        os.close(fd)
        path.unlink()
        raise
    os.close(fd)
    return path


def _identities(path):
    """(st_dev, st_ino) of every folder on disk at or above path; parts not made yet are skipped."""
    ids = set()
    for part in (path, *path.parents):
        try:
            st = part.stat()
        except OSError:
            continue
        ids.add((st.st_dev, st.st_ino))
    return ids


def overlapping(out, other):
    """True when out and other are one folder or one holds the other, by name or by identity on disk.
    Identity catches spellings a name check cannot reduce, such as case on a case-insensitive volume
    or the /System/Volumes/Data firmlink on macOS."""
    if out == other or other in out.parents or out in other.parents:
        return True
    for inner, outer in ((out, other), (other, out)):
        try:
            st = outer.stat()
        except OSError:
            continue
        if (st.st_dev, st.st_ino) in _identities(inner):
            return True
    return False


def _ensure_dir(folder):
    """mkdir -p where each new entry is synced into its parent."""
    created = []
    probe = folder
    while not os.path.lexists(probe):
        created.append(probe)
        probe = probe.parent
    for path in reversed(created):
        with contextlib.suppress(FileExistsError):
            path.mkdir()
        _sync_dir(path.parent)


def publish(out_dir, receipt):
    """One new immutable receipt inside --out-dir, named by time, mode, status, content hash and a
    random suffix. Complete fsynced bytes are hard-linked into place, which never replaces an
    existing entry, then the directory is fsynced. Nothing here reads an earlier receipt.
    """
    root = Path(out_dir).resolve()
    episode = receipt.get('episode') if EPISODE.fullmatch(str(receipt.get('episode'))) else 'unknown'
    folder = root / episode
    _ensure_dir(folder)
    if folder.is_symlink() or not folder.is_dir() or folder.resolve() != folder or folder.parent != root:
        raise BatchError('OUT_DIR_ESCAPE')
    data = _encode(receipt)
    stamp = receipt['checked_at_utc'].replace(':', '').replace('-', '').split('.')[0].split('+')[0]
    staged = _staged(folder, data)
    try:
        for _ in range(3):
            target = folder / ('-'.join([stamp, receipt['mode'], receipt['status'].lower(), sha256_bytes(data)[:12],
                                         os.urandom(4).hex()]) + '.json')
            try:
                os.link(staged, target)
                break
            except FileExistsError:
                continue
        else:
            raise BatchError('RECEIPT_NAME_EXHAUSTED')
    finally:
        staged.unlink()
    _sync_dir(folder)
    return target


def error_receipt(episode, date, now, error, replay):
    return {'schema': SCHEMA, 'mode': 'replay' if replay else 'live', 'status': 'ERROR',
            'episode': episode if isinstance(episode, str) and EPISODE.fullmatch(episode) else None, 'air_date': date,
            'checked_at_utc': now.astimezone(datetime.timezone.utc).isoformat(),
            'checked_at_taipei': now.astimezone(TAIPEI).isoformat(),
            'complete': False, 'error': type(error).__name__ + ': ' + str(error),
            'dispatch': {'eligible': False, 'reason': 'ERROR'}, 'drive_writes': 0}


def valid_date(value):
    try:
        return DATE.fullmatch(value) is not None and datetime.date.fromisoformat(value).isoformat() == value
    except ValueError:
        return False


def main(argv=None, now=None, run=subprocess.run):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    target = parser.add_mutually_exclusive_group(required=True)
    target.add_argument('--brief', help='research brief path (cowork-brief/v1); needs --episode')
    target.add_argument('--podcast-root', help='podcast root; brief resolved via registry and --date')
    parser.add_argument('--date', help='Taipei air date YYYY-MM-DD (default: today in Taipei)')
    parser.add_argument('--episode')
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--listing', help='replay a saved rclone lsjson of the inbox (never dispatches)')
    source.add_argument('--rclone-remote', help='live read-only listings of the pinned folders, e.g. gdrive:')
    source.add_argument('--drive-api', action='store_true',
                        help='live read-only listings through the feed uploader and its default OAuth file (production)')
    parser.add_argument('--method-listing', help='replay only: saved rclone lsjson of the method folder')
    parser.add_argument('--packet', help='replay only: saved bytes of the inbox session-packet.json')
    parser.add_argument('--feed-state', help='drive-cycle --state-root of the feed (required live): proves its handoff')
    parser.add_argument('--name-tag', action='append', default=[],
                        help='replay only, repeatable: also accept EP<n>-<tag>-... names of a manual batch')
    parser.add_argument('--schema-root', help='podcast root whose tools/ validated the brief (default: --podcast-root, else this checkout)')
    parser.add_argument('--out-dir', required=True, help='immutable receipts go here, one folder per episode')
    # Test seam only (like the uploader's): a loopback fake Drive; allowed_endpoint refuses anything else.
    parser.add_argument('--api-base', help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    now = now or datetime.datetime.now(datetime.timezone.utc)
    date = args.date or now.astimezone(TAIPEI).date().isoformat()
    replay = args.listing is not None
    if not valid_date(date):
        parser.error('--date must be a real YYYY-MM-DD date')
    if (args.name_tag or args.method_listing is not None or args.packet is not None) and not replay:
        parser.error('--name-tag, --method-listing and --packet only work with --listing')
    if not replay and not args.feed_state:
        parser.error('--feed-state is required for a live check')
    out = Path(args.out_dir).resolve()
    guarded = [args.feed_state, args.podcast_root, args.schema_root or args.podcast_root or OWN_PODCAST_ROOT]
    if args.brief:
        brief = Path(args.brief).resolve()
        guarded.append(brief.parent)
        if brief.parent.name == 'cowork' and EPISODE.fullmatch(brief.parent.parent.name):
            guarded.append(brief.parents[2])  # the podcast root holding <episode>/cowork/<brief>
    if any(overlapping(out, Path(i).resolve()) for i in guarded if i):
        parser.error('--out-dir must lie outside the feed state, podcast root, schema root and brief folder')
    if not all(NAME_TAG.fullmatch(tag) for tag in args.name_tag):
        parser.error('--name-tag takes four digits')
    episode = args.episode
    try:
        if episode is not None and not EPISODE.fullmatch(episode):
            raise BatchError('EPISODE_INVALID')
        if args.podcast_root:
            root = Path(args.podcast_root)
            resolved = resolve_episode(root / 'episode-registry.json', date)
            if resolved is None:
                print(json.dumps({'schema': SCHEMA, 'status': 'NOT_DUE', 'date': date, 'drive_writes': 0,
                                  'exit': EXIT['NOT_DUE']}))
                return EXIT['NOT_DUE']
            if episode is not None and episode != resolved:
                raise BatchError('EPISODE_REGISTRY_MISMATCH')
            episode, brief_path = resolved, root / resolved / 'cowork' / 'brief.research.json'
        else:
            if episode is None:
                raise BatchError('EPISODE_REQUIRED_WITH_BRIEF')
            brief_path = Path(args.brief)
        if replay:
            listings = {'inbox': lambda: (Path(args.listing).read_bytes(), {'source': 'file', 'path': args.listing}),
                        'method': lambda: ((Path(args.method_listing).read_bytes(),
                                            {'source': 'file', 'path': args.method_listing})
                                           if args.method_listing is not None else (None, {'source': 'none'}))}
            fetch = None
            fetch_packet = (lambda: Path(args.packet).read_bytes()) if args.packet is not None else None
        elif args.drive_api:
            api = DriveApiSource(args.api_base)
            listings = {'inbox': lambda: api.listing(INBOX_FOLDER), 'method': lambda: api.listing(METHOD_FOLDER)}
            fetch, fetch_packet = api.fetch_inbox, api.fetch_packet
        else:
            def listing(folder):
                raw, command = list_folder(args.rclone_remote, folder, run)
                return raw, {'source': 'rclone', 'command': command}
            def inbox_listing():
                pinned_remote(args.rclone_remote, INBOX_FOLDER)
                verify_remote(args.rclone_remote, run)
                return listing(INBOX_FOLDER)
            listings = {'inbox': inbox_listing, 'method': lambda: listing(METHOD_FOLDER)}
            fetch = lambda name: fetch_inbox_file(args.rclone_remote, name, run)
            fetch_packet = lambda: fetch_packet_by_id(args.rclone_remote, run)
        schema_root = Path(args.schema_root or args.podcast_root or OWN_PODCAST_ROOT).resolve()
        receipt = evaluate(episode, date, brief_path, listings, now, replay, tuple(args.name_tag), fetch, schema_root,
                           fetch_packet, Path(args.feed_state) if args.feed_state else None)
    except Exception as error:  # every failure, expected or not, closes dispatch with an ERROR receipt
        receipt = error_receipt(episode, date, now, error, replay)
    try:
        receipt_path = str(publish(args.out_dir, receipt))
    except Exception as error:
        receipt = error_receipt(receipt.get('episode'), date, now, error, replay)
        receipt['error'] = 'PUBLISH_FAILED ' + receipt['error']
        receipt_path = None
    if receipt['status'] == 'ERROR':
        code = EXIT['ERROR']
    elif not receipt['complete']:
        code = EXIT['INCOMPLETE']
    elif replay:
        code = EXIT['REPLAY_COMPLETE']
    else:
        code = EXIT['DISPATCH']
    summary = {k: receipt.get(k) for k in ('schema', 'mode', 'status', 'episode', 'air_date', 'expected', 'verified',
                                           'batch_key', 'error', 'drive_writes')}
    summary['dispatch'] = {**receipt['dispatch'], 'now': code == EXIT['DISPATCH']}
    summary['missing'] = len(receipt.get('missing') or [])
    summary['conflicts'] = len(receipt.get('conflicts') or [])
    summary['not_transported'] = len(receipt.get('not_transported') or [])
    summary['receipt'] = receipt_path
    summary['exit'] = code
    print(json.dumps(summary, ensure_ascii=False))
    return code


if __name__ == '__main__':
    sys.exit(main())
