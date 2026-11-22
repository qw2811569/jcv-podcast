"""Recover only this task's native blobs; never author products or advance HEAD."""
from pathlib import Path
import datetime as dt
import hashlib
import json
import re
import shutil
import subprocess

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')
OUT = Path(__file__).resolve().parent
B = Path('podcast/review/system-completion-2026-10-24')
PKG = ROOT / B / 'C02-S2-K2-U1-R1-work-order'
SEED = '74749ef36a3e4c31b74999f7401c950c12749668'
BASE = '84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
TASK = 'task_e_6adc88ef42188323b1166f255e5b0991'


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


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


assert not (OUT / 'candidate-recovery.json').exists(), 'Already recovered: preserve native originals'
dispatch = json.loads((OUT / 'dispatch.json').read_text())
assert len(dispatch['tasks']) == 1
task = dispatch['tasks'][0]
assert task['task_id'] == TASK and task['source_head'] == SEED
assert re.match(r'^\[READY\]', task.get('last_status', {}).get('native_stdout', '').strip())
full = task['native_full_diff']
raw = (OUT / 'native-full.diff').read_bytes()
assert full['exit'] == 0 and len(raw) == full['bytes'] and sha(raw) == full['sha256']
release_raw = (OUT / 'root-submit-release.json').read_bytes()
assert sha(release_raw) == '3087eee23e445c12ce13ece9cea2ebf09e694ab6f5b30e3956994f8b66e8b61a'
release = json.loads(release_raw)
delivery = json.loads((PKG / 'evidence-delivery.json').read_text())
product_paths = set(release['allow_product_paths'])
evidence_paths = set(delivery['exact_allowed_small_paths'])
prefix = release['evidence_prefix']
changes, errors = [], []
for part in re.split(rb'(?m)^diff --git ', raw)[1:]:
    header = part.split(b'\n', 1)[0].decode()
    if not header.startswith('a/') or ' b/' not in header:
        errors.append({'header': header, 'error': 'Unrecognized path header'})
        continue
    old, new = header.split(' b/', 1)
    old = old[2:]
    index = re.search(rb'(?m)^index ([0-9a-f]+)\.\.([0-9a-f]+)', part)
    if old != new or new not in product_paths | evidence_paths:
        errors.append({'path': new, 'error': 'Not an exact authorized product/evidence path or rename'})
    if not index or len(index[2]) != 40 or index[2] == b'0' * 40:
        errors.append({'path': new, 'error': 'Missing full native new blob or deletion'})
    if re.search(rb'(?m)^(?:new file mode|old mode|new mode|deleted file mode) (?!100644)', part):
        errors.append({'path': new, 'error': 'Unexpected file kind/mode'})
    if b'GIT binary patch' in part or b'Binary files ' in part:
        errors.append({'path': new, 'error': 'Unexpected binary evidence'})
    if index:
        changes.append({'path': new, 'native_old_blob': index[1].decode(), 'native_new_blob': index[2].decode()})
if len(changes) != len({row['path'] for row in changes}):
    errors.append({'error': 'Duplicate native paths'})
dump('native-scope-observed.json', {
    'schema': 'k2-u1-r1-native-scope-observed/v1', 'at': now(), 'task': TASK,
    'native_full_bytes': len(raw), 'native_full_sha256': sha(raw), 'changes': changes,
    'changed_product_paths': [row['path'] for row in changes if row['path'] in product_paths],
    'changed_evidence_paths': [row['path'] for row in changes if row['path'] in evidence_paths],
    'unexpected': errors, 'scope_all_allowed': not errors,
    'controller_tests': 0, 'source_accepted': False,
})
assert not errors, 'Native scope rejected before apply: original full diff preserved'
assert changes, 'No native delivery; do not fabricate or retry'
assert git('rev-parse', 'HEAD').decode().strip() == SEED
assert git('rev-parse', 'HEAD', cwd=ROOT).decode().strip() == BASE
assert git('diff', '--name-only') == b'' and git('diff', '--cached', '--name-only') == b''
pins = json.loads((PKG / 'source-readonly-pins.json').read_text())
for row in pins['product_pins']:
    original = (WT / row['path']).read_bytes()
    assert len(original) == row['bytes'] and sha(original) == row['sha256']

# Only append the exact native paths to the existing sparse selection.
sparse = Path(git('rev-parse', '--git-path', 'info/sparse-checkout').decode().strip())
sparse_before = sparse.read_bytes()
(OUT / 'pre-recovery-sparse.txt').write_bytes(sparse_before)
patterns = ''.join('/' + row['path'] + '\n' for row in changes).encode()
capture('recover-sparse', ['git', 'sparse-checkout', 'add', '--no-cone', '--stdin'], patterns)
assert set(sparse_before.splitlines()).issubset(set(sparse.read_bytes().splitlines()))
capture('native-apply-check', ['git', 'apply', '--check', '--index', str(OUT / 'native-full.diff')])
capture('native-apply', ['git', 'apply', '--index', str(OUT / 'native-full.diff')])
actual = []
for row in changes:
    path = WT / row['path']
    data = path.read_bytes()
    blob = git('rev-parse', ':' + row['path']).decode().strip()
    assert blob == row['native_new_blob']
    actual.append({'path': row['path'], 'bytes': len(data), 'sha256': sha(data), 'git_blob': blob})
    if row['path'] in evidence_paths:
        target = OUT / 'native-author-originals' / row['path'][len(prefix):]
        assert not target.exists()
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, target)
        assert target.read_bytes() == data
for row in json.loads((OUT / 'prompt-referenced-seed-files.json').read_text())['required_seed_files']:
    if row['path'] in product_paths:
        continue
    data = (WT / row['path']).read_bytes()
    assert len(data) == row['bytes'] and sha(data) == row['sha256'], row['path']
protected = []
for row in pins['original_protected']:
    blob = git('rev-parse', ':' + row['path']).decode().strip()
    assert blob == row['git_blob']
    protected.append({'path': row['path'], 'git_blob': blob, 'same_as_original94': True})
for row in pins['product_pins']:
    if row['readonly']:
        data = (WT / row['path']).read_bytes()
        assert len(data) == row['bytes'] and sha(data) == row['sha256']
        assert str((WT / row['path']).stat().st_ino) == row['physical_inode']
assert set(git('diff', '--name-only', SEED).decode().splitlines()) == {row['path'] for row in changes}
tree = capture('candidate-write-tree', ['git', 'write-tree']).decode().strip()
assert git('rev-parse', 'HEAD').decode().strip() == SEED
dump('candidate-recovery.json', {
    'schema': 'k2-u1-r1-native-candidate-seal/v1', 'at': now(), 'task': TASK,
    'base': BASE, 'seed': SEED, 'candidate_tree': tree,
    'source_seal_kind': 'EXACT_NATIVE_INDEX_TREE_AND_BLOBS_NO_HEAD_ADVANCE',
    'native_full_diff': {'bytes': len(raw), 'sha256': sha(raw)},
    'scope_all_allowed': True, 'actual_files': actual, 'protected': protected,
    'other168_required_inputs_exact': True, 'seven_readonly_source_test_exact': True,
    'controller_product_authorship': False, 'ref_advanced': False, 'tests_run': 0,
    'source_accepted': False, 'completion_verdict': 'PENDING_ACTUAL_AUTHOR_PROOF_AND_ORIGINAL16_ASSERTION_REVIEW',
})
print(json.dumps({'task': TASK, 'native_files': len(actual), 'native_product_files': sum(row['path'] in product_paths for row in actual), 'native_evidence_files': sum(row['path'] in evidence_paths for row in actual), 'protected_exact': len(protected), 'candidate_tree': tree, 'ref_advanced': False, 'controller_tests': 0}), flush=True)
