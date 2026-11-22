from pathlib import Path
import datetime
import hashlib
import json
import shutil
import subprocess

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')
B = Path('podcast/review/system-completion-2026-10-24')
PKG = ROOT / B / 'C02-S2-K2-U1-R1-work-order'
OUT = Path(__file__).resolve().parent
HEAD = 'a40549dd3ed53f2f99e9dc1a66611bb4f0540c26'
TREE = '91ce6a2c7d846b97e9cb1116b9f1c58de4c08a91'
BASE = '84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
BRANCH = 'p3/calendar-normal-k2-20261024'
RELEASE_SHA = '9ee5ed62fc7da9859f191eac4c260330a0ba3f5759c596848969ca528b3aa6f5'


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def dump(name, value):
    (OUT / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def git(*args, cwd=WT):
    return subprocess.check_output(['git', *args], cwd=cwd)


def capture(name, argv, data=None):
    started = now()
    try:
        done = subprocess.run(argv, cwd=WT, input=data, capture_output=True, timeout=60)
        stdout, stderr, code = done.stdout, done.stderr, done.returncode
    except subprocess.TimeoutExpired as error:
        stdout, stderr, code = error.stdout or b'', error.stderr or b'', 124
    (OUT / (name + '.stdout')).write_bytes(stdout)
    (OUT / (name + '.stderr')).write_bytes(stderr)
    dump(name + '.json', {
        'started_at': started, 'finished_at': now(), 'cwd': str(WT),
        'argv': argv, 'exit': code, 'stdin_sha256': sha(data) if data else None,
        'stdout_sha256': sha(stdout), 'stderr_sha256': sha(stderr),
    })
    assert code == 0, (name, code, stderr.decode(errors='replace'))
    return stdout


def physical_pin(path):
    if path.is_symlink():
        return {'kind': 'symlink', 'target': str(path.readlink())}
    raw = path.read_bytes()
    return {'kind': 'file', 'bytes': len(raw), 'sha256': sha(raw), 'inode': str(path.stat().st_ino)}


assert not (OUT / 'seed-receipt.json').exists(), 'Existing seed receipt: recover only, never reseed'
release_raw = (PKG / 'root-seed-release.json').read_bytes()
assert sha(release_raw) == RELEASE_SHA
release = json.loads(release_raw)
assert release['decision'] == 'SEED_RELEASE' and release['approved'] is True
assert release['starting_head'] == HEAD and release['starting_native_tree'] == TREE
plan = json.loads((OUT / 'seed-input-plan.json').read_text())
assert plan['release_sha256'] == RELEASE_SHA and plan['starting_tree'] == TREE
assert capture('pre-seed-head', ['git', 'rev-parse', 'HEAD']).decode().strip() == HEAD
assert git('rev-parse', 'HEAD', cwd=ROOT).decode().strip() == BASE
assert git('diff', '--name-only') == b''
assert subprocess.run(['git', 'diff', '--cached', '--quiet', TREE], cwd=WT).returncode == 0
remote_before = capture('pre-seed-remote', ['git', 'ls-remote', '--heads', 'origin', BRANCH]).decode().split()
assert remote_before == [HEAD, 'refs/heads/' + BRANCH]
capture('pre-seed-full-dirty', ['git', 'status', '--porcelain=v2', '--untracked-files=all', '--branch'])
capture('pre-seed-all-refs', ['git', 'show-ref', '--head'])
fresh = json.loads(capture('shared-context-seed', ['python3', '/home/chenkuichen/.config/jcv-development/shared-context.py', 'check']))
assert fresh['status'] == 'PASS'
brief = json.loads((OUT / 'launcher-brief-provenance.json').read_text())
assert fresh['revision'] == brief['shared_context']['revision']
assert fresh['stateSha256'] == brief['shared_context']['stateSha256']
assert sha((ROOT / brief['actual_prompt']['path']).read_bytes()) == brief['actual_prompt']['sha256']

native = json.loads((ROOT / B / 'C02-S2-K2-U1-root-dispatch/controller/candidate-recovery.json').read_text())
native_paths = {row['path'] for row in native['actual_files']}
assert len(native_paths) == 2
assert set(git('diff', '--cached', '--name-only').decode().splitlines()) == native_paths
for row in release['product_pins']:
    raw = (WT / row['path']).read_bytes()
    assert len(raw) == row['bytes'] and sha(raw) == row['sha256']
    assert git('rev-parse', ':' + row['path']).decode().strip() == row['git_blob']
    assert str((WT / row['path']).stat().st_ino) == row['physical_inode']
for row in release['work_order_files']:
    raw = (ROOT / row['path']).read_bytes()
    assert len(raw) == row['bytes'] and sha(raw) == row['sha256']
original = release['original_assertion_source']
assert (ROOT / original['path']).read_bytes() == git('show', HEAD + ':' + original['from_git_path'])

untracked = {}
for record in git('status', '--porcelain=v1', '-z', '--untracked-files=all').split(b'\0'):
    if record.startswith(b'?? '):
        rel = record[3:].decode()
        untracked[rel] = physical_pin(WT / rel)
dump('preexisting-untracked-pins.json', untracked)
sparse = Path(git('rev-parse', '--git-path', 'info/sparse-checkout').decode().strip())
sparse_before = sparse.read_bytes()
(OUT / 'pre-seed-sparse.txt').write_bytes(sparse_before)
metadata = plan['metadata_files_to_copy']
for row in metadata:
    assert row['path'].startswith(str(B) + '/')
    src, dest = ROOT / row['path'], WT / row['path']
    assert not dest.exists(), row['path']
    raw = src.read_bytes()
    assert len(raw) == row['bytes'] and sha(raw) == row['sha256']
patterns = ''.join('/' + row['path'] + '\n' for row in metadata).encode()
capture('sparse-add-required', ['git', 'sparse-checkout', 'add', '--no-cone', '--stdin'], patterns)
assert set(sparse_before.splitlines()).issubset(set(sparse.read_bytes().splitlines()))
for row in metadata:
    src, dest = ROOT / row['path'], WT / row['path']
    assert not dest.exists(), row['path']
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dest)
    assert dest.read_bytes() == src.read_bytes()
capture('seed-add-metadata', ['git', 'add', '--sparse', '--', *[row['path'] for row in metadata]])
assert set(git('diff', '--cached', '--name-only').decode().splitlines()) == native_paths | {row['path'] for row in metadata}
for row in metadata:
    assert git('show', ':' + row['path']) == (ROOT / row['path']).read_bytes()
for row in release['product_pins']:
    assert git('show', ':' + row['path']) == (WT / row['path']).read_bytes()
    assert git('rev-parse', ':' + row['path']).decode().strip() == row['git_blob']
capture('seed-commit', ['git', 'commit', '-m', 'docs: seed K2 U1 R1 from unaccepted native U1 progress'])
seed = git('rev-parse', 'HEAD').decode().strip()
assert git('rev-parse', seed + '^').decode().strip() == HEAD
assert git('diff', TREE, seed, '--', 'podcast/tools') == b''
assert set(git('diff', '--name-only', TREE, seed).decode().splitlines()) == {row['path'] for row in metadata}
for rel, pin in untracked.items():
    assert physical_pin(WT / rel) == pin
for row in release['product_pins']:
    assert sha((WT / row['path']).read_bytes()) == row['sha256']
    assert str((WT / row['path']).stat().st_ino) == row['physical_inode']

prior = json.loads((ROOT / B / 'C02-S2-K2-U1-root-dispatch/controller/prompt-referenced-seed-files.json').read_text())
required = {row['path']: dict(row) for row in prior['required_seed_files']}
for row in metadata:
    required[row['path']] = dict(row, expected_from='Root exact U1-R1 metadata/originals/fresh actual prompt')
for row in native['actual_files']:
    required[row['path']] = dict(row, role='original U1 native two blobs, still unaccepted', expected_from='U1 original native diff exact')
rows = []
for rel, expected in sorted(required.items()):
    raw = git('show', seed + ':' + rel)
    assert raw == (WT / rel).read_bytes()
    assert len(raw) == expected['bytes'] and sha(raw) == expected['sha256']
    oid = git('rev-parse', seed + ':' + rel).decode().strip()
    if expected.get('git_blob'):
        assert oid == expected['git_blob']
    rows.append({'path': rel, 'role': expected.get('role', 'prior required input'), 'expected_from': expected.get('expected_from'), 'bytes': len(raw), 'sha256': sha(raw), 'git_blob': oid, 'Git_and_physical_exact': True})
pins = json.loads((PKG / 'source-readonly-pins.json').read_text())
for row in pins['original_protected']:
    assert git('rev-parse', seed + ':' + row['path']).decode().strip() == row['git_blob']
prompt = next(row for row in rows if row['path'].endswith('/C02-S2-K2-U1-R1-work-order/author-prompt.md'))
original_row = next(row for row in rows if row['path'] == original['path'])
capture('seed-push', ['git', 'push', 'origin', BRANCH])
remote = capture('seed-remote', ['git', 'ls-remote', '--heads', 'origin', BRANCH]).decode().strip()
assert remote.split() == [seed, 'refs/heads/' + BRANCH]
assert git('rev-parse', 'HEAD', cwd=ROOT).decode().strip() == BASE
capture('post-seed-full-dirty', ['git', 'status', '--porcelain=v2', '--untracked-files=all', '--branch'])
census = {
    'schema': 'k2-u1-r1-required-seed-census/v1', 'at': now(), 'seed': seed,
    'branch': BRANCH, 'same_worktree': str(WT), 'accepted_root_head': BASE,
    'starting_seed': HEAD, 'starting_native_index_tree': TREE, 'starting_native_count': 2,
    'starting_native_files': native['actual_files'], 'prompt': prompt,
    'original_assertion_source': original_row, 'required_seed_files': rows,
    'required_count': len(rows), 'prior_required_count': 131,
    'metadata_added_count': len(metadata), 'protected94_exact': True,
    'missing': [], 'remote_readback': remote, 'source_delta_vs_original_U1_native': [],
    'shared_context': fresh, 'controller_product_authorship': False,
    'controller_tests': 0, 'new_Cloud_submitted': False, 'root_SUBMIT_RELEASE_required': True,
}
dump('prompt-referenced-seed-files.json', census)
dump('seed-receipt.json', {
    'schema': 'k2-u1-r1-native-unaccepted-seed/v1', 'at': now(), 'seed_commit': seed,
    'parent_seed': HEAD, 'native_starting_index_tree': TREE, 'root_head': BASE,
    'native_authored_prior_paths': native['actual_files'],
    'startingpoint_status': 'U1_NATIVE_UNACCEPTED_NOT_ADOPTED',
    'controller_product_delta': [], 'metadata_only_added': metadata,
    'new_metadata_bytes': sum(row['bytes'] for row in metadata),
    'branch': BRANCH, 'remote_exact': True, 'readonly': [row for row in release['product_pins'] if row['readonly']],
    'source_inodes_unchanged': True, 'preexisting_untracked_preserved': True,
    'source_accepted': False, 'Cloud_submitted': False, 'SUBMIT_RELEASE_required': True,
    'root_seed_release_sha256': RELEASE_SHA,
})
print(json.dumps({'seed': seed, 'required': len(rows), 'metadata_added': len(metadata), 'prompt_bytes': prompt['bytes'], 'prompt_sha256': prompt['sha256'], 'census_sha256': sha((OUT / 'prompt-referenced-seed-files.json').read_bytes()), 'metadata_bytes': sum(row['bytes'] for row in metadata), 'remote_exact': True, 'Cloud': False, 'controller_source_delta': []}), flush=True)
