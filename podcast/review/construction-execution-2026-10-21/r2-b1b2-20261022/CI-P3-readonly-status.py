"""Existing deployed P3 status op, under the existing nonblocking controller lock."""
from pathlib import Path
import datetime
import fcntl
import hashlib
import importlib.util
import json
import os
import sys

base = Path('/home/chenkuichen/.local/share/jcv-ci-control')
output = Path(sys.argv[1])
spec = importlib.util.spec_from_file_location('p3_root_readonly_wake', base/'wake.py')
wake = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = wake
spec.loader.exec_module(wake)
assert (wake.PROJECT, wake.VM) == ('jcv-code-dev-20261005', 'jcv-ci-1')
names = ('p3-wake.py', 'p3-guest.py', 'p3-register.sh')
record = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
          'operation': 'deployed wake.lanes[p3].serial(wake, status)',
          'controllerFiles': {n: hashlib.sha256((wake.SOURCE/n).read_bytes()).hexdigest() for n in names},
          'scope': 'existing status only; no register/audit/worker stop/VM or metadata change',
          'credentialsPersistedOrTransferredBetweenHosts': False}
lock = None
try:
    lock = os.open(base/'wake.lock', os.O_RDONLY | os.O_NOFOLLOW | os.O_CLOEXEC)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        record['status'] = 'WAITING_CONTROLLER_LOCK'
    else:
        record['native'] = wake.lanes['p3'].serial(wake, 'status')
        record['status'] = 'PASS_READONLY_P3_STATUS'
except Exception as exc:
    record.update(status='READBACK_NOT_OBTAINED', errorType=type(exc).__name__, error=str(exc))
finally:
    if lock is not None:
        os.close(lock)
record['endedAt'] = datetime.datetime.now(datetime.timezone.utc).isoformat()
with output.open('x') as stream:
    json.dump(record, stream, indent=2)
    stream.write('\n')
native = record.get('native', {})
print(json.dumps({k: v for k, v in record.items() if k != 'native'} | {
    'nativeActive': native.get('active'), 'nativeAt': native.get('at'), 'freeBytes': native.get('freeBytes'),
    'resources': native.get('resources')}))
