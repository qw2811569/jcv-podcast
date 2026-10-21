"""Trusted composition and orchestration for the native Friday operator."""
from __future__ import annotations
import copy, hashlib, json, math, re, time
from pathlib import Path
from types import ModuleType, SimpleNamespace

def _sha(raw): return hashlib.sha256(raw).hexdigest()
def need(ok, code):
    if not ok: raise Refused(code)
def _modules():
    m=globals().get('_PINNED_NATIVE_MODULES'); r=globals().get('_BOOTSTRAP_RECHECK')
    if type(m) is not dict or not callable(r) or not all(x in m for x in ('native_trust','native_capture','native_transaction')):
        raise RuntimeError('NATIVE_TRUST_WIRING_NOT_PROVISIONED')
    r(); return m
def _original(name, relative):
    bundle=globals().get('_VERIFIED_BUNDLE')
    raw=(bundle['source/'+relative] if bundle is not None else
         (Path(__file__).resolve().parent/'source'/relative).read_bytes())
    import sys
    mod=ModuleType(name); mod.__file__='<verified:'+relative+'>'; sys.modules[name]=mod
    exec(compile(raw,mod.__file__,'exec'),mod.__dict__); return mod
_operator=_original('_b3_native_operator','friday-r13-operator/friday_operator.py')
_collector=_original('_b3_native_collector','friday-r14-collector/native_collector.py')
_guard=_original('_b3_native_guard','friday-r15-bridge/capture_guard.py')
Plan,Permit,Capture,Refused=_operator.Plan,_operator.Permit,_collector.Capture,_operator.Refused
SNAPSHOT_KEYS,COVERAGE=_operator.SNAPSHOT_KEYS,_operator.COVERAGE

def capture_document(value):
    doc=_guard._capture(value); _guard._validate(doc); return doc
def _freeze(value): return json.dumps(value,sort_keys=True,separators=(',',':'),ensure_ascii=True,allow_nan=False).encode()
def _plan_dict(plan):
    need(isinstance(plan,Plan),'PLAN_TYPE'); d=copy.deepcopy(vars(plan)); d['changed_paths']=list(d['changed_paths']); return d

def validate_plan(plan, release, config):
    d=_plan_dict(plan)
    need(set(d)=={'before','target','package_sha','operator_sha','reviewed_plan_sha','target_config','unit_shas','changed_paths','backup_upper_bytes','lease_token','deadline_enabled','deadline_active'},'PLAN_FIELDS')
    _operator._validate_plan(plan); source=release['source']
    need(d['target']==source['head'],'PLAN_TARGET_BINDING')
    need(d['package_sha']==source['artifactRef']['sha256'],'PLAN_PACKAGE_BINDING')
    need(d['reviewed_plan_sha']==release['reviewedPlanRef']['sha256'],'PLAN_REVIEW_BINDING')
    need(d['target_config']==release['targetConfigRef']['sha256'],'PLAN_CONFIG_BINDING')
    need(d['unit_shas']=={k:v['sha256'] for k,v in release['unitRefs'].items()},'PLAN_UNIT_BINDING')
    candidates={r['sha256'] for r in source['nativeRows'] if r['path'].endswith('native_adapter.py')}
    need(d['operator_sha'] in candidates,'PLAN_OPERATOR_BINDING')
    base=capture_document(release['baseline'])
    need(d['before']==base['snapshot'],'PLAN_BASELINE_BINDING')
    need(d['backup_upper_bytes']>0 and len(set(d['changed_paths']))==len(d['changed_paths']),'PLAN_MUTATION_SCOPE')
    need(re.fullmatch(r'[A-Za-z0-9._:-]{16,256}',d['lease_token'] or '') is not None,'PLAN_NONCE_BINDING')
    return d

class _Boundary:
    def __init__(self,session): self.session=session
    def check(self,expected,phase,permit,lease,stage,*,lease_mode):
        self.session._check_frozen(permit)
        if lease_mode=='guard': lease.check(False)
        elif lease_mode=='marker': lease.check(True)
        elif lease_mode not in ('none','released'): raise Refused('LEASE_MODE_INVALID')
        actual=self.session.collector.observe(phase)
        need(_guard._semantic(capture_document(actual))==_guard._semantic(capture_document(expected)),'FULL_CAPTURE_DRIFT')

class NativeSession:
    def __init__(self,*,config,release,plan,request,gate,collector,backend,operation='apply',monotonic=time.monotonic):
        self.config,self.release=config,release; self.plan,self.request=plan,copy.deepcopy(request)
        self.gate,self.collector,self.backend=gate,collector,backend; self.operation,self.monotonic=operation,monotonic
        self._plan_frozen=_freeze(_plan_dict(plan)); self._request_frozen=_freeze(request); self._release_frozen=_freeze(dict(release))
    def _check_frozen(self,permit):
        need(_freeze(_plan_dict(self.plan))==self._plan_frozen and _freeze(self.request)==self._request_frozen and _freeze(dict(self.release))==self._release_frozen,'SESSION_BINDING_MUTATED')
        self.gate.revalidate(permit,self.request)
    def authorize(self):
        permit=self.gate.authorize(copy.deepcopy(self.request))
        need(isinstance(permit,Permit) and permit.bindings==self.request and type(permit.expires_monotonic) in (int,float) and not isinstance(permit.expires_monotonic,bool) and math.isfinite(permit.expires_monotonic),'RELEASE_PERMIT_INVALID')
        self._check_frozen(permit); return permit
    def capture_full(self,phase=None):
        phase=self.collector.initial_phase() if phase is None else copy.deepcopy(phase); cap=self.collector.observe(phase); doc=capture_document(cap)
        need(not doc['contract_gaps'] and set(doc['snapshot']['coverage'])==set(COVERAGE) and all(doc['snapshot']['coverage'].values()),'D1_CAPTURE_INCOMPLETE')
        return cap,phase
    def inspect(self): return self.collector.inspect()
    def _replay(self,tx,before,phase,result):
        expected,projected,last=before,phase,phase['sequence']
        for outcome in result['outcomes']:
            need(outcome['sequence']==last+1,'OUTCOME_SEQUENCE_INVALID')
            intent=self.backend.read_intent(tx,outcome['sequence'],outcome['intentSha256'])
            expected,projected=self.backend.predict(expected,projected,intent,outcome); last+=1
        need(capture_document(expected)==capture_document(result['expected']) and projected==result['phase'],'STEP_REPLAY_MISMATCH')
        return expected,projected
    def execute(self):
        need(self.operation=='apply','SESSION_OPERATION_MISMATCH'); validate_plan(self.plan,self.release,self.config); permit=self.authorize()
        baseline,phase=self.capture_full(); need(_guard._semantic(capture_document(baseline))==_guard._semantic(capture_document(self.release['baseline'])),'APPROVED_BASELINE_DRIFT')
        boundary=_Boundary(self); tx=self.backend.begin(self.plan,baseline,{'apply':permit},boundary=boundary); owner=self.config['owner']
        lease=self.backend.checked_lease(tx,self.plan,owner['uid'],owner['gid'],_guard._digest(self.release['source'])); expected=baseline
        actions=('guard-acquire','prepare-backup','marker-publish')+tuple(self.backend.actions(self.plan))+('commit-seal','marker-release','guard-close')
        for action in actions:
            self._check_frozen(permit); before,old=expected,phase
            result=self.backend.step(tx,expected,phase,action,{'apply':permit},lease,boundary); expected,phase=self._replay(tx,before,old,result)
            if result['status']!='DONE': return {'status':result['status'],'transaction':tx['id']}
        boundary.check(expected,phase,permit,lease,'final',lease_mode='released'); return {'status':'COMMITTED','transaction':tx['id']}
    def restore(self,transaction):
        need(self.operation=='restore' and transaction==self.request['transaction'],'RESTORE_TRANSACTION_INVALID'); permit=self.authorize(); owner=self.config['owner']
        lease=self.backend.restore_lease(transaction,owner['uid'],owner['gid'],_guard._digest(self.release['source']))
        return self.backend.restore_owned(transaction,permit,lease,boundary=_Boundary(self))

def _contracts(): return SimpleNamespace(Plan=Plan,Permit=Permit,Capture=Capture,Refused=Refused,guard=_guard,collector=_collector,operator=_operator)
def host_session(release_id,plan_bytes,operation='apply',transaction=None):
    modules=_modules(); contracts=_contracts(); trust=modules['native_trust']; cm=modules['native_capture']; tm=modules['native_transaction']
    config=trust.load_host_config(contracts=contracts)
    if operation=='restore':
        loaded=tm.NativeBackend.load_transaction(config,contracts,transaction); release_id=loaded['releaseId']; original=loaded['applyEnvelopeBytes']; release=trust.verify_release(config,release_id,original,contracts=contracts); plan_doc=json.loads(original)['plan']
    else:
        release=trust.verify_release(config,release_id,plan_bytes,contracts=contracts); plan_doc=json.loads(plan_bytes)['plan']
    plan=Plan(**{**plan_doc,'changed_paths':tuple(plan_doc['changed_paths'])})
    request=trust.derive_request(plan,plan_file_sha256=release['planFileSha256'],release=release,operation=operation,transaction=transaction,contracts=contracts)
    gate=trust.TrustedGate(config,contracts,release); collector=cm.NativeCapture(dict(config),contracts,dict(release)); backend=tm.NativeBackend(dict(config),contracts,release,collector)
    return NativeSession(config=config,release=release,plan=plan,request=request,gate=gate,collector=collector,backend=backend,operation=operation)
