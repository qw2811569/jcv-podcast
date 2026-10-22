"""Check the same action/spec binding obligation for a real timer consumer."""
from pathlib import Path
import hashlib
import importlib.util
import json
import subprocess
import sys

out = Path(__file__).resolve().parent
root = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022')
folder = root / 'scripts/friday-operator'
spec = importlib.util.spec_from_file_location('timer_authority_actual_fixture', folder / 'test_native_typed_restore_canonical.py')
f = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = f
spec.loader.exec_module(f)
case = f.TypedCanonicalRestoreTests('test_full_typed_apply_fresh_restore_keeps_original_inodes_and_derived_activation')
record = {'tier': 'ACTUAL_SESSION_BACKEND_AND_TIMER_HELPER_SYNTHETIC_MANAGER', 'formal': False,
          'sourceHead': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip(),
          'source': {name: hashlib.sha256((folder / name).read_bytes()).hexdigest()
                     for name in ('native_adapter.py', 'native_transaction.py', 'native_systemd.py')},
          'injected': False}
try:
    case.setUp()
    real = case.backend._timer_spec
    wrong_lane = next(lane for lane in f.n._operator.OLD_LANES if lane != case.old_active)
    wrong = f.timer_name(wrong_lane)
    record.update(approvedUnit=f.timer_name(case.old_active), wrongUnit=wrong)

    def wrong_spec(expected, action):
        value = real(expected, action)
        if action['lane'] == case.old_active and action['active'] is True and not value['noop']:
            record['injected'] = True
            record['callsBeforeTamper'] = len(case.synthetic.calls)
            value['unit'] = wrong
        return value

    case.backend._timer_spec = wrong_spec
    record['result'] = case.run_traced(case.apply_session.execute)
    record['callsAfterTamper'] = case.synthetic.calls[record.get('callsBeforeTamper', 0):]
    record['wrongStartSent'] = ('StartUnit', wrong) in record['callsAfterTamper']
    record['productionExceptions'] = case.production_exceptions
    record['sourceStable'] = all(record['source'][name] == hashlib.sha256((folder / name).read_bytes()).hexdigest() for name in record['source'])
    record['pass'] = record['injected'] and not record['callsAfterTamper'] and record['sourceStable']
    (out / ('timer-authority-' + sys.argv[1] + '.json')).write_text(json.dumps(record, indent=2) + '\n')
    print(json.dumps(record))
    raise SystemExit(0 if record['pass'] else 1)
finally:
    case.doCleanups()
