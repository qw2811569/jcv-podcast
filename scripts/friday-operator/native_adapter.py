"""Trusted composition and orchestration for the native Friday operator."""
from __future__ import annotations
import copy, hashlib, json, math, os, re, time
from pathlib import Path
from types import ModuleType, SimpleNamespace

def _sha(raw): return hashlib.sha256(raw).hexdigest()
def need(ok, code):
    if not ok: raise Refused(code)
def _modules():
    m=globals().get('_PINNED_NATIVE_MODULES'); r=globals().get('_BOOTSTRAP_RECHECK')
    if type(m) is not dict or not callable(r) or not all(x in m for x in ('native_trust','native_capture','native_transaction','native_systemd')):
        raise RuntimeError('NATIVE_TRUST_WIRING_NOT_PROVISIONED')
    r(); return m
def _original(name, relative):
    bundle=globals().get('_VERIFIED_BUNDLE')
    raw=(bundle['source/'+relative] if bundle is not None else
         (Path(__file__).resolve().parent/'source'/relative).read_bytes())
    approved = {
        'friday-r13-operator/friday_operator.py': '3d8e255fb4208b291e483470adfbc83812a17a91a2ab2d00e90bdfdcd8251402',
        'friday-r14-collector/native_collector.py': '2763e6785bdf6b8efa5721f8e1fd5bc414d64a8b70a7b3ced07bdd9f553bd3c2',
        'friday-r15-bridge/capture_guard.py': '03a2d8b21e04ab05f1ec6aa425a6b41ce8f9d562f1d747e5df955133760bb800',
    }
    if _sha(raw) != approved.get(relative):
        raise RuntimeError('ORIGINAL_CONTRACT_SOURCE_DRIFT')
    import sys
    mod=ModuleType(name); mod.__file__='<verified:'+relative+'>'; sys.modules[name]=mod
    exec(compile(raw,mod.__file__,'exec'),mod.__dict__); return mod
_operator=_original('_b3_native_operator','friday-r13-operator/friday_operator.py')
_collector=_original('_b3_native_collector','friday-r14-collector/native_collector.py')
_guard=_original('_b3_native_guard','friday-r15-bridge/capture_guard.py')
Plan,Permit,Capture,Refused=_operator.Plan,_operator.Permit,_collector.Capture,_operator.Refused
SNAPSHOT_KEYS,COVERAGE=_operator.SNAPSHOT_KEYS,_operator.COVERAGE

def capture_document(value):
    if type(value) is dict:
        need(set(value) == _guard.CAPTURE_KEYS, 'FULL_CAPTURE_REQUIRED')
        value = Capture(**_guard._copy(value))
    doc=_guard._capture(value); _guard._validate(doc); return doc
def _freeze(value): return json.dumps(value,sort_keys=True,separators=(',',':'),ensure_ascii=True,allow_nan=False).encode()
def _plan_dict(plan):
    need(isinstance(plan,Plan),'PLAN_TYPE'); d=copy.deepcopy(vars(plan)); d['changed_paths']=list(d['changed_paths']); return d

def _safe_path(path):
    return (type(path) is str and bool(path) and '\\' not in path and
            not any(c in path for c in ('\x00','\r','\n')) and
            all(p not in ('','.','..','.git') for p in path.split('/')))

def _complete(value):
    doc = capture_document(value)
    need(not doc['contract_gaps'] and
         set(doc['snapshot']['coverage']) == set(COVERAGE) and
         all(v is True for v in doc['snapshot']['coverage'].values()),
         'D1_CAPTURE_INCOMPLETE')
    return doc

def _phase(doc, release_id, sequence):
    need(type(sequence) is int and sequence >= 0, 'PHASE_SEQUENCE')
    s = doc['snapshot']
    return {'sequence':sequence, 'releaseId':release_id,
        'source':{'head':s['repo']['head'], 'summary':copy.deepcopy(s['source'])},
        'configSha256':s['config'], 'diskPins':copy.deepcopy(s['pins']['disk']),
        'loadedPins':copy.deepcopy(s['pins']['loaded']), 'unitBytes':copy.deepcopy(s['units']),
        'timerState':copy.deepcopy(s['timers']), 'lease':copy.deepcopy(s['lease']),
        'expectedCaptureSubject':_sha(_guard._semantic(doc).encode())}

def _phase_matches(doc, phase, release_id):
    need(type(phase) is dict and 'sequence' in phase and
         _freeze(phase) == _freeze(_phase(doc, release_id, phase['sequence'])),
         'EXPECTED_PHASE_BINDING')

def closed_actions(plan):
    """Independent root dispatch list; no release-selected command descriptors."""
    timers = plan.before['timers']
    result = [{'kind':'timer','lane':lane,'enabled':timers[lane]['enabled'],'active':False}
              for lane in _operator.OLD_LANES if timers[lane]['active']]
    result += [{'kind':'ff','target':plan.target}, {'kind':'config'}, {'kind':'pins'}]
    result += [{'kind':'unit','name':name} for name in _operator.INSTALL_UNITS]
    result += [{'kind':'timer','lane':_operator.DEADLINE,'enabled':plan.deadline_enabled,'active':False}]
    result += [{'kind':'reload'}]
    result += [{'kind':'verify','lane':lane} for lane in _operator.LANES]
    result += [{'kind':'timer','lane':lane,'enabled':timers[lane]['enabled'],
                'active':timers[lane]['active']} for lane in _operator.OLD_LANES]
    result += [{'kind':'timer','lane':_operator.DEADLINE,'enabled':plan.deadline_enabled,
                'active':plan.deadline_active}]
    return tuple(result)

def validate_plan(plan, release, config):
    d=_plan_dict(plan)
    need(set(d)=={'before','target','package_sha','operator_sha','reviewed_plan_sha','target_config','unit_shas','changed_paths','backup_upper_bytes','lease_token','deadline_enabled','deadline_active'},'PLAN_FIELDS')
    need(type(plan.changed_paths) is tuple and bool(plan.changed_paths) and
         all(_safe_path(p) for p in plan.changed_paths) and
         len(set(plan.changed_paths)) == len(plan.changed_paths), 'PLAN_MUTATION_SCOPE')
    need(type(plan.backup_upper_bytes) is int and 0 < plan.backup_upper_bytes < 2**63,
         'BACKUP_BOUND_INVALID')
    need(plan.deadline_enabled is True and plan.deadline_active is True,
         'DEADLINE_SUCCESS_PLAN_REQUIRED')
    need(type(plan.target) is str and re.fullmatch('[a-f0-9]{40}',plan.target),
         'PLAN_TARGET_INVALID')
    need(all(type(d[k]) is str and re.fullmatch('[a-f0-9]{64}', d[k])
             for k in ('package_sha','operator_sha','reviewed_plan_sha','target_config')),
         'PLAN_BINDING_INVALID')
    need(type(d['unit_shas']) is dict and set(d['unit_shas']) == set(_operator.INSTALL_UNITS),
         'PLAN_UNIT_SCOPE')
    need(release['planDigest'] == _guard._digest(d), 'PLAN_DIGEST_BINDING')
    source=release['source']
    need(d['target']==source['head'],'PLAN_TARGET_BINDING')
    need(d['package_sha']==source['artifactRef']['sha256'],'PLAN_PACKAGE_BINDING')
    need(d['reviewed_plan_sha']==release['reviewedPlanRef']['sha256'],'PLAN_REVIEW_BINDING')
    need(d['target_config']==release['targetConfigRef']['sha256'],'PLAN_CONFIG_BINDING')
    need(d['unit_shas']=={k:v['sha256'] for k,v in release['unitRefs'].items()},'PLAN_UNIT_BINDING')
    candidates={r['sha256'] for r in source['nativeRows'] if r['path'].endswith('native_adapter.py')}
    need(d['operator_sha'] in candidates,'PLAN_OPERATOR_BINDING')
    base=_complete(release['baseline']); s=base['snapshot']
    need(_freeze(d['before'])==_freeze(s),'PLAN_BASELINE_BINDING')
    need(type(d['lease_token']) is str and
         re.fullmatch(r'[A-Za-z0-9._:-]{16,256}',d['lease_token']) is not None,'PLAN_NONCE_BINDING')
    need(s['identity'] == config['identity'] and s['repo']['root'] == config['repo'] and
         s['repo']['origin'] == config['origin'] and s['repo']['uid'] == config['owner']['uid'],
         'BASELINE_HOST_BINDING')
    need(type(config['owner']['uid']) is int and type(config['owner']['gid']) is int and
         config['owner']['uid'] > 0 and config['owner']['gid'] > 0, 'NONZERO_OWNER_REQUIRED')
    need(s['shared'] == {'check':'PASS', **config['shared']}, 'BASELINE_SHARED_BINDING')
    need(s['repo']['targetIsDescendant'] is True and s['repo']['head'] != plan.target,
         'NEWER_OR_UNINTEGRATED_HEAD_REQUIRES_ROOT')
    need(len(s['protected']) == 6 and s['protected'] == config['protected'],
         'SIX_PROTECTED_REQUIRED')
    need(not s['dirty']['aliases'], 'DIRTY_ALIAS_NEEDS_STAGE')
    for changed in plan.changed_paths:
        for dirty in (*s['dirty']['entries'], *s['protected']):
            need(changed != dirty and not changed.startswith(dirty+'/') and
                 not dirty.startswith(changed+'/'), 'DIRTY_OR_PROTECTED_OVERLAP')
    need(set(s['services']) == set(_operator.LANES) and
         set(s['timers']) in (set(_operator.OLD_LANES),set(_operator.LANES)),
         'BASELINE_LANE_SCOPE')
    for timer in s['timers'].values():
        need(type(timer) is dict and set(timer) == {'enabled','active','lastTrigger'} and
             type(timer['enabled']) is bool and type(timer['active']) is bool and
             type(timer['lastTrigger']) is str, 'TIMER_STATE_UNSUPPORTED')
    expected_pins = {'manifest':s['source']['manifest'],'config':s['config']}
    need(s['pins']['disk'] == expected_pins and set(s['pins']['loaded']) == set(_operator.LANES)
         and all(p == expected_pins for p in s['pins']['loaded'].values()), 'BASELINE_PINS_INVALID')
    need(all(s['source'][k] is True for k in
             ('liveCommittedExact','closureExact','observedIndexLiveExact')), 'BASELINE_SOURCE_INVALID')
    need(s['lease'] is None, 'EXISTING_LEASE')
    marker = str(Path(config['markerPath']).relative_to(config['repo']))
    need(base['private_catalog'].get('repo:'+marker,{}).get('type','ABSENT') == 'ABSENT',
         'PRODUCTION_MARKER_BUSY')
    need(s['freeBytes'] > _operator.RESERVE + plan.backup_upper_bytes, 'CAPACITY_INSUFFICIENT')
    _operator._idle(s)
    return d

class _Boundary:
    def __init__(self,session,actions=None,sequence=0):
        self.session=session
        self._actions=None if actions is None else tuple(copy.deepcopy(tuple(actions)))
        self._cursor=0
        self._sequence=sequence
        self._pending=None
    def check_intent(self,intent):
        """Root-owned, mutation-before check of the sealed dispatch row.

        The backend is allowed to construct and durably append the INTENT, but
        it cannot cross the observation/mutation boundary until this check has
        matched the independently frozen table.  An INTENT-only interruption
        deliberately leaves ``_pending`` set and is never adopted or retried.
        """
        need(self._actions is not None and self._pending is None and
             self._cursor < len(self._actions),'CLOSED_ACTION_SEQUENCE_INVALID')
        expected=self._actions[self._cursor]
        need(type(intent) is dict and intent.get('sequence')==self._sequence+1 and
             intent.get('kind')==(expected if type(expected) is str else expected.get('kind')) and
             _freeze(intent.get('action'))==_freeze(expected),
             'CLOSED_ACTION_SEQUENCE_INVALID')
        self._pending=(intent['sequence'],intent.get('intentSha256'))
    def prove_outcome(self,outcome):
        need(self._pending==(outcome.get('sequence'),outcome.get('intentSha256')),
             'CLOSED_ACTION_SEQUENCE_INVALID')
        self._sequence=outcome['sequence']; self._cursor+=1; self._pending=None
    def complete(self):
        need(self._actions is not None and self._pending is None and
             self._cursor==len(self._actions),'CLOSED_ACTION_SEQUENCE_INVALID')
    def check(self,expected,phase,permit,lease,stage,*,lease_mode):
        self.session._check_frozen(permit)
        document = _complete(expected)
        _phase_matches(document, phase, self.session.release['id'])
        if lease_mode in ('guard','marker'):
            need(document['snapshot']['lease'] is not None and
                 document['snapshot']['lease']['state'] == lease_mode, 'LEASE_PHASE_MISMATCH')
            need(lease.check(lease_mode == 'marker') is True, 'LEASE_CHECK_NOT_PROVEN')
        elif lease_mode in ('none','released'):
            need(document['snapshot']['lease'] is None and
                 (lease is None or lease.fd is None and lease.marker_fd is None),
                 'LEASE_NOT_RELEASED')
            need(not os.path.lexists(self.session.config['markerPath']), 'PRODUCTION_MARKER_BUSY')
        else:
            raise Refused('LEASE_MODE_INVALID')
        actual=self.session.collector.observe(phase)
        actual_document = _complete(actual)
        need(_guard._semantic(actual_document)==_guard._semantic(document),'FULL_CAPTURE_DRIFT')
        # The canonical idle function remains untouched.  Feed it a private
        # view with only the independently proven, exact owned rows removed;
        # the complete documents above retain and compare every observation.
        idle=copy.deepcopy(actual_document['snapshot'])
        if lease_mode in ('guard','marker'):
            delta=getattr(lease,'guard_delta',None)
            need(type(delta) is dict and
                 actual_document['private_observations']['kernelLocks']==delta['afterKernel'],
                 'OWNED_IDLE_DELTA_INVALID')
            idle['lease']=None
            if lease_mode == 'marker':
                marker=getattr(lease,'marker_delta',None)
                need(type(marker) is dict and
                     actual_document['snapshot']['writers']==marker['afterWriters'],
                     'OWNED_IDLE_DELTA_INVALID')
                # Remove the marker FD row, then the guard row, in that order.
                idle['writers']=copy.deepcopy(marker['beforeWriters'])
                need(idle['writers']==delta['afterWriters'],'OWNED_IDLE_DELTA_INVALID')
            else:
                need(idle['writers']==delta['afterWriters'],'OWNED_IDLE_DELTA_INVALID')
            idle['writers']=copy.deepcopy(delta['beforeWriters'])
            idle['writers']['excludedOwnLease']=None
        _operator._idle(idle)
        self.session._check_frozen(permit)

class NativeSession:
    def __init__(self,*,config,release,plan,request,gate,collector,backend,operation='apply',monotonic=time.monotonic):
        self.config,self.release=config,release; self.plan,self.request=plan,copy.deepcopy(request)
        self.gate,self.collector,self.backend=gate,collector,backend; self.operation,self.monotonic=operation,monotonic
        self._plan_frozen=_freeze(_plan_dict(plan)); self._request_frozen=_freeze(request); self._release_frozen=_freeze(dict(release))
        self._config_frozen = _freeze(dict(config))
        self._issued = {}
    def _check_frozen(self,permit):
        need(_freeze(_plan_dict(self.plan))==self._plan_frozen and _freeze(self.request)==self._request_frozen and _freeze(dict(self.release))==self._release_frozen and _freeze(dict(self.config))==self._config_frozen,'SESSION_BINDING_MUTATED')
        need(isinstance(permit, Permit) and id(permit) in self._issued and
             _freeze(permit.bindings) == self._request_frozen and
             type(permit.expires_monotonic) in (int,float) and
             math.isfinite(permit.expires_monotonic) and
             permit.expires_monotonic == self._issued[id(permit)], 'RELEASE_PERMIT_INVALID')
        now = self.monotonic()
        need(type(now) in (int,float) and not isinstance(now,bool) and math.isfinite(now) and
             now < permit.expires_monotonic, 'PERMIT_EXPIRED')
        self.gate.revalidate(permit,self.request)
    def authorize(self):
        permit=self.gate.authorize(copy.deepcopy(self.request))
        need(isinstance(permit,Permit) and _freeze(permit.bindings)==self._request_frozen and type(permit.expires_monotonic) in (int,float) and not isinstance(permit.expires_monotonic,bool) and math.isfinite(permit.expires_monotonic),'RELEASE_PERMIT_INVALID')
        self._issued[id(permit)] = permit.expires_monotonic
        self._check_frozen(permit); return permit
    def capture_full(self,phase=None):
        phase=self.collector.initial_phase() if phase is None else copy.deepcopy(phase); cap=self.collector.observe(phase); doc=capture_document(cap)
        _complete(cap); _phase_matches(doc,phase,self.release['id'])
        return cap,phase
    def inspect(self): return self.collector.inspect()
    def _replay(self,tx,before,phase,result,boundary=None):
        need(type(result) is dict and set(result) == {'expected','phase','outcomes','status'} and
             result['status'] in ('DONE','HELD_REQUIRES_OWNER') and
             type(result['outcomes']) is list and
             (bool(result['outcomes']) or result['status']=='HELD_REQUIRES_OWNER'),
             'STEP_RESULT_INVALID')
        expected,projected,last=before,phase,phase['sequence']
        for outcome in result['outcomes']:
            need(type(outcome) is dict and set(outcome) == {'schema','transaction','sequence',
                 'intentSha256','kind','beforeSubject','effects','proof','status'} and
                 outcome['schema'] == 'friday-native-outcome/v1' and outcome['status'] == 'DONE',
                 'OUTCOME_SCHEMA_INVALID')
            need(type(outcome['sequence']) is int and outcome['sequence']==last+1,
                 'OUTCOME_SEQUENCE_INVALID')
            need(outcome['transaction'] == tx['id'] and
                 outcome['beforeSubject'] == projected['expectedCaptureSubject'],
                 'OUTCOME_BINDING_INVALID')
            intent=self.backend.read_intent(tx,outcome['sequence'],outcome['intentSha256'])
            need(type(intent) is dict and intent.get('schema') == 'friday-native-intent/v1' and
                 intent.get('transaction') == tx['id'] and intent.get('sequence') == outcome['sequence'] and
                 intent.get('kind') == outcome['kind'] and intent.get('beforeSubject') == outcome['beforeSubject'] and
                 intent.get('intentSha256') == outcome['intentSha256'] and
                 _guard._digest({k:v for k,v in intent.items() if k != 'intentSha256'}) == outcome['intentSha256'],
                 'SEALED_INTENT_BINDING_INVALID')
            expected,projected=self.backend.predict(expected,projected,intent,outcome); last+=1
            _complete(expected); _phase_matches(capture_document(expected),projected,self.release['id'])
            if boundary is not None: boundary.prove_outcome(outcome)
        need(result['expected'] is not None and result['phase'] is not None and
             _freeze(capture_document(expected))==_freeze(capture_document(result['expected'])) and
             _freeze(projected)==_freeze(result['phase']),'STEP_REPLAY_MISMATCH')
        return expected,projected

    def _final(self, expected, phase):
        doc = _complete(expected); _phase_matches(doc,phase,self.release['id']); s=doc['snapshot']
        source=self.release['source']; pins={'manifest':source['manifestRef']['sha256'],
                                             'config':self.plan.target_config}
        need(s['repo']['head'] == self.plan.target and s['source']['manifest'] == pins['manifest']
             and s['source']['pins'] == source['pins'] and s['source']['exports'] == source['exports']
             and all(s['source'][k] is True for k in
                 ('liveCommittedExact','closureExact','observedIndexLiveExact')), 'FINAL_SOURCE_INVALID')
        need(s['config'] == self.plan.target_config and s['pins']['disk'] == pins and
             set(s['pins']['loaded']) == set(_operator.LANES) and
             all(v == pins for v in s['pins']['loaded'].values()), 'FINAL_PINS_INVALID')
        for name in _operator.INSTALL_UNITS:
            key='unit:'+str(Path(self.config['unitInstallDir'])/name)
            need(s['units'].get(key,{}).get('sha256') == self.plan.unit_shas[name], 'FINAL_UNIT_INVALID')
        need(set(s['timers']) == set(_operator.LANES) and
             all(s['timers'][lane] == self.plan.before['timers'][lane]
                 for lane in _operator.OLD_LANES) and
             s['timers'][_operator.DEADLINE]['enabled'] is self.plan.deadline_enabled and
             s['timers'][_operator.DEADLINE]['active'] is self.plan.deadline_active,
             'FINAL_TIMER_STATE_INVALID')
        need(s['protected'] == self.plan.before['protected'] and s['lease'] is None,
             'FINAL_PRESERVATION_INVALID')

    def _held(self, transaction):
        return {'status':'HELD_REQUIRES_OWNER','transaction':transaction}

    def _restore_binding(self, transaction):
        need(self.operation == 'restore' and type(transaction) is str and
             re.fullmatch('[a-f0-9]{64}', transaction) is not None and
             self.request.get('operation') == 'restore' and
             self.request.get('transaction') == transaction and
             self.request.get('releaseId') == self.release['id'] and
             self.request.get('planDigest') == self.release['planDigest'],
             'RESTORE_TRANSACTION_INVALID')

    def _restore_history(self, transaction):
        """Use authenticated original history, never a mutable checkpoint."""
        self._restore_binding(transaction)
        history = self.backend._verified_history(transaction)
        need(type(history) is dict and history.get('transaction') == transaction and
             history.get('releaseId') == self.release['id'] and
             history.get('planDigest') == self.release['planDigest'] and
             type(history.get('applyEnvelopeBytes')) is bytes and
             _sha(history['applyEnvelopeBytes']) == self.release['planFileSha256'],
             'RESTORE_RELEASE_BINDING')
        original = _complete(history['baseline'])
        approved = _complete(self.release['baseline'])
        need(_guard._semantic(original) ==
             _guard._semantic(approved) and
             _freeze(approved['snapshot']) == _freeze(self.plan.before),
             'RESTORE_BASELINE_BINDING')
        _phase_matches(_complete(history['expected']), history['phase'], self.release['id'])
        return history

    def _finish_restore(self, transaction, history, result, permit, lease):
        if (result.get('status') == 'HELD_REQUIRES_OWNER' and not result.get('outcomes') and
                result.get('expected') is None and result.get('phase') is None):
            return self._held(transaction)
        expected, phase = self._replay({'id':transaction}, history['expected'],
                                       history['phase'], result)
        if result['status'] != 'DONE': return self._held(transaction)
        _Boundary(self).check(expected, phase, permit, lease, 'restored', lease_mode='released')
        target = self.backend.derive_restore_target(transaction, history)
        need(_guard._semantic(capture_document(expected)) ==
             _guard._semantic(capture_document(target)),
             'RESTORE_BASELINE_MISMATCH')
        self.backend.seal_restore(transaction, expected, history)
        self.backend.close_originals()
        return {'status':'RESTORED','transaction':transaction}

    def _recover(self, transaction, lease):
        """Acquire separate restoration authority; an apply Permit cannot restore."""
        try:
            modules=_modules(); trust=modules['native_trust']
            request=trust.derive_request(self.plan, plan_file_sha256=self.release['planFileSha256'],
                release=self.release, operation='restore', transaction=transaction,
                contracts=_contracts())
            session=NativeSession(config=self.config,release=self.release,plan=self.plan,
                request=request,gate=self.gate,collector=self.collector,backend=self.backend,
                operation='restore',monotonic=self.monotonic)
            session._restore_binding(transaction)
            permit=session.authorize()
            history=session._restore_history(transaction)
            result=self.backend.recover({'id':transaction},permit,lease,boundary=_Boundary(session))
            return session._finish_restore(transaction,history,result,permit,lease)
        except Exception:
            return self._held(transaction)
    def execute(self):
        need(self.operation=='apply','SESSION_OPERATION_MISMATCH'); validate_plan(self.plan,self.release,self.config); permit=self.authorize()
        normal = closed_actions(self.plan)
        need(_freeze(list(self.backend.actions(self.plan))) == _freeze(list(normal)),
             'CLOSED_ACTION_SEQUENCE_INVALID')
        baseline,phase=self.capture_full(); need(_guard._semantic(capture_document(baseline))==_guard._semantic(capture_document(self.release['baseline'])),'APPROVED_BASELINE_DRIFT')
        actions=('guard-acquire','prepare-backup','marker-publish')+normal+('commit-seal','marker-release','guard-close')
        boundary=_Boundary(self,actions,phase['sequence']); tx=None; lease=None
        try:
            boundary.check(baseline,phase,permit,None,'begin',lease_mode='none')
            tx=self.backend.begin(self.plan,baseline,{'apply':permit},boundary=boundary); owner=self.config['owner']
            lease=self.backend.checked_lease(tx,self.plan,owner['uid'],owner['gid'],_guard._digest(self.release['source'])); expected=baseline
            for action in actions:
                self._check_frozen(permit); before,old=expected,phase
                result=self.backend.step(tx,expected,phase,action,{'apply':permit},lease,boundary)
                expected,phase=self._replay(tx,before,old,result,boundary)
                if result['status'] != 'DONE': return self._held(tx['id'])
            boundary.complete()
            boundary.check(expected,phase,permit,lease,'final',lease_mode='released')
            self._final(expected,phase)
            self.backend.close_originals()
            return {'status':'COMMITTED','transaction':tx['id']}
        except Exception:
            transaction=tx['id'] if tx else self.backend.pending_transaction()
            if transaction is None: raise
            return self._recover(transaction,lease)
    def restore(self,transaction):
        self._restore_binding(transaction); permit=self.authorize(); owner=self.config['owner']
        history=self._restore_history(transaction)
        lease=self.backend.restore_lease(transaction,owner['uid'],owner['gid'],_guard._digest(self.release['source']))
        result=self.backend.restore_owned(transaction,permit,lease,boundary=_Boundary(self))
        return self._finish_restore(transaction,history,result,permit,lease)

def _contracts():
    modules=globals().get('_PINNED_NATIVE_MODULES',{})
    return SimpleNamespace(Plan=Plan,Permit=Permit,Capture=Capture,Refused=Refused,guard=_guard,
        collector=_collector,operator=_operator,native_systemd=modules.get('native_systemd'))
def host_session(release_id,plan_bytes,operation='apply',transaction=None):
    modules=_modules(); contracts=_contracts(); trust=modules['native_trust']; cm=modules['native_capture']; tm=modules['native_transaction']
    config=trust.load_host_config(contracts=contracts)
    if operation=='restore':
        loaded=tm.NativeBackend.load_transaction(config,contracts,transaction)
        need(loaded['releaseId'] == release_id, 'RESTORE_RELEASE_BINDING')
        original=loaded['applyEnvelopeBytes']; release=trust.verify_release(config,release_id,original,contracts=contracts); plan_doc=json.loads(original)['plan']
    else:
        release=trust.verify_release(config,release_id,plan_bytes,contracts=contracts); plan_doc=json.loads(plan_bytes)['plan']
    plan=Plan(**{**plan_doc,'changed_paths':tuple(plan_doc['changed_paths'])})
    request=trust.derive_request(plan,plan_file_sha256=release['planFileSha256'],release=release,operation=operation,transaction=transaction,contracts=contracts)
    gate=trust.TrustedGate(config,contracts,release); collector=cm.NativeCapture(dict(config),contracts,dict(release)); backend=tm.NativeBackend(dict(config),contracts,release,collector)
    return NativeSession(config=config,release=release,plan=plan,request=request,gate=gate,collector=collector,backend=backend,operation=operation)
