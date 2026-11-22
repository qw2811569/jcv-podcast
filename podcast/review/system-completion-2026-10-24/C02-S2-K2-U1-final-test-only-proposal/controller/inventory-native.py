"""Decode the already collected native text into review artifacts; never apply."""
from pathlib import Path
import datetime as dt
import hashlib
import json
import re
import subprocess

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
WT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-normal-k2-20261024')
OUT = Path(__file__).resolve().parent
B = Path('podcast/review/system-completion-2026-10-24')
VS = ROOT / B / 'C02-S2-VS-candidate-dispatch/controller'
UNIT = 'podcast/tools/lib/calendar-source-binding.test.mjs'
PREFIX = str(B / 'C02-S2-K2-U1-final-test-only-source') + '/'
SEED = '8f2a63807e4db6923177219adc2076829678c5a0'
INDEX = 'd586fca55c054db61c0e23c8b819dc100d4788e4'


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def blob(raw):
    return hashlib.sha1(b'blob ' + str(len(raw)).encode() + b'\0' + raw).hexdigest()


def read(p):
    return json.loads(p.read_text())


def git(*args):
    return subprocess.check_output(['git', *args], cwd=WT)


def decode(original, section):
    src = original.splitlines(keepends=True)
    patch = section.splitlines(keepends=True)
    result, pos, active = [], 0, False
    for i, line in enumerate(patch):
        m = re.match(rb'^@@ -(\d+)(?:,\d+)? \+\d+(?:,\d+)? @@', line)
        if m:
            start = max(int(m[1]) - 1, 0)
            assert start >= pos
            result.extend(src[pos:start]); pos, active = start, True
        elif active and line[:1] in (b' ', b'-', b'+'):
            value = line[1:]
            if i + 1 < len(patch) and patch[i + 1].startswith(b'\\ No newline'):
                assert value.endswith(b'\n')
                value = value[:-1]
            if line.startswith(b' '):
                assert src[pos] == value
                result.append(value); pos += 1
            elif line.startswith(b'-'):
                assert src[pos] == value
                pos += 1
            else:
                result.append(value)
    result.extend(src[pos:])
    return b''.join(result)


assert not (OUT / 'native-inventory.json').exists(), 'Preserve original readback'
dispatch = read(OUT / 'dispatch.json')
full = dispatch['native_full_diff']
raw = (OUT / 'native-full.diff').read_bytes()
assert full['exit'] == 0 and (len(raw), sha(raw)) == (full['bytes'], full['sha256'])
stats = git('apply', '--numstat', '-z', str(OUT / 'native-full.diff'))
paths = [r.split(b'\t', 2)[2].decode() for r in stats.split(b'\0') if r]
sections = re.split(rb'(?m)^diff --git ', raw)[1:]
assert len(paths) == len(sections) and len(paths) == len(set(paths))
rows, errors, decoded = [], [], {}
for path, section in zip(paths, sections):
    entry = {'path': path, 'authorized_path': path == UNIT or path.startswith(PREFIX)}
    rows.append(entry)
    if path.startswith('/') or any(p in ('..', '.git') for p in path.split('/')) or not entry['authorized_path']:
        errors.append({'path': path, 'reason': 'Outside safe sole-unit/evidence scope'})
        continue
    index = re.search(rb'(?m)^index ([0-9a-f]+)\.\.([0-9a-f]+)', section)
    if not index or len(index[2]) != 40 or index[2] == b'0' * 40:
        errors.append({'path': path, 'reason': 'Missing full native new blob or deletion'})
        continue
    entry.update({'native_old_blob': index[1].decode(), 'native_new_blob': index[2].decode()})
    if b'GIT binary patch' in section or b'Binary files ' in section:
        errors.append({'path': path, 'reason': 'Binary bytes not reconstructed by this text-only audit; full preserved'})
        continue
    original = b'' if index[1] == b'0' * len(index[1]) else git('show', SEED + ':' + path)
    actual = decode(original, section)
    assert blob(actual) == index[2].decode(), path
    entry.update({'bytes': len(actual), 'sha256': sha(actual), 'native_blob_verified': True})
    decoded[path] = actual
    target = OUT / ('native-unit-candidate.txt' if path == UNIT else 'native-author-originals/' + path[len(PREFIX):])
    assert not target.exists()
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(actual)
    entry['readonly_review_copy'] = str(target)
original_unit = git('show', SEED + ':' + UNIT)
unit = decoded.get(UNIT)
unit_boundary = {'source_unit_in_native_diff': unit is not None}
if unit is not None:
    suffix = original_unit[12820:]
    exact = unit.endswith(suffix)
    unit_boundary.update({'source_bytes': len(unit), 'source_sha256': sha(unit), 'protected_suffix_bytes': len(suffix), 'protected_suffix_sha256': sha(suffix), 'protected_suffix_exact': exact, 'new_prefix_bytes': len(unit) - len(suffix) if exact else None, 'new_prefix_sha256': sha(unit[:-len(suffix)]) if exact else None})
    if not exact:
        errors.append({'path': UNIT, 'reason': 'Protected U2 suffix changed or no longer final suffix'})
ids = [c['finiteID'] for c in read(ROOT / B / 'C02-S2-K2-U1-work-order/case-map.json')['cases']]
raw_readbacks = []
for path, data in decoded.items():
    if path.startswith(PREFIX) and path.endswith(('.stdout', '.stderr')):
        lines = data.decode(errors='replace').splitlines()
        footer, locations = {}, {}
        for i, line in enumerate(lines, 1):
            m = re.match(r'^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$', line)
            if m:
                footer[m[1]] = int(m[2]); locations[m[1]] = i
        results = [{'line': i, 'status': 'FAIL' if m[1] else 'PASS', 'name': m[2]} for i, line in enumerate(lines, 1) if (m := re.match(r'^\s*(not )?ok \d+ - (.+)$', line))]
        finite = {id: [r for r in results if re.match(re.escape(id) + r'(?:\b|[- ])', r['name'])] for id in ids}
        legacy = [r for r in results if r['name'].startswith(('C02-S2-K2-normal ', 'C02-S2-K2 caller ')) or 'SYNC_TIME' in r['name'].upper()]
        raw_readbacks.append({'path': path, 'bytes': len(data), 'sha256': sha(data), 'footer': footer, 'footer_lines': locations, 'finite16_raw_matches': finite, 'legacy_raw_matches': legacy, 'all_raw_failures': [r for r in results if r['status'] == 'FAIL']})
receipt_readbacks = []
for path, data in decoded.items():
    if path.startswith(PREFIX) and Path(path).name in ['README.md', 'execution.json', 'case-receipts.json', 'legacy-receipts.json', 'delivery-manifest.json']:
        row = {'path': path, 'bytes': len(data), 'sha256': sha(data)}
        if path.endswith('.json'):
            value = json.loads(data)
            row['top_keys'] = list(value) if isinstance(value, dict) else None
            cases = value.get('cases') if isinstance(value, dict) else None
            if isinstance(cases, list):
                row['cases_count'] = len(cases); row['case_IDs'] = [c.get('finiteID') for c in cases]; row['case_status_counts'] = {s: sum(c.get('status') == s for c in cases) for s in {c.get('status') for c in cases}}
        receipt_readbacks.append(row)
assert git('rev-parse', 'HEAD').decode().strip() == SEED
index_unchanged = subprocess.run(['git', 'diff', '--cached', '--quiet', INDEX], cwd=WT).returncode == 0
assert index_unchanged and git('diff', '--name-only') == b''
assert (WT / UNIT).read_bytes() == original_unit
for row in read(VS / 'candidate-recovery-ledger.json')['combined_native_files']:
    d = (WT / row['path']).read_bytes()
    assert (len(d), sha(d)) == (row['bytes'], row['sha256']) and git('rev-parse', ':' + row['path']).decode().strip() == row['git_blob']
result = {'schema': 'u1-extra-readonly-native-inventory/v1', 'at': dt.datetime.now(dt.timezone.utc).isoformat(), 'task': dispatch['task_id'], 'source_seed': SEED, 'native_full': full, 'native_files': rows, 'native_file_count': len(rows), 'scope_or_unverified_byte_negatives': errors, 'unit_boundary': unit_boundary, 'raw_readbacks': raw_readbacks, 'receipt_readbacks': receipt_readbacks, 'Root_VS87_physical_index_exact': True, 'controller_index_unchanged': INDEX, 'controller_unit_still_original_seed': True, 'product_or_index_apply': False, 'controller_tests': 0, 'new_Cloud': 0, 'source_accepted': False, 'boundary': 'Only native original byte readback/counts; assertion completeness requires Root/original Pi review. No fill of missing before/error/clock/runtime evidence.'}
(OUT / 'native-inventory.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({'native_file_count': len(rows), 'unit_boundary': unit_boundary, 'negatives': errors, 'raw_footers': [{'path': r['path'], 'footer': r['footer'], 'finite_IDs_found': sum(bool(v) for v in r['finite16_raw_matches'].values()), 'legacy_matches': len(r['legacy_raw_matches'])} for r in raw_readbacks], 'inventory_bytes': (OUT / 'native-inventory.json').stat().st_size, 'inventory_sha256': sha((OUT / 'native-inventory.json').read_bytes()), 'product_apply': False}), flush=True)
