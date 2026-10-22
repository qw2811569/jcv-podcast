"""Independent v3 semantic injection points; real private FS/SCM, synthetic authority."""
from pathlib import Path
from unittest import mock
import datetime
import hashlib
import importlib.util
import json
import os
import sys

repo, output = map(Path, sys.argv[1:])
os.umask(0o022)  # Match the fixture's direct-test entry; no product permissions change.
spec = importlib.util.spec_from_file_location('root_c1_semantic_tests', repo/'scripts/friday-operator/test_native_unit_reference.py')
tests = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tests)
m = tests.m
digest = lambda: hashlib.sha256((repo/'scripts/friday-operator/native_systemd.py').read_bytes()).hexdigest()
before = digest()
rows = []
for point in ('legacy_jobs_6_config', 'tail_jobs_config', 'tail_refs_config',
              'TAIL_config', 'commit_config', 'commit_property'):
    case = tests.StagingServicePrepCustodyTests('test_prepare_check_close_with_append_only_hash_chained_journal')
    case.setUp()
    try:
        fixture = case.prepare()
        state = {'watch_ready': False, 'injected': False, 'jobs': 0}
        trace = []
        def inject():
            state['injected'] = True
            state['unrefs_at_injection'] = len(tests.refs_sent(case.bus, 'UnrefUnit'))
            trace.append({'event': 'INJECT', 'point': point, 'unrefs': state['unrefs_at_injection']})
            if point == 'commit_property':
                case.bus.env.append('X=1')
                case.bus.queue('load', 'PropertiesChanged', m._PREP_SERVICE,
                               m._load_object_path(m._PREP_SERVICE), 'org.freedesktop.systemd1.Service')
            else:
                (case.root/'host-config.json').write_bytes(b'{"SYNTHETIC":false}\n')
        jobs = case.bus.jobs
        def read_jobs():
            state['jobs'] += 1
            trace.append({'event': 'ListJobs', 'number': state['jobs'],
                          'unrefs': len(tests.refs_sent(case.bus, 'UnrefUnit'))})
            if not state['injected'] and ((point == 'legacy_jobs_6_config' and state['jobs'] == 6) or
                    (point == 'tail_jobs_config' and state['watch_ready'])):
                inject()
            return jobs()
        case.bus.jobs = read_jobs
        get_property = case.bus.get_property
        def read_property(path, interface, prop, sig):
            if prop == 'Refs' and state['watch_ready'] and point == 'tail_refs_config' and not state['injected']:
                inject()
            return get_property(path, interface, prop, sig)
        case.bus.get_property = read_property
        send = m._reference_send
        def send_packet(channel, value):
            kind = value.get('kind', value.get('op'))
            if kind == 'WATCH_READY': state['watch_ready'] = True
            trace.append({'event': kind, 'unrefs': len(tests.refs_sent(case.bus, 'UnrefUnit'))})
            if not state['injected'] and ((point == 'TAIL_config' and kind == 'TAIL') or
                    (point.startswith('commit_') and kind == 'commit')):
                inject()
            return send(channel, value)
        with mock.patch.object(m, '_reference_send', send_packet):
            try:
                result, error = fixture.close(), None
            except Exception as exc:
                result, error = None, str(exc)
        records = case.journal()
        rows.append({'point': point, **state, 'state': fixture.state, 'error': error,
                     'status': result.get('status') if result else None,
                     'unrefCount': len(tests.refs_sent(case.bus, 'UnrefUnit')),
                     'childAlive': fixture._spawn['proc'].poll() is None,
                     'stages': [record['stage'] for _name, _raw, record in records], 'trace': trace})
    finally:
        case.tearDown()
        case.doCleanups()
after = digest()
record = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
          'sourceBefore': before, 'sourceAfter': after, 'sourceStable': before == after,
          'tier': 'REAL_PRIVATE_INOTIFY_SCM_RIGHTS_WITH_SYNTHETIC_HOST_BUS_AUTHORITY',
          'fixtureUmask': '0022', 'actualManagerCalls': 0, 'nativeAccepted': False,
          'results': rows}
with output.open('x') as stream:
    json.dump(record, stream, indent=2)
    stream.write('\n')
print(json.dumps({**record, 'results': [{k: v for k, v in row.items() if k != 'trace'} for row in rows]}))
assert before == after
assert all(row['injected'] and row['unrefs_at_injection'] == 0 and row['unrefCount'] == 0
           and row['state'] == 'HELD_REQUIRES_OWNER' and row['childAlive']
           for row in rows if not row['point'].startswith('legacy_'))
