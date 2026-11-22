"""Collect one READY native diff and decode review copies; never apply or execute products."""
from pathlib import Path
import datetime
import hashlib
import json
import os
import re
import subprocess
import sys
import time

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
V = ROOT / 'podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/V'
CURRENT = V / 'controller/current-execution'
OUT = CURRENT / 'controller'
K2 = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')
ENV = {**os.environ, 'GIT_OPTIONAL_LOCKS': '0'}
sha = lambda value: hashlib.sha256(value).hexdigest()
blob = lambda value: hashlib.sha1(b'blob ' + str(len(value)).encode() + b'\0' + value).hexdigest()
now = lambda: datetime.datetime.now(datetime.timezone.utc).isoformat()


def read(name):
    return json.loads((OUT / name).read_text())


def save(name, value):
    raw = (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()
    with (OUT / name).open('xb') as stream:
        stream.write(raw)


def collect():
    task = read('submit-result.json')['task_id']
    statuses = sorted(OUT.glob('status-*.json'))
    assert statuses
    status = json.loads(statuses[-1].read_text())
    text = (OUT / status['stdout_path']).read_text()
    assert status['task_id'] == task and text.startswith('[READY]'), 'Only collect after true native READY'
    argv = ['/home/chenkuichen/.local/bin/codex', 'cloud', 'diff', task, '--attempt', '1']
    start = now()
    save('one-full-collection-marker.json', {'at': start, 'task_id': task, 'argv': argv,
          'READY_receipt': statuses[-1].name, 'collection_number': 1,
          'same_original_R1': 1, 'container_number': 2, 'automatic_retry': False})
    tick = time.monotonic_ns()
    with (OUT / 'native-full.diff').open('xb') as stdout, (OUT / 'native-full.stderr').open('xb') as stderr:
        process = subprocess.Popen(argv, cwd=ROOT, stdout=stdout, stderr=stderr)
        code = process.wait()
    raw = (OUT / 'native-full.diff').read_bytes()
    error = (OUT / 'native-full.stderr').read_bytes()
    result = {'schema': 'V-R1-container2-unique-native-full/v1', 'started_at': start, 'finished_at': now(),
              'elapsed_ns': str(time.monotonic_ns() - tick), 'task_id': task, 'argv': argv,
              'cwd': str(ROOT), 'exit': code, 'bytes': len(raw), 'sha256': sha(raw),
              'stderr_bytes': len(error), 'stderr_sha256': sha(error),
              'native_diff_sections': len(re.findall(rb'(?m)^diff --git ', raw)),
              'unique_full_collection': 1, 'automatic_retry': False, 'product_apply': False, 'controller_tests': 0}
    save('native-full.json', result)
    print(json.dumps(result, ensure_ascii=False), flush=True)


def c_path(value):
    if not value.startswith(b'"'):
        return value.decode('utf-8')
    assert value.endswith(b'"')
    value = value[1:-1]
    result = bytearray()
    i = 0
    escapes = {ord('a'): 7, ord('b'): 8, ord('t'): 9, ord('n'): 10,
               ord('v'): 11, ord('f'): 12, ord('r'): 13, ord('"'): 34, ord('\\'): 92}
    while i < len(value):
        if value[i] != 92:
            result.append(value[i]); i += 1; continue
        i += 1
        assert i < len(value)
        if 48 <= value[i] <= 55:
            end = i + 1
            while end < min(i + 3, len(value)) and 48 <= value[end] <= 55:
                end += 1
            result.append(int(value[i:end], 8)); i = end
        else:
            result.append(escapes[value[i]]); i += 1
    return bytes(result).decode('utf-8')


def destination(section):
    plus = re.search(rb'(?m)^\+\+\+ (.+)\r?$', section)
    if plus and plus[1] != b'/dev/null':
        name = c_path(plus[1].rstrip(b'\r'))
        assert name.startswith('b/')
        return name[2:]
    header = section.splitlines()[0]
    if header.startswith(b'"'):
        pieces = re.findall(rb'"(?:[^"\\]|\\.)*"', header)
        assert len(pieces) == 2
        name = c_path(pieces[1])
    else:
        assert b' b/' in header
        name = 'b/' + header.rsplit(b' b/', 1)[1].decode('utf-8')
    assert name.startswith('b/')
    return name[2:]


def decode(original, section):
    source = original.splitlines(keepends=True)
    lines = section.splitlines(keepends=True)
    result, position, active = [], 0, False
    for i, line in enumerate(lines):
        match = re.match(rb'^@@ -(\d+)(?:,\d+)? \+\d+(?:,\d+)? @@', line)
        if match:
            start = max(int(match[1]) - 1, 0)
            assert start >= position
            result.extend(source[position:start]); position, active = start, True
        elif active and line[:1] in (b' ', b'-', b'+'):
            value = line[1:]
            if i + 1 < len(lines) and lines[i + 1].startswith(b'\\ No newline'):
                assert value.endswith(b'\n'); value = value[:-1]
            if line.startswith(b' '):
                assert source[position] == value
                result.append(value); position += 1
            elif line.startswith(b'-'):
                assert source[position] == value
                position += 1
            else:
                result.append(value)
    result.extend(source[position:])
    return b''.join(result)


def inventory():
    assert not (OUT / 'native-inventory.json').exists()
    full = read('native-full.json')
    raw = (OUT / 'native-full.diff').read_bytes()
    assert sha(raw) == full['sha256'] and len(raw) == full['bytes']
    release = json.loads((CURRENT / 'root-submit-release.json').read_text())
    owned = set(release['owned_production'] + release['owned_existing_tests'])
    prefix = release['new_evidence_prefix'].rstrip('/') + '/'
    sections = re.split(rb'(?m)^diff --git ', raw)[1:]
    rows, negatives, decoded = [], [], {}
    for section in sections:
        row = {}
        try:
            path = destination(section)
            row['path'] = path
            allowed = path in owned or path.startswith(prefix)
            row['authorized_path'] = allowed
            assert allowed and not path.startswith('/') and not any(x in ('.git', '..') for x in path.split('/'))
            assert path not in decoded
            index = re.search(rb'(?m)^index ([0-9a-f]+)\.\.([0-9a-f]+)', section)
            assert index and len(index[1]) == len(index[2]) == 40, 'Full native old/new blob IDs required'
            old, new = index[1].decode(), index[2].decode()
            row.update({'native_old_blob': old, 'native_new_blob': new})
            assert new != '0' * 40, 'Deletion preserved in full only'
            assert b'GIT binary patch' not in section and b'Binary files ' not in section, 'Binary bytes unverified'
            assert not re.search(rb'(?m)^(?:new file mode|new mode) 120000', section), 'Do not materialize symlinks'
            original = b'' if old == '0' * 40 else subprocess.check_output(
                ['git', '-C', str(K2), 'show', release['seed'] + ':' + path], env=ENV)
            if old != '0' * 40:
                assert blob(original) == old, 'Native old blob differs from released exact seed'
            value = decode(original, section)
            assert blob(value) == new, 'Decoded bytes do not match native new blob'
            target = OUT / ('native-source-candidates/' + path if path in owned else 'native-author-originals/' + path[len(prefix):])
            assert not target.exists()
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open('xb') as stream:
                stream.write(value)
            decoded[path] = value
            row.update({'bytes': len(value), 'sha256': sha(value), 'native_blob_verified': True,
                        'readonly_review_copy': str(target.relative_to(ROOT)),
                        'artifact_kind': 'source_candidate_not_applied' if path in owned else 'author_original'})
        except Exception as error:
            row['native_blob_verified'] = False
            negatives.append({'path': row.get('path'), 'name': type(error).__name__, 'reason': str(error)})
        rows.append(row)
    raw_receipts, json_receipts = [], []
    for path, value in decoded.items():
        if path.startswith(prefix) and path.endswith(('.stdout', '.stderr', '.log')):
            lines = value.decode(errors='replace').splitlines()
            footer, footer_lines = {}, {}
            failures = []
            for i, line in enumerate(lines, 1):
                match = re.match(r'^(?:# |ℹ\s*)(tests|pass|fail|cancelled|skipped|todo) (\d+)$', line)
                if match:
                    footer[match[1]] = int(match[2]); footer_lines[match[1]] = i
                match = re.match(r'^\s*(not )?ok \d+ - (.+)$', line)
                if match and match[1]:
                    failures.append({'line': i, 'name': match[2]})
            raw_receipts.append({'path': path, 'bytes': len(value), 'sha256': sha(value),
                                 'footer': footer, 'footer_lines': footer_lines, 'raw_failures': failures})
        if path.startswith(prefix) and Path(path).name in ('execution.json', 'effects-census.json', 'README.md',
                                                         'source-before.json', 'source-after.json', 'delivery-manifest.json'):
            row = {'path': path, 'bytes': len(value), 'sha256': sha(value)}
            if path.endswith('.json'):
                try:
                    parsed = json.loads(value)
                    row['top_keys'] = list(parsed) if isinstance(parsed, dict) else None
                    if Path(path).name == 'execution.json':
                        row['actual_native_execution_metadata'] = parsed
                except Exception as error:
                    row['parse_error'] = str(error)
            json_receipts.append(row)
    result = {'schema': 'V-original-R1-container2-readonly-native-inventory/v1', 'at': now(),
              'task_id': full['task_id'], 'source_seed': release['seed'], 'native_full': full,
              'native_file_count': len(rows), 'native_files': rows, 'verified_file_count': len(decoded),
              'scope_or_decode_negatives': negatives, 'raw_readbacks': raw_receipts,
              'author_metadata_readbacks': json_receipts,
              'changed_owned_paths': sorted(set(decoded) & owned),
              'unchanged_or_undelivered_owned_paths': sorted(owned - set(decoded)),
              'product_apply': False, 'controller_tests': 0, 'source_accepted': False,
              'first_metadata_only_container_preserved': True, 'budgets_not_reset': True,
              'boundary': 'Original native bytes only; no source/proof acceptance, invented receipts, test execution or additional Cloud/Pi'}
    save('native-inventory.json', result)
    print(json.dumps({'native_file_count': len(rows), 'verified_file_count': len(decoded),
                      'scope_or_decode_negatives': negatives, 'changed_owned_paths': result['changed_owned_paths'],
                      'raw_footers': raw_receipts, 'source_accepted': False}, ensure_ascii=False), flush=True)


if __name__ == '__main__':
    if sys.argv[1:] == ['collect']:
        collect()
    elif sys.argv[1:] == ['inventory']:
        inventory()
    else:
        raise SystemExit('Choose collect or inventory; no product action is supported')
