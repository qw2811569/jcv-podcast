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
        policy._private = {"path": "/etc/h", "rawSha256": "1" * 64, "policySha256": "2" * 64}
        trust = types.SimpleNamespace(
            load_capture_host_policy=lambda contracts: calls.append("policy") or policy,
            first_baseline_input=lambda p, contracts: calls.append("input") or {"target": {"head": "a" * 40}},
            recheck_capture_policy=lambda p, contracts: calls.append("recheck-policy"),
            recheck_first_baseline_input=lambda p, v, contracts: calls.append("recheck-input"),
            load_host_config=forbidden("load_host_config"), verify_release=forbidden("verify_release"),
            derive_request=forbidden("derive_request"), TrustedGate=forbidden("TrustedGate"))
        capture = types.SimpleNamespace(
            collect_candidate=lambda c, contracts, t: calls.append("collect") or {"result": "GAPPED"},
            seal_candidate=lambda c, contracts, t, col, prov: calls.append(("seal", sorted(prov))) or {"status": "CANDIDATE_UNREVIEWED"},
            NativeCapture=forbidden("NativeCapture"))
        transaction = types.SimpleNamespace(NativeBackend=forbidden("NativeBackend"))
        modules = {"native_trust": trust, "native_capture": capture, "native_transaction": transaction,
                   "native_systemd": types.SimpleNamespace()}
        with mock.patch.object(n, "_PINNED_NATIVE_MODULES", modules, create=True), \
             mock.patch.object(n, "_BOOTSTRAP_RECHECK", lambda: calls.append("bootstrap"), create=True):
            result = n.first_baseline_candidate(json.dumps(self.ENVELOPE).encode())
            with self.assertRaisesRegex(n.Refused, "CANDIDATE_ENVELOPE_SCHEMA"):
                n.first_baseline_candidate(json.dumps({**self.ENVELOPE, "x": 1}).encode())
            with self.assertRaisesRegex(n.Refused, "CANDIDATE_NOT_A_RELEASE"):
                n.host_session("__FIRST_BASELINE_CANDIDATE__", b"{}", "inspect")
        self.assertEqual(result, {"status": "CANDIDATE_UNREVIEWED"})
        self.assertEqual(calls, ["bootstrap", "policy", "input", "collect", "bootstrap", "recheck-policy",
                                 "recheck-input", ("seal", ["closureSha256", "envelopeSha256", "policy"])])


if __name__ == "__main__": unittest.main(verbosity=2)
