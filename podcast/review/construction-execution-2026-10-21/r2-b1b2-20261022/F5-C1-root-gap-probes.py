"""Two actual prep consumers under explicit synthetic authority/fault injection."""
from pathlib import Path
from unittest import mock
import datetime
import hashlib
import importlib.util
import json
import os
import sys

repo, output = map(Path, sys.argv[1:])
os.umask(0o022)
spec = importlib.util.spec_from_file_location('root_c1_gap_cases', repo/'scripts/friday-operator/test_native_unit_reference.py')
t = importlib.util.module_from_spec(spec)
spec.loader.exec_module(t)
m = t.m
digest = lambda: hashlib.sha256((repo/'scripts/friday-operator/native_systemd.py').read_bytes()).hexdigest()
before = digest()
rows = []
for label in ('watch_unavailable_before_prepare', 'journal_failure_during_refused_close'):
    c = t.StagingServicePrepCustodyTests('test_prepare_check_close_with_append_only_hash_chained_journal')
    c.setUp()
    try:
        if label.startswith('watch_'):
            with mock.patch.object(m, '_prep_arm_watch', side_effect=m.Refused('PREP_WATCH_GAP')) as arm:
                try:
                    f, prepare_error = c.prepare(), None
                except Exception as exc:
                    f, prepare_error = getattr(exc, 'fixture', None), str(exc)
                at_prepare = arm.call_count
                if f:
                    try:
                        f.close()
                        close_error = None
                    except Exception as exc:
                        close_error = str(exc)
                else:
                    close_error = None
            # FakeBus records RefUnit as ('reference', unit, True); unref has its own tag.
            refs = [e for e in c.bus.events if type(e) is tuple and len(e) == 3 and e[0] == 'reference' and e[2] is True]
            rows.append({'case': label, 'prepareError': prepare_error,
                         'armAttemptsBeforeRefReturned': at_prepare, 'refCount': len(refs),
                         'unrefCount': len(t.refs_sent(c.bus, 'UnrefUnit')),
                         'closeError': close_error, 'state': f.state if f else None})
        else:
            f = c.prepare()
            for i in range(300):
                c.bus.queue('job', 'JobNew', 100+i, '/org/freedesktop/systemd1/job/%d' % (100+i), 'other-%d.service' % i, None)
            c.bus.refs.append(':1.88')
            original = m._PrepJournal.append
            faults = []
            def append(journal, record):
                if record['stage'] == 'HELD':
                    faults.append(1)
                    raise OSError('SYNTHETIC_SINK_FAILURE_AFTER_RECEIVED_PREFIX')
                return original(journal, record)
            with mock.patch.object(m._PrepJournal, 'append', append):
                try:
                    f.close()
                    error = None
                except Exception as exc:
                    error = str(exc)
            rows.append({'case': label, 'errorReturned': error, 'sinkFailures': len(faults),
                         'pendingReceivedEvents': len(f._ledger)-f._durable, 'state': f.state,
                         'unrefCount': len(t.refs_sent(c.bus, 'UnrefUnit')),
                         'childAlive': f._spawn['proc'].poll() is None, 'durableStages': c.stages()})
    finally:
        c.tearDown()
        c.doCleanups()
after = digest()
record = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
          'sourceBefore': before, 'sourceAfter': after, 'sourceStable': before == after,
          'scope': 'actual prep protocol; synthetic host/bus and kernel/journal faults',
          'actualManagerCalls': 0, 'nativeAccepted': False, 'results': rows}
with output.open('x') as stream:
    json.dump(record, stream, indent=2)
    stream.write('\n')
print(json.dumps(record))
assert before == after
