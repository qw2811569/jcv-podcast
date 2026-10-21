"""Materialize pinned historical input bytes only; never consult a live workspace."""
import gzip
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import tarfile

PINS_SHA256 = 'bd886584efddb27adb47fd42f4bd6a16dfa6408867f292012b3c28aae1fbda94'
MAX_ARCHIVE_CONTENT = 128 * 1024 * 1024


def _read(path, maximum, kind):
    try:
        with path.open('rb') as stream:
            result = stream.read(maximum + 1)
    except FileNotFoundError as error:
        raise ValueError('EP63_FIXTURE_MISSING ' + kind) from error
    if len(result) > maximum:
        raise ValueError('EP63_FIXTURE_TOO_LARGE ' + kind)
    return result


def materialize(target, *, fixture_dir=None):
    fixture_dir = Path(fixture_dir) if fixture_dir is not None else Path(__file__).parent
    pins_bytes = _read(fixture_dir / 'source-pins.json', 1024 * 1024, 'manifest')
    if hashlib.sha256(pins_bytes).hexdigest() != PINS_SHA256:
        raise ValueError('EP63_FIXTURE_MANIFEST_DRIFT')
    pins = json.loads(pins_bytes)
    if (pins['schema'] != 'ep63-exact-inventory-fixture/v1'
            or pins['source_file_count'] != 143 or pins['source_bytes'] != 73176335
            or pins['archive']['path'] != 'bytes.tar.gz'):
        raise ValueError('EP63_FIXTURE_SHAPE')
    blob = _read(fixture_dir / 'bytes.tar.gz', pins['archive']['bytes'], 'archive')
    if (len(blob) != pins['archive']['bytes']
            or hashlib.sha256(blob).hexdigest() != pins['archive']['sha256']):
        raise ValueError('EP63_FIXTURE_BUNDLE_DRIFT')
    rows = pins['rows']
    names = [row['path'] for row in rows]
    if len(rows) != 143 or len(set(names)) != 143 or sum(row['bytes'] for row in rows) != 73176335:
        raise ValueError('EP63_FIXTURE_INVENTORY_DRIFT')
    for name in names:
        parts = name.split('/')
        if PurePosixPath(name).is_absolute() or any(part in ('', '.', '..') or '\\' in part for part in parts):
            raise ValueError('EP63_FIXTURE_UNSAFE_PATH')
    with gzip.GzipFile(fileobj=io.BytesIO(blob)) as stream:
        content = stream.read(MAX_ARCHIVE_CONTENT + 1)
    if len(content) > MAX_ARCHIVE_CONTENT:
        raise ValueError('EP63_FIXTURE_TOO_LARGE archive content')
    payloads = []
    with tarfile.open(fileobj=io.BytesIO(content), mode='r:') as archive:
        members = archive.getmembers()
        if [member.name for member in members] != names:
            raise ValueError('EP63_FIXTURE_ARCHIVE_INVENTORY_DRIFT')
        for row, member in zip(rows, members):
            if not member.isreg() or member.size != row['bytes']:
                raise ValueError('EP63_FIXTURE_ARCHIVE_ENTRY_DRIFT')
            with archive.extractfile(member) as stream:
                data = stream.read(row['bytes'] + 1)
            if len(data) != row['bytes'] or hashlib.sha256(data).hexdigest() != row['sha256']:
                raise ValueError('EP63_FIXTURE_SOURCE_DRIFT ' + row['path'])
            payloads.append((row['path'], data))
    # Validate every source before creating the caller's new, private replay root.
    target = Path(target)
    target.mkdir(mode=0o700)
    for name, data in payloads:
        path = target / name
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open('xb') as stream:
            stream.write(data)
        os.chmod(path, 0o444)
    return target
