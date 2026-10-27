#!/usr/bin/env python3
"""Reload integration only: SYNTHETIC approval/manager, real private FS/WAL/FD.

This fixture does not construct or approve a NativeSession, query a host bus,
call global Reload, or mutate any installed unit.  The production helper's pure
validator is real; its manager producer is explicitly synthetic below.
"""
from __future__ import annotations
import copy
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import time
import types
import unittest
from unittest import mock

HERE=Path(__file__).resolve().parent
# Merged tests use their colocated verified helper.  This review-only snapshot
# has an explicit fallback to W and never copies or rewrites that helper.
WORKTREE=HERE if (HERE/'native_systemd.py').is_file() else Path(
    '/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-resume-20261021/scripts/friday-operator')

def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    return module

m=load('reload_backend_candidate',HERE/'native_transaction.py')
systemd=load('reload_backend_real_pure_validator',WORKTREE/'native_systemd.py')
HELPER_BYTES=(WORKTREE/'native_systemd.py').read_bytes()
HELPER_SHA=hashlib.sha256(HELPER_BYTES).hexdigest()
LANES=('recording-preflight','postclose','biaotai-preview','recording-refresh','recording-deadline',
       'mainline-deadline','author','cards','mainline-preflight','release','friday-cards-deadline')

class Refused(RuntimeError):pass

class Capture:
    def __init__(self,snapshot,private_catalog=None,contract_gaps=None,receipt=None,private_observations=None):
        self.snapshot=snapshot;self.private_catalog=private_catalog or {};self.contract_gaps=contract_gaps or []
        self.receipt=receipt or {};self.private_observations=private_observations or {}

class Guard:
    @staticmethod
    def _capture(cap):return {key:copy.deepcopy(getattr(cap,key)) for key in
        ('snapshot','private_catalog','contract_gaps','receipt','private_observations')}
    @staticmethod
    def _semantic(value):return json.dumps(value,sort_keys=True,separators=(',',':'))
    @staticmethod
    def _digest(value):return hashlib.sha256(Guard._semantic(value).encode()).hexdigest()

def refresh(cap):
    cap.receipt.update(entries=len(cap.private_catalog),contractGaps=copy.deepcopy(cap.contract_gaps),
        snapshotSha256=Guard._digest(cap.snapshot),
        catalogSha256=Guard._digest({'catalog':cap.private_catalog,**cap.private_observations}))

class SyntheticPermit:
    """SYNTHETIC approval; never a real native Permit or source admission."""
    def __init__(self):self.expires_monotonic=time.monotonic()+60

class PrivateLease:
    """Real private FD/flock custody under a SYNTHETIC boundary policy."""
    source='a'*64
    def __init__(self,path):
        self.path=path;self.fd=os.open(path,os.O_RDONLY|os.O_CLOEXEC)
        self.identity=(os.fstat(self.fd).st_dev,os.fstat(self.fd).st_ino)
        fcntl.flock(self.fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
    def check(self,marker=False):
        if (os.fstat(self.fd).st_dev,os.fstat(self.fd).st_ino)!=self.identity or \
           (self.path.stat().st_dev,self.path.stat().st_ino)!=self.identity:
            raise Refused('PRIVATE_LEASE_CHANGED')
    def close(self):
        if self.fd is not None:os.close(self.fd);self.fd=None

class SyntheticFullBoundary:
    """SYNTHETIC authorization with complete independent model comparison."""
    def __init__(self,cap,permit,trace):
        self.actual=copy.deepcopy(cap);self.permit=permit;self.calls=[];self.trace=trace;self.backend=None
    def check_intent(self,intent):
        # Test ROOT double: this suite's only declared row is the fixed reload.
        self.trace.append('root-intent')
        if intent.get('kind')!='reload' or intent.get('action')!={'kind':'reload'}:raise Refused('CLOSED_ACTION_SEQUENCE_INVALID')
        if self.backend.read_intent({'id':intent['transaction']},intent['sequence'],intent['intentSha256'])!=intent:
            raise Refused('SEALED_INTENT_BINDING_INVALID')
    def check(self,expected,phase,permit,lease,stage,*,lease_mode):
        self.trace.append(stage);self.calls.append((stage,Guard._capture(expected)))
        if permit is not self.permit or time.monotonic()>=permit.expires_monotonic:raise Refused('PERMIT_EXPIRED')
        if lease is not None:lease.check(lease_mode=='marker')
        if phase['expectedCaptureSubject']!=Guard._digest(Guard._capture(expected)):raise Refused('PHASE_SUBJECT_MISMATCH')
        if Guard._capture(expected)!=Guard._capture(self.actual):raise Refused('FULL_BOUNDARY_MISMATCH')

class SyntheticManager:
    """SYNTHETIC producer exercising the real sealed-proof consumer contract."""
    def __init__(self,test):self.test=test;self.calls=[];self.tamper=None;self.after_native=None
    def run_manager_reload(self,owner,home,before,*,deadline_monotonic,**policy):
        self.test.trace.append('synthetic-manager')
        if time.monotonic()>=deadline_monotonic:raise Refused('PERMIT_EXPIRED')
        self.calls.append((copy.deepcopy(owner),home,copy.deepcopy(before),deadline_monotonic,copy.deepcopy(policy)))
        props=copy.deepcopy(before)
        for name in props:
            if name.endswith('.timer'):
                props[name]['UnitFileState']='enabled' if 'timers.target.wants/'+name in policy['file_state'] else 'disabled'
            else:props[name]['UnitFileState']='static'
        proof={'schema':'friday-native-manager-reload/v1','operation':'Reload','result':'done',
               'properties':props,'loadedPins':{name:copy.deepcopy(policy['disk_pins']) for name in policy['loaded_pins']},
               'files':{path:copy.deepcopy(ref['row']) for path,ref in policy['unit_files'].items()},
               'fileState':copy.deepcopy(policy['file_state']),'fileChanges':[],
               'signals':[True,False],'foreignJobs':[],'pid':42421,'startTicks':90001,'sourceSha256':HELPER_SHA}
        # Model the actual manager effect separately from backend projection.
        actual=self.test.boundary.actual
        actual.private_observations['unitProperties'].update(copy.deepcopy(props))
        for lane in LANES:
            timer=props.get('jcv-podcast-'+lane+'.timer');service=props['jcv-podcast@'+lane+'.service']
            if timer is not None:
                actual.snapshot['timers'][lane]={'enabled':timer['UnitFileState']=='enabled',
                    'active':timer['ActiveState']=='active','lastTrigger':timer['LastTriggerUSec']}
            actual.snapshot['services'][lane].update(active=False,pid=0,invocation=service['InvocationID'],properties=copy.deepcopy(service))
            actual.snapshot['pins']['loaded'][lane]=copy.deepcopy(policy['disk_pins'])
        if self.after_native is not None:self.after_native(actual)
        refresh(actual)
        if self.tamper is not None:self.tamper(proof)
        return proof

class ReloadBackendTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=Path(self.tmp.name)
        self.repo=self.root/'repo';self.repo.mkdir();(self.repo/'data').mkdir()
        self.directory=self.root/'user-units';self.directory.mkdir(mode=0o775)
        (self.directory/'timers.target.wants').mkdir(mode=0o775)
        (self.directory/'jcv-podcast@.service.d').mkdir()
        self.pin=self.directory/'jcv-podcast@.service.d/20-pins.conf'
        self.disk={'manifest':'c'*64,'config':'d'*64};self.loaded={'manifest':'a'*64,'config':'b'*64}
        self.pin.write_text('[Service]\n'+''.join('Environment='+systemd._PIN_KEYS[key]+'='+self.disk[key]+'\n' for key in systemd._PIN_KEYS))
        fragment=self.directory/'jcv-podcast@.service'
        fragment.write_text('[Unit]\nDescription=Private %i\n[Service]\nType=oneshot\nExecStart=/usr/bin/true\n')
        for index,lane in enumerate(LANES):
            timer=self.directory/('jcv-podcast-'+lane+'.timer')
            timer.write_text('[Unit]\nDescription=Private '+lane+'\n[Timer]\nUnit=jcv-podcast@'+lane+'.service\nOnActiveSec=600s\nPersistent=false\n[Install]\nWantedBy=timers.target\n')
            if index%2==0:(self.directory/'timers.target.wants'/timer.name).symlink_to(timer)
        self.owner={'name':'SYNTHETIC-ACCOUNT','uid':os.getuid() or 65534,'gid':os.getgid() or 65534}
        if os.getuid()==0:
            for path in [self.directory,*self.directory.rglob('*')]:os.chown(path,self.owner['uid'],self.owner['gid'],follow_symlinks=False)
        self.producer=self.repo/'producer.lock';self.producer.write_bytes(b'private producer')
        self.lease=PrivateLease(self.producer)
        props={};timers={};services={}
        for index,lane in enumerate(LANES):
            timer={key:'' for key in systemd.PROPS}
            timer.update(LoadState='loaded',ActiveState='inactive',SubState='dead',UnitFileState='disabled',
                FragmentPath=str(self.directory/('jcv-podcast-'+lane+'.timer')),InvocationID='1'*32,
                Result='success',LastTriggerUSec='Wed 2026-10-21 00:00:00 UTC')
            service={key:'' for key in systemd.PROPS}
            service.update(LoadState='loaded',ActiveState='inactive',SubState='dead',UnitFileState='disabled',MainPID='0',
                FragmentPath=str(fragment),DropInPaths=str(self.pin),InvocationID='2'*32,Result='success')
            props['jcv-podcast-'+lane+'.timer']=timer;props['jcv-podcast@'+lane+'.service']=service
            timers[lane]={'enabled':False,'active':False,'lastTrigger':timer['LastTriggerUSec']}
            services[lane]={'active':False,'pid':0,'cgroupPids':[],'invocation':service['InvocationID'],'properties':copy.deepcopy(service)}
        foreign={key:'' for key in systemd.PROPS}
        foreign.update(LoadState='loaded',ActiveState='inactive',SubState='dead',UnitFileState='static',
                       MainPID='0',FragmentPath='/foreign/preserved.service',Result='success')
        props['foreign.service']=foreign
        catalog={'unit:'+str(self.directory)+('/'+rel if rel else ''):row for rel,row in systemd._manager_inventory(str(self.directory)).items()}
        snapshot={'repo':{'head':'0'*40},'source':{'manifest':'0'*64,'pins':1,'exports':1,'sourceDigest':'f'*64},
            'config':'d'*64,'pins':{'disk':copy.deepcopy(self.disk),'loaded':{lane:copy.deepcopy(self.loaded) for lane in LANES}},
            'units':copy.deepcopy(catalog),'timers':timers,'services':services,
            'writers':{'foreign':['unchanged']},'runtime':{'foreign':{'sha256':'9'*64}},
            'dirty':{'foreign':'unchanged'},'lease':None,'foreign':'unchanged complete Capture field'}
        self.cap=Capture(snapshot,catalog,[],{}, {'unitProperties':props,'kernelLocks':[],'aliases':{},'foreign':{'keep':True}})
        refresh(self.cap)
        self.trace=[];self.permit=SyntheticPermit();self.boundary=SyntheticFullBoundary(self.cap,self.permit,self.trace)
        self.manager=SyntheticManager(self)
        helper=types.SimpleNamespace(PROPS=systemd.PROPS,_VERIFIED_BUNDLE={'native_systemd.py':HELPER_BYTES},
            _reload_policy=systemd._reload_policy,project_manager_reload=systemd.project_manager_reload,
            run_manager_reload=self.manager.run_manager_reload)
        operator=types.SimpleNamespace(LANES=LANES,OLD_LANES=LANES[:-1],DEADLINE=LANES[-1],
            INSTALL_UNITS=('jcv-podcast-friday-cards-deadline.timer',))
        self.contracts=types.SimpleNamespace(Refused=Refused,Capture=Capture,guard=Guard,operator=operator,native_systemd=helper)
        self.vault=self.root/'vault';self.vault.mkdir(mode=0o700);(self.vault/'transactions').mkdir(mode=0o700)
        self.config={'repo':str(self.repo),'home':str(self.root),'unitInstallDir':str(self.directory),'pinFile':str(self.pin),
            'owner':self.owner,'identity':{'name':'SYNTHETIC-PRIVATE-APPROVAL'},'vaultRoot':str(self.vault),
            'producer':{'path':str(self.producer)},'markerPath':str(self.repo/'data/.production-tick.lock')}
        self.plan=types.SimpleNamespace(before=copy.deepcopy(snapshot),target='1'*40,lease_token='synthetic-private',
            backup_upper_bytes=1024*1024,changed_paths=(),deadline_enabled=True,deadline_active=False)
        plan_doc=copy.deepcopy(vars(self.plan));plan_doc['changed_paths']=[]
        self.release={'id':'SYNTHETIC-RELOAD-ONLY','_private':{'planBytes':m._canon({'release':'SYNTHETIC-RELOAD-ONLY','plan':plan_doc})}}
        self.backend=m.NativeBackend(self.config,self.contracts,self.release,None)
        self.boundary.backend=self.backend
        self.phase=self.backend._phase_from_capture(self.cap,0)
        self.tx=self.backend.begin(self.plan,self.cap,{'apply':self.permit},boundary=self.boundary)
        self.backend._leases[self.tx['id']]=self.lease
        self.original=copy.deepcopy(self.cap);self.original_phase=copy.deepcopy(self.phase)

    def tearDown(self):self.lease.close();self.backend.close_originals();self.tmp.cleanup()

    def step(self):return self.backend.step(self.tx,self.cap,self.phase,{'kind':'reload'},
        {'apply':self.permit},self.lease,self.boundary)

    def sealed(self,result):
        outcome=result['outcomes'][0]
        return self.backend.read_intent(self.tx,outcome['sequence'],outcome['intentSha256']),outcome

    def retire_deadline(self):
        lane=LANES[-1];name='jcv-podcast-'+lane+'.timer';path=self.directory/name
        link=self.directory/'timers.target.wants'/name
        if link.is_symlink():link.unlink()
        path.unlink();self.cap.snapshot['timers'].pop(lane)
        missing={key:'' for key in systemd.PROPS}
        missing.update(LoadState='not-found',ActiveState='inactive',SubState='dead',Result='success')
        self.cap.private_observations['unitProperties'][name]=missing
        prefix='unit:'+str(self.directory)
        self.cap.private_catalog={key:row for key,row in self.cap.private_catalog.items() if not key.startswith(prefix)}
        self.cap.private_catalog.update({'unit:'+str(self.directory)+('/'+rel if rel else ''):row
            for rel,row in systemd._manager_inventory(str(self.directory)).items()})
        self.cap.private_catalog['unit:'+str(path)]={'type':'ABSENT'}
        self.cap.snapshot['units']=copy.deepcopy(self.cap.private_catalog);refresh(self.cap)
        self.boundary.actual=copy.deepcopy(self.cap)

    def test_private_fd_spec_declares_all_lanes_source_refs_and_complete_inventory(self):
        spec=self.backend._reload_spec(self.cap)
        self.assertEqual(len(spec['before']),2*len(LANES));self.assertEqual(spec['sourceSha256'],HELPER_SHA)
        self.assertEqual(spec['files']['file_state'],systemd._manager_inventory(str(self.directory)))
        self.assertEqual(set(spec['files']['loaded_pins']),{'jcv-podcast@'+lane+'.service' for lane in LANES})
        self.assertEqual(set(spec['files']['unit_files']),{str(self.pin),str(self.directory/'jcv-podcast@.service'),
            *(str(self.directory/('jcv-podcast-'+lane+'.timer')) for lane in LANES)})

    def test_typed_missing_timer_is_only_allowed_derived_exclusion(self):
        self.retire_deadline();spec=self.backend._reload_spec(self.cap)
        name='jcv-podcast-'+LANES[-1]+'.timer'
        self.assertNotIn(name,spec['before']);self.assertEqual(len(spec['before']),2*len(LANES)-1)
        self.assertNotIn(name,spec['files']['file_state'])
        proof=self.manager.run_manager_reload(self.owner,self.config['home'],spec['before'],
            deadline_monotonic=self.permit.expires_monotonic,**spec['files'])
        effects=self.backend._reload_projection(self.cap,spec,proof)
        properties=next(effect['after'] for effect in effects if effect['field']=='private_observations')
        self.assertEqual(properties[name],self.cap.private_observations['unitProperties'][name])
        timers=next(effect['after'] for effect in effects if effect['path']=='timers')
        self.assertNotIn(LANES[-1],timers)

    def test_invalid_missing_timer_or_missing_service_refuses_before_manager(self):
        self.retire_deadline();name='jcv-podcast-'+LANES[-1]+'.timer'
        self.cap.private_observations['unitProperties'][name]['InvocationID']='1'*32
        with self.assertRaisesRegex(Refused,'RELOAD_MISSING_TIMER_INVALID'):self.backend._reload_spec(self.cap)
        self.assertEqual(self.manager.calls,[])
        self.cap.private_observations['unitProperties'][name]['InvocationID']=''
        self.cap.private_observations['unitProperties']['jcv-podcast@'+LANES[-1]+'.service']['LoadState']='not-found'
        with self.assertRaisesRegex(Refused,'RELOAD_UNIT_NOT_LOADED'):self.backend._reload_spec(self.cap)

    def test_missing_timer_with_present_disk_fragment_refuses_before_reload(self):
        lane=LANES[-1];name='jcv-podcast-'+lane+'.timer'
        self.cap.snapshot['timers'].pop(lane)
        missing={key:'' for key in systemd.PROPS};missing.update(LoadState='not-found',ActiveState='inactive',SubState='dead',Result='success')
        self.cap.private_observations['unitProperties'][name]=missing
        with self.assertRaisesRegex(Refused,'RELOAD_MISSING_TIMER_FILE_PRESENT'):self.backend._reload_spec(self.cap)

    def test_step_seals_full_scope_and_persistent_witness_before_pure_replay(self):
        original_spec=self.backend._reload_spec
        def spec(expected):self.trace.append('read-only-spec');return original_spec(expected)
        self.backend._reload_spec=spec
        result=self.step();intent,outcome=self.sealed(result)
        self.assertEqual(result['status'],'DONE')
        # The root hook sees the durable sealed INTENT after its spec and before
        # the read-only preflight, the full Boundary and the single manager call.
        self.assertEqual(self.trace[-6:],['read-only-spec','root-intent','read-only-spec','before:reload','synthetic-manager','after:reload'])
        self.assertEqual({(e['field'],e['path']) for e in outcome['effects']},
            {('snapshot','pins/loaded'),('snapshot','timers'),('snapshot','services'),('private_observations','unitProperties')})
        self.assertEqual(len(self.manager.calls),1);self.assertEqual(self.manager.calls[0][3],self.permit.expires_monotonic)
        witness=self.backend._txdir(self.tx['id'])/'native-witness-1.json'
        value=json.loads(witness.read_text());self.assertEqual(value['kind'],'reload');self.assertEqual(value['proof'],outcome['proof'])
        with mock.patch.object(m.os,'open',side_effect=AssertionError('pure replay I/O')):
            replayed,phase=self.backend.predict(self.original,self.original_phase,intent,outcome)
        self.assertEqual(Guard._capture(replayed),Guard._capture(result['expected']));self.assertEqual(phase,result['phase'])
        after=result['expected'];self.assertEqual(after.private_observations['unitProperties']['foreign.service'],
            self.original.private_observations['unitProperties']['foreign.service'])
        self.assertEqual(after.snapshot['runtime'],self.original.snapshot['runtime'])
        self.assertEqual(after.private_catalog,self.original.private_catalog)
        for index,lane in enumerate(LANES):
            self.assertEqual(after.snapshot['pins']['loaded'][lane],self.disk)
            self.assertEqual(after.snapshot['timers'][lane]['enabled'],index%2==0)
            self.assertEqual(after.snapshot['timers'][lane]['lastTrigger'],self.original.snapshot['timers'][lane]['lastTrigger'])
            self.assertEqual(after.snapshot['services'][lane]['properties']['UnitFileState'],'static')

    def test_independent_witness_loader_replays_immutable_intent_with_fresh_backend(self):
        result=self.step()
        other=m.NativeBackend(self.config,self.contracts,self.release,None)
        history=other._verified_history(self.tx['id'])
        self.assertEqual(Guard._capture(history['expected']),Guard._capture(result['expected']))
        self.assertEqual(history['phase'],result['phase'])
        self.assertEqual(len(other._native_witnesses),1)

    def test_mappingproxy_bundle_supports_spec_step_pure_projection_and_fresh_history(self):
        self.contracts.native_systemd._VERIFIED_BUNDLE=types.MappingProxyType({'native_systemd.py':HELPER_BYTES})
        spec=self.backend._reload_spec(self.cap)
        self.assertEqual(spec['sourceSha256'],HELPER_SHA)
        result=self.step();intent,outcome=self.sealed(result)
        self.assertEqual(result['status'],'DONE');self.assertEqual(len(self.manager.calls),1)
        with mock.patch.object(m.os,'open',side_effect=AssertionError('pure replay I/O')):
            effects=self.backend._reload_projection(self.original,intent['authority']['desired']['reloadSpec'],outcome['proof'])
            replayed,phase=self.backend.predict(self.original,self.original_phase,intent,outcome)
        self.assertEqual(effects,outcome['effects'])
        self.assertEqual(Guard._capture(replayed),Guard._capture(result['expected']));self.assertEqual(phase,result['phase'])
        other=m.NativeBackend(self.config,self.contracts,self.release,None)
        history=other._verified_history(self.tx['id'])
        self.assertEqual(Guard._capture(history['expected']),Guard._capture(result['expected']))
        self.assertEqual(history['phase'],result['phase']);self.assertEqual(len(other._native_witnesses),1)

    def test_only_exact_dict_or_mappingproxy_and_exact_bytes_are_source_authority(self):
        class DictSubclass(dict):pass
        class OtherMapping:
            def get(self,*_args):raise AssertionError('arbitrary mapping callback')
        for bundle in (DictSubclass({'native_systemd.py':HELPER_BYTES}),OtherMapping(),
                       lambda:HELPER_BYTES,{'native_systemd.py':bytearray(HELPER_BYTES)},
                       types.MappingProxyType({'native_systemd.py':bytearray(HELPER_BYTES)})):
            self.contracts.native_systemd._VERIFIED_BUNDLE=bundle
            with self.assertRaisesRegex(Refused,'RELOAD_FROZEN_SOURCE_REQUIRED'):
                self.backend._reload_source_sha()

    def test_forged_source_pid_or_properties_do_not_match_independent_witness(self):
        result=self.step();intent,outcome=self.sealed(result)
        for edit in (lambda p:p.update(sourceSha256='f'*64),lambda p:p.update(pid=p['pid']+1),
                     lambda p:p['properties']['jcv-podcast-author.timer'].update(LastTriggerUSec='foreign')):
            forged=copy.deepcopy(outcome);edit(forged['proof'])
            with self.assertRaisesRegex(Refused,'NATIVE_WITNESS_MISMATCH'):
                self.backend.predict(self.original,self.original_phase,intent,forged)

    def test_returned_bad_source_zero_pid_foreign_job_or_last_trigger_refuses(self):
        spec=self.backend._reload_spec(self.cap)
        original_proof=self.manager.run_manager_reload(self.owner,self.config['home'],spec['before'],
            deadline_monotonic=self.permit.expires_monotonic,**spec['files'])
        for edit in (lambda p:p.update(sourceSha256='f'*64),lambda p:p.update(pid=0),
                     lambda p:p.update(foreignJobs=[[42]]),
                     lambda p:p['properties']['jcv-podcast-author.timer'].update(LastTriggerUSec='foreign')):
            proof=copy.deepcopy(original_proof);edit(proof)
            with self.assertRaisesRegex(Refused,'RELOAD_PROOF_INVALID'):self.backend._reload_projection(self.cap,spec,proof)

    def test_forged_full_scope_or_selected_subset_refuses(self):
        result=self.step();intent,outcome=self.sealed(result)
        for index in range(len(outcome['effects'])):
            forged=copy.deepcopy(outcome);forged['effects'].pop(index)
            with self.assertRaisesRegex(Refused,'OUTCOME_EFFECT_SCOPE'):
                self.backend.predict(self.original,self.original_phase,intent,forged)
        spec=copy.deepcopy(intent['authority']['desired']['reloadSpec']);spec['before'].pop('jcv-podcast-author.timer')
        with self.assertRaisesRegex(Refused,'RELOAD_SPEC_INVALID'):
            self.backend._reload_projection(self.original,spec,outcome['proof'])

    def test_post_boundary_observes_complete_foreign_capture_and_returns_held(self):
        self.manager.after_native=lambda actual:actual.private_observations['unitProperties']['foreign.service'].update(Result='foreign changed')
        result=self.step();self.assertEqual(result['status'],'HELD_REQUIRES_OWNER')
        after_calls=[doc for stage,doc in self.boundary.calls if stage=='after:reload']
        self.assertEqual(len(after_calls),1)
        self.assertEqual(after_calls[0]['private_observations']['unitProperties']['foreign.service'],
            self.original.private_observations['unitProperties']['foreign.service'])
        self.assertIn('foreign',after_calls[0]['snapshot'])
        self.assertEqual(self.backend._records(self.tx['id'])[-1]['state'],'HELD_REQUIRES_OWNER')

    def test_expired_actual_permit_never_calls_manager(self):
        spec=self.backend._reload_spec(self.cap);self.permit.expires_monotonic=time.monotonic()-1
        self.backend._active_permit=self.permit
        with self.assertRaisesRegex(Refused,'PERMIT_EXPIRED'):self.backend._reload(self.cap,spec)
        self.assertEqual(self.manager.calls,[])

    def test_second_read_only_spec_precedes_fresh_boundary_and_rejects_drift(self):
        first=self.backend._reload_spec(self.cap);second=copy.deepcopy(first);second['sourceSha256']='f'*64
        with mock.patch.object(self.backend,'_reload_spec',side_effect=[first,second]):
            with self.assertRaisesRegex(Refused,'RELOAD_PREFLIGHT_DRIFT'):self.step()
        self.assertEqual(self.manager.calls,[])
        self.assertFalse(any(stage=='before:reload' for stage,_doc in self.boundary.calls))

    def test_expiration_after_second_spec_is_checked_by_fresh_boundary(self):
        original=self.backend._reload_spec;count=[0]
        def spec(expected):
            value=original(expected);count[0]+=1
            if count[0]==2:self.permit.expires_monotonic=time.monotonic()-1
            return value
        self.backend._reload_spec=spec
        with self.assertRaisesRegex(Refused,'PERMIT_EXPIRED'):self.step()
        self.assertEqual(count[0],2);self.assertEqual(self.manager.calls,[])

    def test_frozen_helper_source_and_catalog_refs_cannot_be_freshly_substituted(self):
        spec=self.backend._reload_spec(self.cap)
        self.contracts.native_systemd._VERIFIED_BUNDLE={'native_systemd.py':HELPER_BYTES+b'changed'}
        with self.assertRaisesRegex(Refused,'RELOAD_SPEC_INVALID'):self.backend._reload_validate_spec(self.cap,spec)
        self.contracts.native_systemd._VERIFIED_BUNDLE={'native_systemd.py':HELPER_BYTES}
        self.pin.write_text(self.pin.read_text().replace('c'*64,'e'*64))
        with self.assertRaisesRegex(Refused,'BASELINE_DRIFT'):self.backend._reload_spec(self.cap)

    def test_complete_disk_inventory_mismatch_is_rejected_by_real_pure_validator(self):
        spec=self.backend._reload_spec(self.cap)
        proof=self.manager.run_manager_reload(self.owner,self.config['home'],spec['before'],
            deadline_monotonic=self.permit.expires_monotonic,**spec['files'])
        proof['fileState'].pop('jcv-podcast-author.timer')
        with self.assertRaisesRegex(Refused,'RELOAD_PROOF_INVALID'):self.backend._reload_projection(self.cap,spec,proof)

if __name__=='__main__':unittest.main(verbosity=2)
