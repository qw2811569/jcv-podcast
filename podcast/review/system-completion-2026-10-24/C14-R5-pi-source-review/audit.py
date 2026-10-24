"""Read-only independent R5 audit: stdlib data/bytes and read-only Git, never candidate code."""
import datetime
import hashlib
import json
import re
import socket
import subprocess
import sys
from pathlib import Path

OUT = Path(__file__).parent
ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-session-alignment-r5-20261024')
E = ROOT / 'podcast/review/system-completion-2026-10-24/C14-CI/session-alignment-r5'
ACCEPTED = OUT.parents[3]
C04 = 'e4989b023263120d6d7c4f9f15d6d3a5c683f1a3'
reads = []
def sha(b): return hashlib.sha256(b).hexdigest()
def read(p, scope='byte inventory; not every log line semantically reviewed'):
    b = p.read_bytes(); reads.append({'path': str(p), 'bytes': len(b), 'sha256': sha(b), 'scope': scope}); return b
def load(p): return json.loads(read(p, 'original metadata/data selected for semantic verification'))
def save(n, v): (OUT / n).write_text(json.dumps(v, ensure_ascii=False, indent=2) + '\n')
def git(*a): return subprocess.check_output(['git', '-C', str(ROOT), *a])
def obj(ref, p): return git('show', ref + ':' + p)
spec = load(E / 'review-package/source-pins12.json')
six = load(E / 'six-paths.json')
protected = load(E / 'protected-pins.json')
manifest = load(E / 'evidence-manifest.json')
assert sha((E / 'evidence-manifest.json').read_bytes()) == '19432673c159a9226f57d65d3098d453f767a4cc8e311b4de29bc69eaace6669'

def snapshot():
    refs = ['HEAD', '9654fd631965667b906b03a342b27307d034ca16', spec['base'], C04,
            spec['seed'], spec['candidateSourceSeal'], spec['unacceptedStartingpointSeal']]
    v = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
         'physicalCandidate': str(ROOT.resolve()), 'host': socket.getfqdn(),
         'refs': {r: git('rev-parse', r).decode().strip() for r in refs},
         'rootHeadObserved': subprocess.check_output(['git', '-C', str(ACCEPTED), 'rev-parse', 'HEAD'], text=True).strip(),
         'sources': [], 'protected17': [], 'artifacts191': [],
         'manifestSha256': sha((E / 'evidence-manifest.json').read_bytes())}
    for r in spec['sources']:
        p = r['path']; b = read(ROOT / p, 'full source pin; changed source and context read separately')
        base = obj(spec['base'], p); c04 = obj(C04, p); seed = obj(spec['seed'], p)
        seal = obj(spec['candidateSourceSeal'], p)
        assert sha(base) == r['baseSha256'] and base == c04
        assert b == seal and sha(b) == r['candidateSha256'] and len(b) == r['bytes']
        assert seed == obj(spec['unacceptedStartingpointSeal'], p)
        v['sources'].append({'path': p, 'baseBytes': len(base), 'baseSha256': sha(base),
                             'rootC04PreimageExactToBase': base == c04,
                             'candidateBytes': len(b), 'candidateSha256': sha(b), 'sealedBlobExact': b == seal,
                             'unchangedFromSeed': seed == b})
    assert sorted(r['path'] for r in v['sources'] if not r['unchangedFromSeed']) == sorted(six)
    for r in protected:
        b = read(ROOT / r['path'], 'protected byte pin'); assert sha(b) == r['sha256'] and len(b) == r['bytes']
        v['protected17'].append(r)
    for r in manifest['artifacts']:
        b = read(E / r['path']); assert len(b) == r['bytes'] and sha(b) == r['sha256'], r['path']
        v['artifacts191'].append(r)
    assert len(v['artifacts191']) == 191 and sum(r['bytes'] for r in v['artifacts191']) == 1931908
    assert len(v['protected17']) == 17
    return v

def reconstruct(diff, base):
    result = {}
    for part in re.split(br'(?m)^diff --git ', diff)[1:]:
        lines = part.splitlines(keepends=True)
        p = re.match(br'a/(.*?) b/(.*?)\n', lines[0]).group(2).decode()
        original = [] if any(l.startswith(b'new file mode ') for l in lines) else obj(base, p).splitlines(keepends=True)
        output = []; cursor = 0; i = 1
        while i < len(lines):
            h = re.match(br'@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@', lines[i])
            if not h: i += 1; continue
            at = max(int(h[1]) - 1, 0); oldn = int(h[2] or b'1'); newn = int(h[4] or b'1')
            output += original[cursor:at]; cursor = at; i += 1; used = added = 0
            while i < len(lines) and (used < oldn or added < newn):
                prefix = lines[i][:1]; body = lines[i][1:]
                if prefix in (b' ', b'-'):
                    assert original[cursor] == body, (p, cursor)
                    cursor += 1; used += 1
                if prefix in (b' ', b'+'): output.append(body); added += 1
                i += 1
            assert used == oldn and added == newn
        output += original[cursor:]; result[p] = b''.join(output)
    return result

if '--contracts' in sys.argv:
    checks = {'helperOutsideExact': [], 'footers': {}, 'recording': 'source-only; absent in six actual outputs'}
    checks['parentRawPinsVerified'] = []
    for i in range(6):
        d = E / 'controller-integrated-green-data' / str(i); receipt = load(d / 'receipt.json')
        post = load(d / 'postclose.json'); pre = read(d / 'preclose.json', 'original captured preclose bytes')
        current = read(d / 'current-pack.json', 'original captured current raw bytes')
        assert post['preclose']['sha256'] == sha(pre)
        for parent in receipt['parents']:
            assert parent['sha256'] == parent['actualSha256'] == sha(current)
            if 'bytes' in parent: assert parent['bytes'] == len(current)
        ref = next(r for r in post['current_source_receipts'] if r['role'] == 'closing_market_delta')
        assert ref['sha256'] == sha(current)
        fake = next(r for r in receipt['negatives'] if r['label'] == 'fake-airdate-market-repinned')
        assert fake['repinnedParent']['sha256'] == fake['currentSha256']
        checks['parentRawPinsVerified'].append(receipt['source'])
    for p in six:
        old = obj(spec['seed'], p); new = read(ROOT / p, 'helper and immutable outside boundary')
        pat = br'(?ms)^async function sealedFutureResearch\(.*?^}\n'
        a = re.search(pat, old); b = re.search(pat, new); assert a and b
        ob = old[:a.start()] + old[a.end():]; nb = new[:b.start()] + new[b.end():]
        assert ob == nb
        checks['helperOutsideExact'].append({'path': p, 'outsideSha256': sha(nb)})
    for name, count, passed, failed in [('seed-red.stdout', 6, 0, 6), ('integrated-green.stdout', 6, 6, 0),
                                       ('direct-six.stdout', 30, 30, 0), ('native-author/integrated-six.stdout', 6, 6, 0),
                                       ('native-author/direct-six.stdout', 30, 17, 13)]:
        t = read(E / name, 'original terminal footer; no coverage addition').decode()
        f = {k: int(v) for k, v in re.findall(r'^(?:ℹ |# )(tests|pass|fail|cancelled|skipped|todo) (\d+)$', t, re.M)}
        assert f['tests'] == count and f['pass'] == passed and f['fail'] == failed and f['skipped'] == 0
        checks['footers'][name] = f
    am = load(E / 'native-author/evidence-manifest.json')
    for r in am['files']:
        b = read(ROOT / r['path'], 'native author manifest exact bytes')
        assert len(b) == r['bytes'] and sha(b) == r['sha256']
    checks['authorManifestArtifacts'] = len(am['files'])
    first = Path(load(E / 'review-package/native-four-task-lineage.json')[0]['proofDirectory'])
    read(first / 'f2-real-helper-harness.mjs', 'actual injected real-helper probe versus shell retry paths')
    f2 = load(first / 'controller-verify/f2-real-helper/receipt.json')
    assert f2['candidateShellSha256'] == sha((ROOT / 'podcast/tools/post-close-trigger.sh').read_bytes())
    for row in f2['rows']:
        assert row['helperProbeExit'] == 1 and not row['forbiddenProducerModelUpstreamCalls']
        for stream in ['stdout', 'stderr', 'log', 'helper-probe.stderr']:
            read(first / 'controller-verify/f2-real-helper' / (row['id'] + '.' + stream), 'original F2 row trace')
        for phase in ['before', 'after']:
            p = first / 'controller-verify/f2-real-helper' / (row['id'] + '.witness-' + phase)
            expected = row['witness' + phase.title() + 'Sha256']
            assert (sha(read(p, 'original F2 witness bytes')) if p.exists() else None) == expected
        if row['version'] == 'GREEN-candidate':
            assert row['preserved'] and not row['helperInvoked']
            assert row['witnessBeforeSha256'] == row['witnessAfterSha256']
        else: assert not row['preserved'] and row['helperInvoked']
    checks['F2'] = {'seedRed': 12, 'candidateGreen': 12, 'forbiddenCalls': 0, 'witnessBytesOrAbsenceVerified': True}
    mapping = load(E / 'review-package/old-H-fast-F1-mapping.json')
    raw = read(Path(mapping['nativeLog']['path']), 'old-H native log: exact missing-child line and failure, not new CI green')
    assert len(raw) == mapping['nativeLog']['bytes'] and sha(raw) == mapping['nativeLog']['sha256']
    for r in mapping['nativeLog']['matchingRawLines']:
        assert raw.decode().splitlines()[r['line'] - 1] == r['text']
    for p in ['podcast/tools/post-close-trigger.test.mjs', 'podcast/tools/lib/friday-cards-retry.test.mjs']:
        source = read(ROOT / p, 'literal import-copy closure').decode()
        old = obj(mapping['historicalSourceHead'], p).decode()
        assert all(s in source and s not in old for s in ['closure-witness.mjs', 'research-mainline-strategy.mjs'])
    for p in ['podcast/tools/lib/market-closure.mjs', 'podcast/tools/lib/closure-witness.mjs',
              'podcast/tools/lib/research-mainline-strategy.mjs', 'scripts/friday-operator/SOURCE.json',
              'scripts/friday-operator/native_trust.py', 'scripts/friday-operator/test_native_trust.py']:
        b = read(ROOT / p, 'unchanged import chain or SOURCE/native trust contract')
        assert b == obj(spec['base'], p)
    context = read(Path('/home/chenkuichen/.config/jcv-development/AI_CONTEXT.md'), 'full shared context bytes; environmental roles/readiness checked')
    checks['sharedContextDocumentSha256'] = sha(context)
    checks['oldHLogSha256'] = sha(raw)
    save('contract-audit.json', {'checks': checks, 'readReceipts': reads})
    print(json.dumps(checks, ensure_ascii=False)); sys.exit()

if '--final' in sys.argv:
    before = json.loads((OUT / 'source-before-pins.json').read_text()); after = snapshot()
    for k in ['sources', 'protected17', 'artifacts191', 'manifestSha256']:
        assert after[k] == before[k], k
    after['allTwelveStable'] = after['protected17Stable'] = after['all191ArtifactsStable'] = True
    after['refChanges'] = []
    for r, old in before['refs'].items():
        new = after['refs'][r]
        if new != old:
            paths = git('diff', '--name-only', old, new).decode().splitlines()
            assert r == 'HEAD' and all(p.startswith('podcast/review/') for p in paths)
            after['refChanges'].append({'ref': r, 'before': old, 'after': new, 'evidenceOnlyPaths': paths})
    save('source-after-pins.json', after)
    analysis = json.loads((OUT / 'audit-results.json').read_text())
    summary = {'verdict': 'ACCEPT_NARROW', 'reviewType': 'independent R5 cumulative twelve-source engineering acceptance',
               'generalPlanThread': 'f689ba75-f693-47c3-b2ff-f1aa9e46657c', 'planAcceptanceReused': False,
               'candidate': str(ROOT), 'sourceSeal': spec['candidateSourceSeal'],
               'acceptedBase': spec['base'], 'rootC04': C04, 'rootC04TwelvePreimagesIdentical': True,
               'sourceOnlyDiff': analysis['sourceDiffs']['candidate12'], 'uniqueSources': after['sources'],
               'r4SessionDefectClosed': True, 'recordingEvidence': 'source branch verified; absent from all six original fixture outputs',
               'targetedResults': analysis['streams'], 'cases': analysis['cases'],
               'negativeChecks': {'withinSixCases': 24, 'notAdditionalTopLevelCoverage': True},
               'M1FastNormalizedSha256': analysis['M1'], 'F1F2PriorNarrowContractsPreserved': True,
               'oldHLogMappingIsNotNewNativeCiGreen': True, 'allTwelveStable': True,
               'protected17Stable': True, 'all191ArtifactsStable': True,
               'sourceAdoptedByReviewer': False, 'sameVersionFinalCiAccepted': False,
               'nativeAccepted': False, 'stagingAccepted': False, 'formalAccepted': False, 'fullC14Accepted': False,
               'priorRedPreserved': ['R4 canonical6RED', 'original fullFriday806/805/1 exit1',
                                     'author Node22 direct17pass13fail', 'old-H CI fast failure'],
               'limits': ['source-only twelve-path delta, not candidate whole-tree equivalence with root',
                         'root C02 S2/C11/closure/pins/selectors and final same-H four-required CI still pending',
                         'no candidate imports, tests, models, agents, CI, VM or production operations by reviewer'],
               'at': after['at'], 'refChanges': after['refChanges']}
    save('summary.json', summary)
    contracts = json.loads((OUT / 'contract-audit.json').read_text())
    files = ['report.md', 'summary.json', 'audit.py', 'audit-results.json', 'contract-audit.json', 'source-before-pins.json', 'source-after-pins.json']
    if (OUT / 'contract-audit.stdout').exists(): files.append('contract-audit.stdout')
    save('evidence-manifest.json', {'at': after['at'], 'subjectOriginalManifestSha256': after['manifestSha256'],
                                   'originalArtifactCount': 191, 'originalArtifactBytes': 1931908,
                                   'readReceipts': analysis['readReceipts'] + contracts['readReceipts'] + reads,
                                   'semanticScopes': 'See report; inventory does not imply every long log line reviewed.',
                                   'reviewerOutputs': [{'path': str(OUT / n), 'bytes': (OUT / n).stat().st_size,
                                                       'sha256': sha((OUT / n).read_bytes())} for n in files]})
    print(json.dumps({'verdict': 'ACCEPT_NARROW', 'twelveStable': True, 'protected17Stable': True,
                      'artifacts191Stable': True, 'refChanges': after['refChanges']}, ensure_ascii=False))
    sys.exit()

if (OUT / 'source-before-pins.json').exists():
    assert '--resume' in sys.argv, 'Do not overwrite first observation'
    before = json.loads((OUT / 'source-before-pins.json').read_text()); now = snapshot()
    assert all(now[k] == before[k] for k in ['sources', 'protected17', 'artifacts191', 'manifestSha256'])
else:
    before = snapshot(); save('source-before-pins.json', before)
lineage = load(E / 'review-package/native-four-task-lineage.json'); cumulative = {}; tasks = []
for entry in lineage:
    proof = Path(entry['proofDirectory']); task = entry['task']; raw = read(proof / 'full.diff', 'entire native diff parsed in memory')
    assert len(raw) == entry['nativeFullDiffBytes'] and sha(raw) == entry['nativeFullDiffSha256']
    files = reconstruct(raw, task['source_head']); artifacts = 0
    for p, b in files.items():
        if '/native-author/' in p:
            actual = read(proof / 'native-author' / p.split('/native-author/', 1)[1], 'native author exact to original task diff')
            assert actual == b, p; artifacts += 1
        else: cumulative[p] = b
    tasks.append({'task': task['task_id'], 'bytes': len(raw), 'sha256': sha(raw), 'nativeAuthorArtifactsExact': artifacts})
assert all(cumulative[r['path']] == (ROOT / r['path']).read_bytes() for r in spec['sources'])
diffs = {}
for label, path, base in [('candidate12', E / 'review-package/candidate12.diff', spec['base']),
                          ('authorCumulative12', E / 'native-author/full.diff', spec['base']),
                          ('authorR5SixOnly', E / 'native-author/source-only.diff', spec['seed'])]:
    b = read(path, 'complete source-only diff, all hunks reconstructed and checked')
    files = reconstruct(b, base)
    assert all(v == (ROOT / p).read_bytes() for p, v in files.items())
    sourcePaths = [p for p in files if not p.startswith('podcast/review/')]
    assert sorted(sourcePaths) == sorted(six if label == 'authorR5SixOnly' else [r['path'] for r in spec['sources']])
    if label != 'authorCumulative12': assert len(sourcePaths) == len(files)
    diffs[label] = {'path': str(path), 'bytes': len(b), 'sha256': sha(b), 'paths': list(files),
                    'sourcePaths': sourcePaths, 'reviewEvidencePaths': [p for p in files if p not in sourcePaths]}
changedC04 = git('diff', '--name-only', spec['base'], C04).decode().splitlines()
assert not set(changedC04) & {r['path'] for r in spec['sources']}
streams = {}
for label in ['seed-red', 'integrated-green', 'direct-six']:
    meta = load(E / (label + '.json'))
    for stream in ['stdout', 'stderr']:
        b = read(E / (label + '.' + stream), 'original stdout/footer or stderr')
        assert sha(b) == meta[stream + 'Sha256']
        if stream + 'Bytes' in meta: assert len(b) == meta[stream + 'Bytes']
    streams[label] = meta
for label in ['integrated-six', 'direct-six']:
    meta = load(E / 'native-author' / (label + '.command.json'))
    for r in meta['sourcePins']:
        b = (ROOT / r['path']).read_bytes(); assert len(b) == r['bytes'] and sha(b) == r['sha256']
    assert sorted(r['path'] for r in meta['sourcePins']) == sorted(six)
    for stream in ['stdout', 'stderr']:
        r = meta[stream]; b = read(ROOT / r['path'], 'author original stream')
        assert len(b) == r['bytes'] and sha(b) == r['sha256']
    streams['author-' + label] = meta
cases = []; legal = ['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22']
readback = load(E / 'data-contract-readback.json')
for i, path in enumerate(six):
    olddir = E / 'seed-red-data' / str(i); newdir = E / 'controller-integrated-green-data' / str(i)
    old = load(olddir / 'receipt.json'); new = load(newdir / 'receipt.json')
    assert old['source'] == new['source'] == path and new['sourceSha256'] == sha((ROOT / path).read_bytes())
    assert not old['canonicalConsumer']['ok'] and new['canonicalConsumer'] == {'ok': True, 'breadth': 50}
    assert len(new['packs']) == 2 # recording absent, no fabricated runtime claim
    for n, name in enumerate(['current-pack.json', 'canonical-pack.json']):
        ob = read(olddir / name); nb = read(newdir / name); ov = json.loads(ob); nv = json.loads(nb)
        pin = new['packs'][n]; assert len(nb) == pin['bytes'] and sha(nb) == pin['sha256'] and nv == pin['value']
        assert nv['session_dates'] == legal and nv['as_of'] == '2026-10-22'
        ov.pop('session_dates'); nv.pop('session_dates'); assert ov == nv
        if n == 0: assert ob == nb
    assert new['rawBytesRestoredAfterNegatives'] and all(new['positive'][k] for k in ['nonempty', 'sameLegalSessions', 'synthetic', 'refs', 'closure'])
    assert new['positive']['intake']['status'] == 'PASS'
    assert {r['label'] for r in new['negatives']} == {'stale-tail', 'duplicate-session', 'fake-airdate-market-repinned', 'receipt-byte-sha-drift'}
    assert all(r['blocked'] for r in new['negatives'])
    assert readback[i]['consumerNew'] == new['canonicalConsumer']
    source = (ROOT / path).read_text().splitlines()
    cases.append({'path': path, 'sourceLines': {str(n): l for n, l in enumerate(source, 1) if 'lastCompleteSessions' in l},
                  'oldConsumer': old['canonicalConsumer'], 'newConsumer': new['canonicalConsumer'],
                  'canonicalSha256': new['packs'][1]['sha256'], 'negativeLabels': [r['label'] for r in new['negatives']],
                  'rawRestored': True, 'recordingPresent': False})
workflow = (ROOT / '.github/workflows/podcast-ci.yml').read_text()
jobs = workflow[re.search(r'(?m)^jobs:\s*$', workflow).end():]
m = list(re.finditer(r'(?m)^  ([A-Za-z0-9_-]+):\s*$', jobs))
fast = sha((jobs[m[0].end():m[1].start()].rstrip() + '\n').encode())
assert fast == 'a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99'
save('audit-results.json', {'tasks': tasks, 'nativeCumulativeTwelveExact': True, 'sourceDiffs': diffs,
                            'c04DeltaPathsDisjoint': changedC04, 'M1': fast, 'streams': streams,
                            'cases': cases, 'readReceipts': reads})
print(json.dumps({'nativeTasks': tasks, 'sourceDiffs': diffs, 'c04ChangedCount': len(changedC04),
                  'cases': len(cases), 'M1': fast}, ensure_ascii=False, indent=2))
