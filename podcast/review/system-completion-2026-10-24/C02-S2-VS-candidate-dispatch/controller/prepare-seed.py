"""One same-worktree V/S candidate seed; exact native inputs and named metadata only."""
from pathlib import Path
from collections import deque
import datetime as dt
import hashlib
import json
import re
import shutil
import stat
import subprocess
import sys

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')
B = Path('podcast/review/system-completion-2026-10-24')
REL = B / 'C02-S2-VS-candidate-dispatch'
PKG = ROOT / REL
OUT = Path(__file__).resolve().parent
UF = ROOT / B / 'C02-S2-K2-U2-F-root-dispatch/controller'
OLD = 'e18c6d7a6d9860aaa44c66adee1364d325fa56fe'
TREE = '4424e33a3c2a56bd37b747f065c9ab66f56dc8a7'
BASE = '84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
BRANCH = 'p3/calendar-normal-k2-20261024'
RELEASE_SHA = '1424eb2a03ce273560781db17d7c7f6d744cd0b90d06777ef6de783b0e808893'


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def blob(raw):
    return hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def read(path):
    return json.loads(path.read_text())


def dump(name, value):
    p = OUT / name
    assert not p.exists(), 'Preserve sealed receipt; no automatic second seed'
    p.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def git(*args, cwd=WT):
    return subprocess.check_output(['git', *args], cwd=cwd)


def capture(name, argv, data=None, success=(0,)):
    start = now()
    p = subprocess.run(argv, cwd=WT, input=data, capture_output=True, timeout=60)
    for suffix, raw in [('stdout', p.stdout), ('stderr', p.stderr)]:
        q = OUT / (name + '.' + suffix)
        assert not q.exists()
        q.write_bytes(raw)
    dump(name + '.json', {'started_at': start, 'finished_at': now(), 'argv': argv, 'cwd': str(WT), 'exit': p.returncode, 'stdin_sha256': sha(data) if data else None, 'stdout_sha256': sha(p.stdout), 'stderr_sha256': sha(p.stderr)})
    assert p.returncode in success, (name, p.returncode, p.stderr.decode(errors='replace'))
    return p.stdout


def current_bytes(rel):
    return git('show', ':' + rel)


def build_plan():
    assert git('rev-parse', 'HEAD').decode().strip() == OLD
    assert git('write-tree').decode().strip() == TREE
    assert git('rev-parse', 'HEAD', cwd=ROOT).decode().strip() == BASE
    assert sha((PKG / 'root-seed-release.json').read_bytes()) == RELEASE_SHA
    common = read(PKG / 'common-input-pins.json')
    recovery = read(OUT / 'k3-native-recovery.json')
    uf = read(UF / 'f-candidate-recovery.json')['combined_native_files']
    k3 = recovery['K3_exact_blobs']
    native = {r['path']: r for r in uf + k3}
    rows = {}

    def add(rel, raw, role, copy_from=None):
        assert not Path(rel).is_absolute() and '..' not in Path(rel).parts
        entry = {'path': rel, 'bytes': len(raw), 'sha256': sha(raw), 'git_blob': blob(raw), 'role': role}
        if copy_from:
            entry['copy_from_root'] = str(copy_from.relative_to(ROOT))
        if rel in rows:
            assert (rows[rel]['bytes'], rows[rel]['sha256']) == (entry['bytes'], entry['sha256']), rel
        else:
            rows[rel] = entry

    for row in read(UF / 'prompt-referenced-seed-files.json')['required_seed_files']:
        expected = native.get(row['path'], row)
        raw = current_bytes(row['path'])
        assert (len(raw), sha(raw)) == (expected['bytes'], expected['sha256'])
        add(row['path'], raw, 'Preserved original frozen input; only named native overlays')
    for row in native.values():
        raw = current_bytes(row['path'])
        assert (len(raw), sha(raw), blob(raw)) == (row['bytes'], row['sha256'], row['git_blob'])
        add(row['path'], raw, 'Exact native U2/F or Root-released K3 candidate; not full acceptance')
    amendments = {r['path']: r['after_exact_native'] for r in read(PKG / 'candidate-input-amendment.json')['replacements']}
    for group in ['accepted_scope_pins', 'reference_pins', 'K2_readonly_candidate_inputs', 'K3_readonly_candidate_inputs']:
        for original in common[group]:
            row = amendments.get(original['path'], original)
            rel = row['path']
            if group == 'reference_pins':
                src = ROOT / rel
                raw = src.read_bytes()
                assert (len(raw), sha(raw)) == (row['bytes'], row['sha256'])
                add(rel, raw, group, src)
            else:
                raw = current_bytes(rel)
                assert (len(raw), sha(raw)) == (row['bytes'], row['sha256'])
                add(rel, raw, group)
    # All manifest-named prehistory inputs are small, immutable LOCAL_SYNTHETIC
    # authority, copied by exact path rather than a directory add/full checkout.
    hist = B / 'C02-S2-V-prehistory-local-proof'
    for row in read(ROOT / hist / 'manifest.json')['entries']:
        rel = str(hist / row['path'])
        src = ROOT / rel
        raw = src.read_bytes()
        assert (len(raw), sha(raw)) == (row['bytes'], row['sha256'])
        add(rel, raw, 'Original V prehistory manifest-named readonly input', src)
    # Seal original V/S explicitly pinned references without using the stale
    # original K2R3 source pin as a replacement for the current K2 source.
    for doc, key in [('C02-S2-V-work-order/references.json', 'reference_pins'), ('C02-S2-S-split-work-orders/pins.json', 'references')]:
        for row in read(ROOT / B / doc)[key]:
            rel, src = row['path'], ROOT / row['path']
            raw = src.read_bytes()
            assert (len(raw), sha(raw)) == (row['bytes'], row['sha256'])
            add(rel, raw, 'Original owner work-order pinned readonly reference', src)
    for src in sorted(PKG.iterdir()):
        if src.is_file():
            add(str(src.relative_to(ROOT)), src.read_bytes(), 'Root-reviewed final overlay/amendment/complete author prompt', src)
    for rel in [str(REL / 'controller/author-brief-provenance.json'), str(REL / 'controller/k3-native-recovery.json'), str(B / 'C02-S2-K2-U2-F-root-dispatch/controller/delivery-proof-gate.json'), str(B / 'C02-S2-K2-U2-F-root-dispatch/controller/u2-candidate-recovery.json'), str(B / 'C02-S2-K2-U2-F-root-dispatch/controller/f-candidate-recovery.json')]:
        src = ROOT / rel
        add(rel, src.read_bytes(), 'Exact candidate source/raw provenance and negative proof readback', src)
    for rel in ['AGENTS.md', 'INDEX.md', 'podcast/INDEX.md', 'package.json', 'package-lock.json']:
        add(rel, current_bytes(rel), 'Frozen base entry/dependency manifest; no installed dependency copy')
    # Read-only literal import catalog. This preserves existing transitive base
    # sources; it does not execute/resolve modules or claim dynamic runtime proof.
    pattern = re.compile(r'''\b(?:from\s*|import\s*\(|require\s*\()\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]''')
    roots = [p for pack in common['packs'].values() for kind in ['sources', 'tests'] for p in pack[kind]]
    roots += [r['path'] for r in common['K2_readonly_candidate_inputs'] if r['path'].endswith('.mjs')] + [r['path'] for r in k3]
    queue, visited, externals = deque(roots), set(), set()
    while queue:
        rel = queue.popleft()
        if rel in visited or not rel.endswith(('.mjs', '.js', '.cjs')):
            continue
        visited.add(rel)
        raw = current_bytes(rel)
        add(rel, raw, 'Frozen literal import source catalog; dynamic/actual author closure still checked')
        parent = Path(rel).parent
        for m in pattern.finditer(raw.decode(errors='replace')):
            spec = m[1] or m[2]
            if spec.startswith('.') and not any(c in spec for c in ['\\', '$', '`']):
                normalized = (WT / parent / spec).resolve()
                if normalized.is_relative_to(WT):
                    target = str(normalized.relative_to(WT))
                    p = subprocess.run(['git', 'cat-file', '-e', ':' + target], cwd=WT, capture_output=True)
                    if p.returncode == 0:
                        queue.append(target)
            elif not spec.startswith('node:'):
                externals.add(spec)
    new_files = []
    for rel, row in sorted(rows.items()):
        exists = subprocess.run(['git', 'cat-file', '-e', ':' + rel], cwd=WT, capture_output=True).returncode == 0
        if exists:
            assert current_bytes(rel) == (ROOT / row['copy_from_root']).read_bytes() if row.get('copy_from_root') else True
            assert (len(current_bytes(rel)), sha(current_bytes(rel))) == (row['bytes'], row['sha256'])
        else:
            assert row.get('copy_from_root') and rel.startswith(str(B) + '/')
            assert row['bytes'] < 200000, 'Only specifically named small new reference/metadata inputs'
            new_files.append(row)
    plan = {'schema': 'vs-one-candidate-seed-input-plan/v1', 'at': now(), 'root_seed_release_sha256': RELEASE_SHA, 'starting_HEAD': OLD, 'starting_index_tree': TREE, 'root_HEAD': BASE, 'required': list(sorted(rows.values(), key=lambda r: r['path'])), 'required_count': len(rows), 'new_files_from_root': new_files, 'native_candidate_files': list(native.values()), 'literal_import_source_count': len(visited), 'literal_scan_non_node_specifiers_unresolved_not_a_runtime_claim': sorted(externals), 'all_17_prod_12_tests_disjoint': common['scope_counts'], 'Cloud_submit': False, 'tests': 0}
    dump('seed-input-plan.json', plan)
    print(json.dumps({'required_count': len(rows), 'new_named_files': len(new_files), 'new_named_bytes': sum(r['bytes'] for r in new_files), 'native_candidate_files': len(native), 'literal_import_source_catalog': len(visited), 'Cloud': 0, 'tests': 0}))


def seal():
    assert not (OUT / 'seed-receipt.json').exists()
    plan = read(OUT / 'seed-input-plan.json')
    assert plan['root_seed_release_sha256'] == RELEASE_SHA == sha((PKG / 'root-seed-release.json').read_bytes())
    assert read(PKG / 'root-seed-release.json')['approved'] is True
    assert capture('pre-seed-head', ['git', 'rev-parse', 'HEAD']).decode().strip() == OLD
    assert git('write-tree').decode().strip() == TREE
    assert git('rev-parse', 'HEAD', cwd=ROOT).decode().strip() == BASE
    assert git('diff', '--name-only') == b''
    assert capture('pre-seed-remote', ['git', 'ls-remote', '--heads', 'origin', BRANCH]).decode().split() == [OLD, 'refs/heads/' + BRANCH]
    capture('pre-seed-dirty', ['git', 'status', '--porcelain=v2', '--untracked-files=all', '--branch'])
    capture('pre-seed-refs', ['git', 'show-ref', '--head'])
    fresh = json.loads(capture('shared-context-seed', ['python3', '/home/chenkuichen/.config/jcv-development/shared-context.py', 'check']))
    brief = read(OUT / 'author-brief-provenance.json')
    assert fresh['status'] == 'PASS' and fresh['revision'] == brief['shared_context']['revision']
    assert fresh['stateSha256'] == brief['shared_context']['stateSha256']
    assert not subprocess.run(['git', 'config', '--get', 'core.hooksPath'], cwd=WT, capture_output=True).stdout.strip()
    hooks = Path(git('rev-parse', '--git-path', 'hooks').decode().strip())
    assert not [p for p in hooks.iterdir() if p.is_file() and not p.name.endswith('.sample') and p.stat().st_mode & 0o111]
    native_paths = {r['path'] for r in plan['native_candidate_files']}
    assert len(native_paths) == 72 and set(git('diff', '--cached', '--name-only').decode().splitlines()) == native_paths
    untracked = {}
    for item in git('status', '--porcelain=v1', '-z', '--untracked-files=all').split(b'\0'):
        if item.startswith(b'?? '):
            rel = item[3:].decode()
            p = WT / rel
            untracked[rel] = {'sha256': sha(p.read_bytes()), 'inode': str(p.stat().st_ino)}
    dump('preexisting-untracked-pins.json', untracked)
    sparse = Path(git('rev-parse', '--git-path', 'info/sparse-checkout').decode().strip())
    before_patterns = sparse.read_bytes()
    (OUT / 'pre-seed-sparse.txt').write_bytes(before_patterns)
    capture('sparse-add-required', ['git', 'sparse-checkout', 'add', '--no-cone', '--stdin'], ''.join('/' + r['path'] + '\n' for r in plan['required']).encode())
    assert set(before_patterns.splitlines()).issubset(set(sparse.read_bytes().splitlines()))
    for row in plan['new_files_from_root']:
        dest, src = WT / row['path'], ROOT / row['copy_from_root']
        assert not dest.exists() and stat.S_ISREG(src.lstat().st_mode)
        raw = src.read_bytes()
        assert (len(raw), sha(raw)) == (row['bytes'], row['sha256'])
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dest)
        assert dest.read_bytes() == raw
    for row in plan['required']:
        raw = (WT / row['path']).read_bytes()
        assert (len(raw), sha(raw)) == (row['bytes'], row['sha256'])
    names = [r['path'] for r in plan['new_files_from_root']]
    ignored_raw = capture('new-input-check-ignore', ['git', 'check-ignore', '--no-index', '--stdin'], ''.join(n + '\n' for n in names).encode(), success=(0, 1))
    ignored = set(ignored_raw.decode().splitlines())
    assert ignored <= set(names)
    normal = [n for n in names if n not in ignored]
    if normal:
        capture('seed-add-normal', ['git', 'add', '--sparse', '--', *normal])
    if ignored:
        capture('seed-add-named-ignored', ['git', 'add', '--sparse', '-f', '--', *sorted(ignored)])
    assert set(git('diff', '--cached', '--name-only').decode().splitlines()) == native_paths | set(names)
    for row in plan['native_candidate_files']:
        assert git('rev-parse', ':' + row['path']).decode().strip() == row['git_blob']
    capture('seed-commit', ['git', 'commit', '-m', 'docs: freeze readonly K2 and K3 candidate inputs for four V and S owners'])
    seed = git('rev-parse', 'HEAD').decode().strip()
    assert git('rev-parse', seed + '^').decode().strip() == OLD
    assert git('diff', TREE, seed, '--', 'podcast/tools') == b''
    assert set(git('diff', '--name-only', TREE, seed).decode().splitlines()) == set(names)
    rows = []
    for row in plan['required']:
        raw = git('show', seed + ':' + row['path'])
        assert raw == (WT / row['path']).read_bytes()
        assert (len(raw), sha(raw), blob(raw)) == (row['bytes'], row['sha256'], row['git_blob'])
        rows.append({k: v for k, v in row.items() if k != 'copy_from_root'} | {'Git_and_physical_exact': True})
    common = read(PKG / 'common-input-pins.json')
    for body in read(PKG / 'legacy-body-pins.json')['immutable_functions']:
        raw = git('show', seed + ':' + body['path'])
        a, z = body['function_byte_range_half_open']; c, d = body['body_byte_range_half_open']
        assert sha(raw[a:z]) == body['function_sha256'] and sha(raw[c:d]) == body['body_sha256']
    for rel, old in untracked.items():
        p = WT / rel
        assert sha(p.read_bytes()) == old['sha256'] and str(p.stat().st_ino) == old['inode']
    protected = read(ROOT / B / 'C02-S2-K2-U1-R1-work-order/source-readonly-pins.json')['original_protected']
    k3 = {r['path']: r for r in read(OUT / 'k3-native-recovery.json')['K3_exact_blobs']}
    for row in protected:
        assert git('rev-parse', seed + ':' + row['path']).decode().strip() == k3.get(row['path'], row)['git_blob']
    capture('seed-push', ['git', 'push', 'origin', BRANCH])
    remote = capture('seed-remote', ['git', 'ls-remote', '--heads', 'origin', BRANCH]).decode().strip()
    assert remote.split() == [seed, 'refs/heads/' + BRANCH]
    assert git('rev-parse', 'HEAD', cwd=ROOT).decode().strip() == BASE
    capture('post-seed-dirty', ['git', 'status', '--porcelain=v2', '--untracked-files=all', '--branch'])
    prompts = {owner: next(r for r in rows if r['path'] == str(REL / f'{owner}-author-prompt.md')) for owner in common['packs']}
    dump('prompt-referenced-seed-files.json', {'schema': 'vs-required-frozen-seed-census/v1', 'at': now(), 'seed': seed, 'parent_seed': OLD, 'starting_exact_native_index_tree': TREE, 'root_HEAD': BASE, 'branch': BRANCH, 'required_seed_files': rows, 'required_count': len(rows), 'missing': [], 'prompts': prompts, 'native_candidate_count': 72, 'native_product_count': 4, 'native_author_evidence_count': 68, 'new_named_metadata_or_readonly_reference_count': len(names), 'source_delta_vs_exact_native_candidate': [], 'original_protected_unchanged': 93, 'explicit_K3_protected_replacement_count': 1, 'four_legacy_declarations_and_bodies_exact': True, 'remote_readback': remote, 'shared_context': fresh, 'source_classification': {'K2': 'UNACCEPTED_CANDIDATE', 'K3': 'ACCEPT_NARROW_PENDING_EXACT_INTEGRATION'}, 'source_accepted': False, 'Cloud_submitted': False, 'Root_SUBMIT_RELEASE_required': True, 'controller_tests': 0})
    dump('seed-receipt.json', {'schema': 'vs-one-unaccepted-candidate-seed/v1', 'at': now(), 'seed_commit': seed, 'parent_seed': OLD, 'root_HEAD': BASE, 'starting_native_index_tree': TREE, 'native_candidate_files': plan['native_candidate_files'], 'new_named_files': names, 'new_named_bytes': sum(r['bytes'] for r in plan['new_files_from_root']), 'ignored_new_files_added_by_exact_force_names': sorted(ignored), 'other_new_files_added_normally': len(normal), 'controller_product_authorship': False, 'source_delta_vs_native_candidate': [], 'prompts': prompts, 'common87_effective_inputs': {'accepted_scope': 29, 'references': 36, 'K2': 20, 'K3': 2, 'only_K2_observation_rows_amended': 2}, 'original_protected93_unchanged_plus1_exact_K3': True, 'four_legacy_bodies_exact': True, 'preexisting_untracked_preserved': True, 'root_seed_release_sha256': RELEASE_SHA, 'branch': BRANCH, 'remote_exact': True, 'Cloud_submitted': False, 'Root_SUBMIT_RELEASE_required': True, 'controller_tests': 0, 'source_accepted': False})
    print(json.dumps({'seed': seed, 'required_count': len(rows), 'new_named_files': len(names), 'new_named_ignored': sorted(ignored), 'prompts': prompts, 'census_sha256': sha((OUT / 'prompt-referenced-seed-files.json').read_bytes()), 'remote_exact': True, 'controller_product_delta': [], 'Cloud': 0, 'tests': 0}))


assert len(sys.argv) == 2 and sys.argv[1] in ['plan', 'seal']
build_plan() if sys.argv[1] == 'plan' else seal()
