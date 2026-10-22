"""Reproduce Pi F5-C1/C2/C3 in the real protocol, synthetic host/bus only."""
from pathlib import Path
import datetime
import hashlib
import importlib.util
import json
import sys

repo, output = Path(sys.argv[1]), Path(sys.argv[2])
spec = importlib.util.spec_from_file_location('root_f5_tail_tests', repo/'scripts/friday-operator/test_native_unit_reference.py')
tests = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tests)
m = tests.m
digest = lambda: hashlib.sha256((repo/'scripts/friday-operator/native_systemd.py').read_bytes()).hexdigest()
before = digest()
rows = []
for label in ('C1_host_drift_after_fence', 'C2_property_invalidation_after_last_sample', 'C3_refused_close_loses_300_received_events'):
    case = tests.StagingServicePrepCustodyTests('test_prepare_check_close_with_append_only_hash_chained_journal')
    case.setUp()
    try:
        fixture = case.prepare()
        calls = []
        if label.startswith(('C1', 'C2')):
            original = case.bus.jobs
            def jobs():
                calls.append(1)
                if len(calls) == 6:
                    if label.startswith('C1'):
                        (case.root/'host-config.json').write_bytes(b'{"SYNTHETIC":false}\n')
                    else:
                        case.bus.env.append('X=1')
                        case.bus.queue('load', 'PropertiesChanged', m._PREP_SERVICE,
                                       m._load_object_path(m._PREP_SERVICE), 'org.freedesktop.systemd1.Service')
                return original()
            case.bus.jobs = jobs
        else:
            for i in range(300):
                number = 100 + i
                case.bus.queue('job', 'JobNew', number, '/org/freedesktop/systemd1/job/%d' % number,
                               'other-%d.service' % i, None)
            case.bus.refs.append(':1.88')
        try:
            result = fixture.close()
            error = None
        except Exception as exc:
            result, error = None, str(exc)
        records = case.journal()
        events = [event for _name, _raw, record in records for event in record['events']]
        rows.append({'case': label, 'state': fixture.state, 'error': error,
                     'closeStatus': result.get('status') if result else None, 'jobsReads': len(calls),
                     'unrefCount': len(tests.refs_sent(case.bus, 'UnrefUnit')),
                     'durableHistoryJobs': sum(event.get('job') in range(100, 400) for event in events),
                     'stages': [record['stage'] for _name, _raw, record in records]})
    finally:
        case.tearDown()
        case.doCleanups()
after = digest()
receipt = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
           'tier': 'ORIGINAL_PREP_PROTOCOL_WITH_SYNTHETIC_MANAGER_AND_HOST_AUTHORITY',
           'sourceBefore': before, 'sourceAfter': after, 'sourceStable': before == after,
           'actualManagerCalls': 0, 'nativeAccepted': False, 'results': rows}
output.write_text(json.dumps(receipt, ensure_ascii=False, indent=2)+'\n')
print(json.dumps(receipt, ensure_ascii=False))
