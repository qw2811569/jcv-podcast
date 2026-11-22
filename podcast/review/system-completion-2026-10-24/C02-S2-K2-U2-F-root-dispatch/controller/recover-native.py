"""Sequential exact U2 then F native recovery; no authored product changes."""
from pathlib import Path
import datetime as dt
import hashlib
import json
import re
import shutil
import subprocess
import sys

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')
OUT = Path(__file__).resolve().parent
B = Path('podcast/review/system-completion-2026-10-24')
SEED = 'e18c6d7a6d9860aaa44c66adee1364d325fa56fe'
BASE = '84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
PRODUCT = {'U2': 'podcast/tools/lib/calendar-source-binding.test.mjs', 'F': 'podcast/tools/calendar-source-binding-fence.integration.test.mjs'}


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def blob(raw):
    return hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def dump(name, value):
    (OUT / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def git(*args, cwd=WT):
    return subprocess.check_output(['git', *args], cwd=cwd)


def capture(name, argv, data=None):
    started = now()
    done = subprocess.run(argv, cwd=WT, input=data, capture_output=True, timeout=60)
    (OUT / (name + '.stdout')).write_bytes(done.stdout)
    (OUT / (name + '.stderr')).write_bytes(done.stderr)
    dump(name + '.json', {'started_at': started, 'finished_at': now(), 'argv': argv, 'cwd': str(WT), 'exit': done.returncode, 'stdin_sha256': sha(data) if data else None, 'stdout_sha256': sha(done.stdout), 'stderr_sha256': sha(done.stderr)})
    assert done.returncode == 0, (name, done.returncode, done.stderr.decode(errors='replace'))
    return done.stdout


def reconstruct_product(original, section):
    # Read-only decoding of this native unified patch, with original bytes and
    # full new blob checked before any working-tree/index mutation.
    lines = original.splitlines(keepends=True)
    result, pos, active = [], 0, False
    for line in section.splitlines(keepends=True):
        match = re.match(rb'^@@ -(\d+)(?:,\d+)? \+\d+(?:,\d+)? @@', line)
        if match:
            start = max(int(match[1]) - 1, 0)
            assert start >= pos
            result.extend(lines[pos:start])
            pos, active = start, True
        elif active:
            assert not line.startswith(b'\\ No newline'), 'Preserve source framing; no unsupported newline transform'
            if line.startswith(b' '):
                assert lines[pos] == line[1:]
                result.append(lines[pos]); pos += 1
            elif line.startswith(b'-'):
                assert lines[pos] == line[1:]
                pos += 1
            elif line.startswith(b'+'):
                result.append(line[1:])
    result.extend(lines[pos:])
    return b''.join(result)


assert len(sys.argv) == 2 and sys.argv[1] in PRODUCT
owner = sys.argv[1]
tag = owner.lower()
assert not (OUT / (tag + '-candidate-recovery.json')).exists(), 'Already recovered; preserve originals'
prior = None
if owner == 'F':
    prior = json.loads((OUT / 'u2-candidate-recovery.json').read_text())
dispatch = json.loads((OUT / 'dispatch.json').read_text())
task = next(row for row in dispatch['tasks'] if row['owner'] == owner)
assert task['source_head'] == SEED
assert re.match(r'^\[READY\]', task.get('last_status', {}).get('native_stdout', '').strip())
full = task['native_full_diff']
diff = OUT / (tag + '-native-full.diff')
raw = diff.read_bytes()
assert full['exit'] == 0 and len(raw) == full['bytes'] and sha(raw) == full['sha256']
prefix = str(B / ('C02-S2-K2-U2-source' if owner == 'U2' else 'C02-S2-K2-F-source')) + '/'
sections = re.split(rb'(?m)^diff --git ', raw)[1:]
stats = git('apply', '--numstat', '-z', str(diff))
paths = [row.split(b'\t', 2)[2].decode() for row in stats.split(b'\0') if row]
assert len(paths) == len(sections)
changes, errors = [], []
for path, section in zip(paths, sections):
    index = re.search(rb'(?m)^index ([0-9a-f]+)\.\.([0-9a-f]+)', section)
    if path != PRODUCT[owner] and not path.startswith(prefix):
        errors.append({'path': path, 'reason': 'Outside sole owner product/evidence prefix'})
    if path.startswith('/') or any(part in ('..', '.git') for part in path.split('/')):
        errors.append({'path': path, 'reason': 'Unsafe path'})
    if not index or len(index[2]) != 40 or index[2] == b'0' * 40:
        errors.append({'path': path, 'reason': 'Missing full native new blob or deletion'})
    if re.search(rb'(?m)^(?:rename from|rename to|copy from|copy to|deleted file mode|old mode|new mode)', section):
        errors.append({'path': path, 'reason': 'Rename/copy/delete/mode change not authorized'})
    if re.search(rb'(?m)^new file mode (?!100644)', section) or b'GIT binary patch' in section or b'Binary files ' in section:
        errors.append({'path': path, 'reason': 'Unexpected binary/non-regular output'})
    if index:
        changes.append({'path': path, 'native_old_blob': index[1].decode(), 'native_new_blob': index[2].decode()})
    if path == PRODUCT[owner] and index:
        original = git('show', SEED + ':' + path)
        proposed = reconstruct_product(original, section)
        assert blob(proposed) == index[2].decode()
        if owner == 'U2' and proposed[:12820] != original:
            errors.append({'path': path, 'reason': 'Original12820B unit/U1 prefix altered'})
assert len(changes) == len(set(row['path'] for row in changes))
dump(tag + '-native-scope-observed.json', {'at': now(), 'owner': owner, 'task': task['task_id'], 'native_full_bytes': len(raw), 'native_full_sha256': sha(raw), 'changes': changes, 'unexpected': errors, 'scope_all_allowed': not errors, 'controller_tests': 0, 'source_accepted': False})
assert not errors and changes, 'Scope/prefix rejected before apply; raw preserved, no retry'
assert git('rev-parse', 'HEAD').decode().strip() == SEED
assert git('rev-parse', 'HEAD', cwd=ROOT).decode().strip() == BASE
assert git('diff', '--name-only') == b''
old_overlay = {row['path']: row for row in prior['combined_native_files']} if prior else {}
assert set(git('diff', '--cached', '--name-only').decode().splitlines()) == set(old_overlay)
if prior:
    assert subprocess.run(['git', 'diff', '--cached', '--quiet', prior['candidate_tree']], cwd=WT).returncode == 0
sparse = Path(git('rev-parse', '--git-path', 'info/sparse-checkout').decode().strip())
before_patterns = sparse.read_bytes()
(OUT / (tag + '-pre-recovery-sparse.txt')).write_bytes(before_patterns)
capture(tag + '-recover-sparse', ['git', 'sparse-checkout', 'add', '--no-cone', '--stdin'], ''.join('/' + row['path'] + '\n' for row in changes).encode())
assert set(before_patterns.splitlines()).issubset(set(sparse.read_bytes().splitlines()))
capture(tag + '-native-apply-check', ['git', 'apply', '--check', '--index', str(diff)])
capture(tag + '-native-apply', ['git', 'apply', '--index', str(diff)])
actual = []
for row in changes:
    path = WT / row['path']
    data = path.read_bytes()
    oid = git('rev-parse', ':' + row['path']).decode().strip()
    assert oid == row['native_new_blob']
    entry = {'path': row['path'], 'bytes': len(data), 'sha256': sha(data), 'git_blob': oid, 'owner': owner}
    actual.append(entry)
    if row['path'].startswith(prefix):
        dest = OUT / 'native-author-originals' / owner / row['path'][len(prefix):]
        assert not dest.exists()
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, dest)
        assert dest.read_bytes() == data
combined = dict(old_overlay)
combined.update({row['path']: row for row in actual})
for row in json.loads((OUT / 'prompt-referenced-seed-files.json').read_text())['required_seed_files']:
    expected = combined.get(row['path'], row)
    data = (WT / row['path']).read_bytes()
    assert len(data) == expected['bytes'] and sha(data) == expected['sha256']
protected = json.loads((ROOT / B / 'C02-S2-K2-U1-R1-work-order/source-readonly-pins.json').read_text())['original_protected']
for row in protected:
    assert git('rev-parse', ':' + row['path']).decode().strip() == row['git_blob']
assert (WT / PRODUCT['U2']).read_bytes()[:12820] == git('show', SEED + ':' + PRODUCT['U2'])
assert set(git('diff', '--name-only', SEED).decode().splitlines()) == set(combined)
tree = capture(tag + '-candidate-write-tree', ['git', 'write-tree']).decode().strip()
assert git('rev-parse', 'HEAD').decode().strip() == SEED
dump(tag + '-candidate-recovery.json', {'schema': 'k2-uf-exact-native-recovery/v1', 'at': now(), 'owner': owner, 'task': task['task_id'], 'seed': SEED, 'root_HEAD': BASE, 'candidate_tree': tree, 'tree_is_commit': False, 'actual_files': actual, 'combined_native_files': list(combined.values()), 'scope_all_allowed': True, 'U1_unit12820_prefix_exact': True, 'protected94_exact': True, 'all_other_required_inputs_exact': True, 'native_full_diff': full, 'controller_product_authorship': False, 'controller_tests': 0, 'ref_advanced': False, 'source_accepted': False})
print(json.dumps({'owner': owner, 'task': task['task_id'], 'native_files': len(actual), 'product_files': sum(row['path'] == PRODUCT[owner] for row in actual), 'combined_native_files': len(combined), 'candidate_tree': tree, 'HEAD_unchanged': True, 'controller_tests': 0}), flush=True)
