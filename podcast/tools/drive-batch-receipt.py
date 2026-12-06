#!/usr/bin/env python3
"""整批到齊回執（drive-batch-receipt/v1）. Read-only: never writes to Drive.

One batch is one episode's research brief plus every input the brief binds by
path, bytes and SHA-256. Each item is located on Drive by the feed's own upload
name (prepare-drive-session.mjs: EP<n>-<flattened path>-<sha16><ext>), and the
batch is complete only when every name sits exactly once, directly in the
pinned inbox, with the bytes and the SHA-256 that Drive itself reports.
Anything missing, duplicated, different or not provable keeps dispatch closed.

Only a live listing of the pinned inbox can open dispatch. A complete live
batch claims one append-once marker per batch_key under a lock; the run that
creates it is the only one told to dispatch. A saved listing (--listing) is a
replay: it leaves an immutable receipt and nothing else.

Exit codes: 0 dispatch now (this run claimed the batch), 2 error,
3 incomplete, 4 complete but already claimed or superseded (do not dispatch),
5 no episode due on the date, 6 replay complete (never dispatch).
`rclone lsjson` reads Drive; the only local side effect it may have is
refreshing the remote's OAuth token in rclone's own config.
"""
import sys
sys.dont_write_bytecode = True
import argparse
import contextlib
import datetime
import fcntl
import hashlib
import json
import os
import posixpath
import re
import subprocess
import unicodedata
from pathlib import Path

SCHEMA = 'drive-batch-receipt/v1'
INBOX_FOLDER = '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ'
TAIPEI = datetime.timezone(datetime.timedelta(hours=8))
SHA256 = re.compile(r'[0-9a-f]{64}')
EPISODE = re.compile(r'ep[1-9][0-9]*')
ROLE = re.compile(r'[a-z][a-z0-9_]*')
DATE = re.compile(r'[0-9]{4}-[0-9]{2}-[0-9]{2}')
DRIVE_ID = re.compile(r'[A-Za-z0-9_-]+')
NAME_TAG = re.compile(r'[0-9]{4}')
LANES = {'recording', 'release', 'none'}
INPUT_KEYS = {'role', 'path', 'sha256', 'bytes', 'producer_lane'}
BRIEF_KEYS = ('schema_version', 'episode', 'episode_number', 'phase', 'slot_type', 'air_date',
              'post_close_witness', 'canonical_contract', 'task', 'guardrails', 'required_inputs',
              'input_dispositions', 'output_contract')
LISTING_TIMEOUT = 180
EXIT = {'DISPATCH': 0, 'ERROR': 2, 'INCOMPLETE': 3, 'HOLD': 4, 'NOT_DUE': 5, 'REPLAY_COMPLETE': 6}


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


def load_brief(path, episode, air_date):
    """The research brief, checked against cowork-brief.schema.json's identity and input rules."""
    raw = Path(path).read_bytes()
    brief = load_json(raw, 'BRIEF')
    if (not isinstance(brief, dict) or brief.get('schema_version') != 'cowork-brief/v1'
            or any(key not in brief for key in BRIEF_KEYS)):
        raise BatchError('BRIEF_SCHEMA_INVALID')
    name, number = brief['episode'], brief['episode_number']
    if not isinstance(name, str) or not EPISODE.fullmatch(name) or type(number) is not int or number != int(name[2:]):
        raise BatchError('BRIEF_EPISODE_INVALID')
    if name != episode:
        raise BatchError('BRIEF_EPISODE_MISMATCH')
    if brief['air_date'] != air_date:
        raise BatchError('BRIEF_AIR_DATE_MISMATCH')
    if brief['phase'] != 'research':
        raise BatchError('BRIEF_PHASE_NOT_RESEARCH')
    if brief['slot_type'] not in ('wed', 'fri'):
        raise BatchError('BRIEF_SLOT_INVALID')
    inputs = brief['required_inputs']
    if not isinstance(inputs, list) or not inputs:
        raise BatchError('BRIEF_REQUIRED_INPUTS_INVALID')
    items, seen = [], set()
    for row in inputs:
        if not isinstance(row, dict) or set(row) != INPUT_KEYS:
            raise BatchError('BRIEF_REQUIRED_INPUT_INVALID')
        role, rel, digest, size, lane = (row[k] for k in ('role', 'path', 'sha256', 'bytes', 'producer_lane'))
        if (not isinstance(role, str) or not ROLE.fullmatch(role)
                or not isinstance(rel, str) or len(rel) < 2 or rel.startswith('/')
                or not isinstance(digest, str) or not SHA256.fullmatch(digest)
                or type(size) is not int or size < 1 or lane not in LANES):
            raise BatchError('BRIEF_REQUIRED_INPUT_INVALID')
        if rel in seen:
            raise BatchError('BRIEF_REQUIRED_INPUT_DUPLICATE_PATH')
        seen.add(rel)
        items.append({'role': role, 'path': rel, 'bytes': size, 'sha256': digest})
    brief_item = {'role': 'brief', 'path': name + '/cowork/brief.research.json',
                  'bytes': len(raw), 'sha256': sha256_bytes(raw)}
    return brief, brief_item, items


def _utf16_prefix(text, units):
    """String.prototype.slice(0, units): JavaScript counts UTF-16 code units."""
    encoded = text.encode('utf-16-le', 'surrogatepass')
    return text if len(encoded) <= 2 * units else encoded[:2 * units].decode('utf-16-le', 'surrogatepass')


def drive_name(episode, rel, digest, tag=None):
    """The inbox file name prepare-drive-session.mjs gives one source file."""
    extension = posixpath.splitext(posixpath.basename(rel))[1]
    flat = ''.join(ch if ch.isalpha() or unicodedata.category(ch)[0] == 'N' or ch in '._-' else '__' for ch in rel)
    flat = re.sub(r'\.[^.]+\Z', '', _utf16_prefix(flat, 145))
    return episode.upper() + '-' + (tag + '-' if tag else '') + flat + '-' + digest[:16] + extension


def parse_listing(raw):
    """rclone `lsjson --files-only --hash` rows; only direct inbox children count."""
    rows = load_json(raw, 'LISTING')
    if not isinstance(rows, list):
        raise BatchError('LISTING_NOT_A_LIST')
    files, ids = [], set()
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get('Name'), str) or not isinstance(row.get('ID'), str):
            raise BatchError('LISTING_ROW_INVALID')
        if not DRIVE_ID.fullmatch(row['ID']) or row['ID'] in ids:
            raise BatchError('LISTING_DUPLICATE_OR_INVALID_ID')
        ids.add(row['ID'])
        path_value = row.get('Path', row['Name'])
        if row.get('IsDir') is True or not isinstance(path_value, str) or '/' in path_value:
            continue
        hashes = row.get('Hashes') if isinstance(row.get('Hashes'), dict) else {}
        digest = hashes.get('sha256')
        size = row.get('Size')
        files.append({'id': row['ID'], 'name': row['Name'], 'bytes': size if type(size) is int else None,
                      'sha256': digest if isinstance(digest, str) and SHA256.fullmatch(digest) else None})
    return files


def list_inbox(remote, run=subprocess.run):
    """The one live listing: the pinned inbox, read-only, shortcuts excluded."""
    if not isinstance(remote, str) or not re.fullmatch(r'[A-Za-z0-9_-]+:', remote):
        raise BatchError('RCLONE_REMOTE_INVALID')
    command = ['rclone', 'lsjson', remote, '--drive-root-folder-id', INBOX_FOLDER,
               '--files-only', '--hash', '--drive-skip-shortcuts', '-q']
    result = run(command, capture_output=True, timeout=LISTING_TIMEOUT)
    if result.returncode != 0:
        raise BatchError('LISTING_FAILED rc=' + str(result.returncode))
    return result.stdout, ' '.join(command)


def match(episode, expected, files, tags=()):
    by_name, owners, rows = {}, {}, []
    for f in files:
        by_name.setdefault(f['name'], []).append(f)
    for item in expected:
        names = [drive_name(episode, item['path'], item['sha256'], tag) for tag in (None, *tags)]
        for name in names:
            if name in owners:
                raise BatchError('BRIEF_DRIVE_NAME_COLLISION')
            owners[name] = item['path']
        found = sorted((f for name in names for f in by_name.get(name, [])), key=lambda f: f['id'])
        good = [f for f in found if f['sha256'] == item['sha256'] and f['bytes'] == item['bytes']]
        bad = [f for f in found if f not in good]
        repeated = [name for name in names if len(by_name.get(name, [])) > 1]
        status = 'MISMATCH' if bad else 'DUPLICATE_NAME' if repeated else 'VERIFIED' if good else 'MISSING'
        rows.append({**item, 'status': status, 'expected_names': names,
                     'drive_ids': [f['id'] for f in good], 'names': [f['name'] for f in good],
                     'conflicts': [{'id': f['id'], 'name': f['name'], 'bytes': f['bytes'], 'sha256': f['sha256']}
                                   for f in (found if repeated else bad)]})
    return rows


def evaluate(episode, air_date, brief_path, listing_raw, listing_source, now, replay, tags=()):
    base = {'schema': SCHEMA, 'mode': 'replay' if replay else 'live', 'episode': episode, 'air_date': air_date,
            'folder_id': INBOX_FOLDER,
            'checked_at_utc': now.astimezone(datetime.timezone.utc).isoformat(),
            'checked_at_taipei': now.astimezone(TAIPEI).isoformat(), 'drive_writes': 0}
    if not Path(brief_path).is_file():
        return {**base, 'status': 'INCOMPLETE', 'complete': False,
                'brief': {'local_path': str(brief_path), 'status': 'NOT_PRODUCED'},
                'dispatch': {'eligible': False, 'reason': 'BRIEF_NOT_PRODUCED'}}
    brief, brief_item, inputs = load_brief(brief_path, episode, air_date)
    files = parse_listing(listing_raw)
    rows = match(episode, [brief_item] + inputs, files, tags)
    brief_row, input_rows = rows[0], rows[1:]
    missing = [{k: r[k] for k in ('role', 'path', 'bytes', 'sha256')} for r in input_rows if r['status'] == 'MISSING']
    conflicts = [{k: r[k] for k in ('role', 'path', 'bytes', 'sha256', 'status', 'conflicts')}
                 for r in input_rows if r['status'] in ('MISMATCH', 'DUPLICATE_NAME')]
    complete = all(r['status'] == 'VERIFIED' for r in rows)
    if complete:
        reason = 'REPLAY_ONLY' if replay else 'BATCH_COMPLETE'
    elif brief_row['status'] != 'VERIFIED':
        reason = 'BRIEF_NOT_ON_DRIVE'
    elif conflicts:
        reason = 'BATCH_CONFLICT'
    else:
        reason = 'BATCH_INCOMPLETE'
    batch_key = sha256_bytes(canonical({
        'episode': episode, 'brief_sha256': brief_item['sha256'],
        'inputs': sorted([i['path'], i['bytes'], i['sha256']] for i in inputs)}).encode())
    return {**base, 'phase': brief['phase'], 'slot_type': brief['slot_type'],
            'status': 'COMPLETE' if complete else 'INCOMPLETE', 'complete': complete,
            'batch_key': batch_key, 'name_tags': list(tags),
            'brief': {'local_path': str(brief_path), 'sha256': brief_item['sha256'], 'bytes': brief_item['bytes'],
                      **{k: brief_row[k] for k in ('status', 'expected_names', 'drive_ids', 'names', 'conflicts')}},
            'listing': {**listing_source, 'sha256': sha256_bytes(listing_raw), 'direct_files': len(files),
                        'with_sha256': sum(1 for f in files if f['sha256'])},
            'expected': len(rows), 'verified': sum(1 for r in rows if r['status'] == 'VERIFIED'),
            'missing': missing, 'conflicts': conflicts, 'items': input_rows,
            'dispatch': {'eligible': complete and not replay, 'reason': reason}}


def _encode(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()


def _staged(folder, data):
    """Complete, fsynced bytes under a private name; renamed into place only under the lock."""
    path = folder / ('.tmp-%d-%s' % (os.getpid(), os.urandom(6).hex()))
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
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


def _place_new(folder, name, data):
    """Create `name` with these exact bytes unless it already exists. Caller holds the lock."""
    target = folder / name
    if target.exists():
        return False
    staged = _staged(folder, data)
    try:
        os.rename(staged, target)
    except BaseException:
        with contextlib.suppress(FileNotFoundError):
            staged.unlink()
        raise
    return True


def _read_receipt(path):
    receipt = load_json(path.read_bytes(), 'PUBLISHED')
    if not isinstance(receipt, dict) or receipt.get('schema') != SCHEMA:
        raise BatchError('PUBLISHED_RECEIPT_INVALID ' + path.name)
    return receipt


def _instant(receipt):
    return datetime.datetime.fromisoformat(receipt['checked_at_utc'])


def publish(out_dir, receipt):
    """Immutable receipt, monotonic latest (live only), and the single dispatch claim.

    Everything happens under one per-episode lock, and every file appears by
    rename of complete bytes, so readers never see a partial file and two runs
    cannot both claim a batch. Returns (receipt_path, claim, marker_path).
    """
    root = Path(out_dir).resolve()
    episode = receipt.get('episode') if EPISODE.fullmatch(str(receipt.get('episode'))) else 'unknown'
    folder = root / episode
    if folder.parent != root:
        raise BatchError('OUT_DIR_ESCAPE')
    folder.mkdir(parents=True, exist_ok=True)
    data = _encode(receipt)
    stamp = receipt['checked_at_utc'].replace(':', '').replace('-', '').split('.')[0].split('+')[0]
    name = '-'.join([stamp, receipt['mode'], receipt['status'].lower(), sha256_bytes(data)[:12]]) + '.json'
    lock_fd = os.open(folder / '.publish.lock', os.O_RDWR | os.O_CREAT, 0o600)
    try:
        fcntl.flock(lock_fd, fcntl.LOCK_EX)
        if not _place_new(folder, name, data) and (folder / name).read_bytes() != data:
            raise BatchError('RECEIPT_NAME_CONFLICT ' + name)
        if receipt['mode'] != 'live':
            return folder / name, None, None
        latest = folder / 'latest.json'
        current = _read_receipt(latest) if latest.exists() else None
        newest = current is None or _instant(receipt) > _instant(current)
        if newest:
            os.rename(_staged(folder, data), latest)
        if not receipt['dispatch']['eligible']:
            return folder / name, None, None
        if not newest and (current.get('batch_key') != receipt['batch_key'] or current.get('complete') is not True):
            return folder / name, 'SUPERSEDED', None  # a later check saw something else; never act on this one
        marker_name = 'complete-' + receipt['batch_key'][:16] + '.json'
        claim = {'schema': SCHEMA + '#claim', 'episode': receipt['episode'], 'batch_key': receipt['batch_key'],
                 'brief_sha256': receipt['brief']['sha256'], 'receipt': name,
                 'claimed_at_utc': receipt['checked_at_utc']}
        if _place_new(folder, marker_name, _encode(claim)):
            return folder / name, 'ACQUIRED', folder / marker_name
        existing = load_json((folder / marker_name).read_bytes(), 'CLAIM')
        if not isinstance(existing, dict) or existing.get('batch_key') != receipt['batch_key']:
            raise BatchError('CLAIM_MARKER_CONFLICT ' + marker_name)
        return folder / name, 'ALREADY_CLAIMED', folder / marker_name
    finally:
        os.close(lock_fd)


def error_receipt(episode, date, now, error, replay):
    return {'schema': SCHEMA, 'mode': 'replay' if replay else 'live', 'status': 'ERROR',
            'episode': episode if isinstance(episode, str) and EPISODE.fullmatch(episode) else None, 'date': date,
            'checked_at_utc': now.astimezone(datetime.timezone.utc).isoformat(),
            'checked_at_taipei': now.astimezone(TAIPEI).isoformat(),
            'complete': False, 'error': type(error).__name__ + ': ' + str(error),
            'dispatch': {'eligible': False, 'reason': 'ERROR'}, 'drive_writes': 0}


def main(argv=None, now=None, run=subprocess.run):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    target = parser.add_mutually_exclusive_group(required=True)
    target.add_argument('--brief', help='research brief path (cowork-brief/v1); needs --episode')
    target.add_argument('--podcast-root', help='podcast root; brief resolved via registry and --date')
    parser.add_argument('--date', help='Taipei air date YYYY-MM-DD (default: today in Taipei)')
    parser.add_argument('--episode')
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--listing', help='replay a saved rclone lsjson of the inbox (never dispatches)')
    source.add_argument('--rclone-remote', help='live read-only listing of the pinned inbox, e.g. gdrive:')
    parser.add_argument('--name-tag', action='append', default=[],
                        help='replay only, repeatable: also accept EP<n>-<tag>-... names of a manual batch')
    parser.add_argument('--out-dir', required=True, help='receipts, latest.json and claim markers go here')
    args = parser.parse_args(argv)
    now = now or datetime.datetime.now(datetime.timezone.utc)
    date = args.date or now.astimezone(TAIPEI).date().isoformat()
    replay = args.listing is not None
    if not DATE.fullmatch(date):
        parser.error('--date must be YYYY-MM-DD')
    if args.name_tag and (not replay or not all(NAME_TAG.fullmatch(tag) for tag in args.name_tag)):
        parser.error('--name-tag takes four digits and only works with --listing')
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
            listing_raw, listing_source = Path(args.listing).read_bytes(), {'source': 'file', 'path': args.listing}
        elif Path(brief_path).is_file():
            listing_raw, command = list_inbox(args.rclone_remote, run)
            listing_source = {'source': 'rclone', 'command': command}
        else:
            listing_raw, listing_source = b'[]', {'source': 'skipped'}
        receipt = evaluate(episode, date, brief_path, listing_raw, listing_source, now, replay, tuple(args.name_tag))
    except (BatchError, OSError, ValueError, subprocess.TimeoutExpired) as error:
        receipt = error_receipt(episode, date, now, error, replay)
    try:
        path, claim, marker = publish(args.out_dir, receipt)
        receipt_path = str(path)
    except (BatchError, OSError, ValueError) as error:
        receipt = error_receipt(receipt.get('episode'), date, now, error, replay)
        receipt['error'] = 'PUBLISH_FAILED ' + receipt['error']
        receipt_path = claim = marker = None
    if receipt['status'] == 'ERROR':
        code = EXIT['ERROR']
    elif not receipt['complete']:
        code = EXIT['INCOMPLETE']
    elif replay:
        code = EXIT['REPLAY_COMPLETE']
    else:
        code = EXIT['DISPATCH'] if claim == 'ACQUIRED' else EXIT['HOLD']
    summary = {k: receipt.get(k) for k in ('schema', 'mode', 'status', 'episode', 'air_date', 'expected', 'verified',
                                           'batch_key', 'error', 'drive_writes')}
    summary['dispatch'] = {**receipt['dispatch'], 'claim': claim, 'now': code == EXIT['DISPATCH']}
    summary['missing'] = len(receipt.get('missing') or [])
    summary['conflicts'] = len(receipt.get('conflicts') or [])
    summary['receipt'] = receipt_path
    summary['claim_marker'] = str(marker) if marker else None
    summary['exit'] = code
    print(json.dumps(summary, ensure_ascii=False))
    return code


if __name__ == '__main__':
    sys.exit(main())
