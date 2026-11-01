#!/usr/bin/env python3
"""Compare a producer's byte receipt with an independent, read-only Drive raw fetch."""
import sys
sys.dont_write_bytecode = True
import argparse
import datetime as dt
import hashlib
import importlib.util
import json
from pathlib import Path
import re

LIMIT = 4 * 1024 * 1024  # Existing NativeDrive.raw compatibility limit.
ID = re.compile(r'[A-Za-z0-9_-]+')


def native_drive():
    source = Path(__file__).parent / 'lib/drive-native-adapter.py'
    spec = importlib.util.spec_from_file_location('binary_native_drive', source)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.NativeDrive()


def producer_receipt(value):
    if not isinstance(value, dict) or value.get('schema') != 'binary-producer/v1':
        raise ValueError('PRODUCER_SCHEMA')
    name = value.get('file_name')
    if not isinstance(name, str) or not name or name in {'.', '..'} or '/' in name or '\\' in name:
        raise ValueError('PRODUCER_FILE_NAME')
    mime = value.get('mime_type')
    if not isinstance(mime, str) or '/' not in mime or mime.startswith('application/vnd.google-apps.'):
        raise ValueError('PRODUCER_RAW_MIME')
    size = value.get('bytes')
    if type(size) is not int or not 0 < size <= LIMIT:
        raise ValueError('PRODUCER_BYTES_LIMIT')
    if not isinstance(value.get('sha256'), str) or not re.fullmatch('[0-9a-f]{64}', value['sha256']):
        raise ValueError('PRODUCER_SHA256')
    return {key: value[key] for key in ('schema', 'file_name', 'mime_type', 'bytes', 'sha256')}


def metadata_receipt(meta, ident, parent, expected):
    if not isinstance(meta, dict) or meta.get('id') != ident:
        raise ValueError('DRIVE_ID_MISMATCH')
    parents = meta.get('parent_ids')
    if not isinstance(parents, list) or parent not in parents:
        raise ValueError('DRIVE_PARENT_MISMATCH')
    if meta.get('mime_type') != expected['mime_type']:
        raise ValueError('DRIVE_MIME_MISMATCH')
    if meta.get('title') != expected['file_name']:
        raise ValueError('DRIVE_NAME_MISMATCH')
    size = meta.get('size')
    if type(size) is int:
        pass
    elif isinstance(size, str) and re.fullmatch('[0-9]+', size):
        size = int(size)
    else:
        raise ValueError('DRIVE_SIZE_INVALID')
    if size != expected['bytes']:
        raise ValueError('DRIVE_SIZE_MISMATCH')
    return {'id': ident, 'parent_ids': parents, 'mime_type': meta['mime_type'],
            'file_name': meta['title'], 'bytes': size}


def save(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def error_code(error):
    # Never persist provider URLs or opaque transport errors that may contain secrets.
    known = str(error)
    return known if re.fullmatch('[A-Z][A-Z0-9_]*', known) else type(error).__name__


def verify(ident, parent, producer, out, drive=None):
    if not isinstance(ident, str) or not ID.fullmatch(ident) or not isinstance(parent, str) or not ID.fullmatch(parent):
        raise ValueError('INVALID_DRIVE_ID')
    expected = producer_receipt(producer)
    out = Path(out)
    out.mkdir(parents=True, exist_ok=False)
    save(out / 'producer.json', producer)
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=8)))
    receipt = {'schema': 'drive-binary-readback/v1', 'checked_at': now.isoformat(),
               'date_label': now.strftime('%Y-%m-%d(%a)'), 'status': 'FAIL',
               'producer': expected, 'drive_id': ident, 'expected_parent': parent,
               'raw_file': None, 'proof': 'Drive raw bytes match producer-declared SHA; original provenance requires same-session producer evidence'}
    owned = drive is None
    try:
        if owned:
            drive = native_drive()
        before = drive.metadata(ident)
        receipt['drive'] = metadata_receipt(before, ident, parent, expected)
        raw = drive.raw(before)
        (out / 'original.bin').write_bytes(raw)
        receipt['raw_file'] = 'original.bin'
        receipt['raw_bytes'] = len(raw)
        receipt['raw_sha256'] = hashlib.sha256(raw).hexdigest()
        if len(raw) != expected['bytes']:
            raise ValueError('RAW_BYTES_MISMATCH')
        if receipt['raw_sha256'] != expected['sha256']:
            raise ValueError('RAW_SHA256_MISMATCH')
        after = metadata_receipt(drive.metadata(ident), ident, parent, expected)
        if after != receipt['drive']:
            raise ValueError('DRIVE_METADATA_CHANGED')
        receipt['status'] = 'PASS_INDEPENDENT_RAW'
    except Exception as error:
        receipt['error'] = error_code(error)
    finally:
        if owned and drive is not None:
            try:
                drive.close()
            except Exception as error:
                receipt['status'] = 'FAIL'
                receipt['close_error'] = error_code(error)
    save(out / 'readback.json', receipt)
    return receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--file-id', required=True)
    parser.add_argument('--parent', required=True)
    parser.add_argument('--producer', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True, help='New directory; existing evidence is never replaced')
    args = parser.parse_args()
    try:
        producer = json.loads(args.producer.read_text(encoding='utf-8'))
        result = verify(args.file_id, args.parent, producer, args.out)
    except Exception as error:
        result = {'schema': 'drive-binary-readback/v1', 'status': 'FAIL', 'error': error_code(error)}
        try:
            # Exclusive creation also preserves prior evidence on an invalid rerun.
            args.out.mkdir(parents=True, exist_ok=False)
            save(args.out / 'readback.json', result)
        except Exception:
            # No filesystem can promise a receipt if the output is unwritable or already exists.
            pass
    print(json.dumps(result, ensure_ascii=False))
    return 0 if result['status'] == 'PASS_INDEPENDENT_RAW' else 2


if __name__ == '__main__':
    raise SystemExit(main())
