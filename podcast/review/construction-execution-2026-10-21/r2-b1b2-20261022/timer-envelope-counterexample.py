"""Reproduce Pi's restore-decision / sealed-scope findings in the actual caller."""
from pathlib import Path
import hashlib
import importlib.util
import json
import re
import subprocess
import sys

mode, label = sys.argv[1:]
assert mode in ('scope', 'decision') and re.fullmatch('[a-z0-9-]+', label)
out = Path(__file__).resolve().parent
root = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022')
folder = root / 'scripts/friday-operator'
spec = importlib.util.spec_from_file_location('timer_envelope_actual_fixture', folder / 'test_native_typed_restore_canonical.py')
f = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = f
spec.loader.exec_module(f)
case = f.TypedCanonicalRestoreTests('test_full_typed_apply_fresh_restore_keeps_original_inodes_and_derived_activation')
record = {'tier': 'ACTUAL_SESSION_BACKEND_GIT_FS_WAL_SYNTHETIC_MANAGER', 'formal': False,
          'mode': mode, 'injected': False, 'tamperCount': 0,
          'sourceHead': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip(),
          'source': {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in folder.glob('native_*.py')}}


def reached():
    record['injected'] = True
    record['tamperCount'] += 1
    record.setdefault('callsBeforeTamper', len(case.synthetic.calls))


try:
    case.setUp()
    if mode == 'scope':
        real = case.backend._timer_scope

        def scope(expected, action, spec):
            value = real(expected, action, spec)
            if action['lane'] == case.old_active and action['active'] is False and not spec['noop']:
                reached()
                value = [p for p in value if tuple(p) != ('private_observations', 'unitProperties')]
            return value

        case.backend._timer_scope = scope
        callback = case.apply_session.execute
    else:
        case.apply_full()
        restore = case.fresh_restore()
        real = case.backend._restore_spec

        def restore_spec(ref, expected, action):
            value = real(ref, expected, action)
            if action['kind'] == 'restore-timer' and action['stage'] == 'quiesce':
                reached()
                value['decision'] = 'NOT-THE-APPROVED-RESTORE-DECISION'
            return value

        case.backend._restore_spec = restore_spec
        callback = lambda: restore.restore(case.tx['id'])
    try:
        record['result'] = case.run_traced(callback)
    except f.n.Refused as exc:
        record['raised'] = str(exc)
    record['callsAfterTamper'] = case.synthetic.calls[record.get('callsBeforeTamper', len(case.synthetic.calls)):]
    record['productionExceptions'] = case.production_exceptions
    record['sourceStable'] = all(record['source'][name] == hashlib.sha256((folder / name).read_bytes()).hexdigest() for name in record['source'])
    record['rootRejectedBeforeEffect'] = any(row[0] == 'native_adapter.py' and row[3] == 'TIMER_AUTHORITY_INVALID' for row in case.production_exceptions)
    record['bugObserved'] = record['injected'] and bool(record['callsAfterTamper'])
    record['pass'] = record['injected'] and not record['callsAfterTamper'] and record['rootRejectedBeforeEffect'] and record['sourceStable']
    (out / f'timer-envelope-{mode}-{label}.json').write_text(json.dumps(record, indent=2) + '\n')
    print(json.dumps(record))
    raise SystemExit(0 if record['pass'] else 1)
finally:
    case.doCleanups()
