#!/usr/bin/env python3
"""Offline public-command ledger and byte-exact proof recovery; never loads products."""
import base64
import collections
import datetime
import hashlib
import io
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import tarfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[5]
OUT = HERE / 'root-environment-recovery-01'
TASK = 'task_e_6adfcab02c448323b6888c24085907b6'
SEED = 'e4a1514f6a089b681a25f6229ae9405755fc8457'
TREE = 'd795aa0d84b3313941bf27add0cdab0c29475101'
UNIT = 'podcast/review/system-completion-2026-10-26/desktop-ready/product-results/desktop-raw-io-product'
OWNERS = ['podcast/tools/podcast-apps-transport.py', 'podcast/tools/podcast-apps-transport.README.md']


def sha(data):
    return hashlib.sha256(data).hexdigest()


def closed(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('JSON_DUPLICATE_KEY')
        result[key] = value
    return result


def load(data):
    return json.loads(data, object_pairs_hook=closed)


def clean(path):
    if (type(path) is not str or not path or path.startswith('/') or '\\' in path
            or any(ord(c) < 32 or ord(c) == 127 for c in path)
            or any(s in ('', '.', '..', '.git') for s in path.split('/'))):
        raise ValueError('UNSAFE_MEMBER')
    return path


def read(path):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        assert stat.S_ISREG(before.st_mode)
        data = stream.read()
        after = os.fstat(stream.fileno())
    identity = lambda s: (s.st_dev, s.st_ino, s.st_mode, s.st_size, s.st_mtime_ns, s.st_ctime_ns)
    assert identity(before) == identity(after) and len(data) == before.st_size
    return data


def info(path):
    data = read(path)
    return {'path': str(path.relative_to(ROOT)), 'bytes': len(data), 'sha256': sha(data)}


def new(path, data, mode=0o600):
    # Every directory is beneath this newly created private recovery root.
    relative = path.relative_to(OUT)
    fd = os.open(OUT, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        for part in relative.parts[:-1]:
            try:
                os.mkdir(part, 0o700, dir_fd=fd)
            except FileExistsError:
                pass
            child = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
            os.close(fd)
            fd = child
        dest = os.open(relative.name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW,
                       mode, dir_fd=fd)
        with os.fdopen(dest, 'wb') as stream:
            stream.write(data)
            stream.flush()
            os.fchmod(stream.fileno(), mode)
            os.fsync(stream.fileno())
        os.fsync(fd)
    finally:
        os.close(fd)
    assert read(path) == data


def save(name, value):
    new(OUT / name, (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode())


def git(*args):
    done = subprocess.run(['git', *args], cwd=ROOT, capture_output=True, check=True)
    return done.stdout


def main():
    assert ROOT == Path('/home/chenkuichen/app/jcv-podcast')
    OUT.mkdir(mode=0o700)
    ledger_path = HERE / 'native-event-recovery/task-detail-01-ledger-candidates.json'
    candidate_path = HERE / 'candidate.json'
    ledger_raw = read(ledger_path)
    ledger = load(ledger_raw)
    candidate = load(read(candidate_path))
    assert ledger['task_id'] == candidate['task_id'] == TASK and candidate['tree'] == TREE
    save('intent.json', {'schema': 'podcast-root-environment-recovery-intent/v1',
         'utc': datetime.datetime.now(datetime.timezone.utc).isoformat(),
         'script': info(Path(__file__)), 'ledger': info(ledger_path), 'candidate': info(candidate_path),
         'network_calls': 0, 'models': 0, 'source_loads': 0, 'new_source_launches': 0})
    aliases = collections.defaultdict(list)
    native = {}
    for record in ledger['command_event_records']:
        event = record['native']
        assert event['type'] == 'commandExecution' and event['status'] in ('completed', 'failed')
        event_id = event['id']
        if event_id in native:
            assert native[event_id] == event, 'ALIAS_EVENT_DISAGREEMENT'
        else:
            native[event_id] = event
        aliases[event_id].append(record['path'])
    assert len(ledger['command_event_records']) == 26 and len(native) == 13
    assert all(len(paths) == 2 for paths in aliases.values())
    summaries = []
    suite_ids, final_ids, other_loads = [], [], []
    for event_id, event in native.items():
        command = event['command']
        if 'node-source-capture-v2.py --manifest' in command and '--mode capture' in command:
            assert '--stage dev' in command or '--stage final' in command
            (suite_ids if '--stage dev' in command else final_ids).append(event_id)
            kind = 'FULL_DEV_SUITE' if '--stage dev' in command else 'FULL_FINAL_SUITE'
        elif 'node-source-capture-v2.py --manifest' in command and '--mode admission' in command:
            kind = 'METADATA_ADMISSION_FINAL_LABEL_NOT_SUITE'
        elif 'bootstrap-conformance-capture.py --manifest' in command:
            kind = 'ROOT_METADATA_BOOTSTRAP_NO_PRODUCT_LOAD'
        else:
            kind = 'PUBLIC_READBACK_OR_GIT_EVIDENCE'
            # Only launch syntax matters, never text in stdout or a cat/sed filename.
            suspicious = re.search(r'(?:^|[;\n ])(?:node\s+(?:--test\s+)?|python3?\s+(?:-I\s+)?(?:-B\s+)?)(?:podcast/tools/|[^ ;\n]*contract\.test\.py)', command)
            if suspicious:
                other_loads.append({'id': event_id, 'match': suspicious.group(0)})
        public_output = event.get('aggregatedOutput', '')
        summaries.append({'id': event_id, 'aliases': aliases[event_id], 'kind': kind,
            'status': event['status'], 'exit_code': event['exitCode'], 'command': command,
            'command_sha256': sha(command.encode()), 'public_output_bytes': len(public_output.encode()),
            'public_output_sha256': sha(public_output.encode())})
    assert len(suite_ids) == 1 and not final_ids and not other_loads
    save('typed-public-command-events.json', {'schema': 'deduplicated-native-public-command-events/v1',
         'events': [{'aliases': aliases[key], 'native': value} for key, value in native.items()]})
    save('command-ledger.json', {'schema': 'podcast-root-verified-command-ledger/v1',
         'source': info(ledger_path), 'records': 26, 'unique_native_command_ids': 13,
         'deduplication': 'identical typed public event/native id across current_assistant_turn and current_diff_task_turn',
         'full_dev_invocations': suite_ids, 'full_final_invocations': final_ids,
         'other_product_source_load_commands': other_loads, 'commands': summaries,
         'coverage': 'received target-only typed public command chain; not assistant self-report or invisible execution'})
    expected = {UNIT + '/' + tail for tail in ('manifest.sealed.json', 'dev-1.intent.json',
                'dev-1.outcome.json', 'archive/dev-1.manifest.json', 'archive/dev-1.tar.gz.base64')}
    changed = set(git('diff', '--name-only', SEED, TREE).decode().splitlines())
    assert changed == expected == {row['path'] for row in candidate['files']}
    for row in candidate['files']:
        raw = read(HERE / 'native' / row['path'])
        assert (len(raw), sha(raw)) == (row['bytes'], row['sha256'])
        assert raw == git('show', TREE + ':' + row['path'])
    native_unit = HERE / 'native' / UNIT
    manifest_raw = read(native_unit / 'manifest.sealed.json')
    conf = load(manifest_raw)
    outcome = load(read(native_unit / 'dev-1.outcome.json'))
    assert outcome['suite_invocations'] == 1 and outcome['execution_unknown'] is False
    assert outcome['capture_status'] == 'CAPTURE_COMPLETE_PROOF_REJECT'
    assert outcome['before'] == outcome['after'] and len(outcome['before']) == 55
    encoded = read(native_unit / 'archive/dev-1.tar.gz.base64')
    archive = load(read(native_unit / 'archive/dev-1.manifest.json'))
    assert (len(encoded), sha(encoded)) == (archive['base64_bytes'], archive['base64_sha256'])
    assert encoded.endswith(b'\n') and all(0 < len(line) <= 76 for line in encoded.split(b'\n')[:-1])
    compact = encoded.replace(b'\n', b'')  # LF only; CR/space and every other byte remain invalid.
    blob = base64.b64decode(compact, validate=True)
    assert base64.b64encode(blob) == compact
    assert (len(blob), sha(blob)) == (archive['gzip_bytes'], archive['gzip_sha256'])
    rows = {row['path']: row for row in archive['files']}
    assert len(rows) == len(archive['files']) == 470 and sum(r['bytes'] for r in rows.values()) < 16 * 1024 * 1024
    payload, restored = {}, []
    with tarfile.open(fileobj=io.BytesIO(blob), mode='r:gz') as stream:
        for member in stream.getmembers():
            name = clean(member.name)
            assert member.isfile() and not member.issparse() and name not in payload
            assert name in rows and name.startswith('raw/dev-1/') and member.size <= 8 * 1024 * 1024
            row = rows[name]
            raw = stream.extractfile(member).read()
            assert (len(raw), sha(raw), member.mode) == (row['bytes'], row['sha256'], int(row['mode'], 8))
            new(OUT / 'restored' / name, raw, member.mode)
            restored.append({'path': name, 'bytes': len(raw), 'sha256': sha(raw), 'mode': row['mode'],
                             'restored_readback_equal': read(OUT / 'restored' / name) == raw})
            payload[name] = raw
    assert set(payload) == set(rows)
    receipt = load(payload['raw/dev-1/receipt.json'])
    assert receipt['before'] == outcome['before'] and receipt['after'] == outcome['after']
    assert payload['raw/dev-1/manifest.json'] == manifest_raw
    assert receipt['manifest_sha256'] == sha(manifest_raw)
    inventory = load(payload['raw/dev-1/inventory.json'])
    actual = [{'path': name[len('raw/dev-1/'):], **{k: v for k, v in row.items() if k != 'path'}}
              for name, row in sorted(rows.items()) if name != 'raw/dev-1/inventory.json']
    assert inventory == {'schema': 'source-capture-raw-inventory/v1', 'files': actual}
    for name in ('stdout.bin', 'stderr.bin'):
        row = rows['raw/dev-1/' + name]
        assert receipt['streams'][name] == {k: row[k] for k in ('bytes', 'sha256', 'mode')}
    closure = []
    for path, pin in outcome['before'].items():
        raw = git('show', TREE + ':' + path)
        assert raw == git('show', SEED + ':' + path)
        assert (len(raw), sha(raw)) == (pin['bytes'], pin['sha256'])
        closure.append({'path': path, 'bytes': len(raw), 'sha256': sha(raw), 'seed_and_candidate_equal': True})
    for path in OWNERS:
        assert payload['raw/dev-1/executed-sources/' + path] == git('show', SEED + ':' + path)
    case_index = load(payload['raw/dev-1/cases/index.json'])
    assert case_index['schema'] == 'podcast-conformance-case-index/v1'
    cases = case_index['cases']
    assert len(cases) == 14 and {x['case_id'] for x in cases} == set(conf['required_cases'])
    harness = []
    for case in cases:
        assert case['evidence']
        for ref in case['evidence']:
            raw = payload['raw/dev-1/cases/' + clean(ref['path'])]
            assert (len(raw), sha(raw)) == (ref['bytes'], ref['sha256'])
        if case['status'] == 'HARNESS_ERROR':
            record = load(payload['raw/dev-1/cases/' + case['case_id'] + '/case-result.json'])
            assert 'AUTH_PROXY_UNSUPPORTED' in json.dumps(record['framework_error'])
            harness.append({'case_id': case['case_id'], 'framework_error': record['framework_error']})
    counts = dict(collections.Counter(case['status'] for case in cases))
    assert counts == {'HARNESS_ERROR': 10, 'EXPECTED_RED': 4}
    footer = payload['raw/dev-1/stderr.bin'].decode(errors='replace').splitlines()[-6:]
    assert any('Ran 14 tests' in line for line in footer)
    save('archive-readback.json', {'schema': 'strict-native-archive-restoration/v1',
         'encoding': 'strip LF only; strict canonical base64', 'archive': archive,
         'regular_members_only': True, 'safe_dirfd_no_symlink_restore': True,
         'inventory_exact': True, 'receipt_stdio_manifest_binding': True,
         'all_members_readback_equal': True, 'restored': restored})
    save('source-closure-readback.json', {'paths': closure, 'owner_paths': OWNERS,
         'all_55_seed_candidate_and_executed_pins_equal': True, 'product_source_changed': False})
    save('receipt.json', {'schema': 'podcast-root-environment-recovery/v1', 'status': 'OFFLINE_RECOVERY_COMPLETE',
         'task_id': TASK, 'original_seed': SEED, 'retained_ready_tree': TREE,
         'native_changed_paths': sorted(changed), 'native_proof_files': 5,
         'public_records': 26, 'unique_commands': 13, 'old_dev_used': 1, 'old_final_used': 0,
         'other_source_loads': 0, 'original_cap': {'dev': 4, 'final': 1},
         'remaining_cap': {'dev': 3, 'final': 1}, 'old_unknown_and_red_budgets_unchanged': True,
         'old_capture_status': outcome['capture_status'], 'old_suite_exit': outcome['exit'],
         'old_case_counts': counts, 'harness_breakpoints': harness, 'footer': footer,
         'archive_members': len(rows), 'gzip_bytes': len(blob), 'gzip_sha256': sha(blob),
         'base64_bytes': len(encoded), 'base64_sha256': sha(encoded),
         'archive_restore_readback_exact': True, 'products_unchanged': True,
         'source_closure_pins': 55, 'new_product_executions': 0, 'network_calls': 0, 'models': 0,
         'notes': 'admission --stage final is metadata only; the sole complete dev remains charged despite harness failure'})
    print(json.dumps({'status': 'OFFLINE_RECOVERY_COMPLETE', 'public_records': 26, 'unique_commands': 13,
                      'old_dev_used': 1, 'old_final_used': 0, 'restored_members': len(rows),
                      'case_counts': counts, 'remaining_cap': {'dev': 3, 'final': 1}}))


if __name__ == '__main__':
    main()
