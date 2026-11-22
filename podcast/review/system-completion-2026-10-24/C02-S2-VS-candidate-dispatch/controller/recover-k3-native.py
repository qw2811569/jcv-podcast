"""Recover only the two Root-released exact K3 blobs into the existing candidate."""
from pathlib import Path
import datetime as dt
import hashlib
import json
import subprocess

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')
B = Path('podcast/review/system-completion-2026-10-24')
OUT = Path(__file__).resolve().parent
UF = ROOT / B / 'C02-S2-K2-U2-F-root-dispatch/controller'
PKG = ROOT / B / 'C02-S2-VS-candidate-dispatch'
SEED = 'e18c6d7a6d9860aaa44c66adee1364d325fa56fe'
OLD_TREE = '94a8cac4534139acbfadb577b2f1b73ee57117a0'
BASE = '84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def dump(name, value):
    p = OUT / name
    assert not p.exists()
    p.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def git(*args, cwd=WT):
    return subprocess.check_output(['git', *args], cwd=cwd)


def capture(name, argv, data=None):
    start = dt.datetime.now(dt.timezone.utc).isoformat()
    p = subprocess.run(argv, cwd=WT, input=data, capture_output=True, timeout=60)
    (OUT / (name + '.stdout')).write_bytes(p.stdout)
    (OUT / (name + '.stderr')).write_bytes(p.stderr)
    dump(name + '.json', {'at': start, 'argv': argv, 'cwd': str(WT), 'exit': p.returncode, 'stdin_sha256': sha(data) if data else None, 'stdout_sha256': sha(p.stdout), 'stderr_sha256': sha(p.stderr)})
    assert p.returncode == 0
    return p.stdout


assert not (OUT / 'k3-native-recovery.json').exists()
release_raw = (PKG / 'root-seed-release.json').read_bytes()
assert len(release_raw) == 2241 and sha(release_raw) == '1424eb2a03ce273560781db17d7c7f6d744cd0b90d06777ef6de783b0e808893'
release = json.loads(release_raw)
assert release['approved'] is True and release['Cloud_submit_authorized_now'] is False
gate_raw = (UF / 'delivery-proof-gate.json').read_bytes()
assert sha(gate_raw) == 'a09bff3458c499752e88e984d24e9989a94bc8a573924b40bd7479df995db5f6'
gate = json.loads(gate_raw)
assert gate['protection']['protected_blobs_exact'] == 94
assert gate['protection']['required_seed_paths_verified_with_only_two_owned_test_overlays'] == 233
assert all(o['view']['source_view_delivered_bytes_sha_exact'] for o in gate['owners'].values())
for owner in ['u2', 'f']:
    rec = json.loads((UF / (owner + '-candidate-recovery.json')).read_text())
    raw = (UF / (owner + '-native-full.diff')).read_bytes()
    assert len(raw) == rec['native_full_diff']['bytes'] and sha(raw) == rec['native_full_diff']['sha256']
assert git('rev-parse', 'HEAD').decode().strip() == SEED
assert git('write-tree').decode().strip() == OLD_TREE
assert git('rev-parse', 'HEAD', cwd=ROOT).decode().strip() == BASE
assert git('diff', '--name-only') == b''
fresh = json.loads(capture('shared-context-k3-recovery', ['python3', '/home/chenkuichen/.config/jcv-development/shared-context.py', 'check']))
assert fresh['status'] == 'PASS'
decision = json.loads((ROOT / B / 'C02-S2-K3-R5-pi-final-review/root-source-decision.json').read_text())
assert decision['decision'] == 'ACCEPT_NARROW_PENDING_EXACT_INTEGRATION' and len(decision['source_pins']) == 2
rows = decision['source_pins']
for row in rows:
    raw = git('show', decision['native_tree'] + ':' + row['path'])
    assert len(raw) == row['bytes'] and sha(raw) == row['sha256']
    assert git('rev-parse', decision['native_tree'] + ':' + row['path']).decode().strip() == row['git_blob']
    assert (Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-child-k3-20261024') / row['path']).read_bytes() == raw
capture('k3-sparse-add', ['git', 'sparse-checkout', 'add', '--no-cone', '--stdin'], ''.join('/' + r['path'] + '\n' for r in rows).encode())
capture('k3-exact-restore', ['git', 'restore', '--source=' + decision['native_tree'], '--staged', '--worktree', '--', *[r['path'] for r in rows]])
for row in rows:
    raw = (WT / row['path']).read_bytes()
    assert len(raw) == row['bytes'] and sha(raw) == row['sha256']
    assert git('rev-parse', ':' + row['path']).decode().strip() == row['git_blob']
native_uf = json.loads((UF / 'f-candidate-recovery.json').read_text())['combined_native_files']
for row in native_uf:
    raw = (WT / row['path']).read_bytes()
    assert len(raw) == row['bytes'] and sha(raw) == row['sha256']
    assert git('rev-parse', ':' + row['path']).decode().strip() == row['git_blob']
protected = json.loads((ROOT / B / 'C02-S2-K2-U1-R1-work-order/source-readonly-pins.json').read_text())['original_protected']
replacement = {r['path']: r for r in rows}
changed = []
for row in protected:
    expected = replacement.get(row['path'], row)
    assert git('rev-parse', ':' + row['path']).decode().strip() == expected['git_blob']
    if expected['git_blob'] != row['git_blob']:
        changed.append({'path': row['path'], 'original_blob': row['git_blob'], 'released_K3_blob': expected['git_blob']})
assert len(changed) == 1
assert set(git('diff', '--cached', '--name-only').decode().splitlines()) == {r['path'] for r in rows + native_uf}
tree = git('write-tree').decode().strip()
assert git('rev-parse', 'HEAD').decode().strip() == SEED
dump('k3-native-recovery.json', {'schema': 'vs-conditional-exact-k3-candidate-recovery/v1', 'at': dt.datetime.now(dt.timezone.utc).isoformat(), 'release_sha256': sha(release_raw), 'prerequisite_U2_F_full_recovered_and_old_seed_protected': True, 'pre_recovery_index_tree': OLD_TREE, 'candidate_index_tree': tree, 'tree_is_commit': False, 'HEAD': SEED, 'root_HEAD': BASE, 'K3_task': decision['cloud_task'], 'K3_native_tree': decision['native_tree'], 'K3_exact_blobs': rows, 'U2_F_native70_unchanged': True, 'original_protected94_unchanged_count': 93, 'explicit_authorized_protected_replacement': changed, 'K2_helper_fixture_unchanged': True, 'source_classification': {'K2': 'UNACCEPTED_CANDIDATE', 'K3': 'ACCEPT_NARROW_PENDING_EXACT_INTEGRATION'}, 'local_product_authorship': False, 'controller_tests': 0, 'Cloud_submit': False, 'ref_advanced': False, 'shared_context': fresh})
print(json.dumps({'candidate_index_tree': tree, 'HEAD': SEED, 'K3_native_exact': 2, 'U2_F_native70_unchanged': True, 'protected93_unchanged_plus1_released_K3': True, 'Cloud': 0, 'tests': 0}))
