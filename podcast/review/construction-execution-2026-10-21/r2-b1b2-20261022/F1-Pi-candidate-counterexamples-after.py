"""Original Pi counterexample inputs, corrected expectations; synthetic host edges."""
import copy
import importlib.util
import json
from pathlib import Path
import sys
from unittest import mock

p = Path('scripts/friday-operator/test_native_capture.py').resolve()
s = importlib.util.spec_from_file_location('root_candidate_after_probe', p)
t = importlib.util.module_from_spec(s); sys.modules[s.name] = t; s.loader.exec_module(t)
case = t.NativeCaptureTests(); cm, C = t.capture_mod, t.contracts

with case.candidate_host() as h:
    runtime = h.repo / 'runtime.py'
    runtime.unlink(); runtime.symlink_to('one\n')
    h.git('add', 'runtime.py'); h.git('commit', '-qm', 'symlink source')
    target = copy.deepcopy(h.target)
    target['target'] = {'head': h.git('rev-parse', 'HEAD'), 'tree': h.git('rev-parse', 'HEAD^{tree}')}
    runtime.unlink(); runtime.write_bytes(b'one\n'); runtime.chmod(0o644)
    got = cm.collect_candidate(dict(h.cfg), C, target)
    assert got['document'] is not None and got['result'] == 'GAPPED', got
    source = got['document']['snapshot']['source']
    assert all(source[k] is False for k in ('liveCommittedExact', 'closureExact', 'observedIndexLiveExact')), source
    assert 'SOURCE_LIVE_CLOSURE_DRIFT' in got['document']['contract_gaps']
    public = cm.seal_candidate(dict(h.cfg), C, target, got, {})
    side = json.loads((h.vault/'candidates'/(public['candidate']+'.sidecar.json')).read_bytes())
    assert side['result'] == 'GAPPED' and side['input']['witness'] == list(target['witness'])
    print(json.dumps({'case': 'original-symlink-to-regular-and-input-witness', 'result': got['result'], 'sourceExact': False, 'inputWitnessPreserved': True}))

with case.candidate_host() as h:
    proc = {'pid': 7331, 'startTicks': '1', 'laneProcess': False,
            'writePathShas': ['d'*64], 'cgroupSha': 'e'*64}
    with mock.patch.object(cm._RealReader, '_audit', lambda self, props: ([dict(proc)], [], {})):
        got = cm.collect_candidate(dict(h.cfg), C, h.target)
    assert got['result'] == 'REFUSED' and got['document'] is None, got
    assert got['reason'] != 'CANDIDATE_IDLE_CHECK_UNAVAILABLE', got
    public = cm.seal_candidate(dict(h.cfg), C, h.target, got, {})
    assert public['status'] == 'BLOCKED' and public['captureSha256'] is None, public
    print(json.dumps({'case': 'original-stable-foreign-writer', 'result': got['result'], 'reason': got['reason'], 'status': public['status']}))

with case.candidate_host() as h:
    before_head = h.git('rev-parse', 'HEAD'); before_tree = h.git('rev-parse', 'HEAD^{tree}')
    (h.repo/'future-only.txt').write_text('future target\n')
    h.git('add', 'future-only.txt'); h.git('commit', '-qm', 'prospective different tree')
    target = copy.deepcopy(h.target)
    target['target'] = {'head': h.git('rev-parse', 'HEAD'), 'tree': h.git('rev-parse', 'HEAD^{tree}')}
    assert target['target']['tree'] != before_tree
    # Only this disposable private fixture is reset, before observation begins.
    h.git('reset', '--hard', before_head)
    got = cm.collect_candidate(dict(h.cfg), C, target)
    assert got['document'] is not None and got['currentTree'] == before_tree, got
    public = cm.seal_candidate(dict(h.cfg), C, target, got, {})
    side = json.loads((h.vault/'candidates'/(public['candidate']+'.sidecar.json')).read_bytes())
    assert side['current']['head'] == before_head and side['current']['tree'] == before_tree
    assert side['input']['target'] == target['target'] and side['current']['tree'] != side['input']['target']['tree']
    assert side['input']['witness'] == list(target['witness'])
    print(json.dumps({'case': 'current-tree-is-observed-before-head-not-prospective-target', 'result': got['result'], 'actualCurrentTreeBound': True, 'inputWitnessPreserved': True}))
