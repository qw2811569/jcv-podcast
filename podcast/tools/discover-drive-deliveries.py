#!/usr/bin/env python3
"""Discover immutable draft originals using a paginated read-only Drive adapter.

JP-24: the CLI reads through lib/drive-api-reader.py (Google Drive v3, GET only) by
default; --reader codex-apps / PODCAST_DRIVE_READER=codex-apps selects the old Apps
adapter as an explicit fallback.

Adapter: metadata(id), raw(metadata), listing(folder_id, page_token=None).
Listing returns files, next_page_token and completeness provenance.
Tests replay exact EP67 originals;
synthetic declarations are NOT a native Claude producer witness. The native
Apps adapter accepts only a schema-verified, strictly under-limit listing
without incomplete flags or a negative complete declaration; saturated/unknown
listings STOP.
No writer is invoked here. ready_receipts reports newly selected receipts;
consumer acknowledgement / delivery recovery belongs to ticket 07.
"""
import sys
sys.dont_write_bytecode = True
import argparse, datetime, fcntl, hashlib, importlib.util, json, os, re, shutil, stat, subprocess
from pathlib import Path

OUTBOX_ID = '1vuAoeGuJKopjTCgdUoeXcgT4EHor4sCM'
FOLDER = 'application/vnd.google-apps.folder'
MAX_LIST_PAGES = 100
spec = importlib.util.spec_from_file_location('receive_drive_drafts', Path(__file__).with_name('receive-drive-drafts.py'))
receiver = importlib.util.module_from_spec(spec); spec.loader.exec_module(receiver)
_shared_spec = importlib.util.spec_from_file_location('shared_rules', Path(__file__).resolve().parent / 'lib' / 'shared_rules.py')
_shared_mod = importlib.util.module_from_spec(_shared_spec); _shared_spec.loader.exec_module(_shared_mod)
_DRIVE_CARD_RECEIVE_SCHEMA = _shared_mod.SHARED_RULES['versions']['drive_card_receive']


def all_items(drive, folder):
    rows = []; token = None; seen = set()
    for _ in range(MAX_LIST_PAGES):
        page = drive.listing(folder, page_token=token)
        if not isinstance(page, dict) or not isinstance(page.get('files'), list) or any(not isinstance(row, dict) for row in page['files']):
            raise ValueError('INVALID_LIST_PAGE')
        if any(page.get(flag) for flag in receiver.native.INCOMPLETE_FLAGS):
            raise ValueError('INCOMPLETE_LISTING')
        rows.extend(page['files'])
        token = page.get('next_page_token')
        if token is None:
            page_limit = getattr(drive, 'page_limit', receiver.native.DEFAULT_PAGE_LIMIT)
            try:
                completeness = receiver.native.listing_completeness(page, page_limit)
            except ValueError as error:
                if str(error) == 'LIST_INCOMPLETE': raise ValueError('INCOMPLETE_LISTING') from error
                raise
            return {'files': rows, 'completeness': completeness}
        if not isinstance(token, str) or not token or token in seen: raise ValueError('INVALID_OR_REPEATED_PAGE_TOKEN')
        seen.add(token)
    raise ValueError('LIST_PAGE_LIMIT_REACHED')


def safe_path(path):
    path = Path(path)
    if not path.is_absolute() or '..' in path.parts or path.is_symlink() or any(p.is_symlink() for p in path.parents):
        raise ValueError('UNSAFE_ROOT_OR_PATH')
    return path


def folder_matches(drive, row, title, parent):
    meta = drive.metadata(row['id'])
    return (meta.get('id') == row['id'] and meta.get('title') == title
            and meta.get('mime_type') == FOLDER and parent in (meta.get('parent_ids') or []))


def preserve(path, raw, *, conflict_only=False):
    safe_path(path)
    if path.exists() or conflict_only:
        if path.exists() and path.read_bytes() == raw: return True
        conflict = path.with_name(path.stem+'-conflict-'+hashlib.sha256(raw).hexdigest()+path.suffix)
        safe_path(conflict)
        if not conflict.exists(): conflict.write_bytes(raw)
        return False
    with path.open('xb') as stream: stream.write(raw)
    return True


def warning_reason(error):
    return str(error) if isinstance(error, ValueError) and re.fullmatch(r'[A-Z_]+', str(error)) else type(error).__name__


def reject_json_constant(value):
    raise ValueError('CARD_DATA_JSON_INVALID')


def declaration_valid(value, episode, revision):
    if not isinstance(value, dict) or set(value) != {'episode','r','files','data_as_of'}: return False
    if value['episode'] != episode or type(value['r']) is not int or value['r'] != revision: return False
    files = value['files']
    if not isinstance(files, dict) or set(files) != set(receiver.NAMES): return False
    if any(not isinstance(i, str) or not re.fullmatch(r'[A-Za-z0-9_-]+', i) for i in files.values()): return False
    if len(set(files.values())) != 3: return False
    date = value['data_as_of']
    if not isinstance(date, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}',date): return False
    try: datetime.date.fromisoformat(date)
    except ValueError: return False
    return True


def collect_card_revision(episode, revision, folder, output_root, drive):
    """Retain the two card originals independently of draft manifests and PNGs."""
    target = safe_path(Path(output_root)/episode/'cards'/('r'+str(revision)))
    target.mkdir(parents=True, exist_ok=True)
    receipt = dict(schema=_DRIVE_CARD_RECEIVE_SCHEMA, episode=episode, revision=revision,
                   folder_id=folder['id'], files=[], warnings=[], complete=False, json_valid=None,
                   at=datetime.datetime.now(datetime.timezone.utc).isoformat(),
                   platform_source='CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED',
                   canonicalWrites=0, registryWrites=0, notionWrites=0)
    receipt_path = safe_path(target/'receipt.json')
    previous = json.loads(receipt_path.read_bytes()) if receipt_path.exists() else {}
    if previous and (previous.get('episode'), previous.get('revision'), previous.get('folder_id')) != (episode, revision, folder['id']):
        raise ValueError('CARD_RECEIPT_IDENTITY_CONFLICT')
    prior = {r['name']: r for r in previous.get('originals', previous.get('files', []))}
    receipt['originals'] = list(prior.values())
    listing = all_items(drive, folder['id'])
    receipt['listing_completeness'] = listing['completeness']
    receipt['listing'] = [{'id': row.get('id'), 'name': row.get('title')} for row in listing['files']]
    for name in ('README.md', 'card-data.json'):
        rows = [r for r in listing['files'] if r.get('title') == name]
        if len(rows) != 1:
            receipt['warnings'].append(name+': MISSING_OR_AMBIGUOUS_CARD_ORIGINAL'); continue
        try:
            ident = rows[0]['id']
            if not isinstance(ident, str) or not re.fullmatch(r'[A-Za-z0-9_-]+', ident): raise ValueError('INVALID_FILE_ID')
            meta = drive.metadata(ident)
            if (meta.get('id') != ident or meta.get('title') != name
                or folder['id'] not in (meta.get('parent_ids') or [])
                or meta.get('mime_type', '').startswith('application/vnd.google-apps.')):
                raise ValueError('CARD_ORIGINAL_METADATA_MISMATCH')
            path = safe_path(target/name)
            old = prior.get(name)
            saved = path.read_bytes() if path.exists() else None
            local_match = old is not None and saved is not None and len(saved) == old['bytes'] and hashlib.sha256(saved).hexdigest() == old['sha256']
            if old and old['driveId'] == ident and local_match and old.get('modifiedTime') == meta.get('modified_time'):
                raw = saved
                row = old
            else:
                raw = drive.raw(meta)
                digest = hashlib.sha256(raw).hexdigest()
                if old and (old['driveId'] != ident or old['sha256'] != digest or not local_match):
                    preserve(path, raw, conflict_only=True)
                    raise ValueError('CARD_IMMUTABLE_ORIGINAL_CHANGED_OR_MISSING')
                if not preserve(path, raw, conflict_only=old is not None):
                    raise ValueError('CARD_IMMUTABLE_ORIGINAL_CHANGED_OR_MISSING')
                row = dict(name=name, driveId=ident, sha256=digest, bytes=len(raw), path=str(path),
                           mime=meta.get('mime_type'), parent_ids=meta.get('parent_ids'), modifiedTime=meta.get('modified_time'))
            receipt['files'].append(row)
            prior[name] = receipt['files'][-1]
            receipt['originals'] = list(prior.values())
            if name == 'card-data.json':
                try: json.loads(raw.decode('utf-8'), parse_constant=reject_json_constant); receipt['json_valid'] = True
                except (ValueError, UnicodeError):
                    receipt['json_valid'] = False
                    receipt['warnings'].append('CARD_DATA_JSON_INVALID')
            receiver.save_json(receipt_path, receipt)
        except Exception as error:
            receipt['warnings'].append(name+': '+warning_reason(error))
    receipt['complete'] = len(receipt['files']) == 2 and len({r['driveId'] for r in receipt['files']}) == 2 and receipt['json_valid'] is True
    receipt['missing'] = [n for n in ('README.md', 'card-data.json') if n not in {r['name'] for r in receipt['files']}]
    receiver.save_json(receipt_path, receipt)
    return dict(revision=revision, complete=receipt['complete'], receipt=str(receipt_path), warnings=receipt['warnings'])


def discover_cards(episode, episode_folder, output_root, drive):
    result = dict(revisions=[], warnings=[])
    cards = [r for r in all_items(drive, episode_folder)['files'] if r.get('title') == 'cards']
    if not cards: return result
    if len(cards) != 1 or not folder_matches(drive, cards[0], 'cards', episode_folder):
        raise ValueError('CARD_FOLDER_AMBIGUOUS_OR_WRONG_PARENT')
    revisions = {}
    for row in all_items(drive, cards[0]['id'])['files']:
        match = re.fullmatch(r'r(0|[1-9]\d*)', row.get('title', ''))
        if match: revisions.setdefault(int(match[1]), []).append(row)
    for revision, folders in sorted(revisions.items()):
        try:
            if len(folders) != 1 or not folder_matches(drive, folders[0], 'r'+str(revision), cards[0]['id']):
                raise ValueError('CARD_REVISION_AMBIGUOUS_OR_WRONG_PARENT')
            result['revisions'].append(collect_card_revision(episode, revision, folders[0], output_root, drive))
        except Exception as error:
            result['warnings'].append('r'+str(revision)+': '+warning_reason(error))
    return result


def collect_revision(episode, revision, folder, output_root, drive):
    listing = all_items(drive, folder['id'])
    rows = listing['files']
    target = safe_path(Path(output_root)/episode/('r'+str(revision)))
    target.mkdir(parents=True, exist_ok=True)
    manifests = [r for r in rows if r.get('title') == 'delivery.json']
    warnings = []; declaration = None; committed = len(manifests) == 1
    if not committed: warnings.append('MISSING_OR_DUPLICATE_DELIVERY_MANIFEST')
    for index, row in enumerate(manifests):
        try:
            meta = drive.metadata(row['id'])
            if meta.get('id') != row['id']: raise ValueError('MANIFEST_ID_MISMATCH')
            raw = drive.raw(meta)
            path = target/('delivery.json' if index == 0 else 'delivery-extra-'+str(index)+'.json')
            if not preserve(path, raw):
                committed = False; warnings.append('IMMUTABLE_MANIFEST_CHANGED')
            if folder['id'] not in (meta.get('parent_ids') or []) or meta.get('mime_type','').startswith('application/vnd.google-apps.'):
                committed = False; warnings.append('MANIFEST_PARENT_OR_MIME_MISMATCH')
            if index == 0: declaration = json.loads(raw.decode('utf-8'))
        except Exception as error:
            committed = False; warnings.append('MANIFEST_READ_ERROR:'+type(error).__name__)
    valid = committed and declaration_valid(declaration, episode, revision)
    if not valid: warnings.append('MANIFEST_NOT_VALID_FOR_THIS_EPISODE_AND_REVISION')
    # Invalid/missing declarations cannot authorize even a partial draft download.
    ids = declaration['files'] if valid else {}
    # The original receive() reads this receipt first; a decode failure there is the only
    # error C-P3-04 may pass over. Everything above (listing, pagination, manifest) already ran.
    corrupt = local_receipt_corruption(safe_path(target/'receipt.json'))
    if corrupt is not None: raise LocalReceiptCorrupt(corrupt)
    target, receipt = receiver.receive(episode, ids, output_root, drive, folder['id'], resume_target=target)
    receipt.update(revision=revision, data_as_of=declaration.get('data_as_of') if isinstance(declaration,dict) else None,
                   commit_present=committed, declaration_valid=valid)
    receipt['revision_listing'] = dict(folder_id=folder['id'], files=rows, fully_paginated=True,
                                       completeness=listing['completeness'])
    declared_ids_listed = set(ids.values()).issubset({row.get('id') for row in rows})
    if not declared_ids_listed: warnings.append('DECLARED_IDS_MISSING_FROM_LISTING')
    parents_valid = all(folder['id'] in (row.get('parent_ids') or []) for row in receipt['files'])
    receipt['complete'] = bool(receipt['complete'] and valid and parents_valid and declared_ids_listed)
    if not parents_valid: warnings.append('CROSS_REVISION_DRAFT_PARENT')
    receipt['warnings'].extend(warnings)
    receiver.save_json(target/'receipt.json',receipt)
    (target/'warnings.md').write_text('# 收件警告（不擋已收候選稿）\n\n'+'\n'.join('- '+w for w in receipt['warnings'])+'\n')
    return dict(revision=revision,complete=receipt['complete'],missing=receipt['missing'],
                warnings=receipt['warnings'],receipt=str(target/'receipt.json'))


ROUND_ALERT_SPOOL_ENV = 'JCV_ROUND_ALERT_SPOOL'


class LocalReceiptCorrupt(Exception):
    """C-P3-04: this round's own local receipt.json no longer decodes (raised at the exact point
    the original flow would read it, after the listing and manifest checks)."""
    def __init__(self, cause):
        super().__init__(type(cause).__name__)
        self.cause = cause


def local_receipt_corruption(path):
    """Only an existing local receipt.json that no longer decodes counts as old-round damage."""
    if not path.exists(): return None
    try:
        json.loads(path.read_text())
        return None
    except (json.JSONDecodeError, UnicodeDecodeError) as error:
        return error


def append_spool_entry(spool, entry):
    """M8 run spool: regular file only (O_NOFOLLOW; O_NONBLOCK so a FIFO fails instead of blocking)."""
    fd = os.open(spool, os.O_WRONLY | os.O_APPEND | os.O_CREAT | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600)
    try:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise OSError('SPOOL_NOT_REGULAR_FILE')
        os.write(fd, (json.dumps(entry, ensure_ascii=False) + '\n').encode('utf-8'))
    finally:
        os.close(fd)


def _emit_round_skip_alert(path_label, episode, skipped_count, total_count, items, notify=None, env=None):
    """Return True only when the summary was handed on (spooled, or sent without error)."""
    if skipped_count <= 0:
        return True
    env = os.environ if env is None else env
    title = f'韭菜之聲｜{path_label} 本輪跳過部分項目（{episode}）'
    detail = '、'.join(items[:10])
    extra = f' …另有 {len(items) - 10} 項' if len(items) > 10 else ''
    body = f'本輪 {path_label}（{episode}）跳過 {skipped_count} 項、共 {total_count} 項。項目：{detail}{extra}'
    try:
        if notify is not None:
            notify(title, body)
            return True
        spool = env.get(ROUND_ALERT_SPOOL_ENV)
        if spool:
            # M8: the scheduled run (run-drive-receive-tick) sends one combined alert for the whole run.
            append_spool_entry(spool, {'path_label': path_label, 'episode': episode, 'skipped': skipped_count,
                                       'total': total_count, 'items': items[:10], 'title': title, 'body': body})
            return True
        node = shutil.which('node') or 'node'
        res = subprocess.run(
            [node, str(Path(__file__).with_name('send-ops-alert.mjs')), title, body],
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
            text=True, timeout=10, check=False,
        )
        if res.returncode != 0 or (res.stderr or '').strip():
            print(f'DRIVE_DISCOVER_ALERT_WARN rc={res.returncode} {(res.stderr or "").strip()[:300]}', file=sys.stderr)
            return False
        return True
    except Exception as error:
        print(f'DRIVE_DISCOVER_ALERT_WARN error={type(error).__name__}', file=sys.stderr)
        return False


def _discover(episode, output_root, state_root, drive, notify=None):
    state_path = safe_path(state_root/(episode+'.json'))
    previous = json.loads(state_path.read_text()) if state_path.exists() else {}
    if previous and previous.get('output_root') != str(output_root): raise ValueError('STATE_OUTPUT_ROOT_MISMATCH')
    result = dict(episode=episode,output_root=str(output_root),revisions=[],warnings=[],latest_seen_revision=None,
                  latest_complete_revision=None,selected_revision=None,selected_is_latest_seen=False,
                  ready_receipts=[],notionWrites=0,canonicalWrites=0,registryWrites=0)
    episode_anchored = False
    skipped_items = []
    revision_total = 0
    episodes = [r for r in all_items(drive,OUTBOX_ID)['files'] if r.get('title') == episode]
    if len(episodes) != 1:
        result['warnings'].append('EPISODE_FOLDER_MISSING_OR_AMBIGUOUS')
    elif not folder_matches(drive,episodes[0],episode,OUTBOX_ID):
        result['warnings'].append('EPISODE_FOLDER_NOT_ANCHORED_TO_FIXED_OUTBOX')
    else:
        episode_anchored = True
        revisions = {}
        for row in all_items(drive,episodes[0]['id'])['files']:
            match = re.fullmatch(r'r(0|[1-9]\d*)',row.get('title',''))
            if match: revisions.setdefault(int(match[1]),[]).append(row)
        if revisions: result['latest_seen_revision'] = max(revisions)
        revision_total = len(revisions)
        ambiguous = False
        failed_revisions = []
        for revision, folders in sorted(revisions.items()):
            if len(folders) != 1 or not folder_matches(drive,folders[0],'r'+str(revision),episodes[0]['id']):
                ambiguous = True; result['warnings'].append('REVISION_FOLDER_AMBIGUOUS_OR_WRONG_PARENT:r'+str(revision)); continue
            # C-P3-04 only: an older round whose local receipt.json no longer decodes may be
            # passed over when a strictly newer round is complete. Listing, pagination, identity,
            # path and Drive errors (B-P3-08/09) are never caught here and keep stopping the tick.
            try:
                record = collect_revision(episode,revision,folders[0],output_root,drive)
            except LocalReceiptCorrupt as error:
                failed_revisions.append((revision, error.cause))
                reason = warning_reason(error.cause)
                result['warnings'].append('r'+str(revision)+': LOCAL_RECEIPT_CORRUPT:'+reason)
                skipped_items.append(f'r{revision}(LOCAL_RECEIPT_CORRUPT)')
                continue
            result['revisions'].append(record)
            if record['warnings']: result['warnings'].append('r'+str(revision)+': '+ '; '.join(record['warnings']))
        complete = [r for r in result['revisions'] if r['complete']]
        if failed_revisions:
            # Only an actually selectable, strictly newer complete round may pass over the damage:
            # with any ambiguous round nothing is selected, so stop on the receipt error as before.
            if ambiguous or not complete:
                raise failed_revisions[0][1]
            latest_complete_rev = max(r['revision'] for r in complete)
            for failed_rev, failed_err in failed_revisions:
                if failed_rev >= latest_complete_rev:
                    raise failed_err
        if complete:
            latest = max(complete,key=lambda r:r['revision'])
            result['latest_complete_revision'] = latest['revision']
            if not ambiguous:
                result['selected_revision'] = latest['revision']
                result['ready_receipts'] = [latest['receipt']]
    result['selected_is_latest_seen'] = result['selected_revision'] is not None and result['selected_revision'] == result['latest_seen_revision']
    result['selection_reason'] = 'LATEST_COMPLETE' if result['selected_is_latest_seen'] else ('OLDER_COMPLETE_NEWER_INCOMPLETE' if result['selected_revision'] is not None else 'NO_UNAMBIGUOUS_COMPLETE_REVISION')
    emitted = previous.get('emitted_signatures',[])
    if result['ready_receipts']:
        selected = json.loads(Path(result['ready_receipts'][0]).read_text())
        signature = hashlib.sha256(json.dumps([result['selected_revision'], [(r['name'],r['driveId'],r['sha256']) for r in selected['files']]],sort_keys=True).encode()).hexdigest()
        if signature in emitted: result['ready_receipts'] = []
        else: emitted.append(signature)
    result['emitted_signatures'] = emitted
    # Persist the three-draft acknowledgement before any card I/O. Even SIGKILL
    # or KeyboardInterrupt during cards cannot cause ready_receipts to re-emit.
    receiver.save_json(state_path, result)
    # Card rounds have their own path and receipt. Missing, invalid or unreadable
    # cards must never invalidate or replace the complete three-draft selection.
    result['cards'] = dict(revisions=[], warnings=[])
    if episode_anchored:
        try: result['cards'] = discover_cards(episode, episodes[0]['id'], output_root, drive)
        except Exception as error: result['cards']['warnings'].append('CARD_DISCOVERY_FAILED:'+warning_reason(error))
    result['skipped_revisions'] = skipped_items
    # Alert once per change: the tick repeats every few minutes and the same damaged old round
    # must not page again on every tick. The set counts as alerted only after it was handed on,
    # so a failed hand-off is retried on the next tick instead of being lost.
    alerted = previous.get('alerted_skipped_revisions', [])
    if skipped_items and skipped_items != alerted:
        if _emit_round_skip_alert('drive-receive discover', episode, len(skipped_items),
                                  max(revision_total, len(skipped_items)), skipped_items, notify=notify):
            alerted = skipped_items
    elif not skipped_items:
        alerted = []
    result['alerted_skipped_revisions'] = alerted
    receiver.save_json(state_path,result)
    return result


def discover(episode, output_root, state_root, drive, notify=None):
    if not re.fullmatch(r'ep[1-9]\d*',episode): raise ValueError('INVALID_EPISODE')
    output_root = safe_path(output_root); state_root = safe_path(state_root)
    state_root.mkdir(parents=True,exist_ok=True)
    lock_path = safe_path(state_root/(episode+'.lock'))
    with lock_path.open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        return _discover(episode,output_root,state_root,drive,notify=notify)


def main(argv=None, drive=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--episode',required=True)
    parser.add_argument('--output-root',required=True,type=Path)
    parser.add_argument('--state-root',required=True,type=Path)
    parser.add_argument('--reader',choices=('drive-api','codex-apps'),
                        help='Drive reader; default PODCAST_DRIVE_READER or drive-api (codex-apps is the explicit fallback)')
    args = parser.parse_args(argv)
    owned = drive is None
    try:
        if owned:
            reader_spec = importlib.util.spec_from_file_location('drive_api_reader', Path(__file__).parent/'lib/drive-api-reader.py')
            reader = importlib.util.module_from_spec(reader_spec); reader_spec.loader.exec_module(reader)
            drive = reader.open_reader(name=args.reader)
        print(json.dumps(discover(args.episode,args.output_root,args.state_root,drive),ensure_ascii=False))
        return 0
    except Exception as error:
        print(json.dumps({'status':'STOPPED','error':str(error),'kind':type(error).__name__}))
        return 2
    finally:
        if owned and drive is not None: drive.close()


if __name__ == '__main__': sys.exit(main())
