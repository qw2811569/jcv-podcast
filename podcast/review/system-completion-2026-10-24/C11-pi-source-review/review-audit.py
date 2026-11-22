"""Read-only independent artifact audit; writes only its result in this directory."""
import hashlib
import json
import pathlib
import re
import subprocess

O = pathlib.Path(__file__).resolve().parent
C = pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-pixel-source-c11-r2-20261024')
A = pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
E = C / 'podcast/review/system-completion-2026-10-24/C11-Pixel-R2'
base = '622f12fde5efd17ece9382f143ab07502617f9fb'
sha = lambda b: hashlib.sha256(b).hexdigest()
readj = lambda p: json.loads(p.read_text())
seal = readj(E / 'source-seal.json')
result = {'source': [], 'checks': {}, 'scopePostconditions': {}, 'discrepancies': []}
for x in seal['source']:
    b = (C / x['path']).read_bytes()
    blob = hashlib.sha1(b'blob ' + str(len(b)).encode() + b'\0' + b).hexdigest()
    assert len(b) == x['bytes'] and sha(b) == x['sha256'] and blob == x['git_blob']
    result['source'].append({**x, 'computedGitBlob': blob, 'exact': True})

# Reconstruct source-only patch entirely in memory against true Git base blobs.
patch = (E / 'source-only.diff').read_bytes().splitlines(keepends=True)
headers = [i for i, line in enumerate(patch) if line.startswith(b'diff --git ')]
paths = []
for n, start in enumerate(headers):
    section = patch[start:headers[n + 1] if n + 1 < len(headers) else len(patch)]
    rel = section[0].split(b' b/')[1].strip().decode()
    paths.append(rel)
    is_new = b'--- /dev/null\n' in section
    old = [] if is_new else subprocess.check_output(['git', '-C', str(C), 'show', base + ':' + rel]).splitlines(keepends=True)
    output, position = [], 0
    i = 0
    while i < len(section):
        line = section[i]
        if not line.startswith(b'@@ '):
            i += 1
            continue
        match = re.match(rb'@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@', line)
        old_start = max(0, int(match[1]) - 1)
        output.extend(old[position:old_start]); position = old_start
        old_count = new_count = 0
        i += 1
        while i < len(section) and not section[i].startswith(b'@@ '):
            line = section[i]
            if line.startswith(b' '):
                assert old[position] == line[1:]
                output.append(line[1:]); position += 1; old_count += 1; new_count += 1
            elif line.startswith(b'-'):
                assert old[position] == line[1:]
                position += 1; old_count += 1
            elif line.startswith(b'+'):
                output.append(line[1:]); new_count += 1
            elif line.startswith(b'\\ No newline'):
                raise AssertionError('Unexpected no-newline marker')
            else:
                raise AssertionError(repr(line))
            i += 1
        assert old_count == int(match[2] or 1) and new_count == int(match[4] or 1)
    output.extend(old[position:])
    assert b''.join(output) == (C / rel).read_bytes()
assert sorted(paths) == sorted(x['path'] for x in seal['source'])
result['checks']['sourceOnlyDiffReconstructsExactFourFilesFromBase'] = True
for key in ['native_full_diff', 'source_only_diff']:
    x = seal[key]; b = (C / x['path']).read_bytes()
    assert len(b) == x['bytes'] and sha(b) == x['sha256']
    result['checks'][key] = {'bytes': len(b), 'sha256': sha(b)}
for x in seal['author_originals']:
    b = (C / x['path']).read_bytes()
    assert len(b) == x['bytes'] and sha(b) == x['sha256']
original_headers = re.findall(rb'^diff --git a/(.+?) b/', (E / 'author/raw/four-path.diff').read_bytes(), re.M)
result['checks']['authorOriginalDiffHeaders'] = [x.decode() for x in original_headers]
if len(original_headers) == 4:
    result['discrepancies'].append('Current sealed author/raw/four-path.diff actually has all four headers; contrary to request caveat. No original modified; native/source-only remain authority.')

test = (C / 'podcast/tools/check-card-source-alignment.test.mjs').read_text()
derived = test.replace("import test from 'node:test'", 'const test = Object.assign(() => {}, {skip() {}, todo() {}, only() {}})').replace('import.meta.dirname', json.dumps(str(C / 'podcast/tools')))
derived += '\nexport {makeScopeExtensionFixture,commitReceiptOracle,addScopeDir,writeStrictDeliverables,FIRST_SCOPE_ROLE,writeScopeReview}\n'
assert derived.encode() == (E / 'candidate-test-helpers.diagnostic.mjs').read_bytes()
result['checks']['diagnosticHelperExactDocumentedTransform'] = True
suite = readj(E / 'controller-direct-suite.json')
assert sha((E / 'controller-direct-suite.stdout').read_bytes()) == suite['stdout_sha256']
assert sha((E / 'controller-direct-suite.stderr').read_bytes()) == suite['stderr_sha256']
stdout = (E / 'controller-direct-suite.stdout').read_text()
assert all(s in stdout for s in ['tests 153', 'pass 153', 'fail 0', 'skipped 0'])
result['checks']['controller153ExistingNotRerun'] = True
expected = bytes.fromhex('285a8cffc83c14ff1ea046ffdcc81eff')
oracle_pairs = 0
for d in sorted(E.glob('controller-cli-*-no-external')):
    for f in d.glob('*.ffmpeg.rgba'):
        assert f.read_bytes() == expected == f.with_name(f.name.replace('.ffmpeg.rgba', '.pillow.rgba')).read_bytes()
        oracle_pairs += 1
assert oracle_pairs == 8
result['checks']['controllerExistingRawOraclePairsExact'] = oracle_pairs
audit = readj(E / 'controller-cli-postcondition-audit.json')
assert all(audit['checks'].values()) and len(audit['checks']) == 16
assert sha((E / 'controller-cli-oracles.json').read_bytes()) == audit['original_results_sha256']
result['checks']['controllerOriginalHarnessNegativeAnd16AuditPreserved'] = True

diagnostics = readj(O / 'diagnostic-results.json')
for row in diagnostics['rows']:
    if row.get('consumer') != 'scope':
        continue
    d = O / row['id']; prior = readj(d / 'receipt-before.json'); after = readj(d / 'receipt-after.json')
    checks = {
        'probeExit2': row['probe']['exit'] == 2,
        'cliExit0': row['cli']['exit'] == 0,
        'cards4to6': len(prior['cards']) == 4 and len(after['cards']) == 6,
        'historyAppendOnly': after['audit_history'][:-1] == prior['audit_history'],
        'rendererExact': after['render_fingerprint'] == prior['render_fingerprint'],
        'priorRolesRetained': all(after['card_roles'][k] == v for k,v in prior['card_roles'].items()),
        'priorSourcesExactExceptAuthorizedDeliverables': all(after['source_hashes'].get(k) == v for k,v in prior['source_hashes'].items() if k != 'deliverables.json'),
    }
    assert all(checks.values())
    result['scopePostconditions'][row['id']] = checks
before = readj(O / 'pins-before.json')
after = readj(O / 'pins-after.json')
assert before == after
for x in before:
    b = pathlib.Path(x['path']).read_bytes(); assert len(b) == x['bytes'] and sha(b) == x['sha256']
result['checks']['protectedInputsStillExact'] = len(before)
result['checks']['acceptedSourceChangesSince622f'] = subprocess.check_output(['git','-C',str(A),'diff','--name-only',base,'f709ca7c283e6e49c60012bdeb39e01574895d62','--','podcast/tools'],text=True).splitlines()
result['state'] = 'PASS_ARTIFACT_AUDIT_NOT_SOURCE_ACCEPTANCE'
(O / 'review-audit.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(result,ensure_ascii=False,indent=2))
