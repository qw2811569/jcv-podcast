import copy, importlib.util, json, pathlib, sys
from unittest import mock
p = pathlib.Path('scripts/friday-operator/test_native_capture.py').resolve()
s = importlib.util.spec_from_file_location('f1_candidate_probe', p)
t = importlib.util.module_from_spec(s); sys.modules[s.name] = t; s.loader.exec_module(t)
case = t.NativeCaptureTests(); cm, C = t.capture_mod, t.contracts

# R2: Git symlink blob == live regular bytes; no mocked source/Capture/result.
with case.candidate_host() as h:
    runtime = h.repo / 'runtime.py'
    runtime.unlink(); runtime.symlink_to('one\n')
    h.git('add', 'runtime.py'); h.git('commit', '-qm', 'symlink source')
    head = h.git('rev-parse', 'HEAD')
    target = copy.deepcopy(h.target)
    target['target'] = {'head': head, 'tree': h.git('rev-parse', 'HEAD^{tree}')}
    runtime.unlink(); runtime.write_bytes(b'one\n'); runtime.chmod(0o644)
    got = cm.collect_candidate(dict(h.cfg), C, target)
    assert got['document'] is not None, got
    source = got['document']['snapshot']['source']
    assert all(source[k] for k in ('liveCommittedExact','closureExact','observedIndexLiveExact')), source
    assert 'SOURCE_LIVE_CLOSURE_DRIFT' not in got['document']['contract_gaps']
    assert got['result'] == 'COMPLETE', got['result']
    public = cm.seal_candidate(dict(h.cfg), C, target, got, {})
    side = json.loads((h.vault/'candidates'/(public['candidate']+'.sidecar.json')).read_bytes())
    assert side['result'] == 'COMPLETE'
    # R4: supplied acquisition witness was lost in the actual sealed artifact.
    assert 'witness' in target and 'witness' not in side['input']
    print('R2/R4 reproduced: source type drift COMPLETE; input witness absent')

# R3: consistent successful audits observing a foreign writer (not an audit gap).
with case.candidate_host() as h:
    proc = {'pid':7331, 'startTicks':'1', 'laneProcess':False,
            'writePathShas':['d'*64], 'cgroupSha':'e'*64}
    with mock.patch.object(cm._RealReader, '_audit',
                           lambda self, props: ([dict(proc)], [], {})):
        got = cm.collect_candidate(dict(h.cfg), C, h.target)
    assert got['document'] is not None, got
    assert got['document']['snapshot']['writers']['proc'] == [proc]
    assert got['result'] == 'COMPLETE', got['result']
    public = cm.seal_candidate(dict(h.cfg), C, h.target, got, {})
    assert public['status'] == 'CANDIDATE_UNREVIEWED'
    print('R3 reproduced: observed foreign writer COMPLETE')
