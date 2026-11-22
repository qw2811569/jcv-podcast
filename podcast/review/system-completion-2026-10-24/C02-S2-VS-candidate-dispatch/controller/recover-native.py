"""Sequential exact native V/S recovery; no controller product authoring or test."""
from pathlib import Path
import datetime as dt
import hashlib
import json
import re
import subprocess
import sys

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')
OUT = Path(__file__).resolve().parent
B = Path('podcast/review/system-completion-2026-10-24')
PKG = ROOT / B / 'C02-S2-VS-candidate-dispatch'
SEED = '8f2a63807e4db6923177219adc2076829678c5a0'
BASE = '84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
OWNERS = ('V', 'S-A', 'S-B', 'S-C')


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def blob(raw):
    return hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()


def read(path):
    return json.loads(path.read_text())


def dump(name, value):
    (OUT / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def git(*args, cwd=WT):
    return subprocess.check_output(['git', *args], cwd=cwd)


def capture(name, argv, data=None):
    start = dt.datetime.now(dt.timezone.utc).isoformat()
    p = subprocess.run(argv, cwd=WT, input=data, capture_output=True, timeout=60)
    for suffix, raw in [('stdout', p.stdout), ('stderr', p.stderr)]:
        target = OUT / (name + '.' + suffix)
        assert not target.exists()
        target.write_bytes(raw)
    dump(name + '.json', {'at': start, 'argv': argv, 'cwd': str(WT), 'exit': p.returncode, 'stdin_sha256': sha(data) if data else None, 'stdout_sha256': sha(p.stdout), 'stderr_sha256': sha(p.stderr)})
    assert p.returncode == 0, (name, p.returncode, p.stderr.decode(errors='replace'))
    return p.stdout


def decode(original, section):
    """Decode native unified text solely for pre-apply blob/body checks."""
    source = original.splitlines(keepends=True)
    patch = section.splitlines(keepends=True)
    output, pos, active = [], 0, False
    for i, line in enumerate(patch):
        m = re.match(rb'^@@ -(\d+)(?:,\d+)? \+\d+(?:,\d+)? @@', line)
        if m:
            start = max(int(m[1]) - 1, 0)
            assert start >= pos
            output.extend(source[pos:start]); pos, active = start, True
        elif active and line[:1] in (b' ', b'-', b'+'):
            content = line[1:]
            if i + 1 < len(patch) and patch[i + 1].startswith(b'\\ No newline'):
                assert content.endswith(b'\n')
                content = content[:-1]
            if line.startswith(b' '):
                assert source[pos] == content
                output.append(content); pos += 1
            elif line.startswith(b'-'):
                assert source[pos] == content
                pos += 1
            else:
                output.append(content)
    output.extend(source[pos:])
    return b''.join(output)


assert len(sys.argv) == 2 and sys.argv[1] in OWNERS
owner = sys.argv[1]
tag = owner.lower()
assert not (OUT / (tag + '-candidate-recovery.json')).exists(), 'Already recovered; never replay'
release = read(OUT / 'root-submit-release.json')
assert sha((OUT / 'root-submit-release.json').read_bytes()) == '2fe43c54069dc980040777db9294336b021d2165b987379e2d393db714531e47'
assert release['approved'] and release['seed'] == SEED
allowed = set(release['tickets'][owner]['source_products'] + release['tickets'][owner]['tests'])
all_authorized = {p for t in release['tickets'].values() for key in ['source_products', 'tests'] for p in t[key]}
assert len(all_authorized) == 29
dispatch = read(OUT / 'dispatch.json')
task = next(t for t in dispatch['tasks'] if t['owner'] == owner)
assert re.match(r'^\[READY\]', task.get('last_status', {}).get('native_stdout', '').strip())
full = task['native_full_diff']
diff = OUT / (tag + '-native-full.diff')
raw = diff.read_bytes()
assert full['exit'] == 0 and len(raw) == full['bytes'] and sha(raw) == full['sha256']
ledger = read(OUT / 'candidate-recovery-ledger.json') if (OUT / 'candidate-recovery-ledger.json').exists() else {'order': [], 'combined_native_files': []}
assert owner not in ledger['order']
overlay = {r['path']: r for r in ledger['combined_native_files']}
assert git('rev-parse', 'HEAD').decode().strip() == SEED
assert git('rev-parse', 'HEAD', cwd=ROOT).decode().strip() == BASE
assert git('diff', '--name-only') == b''
assert set(git('diff', '--cached', '--name-only').decode().splitlines()) == set(overlay)
for path, row in overlay.items():
    d = (WT / path).read_bytes()
    assert len(d) == row['bytes'] and sha(d) == row['sha256']
    assert git('rev-parse', ':' + path).decode().strip() == row['git_blob']
sections = re.split(rb'(?m)^diff --git ', raw)[1:]
paths = [r.split(b'\t', 2)[2].decode() for r in git('apply', '--numstat', '-z', str(diff)).split(b'\0') if r]
assert len(paths) == len(sections) and len(paths) == len(set(paths))
prefix = str(B / f'C02-S2-VS-{owner}-source') + '/'
changes, errors, proposed = [], [], {}
for path, section in zip(paths, sections):
    index = re.search(rb'(?m)^index ([0-9a-f]+)\.\.([0-9a-f]+)', section)
    if path not in allowed and not path.startswith(prefix):
        errors.append({'path': path, 'reason': 'Outside sole-owner product/test/evidence prefix'})
    if path.startswith('/') or any(p in ('..', '.git') for p in path.split('/')):
        errors.append({'path': path, 'reason': 'Unsafe path'})
    if not index or len(index[2]) != 40 or index[2] == b'0' * 40:
        errors.append({'path': path, 'reason': 'Missing full native blob or deletion'})
    if re.search(rb'(?m)^(?:rename from|rename to|copy from|copy to|deleted file mode|old mode|new mode)', section):
        errors.append({'path': path, 'reason': 'Rename/delete/existing-mode change not authorized'})
    if re.search(rb'(?m)^new file mode (?!(?:100644|100755)$)', section) or b'GIT binary patch' in section or b'Binary files ' in section:
        errors.append({'path': path, 'reason': 'Nonregular/binary change'})
    if index:
        assert path not in overlay
        original = b'' if index[1] == b'0' * len(index[1]) else git('show', SEED + ':' + path)
        if original:
            assert blob(original) == index[1].decode()
        result = decode(original, section)
        assert blob(result) == index[2].decode(), path
        proposed[path] = result
        changes.append({'path': path, 'native_old_blob': index[1].decode(), 'native_new_blob': index[2].decode(), 'bytes': len(result), 'sha256': sha(result)})
for rule in read(PKG / 'legacy-body-pins.json')['immutable_functions']:
    original = git('show', SEED + ':' + rule['path'])
    a, z = rule['function_byte_range_half_open']
    exact = original[a:z]
    assert sha(exact) == rule['function_sha256']
    current = proposed.get(rule['path'], (WT / rule['path']).read_bytes())
    if current.count(exact) != 1:
        errors.append({'path': rule['path'], 'reason': 'Frozen legacy whole declaration/body bytes absent or duplicated', 'export': rule['export']})
dump(tag + '-native-scope-observed.json', {'schema': 'vs-native-owner-scope/v1', 'at': dt.datetime.now(dt.timezone.utc).isoformat(), 'owner': owner, 'task': task['task_id'], 'full_bytes': len(raw), 'full_sha256': sha(raw), 'changes': changes, 'unexpected': errors, 'scope_and_legacy_body_gate': not errors, 'controller_tests': 0, 'source_accepted': False})
# Preserve every authorized author evidence byte even when a source gate rejects.
for path, data in proposed.items():
    if path.startswith(prefix):
        dest = OUT / 'native-author-originals' / owner / path[len(prefix):]
        assert not dest.exists()
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
assert changes and not errors, 'Preserve native full/originals; no mutation, repair or retry'
sparse = Path(git('rev-parse', '--git-path', 'info/sparse-checkout').decode().strip())
before = sparse.read_bytes()
(OUT / (tag + '-pre-recovery-sparse.txt')).write_bytes(before)
capture(tag + '-recover-sparse', ['git', 'sparse-checkout', 'add', '--no-cone', '--stdin'], ''.join('/' + p + '\n' for p in paths).encode())
assert set(before.splitlines()).issubset(set(sparse.read_bytes().splitlines()))
capture(tag + '-native-apply-check', ['git', 'apply', '--check', '--index', str(diff)])
capture(tag + '-native-apply', ['git', 'apply', '--index', str(diff)])
actual = []
for row in changes:
    path = row['path']; d = (WT / path).read_bytes()
    assert d == proposed[path]
    oid = git('rev-parse', ':' + path).decode().strip()
    assert oid == row['native_new_blob']
    actual.append({'path': path, 'bytes': len(d), 'sha256': sha(d), 'git_blob': oid, 'owner': owner})
overlay.update({r['path']: r for r in actual})
for row in read(OUT / 'prompt-referenced-seed-files.json')['required_seed_files']:
    expected = overlay.get(row['path'], row)
    d = (WT / row['path']).read_bytes()
    assert len(d) == expected['bytes'] and sha(d) == expected['sha256']
original_native72 = read(OUT / 'seed-receipt.json')['native_candidate_files']
for row in original_native72:
    d = (WT / row['path']).read_bytes()
    assert len(d) == row['bytes'] and sha(d) == row['sha256']
    assert git('rev-parse', ':' + row['path']).decode().strip() == row['git_blob']
protected = read(ROOT / B / 'C02-S2-K2-U1-R1-work-order/source-readonly-pins.json')['original_protected']
k3 = {r['path']: r for r in read(OUT / 'k3-native-recovery.json')['K3_exact_blobs']}
outside_count = 0
for row in protected:
    if row['path'] not in all_authorized:
        assert git('rev-parse', ':' + row['path']).decode().strip() == k3.get(row['path'], row)['git_blob']
        outside_count += 1
assert set(git('diff', '--name-only', SEED).decode().splitlines()) == set(overlay)
tree = capture(tag + '-candidate-write-tree', ['git', 'write-tree']).decode().strip()
assert git('rev-parse', 'HEAD').decode().strip() == SEED
result = {'schema': 'vs-exact-native-candidate-recovery/v1', 'at': dt.datetime.now(dt.timezone.utc).isoformat(), 'owner': owner, 'task': task['task_id'], 'seed': SEED, 'root_HEAD': BASE, 'candidate_tree': tree, 'tree_is_commit': False, 'actual_files': actual, 'combined_native_files': list(overlay.values()), 'scope_all_allowed': True, 'four_legacy_declarations_bodies_exact': True, 'original_native72_exact': True, 'all_other_required539_inputs_exact': True, 'original94_protected_outside_authorized29_count': outside_count, 'K3_only_named_original_protected_replacement': True, 'native_full_diff': full, 'controller_product_authorship': False, 'controller_tests': 0, 'ref_advanced': False, 'source_accepted': False}
dump(tag + '-candidate-recovery.json', result)
ledger['order'].append(owner); ledger['combined_native_files'] = list(overlay.values()); ledger['candidate_tree'] = tree
dump('candidate-recovery-ledger.json', ledger)
print(json.dumps({'owner': owner, 'task': task['task_id'], 'native_files': len(actual), 'product_files': sum(r['path'] in allowed for r in actual), 'author_evidence_files': sum(r['path'].startswith(prefix) for r in actual), 'combined_files': len(overlay), 'index_tree': tree, 'HEAD_unchanged': True, 'source_accepted': False, 'controller_tests': 0}), flush=True)
