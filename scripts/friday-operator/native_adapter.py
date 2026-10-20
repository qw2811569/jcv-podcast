"""B3 fail-closed candidate, NOT an implemented native transaction engine.

Only source integrity and the ORIGINAL Capture structure can be inspected.
No native Permit issuer, owner dispatcher, lease acquisition or rollback exists.
The original synthetic distribution and its refusal conditions stay untouched.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import stat
import sys
from types import ModuleType

ROOT = Path(__file__).resolve().parent
FROZEN_SOURCE_SHA = '6e78ef808967fe42da09103ed62b2f7b7bfbc86ec1f545231380517afdc0efae'
CONTRACT_FILES = (
    'source/friday-r13-operator/friday_operator.py',
    'source/friday-r17-phase/native_collector.py',
    'source/friday-r15-bridge/capture_guard.py',
)
RUNTIME_FILES = frozenset(('native_adapter.py', 'native_entry.py', *CONTRACT_FILES))
BLOCKERS = (
    'NATIVE_PERMIT_ISSUER_UNAVAILABLE',
    'NATIVE_ROOT_OWNER_MUTATION_RUNNER_UNREVIEWED',
    'NATIVE_CHECKED_LEASE_UNAVAILABLE',
    'NATIVE_CAPTURE_CONTEXT_UNAVAILABLE',
    'NATIVE_PHASE_JOURNAL_AND_TRANSACTION_RESTORE_UNAVAILABLE',
    'NEW_TREE_CI_AND_INDEPENDENT_SIGNATURES_UNAVAILABLE',
)


class Refused(RuntimeError):
    """Static public codes only; no private input or exception text escapes."""


def _need(ok, code):
    if not ok:
        raise Refused(code)


def _unique(pairs):
    result = {}
    for key, value in pairs:
        _need(key not in result, 'DUPLICATE_SOURCE_KEY')
        result[key] = value
    return result


def _json(raw):
    try:
        return json.loads(raw, object_pairs_hook=_unique,
                          parse_constant=lambda _: (_ for _ in ()).throw(Refused('NONFINITE_SOURCE_JSON')))
    except (ValueError, UnicodeError):
        raise Refused('INVALID_SOURCE_JSON') from None


def _signature(row):
    return (row.st_dev, row.st_ino, row.st_mode, row.st_uid, row.st_gid,
            row.st_size, row.st_mtime_ns, row.st_ctime_ns)


def _read(path):
    """Bounded fd-relative read; source parents and leaf cannot be aliases."""
    path = Path(path)
    _need(path.is_absolute() and '..' not in path.parts, 'SOURCE_PATH_SCOPE')
    directory = os.open('/', os.O_RDONLY | os.O_DIRECTORY)
    try:
        for part in path.parts[1:-1]:
            child = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=directory)
            os.close(directory); directory = child
        fd = os.open(path.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory)
        try:
            before = os.fstat(fd)
            _need(stat.S_ISREG(before.st_mode) and before.st_size <= 4 * 1024**2, 'SOURCE_NOT_BOUNDED_REGULAR')
            chunks = []; size = 0
            while True:
                chunk = os.read(fd, min(65536, 4 * 1024**2 + 1 - size))
                if not chunk: break
                chunks.append(chunk); size += len(chunk)
                _need(size <= 4 * 1024**2, 'SOURCE_NOT_BOUNDED_REGULAR')
            _need(size == before.st_size and _signature(before) == _signature(os.fstat(fd)) and
                  _signature(before) == _signature(os.stat(path.name, dir_fd=directory, follow_symlinks=False)),
                  'SOURCE_READ_RACE')
            return b''.join(chunks)
        finally:
            os.close(fd)
    finally:
        os.close(directory)


def _rows(rows):
    _need(type(rows) is list, 'SOURCE_ROWS_REQUIRED')
    result = {}
    for row in rows:
        _need(type(row) is dict and set(row) == {'path', 'bytes', 'sha256'}, 'SOURCE_ROW_SCOPE')
        name = row['path']
        _need(type(name) is str and name and not name.startswith('/') and
              all(p not in ('', '.', '..') for p in name.split('/')) and name not in result, 'SOURCE_PATH_SCOPE')
        _need(type(row['bytes']) is int and row['bytes'] > 0 and type(row['sha256']) is str and
              len(row['sha256']) == 64 and all(c in '0123456789abcdef' for c in row['sha256']), 'SOURCE_ROW_INVALID')
        result[name] = row
    return result


def _check_bytes(raw, row):
    _need(len(raw) == row['bytes'] and hashlib.sha256(raw).hexdigest() == row['sha256'], 'SOURCE_BYTES_DRIFT')


def verify_distribution(root=ROOT):
    """Local consistency only. C1 must pin this manifest independently.

    All 28 frozen sources are checked, although just three are loaded for types
    and structural validation. Tests never become production source members.
    """
    try:
        root = Path(root)
        raw = _read(root / 'NATIVE-SOURCE.json'); manifest = _json(raw)
        _need(type(manifest) is dict and set(manifest) == {
            'schema', 'status', 'nativeAllowed', 'formal', 'runtimeFiles', 'frozenSource', 'frozenFiles'}, 'NATIVE_SOURCE_SCOPE')
        _need(manifest['schema'] == 'friday-b3-native-source/v1' and
              manifest['status'] == 'BLOCKED_NATIVE_CONTRACT' and manifest['nativeAllowed'] is False and
              manifest['formal'] is False, 'NATIVE_SOURCE_MODE')
        runtime = _rows(manifest['runtimeFiles'])
        _need(set(runtime) == RUNTIME_FILES, 'NATIVE_IMPORT_CLOSURE_DRIFT')
        original_raw = _read(root / 'SOURCE.json')
        _need(hashlib.sha256(original_raw).hexdigest() == FROZEN_SOURCE_SHA, 'FROZEN_SOURCE_MANIFEST_DRIFT')
        _need(manifest['frozenSource'] == {'path': 'SOURCE.json', 'bytes': len(original_raw),
                                        'sha256': FROZEN_SOURCE_SHA}, 'FROZEN_SOURCE_BINDING')
        original = _json(original_raw)
        _need(original['nativeAllowed'] is False and original['formal'] is False and
              original['sourceFiles'] == 28, 'FROZEN_SOURCE_MODE')
        frozen = _rows(manifest['frozenFiles'])
        expected = {'source/' + row['path']: dict(row, path='source/' + row['path']) for row in original['files']}
        _need(frozen == expected and len(frozen) == 28, 'FROZEN_SOURCE_CLOSURE_DRIFT')
        combined = dict(frozen)
        for name, row in runtime.items():
            _need(name not in combined or combined[name] == row, 'IMPORT_PIN_DISAGREEMENT')
            combined[name] = row
        sources = {}
        for name, row in combined.items():
            sources[name] = _read(root / name); _check_bytes(sources[name], row)
        actual = {str(p.relative_to(root)) for p in (root / 'source').rglob('*.py')}
        _need(actual == set(frozen), 'FROZEN_SOURCE_CLOSURE_DRIFT')
        return dict(manifest, subject=hashlib.sha256(raw).hexdigest(), _sources=sources)
    except Refused:
        raise
    except (OSError, ValueError, KeyError, TypeError, RecursionError):
        raise Refused('SOURCE_READ_OR_SCOPE_GAP') from None


def _load(name, relative, raw):
    # Compile the exact verified bytes. No sys.path import or caller module hook.
    _need(name not in sys.modules, 'CONTRACT_MODULE_COLLISION')
    module = ModuleType(name); module.__file__ = str(ROOT / relative)
    sys.modules[name] = module
    try:
        exec(compile(raw, module.__file__, 'exec'), module.__dict__)
    finally:
        del sys.modules[name]
    return module


class NativeSession:
    """Fail-closed reservation of the required API; native B3 remains unfinished.

    Input paths are stored, never read or interpreted as authority. There is no
    injected backend/runner, synthetic switch, lease or shell execution seam.
    """
    def __init__(self, plan, plan_sha256, release):
        self.plan = Path(plan); self.plan_sha256 = plan_sha256; self.release = Path(release)
        source = verify_distribution()
        self._subject = source['subject']
        self._operator, self._collector, self._guard = (
            _load('_friday_b3_' + str(index), path, source['_sources'][path])
            for index, path in enumerate(CONTRACT_FILES))

    def _recheck(self):
        source = verify_distribution()
        _need(source['subject'] == self._subject, 'SESSION_SOURCE_DRIFT')
        return source

    def inspect(self):
        source = self._recheck()
        return {'status': 'BLOCKED_NATIVE_CONTRACT', 'evidence': 'SOURCE_INTEGRITY_ONLY',
                'sourceSubject': source['subject'], 'frozenSourceSha256': FROZEN_SOURCE_SHA,
                'runtimeFiles': len(source['runtimeFiles']), 'frozenFiles': len(source['frozenFiles']),
                'captureState': 'NOT_COLLECTED', 'blockers': list(BLOCKERS),
                'nativeAllowed': False, 'deployAllowed': False, 'formal': False}

    def check_capture_structure(self, value):
        """Reuse original Capture and validator; this is never full native audit."""
        self._recheck()
        _need(type(value) is self._collector.Capture, 'ORIGINAL_CAPTURE_REQUIRED')
        try:
            document = self._guard._capture(value)
            self._guard._validate(document)
            return self._guard._digest(document)
        except (RuntimeError, ValueError, TypeError, KeyError):
            raise Refused('ORIGINAL_CAPTURE_STRUCTURE_INVALID') from None

    def authorize(self, request):
        """Must eventually issue original Permit; no trusted issuer exists yet."""
        self._recheck()
        raise Refused('NATIVE_PERMIT_ISSUER_UNAVAILABLE')

    def capture_full(self):
        """No partial Capture: trusted root/owner/phase context is still missing."""
        self._recheck()
        raise Refused('NATIVE_CAPTURE_CONTEXT_UNAVAILABLE')

    def execute(self):
        # Refusal precedes plan/release/target reads, backup and lease effects.
        self.authorize(None)

    def restore(self, transaction_ref):
        # Never adopt paths, run IDs or snapshots as an owned transaction.
        self.authorize(None)
