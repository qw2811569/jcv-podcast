#!/usr/bin/env python3
"""Report only: list data-cache and compare a preserved manifest with Drive originals."""
import sys
sys.dont_write_bytecode = True
import argparse
import datetime as dt
import hashlib
import importlib.util
import json
from pathlib import Path


def load(relative):
    spec = importlib.util.spec_from_file_location('mirror_readback', Path(__file__).parent/relative)
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module


mirror = load('blocked-data-mirror.py')
cutover = load('lib/mirror_cutover.py')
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
                    detail['raw_sha256'] = sha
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


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--legacy-root', type=Path, default=cutover.LEGACY_ROOT)
    args = p.parse_args()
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
