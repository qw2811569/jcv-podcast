"""Root reproduction of review findings, no actual manager or VM calls."""
from pathlib import Path
import datetime
import hashlib
import importlib.util
import json
import os
import sys
import tempfile

repo, output = Path(sys.argv[1]), Path(sys.argv[2])
spec = importlib.util.spec_from_file_location('root_f5_review_tests', repo/'scripts/friday-operator/test_native_unit_reference.py')
tests = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tests)
m = tests.m
names = ('native_entry.py', 'native_adapter.py', 'native_capture.py', 'native_trust.py',
         'native_transaction.py', 'native_systemd.py')
digest = lambda: {n: hashlib.sha256((repo/'scripts/friday-operator'/n).read_bytes()).hexdigest() for n in names}
before = digest()
rows = []

with tempfile.TemporaryDirectory() as folder:
    path = Path(folder)/'held'
    path.write_bytes(b'original')
    path.chmod(0o600)
    held = m._prep_hold(str(path), {os.getuid()})
    states = []
    try:
        for phase in ('before', 'hardlink', 'unlink'):
            if phase == 'hardlink':
                os.link(path, Path(folder)/'backup')
            elif phase == 'unlink':
                (Path(folder)/'backup').unlink()
            try:
                m._prep_held_check(held)
                states.append({'phase': phase, 'accepted': True})
            except m.Refused as exc:
                states.append({'phase': phase, 'accepted': False, 'error': str(exc)})
        rows.append({'case': 'real_same_inode_backup_link_ctime', 'states': states})
    finally:
        os.close(held['fd']); os.close(held['dirFd'])

trust, contracts, _operator = tests.prep_contracts()[:3]
ref = {'path': '/root/vault/staging-service-prep/artifact.tar', 'bytes': 1, 'sha256': '0'*64}
try:
    admitted = trust._validate_artifact_ref(ref, Path('/root/vault'), contracts)
    rows.append({'case': 'prep_artifact_namespace_before_reader', 'accepted': True, 'path': str(admitted)})
except Exception as exc:
    rows.append({'case': 'prep_artifact_namespace_before_reader', 'accepted': False, 'error': str(exc)})

for label in ('post_ref_file_drift', 'last_jobs_already_observed_conflict', 'released_sink_failure'):
    case = tests.StagingServicePrepCustodyTests('test_prepare_check_close_with_append_only_hash_chained_journal')
    case.setUp()
    try:
        if label == 'post_ref_file_drift':
            original = case.bus.reference
            def ref_with_drift(*args):
                result = original(*args)
                case.template.write_text(tests.TEMPLATE_TEXT+'# foreign drift\n')
                return result
            case.bus.reference = ref_with_drift
            try:
                fixture = case.prepare()
                error = None
            except Exception as exc:
                fixture = exc.fixture
                error = str(exc)
            rows.append({'case': label, 'acceptedReady': 'READY' in case.stages(), 'state': fixture.state,
                         'error': error, 'refCount': len(tests.refs_sent(case.bus, 'reference')),
                         'unrefCount': len(tests.refs_sent(case.bus, 'UnrefUnit'))})
        elif label == 'last_jobs_already_observed_conflict':
            fixture = case.prepare()
            original_jobs = case.bus.jobs
            original_drain = case.bus.drain
            calls, callback_errors = [], []
            def jobs():
                calls.append(1)
                if len(calls) == 5:
                    callback_errors.append(m.Refused('SYSTEMD_JOB_CONFLICT'))
                return original_jobs()
            def drain():
                if callback_errors:
                    raise callback_errors[0]
                return original_drain()
            case.bus.jobs, case.bus.drain = jobs, drain
            try:
                fixture.close()
                error = None
            except Exception as exc:
                error = str(exc)
            rows.append({'case': label, 'error': error, 'state': fixture.state,
                         'conflictObserved': bool(callback_errors), 'jobsReads': len(calls),
                         'unrefCount': len(tests.refs_sent(case.bus, 'UnrefUnit'))})
        else:
            fixture = case.prepare()
            append = fixture._journal.append
            def fail_released(record):
                if record['stage'] == 'RELEASED':
                    raise m.Refused('PREP_JOURNAL')
                return append(record)
            fixture._journal.append = fail_released
            try:
                fixture.close()
                error = None
            except Exception as exc:
                error = str(exc)
            rows.append({'case': label, 'error': error, 'state': fixture.state,
                         'childExit': fixture._spawn['proc'].poll(),
                         'unrefCount': len(tests.refs_sent(case.bus, 'UnrefUnit'))})
    finally:
        case.tearDown()
        case.doCleanups()

after = digest()
receipt = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'euid': os.geteuid(),
           'tier': 'REAL_FS_AND_ORIGINAL_CONSUMERS_WITH_SYNTHETIC_CUSTODY_BUS',
           'sourceBefore': before, 'sourceAfter': after, 'sourceStable': before == after,
           'results': rows, 'actualManagerCalls': 0, 'nativeAccepted': False}
output.write_text(json.dumps(receipt, ensure_ascii=False, indent=2)+'\n')
print(json.dumps({'sourceStable': before == after, 'results': rows}, ensure_ascii=False))
