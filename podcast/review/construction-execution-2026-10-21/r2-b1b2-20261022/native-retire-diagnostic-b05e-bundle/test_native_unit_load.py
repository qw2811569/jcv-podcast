#!/usr/bin/env python3
"""SYNTHETIC pure/protocol cases; NativePrivateTests alone uses a real user bus.

CI selects ProjectorTests explicitly and needs only the current nonzero owner.
The native selector requires root via sudo from a real nonzero invoking user.
"""
import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import pwd
import subprocess
import sys
import time
import unittest
import uuid

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('private_unit_load_candidate',HERE/'native_systemd.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
m._VERIFIED_BUNDLE={'native_systemd.py':(HERE/'native_systemd.py').read_bytes()}  # Explicit bootstrap fixture edge.
SHA=hashlib.sha256(m._VERIFIED_BUNDLE['native_systemd.py']).hexdigest()
UNIT='jcv-private-load-'+'a'*32+'.timer'
OWNER=pwd.getpwuid(os.getuid() or int(os.environ.get('SUDO_UID','0')))
DIRECTORY='/SYNTHETIC/friday-native-unit-tests/.config/systemd/user'
TEXT='[Timer]\nOnActiveSec=1h\n[Install]\nWantedBy=timers.target\n'

def row(typ='directory',ino=10,**extra):
    return {'type':typ,'mode':0o755 if typ=='directory' else 0o600,'uid':OWNER.pw_uid,'gid':OWNER.pw_gid,'dev':1,'ino':ino,**extra}

def fixture(enabled=False):
    ref={'row':row('file',11,bytes=len(TEXT.encode()),sha256=hashlib.sha256(TEXT.encode()).hexdigest()),'text':TEXT}
    files={'':row(),UNIT:copy.deepcopy(ref['row'])}
    if enabled:
        files['timers.target.wants']=row(ino=12)
        files['timers.target.wants/'+UNIT]={**row('symlink',13),'mode':0o777,'target':DIRECTORY+'/'+UNIT}
    return ref,files

def loaded(unit=UNIT,state='disabled',*,directory=DIRECTORY):
    return {**m._MISSING_TIMER,'LoadState':'loaded','FragmentPath':directory+'/'+unit,'UnitFileState':state}

def proof(operation='LoadUnit',enabled=False):
    ref,files=fixture(enabled)
    if operation=='RetireUnit':files.pop(UNIT,None);files.pop('timers.target.wants/'+UNIT,None)
    path=m._load_object_path(UNIT)
    methods=['LoadUnit','RefUnit','UnrefUnit'] if operation=='LoadUnit' else ['LoadUnit']
    result={'schema':'friday-native-unit-load/v1','operation':operation,'unit':UNIT,'objectPath':path,
            'result':'done','properties':loaded(state='enabled' if enabled else 'disabled') if operation=='LoadUnit' else dict(m._MISSING_TIMER),
            'calls':[{'method':name,'unit':UNIT,'path':path} for name in methods],
            'signals':[{'stage':'load','member':'UnitNew','unit':UNIT,'path':path,'interface':''}],
            'foreignJobs':[],'fileState':copy.deepcopy(files),'pid':123,'startTicks':456,'sourceSha256':SHA}
    return ref,files,result

class FakeBus:
    """Explicit synthetic D-Bus peer; production protocol/projector stay intact."""
    def __init__(self,conflict=False):self.calls=[];self.conflict=conflict;self.closed=False
    def subscribe(self,sink):self.job=sink
    def subscribe_load(self,unit,sink):self.unit=unit;self.signal=sink
    def subscribe_manager(self,sink):self.manager=sink
    def manager_subscribe(self):pass
    def drain(self):pass
    def jobs(self):return []
    def process(self,seconds):pass
    def load_unit(self,unit):
        self.calls.append('LoadUnit')
        if self.conflict:self.job('JobNew',1,'/org/freedesktop/systemd1/job/1',unit)
        self.signal('UnitNew',unit,m._load_object_path(unit),'')
        return m._load_object_path(unit)
    def reference(self,unit,acquire):self.calls.append('RefUnit' if acquire else 'UnrefUnit')
    def close(self):self.closed=True

class ProjectorTests(unittest.TestCase):
    def project(self,before,value,ref,files):
        return m.project_unit_load(before,value,unit=UNIT,operation=value['operation'],source_sha256=SHA,
            unit_install_dir=DIRECTORY,unit_file=ref,file_state=files)

    def test_disabled_and_fixed_link_enabled_project_only_three_fields(self):
        for enabled in (False,True):
            ref,files,value=proof(enabled=enabled)
            result=self.project(dict(m._MISSING_TIMER),value,ref,files)
            self.assertEqual(result,loaded(state='enabled' if enabled else 'disabled'))
            self.assertEqual({key for key in result if result[key]!=m._MISSING_TIMER[key]},
                             {'LoadState','FragmentPath','UnitFileState'})

    def test_retire_projects_original_complete_missing_shape(self):
        ref,files,value=proof('RetireUnit')
        self.assertEqual(self.project(loaded(),value,ref,files),m._MISSING_TIMER)
        self.assertEqual(set(value['properties']),set(m.PROPS))

    def test_observation_cannot_adopt_invocation_trigger_schedule_or_start(self):
        for key,bad in [('InvocationID','f'*32),('LastTriggerUSec','foreign'),('NextElapseUSecRealtime','future'),
                        ('ActiveState','active'),('MainPID','123'),('DropInPaths','/foreign.conf')]:
            with self.subTest(key=key):
                ref,files,value=proof();value['properties'][key]=bad
                with self.assertRaises(m.Refused):self.project(dict(m._MISSING_TIMER),value,ref,files)

    def test_foreign_scope_pid_source_operation_or_missing_causal_event_refuses(self):
        for field,bad in [('unit','jcv-podcast-cards.timer'),('objectPath','/foreign'),('pid',0),('startTicks',True),
                          ('sourceSha256','f'*64),('operation','StartUnit'),('foreignJobs',[[1,'foreign']]),('signals',[])]:
            with self.subTest(field=field):
                ref,files,value=proof();value[field]=bad
                with self.assertRaises(m.Refused):self.project(dict(m._MISSING_TIMER),value,ref,files)

    def test_foreign_signal_path_and_incomplete_reference_sequence_refuse(self):
        for mode in ('path','interface','calls'):
            ref,files,value=proof()
            if mode=='calls':value['calls']=value['calls'][:1]
            elif mode=='path':value['signals'][0]['path']='/foreign'
            else:value['signals'][0]['interface']='org.freedesktop.systemd1.Unit'
            with self.assertRaises(m.Refused):self.project(dict(m._MISSING_TIMER),value,ref,files)

    def test_file_state_cannot_choose_alternate_link_target_or_unowned_name(self):
        ref,files,value=proof(enabled=True)
        files['timers.target.wants/'+UNIT]['target']='/outside/'+UNIT
        with self.assertRaises(m.Refused):self.project(dict(m._MISSING_TIMER),value,ref,files)
        with self.assertRaises(m.Refused):m._unit_load_policy(dict(m._MISSING_TIMER),unit='jcv-podcast-cards.timer',
            operation='LoadUnit',unit_install_dir=DIRECTORY,unit_file=ref,file_state=files)

    def test_retire_requires_owned_new_file_and_link_already_absent(self):
        ref,files,value=proof('RetireUnit');files[UNIT]=copy.deepcopy(ref['row'])
        with self.assertRaises(m.Refused):self.project(loaded(),value,ref,files)

    def protocol(self,bus,*,deadline=None,show=None,inventory=None):
        ref,files=fixture()
        return m._unit_load_protocol(bus,'LoadUnit',UNIT,dict(m._MISSING_TIMER),
            {'unit_install_dir':DIRECTORY,'unit_file':ref,'file_state':files},1,
            show or (lambda unit,timeout:loaded()),inventory or (lambda directory:copy.deepcopy(files)),
            lambda refs:{DIRECTORY+'/'+UNIT:copy.deepcopy(ref['row'])},
            deadline_monotonic=time.monotonic()+2 if deadline is None else deadline)

    def test_protocol_balances_exact_owned_ref_without_any_start(self):
        bus=FakeBus();value=self.protocol(bus)
        self.assertEqual(bus.calls,['LoadUnit','RefUnit','UnrefUnit'])
        self.assertEqual(value['properties'],loaded())

    def test_deadline_file_drift_or_foreign_job_cannot_mutate_through_protocol(self):
        bus=FakeBus()
        with self.assertRaises(m.Refused):self.protocol(bus,deadline=time.monotonic()-1)
        self.assertEqual(bus.calls,[])
        with self.assertRaises(m.Refused):self.protocol(FakeBus(),inventory=lambda directory:{})
        with self.assertRaisesRegex(m.Refused,'SYSTEMD_JOB_CONFLICT'):self.protocol(FakeBus(conflict=True))

    def test_protocol_foreign_readback_is_rejected_and_own_connection_closed(self):
        bus=FakeBus()
        with self.assertRaises(m.Refused):self.protocol(bus,show=lambda unit,timeout:{**loaded(),'LastTriggerUSec':'foreign'})
        self.assertTrue(bus.closed)
        self.assertEqual(bus.calls,['LoadUnit','RefUnit'])


class NativePrivateTests(unittest.TestCase):
    def test_real_closed_memfd_load_and_retire_uuid_without_start_or_reload(self):
        self.assertEqual(os.geteuid(),0,'Native evidence requires root to drop to a real approved owner')
        self.assertGreater(OWNER.pw_uid,0,'Invoke via sudo from the approved nonzero owner')
        self.assertGreater(OWNER.pw_gid,0)
        native_directory=OWNER.pw_dir+'/.config/systemd/user'
        owner={'name':OWNER.pw_name,'uid':OWNER.pw_uid,'gid':OWNER.pw_gid}
        base='jcv-private-load-'+uuid.uuid4().hex;unit=base+'.timer';service=base+'.service'
        directory=Path(native_directory);owned={};descriptors=[]
        record={'unit':unit,'sourceSha256':SHA,'operations':[],'globalReload':False,'start':False}
        def create(name,raw):
            path=directory/name
            fd=os.open(path,os.O_RDWR|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW|os.O_CLOEXEC,0o600)
            descriptors.append(fd)
            os.fchown(fd,OWNER.pw_uid,OWNER.pw_gid)
            offset=0
            while offset<len(raw):offset+=os.write(fd,raw[offset:])
            os.fsync(fd);st=os.fstat(fd)
            ref={'row':{'type':'file','mode':0o600,'uid':st.st_uid,'gid':st.st_gid,'dev':st.st_dev,'ino':st.st_ino,
                        'bytes':st.st_size,'sha256':hashlib.sha256(os.pread(fd,st.st_size,0)).hexdigest()},'text':raw.decode()}
            owned[path]=ref;return ref
        def unlink(path):
            ref=owned[path]
            self.assertEqual(m._manager_inventory(native_directory)[path.name],ref['row'])
            path.unlink();owned.pop(path)
        try:
            create(service,b'[Unit]\nDescription=Private no-start unit-load evidence\n[Service]\nType=oneshot\nExecStart=/usr/bin/true\n')
            raw=('[Unit]\nDescription=Private no-start unit-load evidence\n[Timer]\nOnActiveSec=1h\nUnit='+service+'\n[Install]\nWantedBy=timers.target\n').encode()
            ref=create(unit,raw)
            files=m._manager_inventory(native_directory)
            self.assertEqual(files[unit],ref['row'])
            value=m.run_unit_load(owner,OWNER.pw_dir,'LoadUnit',unit,dict(m._MISSING_TIMER),unit_install_dir=native_directory,
                unit_file=ref,file_state=files,timeout_sec=5,deadline_monotonic=time.monotonic()+8)
            record['operations'].append(value)
            after=m.project_unit_load(dict(m._MISSING_TIMER),value,unit=unit,operation='LoadUnit',source_sha256=SHA,
                unit_install_dir=native_directory,unit_file=ref,file_state=files)
            self.assertEqual(after,loaded(unit,directory=native_directory));self.assertNotEqual(value['pid'],os.getpid())
            self.assertEqual(value['sourceSha256'],SHA)
            unlink(directory/unit)
            missing_files=m._manager_inventory(native_directory)
            restored=m.run_unit_load(owner,OWNER.pw_dir,'RetireUnit',unit,after,unit_install_dir=native_directory,
                unit_file=ref,file_state=missing_files,timeout_sec=5,deadline_monotonic=time.monotonic()+8)
            record['operations'].append(restored)
            self.assertEqual(restored['properties'],m._MISSING_TIMER)
            self.assertEqual(m._manager_inventory(native_directory),missing_files)
            self.assertEqual(os.pread(descriptors[-1],len(raw),0),raw)
        finally:
            for path in tuple(owned):unlink(path)
            for fd in descriptors:os.close(fd)
            record['cleanup']='only exact UUID files removed; no global Reload or StartUnit'
            (HERE/'native-load-retire-proof.json').write_text(json.dumps(record,indent=2)+'\n')


if __name__=='__main__':unittest.main(verbosity=2)
