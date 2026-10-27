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
    return {'type': type(error).__name__, 'message': str(error)}


def js(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()


def private_module(file, expected_sha, name):
    # Execute the checked buffer, not a later importlib/pathname reopen.
    descriptor = os.open(file, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor, 'rb') as stream:
        before = os.fstat(stream.fileno())
        if not stat.S_ISREG(before.st_mode) or before.st_nlink != 1:
            raise ValueError('PRIVATE_MODULE_TYPE')
        raw = stream.read()
        after = os.fstat(stream.fileno())
        if generation(before) != generation(after) or sha(raw) != expected_sha:
            raise ValueError('PRIVATE_MODULE_PIN')
    module = types.ModuleType(name)
    module.__file__ = str(file)
    exec(compile(raw, str(file), 'exec'), module.__dict__)
    return module


def generation(item):
    return (item.st_dev, item.st_ino, item.st_mode, item.st_nlink, item.st_uid, item.st_gid,
            item.st_size, item.st_mtime_ns, item.st_ctime_ns)


def snapshot(capture, relative, *, limit=MAX_FILE):
    """Reuse vetted descriptor-relative parent(), strengthen this new boundary.

    nlink/named-generation/cap checks are NEW bridge obligations, not claims
    about the original capture.read(). Never read through unsafe aliases/FIFOs.
    """
    parent, name = capture.parent(relative)
    expected_parent = str(Path.cwd() / Path(relative).parent)
    descriptor = None
    try:
        if os.readlink('/proc/self/fd/' + str(parent)) != expected_parent:
            raise ValueError('PARENT_NAME_DRIFT')
        descriptor = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
        before = os.fstat(descriptor)
        named = os.stat(name, dir_fd=parent, follow_symlinks=False)
        if not stat.S_ISREG(before.st_mode) or before.st_nlink != 1 or generation(before) != generation(named):
            raise ValueError('UNSAFE_LEAF')
        if before.st_size > limit:
            raise ValueError('FILE_CAP')
        output = bytearray()
        while True:
            raw = os.read(descriptor, min(65536, limit + 1 - len(output)))
            if not raw:
                break
            output.extend(raw)
            if len(output) > limit:
                raise ValueError('FILE_CAP')
        after = os.fstat(descriptor)
        named_after = os.stat(name, dir_fd=parent, follow_symlinks=False)
        if (generation(before) != generation(after) or generation(after) != generation(named_after)
                or len(output) != after.st_size
                or os.readlink('/proc/self/fd/' + str(parent)) != expected_parent):
            raise ValueError('SNAPSHOT_DRIFT')
        raw = bytes(output)
        return raw, {'bytes': len(raw), 'sha256': sha(raw), 'mode': format(stat.S_IMODE(after.st_mode), '04o')}
    finally:
        if descriptor is not None:
            os.close(descriptor)
        os.close(parent)


def git(*argv, cwd=None):
    result = subprocess.run(['/usr/bin/git', '--no-optional-locks', '-c', 'core.pager=cat',
        *argv], cwd=cwd, capture_output=True, timeout=5, check=False)
    if result.returncode:
        raise ValueError('GIT_READ_FAILED:' + argv[0])
    return result.stdout


def deadline_check(deadline):
    if time.monotonic() >= deadline:
        raise TimeoutError('WHOLE_WRAPPER_DEADLINE')


def safe_export(capture, roots, deadline, limits):
    """One bad artifact does not erase independently safe regular originals."""
    payload = {}
    refused = []
    total = 0

    def reject(relative, reason, detail=None):
        refused.append({'path': relative, 'reason': reason, 'detail': detail})

    def walk(relative):
        nonlocal total
        deadline_check(deadline)
        descriptor, _ = capture.parent(relative + '/.owned-enumeration-anchor')
        try:
            before = os.fstat(descriptor)
            expected = str(Path.cwd() / relative)
            if not stat.S_ISDIR(before.st_mode) or os.readlink('/proc/self/fd/' + str(descriptor)) != expected:
                raise ValueError('EXPORT_DIRECTORY_DRIFT')
            for name in sorted(os.listdir(descriptor)):
                deadline_check(deadline)
                child = relative + '/' + name
                try:
                    capture.clean(child)
                    item = os.stat(name, dir_fd=descriptor, follow_symlinks=False)
                    if stat.S_ISDIR(item.st_mode):
                        walk(child)
                    elif stat.S_ISREG(item.st_mode) and item.st_nlink == 1:
                        raw, info = snapshot(capture, child, limit=limits['max_file_bytes'])
                        if child in payload:
                            raise ValueError('EXPORT_DUPLICATE')
                        if len(payload) >= limits['max_members'] or total + len(raw) > limits['max_raw_bytes']:
                            raise ValueError('EXPORT_RAW_CAP')
                        payload[child] = (raw, info)
                        total += len(raw)
                    else:
                        reject(child, 'UNSAFE_LEAF_NO_READ', {'mode': item.st_mode, 'nlink': item.st_nlink})
                except Exception as error:
                    reject(child, type(error).__name__, str(error))
            after = os.fstat(descriptor)
            if (before.st_dev, before.st_ino) != (after.st_dev, after.st_ino) or os.readlink('/proc/self/fd/' + str(descriptor)) != expected:
                raise ValueError('EXPORT_DIRECTORY_DRIFT')
        finally:
            os.close(descriptor)

    for root in roots:
        try:
            walk(capture.clean(root))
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


class Emitter:
    def __init__(self, deadline, cap):
        self.deadline, self.cap, self.total = deadline, cap, 0

    def line(self, value):
        deadline_check(self.deadline)
        raw = json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode() + b'\n'
        if self.total + len(raw) > self.cap:
            raise ValueError('ENCODED_EXPORT_CAP')
        sys.stdout.buffer.write(raw)
        sys.stdout.buffer.flush()
        self.total += len(raw)

    def blob(self, group, kind, raw):
        common = {'schema': SCHEMA, 'group': group, 'kind': kind, 'bytes': len(raw), 'sha256': sha(raw)}
        frames = [{'type': 'BEGIN', **common}]
        for offset in range(0, len(raw), CHUNK):
            part = raw[offset:offset + CHUNK]
            frames.append({'type': 'CHUNK', 'schema': SCHEMA, 'group': group, 'kind': kind,
                'offset': offset, 'bytes': len(part), 'sha256': sha(part),
                'base64': base64.b64encode(part).decode('ascii')})
        frames.append({'type': 'END', **common})
        cost = sum(len(json.dumps(item, ensure_ascii=False, separators=(',', ':')).encode()) + 1 for item in frames)
        if self.total + cost > self.cap - min(8192, self.cap // 4):
            raise ValueError('ENCODED_EXPORT_CAP')
        for frame in frames:
            self.line(frame)


def main():
    started = time.monotonic()
    footer = {'type': 'FOOTER', 'schema': SCHEMA, 'complete': False, 'execution_unknown': False,
        'export_incomplete': False, 'primary': None, 'secondary': [], 'groups': [],
        'source_commit': None, 'tree_commit': None, 'private_input': None, 'artifact_root': None}
    emitter = Emitter(started + MAX_TOTAL, MAX_ENCODED)
    failures = []

    def failure(code, detail=None):
        item = {'code': code, 'detail': detail}
        failures.append(item)
        summary = {'code': code, 'detail_sha256': sha(js(detail))}
        if footer['primary'] is None:
            footer['primary'] = summary
        else:
            footer['secondary'].append(summary)

    try:
        if len(sys.argv) != 2:
            raise ValueError('FIXED_CONTEXT_ARGV')
        context_file = Path(sys.argv[1])
        capsule = context_file.parent.resolve(strict=True)
        directory = os.stat(capsule)
        if not capsule.name.startswith('jcv-ci-capture-') or directory.st_uid != os.getuid() or stat.S_IMODE(directory.st_mode) != 0o700:
            raise ValueError('OWN_PRIVATE_CAPSULE')
        footer['artifact_root'] = str(capsule)
        context = load(context_file.read_bytes())
        exact(context, ['work', 'actual_checkout', 'source_commit', 'tree_commit', 'private_input', 'started_monotonic', 'runtime'])
        work = capsule / 'work'
        if context['work'] != str(work) or Path.cwd().resolve() != work.resolve():
            raise ValueError('PRIVATE_CWD')
        exact(context['runtime'], ['node', 'python'])
        runtime_python = context['runtime']['python']
        exact(runtime_python, ['path', 'version', 'sha256'])
        if (sys.version_info[:2] != (3, 12) or str(Path(sys.executable).resolve()) != runtime_python['path']
                or sha(Path(sys.executable).read_bytes()) != runtime_python['sha256']):
            raise ValueError('ACTUAL_PYTHON_RUNTIME')
        footer.update({key: context[key] for key in ['source_commit', 'tree_commit', 'private_input']})
        deadline = min(started + MAX_TOTAL, float(context['started_monotonic']) + MAX_TOTAL)
        emitter.deadline = deadline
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
            result = subprocess.run(['/usr/bin/git', 'hash-object', '-t', item['type'], '--stdin'],
                input=body, capture_output=True, timeout=5, check=True)
            if result.stdout.decode().strip() != item['oid']:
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
        if git('rev-parse', 'HEAD', cwd=context['actual_checkout']).decode().strip() != context['tree_commit']:
            raise ValueError('ACTUAL_T_HEAD')
        actual_fd = os.open('.', os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.chdir(context['actual_checkout'])
            actual_before = {}
            for relative in source_paths + metadata_paths:
                deadline_check(deadline - EXPORT_RESERVE - CLEANUP_RESERVE)
                ref = context['source_commit'] if relative in source_paths else context['tree_commit']
                expected = git('show', ref + ':' + relative, cwd=work)
                raw, info = snapshot(capture, relative)
                if raw != expected:
                    raise ValueError('ACTUAL_CHECKOUT_PIN_DRIFT:' + relative)
                actual_before[relative] = info
        finally:
            os.fchdir(actual_fd); os.close(actual_fd)
        # This receipt is outside child proof namespace, owned by the wrapper.
        (capsule / 'actual-before.json').write_bytes(js(actual_before))
        for group, declared in zip(policy['groups'], catalog['groups']):
            deadline_check(deadline - EXPORT_RESERVE - CLEANUP_RESERVE)
            exact(group, ['group_id', 'manifest_path', 'manifest_template', 'with_workspace', 'capture_timeout_seconds'])
            exact(declared, ['group_id', 'manifest_path', 'bytes', 'sha256'])
            name = capture.clean(group['group_id'])
            if '/' in name or type(group['with_workspace']) is not bool:
                raise ValueError('FIXED_GROUP')
            raw_manifest, manifest_info = snapshot(capture, group['manifest_path'])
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
            timeout = min(timeout, deadline - time.monotonic() - EXPORT_RESERVE - CLEANUP_RESERVE)
            if timeout <= 0:
                raise TimeoutError('NO_SUITE_BUDGET')
            exact_rule = '/' + manifest['unit'] + '/raw/'
            exclude = Path(git('rev-parse', '--git-path', 'info/exclude').decode().strip())
            if exact_rule not in exclude.read_text().splitlines():
                raise ValueError('EXACT_RAW_EXCLUDE')
            output = capsule / 'h1' / name
            output.parent.mkdir(mode=0o700, exist_ok=True)
            argv = [sys.executable, '-I', '-B', str(work / CAPTURE), '--manifest', group['manifest_path'],
                '--manifest-sha256', sha(raw_manifest), '--mode', 'capture', '--stage', 'final',
                '--timeout-seconds', str(timeout)]
            # Fixed specs are constructed here. No caller command, host, path,
            # env checker or result boolean enters the H1 ownership mechanism.
            original_discover = supervisor.discover_owned
            observation_errors = []

            def observed_discover(runs):
                table = original_discover(runs)
                for run in runs:
                    target = output / run['name'] / 'output' / 'owned-observer.json'
                    try:
                        temporary = target.with_name('owned-observer.next')
                        temporary.write_bytes(js({'pid': os.getpid(), 'owned': list(run['owned'].values()),
                            'provenance': run['provenance'], 'observed_monotonic': time.monotonic()}))
                        os.replace(temporary, target)
                    except Exception as error:
                        observation_errors.append(error_value(error))
                return table

            supervisor.discover_owned = observed_discover
            stream_log = capsule / ('h1-' + name + '.frames.txt')
            old_workspace = {key: os.environ.get(key) for key in ['PODCAST_WORKSPACE_ROOT', 'PODCAST_ENV_FILE']}
            try:
                if not group['with_workspace']:
                    for key in old_workspace:
                        os.environ.pop(key, None)
                with stream_log.open('x', encoding='utf8') as stream, contextlib.redirect_stdout(stream):
                    status, h1 = supervisor.run_supervisor(work, output,
                        min(timeout + CLEANUP_RESERVE, deadline - time.monotonic() - EXPORT_RESERVE),
                        specs=[{'name': 'capture', 'argv': argv, 'cwd': str(work)}], require_overlap=False)
            finally:
                supervisor.discover_owned = original_discover
                for key, value in old_workspace.items():
                    if value is None:
                        os.environ.pop(key, None)
                    else:
                        os.environ[key] = value
            result = {'group_id': name, 'supervisor_status': status, 'supervisor': h1,
                'canonical_archive': None, 'canonical_error': None, 'safe_subset_manifest': None,
                'refused': [], 'observation_errors': observation_errors}
            outcome_path = manifest['unit'] + '/final.outcome.json'
            try:
                outcome = load(snapshot(capture, outcome_path)[0])
                result['inner_outcome'] = outcome
                if outcome.get('returncode') not in (0, None):
                    failure('SUITE_EXIT', {'group': name, 'exit': outcome['returncode']})
                elif not outcome.get('pins_unchanged'):
                    failure('SOURCE_PIN_DRIFT', {'group': name, 'pin_error': outcome.get('pin_error')})
                elif not outcome.get('case_gate'):
                    failure('CASE_PROOF_REJECT', {'group': name, 'case_error': outcome.get('case_error')})
                if outcome.get('execution_unknown'):
                    footer['execution_unknown'] = True
                    failure('CAPTURE_EXECUTION_UNKNOWN', {'group': name})
                result['canonical_archive'] = capture.validate(manifest, 'final')
                if not result['canonical_archive']['case_gate'] or result['canonical_archive']['execution_unknown']:
                    failure('CANONICAL_PROOF_REJECT', {'group': name, 'archive': result['canonical_archive']})
                archive = snapshot(capture, manifest['unit'] + '/archive/final.tar.gz.base64', limit=MAX_RAW)[0]
                emitter.blob(name, 'canonical-base64', archive)
            except Exception as error:
                result['canonical_error'] = error_value(error)
                failure('CANONICAL_EXPORT', {'group': name, **error_value(error)})
            cleanup = h1.get('finalizer', {})
            # H1 calls this field "finalizer"; do not replace missing proof with
            # outer direct exit or an invented boolean.
            if (not cleanup.get('complete') or cleanup.get('residual') or cleanup.get('unknown_adopted')
                    or len(cleanup.get('direct_results', [])) != 1
                    or any(not item.get('waited') for item in cleanup.get('direct_results', []))):
                footer['execution_unknown'] = True
                failure('OWNERSHIP_INCOMPLETE', {'group': name, 'finalizer': cleanup})
            if status != 0:
                failure('H1_SUPERVISOR_REJECT', {'group': name, 'status': status,
                    'primary': h1.get('primary_failure'), 'secondary': h1.get('secondary_failures'),
                    'cleanup_failures': h1.get('cleanup_failures')})
            if observation_errors:
                failure('PROVENANCE_OBSERVER_IO', {'group': name, 'errors': observation_errors})
            # Read-only salvage. No repair, unlink, replacement or new file is
            # performed in the child's possibly unsafe proof namespace.
            relative_output = str(output.relative_to(work.parent))
            old_cwd = os.open('.', os.O_RDONLY | os.O_DIRECTORY)
            try:
                os.chdir(capsule)
                safe, refused = safe_export(capture, ['work/' + manifest['unit'], relative_output], deadline, limits)
            finally:
                os.fchdir(old_cwd); os.close(old_cwd)
            result['refused'] = refused
            if refused:
                footer['export_incomplete'] = True
                failure('SAFE_SUBSET_INCOMPLETE', {'group': name, 'refused': refused})
            extra = {'bridge/' + name + '/outcome.json': js(result),
                'bridge/actual-before.json': js(actual_before), 'bridge/catalog.json': js(catalog),
                'bridge/policy.json': js(policy), 'bridge/runtime.json': js(context['runtime']),
                'bridge/' + name + '/h1.frames.txt': stream_log.read_bytes()}
            blob, members = archive_bytes(safe, extra, limits)
            result['safe_subset_manifest'] = members
            exports = capsule / 'exports'
            exports.mkdir(mode=0o700, exist_ok=True)
            for suffix, data in [('tar.gz', blob), ('manifest.json', js(members)), ('receipt.json', js(result))]:
                descriptor = os.open(exports / (name + '.' + suffix), os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
                with os.fdopen(descriptor, 'wb') as stream:
                    stream.write(data); stream.flush(); os.fsync(stream.fileno())
            emitter.blob(name, 'safe-subset-gzip', blob)
            emitter.blob(name, 'safe-subset-manifest', js(members))
            emitter.blob(name, 'group-receipt', js(result))
            footer['groups'].append({'group_id': name, 'supervisor_status': status,
                'inner_exit': result.get('inner_outcome', {}).get('returncode'),
                'case_gate': result.get('inner_outcome', {}).get('case_gate', False),
                'pins_unchanged': result.get('inner_outcome', {}).get('pins_unchanged', False),
                'execution_unknown': result.get('inner_outcome', {}).get('execution_unknown', True),
                'canonical_available': result['canonical_archive'] is not None,
                'unsafe_count': len(refused), 'safe_subset_bytes': len(blob),
                'safe_subset_sha256': sha(blob), 'receipt_sha256': sha(js(result))})
        footer['complete'] = not footer['primary'] and not footer['secondary'] and not footer['execution_unknown'] and not footer['export_incomplete']
    except BaseException as error:
        failure('WRAPPER_REFUSED', error_value(error))
        if isinstance(error, (TimeoutError, BrokenPipeError)):
            footer['execution_unknown'] = True
        footer['export_incomplete'] = True
    try:
        emitter.blob('wrapper', 'failure-ledger', js(failures))
        emitter.line(footer)
    except BaseException as error:
        # Original primary survives; local raw remains. A broken/truncated
        # channel cannot supply a successful terminal footer.
        sys.stderr.write(json.dumps({'code': 'FOOTER_INCOMPLETE', 'primary': footer['primary'],
            'secondary': footer['secondary'] + [error_value(error)], 'execution_unknown': True}) + '\n')
        return 1
    return 0 if footer['complete'] else 1


if __name__ == '__main__':
    sys.exit(main())
