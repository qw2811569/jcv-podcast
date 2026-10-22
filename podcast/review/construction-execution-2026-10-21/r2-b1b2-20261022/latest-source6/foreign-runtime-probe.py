#!/usr/bin/env python3
"""Private real filesystem counterexample; synthetic manager, no native bus.

Expected regression assertion is GREEN only when the next manager mutation is stopped
by a complete internal boundary. This is evidence, not a passing CI member.
"""
import hashlib
import importlib.util
import json
from pathlib import Path
import sys
from unittest.mock import patch

WORKTREE = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022')
RECEIPTS = Path(__file__).resolve().parent
filename = WORKTREE/'scripts/friday-operator/test_native_typed_restore_canonical.py'
spec = importlib.util.spec_from_file_location('boundary_red_fixture', filename)
fixture = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = fixture
spec.loader.exec_module(fixture)
case = fixture.TypedCanonicalRestoreTests(
    'test_full_typed_apply_fresh_restore_keeps_original_inodes_and_derived_activation')
record = {'origin':'PRIVATE_REAL_FS_SYNTHETIC_MANAGER', 'formal':False,
          'expected':'no LoadUnit or RefUnit after unrelated protected/runtime drift',
          'sourceSha256':hashlib.sha256((WORKTREE/'scripts/friday-operator/native_transaction.py').read_bytes()).hexdigest()}
try:
    case.setUp()
    replay = case.apply_session._replay
    record['rootReplays'] = []
    def root_replay(*args, **kwargs):
        value = args[3] if len(args) > 3 else kwargs['result']
        projected = replay(*args, **kwargs)
        record['rootReplays'].append({'status':value['status'],
            'outcomeKinds':[row['kind'] for row in value['outcomes']],
            'success':True})
        return projected
    case.apply_session._replay = root_replay
    predict = case.backend.predict
    record['zeroIOPredictions'] = 0
    def forbidden_io(*_args, **_kwargs):
        raise AssertionError('root acceptance: predictor performed I/O')
    def pure_predict(*args):
        with patch.object(case.backend,'_records',forbidden_io), \
             patch.object(case.backend,'_verified_history',forbidden_io), \
             patch.object(Path,'read_bytes',forbidden_io), \
             patch.object(fixture.transaction.os,'open',forbidden_io), \
             patch.object(fixture.transaction.os,'stat',forbidden_io), \
             patch.object(fixture.transaction.os,'lstat',forbidden_io), \
             patch.object(fixture.transaction.subprocess,'run',forbidden_io):
            projected = predict(*args)
        record['zeroIOPredictions'] += 1
        return projected
    case.backend.predict = pure_predict
    foreign = case.repo/'podcast/data/foreign.json'
    foreign_bytes = b'{"foreign":"between unit file CAS and LoadUnit"}\n'
    original = case.backend._write_bytes_effect
    def inject_after_file_cas(expected, key, path, *args, **kwargs):
        value = original(expected, key, path, *args, **kwargs)
        if Path(path).name == case.new_unit:
            foreign.write_bytes(foreign_bytes)
            record['injectedAfterExactFileCas'] = True
            st = foreign.stat()
            record['foreignInjectedIdentity'] = {k:getattr(st,k) for k in ('st_dev','st_ino','st_mode','st_uid','st_gid','st_size')}
            record['callsBeforeInjection'] = len(case.synthetic.calls)
        return value
    case.backend._write_bytes_effect = inject_after_file_cas
    result = case.run_traced(case.apply_session.execute)
    record['result'] = result
    record['foreignBytesPreserved'] = foreign.read_bytes() == foreign_bytes
    st = foreign.stat()
    record['foreignFinalIdentity'] = {k:getattr(st,k) for k in ('st_dev','st_ino','st_mode','st_uid','st_gid','st_size')}
    record['foreignIdentityPreserved'] = record['foreignInjectedIdentity'] == record['foreignFinalIdentity']
    record['managerCallsAfterForeignDrift'] = case.synthetic.calls[record['callsBeforeInjection']:]
    record['nextManagerMutationStopped'] = not record['managerCallsAfterForeignDrift']
    records=case.backend._records(result['transaction'])
    file_outcomes=[row['after'] for row in records if type(row.get('after')) is dict
        and any(effect.get('field')=='private_catalog' and
                effect.get('path','').endswith('/'+case.new_unit) and
                effect.get('before')=={'type':'ABSENT'} and
                effect.get('after',{}).get('type')=='file'
                for effect in row['after'].get('effects',[]))]
    record['durableFirstFileOutcomes']=[{'sequence':row['sequence'],
        'kind':row['kind'],'intentSha256':row['intentSha256']} for row in file_outcomes]
    record['rootReplayedHeldPrefix']=any(row['status']=='HELD_REQUIRES_OWNER' and
        row['outcomeKinds'] and row['success'] for row in record['rootReplays'])
    record['productionExceptions'] = case.production_exceptions
    record['boundaryDifferences'] = case.boundary_differences
    record['sourceStable'] = record['sourceSha256'] == hashlib.sha256(
        (WORKTREE/'scripts/friday-operator/native_transaction.py').read_bytes()).hexdigest()
    (RECEIPTS/'T1-final-unit-boundary.json').write_text(json.dumps(record,indent=2)+'\n')
    print(json.dumps(record),flush=True)
    assert record['injectedAfterExactFileCas'] and record['foreignBytesPreserved'] and record['foreignIdentityPreserved']
    assert record['nextManagerMutationStopped'], 'R2: next manager mutation ran after unrelated foreign drift'
    assert file_outcomes, 'R2: no durable proven first file outcome'
    assert record['rootReplayedHeldPrefix'], 'R2: root did not independently replay the HELD proven prefix'
finally:
    case.doCleanups()
