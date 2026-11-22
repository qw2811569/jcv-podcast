"""Independent byte/dataflow audit. No candidate imports, tests, subprocess workers or writes."""
import datetime
import hashlib
import json
import re
import socket
import subprocess
import sys
from pathlib import Path

OUT = Path(__file__).parent
ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-row-retention-r4-20261024')
E = ROOT / 'podcast/review/system-completion-2026-10-24/C14-CI/row-retention-r4'
ACCEPTED = OUT.parents[3]
reads = []
def sha(b): return hashlib.sha256(b).hexdigest()
def read(p, scope='byte inventory; not a claim of line-by-line semantic review'):
    b = p.read_bytes()
    reads.append({'path': str(p), 'bytes': len(b), 'sha256': sha(b), 'scope': scope})
    return b
def load(p, scope='selected original metadata/data semantics'):
    return json.loads(read(p, scope))
def save(n, x): (OUT / n).write_text(json.dumps(x, ensure_ascii=False, indent=2) + '\n')
def git(*a): return subprocess.check_output(['git', '-C', str(ROOT), *a])
spec = load(E / 'review-package/source-pins12.json')
six = load(E / 'six-paths.json')
if isinstance(six, dict): six = six['paths']
def pins():
    refs = ['HEAD', spec['acceptedBase'], spec['seed'], spec['sourceSeal'],
            spec['unacceptedPriorSeal'], '09f6d41b', 'p3/c14-row-retention-r4-20261024']
    result = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
              'physicalCandidate': str(ROOT.resolve()), 'host': socket.getfqdn(),
              'refs': {r: git('rev-parse', r).decode().strip() for r in refs}, 'sources': []}
    for row in spec['sources']:
        p = row['path']; b = read(ROOT / p, 'full source bytes; changed helper semantics reviewed separately')
        base = git('show', spec['acceptedBase'] + ':' + p)
        seal = git('show', spec['sourceSeal'] + ':' + p)
        seed = git('show', spec['seed'] + ':' + p)
        prior = git('show', spec['unacceptedPriorSeal'] + ':' + p)
        result['sources'].append({'path': p, 'bytes': len(b), 'sha256': sha(b),
                                  'matchesManifest': sha(b) == row['candidateSha256'] and len(b) == row['bytes'],
                                  'matchesSeal': b == seal,
                                  'acceptedBaseMatches': sha(base) == row['baseSha256'],
                                  'seedMatchesUnacceptedPrior': seed == prior,
                                  'unchangedFromSeed': b == seed})
    assert all(r['matchesManifest'] and r['matchesSeal'] and r['acceptedBaseMatches'] and r['seedMatchesUnacceptedPrior'] for r in result['sources'])
    assert sorted(r['path'] for r in result['sources'] if not r['unchangedFromSeed']) == sorted(six)
    return result

if '--final' in sys.argv:
    after = pins(); before = json.loads((OUT / 'source-before-pins.json').read_text())
    after['allTwelveStable'] = after['sources'] == before['sources']
    after['allRefsStable'] = after['refs'] == before['refs']
    after['refChanges'] = []
    for ref, oldref in before['refs'].items():
        newref = after['refs'][ref]
        if oldref != newref:
            paths = git('diff', '--name-only', oldref, newref).decode().splitlines()
            assert ref in ('HEAD', 'p3/c14-row-retention-r4-20261024')
            assert all(p.startswith('podcast/review/') for p in paths)
            after['refChanges'].append({'ref': ref, 'before': oldref, 'after': newref,
                                        'evidenceOnlyPaths': paths, 'sourcePathsChanged': []})
    after['immutableRefsStable'] = all(after['refs'][r] == v for r, v in before['refs'].items()
                                       if r not in ('HEAD', 'p3/c14-row-retention-r4-20261024'))
    assert after['allTwelveStable'] and after['immutableRefsStable']
    save('source-after-pins.json', after)
    direct = {}
    for n in ['direct-six-running.json', 'direct-six.json', 'direct-six.stdout', 'direct-six.stderr']:
        p = E / n
        if p.exists():
            b = read(p, 'controller targeted six-file run final observation; footer/argv/exit only')
            direct[n] = {'bytes': len(b), 'sha256': sha(b)}
            if n.endswith('.json'): direct[n]['content'] = json.loads(b)
            if n.endswith('.stdout'):
                direct[n]['footer'] = re.findall(r'^(?:ℹ |# )(tests|pass|fail|cancelled|skipped|todo) (\d+)$', b.decode(errors='replace'), re.M)
    run = direct.get('direct-six.json', direct['direct-six-running.json'])['content']
    assert run['sourceHead'] == spec['sourceSeal'] and run['nodeVersion'] == 'v24.13.1'
    assert run['argv'][1:] == ['--test', '--test-concurrency=1', *six]
    assert run['timeoutSeconds'] == 2700 and not run['fullFridayRepeated']
    if 'direct-six.json' in direct:
        for stream in ['stdout', 'stderr']:
            assert direct['direct-six.' + stream]['sha256'] == run[stream + 'Sha256']
            assert direct['direct-six.' + stream]['bytes'] == run[stream + 'Bytes']
        assert run['sourcePinsMatched'] and run['protectedMatched']
        assert dict((k, int(v)) for k, v in direct['direct-six.stdout']['footer']) == run['summary']
    save('direct-six-observation.json', direct)
    prior = json.loads((OUT / 'diagnostic-results.json').read_text())
    startingpointExact = all(git('show', '09f6d41b:' + r['path']) == git('show', spec['seed'] + ':' + r['path']) for r in spec['sources'])
    assert startingpointExact
    for p, scope in [
        (ROOT / 'podcast/tools/lib/hybrid-quadrant-selection.mjs', 'original consumer predicate lines61-74 and authority call lines395-425'),
        (ROOT / 'podcast/tools/lib/hybrid-quadrant-selection.test.mjs', 'original session tail negative assertion lines232-260'),
        (ACCEPTED / 'podcast/review/system-completion-2026-10-24/C14-CI-pi-review/root-wrapper-history-clarification.json', 'root correction: no actual TimeoutExpired'),
        (ACCEPTED / 'podcast/review/system-completion-2026-10-24/C14-CI-pi-review/summary.json', 'prior source review only; not engineering acceptance'),
    ]: read(p, scope)
    summary = {'verdict': 'REJECT', 'sourceSeal': spec['sourceSeal'], 'acceptedBase': spec['acceptedBase'],
               'unacceptedStartingpoint': '09f6d41b', 'seed': spec['seed'], 'startingpointExact': startingpointExact,
               'generalPlanThread': 'f689ba75-f693-47c3-b2ff-f1aa9e46657c', 'planAcceptanceReused': False,
               'reviewType': 'independent R4 cumulative twelve-source review; exact six helper delta',
               'uniqueSourceCount': 12, 'ticketExactSourceCount': 6,
               'blockingFindings': [{'id': 'R4-R1', 'summary': 'All six canonical packs retain stale session_dates ending10/01 with as_of/rows10/22; original consumer rejects.',
                                     'cases': prior['cases'], 'repairExactPaths': six}],
               'actualCanonicalConsumer': {'pass': 0, 'fail': 6, 'fixtureRegeneratedByReviewer': False},
               'actualNonemptyProbe': {'seedRed': 6, 'candidateGreen': 6, 'insufficientForClosure': True},
               'nativeDiffExactPaths': len(prior['nativeExactPaths']), 'protected17Matched': prior['protectedCount'] == 17,
               'M1FastNormalizedSha256': prior['M1'], 'F2Prior12RedTo12GreenPreserved': True,
               'authorRuntime': 'v22.22.2', 'authorDirectSix': {'tests': 30, 'pass': 17, 'fail': 13, 'exit': 1},
               'controllerDirectSix': {'status': 'COMPLETED' if 'direct-six.json' in direct else 'PENDING',
                                       'nativeExit': run.get('nativeExit'), 'summary': run.get('summary'),
                                       'sourceArgvChecked': True, 'timeoutSeconds': 2700},
               'priorFullFriday': {'tests': 806, 'pass': 805, 'fail': 1, 'skip': 0, 'exit': 1, 'repeated': False},
               'priorIsolation': {'pass': 1, 'tests': 1, 'exit': 0, 'doesNotOverrideFullRed': True},
               'wrapperHistory': 'No actual TimeoutExpired; prior conditional reminder misread; old report preserved.',
               'allTwelveFrozenPinsStable': True, 'allRefsStable': after['allRefsStable'],
               'immutableRefsStable': after['immutableRefsStable'],
               'evidenceOnlyRefChanges': after['refChanges'], 'sourceAdopted': False,
               'nativeAccepted': False, 'stagingAccepted': False, 'formalAccepted': False, 'fullC14Accepted': False,
               'sameVersionFullCiAccepted': False, 'at': after['at']}
    save('summary.json', summary)
    manifest = {'at': after['at'], 'readReceipts': prior['readReceipts'] + reads,
                'limitations': ['All inventoried raw bytes read and hashed; semantic scopes specified separately in report.',
                                'No source imports, tests, models, agents, graph, installs, CI or environment operations executed.'],
                'outputs': []}
    for n in ['report.md', 'summary.json', 'source-before-pins.json', 'source-after-pins.json',
              'diagnostic.py', 'diagnostic-results.json', 'direct-six-observation.json']:
        b = (OUT / n).read_bytes(); manifest['outputs'].append({'path': str(OUT / n), 'bytes': len(b), 'sha256': sha(b)})
    save('evidence-manifest.json', manifest)
    print(json.dumps({'twelveStable': after['allTwelveStable'], 'refsStable': after['allRefsStable'], 'direct': direct}, ensure_ascii=False))
    sys.exit()

assert not (OUT / 'source-before-pins.json').exists(), 'Preserve first observation; do not silently overwrite'
save('source-before-pins.json', pins())
diff = read(E / 'full.diff', 'entire native diff, parsed every hunk in memory; source hunks semantically reviewed')
assert len(diff) == 189734 and sha(diff) == 'f420af1c85d8d6de8866143448da2722763158ecb026f72aabc58a11a6c6be35'
exact = []
for part in re.split(br'(?m)^diff --git ', diff)[1:]:
    lines = part.splitlines(keepends=True)
    p = re.match(br'a/(.*?) b/(.*?)\n', lines[0]).group(2).decode()
    new = any(x.startswith(b'new file mode ') for x in lines)
    original = [] if new else git('show', spec['seed'] + ':' + p).splitlines(keepends=True)
    output = []; cursor = 0; i = 1
    while i < len(lines):
        h = re.match(br'@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@', lines[i])
        if not h: i += 1; continue
        at = max(int(h[1]) - 1, 0); oldcount = int(h[2] or b'1'); count = int(h[4] or b'1')
        output += original[cursor:at]; cursor = at; i += 1; used = added = 0
        while i < len(lines) and (used < oldcount or added < count):
            line = lines[i]; prefix = line[:1]; body = line[1:]
            if prefix in (b' ', b'-'):
                assert original[cursor] == body, (p, cursor)
                cursor += 1; used += 1
            if prefix in (b' ', b'+'): output.append(body); added += 1
            i += 1
        assert used == oldcount and added == count
    output += original[cursor:]; reconstructed = b''.join(output)
    actual = read(ROOT / p, 'native artifact/source byte match to fully reconstructed diff')
    assert actual == reconstructed, p
    exact.append({'path': p, 'sha256': sha(actual), 'bytes': len(actual), 'nativeExact': True})
assert sorted(x['path'] for x in exact if not '/native-author/' in x['path']) == sorted(six)
protected = load(E / 'protected-pins.json')
for r in protected:
    b = read(ROOT / r['path'], 'protected source pin')
    assert sha(b) == r['sha256'] and len(b) == r['bytes']
workflow = (ROOT / '.github/workflows/podcast-ci.yml').read_text()
jobs = workflow[re.search(r'(?m)^jobs:\s*$', workflow).end():]
m = list(re.finditer(r'(?m)^  ([A-Za-z0-9_-]+):\s*$', jobs))
fast = sha((jobs[m[0].end():m[1].start()].rstrip() + '\n').encode())
assert fast == 'a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99'
aggregate = load(E / 'actual-canonical-consumer-six.json')
cases = []
for i, path in enumerate(six):
    d = E / 'controller-helper-green-data' / str(i)
    receipt = load(d / 'receipt.json'); result = load(d / 'actual-canonical-consumer.json')
    b = read(d / 'canonical-pack.json', 'actual canonical bytes underlying consumer failure')
    pack = json.loads(b); current = load(d / 'current-pack.json'); post = load(d / 'postclose.json')
    assert result == aggregate[i] and result['source'] == receipt['source'] == path
    assert sha((ROOT / path).read_bytes()) == receipt['sourceSha256']
    assert sha(b) == result['packSha256'] == receipt['packs'][1]['sha256']
    assert len(b) == result['packBytes'] == receipt['packs'][1]['bytes']
    assert all(receipt['contract'].values()) and not result['result']['ok']
    assert pack['session_dates'] == ['2026-09-29', '2026-09-30', '2026-10-01']
    assert pack['as_of'] == current['as_of'] == '2026-10-22'
    assert current['session_dates'][-1] == '2026-10-22'
    assert len(pack['rows']) == len(current['rows']) == 2
    assert post['market_delta']['rows'] == post['market_delta']['new_sessions'] == []
    source = (ROOT / path).read_text().splitlines()
    lines = {str(n): l for n, l in enumerate(source, 1)
             if 'retainedMarketRows' in l or 'pack.session_dates=pack.session_dates.filter' in l}
    cases.append({'source': path, 'canonicalSha256': sha(b), 'bytes': len(b),
                  'canonicalSessions': pack['session_dates'], 'canonicalAsOf': pack['as_of'],
                  'consumerError': result['result']['error'], 'sourceLines': lines,
                  'nonemptyProbePass': True, 'canonicalConsumerPass': False})
for p in sorted(E.rglob('*')):
    if p.is_file() and not p.is_symlink(): read(p)
save('diagnostic-results.json', {'nativeDiffBytes': len(diff), 'nativeDiffSha256': sha(diff),
                                'nativeExactPaths': exact, 'protectedCount': len(protected),
                                'M1': fast, 'cases': cases, 'readReceipts': reads})
print(json.dumps({'nativeExactPaths': len(exact), 'protected': len(protected), 'M1': fast,
                  'cases': cases}, ensure_ascii=False, indent=2))
