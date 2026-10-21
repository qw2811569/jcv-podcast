"""Rerun one actual positive; log exact lock-refusal locals without accepting it."""
from pathlib import Path
import hashlib
import importlib.util
import io
import json
import os
import sys
import unittest

out = Path(__file__).resolve().parent
root = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022')
path = root / 'scripts/friday-operator/test_native_typed_restore_canonical.py'
spec = importlib.util.spec_from_file_location('lock_diagnostic_actual_fixture', path)
fixture = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = fixture
spec.loader.exec_module(fixture)
events = []
old = fixture.transaction._Lease._refuse


def refuse(lease, code):
    if code == 'LEASE_KERNEL_LOCK_IDENTITY':
        frame = sys._getframe(1)
        locals_ = frame.f_locals
        st = locals_.get('st')
        events.append({'code': code, 'pid': os.getpid(), 'fd': lease.fd,
            'rows': locals_.get('rows'),
            'originalSnapshotSelfRows': [line for line in locals_.get('lines', []) if str(os.getpid()) in line],
            'inode': getattr(st, 'st_ino', None), 'dev': getattr(st, 'st_dev', None),
            'fdinfoAtRefusal': Path('/proc/self/fdinfo/' + str(lease.fd)).read_text(),
            'currentSnapshotSelfRows': [line for line in Path('/proc/locks').read_text().splitlines() if str(os.getpid()) in line]})
    return old(lease, code)


fixture.transaction._Lease._refuse = refuse
case = fixture.TypedCanonicalRestoreTests('test_full_typed_apply_fresh_restore_keeps_original_inodes_and_derived_activation')
log = io.StringIO()
result = unittest.TextTestRunner(stream=log, verbosity=2).run(unittest.TestSuite([case]))
record = {'tier': 'ONE_POSITIVE_DIAGNOSTIC_NO_GUARD_BYPASS', 'passed': result.wasSuccessful(),
          'events': events, 'testOutput': log.getvalue(),
          'source': {name: hashlib.sha256((root / 'scripts/friday-operator' / name).read_bytes()).hexdigest()
                     for name in ('native_adapter.py', 'native_transaction.py', 'native_systemd.py')}}
(out / 'checkpoint-2-lock-diagnostic.json').write_text(json.dumps(record, indent=2) + '\n')
print(json.dumps(record))
raise SystemExit(0 if result.wasSuccessful() else 1)
