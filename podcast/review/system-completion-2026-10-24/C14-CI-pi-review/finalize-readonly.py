"""Seal reviewer outputs using only file reads and read-only Git commands."""
import datetime
import hashlib
import json
import re
import subprocess
from pathlib import Path

OUT = Path(__file__).parent
ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-ci-closure-r3-20261024')
REL = Path('podcast/review/system-completion-2026-10-24/C14-CI')
P1 = ROOT.parent / 'p3-c14-ci-r2-20261024' / REL
P2 = ROOT / REL / 'closure-followup'
def sha(b):
    return hashlib.sha256(b).hexdigest()
def save(name, data):
    (OUT / name).write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
def git(*args):
    return subprocess.check_output(['git', '-C', str(ROOT), *args], text=True).strip()
def snapshot(path, scope):
    raw = path.read_bytes()
    return {'path': str(path), 'bytes': len(raw), 'sha256': sha(raw), 'semanticScope': scope}

old = json.loads((OUT / 'read-receipts.json').read_text())
spec = json.loads((P2 / 'review-package/source-pins12.json').read_text())
# Same body boundary and normalization as unchanged native_trust._workflow_jobs.
w = (ROOT / '.github/workflows/podcast-ci.yml').read_text()
j = w[re.search(r'(?m)^jobs:\s*$', w).end():]
m = list(re.finditer(r'(?m)^  ([A-Za-z0-9_-]+):\s*$', j))
fastsha = sha((j[m[0].end():m[1].start()].rstrip() + '\n').encode())
assert fastsha == 'a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99'
old['M1FastNormalizedSha256'] = fastsha
old['reviewAuditCorrection'] = 'Reviewer regex corrected to actual jobs scope and initial newline; candidate untouched.'
save('read-receipts.json', old)

semantic = []
selections = {
    P1: ['full.diff', 'REPORT.md', 'native-author/REPORT.md',
         'f2-real-helper-harness.mjs', 'controller-verify/f2-real-helper/receipt.json',
         'closure-negative-harness.mjs', 'controller-verify/closure-negative.json',
         'controller-verify/closure-negative.stdout', 'full-friday-failure-diagnosis.json',
         'controller-baseline.json', 'candidate-source-seal.json'],
    P2: ['full.diff', 'REPORT.md', 'native-author/REPORT.md', 'controller-baseline.json',
         'closure-negative-harness.mjs', 'controller-verify/closure-negative.json',
         'controller-verify/closure-negative.stdout', '30-native-cases.json',
         'controller-closeout.py', 'record-native-completion.py',
         'run-isolated-async-red.py', 'review-package/source-pins12.json',
         'review-package/native-tasks.json', 'review-package/async-red-readonly-trace.json',
         'review-package/pi-entry-audit.json', 'controller-verify/friday-running.json',
         'controller-verify/controller-watchdog-adjustment.json',
         'controller-verify/resources-after-observed-async-red.json',
         'controller-verify/friday.stdout', 'controller-verify/friday.stderr'],
}
missing = []
for directory, names in selections.items():
    for name in names:
        p = directory / name
        if p.is_file():
            scope = ('failure chain, original case-name mapping and footer only; not every success diagnostic'
                     if name == 'controller-verify/friday.stdout' else 'selected original logic/rows/provenance; see report')
            semantic.append(snapshot(p, scope))
        else:
            missing.append(str(p))
for name in ['tools/testlib/research-card-integration-fixture.mjs',
             'tools/lib/forecast-role-rendered-text.mjs',
             'tools/lib/closure-witness.mjs', 'tools/lib/research-mainline-strategy.mjs']:
    p = ROOT / 'podcast' / name
    semantic.append(snapshot(p, 'narrow unchanged dependency: seed, import closure, or readiness predicate'))
semantic.append(snapshot(ROOT / 'scripts/friday-operator/native_trust.py',
                         'unchanged workflow parser, M1 normalization and CI ownership rules'))

stdout = (P2 / 'controller-verify/friday.stdout').read_text()
footer = {k: int(v) for k, v in re.findall(r'^ℹ (tests|pass|fail|cancelled|skipped|todo) (\d+)$', stdout, re.M)}
terminal = {}
for name in ['native-node-completion-before-wrapper-resume.json', 'friday.json',
             'isolated-async-attempt.json', 'isolated-async-result.json']:
    p = P2 / 'controller-verify' / name
    terminal[name] = {'exists': p.is_file()}
    if p.is_file():
        terminal[name].update(snapshot(p, 'late terminal observation; separate from footer and wrapper timeout'))
        terminal[name]['content'] = json.loads(p.read_text())
completion = terminal['native-node-completion-before-wrapper-resume.json']
if completion['exists']:
    c = completion['content']
    raw = (P2 / 'controller-verify/friday.stdout').read_bytes()
    assert len(raw) == c['rawStdoutBytes'] and sha(raw) == c['rawStdoutSha256']
    assert c['nativeState'] == 'Z' and c['kernelExitStatusRaw'] == 256 and c['decodedNativeExitCode'] == 1
    assert c['footer'] == footer
    assert c['nativePID'] == 3378163 and c['nativeStartTicks'] == 102295143
    assert not c['nodeOrChromeSignals']
isolated = terminal['isolated-async-result.json']
if isolated['exists']:
    result = isolated['content']
    for stream in ['stdout', 'stderr']:
        p = P2 / 'controller-verify' / ('isolated-async.' + stream)
        raw = p.read_bytes()
        assert len(raw) == result[stream + 'Bytes'] and sha(raw) == result[stream + 'Sha256']
        semantic.append(snapshot(p, 'isolated original/repaired chain and footer; not full CI'))
    semantic.append(snapshot(P2 / 'controller-verify/isolated-async-resources.jsonl',
                             'resource bytes preserved only; no causal ASR inference'))
    assert result['sourcePinsAfterMatched'] and result['nativeExit'] == 0
    assert result['asyncGuardTimeoutMs'] == 2000 and result['testOriginalTimeoutMs'] == 600000
    assert result['sourceHead'] == spec['candidate'] and not result['fullSuiteRepeated']

# Last fresh source/ref observation. No source execution, refresh, checkout or mutation.
fresh = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
         'refs': {r: git('rev-parse', r) for r in old['refsBefore']}, 'sources': []}
for row in spec['sources']:
    p = row['path']
    b = (ROOT / p).read_bytes()
    sealed = subprocess.check_output(['git', '-C', str(ROOT), 'show', spec['candidate'] + ':' + p])
    fresh['sources'].append({'path': p, 'bytes': len(b), 'sha256': sha(b),
                             'matchesFirst': any(x['path'] == p and x['sha256'] == sha(b)
                                                 for x in old['sourcePinsFirst']),
                             'matchesSealed': b == sealed,
                             'matchesManifest': sha(b) == row['candidateSha256'] and len(b) == row['candidateBytes']})
fresh['allTwelveStable'] = all(x['matchesFirst'] and x['matchesSealed'] and x['matchesManifest'] for x in fresh['sources'])
fresh['allRefsStable'] = fresh['refs'] == old['refsBefore']
assert fresh['allTwelveStable'] and fresh['allRefsStable']
fresh['nativeRunObservation'] = {'footer': footer, 'terminalArtifacts': terminal,
                               'fridayStderrBytes': (P2 / 'controller-verify/friday.stderr').stat().st_size,
                               'noWaitNoRerun': True}
save('fresh-pins.json', fresh)

summary = {'verdict': 'REJECT', 'reviewType': 'new independent C14 twelve-source engineering review',
           'generalPlanThread': 'f689ba75-f693-47c3-b2ff-f1aa9e46657c',
           'reusesPlanAcceptance': False, 'candidate': str(ROOT), 'base': spec['base'],
           'sourceSeal': spec['candidate'], 'uniqueSources': 12, 'sourceAdopted': False,
           'fullCiAccepted': False, 'formalAccepted': False,
           'blockingFindings': [{'id': 'R1', 'area': 'A', 'severity': 'blocking',
                                 'summary': 'Six duplicated closure helpers delete both ordinary-share market rows after date replacement; rehashing empty packs does not preserve market evidence.'}],
           'areas': {'A': 'REJECT_R1', 'B': 'NO_NARROW_BLOCKER_FOUND',
                     'C': 'NO_NARROW_BLOCKER_FOUND',
                     'D': ('FULL_NATIVE_EXIT1_RED_SINGLE_ISOLATION_PASS_NOT_FULL_GREEN'
                           if isolated['exists'] else 'NATIVE_EXIT1_RED_ISOLATION_PENDING')},
           'f2': {'originalRed': 12, 'candidateGreen': 12, 'forbiddenCalls': 0,
                  'witnessBytesOrAbsencePreserved': True},
           'm1FastNormalizedSha256': fastsha, 'fullFridayFooter': footer,
           'nativeKernelExitVerified': completion['exists'],
           'isolatedCaseNativeExit': isolated.get('content', {}).get('nativeExit'),
           'isolatedPassDoesNotEraseFullRed': True,
           'wrapperHistoricalTimeoutRaw': 'NOT_LOCATED_IN_APPROVED_EVIDENCE; not erased by current normal collection',
           'allTwelveStable': fresh['allTwelveStable'], 'allRefsStable': fresh['allRefsStable'],
           'evidenceCutoff': fresh['at'],
           'limitations': old['limitations'] + ['Footer alone is not kernel exit; separate raw exit1 receipt verified. No full CI/formal signature.',
                                               'R1 is a static source dataflow finding; reviewer ran no suite.']}
save('summary.json', summary)
manifest = {'at': fresh['at'], 'sourceReadReceipts': 'read-receipts.json',
            'firstPins': 'read-receipts.json#/sourcePinsFirst', 'lastPins': 'fresh-pins.json',
            'nativeDiffs': old['nativeTasks'], 'semanticSelections': semantic,
            'optionalSelectionPathsNotFound': missing,
            'inventoryLimitation': old['limitations'][0],
            'nativeRunObservation': fresh['nativeRunObservation'],
            'reviewerOutputs': [snapshot(OUT / n, 'reviewer-authored artifact') for n in
                                ['report.md', 'summary.json', 'read-receipts.json', 'fresh-pins.json',
                                 'readonly-audit.py', 'finalize-readonly.py']],
            'selfHashOmitted': True}
save('evidence-manifest.json', manifest)
print(json.dumps({'verdict': summary['verdict'], 'fresh': fresh['at'],
                  'sourceStable': fresh['allTwelveStable'], 'refsStable': fresh['allRefsStable'],
                  'M1': fastsha, 'footer': footer,
                  'lateArtifacts': {k: v['exists'] for k, v in terminal.items()},
                  'missingSelectionPaths': missing}, ensure_ascii=False, indent=2))
