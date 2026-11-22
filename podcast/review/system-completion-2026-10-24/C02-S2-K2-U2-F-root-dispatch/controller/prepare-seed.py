"""One Root-released frozen seed for two independent test authors; no Cloud."""
from pathlib import Path
import datetime as dt
import hashlib
import json
import shutil
import subprocess

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')
B = Path('podcast/review/system-completion-2026-10-24')
PKG = ROOT / B / 'C02-S2-K2-U2-F-readiness'
OUT = Path(__file__).resolve().parent
OLD = '74749ef36a3e4c31b74999f7401c950c12749668'
TREE = 'a4b6c72db521168453123273869bd8402dd7b8f7'
BASE = '84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
BRANCH = 'p3/calendar-normal-k2-20261024'
RELEASE_SHA = '43ce186124f12c68fa297c1004251e5de24c2ee2ecef8762e92509f58da9db4e'


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def dump(name, value):
    (OUT / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def git(*args, cwd=WT):
    return subprocess.check_output(['git', *args], cwd=cwd)


def capture(name, argv, data=None):
    start = now()
    try:
        proc = subprocess.run(argv, cwd=WT, input=data, capture_output=True, timeout=60)
        stdout, stderr, code = proc.stdout, proc.stderr, proc.returncode
    except subprocess.TimeoutExpired as error:
        stdout, stderr, code = error.stdout or b'', error.stderr or b'', 124
    (OUT / (name + '.stdout')).write_bytes(stdout)
    (OUT / (name + '.stderr')).write_bytes(stderr)
    dump(name + '.json', {'started_at': start, 'finished_at': now(), 'cwd': str(WT), 'argv': argv, 'exit': code, 'stdin_sha256': sha(data) if data else None, 'stdout_sha256': sha(stdout), 'stderr_sha256': sha(stderr)})
    assert code == 0, (name, code, stderr.decode(errors='replace'))
    return stdout


assert not (OUT / 'seed-receipt.json').exists(), 'Existing seed: recover only, no second seed'
release_raw = (PKG / 'root-seed-release.json').read_bytes()
assert len(release_raw) == 3265 and sha(release_raw) == RELEASE_SHA
release = json.loads(release_raw)
assert release['decision'] == 'SEED_RELEASE' and release['approved'] is True
assert release['starting_head'] == OLD and release['starting_index_tree'] == TREE
plan = json.loads((OUT / 'seed-input-plan.json').read_text())
assert plan['release_sha256'] == RELEASE_SHA
pins = json.loads((PKG / 'selected-closure-pins.json').read_text())
assert sha((PKG / 'selected-closure-pins.json').read_bytes()) == '98b3390bea1798cdb800de797f439b03fd837f1b6fe9e76bdd6cbfa87ad18e85'
assert capture('pre-seed-head', ['git', 'rev-parse', 'HEAD']).decode().strip() == OLD
assert git('rev-parse', 'HEAD', cwd=ROOT).decode().strip() == BASE
assert git('diff', '--name-only') == b''
assert subprocess.run(['git', 'diff', '--cached', '--quiet', TREE], cwd=WT).returncode == 0
assert capture('pre-seed-remote', ['git', 'ls-remote', '--heads', 'origin', BRANCH]).decode().split() == [OLD, 'refs/heads/' + BRANCH]
capture('pre-seed-dirty', ['git', 'status', '--porcelain=v2', '--untracked-files=all', '--branch'])
capture('pre-seed-refs', ['git', 'show-ref', '--head'])
fresh = json.loads(capture('shared-context-seed', ['python3', '/home/chenkuichen/.config/jcv-development/shared-context.py', 'check']))
brief = json.loads((OUT / 'author-brief-provenance.json').read_text())
assert fresh['status'] == 'PASS' and fresh['revision'] == brief['shared_context']['revision']
assert fresh['stateSha256'] == brief['shared_context']['stateSha256']
for owner in brief['owners']:
    prompt = ROOT / owner['actual_prompt']['path']
    assert len(prompt.read_bytes()) == owner['actual_prompt']['bytes'] and sha(prompt.read_bytes()) == owner['actual_prompt']['sha256']
for row in pins['package_documents']:
    raw = (ROOT / row['path']).read_bytes()
    assert len(raw) == row['bytes'] and sha(raw) == row['sha256']
for row in pins['selected_runtime_catalog']:
    raw = (WT / row['path']).read_bytes()
    assert len(raw) == row['bytes'] and sha(raw) == row['sha256']
native = json.loads((ROOT / B / 'C02-S2-K2-U1-R1-root-dispatch/controller/candidate-recovery.json').read_text())
native_paths = {row['path'] for row in native['actual_files']}
assert len(native_paths) == 49 and set(git('diff', '--cached', '--name-only').decode().splitlines()) == native_paths
for row in native['actual_files']:
    raw = (WT / row['path']).read_bytes()
    assert len(raw) == row['bytes'] and sha(raw) == row['sha256']
    assert git('rev-parse', ':' + row['path']).decode().strip() == row['git_blob']
assert not subprocess.run(['git', 'config', '--get', 'core.hooksPath'], cwd=WT, capture_output=True).stdout.strip()
hooks = Path(git('rev-parse', '--git-path', 'hooks').decode().strip())
assert not [p for p in hooks.iterdir() if p.is_file() and not p.name.endswith('.sample') and p.stat().st_mode & 0o111]
untracked = {}
for item in git('status', '--porcelain=v1', '-z', '--untracked-files=all').split(b'\0'):
    if item.startswith(b'?? '):
        rel = item[3:].decode()
        path = WT / rel
        untracked[rel] = {'sha256': sha(path.read_bytes()), 'inode': str(path.stat().st_ino)}
dump('preexisting-untracked-pins.json', untracked)
sparse = Path(git('rev-parse', '--git-path', 'info/sparse-checkout').decode().strip())
before_patterns = sparse.read_bytes()
(OUT / 'pre-seed-sparse.txt').write_bytes(before_patterns)
metadata = plan['new_metadata_files']
for row in metadata:
    assert row['path'].startswith(str(B) + '/') and not (WT / row['path']).exists()
    data = (ROOT / row['path']).read_bytes()
    assert len(data) == row['bytes'] and sha(data) == row['sha256']
patterns = ''.join('/' + row['path'] + '\n' for row in metadata).encode()
capture('sparse-add-required', ['git', 'sparse-checkout', 'add', '--no-cone', '--stdin'], patterns)
assert set(before_patterns.splitlines()).issubset(set(sparse.read_bytes().splitlines()))
for row in metadata:
    src, dest = ROOT / row['path'], WT / row['path']
    assert not dest.exists()
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dest)
    assert dest.read_bytes() == src.read_bytes()
capture('seed-add-metadata', ['git', 'add', '--sparse', '--', *[row['path'] for row in metadata]])
assert set(git('diff', '--cached', '--name-only').decode().splitlines()) == native_paths | {row['path'] for row in metadata}
for row in native['actual_files']:
    assert git('rev-parse', ':' + row['path']).decode().strip() == row['git_blob']
capture('seed-commit', ['git', 'commit', '-m', 'docs: freeze unaccepted K2 candidate for independent U2 and F tests'])
seed = git('rev-parse', 'HEAD').decode().strip()
assert git('rev-parse', seed + '^').decode().strip() == OLD
assert git('diff', TREE, seed, '--', 'podcast/tools') == b''
assert set(git('diff', '--name-only', TREE, seed).decode().splitlines()) == {row['path'] for row in metadata}
prior = json.loads((ROOT / B / 'C02-S2-K2-U1-R1-root-dispatch/controller/prompt-referenced-seed-files.json').read_text())
required = {row['path']: dict(row) for row in prior['required_seed_files']}
for row in native['actual_files']:
    required[row['path']] = dict(row, expected_from='U1-R1 exact native source/evidence, UNACCEPTED')
for row in metadata:
    required[row['path']] = dict(row, expected_from='Root reviewed UF exact metadata/original authority/final prompt')
for row in pins['selected_runtime_catalog']:
    required[row['path']] = dict(row, expected_from='Root checked current selected runtime catalog')
rows = []
for rel, expected in sorted(required.items()):
    raw = git('show', seed + ':' + rel)
    assert raw == (WT / rel).read_bytes()
    assert len(raw) == expected['bytes'] and sha(raw) == expected['sha256']
    oid = git('rev-parse', seed + ':' + rel).decode().strip()
    if expected.get('git_blob'):
        assert oid == expected['git_blob']
    rows.append({'path': rel, 'role': expected.get('role', 'required input'), 'expected_from': expected.get('expected_from'), 'bytes': len(raw), 'sha256': sha(raw), 'git_blob': oid, 'Git_and_physical_exact': True})
prompts = {owner: next(row for row in rows if row['path'].endswith('/' + owner + '-author-prompt.md')) for owner in ['U2', 'F']}
for rel, info in untracked.items():
    p = WT / rel
    assert sha(p.read_bytes()) == info['sha256'] and str(p.stat().st_ino) == info['inode']
protected = json.loads((ROOT / B / 'C02-S2-K2-U1-R1-work-order/source-readonly-pins.json').read_text())['original_protected']
for row in protected:
    assert git('rev-parse', seed + ':' + row['path']).decode().strip() == row['git_blob']
capture('seed-push', ['git', 'push', 'origin', BRANCH])
remote = capture('seed-remote', ['git', 'ls-remote', '--heads', 'origin', BRANCH]).decode().strip()
assert remote.split() == [seed, 'refs/heads/' + BRANCH]
assert git('rev-parse', 'HEAD', cwd=ROOT).decode().strip() == BASE
capture('post-seed-dirty', ['git', 'status', '--porcelain=v2', '--untracked-files=all', '--branch'])
census = {'schema': 'k2-u2-f-required-frozen-seed-census/v1', 'at': now(), 'seed': seed, 'parent_seed': OLD, 'starting_native_index_tree': TREE, 'branch': BRANCH, 'root_HEAD': BASE, 'required_seed_files': rows, 'required_count': len(rows), 'missing': [], 'prompts': prompts, 'native_input_count': 49, 'native_product_count': 2, 'native_author_evidence_count': 47, 'source_delta_vs_native_candidate': [], 'protected94_exact': True, 'remote_readback': remote, 'shared_context': fresh, 'U1_still_incomplete': True, 'source_accepted': False, 'controller_product_authorship': False, 'controller_tests': 0, 'Cloud_submitted': False, 'Root_SUBMIT_RELEASE_required': True}
dump('prompt-referenced-seed-files.json', census)
dump('seed-receipt.json', {'schema': 'k2-u2-f-unaccepted-candidate-seed/v1', 'at': now(), 'seed_commit': seed, 'parent_seed': OLD, 'root_HEAD': BASE, 'starting_native_index_tree': TREE, 'committed_native_inputs': native['actual_files'], 'metadata_added': metadata, 'new_metadata_bytes': sum(row['bytes'] for row in metadata), 'controller_product_delta': [], 'readonly_runtime_catalog': pins['selected_runtime_catalog'], 'protected94_exact': True, 'preexisting_untracked_preserved': True, 'unit12820_protected_prefix': pins['U1_unit_protected_prefix'], 'prompts': prompts, 'branch': BRANCH, 'remote_exact': True, 'root_seed_release_sha256': RELEASE_SHA, 'source_accepted': False, 'U1_still_incomplete': True, 'Cloud_submitted': False, 'SUBMIT_RELEASE_required': True})
print(json.dumps({'seed': seed, 'required': len(rows), 'metadata_added': len(metadata), 'prompts': prompts, 'census_sha256': sha((OUT / 'prompt-referenced-seed-files.json').read_bytes()), 'remote_exact': True, 'source_delta': [], 'Cloud': 0, 'tests': 0}), flush=True)
