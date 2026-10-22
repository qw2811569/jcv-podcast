"""Same B1/B2 injection points; success means side effects were refused."""
from pathlib import Path
import copy
import hashlib
import importlib.util
import json
import os
import re
import subprocess
import sys
from unittest.mock import patch

out = Path(__file__).resolve().parent
checkout = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022')
root = checkout / 'scripts/friday-operator'
label = sys.argv[1]
assert re.fullmatch('[a-z0-9-]+', label)
assert os.getgroups() == []


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


record = {'sourceHead': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=checkout, text=True).strip(),
          'tier': 'ACTUAL_SESSION_BACKEND_AND_HELPER_SYNTHETIC_MANAGER', 'formal': False,
          'source': {name: hashlib.sha256((root / name).read_bytes()).hexdigest()
                     for name in ('native_adapter.py', 'native_transaction.py', 'native_systemd.py', 'native_capture.py')}}
f = load('b1b2_actual_fixture', root / 'test_native_typed_restore_canonical.py')
case = f.TypedCanonicalRestoreTests('test_full_typed_apply_fresh_restore_keeps_original_inodes_and_derived_activation')
try:
    case.setUp()
    original = case.backend._reference_spec
    wrong_lane = next(lane for lane in f.n._operator.OLD_LANES if lane != case.old_active)
    wrong = f.timer_name(wrong_lane)
    attack = {'approvedUnit': f.timer_name(case.old_active), 'wrongUnit': wrong, 'injected': False}

    def consistent_wrong_spec(ref, expected, action):
        spec = original(ref, expected, action)
        if action['kind'] == 'guard-reference-acquire':
            attack['injected'] = True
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
    attack['pass'] = attack['injected'] and not attack['calls'] and attack['result']['status'] == 'HELD_REQUIRES_OWNER'
    record['B1'] = attack
finally:
    case.doCleanups()

r = load('b1b2_actual_reference_fixture', root / 'test_native_unit_reference.py')
record['B2'] = []
for gc in (False, True):
    bus = r.Bus()
    bus.refs = [':1.77']
    bus.gc_signal = gc
    clock = [1.0]
    jobs_count = [0]
    sent_at = []

    def jobs():
        jobs_count[0] += 1
        if jobs_count[0] == 3:
            clock[0] = 3.0
        return []

    original_unref = bus.unref

    def unref(unit):
        sent_at.append(clock[0])
        return original_unref(unit)

    bus.jobs = jobs
    bus.unref = unref
    error = None
    with patch.object(r.m.time, 'monotonic', side_effect=lambda: clock[0]):
        r.m._reference_verify(bus, r.ready(), r.UNIT, r.before())
        try:
            r.m._reference_release(bus, r.ready(), r.UNIT,
                {'deadline': 2.0, 'gc': gc, 'expected': r.before()}, 1)
        except r.m.Refused as exc:
            error = str(exc)
    row = {'gc': gc, 'deadline': 2.0, 'jobsReads': jobs_count[0], 'unrefSentAt': sent_at, 'refusal': error,
           'pass': clock[0] > 2.0 and not sent_at and error is not None and 'AUTHORITY_EXPIRED' in error}
    record['B2'].append(row)
record['sourceStable'] = all(record['source'][name] == hashlib.sha256((root / name).read_bytes()).hexdigest() for name in record['source'])
record['allPass'] = record['B1']['pass'] and all(x['pass'] for x in record['B2']) and record['sourceStable']
(out / (label + '-counterexamples.json')).write_text(json.dumps(record, indent=2) + '\n')
print(json.dumps(record))
raise SystemExit(0 if record['allPass'] else 1)
