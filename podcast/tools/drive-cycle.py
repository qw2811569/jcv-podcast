#!/usr/bin/env python3
"""One Taipei Wednesday/Friday feed slot; no formal write or Notion access."""
import sys
sys.dont_write_bytecode = True
import argparse
import base64
from contextlib import contextmanager
import datetime
import errno
import fcntl
import hashlib
import importlib.util
import json
import os
import subprocess
import re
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
NODE = 'node'
TAIPEI = datetime.timezone(datetime.timedelta(hours=8))
METHOD_FOLDER = '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'
OPTIONAL_NEW_METHODS = {'app-card-rules.md', 'app-writing-rules.md', 'delivery-contract.md'}


def native_drive():
    # Reuse the existing read-only Apps transport; never add a second Drive route.
    spec = importlib.util.spec_from_file_location('drive_native_adapter',
        Path(__file__).parent / 'lib/drive-native-adapter.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.NativeDrive()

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


def first_feed(state_root, date):
    """Only a proved pre-upload stop or absence permits a late first delivery."""
    state = Path(state_root) / (date + '-fri-1.json')
    claimed = any(p.exists() or p.is_symlink() for p in (
        Path(state_root) / (date + '-fri-1' + suffix) for suffix in
        ('.prepare-resume-claim.json', '.before-prepare-resume.json', '.prepare-resume-request.json')))
    if state.is_symlink():
        raise ValueError('FIRST_FEED_STATE_UNSAFE')
    if not state.exists():
        if claimed:
            raise ValueError('FIRST_FEED_RESUME_REQUIRES_READBACK')
        return None, None
    if not state.is_file():
        raise ValueError('FIRST_FEED_STATE_UNSAFE')
    first = json.loads(state.read_bytes())
    if first.get('date') != date or first.get('slot') != 'fri' or first.get('feed_number') != 1:
        raise ValueError('FIRST_FEED_IDENTITY_INVALID')
    if first.get('status') != 'DONE' and (first.get('resume') or claimed):
        raise ValueError('FIRST_FEED_RESUME_REQUIRES_READBACK')
    if first.get('status') == 'STOPPED' and first.get('stage') in {'prepare', 'method_preflight'} and 'upload' not in first:
        return None, None
    if first.get('status') != 'DONE':
        raise ValueError('FIRST_FEED_UPLOAD_UNKNOWN_REQUIRES_READBACK')
    ready = first['preparation']
    reverify_stored_upload(ready, first['upload'])
    final = Path(first['upload']['final_manifest_path'])
    manifest = json.loads(final.read_bytes())
    if manifest.get('feed_number') != 1:
        raise ValueError('FIRST_FEED_IDENTITY_INVALID')
    return ready['episode'], str(final)


def market_closure(date):
    module = (ROOT / 'podcast/tools/lib/market-closure.mjs').as_uri()
    result = subprocess.run([NODE, '--input-type=module', '-e',
        'import {confirmedDualMarketClosure} from ' + json.dumps(module) + ';'
        'console.log(JSON.stringify(confirmedDualMarketClosure(process.argv[1])))', date],
        capture_output=True, text=True, timeout=10, check=True)
    return json.loads(result.stdout)


def no_slot_receipt(now):
    local = now.astimezone(TAIPEI)
    date = local.date().isoformat()
    reason = 'NON_FEED_DAY' if local.weekday() not in (2, 4) else 'BEFORE_FEED_TIME'
    closure = market_closure(date) if local.weekday() in (2, 4) else None
    if slot_for(now) is not None and closure is None:
        return None
    return {'status': 'MARKET_CLOSED' if closure else 'NO_SLOT', 'reason': closure or reason,
            'date': date, 'date_label': local.strftime('%Y-%m-%d(%a)'), 'external_mutations': 0}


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
        if result.get('status') != 'CAPACITY' or result.get('pre_execution') is not True \
                or result.get('external_mutations') != 0:
            break
    return {'status': 'STOPPED', 'reason': 'model failed or external mutation not proven absent',
            'model_attempts': history}


def pre_execution_capacity(raw):
    """Only a complete pre-item capacity failure proves the agent made no tool call.

    The last event must be the capacity turn.failed. Before it only one leading
    thread.started, one turn.started and capacity diagnostics may appear; a later
    turn, item or any trailing event is not proof and must not open a fallback model.
    """
    try:
        events = [json.loads(line) for line in raw.splitlines() if line.strip()]
    except json.JSONDecodeError:
        return False
    if not events or any(not isinstance(event, dict) for event in events):
        return False
    def capacity(message):
        return isinstance(message, str) and 'at capacity' in message.lower()
    failed = events[-1]
    if failed.get('type') != 'turn.failed' or not isinstance(failed.get('error'), dict) \
            or not capacity(failed['error'].get('message')):
        return False
    prefix = events[:-1]
    for event_type in ('thread.started', 'turn.started'):
        if prefix and prefix[0].get('type') == event_type:
            prefix = prefix[1:]
    return all(event.get('type') == 'error' and capacity(event.get('message')) for event in prefix)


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
    # Preflight plan per method ID: every pre-write raw must be its before SHA, and only
    # an `update` plan may write. A `reuse` plan therefore cannot hide a write.
    method_plan = {row['file_id']: row for row in (ready.get('method_plan') or {}).get('methods', [])
                   if row.get('file_id') in expected and expected[row['file_id']]['folder_id'] == METHOD_FOLDER}
    verified, metadata, listings, mutations, before_raw = set(), {}, {}, set(), set()
    # Metadata scope (name, parents, MIME, size) a before raw was checked against; a newer
    # metadata event that differs voids that before raw for any later write.
    before_scope = {}
    def scope_of(meta):
        return (meta.get('title') or meta.get('name'), meta.get('parent_ids'), meta.get('mime_type'), str(meta.get('size')))
    pending_scans = {}
    # Last complete listing per folder in this trace; unlike `listings` it survives a
    # relist in progress, so a relist may restart just above that proven count.
    proven_listings = {}
    created_files, pending_readbacks = set(), set()
    verified_folders, created_folders = set(), set()
    # Ordered accepted write calls; the receipt's optional per-call detail must equal these.
    mutation_events = []
    packet_complete = False
    packet_read_back = False  # the packet's final raw readback must be the last event
    events = trace.get('events')
    if not isinstance(events, list) or not events:
        raise ValueError('UPLOAD_EVENTS_EMPTY')
    for event in events:
        if not isinstance(event, dict) or not isinstance(event.get('arguments'), dict) or not isinstance(event.get('result', {}), dict):
            raise ValueError('EVENT_ENVELOPE_INVALID')
        tool, args = event.get('tool'), event['arguments']
        if packet_read_back and tool not in MUTATION_TOOLS:
            raise ValueError('PACKET_FINAL_READBACK_NOT_LAST')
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
            if ident in before_raw and scope_of(value) != before_scope.get(ident):
                before_raw.discard(ident)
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
            if not write_reply_verified(event, ident):
                # An unknown, failed or other-ID reply is an attempted write, never a verified one.
                raise ValueError('EVENT_MUTATION_REPLY_UNVERIFIED')
            created_folders.add(ident)
            mutation_events.append(event)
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
            elif ident != packet_id and final.get('feed_number') == 2 and not status_projection(row):
                raise ValueError('SECOND_FEED_IMMUTABLE_SOURCE_UPDATE')
            elif ident != packet_id and row['folder_id'] != '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW' and row.get('source') != 'generated routing note' and not status_projection(row):
                raise ValueError('EVENT_IMMUTABLE_SOURCE_UPDATE')
            if args.get('file_uri') != row['local_path'] or args.get('mime_type') != row['mime_type'] \
                    or any(args.get(key) for key in ('name', 'addParents', 'removeParents')) \
                    or (tool.endswith('update_file') and args.get('parent_folder_id')):
                raise ValueError('EVENT_MUTATION_BYTES_OR_SCOPE_MISMATCH')
            if not write_reply_verified(event, ident):
                # Readback cannot upgrade an unknown, failed or other-ID write reply to DONE.
                raise ValueError('EVENT_MUTATION_REPLY_UNVERIFIED')
            planned = method_plan.get(ident)
            if planned is not None and planned.get('operation') != 'update':
                # A method may only be written when preflight planned an update of this ID.
                raise ValueError('EVENT_METHOD_ACTION_NOT_PLANNED')
            if ident == packet_id: packet_complete = True
            mutations.add(ident)
            mutation_events.append(event)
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
            planned = method_plan.get(ident)
            if planned is not None and ident not in mutations and hashlib.sha256(content).hexdigest() != planned.get('before_sha256'):
                raise ValueError('EVENT_METHOD_BEFORE_RAW_NOT_PLANNED')
            if ident == packet_id and ident not in mutations and final.get('feed_number') == 2 and hashlib.sha256(content).hexdigest() != final.get('previous_feed_packet_sha256'):
                raise ValueError('SECOND_FEED_IMMEDIATE_BEFORE_PACKET_CHANGED')
            before_raw.add(ident)
            before_scope[ident] = scope_of(meta)
            if len(content) != row['bytes'] or hashlib.sha256(content).hexdigest() != row['sha256']:
                # Before raw is preserved for an allowed update, never counted as final readback.
                if ident not in mutations and (ident == packet_id or row['folder_id'] == '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'
                                               or row.get('source') == 'generated routing note' or status_projection(row)):
                    continue
                raise ValueError('EVENT_RAW_BYTES_MISMATCH')
            if early_created:
                verified.discard(ident)
                pending_readbacks.add(ident)
            elif ident != packet_id or (dependencies <= verified and verified_folders == set(card_folders)):
                verified.add(ident)
                if ident == packet_id: packet_complete = packet_read_back = True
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
    if any(row.get('operation') == 'update' and ident not in mutations for ident, row in method_plan.items()):
        raise ValueError('EVENT_METHOD_PLANNED_UPDATE_MISSING')
    if verified != set(expected) or verified_folders != set(card_folders) \
            or type(delivered['external_mutations']) is not int \
            or delivered['external_mutations'] != len(mutations) + len(created_folders):
        raise ValueError('EVENT_READBACK_OR_MUTATION_COUNT_INCOMPLETE')
    return mutation_events


MUTATION_TOOLS = {'google_drive.create_folder', 'google_drive.upload_file', 'google_drive.update_file'}
_ABSENT = object()


def write_reply_verified(event, ident):
    """A write counts as returned only if every layer of the reply agrees on success and identity.

    Required: no event `error`, result `isError` exactly False, structuredContent.id ==
    ident. The result itself and every nested structuredContent layer (any depth) that
    states success/isError/error/id must not contradict that; a non-object nested layer
    is ambiguous. Readback never upgrades such a reply.
    """
    result = event.get('result')
    if 'error' in event or not isinstance(result, dict) or result.get('isError') is not False:
        return False
    payload = result.get('structuredContent')
    if not isinstance(payload, dict) or payload.get('id') != ident:
        return False
    layer, depth = result, 0
    while True:
        if ('success' in layer and layer['success'] is not True) or ('isError' in layer and layer['isError'] is not False) \
                or layer.get('error') or ('id' in layer and layer['id'] != ident):
            return False
        if 'structuredContent' not in layer:
            return True
        layer, depth = layer['structuredContent'], depth + 1
        if not isinstance(layer, dict) or depth > 8:
            return False


def receipt_mutation_claim(delivered):
    """Type the receipt's own write accounting before any event is replayed.

    Accepted shapes: the canonical non-negative JSON integer `external_mutations`,
    or the observed per-call list in `external_mutations` plus a separate integer
    `external_mutation_count` (also `external_mutations_detail` beside an integer).
    Neither shape is trusted alone: verify_upload_events derives the count from the
    SHA-bound events, and every listed call must equal one accepted write event.
    """
    def count(value):
        return type(value) is int and value >= 0  # bool, null, str and negatives are not counts
    claimed = delivered.get('external_mutations')
    separate = delivered.get('external_mutation_count', _ABSENT)
    detail = delivered.get('external_mutations_detail', _ABSENT)
    if isinstance(claimed, list):
        if detail is not _ABSENT:
            raise ValueError('EXTERNAL_MUTATION_DETAIL_CONFLICT')
        detail, claimed = claimed, separate
        if not count(claimed):
            raise ValueError('EXTERNAL_MUTATION_COUNT_MISSING')
    elif not count(claimed):
        raise ValueError('EXTERNAL_MUTATION_COUNT_MISSING')
    elif separate is not _ABSENT and (not count(separate) or separate != claimed):
        raise ValueError('EXTERNAL_MUTATION_COUNT_CONFLICT')
    if detail is _ABSENT:
        return claimed, None
    if not isinstance(detail, list) or len(detail) != claimed:
        raise ValueError('EXTERNAL_MUTATION_DETAIL_COUNT_MISMATCH')
    for item in detail:
        # Only a returned, non-error reply can be certified; unknown/failed calls STOP.
        if not isinstance(item, dict) or set(item) != {'tool', 'arguments', 'status', 'result'} \
                or item['tool'] not in MUTATION_TOOLS or item['status'] != 'RETURNED' \
                or not isinstance(item['arguments'], dict) or not isinstance(item['result'], dict) \
                or item['result'].get('isError') is not False:
            raise ValueError('EXTERNAL_MUTATION_DETAIL_UNVERIFIED')
    return claimed, detail


def match_mutation_detail(detail, events):
    """Bind each listed write, in order, to the exact accepted event envelope."""
    def canonical(value):
        return json.dumps(value, sort_keys=True, ensure_ascii=False)
    if len(detail) != len(events):
        raise ValueError('EXTERNAL_MUTATION_DETAIL_EVENT_MISMATCH')
    for item, event in zip(detail, events):
        if 'error' in event or not isinstance(event.get('result'), dict) or item['tool'] != event['tool'] \
                or canonical(item['arguments']) != canonical(event['arguments']) \
                or canonical(item['result']) != canonical(event['result']):
            raise ValueError('EXTERNAL_MUTATION_DETAIL_EVENT_MISMATCH')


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
        drive = read(native_drive)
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
    if manifest.get('feed_number') == 2:
        # Refuse a packet changed by recording/adoption or another writer since feed 1.
        drive = read_only(native_drive)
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


def verify_upload_receipt(ready, delivered, receipt_source=None):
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
                or witness.get('drive_id') != selected[expected['file_name']]['file_id'] \
                or witness.get('before_sha256') != selected[expected['file_name']]['before_sha256'] \
                or witness.get('file_name') != expected['file_name'] or witness.get('bytes') != expected['bytes'] \
                or witness.get('sha256') != expected['sha256'] or witness.get('readback_sha256') != expected['sha256']:
            raise ValueError('METHOD_READBACK_INCOMPLETE')
    packet = final['files'][-1]
    if not packet.get('publish_last') or packet.get('file_id') != delivered['packet_id'] \
            or delivered.get('packet_raw_sha256') != packet['sha256']:
        raise ValueError('PACKET_LAST_READBACK_MISMATCH')
    count, detail = receipt_mutation_claim(delivered)
    accepted = verify_upload_events(ready, {**delivered, 'external_mutations': count}, final)
    if detail is not None:
        match_mutation_detail(detail, accepted)
    accepted = dict(delivered)
    if detail is not None:
        # One integer type for session/accounting/first-feed/recovery consumers; the
        # original per-call detail stays beside it for re-verification.
        accepted.update(external_mutations=count, external_mutation_count=count,
                        external_mutations_detail=detail)
    if receipt_source is not None:
        # Controller-observed path/SHA of the frozen receipt; never a producer-supplied value.
        accepted['original_receipt'] = receipt_source
    elif 'original_receipt' in delivered:
        raise ValueError('ORIGINAL_RECEIPT_REQUIRES_CONTROLLER_SOURCE')
    return accepted


def reverify_stored_upload(ready, upload):
    """Re-verify a persisted DONE from the original receipt bytes bound by SHA."""
    source = upload.get('original_receipt')
    if source is None:
        if 'external_mutations_detail' in upload:
            raise ValueError('STORED_UPLOAD_ORIGINAL_RECEIPT_MISSING')
        return verify_upload_receipt(ready, upload)  # pre-#208 state: unchanged legacy check
    if not isinstance(source, dict) or set(source) != {'path', 'sha256'}:
        raise ValueError('STORED_UPLOAD_ORIGINAL_RECEIPT_INVALID')
    path = Path(source['path'])
    if not path.is_absolute() or any(p.is_symlink() for p in (path, *path.parents)) or not path.is_file():
        raise ValueError('STORED_UPLOAD_ORIGINAL_RECEIPT_UNSAFE')
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != source['sha256']:
        raise ValueError('STORED_UPLOAD_ORIGINAL_RECEIPT_SHA_MISMATCH')
    again = verify_upload_receipt(ready, json.loads(raw), {'path': source['path'], 'sha256': source['sha256']})
    if {k: v for k, v in upload.items() if k != 'model_attempts'} != again:
        raise ValueError('STORED_UPLOAD_DIFFERS_FROM_ORIGINAL_RECEIPT')
    return again


def execute_slot(now, state_root, prepare, upload):
    """Persist the slot intent before any uploader can mutate Drive."""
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
    def preparation():
        if kind == 'wed':
            return prepare(date, kind)
        # Preserve pre-upgrade terminal/unknown state; never use a new key to reset an attempt.
        if (Path(state_root) / f'{date}-fri.json').exists():
            raise ValueError('LEGACY_FRIDAY_STATE_REQUIRES_READBACK')
        if number == 1:
            return prepare(date, kind, feed_number=1)
        episode, manifest = first_feed(state_root, date)
        if episode is None:
            identity.update(feed_number=1, fallback_first=True)
            return prepare(date, kind, feed_number=1, attempt_key=key + '-first')
        result = prepare(date, kind, feed_number=2, previous_manifest=manifest, expected_episode=episode)
        if result.get('episode') != episode:
            raise ValueError('SECOND_FEED_EPISODE_CHANGED')
        return result
    return execute_once(state_root, key, identity, preparation, upload)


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


def publish_new_file(target, raw):
    """Publish complete fsynced bytes under a new name; FileExistsError if it exists.

    Atomic for this one name only (hard link of a scratch file): readers see no file or
    the whole file. A sequence of several files is NOT atomic; callers mark progress.
    """
    with tempfile.NamedTemporaryFile(dir=target.parent, prefix='.' + target.name + '.', suffix='.tmp',
                                     delete=False) as output:
        output.write(raw); output.flush(); os.fsync(output.fileno())
    try:
        os.link(output.name, target)
    finally:
        os.unlink(output.name)
    sync_directory(target.parent)


def replace_file(target, raw):
    """Replace one file's whole content atomically (same-directory rename)."""
    with tempfile.NamedTemporaryFile(dir=target.parent, prefix='.' + target.name + '.', suffix='.tmp',
                                     delete=False) as output:
        output.write(raw); output.flush(); os.fsync(output.fileno())
    os.replace(output.name, target)
    sync_directory(target.parent)


def finalize_recovery_audit(root, key, state_raw):
    """Resume an interrupted commit: the state already holds the DONE the audit pointed at."""
    recovery = json.loads(state_raw).get('recovery')
    audit = Path(recovery['audit']) if isinstance(recovery, dict) and isinstance(recovery.get('audit'), str) else None
    if audit is None or audit.parent != root or audit.is_symlink() or not audit.is_file():
        return
    value = json.loads(audit.read_bytes())
    if value.get('status') == 'COMMITTING' and value.get('key') == key \
            and value.get('committed_state_sha256') == hashlib.sha256(state_raw).hexdigest():
        replace_file(audit, (json.dumps({**value, 'status': 'DONE'}, ensure_ascii=False, indent=2) + '\n').encode())


def mark_interrupted_recovery_audits(root, key, state_raw):
    """The state is not DONE, so any COMMITTING audit never committed; label it as such."""
    current = hashlib.sha256(state_raw).hexdigest()
    for audit in sorted(root.glob(f'{key}.readback-*.json')):
        if audit.is_symlink() or not audit.is_file():
            continue
        value = json.loads(audit.read_bytes())
        if value.get('status') == 'COMMITTING' and value.get('committed_state_sha256') != current:
            replace_file(audit, (json.dumps({**value, 'status': 'INTERRUPTED', 'observed_state_sha256': current},
                                            ensure_ascii=False, indent=2) + '\n').encode())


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
    with frozen.open('xb') as output:
        output.write(history.path.read_bytes())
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


def run_preparation(identity, prepare, upload, save, history=None):
    ready = None
    stage = 'prepare'
    try:
        ready = history.run(stage, prepare) if history else prepare()
        if ready.get('status') not in {'READY', 'READY_PARTIAL'}:
            return save({'status': 'STOPPED', **identity, 'stage': stage,
                         'reason': ready.get('reason', 'preparation did not return a ready packet'), 'preparation': ready})
        stage = 'method_preflight'
        ready = history.run(stage, lambda: preflight_upload(ready), missing=ready.get('gaps', [])) if history else preflight_upload(ready)
        stage = 'upload'
        def deliver():
            nonlocal ready
            # The scheduler also accepts non-Drive callbacks with no manifest.
            # They keep local history; the real preflight still requires and pins
            # a manifest before any Drive upload can reach this point.
            if history and 'manifest' in ready and not identity.get('replay'):
                ready = attach_feed_status(ready, history)
            save({'status': 'UPLOAD_INTENT_UNKNOWN', **identity, 'stage': stage, 'preparation': ready})
            return upload(ready)
        delivered = history.run(stage, deliver, missing=ready.get('gaps', []), unknown_write=True) if history else deliver()
        if delivered.get('status') != 'DONE' or delivered.get('episode') != ready.get('episode'):
            return save({'status': 'STOPPED', **identity, 'stage': stage,
                         'reason': 'upload did not prove same-episode DONE; inspect external readback', 'preparation': ready,
                         'upload': delivered})
        return save({'status': 'DONE', **identity, 'preparation': ready, 'upload': delivered})
    except Exception as error:
        return save({'status': 'STOPPED', **identity, 'stage': stage,
                     'reason': f'{type(error).__name__}: {error}', 'preparation': ready})


def execute_once(state_root, key, identity, prepare, upload):
    """One persistent intent per natural slot or approved replay, including unknown outcomes."""
    root = Path(state_root)
    root.mkdir(parents=True, exist_ok=True)
    state_file = root / (key + '.json')
    with writer_lock(root, key) as acquired:
        if not acquired:
            return {'status': 'BUSY', **identity}
        if state_file.exists():
            previous = json.loads(state_file.read_text())
            return {'status': 'ALREADY_DONE' if previous.get('status') == 'DONE' else 'ALREADY_STOPPED',
                    **identity, 'previous': previous}

        history = feed_status.FeedStatus(root, date=identity.get('date') or datetime.datetime.now(TAIPEI).date().isoformat(),
                                        slot=identity.get('slot'), episode=identity.get('episode'))
        return run_preparation(identity, prepare, upload, lambda value: save_intent(state_file, value), history)


def pinned_bytes(binding, limit=4 * 1024 * 1024):
    path = Path(binding['path'])
    if not path.is_absolute() or any(p.is_symlink() for p in (path, *path.parents)) or not path.is_file():
        raise ValueError('RESUME_EVIDENCE_PATH_UNSAFE')
    with path.open('rb') as source:
        raw = source.read(limit + 1)
    if len(raw) > limit or hashlib.sha256(raw).hexdigest() != binding['sha256']:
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
    snapshot = json.loads(pinned_bytes(request['snapshot'], 400 * 1024 * 1024))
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
            pinned_bytes(request['snapshot'], 400 * 1024 * 1024)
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
    if not re.fullmatch(r'(?:\d{4}-\d{2}-\d{2}-(?:wed|fri(?:-[12])?)|ep68-2026-10-30-replay)', key):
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
            finalize_recovery_audit(root, key, original)
            return {'status': 'ALREADY_DONE', 'previous': previous}
        if previous.get('status') not in {'STOPPED', 'UPLOAD_INTENT_UNKNOWN'} or not previous.get('preparation'):
            raise ValueError('RECOVERY_BOUND_PREPARATION_REQUIRED')
        mark_interrupted_recovery_audits(root, key, original)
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
            delivered = verify_upload_receipt(ready, json.loads(raw),
                                              {'path': str(path.resolve()), 'sha256': expected_sha})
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
        retained = root / (key + '.before-readback.json')
        if result['status'] == 'DONE' and (retained.exists() or retained.is_symlink()) \
                and (retained.is_symlink() or not retained.is_file() or retained.read_bytes() != original):
            # Decide before any audit is written: a conflicting retained original is never DONE.
            result.update(status='STOPPED', reason='ValueError: RECOVERY_ORIGINAL_STATE_CHANGED')
            for name in ('receipt', 'receipt_sha256'):
                result.pop(name, None)
        # Retain each read-only attempt. Failure leaves the original intent byte-for-byte.
        # Each file below is published or replaced atomically on its own; the sequence is
        # not. Until the state replace has happened the audit says COMMITTING and is bound
        # to the target state SHA, so an interruption never leaves a DONE audit beside a
        # non-DONE state. The lock file is never replaced (same inode).
        dump = lambda value: (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()
        number = 1
        while (root / f'{key}.readback-{number}.json').exists() or (root / f'{key}.readback-{number}.json').is_symlink():
            number += 1
        audit = root / f'{key}.readback-{number}.json'
        if result['status'] != 'DONE':
            publish_new_file(audit, dump(result))
            return result
        if not retained.exists():
            publish_new_file(retained, original)
        completed = dump({**previous, 'status': 'DONE', 'upload': delivered,
                          'recovery': {**result, 'audit': str(audit), 'original_state': str(retained)}})
        committed = hashlib.sha256(completed).hexdigest()
        publish_new_file(audit, dump({**result, 'status': 'COMMITTING', 'committed_state_sha256': committed}))
        replace_file(state_file, completed)
        replace_file(audit, dump({**result, 'committed_state_sha256': committed}))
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
    expected = {'instance/name': 'jcv-code-dev', 'project/project-id': 'serious-courage-498515-g0'}
    for key, value in expected.items():
        request = urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/' + key,
                                         headers={'Metadata-Flavor': 'Google'})
        with urllib.request.urlopen(request, timeout=5) as response:
            if response.read().decode() != value:
                raise ValueError('DEVELOPMENT_HOST_REQUIRED')


def alert_friday_stop(result, *, coordination=Path('/home/chenkuichen/app/test/.tmp/session-coordination.md'),
                      notification_root=Path('/home/chenkuichen/app/jcv-podcast/podcast'), runner=subprocess.run):
    if result.get('slot') != 'fri' or result.get('status') not in {'STOPPED', 'ALREADY_STOPPED'}:
        return None
    stopped = result.get('previous', result)
    reason = stopped.get('reason', 'UNKNOWN_STOP_REASON')
    episode = (stopped.get('preparation') or {}).get('episode', 'unknown')
    key = f"{result['date']}-fri-{result.get('feed_number', '?')}"
    body = f"{episode} {key} stage={stopped.get('stage', 'unknown')} reason={reason}"
    # One line per observation; preserve the original terminal state and failed notification evidence.
    line = ' '.join(body.splitlines())
    receipt = {'status': 'FRIDAY_FEED_STOPPED', 'key': key, 'reason': reason}
    try:
        with coordination.open('a') as output:
            output.write('podcast:drive-feed STOPPED ' + line + '\n')
            output.flush(); os.fsync(output.fileno())
        receipt['coordination'] = 'APPENDED'
    except OSError as error:
        receipt['coordination_error'] = type(error).__name__
    module = (ROOT / 'podcast/tools/send-ops-alert.mjs').as_uri()
    script = ('import {sendOpsAlert} from ' + json.dumps(module) + ';'
              'console.log(JSON.stringify(await sendOpsAlert({podcastDir:process.argv[1],'
              'title:"週五放料 STOPPED",body:process.argv[2]})))')
    try:
        sent = runner([NODE, '--input-type=module', '-e', script, str(notification_root), line],
                      capture_output=True, text=True, timeout=30, check=True)
        receipt['notification'] = json.loads(sent.stdout)
    except (OSError, subprocess.SubprocessError, ValueError) as error:
        receipt['notification_error'] = type(error).__name__
    print(json.dumps(receipt, ensure_ascii=False), file=sys.stderr)
    return receipt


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
    args = parser.parse_args(argv)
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
        print(json.dumps(result, ensure_ascii=False))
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
    now = datetime.datetime.now(datetime.timezone.utc)
    local = now.astimezone(TAIPEI)
    slot = slot_for(now)
    history = feed_status.FeedStatus(args.state_root, date=local.date().isoformat(), slot=slot[1] if slot else None)
    history.run('environment', require_development_host)
    if not args.replay_manifest and not args.resume_prepare_key and no_slot_receipt(now) is not None:
        result = execute_slot(now, args.state_root, None, None)
        print(json.dumps(result, ensure_ascii=False))
        return 0
    bridge = repo / 'podcast/tools/lib/drive-session/bridge-exec.mjs'
    template = repo / 'deploy/briefs/podcast-drive-feed.md'
    def dependencies():
        workspace = roots.resolve_workspace_root(repo/'podcast')
        launcher = workspace/'scripts/launch-codex.sh'
        adapter = workspace/'scripts/lib/provider-identity-from-output.mjs'
        for required in (bridge, template, launcher, adapter):
            if not required.is_file():
                raise SystemExit(f'FIXED_DEPENDENCY_MISSING: {required}')
        return workspace, launcher, adapter
    workspace, launcher, adapter = history.run('environment', dependencies)
    replay = replay_ready(args.replay_manifest, args.replay_manifest_sha256) if args.replay_manifest else None
    args.run_root.mkdir(parents=True, exist_ok=True)
    if replay:
        replay_run = args.run_root / 'ep68-2026-10-30-replay'
        # Model attempt directories remain under this fixed root, never reset for new hashes.
        replay_run.mkdir(exist_ok=True)
        replay['run'] = str(replay_run)

    def prepare(date, slot, feed_number=1, previous_manifest=None, expected_episode=None, attempt_key=None):
        run = args.run_root / (attempt_key or (f'{date}-{slot}' + (f'-{feed_number}' if slot == 'fri' else '')))
        run.mkdir(parents=True, exist_ok=True)
        command = ['python3', str(repo / 'podcast/tools/wait-drive-session.py'),
                   '--bridge-exec', str(bridge), '--root', str(run),
                   '--method-root', str(repo / 'podcast'), '--episode', expected_episode or 'auto', '--air-date', date, '--slot', slot, '--feed-number', str(feed_number),
                   '--feed-status-root', str(args.state_root)]
        if attempt_key:
            command.append('--late-first')
        if previous_manifest:
            command += ['--previous-manifest', previous_manifest]
        result = subprocess.run(command, capture_output=True, text=True, timeout=5700)
        (run / 'preparation.log').write_text(result.stdout + result.stderr)
        lines = [line for line in result.stdout.splitlines() if line.startswith('{')]
        pointer = json.loads(lines[-1]) if lines else {}
        if result.returncode != 0 or pointer.get('status') not in {'READY', 'READY_PARTIAL'}:
            return {'status': 'STOPPED', 'reason': pointer.get('reason', f'readiness exit={result.returncode}'),
                    'episode':pointer.get('episode'), 'gaps':pointer.get('gaps', []),
                    'pointer': pointer, 'log': str(run / 'preparation.log')}
        manifest = Path(pointer['manifest'])
        if not manifest.is_file() or pointer.get('episode') != json.loads(manifest.read_text()).get('episode'):
            raise ValueError('READINESS_MANIFEST_IDENTITY_MISMATCH')
        return {**pointer, 'run': str(run), 'manifest_sha256': hashlib.sha256(manifest.read_bytes()).hexdigest()}

    def upload(ready):
        run = Path(ready['run'])
        manifest = Path(ready['manifest'])
        if hashlib.sha256(manifest.read_bytes()).hexdigest() != ready['manifest_sha256']:
            raise ValueError('MANIFEST_CHANGED_BEFORE_MODEL')
        validate_destinations(json.loads(manifest.read_text()))
        source = template.read_text() + '''

本票 feed capacity 的完整列舉契約（取代舊的 top_k=100 單頁限制）：
google_drive.list_folder 只有 url/top_k，沒有 cursor，不得捏造 page_token。
對每個 folder 先 top_k=100；剛好滿額且無不完整旗標時依序以 200、400、800、1600
重新列舉同 folder；後次必包含前次全部 ID 且筆數增加。不得合併不完整清單後宣稱完整。
同一輪已完整列舉過的 folder（例如上傳後重列），新一串可從 100 開始，也可直接從
「大於上次完整筆數的最小檔位」開始（上次完整 191 筆→直接 200；剛好 200 筆→400），
不得跳更大；這次必須包含上次完整清單全部 ID。滿額照樣依序往下一檔擴列。
任何 partial/truncated/incomplete/incompleteSearch/has_more/hasMore/next cursor/token
或 complete 非 true 一律 STOP。滿 1600、無進展、ID 消失也 STOP。
只有最後一次筆數小於 top_k、無不完整旗標，才准沿既有同父同名唯一的 reuse/upload/update
規則操作；每次 tool 原始 args/result 都記入既有事件收據，供固定 verifier 驗證。
不刪檔、不更改原件更新語意；packet 仍最後處理。這是有界擴列，不是假稱 cursor 分頁。

feed-status.json 是 controller 產生的嘗試帳快照，source=generated feed status。
只限 manifest 中 folder_id 為既有 inbox、file_name=feed-status.json、application/json、
operation=update_or_create_unique、publish_last=false 的該列：完整列舉後，同名零檔才建立；
同名唯一先保存該 ID 的 metadata 與 before raw，SHA 相同 reuse，不同才同 ID 更新一次。
這份狀態快照在週五第二批也可同 ID 更新；其餘首批原件仍不可覆寫或改名。
狀態檔 bytes 不得由 uploader 改寫；逐檔 raw readback 後才發布最後唯一 packet。
快照只包含開始上傳前已記錄的事件，本輪結果由 controller 回來後記本機帳，下次合法投遞再同步。
'''

        def attempt(model, packet):
            number = ('gpt-6.1-sol', 'gpt-6-sol', 'gpt-5.6-sol').index(model) + 1
            attempt_dir = run / f'model-{number}'
            attempt_dir.mkdir(exist_ok=False)
            receipt = attempt_dir / 'upload-receipt.json'
            brief = attempt_dir / 'brief.md'
            values = {'{{MANIFEST}}': str(manifest), '{{MANIFEST_SHA256}}': packet['manifest_sha256'],
                      '{{EPISODE}}': packet['episode'], '{{RECEIPT}}': str(receipt),
                      '{{METHOD_PLAN}}': packet['method_plan_path']}
            body = source
            for marker, value in values.items():
                if marker not in body:
                    raise ValueError('BRIEF_TEMPLATE_MARKER_MISSING: ' + marker)
                body = body.replace(marker, value)
            brief.write_text(body)
            env = os.environ.copy()
            env.update({'MODEL_HANDOFF_IDENTITY_FD': '3', 'MODEL_HANDOFF_IDENTITY_ADAPTER': str(adapter),
                        'MODEL_HANDOFF_EXPECTED_MODEL': model, 'CODEX_MODEL': model,
                        'MODEL_HANDOFF_EXECUTION_ROOT': str(repo), 'MODEL_HANDOFF_WORKSPACE_ROOT': str(repo),
                        'CODEX_LAST_MESSAGE': str(attempt_dir / 'last-message.md'),
                        'MODEL_IDENTITY_RECEIPT': str(attempt_dir / 'identity-receipt.json')})
            command = ['bash', '-c', 'exec 3>"$MODEL_IDENTITY_RECEIPT"; exec /bin/bash "$MODEL_LAUNCHER" --local "$MODEL_BRIEF"']
            env['MODEL_LAUNCHER'] = str(launcher)
            env['MODEL_BRIEF'] = str(brief)
            result = subprocess.run(command, env=env, capture_output=True, text=True, timeout=5400)
            output = result.stdout + result.stderr
            (attempt_dir / 'launcher.log').write_text(output)
            if receipt.exists():
                receipt_raw = receipt.read_bytes()
                delivered = json.loads(receipt_raw)
                if result.returncode == 0:
                    try:
                        return verify_upload_receipt(packet, delivered, {
                            'path': str(receipt.resolve()), 'sha256': hashlib.sha256(receipt_raw).hexdigest()})
                    except (KeyError, ValueError, OSError, TypeError) as error:
                        return {'status': 'STOPPED', 'reason': str(error), 'receipt': str(receipt)}
                return {'status': 'STOPPED', 'reason': 'RECEIPT_NOT_SAME_PACKET_DONE', 'error_original':output, 'receipt': str(receipt)}
            if result.returncode != 0 and not (attempt_dir / 'last-message.md').exists() \
                    and pre_execution_capacity(result.stdout):
                return {'status': 'CAPACITY', 'pre_execution': True, 'external_mutations': 0,
                        'model': model, 'error_original':output, 'log': str(attempt_dir / 'launcher.log')}
            return {'status': 'STOPPED', 'reason': 'MODEL_OR_DRIVE_RESULT_UNKNOWN', 'error_original':output, 'model': model,
                    'log': str(attempt_dir / 'launcher.log')}

        history.episode = ready['episode']
        return attempt_models(ready, attempt, max_attempts=ready.get('resume_max_model_attempts', 3), tracker=history)

    if args.resume_prepare_key:
        result = resume_prepare(now, args.state_root, args.run_root, args.resume_prepare_key,
                                args.resume_prepare_request, args.resume_prepare_request_sha256, upload)
    else:
        result = (execute_replay(now, args.state_root, replay, upload) if replay else
                  execute_slot(now, args.state_root, prepare, upload))
    alert_friday_stop(result)
    print(json.dumps(result, ensure_ascii=False))
    return 0 if result['status'] in {'DONE', 'ALREADY_DONE', 'NO_SLOT', 'MARKET_CLOSED'} else 3


if __name__ == '__main__':
    raise SystemExit(main())
