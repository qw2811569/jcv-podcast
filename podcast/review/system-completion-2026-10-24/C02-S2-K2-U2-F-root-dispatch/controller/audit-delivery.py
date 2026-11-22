"""Read-only native/source/raw audit; writes controller metadata only, executes no product."""
from pathlib import Path
from collections import Counter
import datetime as dt
import hashlib
import json
import re
import subprocess

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')
OUT = Path(__file__).resolve().parent
B = Path('podcast/review/system-completion-2026-10-24')
SEED = 'e18c6d7a6d9860aaa44c66adee1364d325fa56fe'
TREE = '94a8cac4534139acbfadb577b2f1b73ee57117a0'
BASE = '84ee22d780edcc1f1f0a15dc93d5d7c6d4645458'
PRODUCT = {'U2': 'podcast/tools/lib/calendar-source-binding.test.mjs', 'F': 'podcast/tools/calendar-source-binding-fence.integration.test.mjs'}


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def blob(raw):
    return hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()


def read(path):
    return json.loads(path.read_text())


def git(*args, cwd=WT):
    return subprocess.check_output(['git', *args], cwd=cwd)


def pin(path):
    data = path.read_bytes()
    return {'path': str(path), 'bytes': len(data), 'sha256': sha(data)}


def dump(name, value):
    p = OUT / name
    assert not p.exists(), 'Preserve existing review; never silently replace'
    p.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


assert git('rev-parse', 'HEAD').decode().strip() == SEED
assert git('write-tree').decode().strip() == TREE
assert git('rev-parse', 'HEAD', cwd=ROOT).decode().strip() == BASE
assert git('diff', '--name-only') == b''
recovery = {o: read(OUT / (o.lower() + '-candidate-recovery.json')) for o in PRODUCT}
combined = {p['path']: p for p in recovery['F']['combined_native_files']}
assert len(combined) == 70
for rel, row in combined.items():
    data = (WT / rel).read_bytes()
    assert len(data) == row['bytes'] and sha(data) == row['sha256']
    assert blob(data) == row['git_blob'] == git('rev-parse', ':' + rel).decode().strip()
    prefix = str(B / f'C02-S2-K2-{row["owner"]}-source') + '/'
    if rel.startswith(prefix):
        assert (OUT / 'native-author-originals' / row['owner'] / rel[len(prefix):]).read_bytes() == data
assert set(git('diff', '--name-only', SEED).decode().splitlines()) == set(combined)
required = read(OUT / 'prompt-referenced-seed-files.json')['required_seed_files']
for row in required:
    expected = combined.get(row['path'], row)
    data = (WT / row['path']).read_bytes()
    assert len(data) == expected['bytes'] and sha(data) == expected['sha256']
protected = read(ROOT / B / 'C02-S2-K2-U1-R1-work-order/source-readonly-pins.json')['original_protected']
assert len(protected) == 94
for row in protected:
    assert git('rev-parse', ':' + row['path']).decode().strip() == row['git_blob']
untracked_observed = []
for rel, row in read(OUT / 'preexisting-untracked-pins.json').items():
    path = WT / rel
    data = path.read_bytes()
    running, length, prefix_length = hashlib.sha256(), 0, None
    for line in data.splitlines(keepends=True):
        running.update(line)
        length += len(line)
        if running.hexdigest() == row['sha256']:
            prefix_length = length
            break
    assert prefix_length is not None and str(path.stat().st_ino) == row['inode']
    untracked_observed.append({'path': rel, 'original_sha256': row['sha256'], 'original_exact_prefix_bytes': prefix_length, 'original_inode_retained': True, 'actual_bytes': len(data), 'actual_sha256': sha(data), 'appended_bytes': len(data) - prefix_length, 'boundary': 'Original bytes/inode preserved; current untracked log has appended bytes observed during native collection. No content rewrite/stage/revert by controller; append producer is not inferred.'})
original_unit = git('show', SEED + ':' + PRODUCT['U2'])
assert len(original_unit) == 12820 and (WT / PRODUCT['U2']).read_bytes()[:12820] == original_unit
partition = read(WT / B / 'C02-S2-K2-U2-F-test-work-orders/case-partition.json')
closure = read(WT / B / 'C02-S2-K2-U2-F-readiness/selected-closure-pins.json')


def tap_readback(owner):
    d = WT / B / f'C02-S2-K2-{owner}-source'
    lines = (d / 'selected.stdout').read_text().splitlines()
    results, starts = [], {}
    for i, line in enumerate(lines, 1):
        m = re.match(r'^    # Subtest: (.+)$', line)
        if m:
            starts[m[1]] = i
        m = re.match(r'^    (not )?ok \d+ - (.+)$', line)
        if m:
            results.append({'finiteID': m[2], 'status': 'FAIL' if m[1] else 'PASS', 'raw_subtest_line': starts.get(m[2]), 'raw_result_line': i})
    ids = partition['owners'][owner]['finiteIDs']
    assert len(results) == len(ids) and {r['finiteID'] for r in results} == set(ids)
    assert len(set(r['finiteID'] for r in results)) == len(ids)
    footer = {}
    for line in lines:
        m = re.match(r'^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$', line)
        if m:
            footer[m[1]] = int(m[2])
    return {'stdout': pin(d / 'selected.stdout'), 'stderr': pin(d / 'selected.stderr'), 'exit_code': int((d / 'selected.exit').read_text()), 'finite_counts': dict(Counter(r['status'] for r in results)), 'footer_including_parents': footer, 'finite_results': results}


def view_audit(owner):
    d = WT / B / f'C02-S2-K2-{owner}-source'
    suffix = '-manifest' if owner == 'U2' else ''
    names = [f'{part}-{phase}{suffix}.json' for part, phase in [('source', 'before'), ('source', 'after'), ('view', 'before'), ('view', 'after'), ('historical-u1', 'before'), ('historical-u1', 'after')]]
    docs = [read(d / n) for n in names]
    maps = [{r['path']: r for r in doc['files']} for doc in docs]
    sb, sa, vb, va, hb, ha = maps
    selected_paths = closure['owner_dispatch_contracts'][owner]['proof_view_required_regular_copy_paths']
    expected = {r if isinstance(r, str) else r['path'] for r in selected_paths}
    assert len(expected) == 19 and set(sb) == set(sa) == set(vb) == set(va) == expected
    assert sb == sa and vb == va
    for rel in expected:
        content = lambda r: (r['bytes'], r['sha256'])
        data = (WT / rel).read_bytes()
        assert content(sb[rel]) == content(vb[rel]) == (len(data), sha(data))
        assert str(sb[rel]['nlink']) == str(vb[rel]['nlink']) == '1'
        assert (str(sb[rel]['device']), str(sb[rel]['inode'])) != (str(vb[rel]['device']), str(vb[rel]['inode']))
    assert len(hb) == 47 and hb == ha
    for rel, row in hb.items():
        data = git('show', SEED + ':' + rel)
        assert (len(data), sha(data)) == (row['bytes'], row['sha256'])
    return {'manifest_refs': [pin(d / n) for n in names], 'selected_paths': 19, 'source_before_after_exact': True, 'view_before_after_exact': True, 'source_view_delivered_bytes_sha_exact': True, 'all_leaf_nlink1_and_different_source_view_inode': True, 'explicit_regular_field_on_all_view_leaves': all(r.get('regular') is True for r in vb.values()), 'historical47_sha_inode_before_after_exact': True, 'historical47_content_matches_frozen_seed': True, 'boundary': 'Static author-manifest readback; no controller product execution and no independent Cloud filesystem lstat/ancestor witness.'}


def finding(owner, tag, lines, text):
    raw_lines = (WT / PRODUCT[owner]).read_bytes().splitlines(keepends=True)
    return {'id': tag, 'owner': owner, 'source_path': PRODUCT[owner], 'lines': lines, 'line_sha256': {str(n): sha(raw_lines[n - 1]) for n in lines}, 'observation': text}


findings = [
    finding('U2', 'U2-RAW-4FAIL', [83, 101, 102, 103], 'Actual raw failures: API-triples compares normalized annual_view with raw annual JSON; AUX-receipt-census adds forbidden binding.retrieval_ref and sees SCHEMA_INVALID instead of RECEIPT_INVALID; AUX-audit-record leaves transitive linkage stale and sees LINKAGE_INVALID instead of EXTRACTION_INVALID; AUX-raw-text leaves receipt linkage stale and sees RECEIPT_INVALID instead of SOURCE_ADMISSION_INVALID. These do not establish the intended product guard result.'),
    finding('U2', 'U2-PQ-SURFACES', [90], 'Ten original P/Q missing/drift IDs exercise read/refresh/leaf but omit the required sameintent check.'),
    finding('U2', 'U2-DEEPFREEZE', [84], 'API-deepfreeze recursively visits the original read handle only; it records read+refresh+leaf without executing freeze traversal for refresh/leaf handles.'),
    finding('U2', 'U2-DEFAULT-RANGE', [83], 'API-triples creates refresh(null) but only asserts the explicit leaf range; original default null-range full-B requirement remains unproven. API-refresh-leaf-data uses the explicit range throughout.'),
    finding('U2', 'U2-RECEIPT-SUBSTANCE', [77, 78, 79, 81], 'Delivered case-runtime has only 33 successful rows under a different top-level schema; source mapping keys differ, assertion_lines empty and raw_location null. Baseline/input/artifact/mutation refs are empty. Returned invocation args stay empty; some timings are synthesized defaults. canonical_delta assertion_passed is unconditional without expected-zero comparison. Common before/after pins span multiple API calls instead of per-entry post-injection/pre-API captures. Four failed cases throw before emit and have no actual-error case receipt; preserve their true raw failures.'),
    finding('F', 'F-AGGREGATE-EMPTY', [9, 10, 20], 'All 39 aggregate rows have invocations=[], null baseline prepare return, empty input/artifact/mutation/reseal refs, and no per-call receipt link. Twenty aggregate source locations point to line1. The separate local case files carry actual runtime/pins/errors for many cases, but do not fill this shared contract; do not discard that narrow progress.'),
    finding('F', 'F-BEFORE-TIMING', [20, 29, 31, 32], 'runRecorded captures before prior to body injection, then after after the entire body. Some bodies independently assert true post-injection snapshots; their local receipt does not carry that inner snapshot as required per-entry before. Injection deltas cannot stand in for zero canonical delta around the API.'),
    finding('F', 'F-PART-PIN-SURFACES', [32], 'PART-delete-PIN covers optional readPin and prepare with default write:false; original sameintent write:true is missing.'),
    finding('F', 'F-ROOT-SURFACES', [43], 'TYPED-root executes only readPin; original prepare/read/refresh/leaf/readPin contract is incomplete. Its recorded before/after are captured after the API.'),
    finding('F', 'F-BUSY-ORDER', [40], 'BUSY-then-drift-retry injects raw drift before the first BUSY call, whereas the original sequence requires BUSY and foreign-lock inode/bytes check first, then raw drift and retry. Existing lock preservation and actual REF_DRIFT retry assertions are retained.'),
    finding('F', 'F-R5-ACTUAL-ERROR', [53, 54, 55], 'Original R5 source assertions remain: LOCK_INVALID with exact filesystem cause; sentinel EIO cause identity; owned missing ENOENT. Local receipts omit actual errors for LOCK-parent-regularfile and MISSING-owned-cause, while LOCK-metadata-writefail serializes the EIO sentinel rather than the actual wrapped LOCK_INVALID error/cause.'),
]
owners = {}
for owner in PRODUCT:
    d = WT / B / f'C02-S2-K2-{owner}-source'
    tap = tap_readback(owner)
    full = pin(OUT / (owner.lower() + '-native-full.diff'))
    assert full['bytes'] == recovery[owner]['native_full_diff']['bytes'] and full['sha256'] == recovery[owner]['native_full_diff']['sha256']
    owners[owner] = {'task': recovery[owner]['task'], 'native_full': full, 'native_file_count': len(recovery[owner]['actual_files']), 'author_evidence_count': len(recovery[owner]['actual_files']) - 1, 'delivered_source': pin(WT / PRODUCT[owner]), 'source_blob': blob((WT / PRODUCT[owner]).read_bytes()), 'raw': tap, 'view': view_audit(owner), 'source_accepted': False, 'controller_product_execution': False}
u2 = read(WT / B / 'C02-S2-K2-U2-source/case-runtime.json')
f = read(WT / B / 'C02-S2-K2-F-source/case-receipts.json')
owners['U2']['verdict'] = 'REJECT_RED_AND_INCOMPLETE_ORIGINAL_CONTRACT'
owners['U2']['author_declared_execution'] = read(WT / B / 'C02-S2-K2-U2-source/red-partial-summary.json')
owners['U2']['receipt'] = {'declared_schema': u2['schema'], 'actual_rows': len(u2['cases']), 'failed_case_receipts_missing': ['API-triples', 'AUX-receipt-census', 'AUX-audit-record', 'AUX-raw-text'], 'raw_location_null_count': sum(c['raw_location'] is None for c in u2['cases'])}
owners['F']['verdict'] = 'PASS_SELECTED_39_RAW_REJECT_INCOMPLETE_ORIGINAL_CONTRACT'
owners['F']['author_declared_execution'] = f['execution']
owners['F']['receipt'] = {'declared_schema': f['schema'], 'actual_rows': len(f['cases']), 'empty_invocation_count': sum(not c['invocations'] for c in f['cases']), 'line1_location_count': sum(c['source']['API_call_line'] == 1 for c in f['cases']), 'declared_seed': f['seed'], 'declared_source_tree': f['source_tree'], 'lineage_matches_actual_dispatch_seed': f['seed'] == SEED, 'local_case_files': len(list((WT / B / 'C02-S2-K2-F-source/cases').glob('*.json'))), 'boundary': 'Top-level closed shape is present; empty arrays can satisfy JSON shape but do not satisfy original runtime invariants. The declared seed/tree are stale U1R1 predecessor references, separate from actual e18c dispatch and delivered source pins.'}
gate = {'schema': 'k2-uf-controller-native-delivery-proof-gate/v1', 'at': dt.datetime.now(dt.timezone.utc).isoformat(), 'scope': 'Static readback of unique native full diffs, author source/raw/evidence; no controller suite/probe', 'seed': SEED, 'candidate_index_tree': TREE, 'tree_is_commit': False, 'root_HEAD': BASE, 'owners': owners, 'findings': findings, 'protection': {'required_seed_paths_verified_with_only_two_owned_test_overlays': len(required), 'native_files_verified_against_index_physical_sha_and_native_blob': len(combined), 'author_originals_preserved_exact': 68, 'protected_blobs_exact': len(protected), 'U1_unit_prefix_bytes': 12820, 'U1_unit_prefix_sha256': sha(original_unit), 'HEAD_advanced': False, 'other_source_delta': 0, 'untracked_observed': untracked_observed}, 'partition': {'U1': 16, 'U2': 37, 'F': 39, 'union_unique': 92, 'accepted_unique_count_claimed': None, 'boundary': 'Do not sum parent footer counts or layered runs as unique acceptance. U1 remains INCOMPLETE and its one targeted repair budget is unchanged.'}, 'next_action': 'Preserve RED and incomplete receipts; no correction/retry/helper edit. Any later seed is candidate input only under separately named Root release.', 'controller_tests': 0, 'new_Cloud_tasks_during_audit': 0, 'source_accepted': False}
dump('delivery-proof-gate.json', gate)
print(json.dumps({'gate': pin(OUT / 'delivery-proof-gate.json'), 'owners': {o: {'verdict': v['verdict'], 'finite_counts': v['raw']['finite_counts'], 'proof_view_exact19': v['view']['source_view_delivered_bytes_sha_exact']} for o, v in owners.items()}, 'candidate_tree': TREE}, ensure_ascii=False))
