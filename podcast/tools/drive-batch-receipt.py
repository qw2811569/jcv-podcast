#!/usr/bin/env python3
"""整批到齊回執（drive-batch-receipt/v1）. Read-only: never writes to Drive.

One batch is one episode's research brief plus every input the brief binds by
path, bytes and SHA-256. The batch is complete only when the brief itself and
every bound input sit directly in the pinned Drive inbox with the same bytes
and the SHA-256 that Drive itself reports. Anything missing, different or not
provable keeps dispatch closed: a writer is dispatched on a complete batch,
never on part of one.

Exit codes: 0 complete (or no episode due today), 3 incomplete, 2 error.
Every run that resolves an episode leaves an immutable receipt; a complete
batch also leaves one append-once marker per batch_key, so a dispatcher can
start each batch at most once.
"""
import sys
sys.dont_write_bytecode = True
import argparse
import datetime
import hashlib
import json
import os
import re
import subprocess
from pathlib import Path

SCHEMA = 'drive-batch-receipt/v1'
INBOX_FOLDER = '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ'
DENIED_FOLDERS = {'1VU0wOKFfaPaPNpw1IZ3250recfAehnoV'}
TAIPEI = datetime.timezone(datetime.timedelta(hours=8))
SHA256 = re.compile(r'[0-9a-f]{64}')
EPISODE = re.compile(r'ep[0-9]+')
DRIVE_ID = re.compile(r'[A-Za-z0-9_-]+')
LISTING_TIMEOUT = 180


class BatchError(ValueError):
    pass


def sha256_bytes(raw):
    return hashlib.sha256(raw).hexdigest()


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'))


def resolve_episode(registry_path, date):
    """Exact registry air_date only; an absent day is not a batch."""
    registry = json.loads(Path(registry_path).read_bytes())
    episodes = registry.get('episodes') if isinstance(registry, dict) else None
    if not isinstance(episodes, dict):
        raise BatchError('REGISTRY_INVALID')
    hits = sorted(key for key, row in episodes.items() if isinstance(row, dict) and row.get('air_date') == date)
    if len(hits) > 1:
        raise BatchError('REGISTRY_DATE_AMBIGUOUS')
    if hits and not EPISODE.fullmatch(hits[0]):
        raise BatchError('REGISTRY_EPISODE_INVALID')
    return hits[0] if hits else None


def load_brief(path, episode=None, air_date=None):
    raw = Path(path).read_bytes()
    brief = json.loads(raw)
    if not isinstance(brief, dict) or brief.get('schema_version') != 'cowork-brief/v1':
        raise BatchError('BRIEF_SCHEMA_INVALID')
    if not isinstance(brief.get('episode'), str) or not EPISODE.fullmatch(brief['episode']):
        raise BatchError('BRIEF_EPISODE_INVALID')
    if episode is not None and brief['episode'] != episode:
        raise BatchError('BRIEF_EPISODE_MISMATCH')
    if air_date is not None and brief.get('air_date') != air_date:
        raise BatchError('BRIEF_AIR_DATE_MISMATCH')
    inputs = brief.get('required_inputs')
    if not isinstance(inputs, list):
        raise BatchError('BRIEF_REQUIRED_INPUTS_INVALID')
    items, seen = [], set()
    for row in inputs:
        if not isinstance(row, dict):
            raise BatchError('BRIEF_REQUIRED_INPUT_INVALID')
        path_value, digest, size = row.get('path'), row.get('sha256'), row.get('bytes')
        if (not isinstance(path_value, str) or not path_value or type(size) is not int or size < 0
                or not isinstance(digest, str) or not SHA256.fullmatch(digest)):
            raise BatchError('BRIEF_REQUIRED_INPUT_INVALID')
        if path_value in seen:
            raise BatchError('BRIEF_REQUIRED_INPUT_DUPLICATE_PATH')
        seen.add(path_value)
        items.append({'role': row.get('role') if isinstance(row.get('role'), str) else None,
                      'path': path_value, 'bytes': size, 'sha256': digest})
    brief_item = {'role': 'brief', 'path': brief['episode'] + '/cowork/brief.research.json',
                  'bytes': len(raw), 'sha256': sha256_bytes(raw)}
    return brief, brief_item, items


def parse_listing(raw):
    """rclone `lsjson --files-only --hash` rows; only direct inbox children count."""
    rows = json.loads(raw)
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


def list_with_rclone(remote, folder_id, run=subprocess.run):
    if not isinstance(remote, str) or not re.fullmatch(r'[A-Za-z0-9_-]+:', remote):
        raise BatchError('RCLONE_REMOTE_INVALID')
    command = ['rclone', 'lsjson', remote, '--drive-root-folder-id', folder_id, '--files-only', '--hash', '-q']
    result = run(command, capture_output=True, timeout=LISTING_TIMEOUT)
    if result.returncode != 0:
        raise BatchError('LISTING_FAILED rc=' + str(result.returncode))
    return result.stdout, ' '.join(command)


def match(expected, files):
    rows = []
    for item in expected:
        same = [f for f in files if f['sha256'] == item['sha256'] and f['bytes'] == item['bytes']]
        hint = '-' + item['sha256'][:16]
        named = [f for f in files if hint in f['name'] and f not in same]
        status = 'VERIFIED' if same else ('MISMATCH' if named else 'MISSING')
        rows.append({**item, 'status': status,
                     'drive_ids': sorted(f['id'] for f in same),
                     'names': sorted({f['name'] for f in same}),
                     'mismatched': [{'id': f['id'], 'name': f['name'], 'bytes': f['bytes'], 'sha256': f['sha256']}
                                    for f in sorted(named, key=lambda f: f['id'])]})
    return rows


def evaluate(episode, air_date, brief_path, listing_raw, listing_source, folder_id, now):
    if folder_id in DENIED_FOLDERS or not DRIVE_ID.fullmatch(folder_id):
        raise BatchError('FOLDER_DENIED_OR_INVALID')
    checked = {'checked_at_utc': now.astimezone(datetime.timezone.utc).isoformat(),
               'checked_at_taipei': now.astimezone(TAIPEI).isoformat()}
    base = {'schema': SCHEMA, 'episode': episode, 'air_date': air_date, 'folder_id': folder_id,
            **checked, 'drive_writes': 0}
    if not Path(brief_path).is_file():
        return {**base, 'status': 'INCOMPLETE', 'complete': False,
                'brief': {'local_path': str(brief_path), 'status': 'NOT_PRODUCED'},
                'dispatch': {'allowed': False, 'reason': 'BRIEF_NOT_PRODUCED'}}
    brief, brief_item, inputs = load_brief(brief_path, episode, air_date)
    files = parse_listing(listing_raw)
    expected = [brief_item] + inputs
    rows = match(expected, files)
    brief_row, input_rows = rows[0], rows[1:]
    missing = [{k: r[k] for k in ('role', 'path', 'bytes', 'sha256')} for r in input_rows if r['status'] == 'MISSING']
    mismatched = [{k: r[k] for k in ('role', 'path', 'bytes', 'sha256', 'mismatched')}
                  for r in input_rows if r['status'] == 'MISMATCH']
    complete = all(r['status'] == 'VERIFIED' for r in rows)
    if complete:
        reason = 'BATCH_COMPLETE'
    elif brief_row['status'] != 'VERIFIED':
        reason = 'BRIEF_NOT_ON_DRIVE'
    else:
        reason = 'BATCH_INCOMPLETE'
    batch_key = sha256_bytes(canonical({
        'episode': brief['episode'], 'brief_sha256': brief_item['sha256'],
        'inputs': sorted([i['path'], i['bytes'], i['sha256']] for i in inputs)}).encode())
    return {**base, 'episode': brief['episode'], 'air_date': brief.get('air_date'),
            'phase': brief.get('phase'), 'slot_type': brief.get('slot_type'),
            'status': 'COMPLETE' if complete else 'INCOMPLETE', 'complete': complete,
            'batch_key': batch_key,
            'brief': {'local_path': str(brief_path), 'sha256': brief_item['sha256'], 'bytes': brief_item['bytes'],
                      'status': brief_row['status'], 'drive_ids': brief_row['drive_ids'], 'names': brief_row['names']},
            'listing': {**listing_source, 'sha256': sha256_bytes(listing_raw), 'direct_files': len(files),
                        'with_sha256': sum(1 for f in files if f['sha256'])},
            'expected': len(rows), 'verified': sum(1 for r in rows if r['status'] == 'VERIFIED'),
            'missing': missing, 'mismatched': mismatched, 'items': input_rows,
            'dispatch': {'allowed': complete, 'reason': reason}}


def write_once(path, data):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        os.write(fd, data)
        os.fsync(fd)
    finally:
        os.close(fd)


def publish(out_dir, receipt):
    """Immutable receipt, atomic latest pointer, append-once completion marker."""
    data = (json.dumps(receipt, ensure_ascii=False, indent=2) + '\n').encode()
    episode = receipt.get('episode') or 'unknown'
    folder = Path(out_dir) / episode
    folder.mkdir(parents=True, exist_ok=True)
    stamp = receipt['checked_at_utc'].replace(':', '').replace('-', '').split('.')[0].split('+')[0]
    name = stamp + '-' + receipt['status'].lower() + '-' + sha256_bytes(data)[:12] + '.json'
    target = folder / name
    try:
        write_once(target, data)
    except FileExistsError:
        # The name carries the content hash: an existing file is this receipt.
        if target.read_bytes() != data:
            raise
    temporary = folder / ('.latest-%d-%s' % (os.getpid(), os.urandom(6).hex()))
    write_once(temporary, data)
    os.replace(temporary, folder / 'latest.json')
    marker = None
    if receipt.get('complete') is True:
        marker = folder / ('complete-' + receipt['batch_key'][:16] + '.json')
        try:
            write_once(marker, data)
        except FileExistsError:
            pass
    return target, marker


def main(argv=None, now=None, run=subprocess.run):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    target = parser.add_mutually_exclusive_group(required=True)
    target.add_argument('--brief', help='research brief path (cowork-brief/v1)')
    target.add_argument('--podcast-root', help='podcast root; brief resolved via registry and --date')
    parser.add_argument('--date', help='Taipei air date YYYY-MM-DD (default: today in Taipei)')
    parser.add_argument('--episode')
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--listing', help='rclone lsjson --files-only --hash JSON of the inbox')
    source.add_argument('--rclone-remote', help='read-only live listing via this rclone remote, e.g. gdrive:')
    parser.add_argument('--folder-id', default=INBOX_FOLDER)
    parser.add_argument('--out-dir', help='write immutable receipts here')
    args = parser.parse_args(argv)
    now = now or datetime.datetime.now(datetime.timezone.utc)
    date = args.date or now.astimezone(TAIPEI).date().isoformat()
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', date):
        parser.error('--date must be YYYY-MM-DD')
    episode = args.episode
    try:
        if args.podcast_root:
            root = Path(args.podcast_root)
            resolved = resolve_episode(root / 'episode-registry.json', date)
            if resolved is None:
                print(json.dumps({'schema': SCHEMA, 'status': 'NOT_DUE', 'date': date, 'drive_writes': 0}))
                return 0
            if episode is not None and episode != resolved:
                raise BatchError('EPISODE_REGISTRY_MISMATCH')
            episode, brief_path = resolved, root / resolved / 'cowork' / 'brief.research.json'
        else:
            brief_path = Path(args.brief)
        if args.listing:
            listing_raw, listing_source = Path(args.listing).read_bytes(), {'source': 'file', 'path': args.listing}
        elif Path(brief_path).is_file():
            listing_raw, command = list_with_rclone(args.rclone_remote, args.folder_id, run)
            listing_source = {'source': 'rclone', 'command': command}
        else:
            listing_raw, listing_source = b'[]', {'source': 'skipped'}
        air_date = date if args.podcast_root or args.date else None
        receipt = evaluate(episode, air_date, brief_path, listing_raw, listing_source, args.folder_id, now)
        code = 0 if receipt['complete'] else 3
    except (BatchError, OSError, ValueError, subprocess.TimeoutExpired) as error:
        receipt = {'schema': SCHEMA, 'status': 'ERROR', 'episode': episode, 'date': date,
                   'checked_at_utc': now.astimezone(datetime.timezone.utc).isoformat(),
                   'checked_at_taipei': now.astimezone(TAIPEI).isoformat(),
                   'complete': False, 'error': type(error).__name__ + ': ' + str(error),
                   'dispatch': {'allowed': False, 'reason': 'ERROR'}, 'drive_writes': 0}
        code = 2
    if args.out_dir:
        path, marker = publish(args.out_dir, receipt)
        receipt_path = str(path)
    else:
        receipt_path, marker = None, None
    summary = {k: receipt.get(k) for k in ('schema', 'status', 'episode', 'air_date', 'expected', 'verified',
                                           'batch_key', 'dispatch', 'error', 'drive_writes')}
    summary['missing'] = len(receipt.get('missing') or [])
    summary['mismatched'] = len(receipt.get('mismatched') or [])
    summary['receipt'] = receipt_path
    summary['complete_marker'] = str(marker) if marker else None
    print(json.dumps(summary, ensure_ascii=False))
    return code


if __name__ == '__main__':
    sys.exit(main())
