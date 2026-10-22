import copy
import hashlib
import importlib.util
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import types
import unittest
from contextlib import redirect_stdout, redirect_stderr
from io import StringIO
from unittest import mock

HERE = pathlib.Path(__file__).resolve().parent

def load(name):
    spec = importlib.util.spec_from_file_location(name, HERE / (name + ".py"))
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module

n = load("native_adapter")
e = load("native_entry")


def complete_capture(*, evidence="NATIVE_READ_ONLY_UNREVIEWED", content=b"one"):
    row = {"type":"file", "mode":0o600, "uid":1001, "gid":1001,
           "bytes":len(content), "sha256":hashlib.sha256(content).hexdigest(),
           "dev":1, "ino":2}
    coverage = {key: True for key in n.COVERAGE}
    snapshot = {
        "identity":{"name":"fixture"}, "shared":{"check":"PASS"},
        "repo":{"head":"0"*40}, "source":{"closureExact":True},
        "config":"1"*64, "pins":{"disk":{},"loaded":{}},
        "dirty":{"entries":{"untracked":row}}, "runtime":{"untracked":row},
        "protected":{"p":"2"*64}, "units":{"u":row},
        "timers":{"t":{"enabled":False}}, "services":{"s":{"active":False}},
        "writers":{"proc":[],"cgroup":[],"gaps":[],"locks":[]},
        "lease":{"checked":True}, "coverage":coverage,
        "freeBytes":5*1024**3, "filesystem":1,
    }
    catalog = {"git:index":row, "repo:":row, "repo:untracked":row}
    observations = {"aliases":{}, "unitProperties":{"u":{"ActiveState":"inactive"}},
                    "cgroups":{}, "kernelLocks":[]}
    gaps = []
    receipt = {"schema":"friday-r14-collector/v1", "evidence":evidence,
               "at":"fixture", "policySha256":"3"*64,
               "snapshotSha256":n._guard._digest(snapshot),
               "catalogSha256":n._guard._digest({"catalog":catalog, **observations}),
               "entries":len(catalog), "contractGaps":gaps, "formal":False,
               "deployAllowed":False, "rootAuditSamples":4, "target":"4"*40}
    return n.Capture(snapshot, catalog, gaps, receipt, observations)


class Gate:
    def __init__(self, clock): self.clock = clock
    def authorize(self, request): return n.Permit(copy.deepcopy(request), self.clock()+60)

class NativeBackend: native = True


class NativeTests(unittest.TestCase):
    """SYNTHETIC composition tests; these are not native release evidence."""

    def plan(self):
        return n.Plan(before={}, target="0"*40, package_sha="1"*64,
            operator_sha="2"*64, reviewed_plan_sha="3"*64,
            target_config="4"*64, unit_shas={}, changed_paths=("a",),
            backup_upper_bytes=1, lease_token="fixture-nonce-0001",
            deadline_enabled=True, deadline_active=True)

    def test_canonical_contract_identity(self):
        self.assertIs(n.Plan, n._operator.Plan)
        self.assertIs(n.Permit, n._operator.Permit)
        self.assertIs(n.Capture, n._collector.Capture)
        self.assertEqual(set(n.SNAPSHOT_KEYS), set(n._guard.SNAPSHOT_KEYS))

    def test_production_factory_requires_bootstrap_injection(self):
        with self.assertRaisesRegex(RuntimeError, "NATIVE_TRUST_WIRING_NOT_PROVISIONED"):
            n.host_session("R1", b"{}")

    def test_authorize_freezes_plan_request_release_and_revalidates(self):
        request={"schema":"fixture"}; plan=self.plan(); release={"id":"R"}
        class Gate:
            def __init__(self): self.calls=0
            def authorize(self, value):
                self.calls += 1; return n.Permit(copy.deepcopy(value), 100)
            def revalidate(self, permit, value):
                self.calls += 1
                if permit.bindings != value: raise n.Refused("PERMIT_BINDING_MUTATED")
        gate=Gate()
        session=n.NativeSession(config={},release=release,plan=plan,request=request,
            gate=gate,collector=object(),backend=object(),monotonic=lambda:1)
        self.assertIsInstance(session.authorize(), n.Permit)
        self.assertEqual(gate.calls,2)
        plan.changed_paths=("foreign",)
        with self.assertRaisesRegex(n.Refused,"SESSION_BINDING_MUTATED"):
            session.authorize()

    def test_replay_uses_only_sealed_intent_and_rejects_sequence(self):
        plan=self.plan(); cap=complete_capture()
        phase=n._phase(n.capture_document(cap),'R',0)
        intent={'schema':'friday-native-intent/v1','transaction':'a'*64,'sequence':1,
                'kind':'fixture','action':'fixture','beforeSubject':phase['expectedCaptureSubject']}
        intent['intentSha256']=n._guard._digest(intent)
        class Backend:
            def read_intent(self,tx,seq,digest):
                self.read=(tx,seq,digest); return copy.deepcopy(intent)
            def predict(self,expected,old,intent,outcome):
                return expected,{**old,"sequence":intent["sequence"]}
        backend=Backend()
        class Gate: pass
        session=n.NativeSession(config={},release={"id":"R"},plan=plan,request={},
            gate=Gate(),collector=object(),backend=backend)
        result={"expected":cap,"phase":{**phase,"sequence":1},"status":"DONE","outcomes":[
            {"schema":"friday-native-outcome/v1","transaction":"a"*64,"sequence":1,
             "intentSha256":intent['intentSha256'],"kind":"fixture","beforeSubject":phase['expectedCaptureSubject'],
             "effects":[],"proof":{},"status":"DONE"}]}
        self.assertEqual(session._replay({'id':'a'*64},cap,phase,result)[1]["sequence"],1)
        result["outcomes"][0]["sequence"]=2
        with self.assertRaisesRegex(n.Refused,"OUTCOME_SEQUENCE_INVALID"):
            session._replay({'id':'a'*64},cap,phase,result)

    def test_empty_held_prefix_is_identity_and_empty_done_is_rejected(self):
        cap=complete_capture(); phase=n._phase(n.capture_document(cap),'R',0)
        session=n.NativeSession(config={},release={'id':'R'},plan=self.plan(),request={},
            gate=object(),collector=object(),backend=object())
        result={'expected':cap,'phase':phase,'outcomes':[],'status':'HELD_REQUIRES_OWNER'}
        self.assertEqual(session._replay({'id':'a'*64},cap,phase,result),(cap,phase))
        with self.assertRaisesRegex(n.Refused,'STEP_RESULT_INVALID'):
            session._replay({'id':'a'*64},cap,phase,{**result,'status':'DONE'})
        changed=copy.deepcopy(cap); changed.snapshot['protected']['foreign']='f'*64
        changed.receipt['snapshotSha256']=n._guard._digest(changed.snapshot)
        with self.assertRaisesRegex(n.Refused,'STEP_REPLAY_MISMATCH'):
            session._replay({'id':'a'*64},cap,phase,{**result,'expected':changed})
        with self.assertRaisesRegex(n.Refused,'STEP_REPLAY_MISMATCH'):
            session._replay({'id':'a'*64},cap,phase,{**result,'expected':None,'phase':None})

    def test_root_intent_hook_authenticates_sealed_intent_before_cursor_advance(self):
        cap=complete_capture(); phase=n._phase(n.capture_document(cap),'R',7)
        sealed={}
        def make(sequence,kind,action,before=None):
            value={'schema':'friday-native-intent/v1','transaction':'a'*64,'sequence':sequence,'kind':kind,
                   'action':action,'beforeSubject':before or phase['expectedCaptureSubject'],'authority':{}}
            value['intentSha256']=n._guard._digest(value); sealed[(sequence,value['intentSha256'])]=copy.deepcopy(value)
            return value
        class Backend:
            def read_intent(self,tx,seq,digest): return copy.deepcopy(sealed[(seq,digest)])
            def predict(self,expected,old,intent,outcome): return expected,{**old,'sequence':intent['sequence']}
        session=n.NativeSession(config={},release={'id':'R'},plan=self.plan(),request={},
            gate=object(),collector=object(),backend=Backend())
        boundary=n._Boundary(session,('guard-acquire',{'kind':'unit','name':'approved.timer'}),cap,phase)
        first=make(8,'guard-acquire','guard-acquire')
        with self.assertRaisesRegex(n.Refused,'CLOSED_ACTION_SEQUENCE_INVALID'):
            boundary.check_intent(first)              # unbound transaction
        boundary.bind('a'*64)
        tampered=copy.deepcopy(first); tampered['beforeSubject']='f'*64
        with self.assertRaisesRegex(n.Refused,'CLOSED_ACTION_SEQUENCE_INVALID'):
            boundary.check_intent(tampered)           # returned object differs from the sealed one
        rehashed=copy.deepcopy(tampered); rehashed['intentSha256']=n._guard._digest(
            {k:v for k,v in rehashed.items() if k!='intentSha256'})
        with self.assertRaisesRegex(n.Refused,'CLOSED_ACTION_SEQUENCE_INVALID'):
            boundary.check_intent(rehashed)           # wrong beforeSubject even if self-consistent
        boundary.check_intent(first)
        with self.assertRaisesRegex(n.Refused,'CLOSED_ACTION_SEQUENCE_INVALID'):
            boundary.check_intent(first)              # pending INTENT is ambiguous, never adopted
        outcome={'schema':'friday-native-outcome/v1','transaction':'a'*64,'sequence':8,
                 'intentSha256':first['intentSha256'],'kind':'guard-acquire',
                 'beforeSubject':phase['expectedCaptureSubject'],'effects':[],'proof':{},'status':'DONE'}
        result={'expected':cap,'phase':{**phase,'sequence':8},'outcomes':[outcome],'status':'DONE'}
        self.assertEqual(boundary.accept({'id':'a'*64},result)[1]['sequence'],8)
        foreign=make(9,'unit',{'kind':'unit','name':'foreign.timer'})
        with self.assertRaisesRegex(n.Refused,'CLOSED_ACTION_SEQUENCE_INVALID'):
            boundary.check_intent(foreign)
        with self.assertRaisesRegex(n.Refused,'CLOSED_ACTION_SEQUENCE_INVALID'):
            boundary.complete()

    def test_held_prefix_is_verified_before_restore_returns_held(self):
        cap=complete_capture(); phase=n._phase(n.capture_document(cap),'R',0)
        intent={'schema':'friday-native-intent/v1','transaction':'a'*64,'sequence':1,
                'kind':'fixture','action':'fixture','beforeSubject':phase['expectedCaptureSubject']}
        intent['intentSha256']=n._guard._digest(intent)
        class Backend:
            calls=0
            def read_intent(self,tx,seq,digest): return copy.deepcopy(intent)
            def predict(self,expected,old,approved,outcome):
                self.calls+=1; return expected,{**old,'sequence':approved['sequence']}
        backend=Backend()
        session=n.NativeSession(config={},release={'id':'R'},plan=self.plan(),request={},
            gate=object(),collector=object(),backend=backend)
        outcome={'schema':'friday-native-outcome/v1','transaction':'a'*64,'sequence':1,
            'intentSha256':intent['intentSha256'],'kind':'fixture','beforeSubject':phase['expectedCaptureSubject'],
            'effects':[],'proof':{},'status':'DONE'}
        result={'expected':cap,'phase':{**phase,'sequence':1},'outcomes':[outcome],
                'status':'HELD_REQUIRES_OWNER'}
        self.assertEqual(session._finish_restore('a'*64,{'expected':cap,'phase':phase},
            result,object(),object()),{'status':'HELD_REQUIRES_OWNER','transaction':'a'*64})
        self.assertEqual(backend.calls,1)
        bad=copy.deepcopy(result); bad['outcomes'][0]['intentSha256']='0'*64
        with self.assertRaisesRegex(n.Refused,'SEALED_INTENT_BINDING_INVALID'):
            session._finish_restore('a'*64,{'expected':cap,'phase':phase},bad,object(),object())
        self.assertEqual(backend.calls,1)

    def test_capture_full_requires_canonical_complete_five_field_capture(self):
        cap=complete_capture()
        class Collector:
            def initial_phase(self): return n._phase(n.capture_document(cap),'R',0)
            def observe(self,phase): return cap
        session=n.NativeSession(config={},release={"id":"R"},plan=self.plan(),request={},
            gate=object(),collector=Collector(),backend=object())
        self.assertIs(session.capture_full()[0],cap)
        cap.contract_gaps=["foreign-gap"]; cap.receipt["contractGaps"]=cap.contract_gaps
        with self.assertRaisesRegex(n.Refused,"D1_CAPTURE_INCOMPLETE"):
            session.capture_full()

class RootBindingTests(unittest.TestCase):
    """SYNTHETIC approval data exercises the real root orchestration checks."""

    def approved(self):
        cap=complete_capture(evidence='SYNTHETIC'); s=cap.snapshot
        s.update(identity={'name':'private-vm','project':'fixture','instanceId':'42'},
            shared={'check':'PASS','revision':79,'stateSha256':'a'*64},
            repo={'head':'a'*40,'root':'/fixture','origin':n._operator.ORIGIN,
                  'uid':1001,'targetIsDescendant':True},
            source={'manifest':'b'*64,'pins':2,'exports':3,'liveCommittedExact':True,
                    'closureExact':True,'observedIndexLiveExact':True,'sourceDigest':'c'*64},
            protected={'protected-%d'%i:'d'*64 for i in range(6)},
            lease=None,freeBytes=8*1024**3)
        s['dirty']['aliases']={}
        pins={'manifest':s['source']['manifest'],'config':s['config']}
        s['pins']={'disk':pins,'loaded':{lane:copy.deepcopy(pins) for lane in n._operator.LANES}}
        s['timers']={lane:{'enabled':True,'active':i%2==0,'lastTrigger':'n/a'}
                     for i,lane in enumerate(n._operator.OLD_LANES)}
        s['services']={lane:{'active':False,'pid':0,'cgroupPids':[]}
                       for lane in n._operator.LANES}
        s['writers']['excludedOwnLease']=None
        cap.receipt['snapshotSha256']=n._guard._digest(s)
        config={'repo':'/fixture','origin':n._operator.ORIGIN,'owner':{'name':'fixture','uid':1001,'gid':1001},
                'identity':copy.deepcopy(s['identity']),'shared':{k:v for k,v in s['shared'].items() if k!='check'},
                'protected':copy.deepcopy(s['protected']),'markerPath':'/fixture/podcast/data/.production-tick.lock',
                'unitInstallDir':'/fixture/units'}
        plan=NativeTests().plan(); plan.before=copy.deepcopy(s); plan.target='b'*40
        plan.unit_shas={name:'e'*64 for name in n._operator.INSTALL_UNITS}
        release={'id':'R','baseline':n.capture_document(cap),'source':{'head':plan.target,
                 'artifactRef':{'sha256':plan.package_sha},'manifestRef':{'sha256':'f'*64},
                 'nativeRows':[{'path':'scripts/friday-operator/native_adapter.py','sha256':plan.operator_sha}],
                 'pins':2,'exports':3},'reviewedPlanRef':{'sha256':plan.reviewed_plan_sha},
                 'targetConfigRef':{'sha256':plan.target_config},
                 'unitRefs':{k:{'sha256':v} for k,v in plan.unit_shas.items()}}
        release['planDigest']=n._guard._digest(n._plan_dict(plan))
        return config,release,plan,cap

    def test_dynamic_target_uses_current_release_without_old_validator(self):
        config,release,plan,cap=self.approved()
        self.assertNotEqual(plan.target,n._operator.TARGET)
        with mock.patch.object(n._operator,'_validate_plan',side_effect=AssertionError('old target')) as old:
            self.assertEqual(n.validate_plan(plan,release,config),n._plan_dict(plan))
            old.assert_not_called()
        self.assertEqual(n.capture_document(release['baseline']),n.capture_document(cap))

    def test_each_reviewed_plan_binding_rejects_a_changed_value(self):
        mutations={'target':'c'*40,'package_sha':'9'*64,'operator_sha':'8'*64,
            'reviewed_plan_sha':'7'*64,'target_config':'6'*64,'unit_shas':{},
            'changed_paths':('../outside',),'backup_upper_bytes':True,
            'lease_token':'short','deadline_enabled':False,'deadline_active':False}
        for key,value in mutations.items():
            with self.subTest(field=key):
                config,release,plan,_=self.approved(); setattr(plan,key,value)
                release['planDigest']=n._guard._digest(n._plan_dict(plan))
                with self.assertRaises(n.Refused): n.validate_plan(plan,release,config)

    def test_closed_sequence_keeps_every_verify_and_original_timer_state(self):
        _,_,plan,_=self.approved(); actions=n.closed_actions(plan)
        self.assertEqual([a['lane'] for a in actions if a['kind']=='verify'],list(n._operator.LANES))
        self.assertEqual([a['name'] for a in actions if a['kind']=='unit'],list(n._operator.INSTALL_UNITS))
        self.assertEqual(actions[-1],{'kind':'timer','lane':n._operator.DEADLINE,'enabled':True,'active':True})
        for lane in n._operator.OLD_LANES:
            last=next(a for a in reversed(actions) if a.get('lane')==lane)
            self.assertEqual((last['enabled'],last['active']),
                (plan.before['timers'][lane]['enabled'],plan.before['timers'][lane]['active']))

    def test_empty_backend_cannot_commit_or_begin_a_transaction(self):
        config,release,plan,_=self.approved()
        class Gate:
            def authorize(self,request): return n.Permit(copy.deepcopy(request),100)
            def revalidate(self,permit,request): return permit
        backend=mock.Mock(); backend.actions.return_value=()
        session=n.NativeSession(config=config,release=release,plan=plan,request={},gate=Gate(),
            collector=object(),backend=backend,monotonic=lambda:1)
        with self.assertRaisesRegex(n.Refused,'CLOSED_ACTION_SEQUENCE_INVALID'): session.execute()
        backend.begin.assert_not_called()

    def test_expired_permit_refuses_even_if_the_synthetic_gate_does_not_check_time(self):
        class Gate:
            def authorize(self,request): return n.Permit(copy.deepcopy(request),1)
            def revalidate(self,permit,request): return permit
        session=n.NativeSession(config={},release={'id':'R'},plan=NativeTests().plan(),request={},gate=Gate(),
            collector=object(),backend=object(),monotonic=lambda:2)
        with self.assertRaisesRegex(n.Refused,'PERMIT_EXPIRED'): session.authorize()

    def test_configuration_mutation_cannot_change_the_running_session(self):
        class Gate:
            def authorize(self,request): return n.Permit(copy.deepcopy(request),10)
            def revalidate(self,permit,request): return permit
        session=n.NativeSession(config={'owner':{'uid':1001}},release={'id':'R'},
            plan=NativeTests().plan(),request={},gate=Gate(),collector=object(),backend=object(),
            monotonic=lambda:1)
        permit=session.authorize(); session.config['owner']['uid']=0
        with self.assertRaisesRegex(n.Refused,'SESSION_BINDING_MUTATED'): session._check_frozen(permit)

    def test_full_boundary_refuses_foreign_catalog_even_with_valid_recomputed_receipt(self):
        config,release,plan,expected=self.approved(); actual=copy.deepcopy(expected)
        actual.private_catalog['repo:untracked']['sha256']='9'*64
        actual.receipt['snapshotSha256']=n._guard._digest(actual.snapshot)
        actual.receipt['catalogSha256']=n._guard._digest(
            {'catalog':actual.private_catalog,**actual.private_observations})
        class Gate:
            def authorize(self,request): return n.Permit(copy.deepcopy(request),100)
            def revalidate(self,permit,request): return permit
        collector=mock.Mock(); collector.observe.return_value=actual
        session=n.NativeSession(config=config,release=release,plan=plan,request={},gate=Gate(),
            collector=collector,backend=object(),monotonic=lambda:1)
        permit=session.authorize(); phase=n._phase(n.capture_document(expected),'R',0)
        with self.assertRaisesRegex(n.Refused,'FULL_CAPTURE_DRIFT'):
            n._Boundary(session).check(expected,phase,permit,None,'before',lease_mode='none')

    def test_partial_coverage_and_false_phase_cannot_be_adopted(self):
        config,release,plan,expected=self.approved(); actual=copy.deepcopy(expected)
        actual.snapshot['coverage']['allEpisodes']=False
        actual.receipt['snapshotSha256']=n._guard._digest(actual.snapshot)
        class Gate:
            def authorize(self,request): return n.Permit(copy.deepcopy(request),100)
            def revalidate(self,permit,request): return permit
        collector=mock.Mock(); collector.observe.return_value=actual
        session=n.NativeSession(config=config,release=release,plan=plan,request={},gate=Gate(),
            collector=collector,backend=object(),monotonic=lambda:1)
        permit=session.authorize(); phase=n._phase(n.capture_document(expected),'R',0)
        with self.assertRaisesRegex(n.Refused,'D1_CAPTURE_INCOMPLETE'):
            n._Boundary(session).check(expected,phase,permit,None,'before',lease_mode='none')
        phase['expectedCaptureSubject']='f'*64
        collector.reset_mock()
        with self.assertRaisesRegex(n.Refused,'EXPECTED_PHASE_BINDING'):
            n._Boundary(session).check(expected,phase,permit,None,'before',lease_mode='none')
        collector.observe.assert_not_called()

    def test_owned_rows_are_retained_in_full_comparison_but_only_exact_rows_are_idle_subtracted(self):
        config,release,plan,expected=self.approved()
        lease_value={'state':'marker','transaction':'a'*64,'nonceSha256':'b'*64,
            'pid':os.getpid(),'startTicks':1,'bootId':'fixture','sourceSubject':'c'*64,
            'producer':{'path':'producer','fd':7},'marker':{'path':'marker','fd':8}}
        lock={'type':'FLOCK','scope':'ADVISORY','access':'WRITE','pid':os.getpid(),
              'inodeKey':'00:00:42','start':'0','end':'EOF'}
        process={'pid':os.getpid(),'startTicks':'1','laneProcess':False,
                 'writePathShas':['d'*64],'cgroupSha':'e'*64}
        base_writers=copy.deepcopy(expected.snapshot['writers'])
        guard_writers=copy.deepcopy(base_writers); guard_writers['locks']=['podcast/.tmp/post-close/producer.lock']
        guard_writers['excludedOwnLease']={**lease_value,'state':'guard','marker':None}
        marker_writers=copy.deepcopy(guard_writers); marker_writers['proc']=[process]
        marker_writers['excludedOwnLease']=lease_value
        expected.snapshot['lease']=copy.deepcopy(lease_value); expected.snapshot['writers']=marker_writers
        expected.private_observations['kernelLocks']=[lock]
        expected.receipt['snapshotSha256']=n._guard._digest(expected.snapshot)
        expected.receipt['catalogSha256']=n._guard._digest(
            {'catalog':expected.private_catalog,**expected.private_observations})
        phase=n._phase(n.capture_document(expected),'R',1)
        class Lease:
            fd=7; marker_fd=8
            guard_delta={'beforeWriters':base_writers,'afterWriters':guard_writers,
                         'beforeKernel':[],'afterKernel':[lock],'kernelLock':lock}
            marker_delta={'beforeWriters':guard_writers,'afterWriters':marker_writers,
                          'process':process}
            def check(self,marker,expected=None): return True
        class Gate:
            def authorize(self,request): return n.Permit(copy.deepcopy(request),100)
            def revalidate(self,permit,request): return permit
        collector=mock.Mock(); collector.observe.return_value=copy.deepcopy(expected)
        session=n.NativeSession(config=config,release=release,plan=plan,request={},gate=Gate(),
            collector=collector,backend=object(),monotonic=lambda:1)
        permit=session.authorize()
        n._Boundary(session).check(expected,phase,permit,Lease(),'after:marker',lease_mode='marker')
        foreign=copy.deepcopy(expected); foreign.snapshot['writers']['proc'].append(
            {**process,'writePathShas':['f'*64]})
        foreign.receipt['snapshotSha256']=n._guard._digest(foreign.snapshot)
        collector.observe.return_value=foreign
        with self.assertRaisesRegex(n.Refused,'FULL_CAPTURE_DRIFT'):
            n._Boundary(session).check(expected,phase,permit,Lease(),'after:marker',lease_mode='marker')


    def test_restore_capacity_uses_existing_semantics_and_keeps_approved_plan_exact(self):
        config,release,plan,approved=self.approved()
        envelope=b'SYNTHETIC approved apply envelope'
        release['planFileSha256']=hashlib.sha256(envelope).hexdigest()
        original=copy.deepcopy(approved)
        original.snapshot['freeBytes']-=4096
        original.receipt['snapshotSha256']=n._guard._digest(original.snapshot)
        ref='a'*64
        history={'transaction':ref,'releaseId':'R','planDigest':release['planDigest'],
                 'applyEnvelopeBytes':envelope,'baseline':original,'expected':original,
                 'phase':n._phase(n.capture_document(original),'R',0)}
        backend=mock.Mock(); backend._verified_history.return_value=history
        session=n.NativeSession(config=config,release=release,plan=plan,
            request={'operation':'restore','transaction':ref,'releaseId':'R','planDigest':release['planDigest']},
            gate=object(),collector=object(),backend=backend,operation='restore')
        self.assertIs(session._restore_history(ref),history)
        original.private_catalog['repo:untracked']['sha256']='9'*64
        original.receipt['snapshotSha256']=n._guard._digest(original.snapshot)
        original.receipt['catalogSha256']=n._guard._digest(
            {'catalog':original.private_catalog,**original.private_observations})
        with self.assertRaisesRegex(n.Refused,'RESTORE_BASELINE_BINDING'):
            session._restore_history(ref)
        history['baseline']=copy.deepcopy(approved)
        session.plan.before['freeBytes']-=1
        with self.assertRaisesRegex(n.Refused,'RESTORE_BASELINE_BINDING'):
            session._restore_history(ref)


class EntryTests(unittest.TestCase):
    """Pure bootstrap checks do not grant a native release or require CI sudo."""

    def fixture_bundle(self):
        original = (HERE / "SOURCE.json").read_bytes()
        raws = {"SOURCE.json": original}
        for row in json.loads(original)["files"]:
            raws["source/" + row["path"]] = (HERE / "source" / row["path"]).read_bytes()
        # These fixture bytes must never execute, even when a manifest is valid.
        for name in e.NATIVE_FILES:
            raws[name] = b'raise RuntimeError("UNTRUSTED_FIXTURE_EXECUTED")\n'
        rows = [{"path": name, "bytes": len(raws[name]),
                 "sha256": e.sha(raws[name])} for name in sorted(e.NATIVE_FILES)]
        manifest = {"schema": "friday-native-source/v1", "files": rows,
                    "sourceManifest": "SOURCE.json", "sourceManifestSha256": e.SOURCE_SHA256,
                    "sourceFiles": 28,
                    "sourceRowsSha256": e.sha(json.dumps(json.loads(original)["files"],
                        sort_keys=True, separators=(",", ":")).encode())}
        raws["NATIVE-SOURCE.json"] = json.dumps(manifest).encode()
        return raws

    def test_pure_closure_validates_without_executing_any_source(self):
        self.assertIsNone(e.validate_bundle(self.fixture_bundle()))

    def test_closure_rejects_missing_extra_and_drifted_code(self):
        for name in ("native_trust.py", "native_capture.py", "native_transaction.py", "native_systemd.py"):
            with self.subTest(name=name):
                raws = self.fixture_bundle()
                del raws[name]
                with self.assertRaisesRegex(e.EntryRefused, "BOOTSTRAP_CLOSURE_SCOPE"):
                    e.validate_bundle(raws)
        raws = self.fixture_bundle()
        raws["surprise.py"] = b"raise SystemExit(0)"
        with self.assertRaisesRegex(e.EntryRefused, "BOOTSTRAP_CLOSURE_SCOPE"):
            e.validate_bundle(raws)
        for name in ("native_adapter.py", next(k for k in raws if k.startswith("source/"))):
            broken = self.fixture_bundle()
            broken[name] += b"# drift\n"
            with self.assertRaisesRegex(e.EntryRefused, "VERIFIED_SOURCE_BYTES_DRIFT"):
                e.validate_bundle(broken)

    def test_original_synthetic_manifest_cannot_self_promote(self):
        raws = self.fixture_bundle()
        original = json.loads(raws["SOURCE.json"])
        original["nativeAllowed"] = True
        raws["SOURCE.json"] = json.dumps(original).encode()
        with self.assertRaisesRegex(e.EntryRefused, "ORIGINAL_SOURCE_DRIFT"):
            e.validate_bundle(raws)

    def test_strict_json_rows_and_cli_reject_ambiguity(self):
        for raw in (b'{"x":1,"x":2}', b'{"x":NaN}', b'{"x":Infinity}'):
            with self.assertRaises(e.EntryRefused):
                e.strict_json(raw)
        with self.assertRaises(e.EntryRefused):
            e.source_rows([{"path": "module.py", "bytes": True, "sha256": "0" * 64}])
        for name in ("../x", "/absolute", "x//y", "x\\y"):
            with self.assertRaises(e.EntryRefused):
                e.source_rows([{"path": name, "bytes": 0, "sha256": "0" * 64}])
        with redirect_stderr(StringIO()), self.assertRaises(SystemExit) as stopped:
            e.parser().parse_args(["apply", "--plan", "/p", "--plan-sha256", "0" * 64,
                                   "--release", "R1", "--runner", "anything"])
        self.assertEqual(stopped.exception.code, 2)

    def test_no_follow_read_and_root_custody_refusal(self):
        with tempfile.TemporaryDirectory(prefix="native-entry-") as td:
            root = pathlib.Path(td)
            plain = root / "input"
            plain.write_bytes(b"private input")
            self.assertEqual(e.read_regular(plain)[0], b"private input")
            alias = root / "alias"
            alias.symlink_to(plain)
            with self.assertRaises(OSError):
                e.read_regular(alias)
            with self.assertRaises(e.EntryRefused):
                e.read_regular(plain, trusted=True)

    def test_extra_authorization_refuses_before_native_code_load(self):
        with tempfile.TemporaryDirectory(prefix="native-envelope-") as td:
            plan = pathlib.Path(td) / "plan.json"
            plan.write_text(json.dumps({"release": "R1", "plan": {},
                                        "authorization": {"accepted": True}}))
            output = StringIO()
            with mock.patch.object(e, "verified_modules") as loader, redirect_stdout(output):
                result = e.main(["apply", "--plan", str(plan), "--plan-sha256",
                                 e.sha(plan.read_bytes()), "--release", "R1"])
            self.assertEqual(result, 3)
            loader.assert_not_called()
            self.assertEqual(json.loads(output.getvalue())["reason"], "REQUEST_ENVELOPE_SCHEMA")

    def test_verified_closure_injects_read_only_bootstrap_provenance(self):
        """R4: explicit trusted-closure fixture (root custody replaced); the
        stub modules only capture what verified_modules gives them."""
        raws = self.fixture_bundle()
        for name in e.NATIVE_FILES:
            raws[name] = b"CAPTURED = _BOOTSTRAP_PROVENANCE\n"
        manifest = json.loads(raws["NATIVE-SOURCE.json"])
        manifest["files"] = [{"path": name, "bytes": len(raws[name]), "sha256": e.sha(raws[name])}
                             for name in sorted(e.NATIVE_FILES)]
        raws["NATIVE-SOURCE.json"] = json.dumps(manifest).encode()
        root = e.ARTIFACTS / "fixture"
        bootstrap = json.dumps({"schema": "friday-native-bootstrap/v1", "artifactRoot": str(root),
            "files": [{"path": k, "bytes": len(v), "sha256": e.sha(v)} for k, v in sorted(raws.items())]}).encode()
        files = {str(root / k): v for k, v in raws.items()}; files[str(e.BOOTSTRAP)] = bootstrap
        witness = {path: (1, index, 0o100644, 0, 0, len(raw), 5, 6) for index, (path, raw) in enumerate(sorted(files.items()))}
        reader = lambda path, *, trusted=False: (files[str(path)], witness[str(path)])
        with mock.patch.object(e, "read_regular", reader), \
             mock.patch.dict(e.__dict__, {"__file__": str(root / "native_entry.py")}):
            modules = e.verified_modules()
        captured = modules["native_adapter"].CAPTURED
        self.assertTrue(all(modules[name].CAPTURED is captured for name in modules))
        self.assertEqual(dict(captured["bootstrap"]), {"path": str(e.BOOTSTRAP), "rawSha256": e.sha(bootstrap),
                                                        "witness": witness[str(e.BOOTSTRAP)]})
        self.assertEqual(captured["artifactRoot"], str(root))
        self.assertEqual({k: dict(v) for k, v in captured["files"].items()},
                         {k: {"sha256": e.sha(v), "witness": witness[str(root / k)]} for k, v in raws.items()})
        with self.assertRaises(TypeError):
            captured["bootstrap"] = {}                    # read-only to every module

    def test_missing_provision_is_public_refusal_without_private_dump(self):
        with tempfile.TemporaryDirectory(prefix="native-missing-") as td:
            root = pathlib.Path(td)
            plan = root / "plan.json"
            plan.write_text(json.dumps({"release": "R1", "plan": {}}))
            output = StringIO()
            missing = pathlib.Path("/etc") / ("jcv-unprovisioned-" + root.name) / "bootstrap.json"
            with mock.patch.object(e, "BOOTSTRAP", missing), redirect_stdout(output):
                result = e.main(["inspect", "--plan", str(plan), "--plan-sha256",
                                 e.sha(plan.read_bytes()), "--release", "R1"])
            self.assertEqual(result, 3)
            record = json.loads(output.getvalue())
            self.assertEqual(record["reason"], "NATIVE_TRUST_WIRING_NOT_PROVISIONED")
            self.assertFalse(record["formal"])
            self.assertNotIn(str(root), output.getvalue())


class FirstBaselineCandidateTests(unittest.TestCase):
    """F1 (design bc90980f…): inspect-only exact candidate envelope.  The
    modules below are SYNTHETIC spies; the entry and adapter code are real."""
    ENVELOPE = {"release": "__FIRST_BASELINE_CANDIDATE__", "candidate": "friday-native-first-baseline/v1"}

    def run_entry(self, action, document, release="__FIRST_BASELINE_CANDIDATE__", result=None):
        with tempfile.TemporaryDirectory(prefix="native-candidate-") as td:
            plan = pathlib.Path(td) / "envelope.json"
            plan.write_bytes(json.dumps(document).encode())
            adapter = mock.Mock()
            adapter.first_baseline_candidate.return_value = result or {"status": "CANDIDATE_UNREVIEWED"}
            output = StringIO()
            with mock.patch.object(e, "verified_modules", return_value={"native_adapter": adapter}) as loader, \
                 redirect_stdout(output):
                code = e.main([action, "--plan", str(plan), "--plan-sha256", e.sha(plan.read_bytes()),
                               "--release", release])
            return code, json.loads(output.getvalue()), loader, adapter, plan.read_bytes()

    def test_exact_inspect_envelope_reaches_only_the_closed_candidate_method(self):
        code, out, loader, adapter, raw = self.run_entry("inspect", self.ENVELOPE)
        self.assertEqual((code, out["status"]), (0, "CANDIDATE_UNREVIEWED"))
        loader.assert_called_once_with()
        adapter.first_baseline_candidate.assert_called_once_with(raw)
        adapter.host_session.assert_not_called()
        code, out, *_ = self.run_entry("inspect", self.ENVELOPE, result={"status": "BLOCKED", "reason": "X"})
        self.assertEqual(code, 3)

    def test_apply_restore_and_every_other_shape_refuse_before_any_module(self):
        cases = {
            "apply": ("apply", self.ENVELOPE, "__FIRST_BASELINE_CANDIDATE__"),
            "restore": ("restore", self.ENVELOPE, "__FIRST_BASELINE_CANDIDATE__"),
            "extra key": ("inspect", {**self.ENVELOPE, "phase": {}}, "__FIRST_BASELINE_CANDIDATE__"),
            "caller sink": ("inspect", {**self.ENVELOPE, "sink": "/tmp/x"}, "__FIRST_BASELINE_CANDIDATE__"),
            "wrong schema": ("inspect", {**self.ENVELOPE, "candidate": "friday-native-first-baseline/v2"},
                             "__FIRST_BASELINE_CANDIDATE__"),
            "flag mismatch": ("inspect", self.ENVELOPE, "R1"),
            "normal envelope on reserved id": ("inspect", {"release": "__FIRST_BASELINE_CANDIDATE__", "plan": {}},
                                               "__FIRST_BASELINE_CANDIDATE__"),
            "candidate key on real release": ("inspect", {"release": "R1", "candidate": "friday-native-first-baseline/v1"},
                                              "R1"),
        }
        for label, (action, document, release) in cases.items():
            with self.subTest(label):
                code, out, loader, adapter, _ = self.run_entry(action, document, release)
                self.assertEqual((code, out["status"], out["reason"]), (3, "BLOCKED", "CANDIDATE_ENVELOPE_SCHEMA"))
                loader.assert_not_called(); adapter.assert_not_called()
                self.assertEqual((out["formal"], out["deployAllowed"]), (False, False))

    def test_adapter_composes_capture_only_path_and_never_a_release_session(self):
        calls = []
        def forbidden(name):
            def call(*_a, **_k): raise AssertionError("FORBIDDEN " + name)
            return call
        policy = type("CapturePolicy", (dict,), {})({"vaultRoot": "/v"})
        policy._private = {"path": "/etc/h", "rawSha256": "1" * 64, "policySha256": "2" * 64,
                           "witness": (7, 8, 9, 10, 0o100600, 0, 0)}
        bundle = {"native_entry.py": b"e", "SOURCE.json": b"s"}
        boot = {"bootstrap": {"path": "/etc/jcv-podcast/friday-bootstrap.json", "rawSha256": "3" * 64,
                              "witness": (1, 2, 3, 4, 5, 6, 7, 8)}, "artifactRoot": "/opt/jcv-podcast/friday-operator/a",
                "files": {name: {"sha256": "4" * 64, "witness": (11, 12)} for name in bundle}}
        sealed = {}
        trust = types.SimpleNamespace(
            load_capture_host_policy=lambda contracts: calls.append("policy") or policy,
            first_baseline_input=lambda p, contracts: calls.append("input") or {"target": {"head": "a" * 40}},
            recheck_capture_policy=lambda p, contracts: calls.append("recheck-policy"),
            recheck_first_baseline_input=lambda p, v, contracts: calls.append("recheck-input"),
            load_host_config=forbidden("load_host_config"), verify_release=forbidden("verify_release"),
            derive_request=forbidden("derive_request"), TrustedGate=forbidden("TrustedGate"))
        capture = types.SimpleNamespace(
            collect_candidate=lambda c, contracts, t: calls.append("collect") or {"result": "GAPPED"},
            seal_candidate=lambda c, contracts, t, col, prov: calls.append(("seal", sorted(prov))) or
                sealed.update(prov) or {"status": "CANDIDATE_UNREVIEWED"},
            NativeCapture=forbidden("NativeCapture"))
        transaction = types.SimpleNamespace(NativeBackend=forbidden("NativeBackend"))
        modules = {"native_trust": trust, "native_capture": capture, "native_transaction": transaction,
                   "native_systemd": types.SimpleNamespace()}
        with mock.patch.object(n, "_PINNED_NATIVE_MODULES", modules, create=True), \
             mock.patch.object(n, "_BOOTSTRAP_RECHECK", lambda: calls.append("bootstrap"), create=True), \
             mock.patch.object(n, "_VERIFIED_BUNDLE", bundle, create=True):
            with mock.patch.object(n, "_BOOTSTRAP_PROVENANCE", None, create=True), \
                 self.assertRaisesRegex(n.Refused, "^BOOTSTRAP_PROVENANCE_REQUIRED$"):
                n.first_baseline_candidate(json.dumps(self.ENVELOPE).encode())
            self.assertEqual(calls, ["bootstrap"]); calls.clear()   # refused before any policy read
            with mock.patch.object(n, "_BOOTSTRAP_PROVENANCE", {**boot, "files": {}}, create=True), \
                 self.assertRaisesRegex(n.Refused, "^BOOTSTRAP_PROVENANCE_REQUIRED$"):
                n.first_baseline_candidate(json.dumps(self.ENVELOPE).encode())
            calls.clear()
            with mock.patch.object(n, "_BOOTSTRAP_PROVENANCE", boot, create=True):
                result = n.first_baseline_candidate(json.dumps(self.ENVELOPE).encode())
            with self.assertRaisesRegex(n.Refused, "CANDIDATE_ENVELOPE_SCHEMA"):
                n.first_baseline_candidate(json.dumps({**self.ENVELOPE, "x": 1}).encode())
            with self.assertRaisesRegex(n.Refused, "CANDIDATE_NOT_A_RELEASE"):
                n.host_session("__FIRST_BASELINE_CANDIDATE__", b"{}", "inspect")
        self.assertEqual(result, {"status": "CANDIDATE_UNREVIEWED"})
        self.assertEqual(calls, ["bootstrap", "policy", "input", "collect", "bootstrap", "recheck-policy",
                                 "recheck-input", ("seal", ["bootstrap", "closureSha256", "envelopeSha256", "policy"])])
        # R4: the acquired custody witnesses reach the sealed provenance as-is.
        self.assertEqual(sealed["policy"]["witness"], list(policy._private["witness"]))
        self.assertEqual(sealed["bootstrap"]["witness"], list(boot["bootstrap"]["witness"]))
        self.assertEqual({k: v["witness"] for k, v in sealed["bootstrap"]["files"].items()},
                         {k: [11, 12] for k in bundle})
        self.assertEqual(sealed["bootstrap"]["artifactRoot"], boot["artifactRoot"])


class FirstBaselineEndToEndTests(unittest.TestCase):
    """Q2: real adapter -> trust.load_capture_host_policy -> first_baseline_input
    -> capture.collect_candidate -> seal_candidate on a private real Git/FS
    fixture with the canonical contracts.  SYNTHETIC edges, declared: root file
    custody (fixture UID), the verified bootstrap closure fixture, host metadata/
    peer/audit and the manager bus.  The composition methods are NOT mocked."""

    def setUp(self):
        import pwd, stat as stat_mod
        self.stat = stat_mod
        self.tmp = tempfile.TemporaryDirectory(dir="/tmp"); self.addCleanup(self.tmp.cleanup)
        root = pathlib.Path(self.tmp.name); self.root = root
        repo = root / "repo"; repo.mkdir(); home = root / "home"; home.mkdir()
        def git(*args):
            return subprocess.check_output(("git", "-c", "user.name=t", "-c", "user.email=t@e.invalid", *args),
                                           cwd=repo).decode().strip()
        git("init", "-q"); git("remote", "add", "origin", "fixture")
        (repo / "deploy").mkdir(); (repo / "podcast/data").mkdir(parents=True)
        protected = {}
        for i in range(6):
            raw = ("p%d" % i).encode(); (repo / ("protected-%d" % i)).write_bytes(raw)
            protected["protected-%d" % i] = hashlib.sha256(raw).hexdigest()
        (repo / "runtime.py").write_bytes(b"one\n"); (repo / "podcast/data/state.json").write_text("{}\n")
        (repo / "deploy/vm-runtime-manifest.json").write_text(json.dumps({"files": [{"path": "runtime.py",
            "sha256": hashlib.sha256(b"one\n").hexdigest()}]}) + "\n")
        git("add", "."); git("commit", "-qm", "one")
        self.head, self.tree, self.git = git("rev-parse", "HEAD"), git("rev-parse", "HEAD^{tree}"), git
        units = root / "units"; units.mkdir(); (units / "jcv-podcast-postclose.timer").write_text("[Timer]\n")
        external = root / "external"; external.mkdir()
        (external / "config.json").write_text("{}\n")
        (external / "pins.conf").write_text("Environment=PODCAST_VM_MANIFEST_SHA256=" + "b" * 64 + "\n"
                                            "Environment=PODCAST_VM_CONFIG_SHA256=" + "c" * 64 + "\n")
        vault = root / "vault"; vault.mkdir(mode=0o700); (vault / "candidates").mkdir(mode=0o700)
        self.approved = vault / "approved-baseline.json"; self.approved.write_bytes(b'{"approved":true}\n')
        account = pwd.getpwuid(os.getuid())
        self.trust, self.capture = load("native_trust"), load("native_capture")
        T = self.trust
        self.host = root / "friday-host.json"
        doc = {"schema": "friday-native-host/v1", "repo": str(repo), "home": str(home),
               "owner": {"name": account.pw_name, "uid": account.pw_uid, "gid": account.pw_gid},
               "identity": {"name": "vm", "project": "p", "instanceId": "1"}, "origin": T.P3_ORIGIN,
               "shared": {"revision": 1, "stateSha256": "a" * 64},
               "sharedHelper": {"path": "/opt/shared", "bytes": 1, "sha256": "b" * 64},
               "peerReceipt": {"path": "/var/peer", "bytes": 1, "sha256": "c" * 64}, "peerMaxAgeSec": 60,
               "unitDirs": [str(units)], "unitInstallDir": str(units), "pinFile": str(external / "pins.conf"),
               "configPath": str(external / "config.json"),
               "producer": {"path": str(repo / "podcast/.tmp/post-close/producer.lock"), "bytes": 0,
                            "sha256": hashlib.sha256(b"").hexdigest()},
               "markerPath": str(repo / "podcast/data/.production-tick.lock"), "protected": protected,
               "aliases": [], "vaultRoot": str(vault), "releaseRefs": {}}
        self.host.write_text(json.dumps(doc, sort_keys=True))
        self.input = vault / T.FIRST_BASELINE_INPUT
        self.input.write_text(json.dumps({"schema": "friday-native-first-baseline-input/v1",
                                          "target": {"head": self.head, "tree": self.tree}}))
        self.vault, self.repo, self.reads = vault, repo, []
        def read_regular(path, _contracts, *, expected=None):     # SYNTHETIC custody: real bytes + real fstat
            fd = os.open(str(path), os.O_RDONLY | os.O_NOFOLLOW)
            with os.fdopen(fd, "rb") as stream:
                raw = stream.read(); st = os.fstat(stream.fileno())
            self.reads.append(str(path))
            return raw, (st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns, st.st_mode, st.st_uid, st.st_gid)
        props = {"jcv-podcast-postclose.timer": {k: "" for k in n._collector.PROPS}}
        lanes = n._collector.LANES; self.forbidden = []
        def units_spy(reader, catalog, phase=None, baseline=None):     # SYNTHETIC non-loading manager reads
            return (copy.deepcopy(props), {x: {"manifest": "b" * 64, "config": "c" * 64} for x in lanes},
                    {x: {"enabled": True, "active": False, "lastTrigger": "n/a"} for x in lanes},
                    {x: {"active": False, "pid": 0, "cgroupPids": [], "invocation": "", "properties": {}}
                     for x in lanes}, ":1.9")
        def forbid(name):
            def call(*_a, **_k): self.forbidden.append(name); raise AssertionError("FORBIDDEN " + name)
            return call
        R = self.capture._RealReader
        self.bundle = {"native_entry.py": b"entry", "SOURCE.json": b"source"}
        self.boot = {"bootstrap": {"path": "/etc/jcv-podcast/friday-bootstrap.json", "rawSha256": "3" * 64,
                                   "witness": (1, 2, 3, 4, 5, 6, 7, 8)},
                     "artifactRoot": "/opt/jcv-podcast/friday-operator/fixture",
                     "files": {k: {"sha256": hashlib.sha256(v).hexdigest(), "witness": (9, 10)}
                               for k, v in self.bundle.items()}}
        transaction = types.SimpleNamespace(NativeBackend=forbid("NativeBackend"))
        modules = {"native_trust": T, "native_capture": self.capture, "native_transaction": transaction,
                   "native_systemd": types.SimpleNamespace()}
        for item in (mock.patch.object(T, "HOST_CONFIG_PATH", str(self.host)),
                     mock.patch.object(T, "_read_regular", read_regular),
                     mock.patch.object(T, "_secure_parents", lambda *a, **k: None),
                     mock.patch.object(T, "_CANDIDATE_OWNER", os.getuid()),
                     mock.patch.object(T, "_pure_git_preflight", lambda *a: None),   # container /etc/gitconfig lfs
                     mock.patch.object(T, "verify_release", forbid("verify_release")),
                     mock.patch.object(T, "TrustedGate", forbid("TrustedGate")),
                     mock.patch.object(T, "derive_request", forbid("derive_request")),
                     mock.patch.object(self.capture, "NativeCapture", forbid("NativeCapture")),
                     mock.patch.object(self.capture, "_SINK_OWNER", os.getuid()),
                     mock.patch.object(R, "_root", lambda reader: None),
                     mock.patch.object(R, "_metadata", lambda reader: dict(doc["identity"])),
                     mock.patch.object(R, "_units", units_spy),
                     mock.patch.object(R, "_shared_peer", lambda reader: ({"check": "PASS", **doc["shared"]}, [])),
                     mock.patch.object(R, "_audit", lambda reader, p: ([], [], {})),
                     mock.patch.object(R, "_ambient_git_configs", lambda reader: ()),
                     mock.patch.object(n, "_PINNED_NATIVE_MODULES", modules, create=True),
                     mock.patch.object(n, "_BOOTSTRAP_RECHECK", lambda: None, create=True),
                     mock.patch.object(n, "_VERIFIED_BUNDLE", self.bundle, create=True),
                     mock.patch.object(n, "_BOOTSTRAP_PROVENANCE", self.boot, create=True)):
            item.start(); self.addCleanup(item.stop)

    def witness(self, path):
        st = os.stat(path)
        return [st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns, st.st_mode, st.st_uid, st.st_gid]

    def run_candidate(self):
        return n.first_baseline_candidate(json.dumps(FirstBaselineCandidateTests.ENVELOPE).encode())

    def test_composition_flows_policy_input_capture_and_witnesses_end_to_end(self):
        approved = (self.approved.read_bytes(), self.approved.stat().st_ino)
        index = ((self.repo / ".git/index").read_bytes(), (self.repo / ".git/index").stat().st_ino)
        public = self.run_candidate()
        self.assertEqual(self.forbidden, [])
        self.assertEqual((public["status"], public["review"], public["formal"], public["deployAllowed"]),
                         ("CANDIDATE_UNREVIEWED", "UNREVIEWED", False, False))
        side = json.loads((self.vault / "candidates" / (public["candidate"] + ".sidecar.json")).read_bytes())
        capture = json.loads((self.vault / "candidates" / (public["candidate"] + ".capture.json")).read_bytes())
        self.assertEqual(set(capture), set(n._guard.CAPTURE_KEYS))
        n.capture_document(capture)                                     # canonical guard accepts it
        self.assertEqual(capture["receipt"]["evidence"], "NATIVE_READ_ONLY_UNREVIEWED")
        self.assertEqual(capture["receipt"]["target"], self.head)
        # R4: the actually acquired witnesses flow unchanged into the sealed sidecar.
        self.assertEqual(side["input"]["witness"], self.witness(self.input))
        self.assertEqual(side["provenance"]["policy"]["witness"], self.witness(self.host))
        self.assertEqual(side["provenance"]["policy"]["rawSha256"], hashlib.sha256(self.host.read_bytes()).hexdigest())
        self.assertEqual(side["provenance"]["bootstrap"]["witness"], list(self.boot["bootstrap"]["witness"]))
        self.assertEqual(side["provenance"]["closureSha256"],
                         n._guard._digest({k: hashlib.sha256(v).hexdigest() for k, v in sorted(self.bundle.items())}))
        self.assertEqual((side["current"]["head"], side["current"]["tree"]), (self.head, self.tree))
        self.assertEqual((side["review"], side["approved"]), ("UNREVIEWED", False))
        self.assertEqual(public["sidecarSha256"],
            hashlib.sha256((self.vault / "candidates" / (public["candidate"] + ".sidecar.json")).read_bytes()).hexdigest())
        self.assertNotIn(str(self.repo), json.dumps(public))
        self.assertEqual((self.approved.read_bytes(), self.approved.stat().st_ino), approved)
        self.assertEqual(((self.repo / ".git/index").read_bytes(), (self.repo / ".git/index").stat().st_ino), index)
        self.assertIn(str(self.input), self.reads)
        self.assertGreaterEqual(self.reads.count(str(self.host)), 2)    # load + recheck before the sink

    def test_input_inode_substitution_with_identical_bytes_is_refused_before_the_sink(self):
        real_collect = self.capture.collect_candidate
        def collect(config, contracts, target):
            result = real_collect(config, contracts, target)
            raw = self.input.read_bytes(); replacement = self.input.with_name("replacement")
            replacement.write_bytes(raw); os.replace(replacement, self.input)     # same bytes, new inode
            return result
        with mock.patch.object(self.capture, "collect_candidate", collect), \
             self.assertRaisesRegex(n.Refused, "^FIRST_BASELINE_INPUT_DRIFT$"):
            self.run_candidate()
        self.assertEqual(list((self.vault / "candidates").iterdir()), [])

    def test_host_policy_drift_during_acquisition_is_refused_before_the_sink(self):
        real_collect = self.capture.collect_candidate
        def collect(config, contracts, target):
            result = real_collect(config, contracts, target)
            self.host.write_text(self.host.read_text() + " ")
            return result
        with mock.patch.object(self.capture, "collect_candidate", collect), \
             self.assertRaisesRegex(n.Refused, "^HOST_CONFIG_DRIFT$"):
            self.run_candidate()
        self.assertEqual(list((self.vault / "candidates").iterdir()), [])


if __name__ == "__main__": unittest.main(verbosity=2)
