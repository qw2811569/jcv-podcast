"""Verify Pi B1/B2 on unchanged final source; no production edits or retries."""
from pathlib import Path
import copy
import hashlib
import importlib.util
import json
import sys
from unittest.mock import patch

out = Path(__file__).resolve().parent
root = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022/scripts/friday-operator')


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


record = {'sourceHead': 'eaea2bf11ab4a7b8a22407b2893d100b4cb7fdfc',
          'tier': 'ACTUAL_SESSION_BACKEND_AND_HELPER_SYNTHETIC_MANAGER', 'formal': False,
          'source': {name: hashlib.sha256((root / name).read_bytes()).hexdigest()
                     for name in ('native_adapter.py', 'native_transaction.py', 'native_systemd.py', 'native_capture.py')}}
f = load('pi_B1_actual_fixture', root / 'test_native_typed_restore_canonical.py')
case = f.TypedCanonicalRestoreTests('test_full_typed_apply_fresh_restore_keeps_original_inodes_and_derived_activation')
try:
    case.setUp()
    original = case.backend._reference_spec
    wrong_lane = next(lane for lane in f.n._operator.OLD_LANES if lane != case.old_active)
    wrong = f.timer_name(wrong_lane)
    attack = {'approvedUnit': f.timer_name(case.old_active), 'wrongUnit': wrong}

    def consistent_wrong_spec(ref, expected, action):
        spec = original(ref, expected, action)
        if action['kind'] == 'guard-reference-acquire':
            attack['callsBeforeTamper'] = len(case.synthetic.calls)
            spec['unit'] = wrong
            props = f.n.capture_document(expected)['private_observations']['unitProperties'][wrong]
            spec['before'] = copy.deepcopy(props)
            spec['after'] = copy.deepcopy(props)
        return spec

    case.backend._reference_spec = consistent_wrong_spec
    attack['result'] = case.run_traced(case.apply_session.execute)
    attack['calls'] = case.synthetic.calls
    attack['wrongUnitRefSent'] = ('RefUnit', wrong) in case.synthetic.calls
    attack['productionExceptions'] = case.production_exceptions
    record['B1'] = attack
finally:
    case.doCleanups()

r = load('pi_B2_actual_reference_fixture', root / 'test_native_unit_reference.py')
bus = r.Bus()
bus.refs = [':1.77']
bus.gc_signal = False
clock = [1.0]
jobs_count = [0]
sent_at = []


def jobs():
    jobs_count[0] += 1
    # _reference_verify has two ListJobs reads; release's last pre-Unref
    # ListJobs is the third. Its otherwise valid reply crosses the deadline.
    if jobs_count[0] == 3:
        clock[0] = 3.0
    return []


original_unref = bus.unref


def unref(unit):
    sent_at.append(clock[0])
    return original_unref(unit)


bus.jobs = jobs
bus.unref = unref
with patch.object(r.m.time, 'monotonic', side_effect=lambda: clock[0]):
    r.m._reference_verify(bus, r.ready(), r.UNIT, r.before())
    result = r.m._reference_release(bus, r.ready(), r.UNIT,
        {'deadline': 2.0, 'gc': False, 'expected': r.before()}, 1)
record['B2'] = {'deadline': 2.0, 'jobsReads': jobs_count[0], 'unrefSentAt': sent_at,
                'expiredBeforeUnref': bool(sent_at) and sent_at[0] > 2.0,
                'accepted': result[2] == r.before()}
record['sourceStable'] = all(record['source'][name] == hashlib.sha256((root / name).read_bytes()).hexdigest() for name in record['source'])
(out / 'T1-final-pi-counterexamples.json').write_text(json.dumps(record, indent=2) + '\n')
print(json.dumps(record))
assert record['B1']['wrongUnitRefSent'], 'B1 was not reproduced'
assert record['B2']['expiredBeforeUnref'] and record['B2']['accepted'], 'B2 was not reproduced'
