"""Actual session/backend counterexample for pre-mutation intent binding."""
import hashlib
import importlib.util
import json
from pathlib import Path
import sys

ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022')
OUT = Path(__file__).resolve().parent
path = ROOT / 'scripts/friday-operator/test_native_typed_restore_canonical.py'
spec = importlib.util.spec_from_file_location('T1_intent_tamper_fixture', path)
fixture = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = fixture
spec.loader.exec_module(fixture)
case = fixture.TypedCanonicalRestoreTests('test_full_typed_apply_fresh_restore_keeps_original_inodes_and_derived_activation')
record = {'tier': 'PRIVATE_REAL_FS_SYNTHETIC_MANAGER_ACTUAL_SESSION_BACKEND',
          'formal': False, 'scope': 'tampered returned sealed INTENT beforeSubject must stop before first mutation',
          'source': {name: hashlib.sha256((ROOT / 'scripts/friday-operator' / name).read_bytes()).hexdigest()
                     for name in ('native_adapter.py', 'native_transaction.py')}}
try:
    case.setUp()
    original = case.backend.intent
    def tampered(*args, **kwargs):
        row = original(*args, **kwargs)
        if row['kind'] == 'guard-acquire':
            record['injected'] = True
            record['originalSubject'] = row['beforeSubject']
            record['callsBeforeInjection'] = len(case.synthetic.calls)
            row['beforeSubject'] = '0' * 64
        return row
    case.backend.intent = tampered
    try:
        record['result'] = case.run_traced(case.apply_session.execute)
    except Exception as exc:
        record['exception'] = {'type': type(exc).__name__, 'reason': str(exc)}
    record['managerCallsAfterTamper'] = case.synthetic.calls[record['callsBeforeInjection']:]
    record['zeroManagerMutation'] = not record['managerCallsAfterTamper']
    record['productionExceptions'] = case.production_exceptions
    record['sourceStable'] = all(record['source'][name] == hashlib.sha256((ROOT / 'scripts/friday-operator' / name).read_bytes()).hexdigest() for name in record['source'])
    (OUT / 'T1-checkpoint-2-intent-tamper.json').write_text(json.dumps(record, indent=2) + '\n')
    print(json.dumps(record))
    assert record['injected'] and record['sourceStable']
    assert record['zeroManagerMutation'], 'Root did not authenticate beforeSubject before RefUnit mutation'
finally:
    case.doCleanups()
