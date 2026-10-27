#!/usr/bin/env python3
"""Fixed private CI bridge; original capture/H1 are never rewritten.

SOURCE-ONLY DRAFT. Root must freeze policy/C/T and approve execution separately.
"""
from __future__ import annotations

import base64
import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import stat
import select
import signal
import math
import subprocess
import sys
import tarfile
import time
import types

PREFIX = 'podcast/review/system-completion-2026-10-26/desktop-ready/'
CAPTURE = PREFIX + 'node-source-capture-v2.1.py'
CAPTURE_SHA = '949b2ded0a9678cd9cf6b5de0b4cb57b02ff41d1f8f4bc88a9cefd9fed1d669f'
H1_PATH = 'scripts/ci/podcast-desktop-preflight.py'
H1_SHA = 'd70b741da527f6e882210bff66aa44945645be03fe0af273dd816d0fec8c7b64'
POLICY = 'podcast/ci/desktop-capture.policy.json'
CATALOG = 'podcast/ci/desktop-capture.catalog.json'
SOURCE_OBJECTS = 'podcast/ci/desktop-capture.source-objects.json'
SCHEMA = 'podcast-ci-capture-frames/v1'
CHUNK = 24576
MAX_TOTAL = 1800.0
MAX_CAPTURE = 900.0
EXPORT_RESERVE = 60.0
CLEANUP_RESERVE = 15.0
MAX_FILE = 32 * 1024 * 1024
MAX_RAW = 128 * 1024 * 1024
MAX_ENCODED = 128 * 1024 * 1024
MAX_MEMBERS = 20000


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def closed(pairs):
    value = {}
    for key, item in pairs:
        if key in value:
            raise ValueError('JSON_DUPLICATE_KEY')
        value[key] = item
    return value


def load(raw):
    return json.loads(raw, object_pairs_hook=closed, parse_constant=lambda value: (_ for _ in ()).throw(ValueError('JSON_NONFINITE')))


def exact(value, keys):
    if type(value) is not dict or set(value) != set(keys):
        raise ValueError('CLOSED_SCHEMA')


def error_value(error):
    return {'type': type(error).__name__, 'message': str(error), 'io_secondary': list(getattr(error, '__notes__', []))}


def js(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()


def generation(item):
    return (item.st_dev, item.st_ino, item.st_mode, item.st_nlink, item.st_uid, item.st_gid,
            item.st_size, item.st_mtime_ns, item.st_ctime_ns)


def directory_identity(item):
    # An unrelated /tmp sibling can change its parent's timestamps/link count.
    # Authority here is the held inode and its exact named parent entry. The
    # enumerated directory itself additionally has a full generation barrier.
    return (item.st_dev, item.st_ino, item.st_mode, item.st_uid, item.st_gid)


def clean_relative(value):
    if (type(value) is not str or not value or value.startswith('/') or '\\' in value
            or any(ord(c) < 32 or ord(c) == 127 for c in value)
            or any(part in ('', '.', '..', '.git') for part in value.split('/'))):
        raise ValueError('RELATIVE_PATH')
    return value


class HeldChain:
    """Retain every root-to-parent fd until the leaf/read/enumeration is done."""
    def __init__(self, relative, directory=False):
        relative = clean_relative(relative)
        absolute = Path.cwd() / relative
        components = absolute.parts[1:] if directory else absolute.parent.parts[1:]
        self.rows = []
        self.name = None if directory else absolute.name
        try:
            descriptor = os.open('/', os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC)
            self.rows.append((descriptor, None, None, directory_identity(os.fstat(descriptor))))
            for name in components:
                parent = self.rows[-1][0]
                descriptor = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC, dir_fd=parent)
                try:
                    held = os.fstat(descriptor)
                    named = os.stat(name, dir_fd=parent, follow_symlinks=False)
                    if not stat.S_ISDIR(held.st_mode) or directory_identity(held) != directory_identity(named):
                        raise ValueError('ANCESTOR_NAMED_DRIFT')
                except BaseException:
                    os.close(descriptor)
                    raise
                self.rows.append((descriptor, parent, name, directory_identity(held)))
            self.fd = self.rows[-1][0]
            self.verify()
        except BaseException as primary:
            try:
                self.close()
            except BaseException as secondary:
                primary.add_note('secondary ancestor close: ' + repr(secondary))
            raise

    def verify(self):
        for descriptor, parent, name, original in self.rows:
            if directory_identity(os.fstat(descriptor)) != original:
                raise ValueError('ANCESTOR_FD_DRIFT')
            if parent is not None and directory_identity(os.stat(name, dir_fd=parent, follow_symlinks=False)) != original:
                raise ValueError('ANCESTOR_NAMED_DRIFT')

    def close(self):
        errors = []
        while self.rows:
            descriptor = self.rows.pop()[0]
            try:
                os.close(descriptor)
            except OSError as error:
                errors.append(error_value(error))
        if errors:
            raise OSError('ANCESTOR_CLOSE_FAILED:' + json.dumps(errors))

    def __enter__(self):
        return self

    def __exit__(self, kind, primary, tb):
        try:
            self.close()
        except BaseException as secondary:
            if primary is None:
                raise
            primary.add_note('secondary close: ' + repr(secondary))
        return False


WHOLE_DEADLINE = float('inf')


def deadline_check(deadline):
    if time.monotonic() >= deadline:
        raise TimeoutError('WHOLE_WRAPPER_DEADLINE')


def snapshot(_capture, relative, *, limit=MAX_FILE, with_identity=False):
    with HeldChain(relative) as chain:
        descriptor = None
        primary = None
        try:
            chain.verify()
            descriptor = os.open(chain.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC, dir_fd=chain.fd)
            first = os.fstat(descriptor)
            named = os.stat(chain.name, dir_fd=chain.fd, follow_symlinks=False)
            if not stat.S_ISREG(first.st_mode) or first.st_nlink != 1 or generation(first) != generation(named):
                raise ValueError('UNSAFE_LEAF_NO_READ')
            if first.st_size > limit:
                raise ValueError('FILE_CAP')
            output = bytearray()
            while True:
                deadline_check(WHOLE_DEADLINE)
                chunk = os.read(descriptor, min(65536, limit + 1 - len(output)))
                if not chunk:
                    break
                output.extend(chunk)
                if len(output) > limit:
                    raise ValueError('FILE_CAP')
            chain.verify()
            last = os.fstat(descriptor)
            named = os.stat(chain.name, dir_fd=chain.fd, follow_symlinks=False)
            if generation(first) != generation(last) or generation(last) != generation(named) or len(output) != last.st_size:
                raise ValueError('SNAPSHOT_NAMED_GENERATION_DRIFT')
            info = {'bytes': len(output), 'sha256': sha(output), 'mode': format(stat.S_IMODE(last.st_mode), '04o')}
            if with_identity:
                info['generation'] = list(generation(last))
            return bytes(output), info
        except BaseException as error:
            primary = error
            raise
        finally:
            if descriptor is not None:
                try:
                    os.close(descriptor)
                except BaseException as secondary:
                    if primary is None:
                        raise
                    primary.add_note('secondary leaf close: ' + repr(secondary))


def private_module(file, expected_sha, name):
    raw, _ = snapshot(None, str(file.relative_to(Path.cwd())))
    if sha(raw) != expected_sha:
        raise ValueError('PRIVATE_MODULE_PIN')
    module = types.ModuleType(name)
    module.__file__ = str(file)
    exec(compile(raw, str(file), 'exec'), module.__dict__)
    return module


def git(*argv, cwd=None, data=None):
    deadline_check(WHOLE_DEADLINE)
    result = subprocess.run(['/usr/bin/git', '--no-optional-locks', '-c', 'core.pager=cat', *argv],
        cwd=cwd, input=data, capture_output=True, timeout=max(.001, min(5, WHOLE_DEADLINE - time.monotonic())), check=False)
    if result.returncode:
        raise ValueError('GIT_READ_FAILED:' + argv[0])
    if len(result.stdout) > MAX_FILE:
        raise ValueError('GIT_OUTPUT_CAP')
    return result.stdout


@contextlib.contextmanager
def at_directory(directory):
    descriptor = os.open('.', os.O_RDONLY | os.O_DIRECTORY | os.O_CLOEXEC)
    primary = None
    try:
        os.chdir(directory)
        yield
    except BaseException as error:
        primary = error
        raise
    finally:
        try:
            os.fchdir(descriptor)
        except BaseException as error:
            if primary is None:
                primary = error
            else:
                primary.add_note('secondary fchdir: ' + repr(error))
        try:
            os.close(descriptor)
        except BaseException as error:
            if primary is None:
                primary = error
            else:
                primary.add_note('secondary cwd close: ' + repr(error))
        if primary is not None and sys.exc_info()[0] is None:
            raise primary


def safe_export(capture, roots, deadline, limits):
    payload, refused = {}, []
    total = 0

    def reject(relative, reason, detail=None):
        refused.append({'path': relative, 'reason': reason, 'detail': detail})

    def walk(relative, depth=0):
        nonlocal total
        if depth > 64:
            raise ValueError('EXPORT_DEPTH_CAP')
        deadline_check(deadline)
        checkpoint = set(payload)
        try:
            with HeldChain(relative, directory=True) as chain:
                first = os.fstat(chain.fd)
                names = sorted(os.listdir(chain.fd))
                if len(names) + len(payload) > limits['max_members']:
                    raise ValueError('EXPORT_MEMBER_CAP')
                for name in names:
                    deadline_check(deadline)
                    child = clean_relative(relative + '/' + name)
                    try:
                        chain.verify()
                        item = os.stat(name, dir_fd=chain.fd, follow_symlinks=False)
                        if stat.S_ISDIR(item.st_mode):
                            walk(child, depth + 1)
                        elif stat.S_ISREG(item.st_mode) and item.st_nlink == 1:
                            raw, info = snapshot(capture, child, limit=limits['max_file_bytes'])
                            if child in payload or len(payload) >= limits['max_members'] or total + len(raw) > limits['max_raw_bytes']:
                                raise ValueError('EXPORT_RAW_CAP_OR_DUPLICATE')
                            payload[child] = (raw, info)
                            total += len(raw)
                        else:
                            reject(child, 'UNSAFE_LEAF_NO_READ', {'mode': item.st_mode, 'nlink': item.st_nlink})
                    except Exception as error:
                        reject(child, type(error).__name__, str(error))
                chain.verify()
                if generation(first) != generation(os.fstat(chain.fd)) or names != sorted(os.listdir(chain.fd)):
                    raise ValueError('EXPORT_DIRECTORY_GENERATION_DRIFT')
        except BaseException:
            # No member sampled through a substituted directory can escape.
            for name in set(payload) - checkpoint:
                total -= len(payload.pop(name)[0])
            raise

    for root in roots:
        try:
            walk(clean_relative(root))
        except Exception as error:
            reject(root, type(error).__name__, str(error))
    return payload, refused

def archive_bytes(payload, extra, limits):
    payload = dict(payload)
    for name, raw in extra.items():
        if name in payload:
            raise ValueError('ARCHIVE_DUPLICATE')
        payload[name] = (raw, {'bytes': len(raw), 'sha256': sha(raw), 'mode': '0600'})
    if len(payload) > limits['max_members'] or sum(len(raw) for raw, _ in payload.values()) > limits['max_raw_bytes']:
        raise ValueError('EXPORT_RAW_CAP')
    output = io.BytesIO()
    rows = []
    with tarfile.open(fileobj=output, mode='w:gz') as archive:
        for name, (raw, info) in sorted(payload.items()):
            entry = tarfile.TarInfo(name)
            entry.size, entry.mode = len(raw), int(info['mode'], 8)
            archive.addfile(entry, io.BytesIO(raw))
            rows.append({'path': name, **info})
    return output.getvalue(), rows


def store_private(file, raw):
    file = file if file.is_absolute() else Path.cwd() / file
    # Only wrapper-owned capsule outputs, never repair the child proof tree.
    # Held parent descriptors prevent a substituted export ancestor redirect.
    with at_directory('/'):
        with HeldChain(str(file).lstrip('/')) as chain:
            descriptor = os.open(chain.name, os.O_RDWR | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_CLOEXEC, 0o600, dir_fd=chain.fd)
            primary = None
            try:
                with os.fdopen(descriptor, 'r+b', closefd=False) as stream:
                    stream.write(raw); stream.flush(); os.fsync(descriptor)
                first = os.fstat(descriptor)
                os.lseek(descriptor, 0, os.SEEK_SET)
                got = bytearray()
                while len(got) <= len(raw):
                    part = os.read(descriptor, min(65536, len(raw) + 1 - len(got)))
                    if not part:
                        break
                    got.extend(part)
                last = os.fstat(descriptor)
                chain.verify()
                named = os.stat(chain.name, dir_fd=chain.fd, follow_symlinks=False)
                if bytes(got) != raw or generation(first) != generation(last) or generation(last) != generation(named) or last.st_nlink != 1:
                    raise ValueError('PRIVATE_EXPORT_READBACK_DRIFT')
                os.fsync(chain.fd)
            except BaseException as error:
                primary = error
                raise
            finally:
                try:
                    os.close(descriptor)
                except BaseException as secondary:
                    if primary is None:
                        raise
                    primary.add_note('secondary export close: ' + repr(secondary))


class Emitter:
    def __init__(self, deadline, cap):
        self.deadline, self.cap, self.total = deadline, cap, 0
        self.spool = None
        self.transport_failure = None
        try:
            os.set_blocking(1, False)
        except BaseException as error:
            self.transport_failure = error_value(error)

    def attach(self, capsule):
        self.spool = os.open(capsule / 'adapter.frames-prefix.jsonl',
            os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW | os.O_CLOEXEC, 0o600)

    def line(self, value, terminal=False):
        raw = json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode() + b'\n'
        if self.total + len(raw) > self.cap:
            raise ValueError('ENCODED_EXPORT_CAP')
        if not terminal:
            deadline_check(self.deadline)
        if self.spool is not None:
            for at in range(0, len(raw), 65536):
                part = memoryview(raw)[at:at + 65536]
                while part:
                    count = os.write(self.spool, part)
                    if count <= 0:
                        raise OSError('LOCAL_FRAME_WRITE_SHORT')
                    part = part[count:]
        offset = 0
        try:
            while offset < len(raw):
                deadline_check(self.deadline)
                remaining = self.deadline - time.monotonic()
                if not select.select([], [1], [], max(0, remaining))[1]:
                    raise TimeoutError('FRAME_CHANNEL_DEADLINE')
                try:
                    count = os.write(1, raw[offset:])
                except BlockingIOError:
                    continue
                if count <= 0:
                    raise BrokenPipeError('FRAME_CHANNEL_SHORT')
                offset += count
        except BaseException as error:
            self.transport_failure = error_value(error)
            raise
        self.total += len(raw)

    def frames(self, group, kind, raw):
        common = {'schema': SCHEMA, 'group': group, 'kind': kind, 'bytes': len(raw), 'sha256': sha(raw)}
        frames = [{'type': 'BEGIN', **common}]
        for offset in range(0, len(raw), CHUNK):
            part = raw[offset:offset + CHUNK]
            frames.append({'type': 'CHUNK', 'schema': SCHEMA, 'group': group, 'kind': kind,
                'offset': offset, 'bytes': len(part), 'sha256': sha(part),
                'base64': base64.b64encode(part).decode('ascii')})
        frames.append({'type': 'END', **common})
        cost = sum(len(json.dumps(item, ensure_ascii=False, separators=(',', ':')).encode()) + 1 for item in frames)
        return frames, cost

    def blob(self, group, kind, raw, terminal=False):
        frames, cost = self.frames(group, kind, raw)
        reserve = 2048 if terminal else min(8192, self.cap // 4)
        if self.total + cost > self.cap - reserve:
            raise ValueError('ENCODED_EXPORT_CAP')
        for frame in frames:
            self.line(frame, terminal=terminal)
        return {'kind': kind, 'bytes': len(raw), 'sha256': sha(raw)}

    def close_prefix(self):
        if self.spool is None:
            return
        descriptor, self.spool = self.spool, None
        primary = None
        try:
            os.fsync(descriptor)
        except BaseException as error:
            primary = error
        try:
            os.close(descriptor)
        except BaseException as error:
            if primary is None:
                primary = error
            else:
                primary.add_note('secondary prefix close: ' + repr(error))
        if primary is not None:
            raise primary

def validate_source_objects(capture, context):
    source_objects = load(snapshot(capture, SOURCE_OBJECTS)[0])
    exact(source_objects, ['schema', 'source_commit', 'root_tree', 'total_bytes', 'object_count', 'max_depth', 'objects'])
    if (source_objects['schema'] != 'podcast-ci-source-objects/v1'
            or source_objects['source_commit'] != context['source_commit']
            or not 1 <= len(source_objects['objects']) <= 20000
            or source_objects['object_count'] != len(source_objects['objects'])
            or type(source_objects['max_depth']) is not int or not 0 <= source_objects['max_depth'] <= 64):
        raise ValueError('SOURCE_OBJECT_SCHEMA')
    total_object_bytes = 0
    declared = set()
    commits = []
    for item in source_objects['objects']:
        exact(item, ['type', 'oid', 'bytes', 'sha256', 'base64'])
        if item['type'] not in ('commit', 'tree') or item['oid'] in declared:
            raise ValueError('SOURCE_OBJECT_TYPE_OR_DUPLICATE')
        body = base64.b64decode(item['base64'], validate=True)
        if (base64.b64encode(body).decode() != item['base64'] or len(body) != item['bytes']
                or sha(body) != item['sha256']):
            raise ValueError('SOURCE_OBJECT_PIN')
        result = git('hash-object', '-t', item['type'], '--stdin', data=body)
        if result.decode().strip() != item['oid']:
            raise ValueError('SOURCE_OBJECT_OID')
        declared.add(item['oid']); total_object_bytes += len(body)
        if item['type'] == 'commit':
            commits.append(item['oid'])
    if (total_object_bytes != source_objects['total_bytes'] or total_object_bytes > 16 * 1024 * 1024
            or commits != [context['source_commit']]):
        raise ValueError('SOURCE_OBJECT_COUNTS')
    root_tree = git('rev-parse', context['source_commit'] + '^{tree}').decode().strip()
    required_objects = {context['source_commit'], root_tree}
    maximum_depth = 0
    for line in git('ls-tree', '-r', '-d', '-z', context['source_commit']).split(b'\0'):
        if not line:
            continue
        header, name = line.split(b'\t', 1)
        if len(name.split(b'/')) > 64:
            raise ValueError('SOURCE_OBJECT_DEPTH')
        maximum_depth = max(maximum_depth, len(name.split(b'/')))
        required_objects.add(header.decode().split()[2])
    if (root_tree != source_objects['root_tree'] or required_objects != declared
            or maximum_depth != source_objects['max_depth']):
        raise ValueError('SOURCE_OBJECT_MISSING_OR_EXTRA')


def main():
    global WHOLE_DEADLINE
    started = time.monotonic()
    WHOLE_DEADLINE = started + MAX_TOTAL
    footer = {'type': 'FOOTER', 'schema': SCHEMA, 'complete': False, 'execution_unknown': False,
        'export_incomplete': False, 'primary': None, 'secondary': [], 'groups': [],
        'source_commit': None, 'tree_commit': None, 'private_input': None, 'artifact_root': None}
    emitter = Emitter(WHOLE_DEADLINE, MAX_ENCODED)
    failures, signals_seen = [], []
    capsule = work = capture = context = None
    actual = {'before': {}, 'after': {}, 'unchanged': False, 'errors': []}
    expected_files = {}
    limits = {'max_file_bytes': MAX_FILE, 'max_raw_bytes': MAX_RAW, 'max_members': MAX_MEMBERS, 'max_encoded_bytes': MAX_ENCODED}
    old_signals = {}

    def failure(code, detail=None):
        item = {'code': code, 'detail': detail, 'detail_json': js(detail).decode('utf8')}
        failures.append(item)
        summary = {'code': code, 'detail_sha256': sha(item['detail_json'].encode())}
        if footer['primary'] is None:
            footer['primary'] = summary
        else:
            footer['secondary'].append(summary)
        if type(detail) is dict:
            for secondary in detail.get('io_secondary', []):
                failure('SECONDARY_IO', {'during': code, 'message': secondary})

    def attempt(code, action):
        try:
            return action()
        except BaseException as error:
            failure(code, error_value(error))
            footer['export_incomplete'] = True
            return None

    def notice(number, _frame):
        signals_seen.append(signal.Signals(number).name)

    def actual_read():
        if git('rev-parse', 'HEAD', cwd=context['actual_checkout']).decode().strip() != context['tree_commit']:
            raise ValueError('ACTUAL_T_HEAD_DRIFT')
        result = {}
        with at_directory(context['actual_checkout']):
            for relative, expected in expected_files.items():
                raw, info = snapshot(capture, relative, with_identity=True)
                if raw != expected:
                    raise ValueError('ACTUAL_CHECKOUT_PIN_DRIFT:' + relative)
                result[relative] = info
        return result

    try:
        for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
            old_signals[sig] = signal.signal(sig, notice)
        if len(sys.argv) != 2:
            raise ValueError('FIXED_CONTEXT_ARGV')
        context_file = Path(sys.argv[1])
        if not context_file.is_absolute() or '..' in context_file.parts:
            raise ValueError('FIXED_CONTEXT_PATH')
        capsule = context_file.parent
        directory = os.stat(capsule, follow_symlinks=False)
        if (not stat.S_ISDIR(directory.st_mode) or not capsule.name.startswith('jcv-ci-capture-')
                or directory.st_uid != os.getuid() or stat.S_IMODE(directory.st_mode) != 0o700):
            raise ValueError('OWN_PRIVATE_CAPSULE')
        footer['artifact_root'] = str(capsule)
        emitter.attach(capsule)
        with at_directory(capsule):
            context = load(snapshot(None, 'context.json')[0])
        exact(context, ['work', 'actual_checkout', 'source_commit', 'tree_commit', 'private_input',
            'started_monotonic', 'deadline_monotonic', 'node_identity', 'runtime'])
        work = capsule / 'work'
        if context['work'] != str(work) or Path.cwd() != work:
            raise ValueError('PRIVATE_CWD')
        exact(context['runtime'], ['node', 'python'])
        runtime_python = context['runtime']['python']
        exact(runtime_python, ['path', 'version', 'sha256'])
        if (sys.version_info[:2] != (3, 12) or str(Path(sys.executable).resolve()) != runtime_python['path']
                or sha(Path(sys.executable).read_bytes()) != runtime_python['sha256']):
            raise ValueError('ACTUAL_PYTHON_RUNTIME')
        origin = context['node_identity']
        exact(origin, ['pid', 'start_ticks', 'argv'])
        self_stat = Path('/proc/self/stat').read_text()
        self_ticks = self_stat[self_stat.rfind(')') + 2:].split()[19]
        self_argv = Path('/proc/self/cmdline').read_bytes().decode().rstrip('\0').split('\0')
        if (origin['pid'] != os.getpid() or origin['start_ticks'] != self_ticks or
                self_argv != [runtime_python['path'], '-I', '-B', str(work / 'scripts/ci/desktop-ci-capture-adapter.py'), str(context_file)]):
            raise ValueError('EXECVE_PID_OR_ARGV_HANDOFF')
        if (type(context['started_monotonic']) not in (int, float)
                or type(context['deadline_monotonic']) not in (int, float)
                or not math.isfinite(context['started_monotonic']) or not math.isfinite(context['deadline_monotonic'])
                or abs(context['deadline_monotonic'] - context['started_monotonic'] - MAX_TOTAL) > .000001
                or context['started_monotonic'] > started or context['deadline_monotonic'] > started + MAX_TOTAL):
            raise ValueError('INHERITED_WHOLE_BUDGET')
        WHOLE_DEADLINE = context['deadline_monotonic']
        deadline_check(WHOLE_DEADLINE - EXPORT_RESERVE - CLEANUP_RESERVE)
        emitter.deadline = WHOLE_DEADLINE
        footer.update({key: context[key] for key in ['source_commit', 'tree_commit', 'private_input']})
        emitter.blob('wrapper', 'handoff', js({'node': origin,
            'python': {'pid': os.getpid(), 'start_ticks': self_ticks, 'argv': self_argv},
            'started_monotonic': context['started_monotonic'], 'deadline_monotonic': WHOLE_DEADLINE}))
        capture = private_module(work / CAPTURE, CAPTURE_SHA, 'fixed_capture_v21')
        supervisor = private_module(work / H1_PATH, H1_SHA, 'fixed_native_h1')
        policy = load(snapshot(capture, POLICY)[0])
        exact(policy, ['schema', 'source_paths', 'metadata_paths', 'groups', 'limits'])
        if policy['schema'] != 'podcast-ci-capture-policy/v1':
            raise ValueError('POLICY_SCHEMA')
        catalog = load(snapshot(capture, CATALOG)[0])
        exact(catalog, ['schema', 'source_commit', 'groups'])
        if catalog['schema'] != 'podcast-ci-capture-catalog/v2' or catalog['source_commit'] != context['source_commit']:
            raise ValueError('CATALOG_SOURCE_BINDING')
        validate_source_objects(capture, context)
        limits = policy['limits']
        exact(limits, ['max_file_bytes', 'max_raw_bytes', 'max_members', 'max_encoded_bytes'])
        for key, maximum in [('max_file_bytes', MAX_FILE), ('max_raw_bytes', MAX_RAW),
                ('max_members', MAX_MEMBERS), ('max_encoded_bytes', MAX_ENCODED)]:
            minimum = 16384 if key == 'max_encoded_bytes' else 1
            if type(limits[key]) is not int or not minimum <= limits[key] <= maximum:
                raise ValueError('EXPORT_LIMITS')
        emitter.cap = limits['max_encoded_bytes']
        if type(policy['groups']) is not list or not policy['groups'] or len(policy['groups']) > 4:
            raise ValueError('GROUPS')
        if [item['group_id'] for item in catalog['groups']] != [item['group_id'] for item in policy['groups']]:
            raise ValueError('CATALOG_GROUPS')
        source_paths = capture.paths(policy['source_paths'])
        metadata_paths = capture.paths(policy['metadata_paths'])
        diff = git('diff', '--no-ext-diff', '--name-only', '-z', context['source_commit'], context['tree_commit']).split(b'\0')
        if any(os.fsdecode(name) not in metadata_paths for name in diff if name):
            raise ValueError('T_SOURCE_DELTA')
        for relative in source_paths + metadata_paths:
            ref = context['source_commit'] if relative in source_paths else context['tree_commit']
            expected_files[relative] = git('show', ref + ':' + relative)
        actual['before'] = actual_read()
        attempt('ACTUAL_BEFORE_SAVE', lambda: store_private(capsule / 'actual-before.json', js(actual['before'])))
        for group, declared in zip(policy['groups'], catalog['groups']):
            if footer['execution_unknown'] or emitter.transport_failure or signals_seen:
                footer['execution_unknown'] = True
                failure('GLOBAL_LAUNCH_STOP', {'signals': signals_seen, 'transport': emitter.transport_failure})
                break
            deadline_check(WHOLE_DEADLINE - EXPORT_RESERVE - CLEANUP_RESERVE)
            exact(group, ['group_id', 'manifest_path', 'manifest_template', 'with_workspace', 'capture_timeout_seconds'])
            exact(declared, ['group_id', 'manifest_path', 'bytes', 'sha256'])
            name = capture.clean(group['group_id'])
            if '/' in name or type(group['with_workspace']) is not bool:
                raise ValueError('FIXED_GROUP')
            manifest_ref = {'path': declared['manifest_path'], 'bytes': declared['bytes'], 'sha256': declared['sha256']}
            result = {'group_id': name, 'manifest_ref': manifest_ref, 'supervisor_status': None, 'supervisor': None,
                'inner_outcome': None, 'canonical_archive': None, 'canonical_manifest': None, 'canonical_error': None,
                'safe_subset_manifest': None, 'refused': [], 'observation_errors': [], 'export_errors': []}
            output = capsule / 'h1' / name
            stream_log = capsule / ('h1-' + name + '.frames.txt')
            manifest = None
            launched = False
            group_unknown = False
            original_discover = supervisor.discover_owned
            old_workspace = {key: os.environ.get(key) for key in ['PODCAST_WORKSPACE_ROOT', 'PODCAST_ENV_FILE']}
            try:
                raw_manifest, _ = snapshot(capture, group['manifest_path'])
                if declared['manifest_path'] != group['manifest_path'] or declared['bytes'] != len(raw_manifest) or declared['sha256'] != sha(raw_manifest):
                    raise ValueError('MANIFEST_PIN')
                manifest = load(raw_manifest)
                if manifest != dict(group['manifest_template'], dependency_ref=context['source_commit']):
                    raise ValueError('MANIFEST_POLICY_DRIFT')
                if manifest['require_all_cases_pass'] is not True or manifest['dev_tests'] != manifest['final_tests']:
                    raise ValueError('ALL_PASS_POLICY')
                timeout = group['capture_timeout_seconds']
                if type(timeout) not in (int, float) or not 0 < timeout <= MAX_CAPTURE:
                    raise ValueError('CAPTURE_DEADLINE')
                timeout = min(timeout, WHOLE_DEADLINE - time.monotonic() - EXPORT_RESERVE - CLEANUP_RESERVE)
                if timeout <= 0:
                    raise TimeoutError('NO_SUITE_BUDGET')
                exclude = Path(git('rev-parse', '--git-path', 'info/exclude').decode().strip())
                if '/' + manifest['unit'] + '/raw/' not in exclude.read_text().splitlines():
                    raise ValueError('EXACT_RAW_EXCLUDE')
                output.parent.mkdir(mode=0o700, exist_ok=True)
                argv = [sys.executable, '-I', '-B', str(work / CAPTURE), '--manifest', group['manifest_path'],
                    '--manifest-sha256', sha(raw_manifest), '--mode', 'capture', '--stage', 'final', '--timeout-seconds', str(timeout)]
                def observed_discover(runs):
                    table = original_discover(runs)
                    for run in runs:
                        target = output / run['name'] / 'output' / 'owned-observer.json'
                        try:
                            temporary = target.with_name('owned-observer.next')
                            temporary.write_bytes(js({'pid': os.getpid(), 'owned': list(run['owned'].values()),
                                'provenance': run['provenance'], 'observed_monotonic': time.monotonic()}))
                            os.replace(temporary, target)
                        except BaseException as error:
                            result['observation_errors'].append(error_value(error))
                    return table
                supervisor.discover_owned = observed_discover
                if not group['with_workspace']:
                    for key in old_workspace:
                        os.environ.pop(key, None)
                launched = True
                with stream_log.open('x', encoding='utf8') as stream, contextlib.redirect_stdout(stream):
                    status, h1 = supervisor.run_supervisor(work, output,
                        min(timeout + CLEANUP_RESERVE, WHOLE_DEADLINE - time.monotonic() - EXPORT_RESERVE),
                        specs=[{'name': 'capture', 'argv': argv, 'cwd': str(work)}], require_overlap=False)
                result['supervisor_status'], result['supervisor'] = status, h1
                cleanup = h1.get('finalizer', {})
                if (not cleanup.get('complete') or cleanup.get('residual') or cleanup.get('unknown_adopted')
                        or len(cleanup.get('direct_results', [])) != 1
                        or any(not item.get('waited') for item in cleanup.get('direct_results', []))):
                    group_unknown = True
                    failure('OWNERSHIP_INCOMPLETE', {'group': name, 'finalizer': cleanup})
                if h1.get('timed_out') or h1.get('requested_signal'):
                    group_unknown = True
                    failure('H1_EXECUTION_UNKNOWN', {'group': name, 'timeout': h1.get('timed_out'), 'signal': h1.get('requested_signal')})
                if result['observation_errors']:
                    failure('PROVENANCE_OBSERVER_IO', {'group': name, 'errors': result['observation_errors']})
                try:
                    outcome = load(snapshot(capture, manifest['unit'] + '/final.outcome.json')[0])
                    result['inner_outcome'] = outcome
                    if outcome.get('returncode') not in (0, None):
                        failure('SUITE_EXIT', {'group': name, 'exit': outcome['returncode']})
                    elif not outcome.get('pins_unchanged'):
                        failure('SOURCE_PIN_DRIFT', {'group': name, 'pin_error': outcome.get('pin_error')})
                    elif not outcome.get('case_gate'):
                        failure('CASE_PROOF_REJECT', {'group': name, 'case_error': outcome.get('case_error')})
                    if outcome.get('execution_unknown'):
                        group_unknown = True
                        failure('CAPTURE_EXECUTION_UNKNOWN', {'group': name})
                    result['canonical_archive'] = capture.validate(manifest, 'final')
                    result['canonical_manifest'] = load(snapshot(capture, manifest['unit'] + '/archive/final.manifest.json')[0])
                    if not result['canonical_archive']['case_gate'] or result['canonical_archive']['execution_unknown']:
                        failure('CANONICAL_PROOF_REJECT', {'group': name, 'archive': result['canonical_archive']})
                except BaseException as error:
                    result['canonical_error'] = error_value(error)
                    failure('CANONICAL_EXPORT', {'group': name, **error_value(error)})
                if status != 0:
                    failure('H1_SUPERVISOR_REJECT', {'group': name, 'status': status,
                        'primary': h1.get('primary_failure'), 'secondary': h1.get('secondary_failures'), 'cleanup_failures': h1.get('cleanup_failures')})
            except BaseException as error:
                failure('GROUP_REFUSED', {'group': name, **error_value(error)})
                group_unknown = launched
            finally:
                supervisor.discover_owned = original_discover
                for key, value in old_workspace.items():
                    if value is None:
                        os.environ.pop(key, None)
                    else:
                        os.environ[key] = value
            footer['execution_unknown'] = footer['execution_unknown'] or group_unknown
            safe, refused = {}, []
            roots = []
            if manifest is not None:
                roots.append('work/' + manifest['unit'])
            if output.exists():
                roots.append(str(output.relative_to(capsule)))
            try:
                with at_directory(capsule):
                    safe, refused = safe_export(capture, roots, WHOLE_DEADLINE, limits)
            except BaseException as error:
                failure('SAFE_EXPORT_CONTEXT', error_value(error))
                footer['export_incomplete'] = True
                footer['execution_unknown'] = True
            result['refused'] = refused
            if refused:
                footer['export_incomplete'] = True
                failure('SAFE_SUBSET_INCOMPLETE', {'group': name, 'refused': refused})
            extra = {'bridge/' + name + '/outcome.json': js(result), 'bridge/actual-before.json': js(actual['before']),
                'bridge/catalog.json': js(catalog), 'bridge/policy.json': js(policy), 'bridge/runtime.json': js(context['runtime'])}
            if stream_log.exists():
                try:
                    with at_directory(capsule):
                        original = attempt('H1_STREAM_SNAPSHOT', lambda: snapshot(capture, stream_log.name)[0])
                    if original is not None:
                        extra['bridge/' + name + '/h1.frames.txt'] = original
                except BaseException as error:
                    failure('H1_STREAM_CONTEXT', error_value(error))
                    footer['export_incomplete'] = True
            packed = attempt('SAFE_ARCHIVE_BUILD', lambda: archive_bytes(safe, extra, limits))
            blob, members = packed if packed is not None else (None, None)
            result['safe_subset_manifest'] = members
            exports = capsule / 'exports'
            attempt('EXPORT_DIRECTORY', lambda: exports.mkdir(mode=0o700, exist_ok=True))
            if blob is not None:
                for suffix, data in [('tar.gz', blob), ('manifest.json', js(members))]:
                    attempt('LOCAL_EXPORT_' + suffix, lambda suffix=suffix, data=data: store_private(exports / (name + '.' + suffix), data))
            receipt_raw = js(result)
            attempt('LOCAL_EXPORT_receipt', lambda: store_private(exports / (name + '.receipt.json'), receipt_raw))
            required = ([ 'canonical-base64', 'canonical-manifest'] if result['canonical_archive'] is not None else []) + ['safe-subset-gzip', 'safe-subset-manifest', 'group-receipt']
            frame_refs, omitted, prepared = [], [], {}
            for kind in required:
                try:
                    if kind == 'canonical-base64':
                        data = snapshot(capture, manifest['unit'] + '/archive/final.tar.gz.base64', limit=MAX_RAW)[0]
                    elif kind == 'canonical-manifest':
                        data = js(result['canonical_manifest'])
                    elif kind == 'safe-subset-gzip':
                        if blob is None: raise ValueError('SAFE_ARCHIVE_UNAVAILABLE')
                        data = blob
                    elif kind == 'safe-subset-manifest':
                        if members is None: raise ValueError('SAFE_MANIFEST_UNAVAILABLE')
                        data = js(members)
                    else:
                        data = receipt_raw
                    prepared[kind] = data
                except BaseException as error:
                    omitted.append(kind)
                    footer['export_incomplete'] = True
                    failure('FRAME_EXPORT', {'group': name, 'kind': kind, **error_value(error)})
            group_cost = sum(emitter.frames(name, kind, data)[1] for kind, data in prepared.items())
            if emitter.total + group_cost > emitter.cap - min(8192, emitter.cap // 2):
                # Reserve failure ledger/footer as a unit. Do not burn the cap
                # on a partial normal prefix and then lose all failure frames.
                omitted = list(required)
                footer['export_incomplete'] = True
                failure('FRAME_EXPORT', {'group': name, 'kinds': required, 'message': 'ENCODED_EXPORT_CAP'})
            else:
                for kind in required:
                    if kind not in prepared:
                        continue
                    try:
                        frame_refs.append(emitter.blob(name, kind, prepared[kind]))
                    except BaseException as error:
                        omitted.append(kind)
                        footer['export_incomplete'] = True
                        failure('FRAME_EXPORT', {'group': name, 'kind': kind, **error_value(error)})
            outcome = result['inner_outcome'] or {}
            footer['groups'].append({'group_id': name, 'manifest_ref': manifest_ref,
                'supervisor_status': result['supervisor_status'], 'inner_exit': outcome.get('returncode'),
                'case_gate': outcome.get('case_gate', False), 'pins_unchanged': outcome.get('pins_unchanged', False),
                'execution_unknown': group_unknown or outcome.get('execution_unknown', launched),
                'canonical_available': result['canonical_archive'] is not None, 'unsafe_count': len(refused),
                'safe_subset_bytes': len(blob) if blob is not None else None,
                'safe_subset_sha256': sha(blob) if blob is not None else None, 'receipt_sha256': sha(receipt_raw),
                'frame_refs': frame_refs, 'omitted_kinds': omitted})
            if footer['execution_unknown'] or emitter.transport_failure or signals_seen:
                # No next group can launch after an uncertain ownership/timeout.
                break
    except BaseException as error:
        failure('WRAPPER_REFUSED', error_value(error))
        if isinstance(error, (TimeoutError, BrokenPipeError)):
            footer['execution_unknown'] = True
        footer['export_incomplete'] = True
    finally:
        if context is not None and expected_files:
            try:
                actual['after'] = actual_read()
                actual['unchanged'] = actual['before'] == actual['after']
                if not actual['unchanged']:
                    raise ValueError('ACTUAL_CHECKOUT_AFTER_DRIFT')
            except BaseException as error:
                actual['errors'].append(error_value(error))
                failure('ACTUAL_CHECKOUT_AFTER', error_value(error))
                footer['export_incomplete'] = True
            if capsule is not None:
                attempt('ACTUAL_AFTER_SAVE', lambda: store_private(capsule / 'actual-after.json', js(actual)))
            attempt('ACTUAL_FRAME_EXPORT', lambda: emitter.blob('wrapper', 'actual-checkout', js(actual)))
        if signals_seen:
            footer['execution_unknown'] = True
            failure('WRAPPER_SIGNAL', {'signals': signals_seen})
        if emitter.transport_failure:
            footer['execution_unknown'] = True
            footer['export_incomplete'] = True
            failure('FRAME_CHANNEL_INCOMPLETE', emitter.transport_failure)
        attempt('PREFIX_CLOSE', emitter.close_prefix)
        for sig, handler in old_signals.items():
            attempt('SIGNAL_RESTORE', lambda sig=sig, handler=handler: signal.signal(sig, handler))
    # All owned raw has been salvaged before terminal IO. No finally error can
    # discard the original primary; every later failure appends a secondary.
    if capsule is not None:
        attempt('FAILURE_LEDGER_SAVE', lambda: store_private(capsule / 'failure-ledger.json', js(failures)))
    footer['complete'] = not failures and not footer['execution_unknown'] and not footer['export_incomplete']
    if capsule is not None:
        attempt('TERMINAL_SAVE', lambda: store_private(capsule / 'terminal-footer.json', js(footer)))
    footer['complete'] = not failures and not footer['execution_unknown'] and not footer['export_incomplete']
    try:
        emitter.blob('wrapper', 'failure-ledger', js(failures), terminal=True)
        emitter.line(footer, terminal=True)
    except BaseException as error:
        sys.stderr.write(json.dumps({'code': 'FOOTER_INCOMPLETE', 'primary': footer['primary'],
            'secondary': footer['secondary'] + [error_value(error)], 'execution_unknown': True,
            'artifact_root': footer['artifact_root']}) + '\n')
        return 1
    return 0 if footer['complete'] else 1


if __name__ == '__main__':
    sys.exit(main())
