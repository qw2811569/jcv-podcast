#!/usr/bin/env python3
"""Report only by default: list data-cache and compare a preserved manifest with Drive originals.

JP-96: --resolve-root classifies a fresh read-only readback of the pinned old batch;
only with --commit and an owner-approval record does it write one receipt or one
abandonment record. It never uploads, retries, or edits the intent/manifest."""
import sys
sys.dont_write_bytecode = True
import argparse
import datetime as dt
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import tempfile


def load(relative):
    spec = importlib.util.spec_from_file_location('mirror_readback', Path(__file__).parent/relative)
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module


mirror = load('blocked-data-mirror.py')
cutover = mirror.cutover_module()  # one instance shared with the gate
FOLDER = 'application/vnd.google-apps.folder'


def compare(drive, files):
    listings = {}

    def listing(parent):
        if parent not in listings:
            result = drive.listing(parent)  # Adapter fails closed for partial/unbounded listings.
            listings[parent] = result['files']
        return listings[parent]

    def name(meta):
        return meta.get('name') or meta.get('title')

    rows, witnesses = [], []
    root_count = len(listing(mirror.CACHE_ID))
    for source in files:
        rel = Path(source['relative_path'])
        row = {k: source[k] for k in ('relative_path', 'bytes', 'sha256', 'valid_original') if k in source}
        rows.append(row)
        parent = mirror.CACHE_ID
        try:
            for part in rel.parts[:-1]:
                same = [item for item in listing(parent) if name(item) == part]
                if not same:
                    row['status'] = 'PARENT_ABSENT'; break
                if len(same) != 1:
                    row['status'] = 'PARENT_AMBIGUOUS'; break
                meta = drive.metadata(same[0]['id'])
                if (meta.get('id') != same[0]['id'] or name(meta) != part or meta.get('parent_ids') != [parent]
                        or meta.get('mime_type') != FOLDER or meta.get('trashed', False)):
                    row['status'] = 'PARENT_METADATA_MISMATCH'; break
                parent = same[0]['id']
            else:
                version = rel.stem+'-sha256-'+source['sha256']+rel.suffix
                candidates = [item for item in listing(parent) if name(item) in (rel.name, version)]
                if not candidates:
                    row['status'] = 'FILE_ABSENT'; continue
                if len({name(item) for item in candidates}) != len(candidates):
                    row['status'] = 'FILE_AMBIGUOUS'; continue
                row['candidates'] = details = []
                exact = []
                for item in candidates:
                    ident, filename = item['id'], name(item)
                    detail = {'name': filename, 'file_id': ident}
                    details.append(detail)
                    meta = drive.metadata(ident)
                    if (meta.get('id') != ident or name(meta) != filename or meta.get('parent_ids') != [parent]
                            or meta.get('trashed', False)):
                        detail['status'] = 'METADATA_SCOPE_MISMATCH'; continue
                    size, mime = meta.get('size'), meta.get('mime_type')
                    provider_sha = meta.get('sha256_checksum') or meta.get('sha256Checksum')
                    detail.update(size=size, mime_type=mime, provider_sha256=provider_sha)
                    if str(size) != str(source['bytes']) or mime != source.get('mime'):
                        detail['status'] = 'SIZE_OR_MIME_MISMATCH'; continue
                    try:
                        raw = drive.raw(meta)
                    except (OSError, ValueError, RuntimeError):
                        detail['status'] = 'NAME_SIZE_MATCH_RAW_UNAVAILABLE'; continue
                    sha = hashlib.sha256(raw).hexdigest()
                    detail.update(raw_sha256=sha, raw_bytes=len(raw))
                    if len(raw) != source['bytes'] or sha != source['sha256'] or provider_sha not in (None, sha):
                        detail['status'] = 'RAW_MISMATCH'; continue
                    detail['status'] = 'RAW_VERIFIED'
                    exact.append({'relative_path': str(rel), 'file_id': ident, 'parent_id': parent, 'bytes': len(raw),
                                  'sha256': sha, 'readback_sha256': sha, 'mime_type': mime})
                row['status'] = 'RAW_VERIFIED' if len(exact) == 1 else 'REVIEW_REQUIRED'
                if len(exact) == 1:witnesses.extend(exact)
        except (OSError, ValueError, RuntimeError):
            row['status'] = 'READ_ONLY_LOOKUP_FAILED'

    complete = mirror.validate_upload({'status': 'DONE', 'files': witnesses}, files)
    return {'root_entries': root_count, 'files': rows, 'verified_files': len(witnesses),
            'readback_basis': 'EXACT_MANIFEST_EVIDENCE_CONTROLLER_REVIEW' if complete else 'KEEP_UNKNOWN',
            'verified_rows_not_a_receipt': witnesses}


class StrictListing:
    """Absence claims need a declared-complete listing with unique IDs and names."""
    def __init__(self, drive):
        self.drive = drive

    def listing(self, ident):
        result = self.drive.listing(ident)
        rows = result.get('files') if isinstance(result, dict) else None
        if (not result.get('completeness') or not isinstance(rows, list)
                or any(not isinstance(row, dict) or not row.get('id') or not (row.get('name') or row.get('title')) for row in rows)
                or len({row['id'] for row in rows}) != len(rows)):
            raise ValueError('LIST_INCOMPLETE')
        return result

    def metadata(self, ident):
        return self.drive.metadata(ident)

    def raw(self, meta):
        return self.drive.raw(meta)


def byte_count(value):
    """A legal byte count: non-negative int, or a plain decimal string; never bool/float/sign."""
    if type(value) is int:
        return value if value >= 0 else None
    if isinstance(value, str) and value.isascii() and value.isdigit():
        return int(value)
    return None


def definitely_different(detail, source):
    """Proven other bytes, with no contradicting evidence; anything weaker stays unknown."""
    provider = detail.get('provider_sha256')
    if detail.get('status') == 'RAW_MISMATCH':
        # Complete raw (length = metadata size = manifest bytes), provider SHA absent or equal
        # to the raw SHA, and that SHA differs. Truncated or self-contradicting raw is not proof.
        raw_sha = detail.get('raw_sha256')
        return (isinstance(raw_sha, str) and len(raw_sha) == 64 and raw_sha != source['sha256']
                and detail.get('raw_bytes') == byte_count(detail.get('size')) == source['bytes']
                and provider in (None, raw_sha))
    if detail.get('status') == 'SIZE_OR_MIME_MISMATCH':
        # Size alone proves other bytes only for the same original type: MIME must be present and equal.
        size = byte_count(detail.get('size'))
        return (size is not None and size != source['bytes'] and provider != source['sha256']
                and detail.get('mime_type') is not None and detail.get('mime_type') == source.get('mime'))
    return False


def exact_row(row, source):
    """One raw-exact candidate. The uploader's legal pair is accepted: the original name holds
    other bytes and the exact copy is `<stem>-sha256-<sha><suffix>`. Anything else stays unknown."""
    details = row.get('candidates', [])
    exact = [item for item in details if item.get('status') == 'RAW_VERIFIED']
    if row.get('status') != 'RAW_VERIFIED' or len(exact) != 1:
        return False
    if len(details) == 1:
        return True
    rel = Path(source['relative_path'])
    version = rel.stem+'-sha256-'+source['sha256']+rel.suffix
    other = [item for item in details if item is not exact[0]]
    return (len(details) == 2 and exact[0].get('name') == version and other[0].get('name') == rel.name
            and definitely_different(other[0], source))


def classify(report, files):
    """RECEIPT only for exact full readback; ABANDON only for complete, definite absence of all rows."""
    if mirror.all_absent(report, files):
        return 'ABANDON'
    rows = report.get('files', [])
    if ([row.get('relative_path') for row in rows] == [row['relative_path'] for row in files]
            and all(exact_row(row, source) for row, source in zip(rows, files))
            and report.get('readback_basis') == 'EXACT_MANIFEST_EVIDENCE_CONTROLLER_REVIEW'
            and mirror.validate_upload({'status': 'DONE', 'files': report['verified_rows_not_a_receipt']}, files)):
        return 'RECEIPT'
    return 'KEEP_UNKNOWN'


def write_once(path, value):
    """Atomic, no-overwrite commit point; a crash before link leaves no record."""
    with tempfile.NamedTemporaryFile(mode='w', dir=path.parent, prefix='.resolution-', delete=False) as output:
        temporary = Path(output.name)
        json.dump(value, output, ensure_ascii=False, indent=2)
        output.write('\n'); output.flush(); os.fsync(output.fileno())
    try:
        os.link(temporary, path)
        directory = os.open(path.parent, os.O_RDONLY)
        try:os.fsync(directory)
        finally:os.close(directory)
    finally:
        temporary.unlink(missing_ok=True)


def resolve(root, drive_factory, commit=False, approval=None, now=None):
    """Close only the pinned batch from a fresh readback, under the shared single-writer lock."""
    root = root.absolute()
    if '..' in root.parts or root.resolve().is_relative_to(cutover.LEGACY_ROOT.parents[3]):
        raise ValueError('RESOLUTION_REQUIRES_MAC_CUTOVER_ROOT')
    if commit:
        mirror.require_owner_approval(approval, cutover)
    batch = root/'batches'/cutover.BATCH
    # Open the existing lock only: never create it or write its contents (preview is writes 0).
    try:
        fd = os.open(root/'mirror.lock', os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
    except FileNotFoundError as error:
        raise ValueError('MIRROR_LOCK_MISSING') from error
    with mirror.shared_lock(root, fd) as acquired:
        if not acquired:
            raise ValueError('BUSY_SHARED_MIRROR_LOCK')
        evidence = cutover.verify_marker(root)['legacy_evidence']
        if (evidence['manifest_sha256'], evidence['intent_sha256']) != (cutover.MANIFEST_SHA256, cutover.INTENT_SHA256):
            raise ValueError('UNSUPPORTED_BATCH_IDENTITY')
        manifest = mirror.load_state(batch/'manifest.json')
        files = manifest['files']
        if manifest.get('allowed_root') != mirror.CACHE_ID:
            raise ValueError('WRONG_MIRROR_DRIVE_ROOT')
        receipt, abandon = batch/'upload-receipt.json', batch/mirror.ABANDON_RECORD
        if receipt.exists() or receipt.is_symlink():
            mirror.require_readback(mirror.load_state(receipt), files, batch)
            return {'status': 'ALREADY_RECEIPTED', 'committed': False}
        if abandon.exists() or abandon.is_symlink():
            mirror.abandoned_rows(root)
            return {'status': 'ALREADY_ABANDONED', 'committed': False}
        drive = drive_factory()
        try:
            report = compare(StrictListing(drive), files)
        except (OSError, ValueError, RuntimeError, KeyError, TypeError) as error:
            report = {'error_type': type(error).__name__, 'readback_basis': 'KEEP_UNKNOWN', 'files': []}
            if type(error) is ValueError and str(error) in ('LIST_LIMIT_REACHED', 'LIST_INCOMPLETE'):
                report['error_code'] = str(error)
        finally:
            drive.close()
        report.update(legacy_evidence=evidence, folder_id=mirror.CACHE_ID,
                      time_utc=(now or dt.datetime.now(dt.timezone.utc)).isoformat())
        decision = classify(report, files)
        result = {'status': decision, 'committed': False, 'readback_report': report,
                  'readback_report_sha256': mirror.canonical_digest(report)}
        if not commit or decision == 'KEEP_UNKNOWN':
            return result
        audit = {'owner_approval': approval, 'readback_report': report,
                 'readback_report_sha256': result['readback_report_sha256']}
        if decision == 'RECEIPT':
            value = {'status': 'DONE', 'files': report['verified_rows_not_a_receipt'],
                     'resolution': 'READBACK_RECEIPT_NO_UPLOAD', **audit}
            mirror.require_readback(value, files, batch)
            write_once(receipt, value)
        else:
            value = {'schema': cutover.ABANDON_SCHEMA, 'status': cutover.ABANDONED, 'batch': cutover.BATCH,
                     'manifest_sha256': evidence['manifest_sha256'], 'intent_sha256': evidence['intent_sha256'],
                     'suppressed': mirror.suppressed_rows(files), **audit}
            mirror.check_abandon_record(value, batch, cutover)
            write_once(abandon, value)
        return {**result, 'committed': True}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--legacy-root', type=Path, default=cutover.LEGACY_ROOT)
    p.add_argument('--resolve-root', type=Path, help='Mac cutover state root; classify the pinned batch (writes 0 without --commit)')
    p.add_argument('--commit', action='store_true', help='Write one receipt or abandonment record; never uploads')
    p.add_argument('--owner-approval', type=Path, help='JSON record of the owner ruling for the pinned batch')
    args = p.parse_args()
    if args.commit and not (args.resolve_root and args.owner_approval):
        p.error('--commit requires --resolve-root and --owner-approval')
    if args.resolve_root:
        try:
            mirror.require_development_host()
            approval = json.loads(args.owner_approval.read_bytes()) if args.commit else None
            result = resolve(args.resolve_root, lambda: load('lib/drive-native-adapter.py').NativeDrive(),
                             args.commit, approval)
        except (OSError, ValueError, RuntimeError, KeyError, TypeError) as error:
            result = {'status': 'KEEP_UNKNOWN', 'committed': False, 'error_type': type(error).__name__}
            if type(error) is ValueError and ':' not in str(error):
                result['error_code'] = str(error)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0 if result['status'] in ('RECEIPT', 'ABANDON', 'ALREADY_RECEIPTED', 'ALREADY_ABANDONED') else 2
    report = {'schema': 'mirror-readback-report/v1', 'time_utc': dt.datetime.now(dt.timezone.utc).isoformat(),
              'read_only': True, 'state_changed': False, 'folder_id': mirror.CACHE_ID, 'readback_basis': 'KEEP_UNKNOWN'}
    exit_code = 2
    try:
        report['legacy_evidence'] = cutover.evidence(args.legacy_root)
        manifest = json.loads((args.legacy_root/'batches'/cutover.BATCH/'manifest.json').read_bytes())
        if manifest.get('allowed_root') != mirror.CACHE_ID:
            raise ValueError('WRONG_MIRROR_DRIVE_ROOT')
        report['manifest_valid_originals'] = sum(row.get('valid_original') is True for row in manifest['files'])
        drive = load('lib/drive-native-adapter.py').NativeDrive()
        try:
            report.update(compare(drive, manifest['files']))
        finally:
            drive.close()
        exit_code = 0 if report['readback_basis'] != 'KEEP_UNKNOWN' else 2
    except (OSError, ValueError, RuntimeError, KeyError, TypeError) as error:
        # Never serialize provider response bodies or credentials.
        report.update(error_type=type(error).__name__, readback_basis='KEEP_UNKNOWN')
        if type(error) is ValueError and str(error) in ('LIST_LIMIT_REACHED', 'LIST_INCOMPLETE', 'WRONG_MIRROR_DRIVE_ROOT'):
            report['error_code'] = str(error)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return exit_code


if __name__ == '__main__':
    raise SystemExit(main())
