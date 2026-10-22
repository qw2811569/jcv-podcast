#!/usr/bin/env python3
"""Closed retire algebra and a root -> real owner UUID activation experiment.

SYNTHETIC proofs below test algebra only. CI selects RetireActivationTests;
NativePrivateTests separately requires sudo from a real nonzero owner/userbus.
Root/WAL transaction ancestry remains an independent integration obligation;
these JSON fixtures cannot prove it.
"""
import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import time
import unittest
import uuid

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('retire_unit_load_fixture', HERE/'test_native_unit_load.py')
t = importlib.util.module_from_spec(spec); spec.loader.exec_module(t)
m, SHA, UNIT, DIRECTORY, OWNER = t.m, t.SHA, t.UNIT, t.DIRECTORY, t.OWNER


def job(operation, properties, *, unit=UNIT, source=SHA, number=1):
    return {'schema':'friday-native-systemd-job/v1', 'operation':operation, 'unit':unit,
            'jobPath':'/org/freedesktop/systemd1/job/'+str(number), 'jobId':number,
            'result':'done', 'properties':copy.deepcopy(properties), 'pid':100+number,
            'startTicks':200+number, 'sourceSha256':source, 'foreignJobs':[]}


def pair(state='disabled'):
    before = t.loaded(state=state)
    active = {**before, 'ActiveState':'active', 'SubState':'waiting',
              'InvocationID':'b'*32, 'NextElapseUSecRealtime':''}
    stopped = {**active, 'ActiveState':'inactive', 'SubState':'dead', 'NextElapseUSecRealtime':'n/a'}
    return {'startBefore':before, 'startProof':job('StartUnit',active),
            'stopProof':job('StopUnit',stopped,number=2)}


def retire_fixture(state='disabled'):
    ref,files,value = t.proof('RetireUnit', enabled=state=='enabled')
    activation = pair(state)
    value['retireActivationSha256'] = m._retire_activation_sha256(activation)
    return copy.deepcopy(activation['stopProof']['properties']),activation,ref,files,value


class RetireActivationTests(unittest.TestCase):
    def project(self, before, activation, ref, files, value, *, unit=UNIT):
        return m.project_unit_load(before,value,unit=unit,operation=value['operation'],source_sha256=SHA,
            unit_install_dir=DIRECTORY,unit_file=ref,file_state=files,retire_activation=activation)

    def test_full_start_stop_pair_retires_enabled_and_disabled_to_exact_missing(self):
        for state in ('enabled','disabled'):
            with self.subTest(state=state):
                before,activation,ref,files,value = retire_fixture(state)
                self.assertEqual(self.project(before,activation,ref,files,value),m._MISSING_TIMER)
                self.assertEqual(set(value['properties']),set(m.PROPS))
                self.assertEqual(before['InvocationID'],'b'*32)
                old = copy.deepcopy(value);old.pop('retireActivationSha256')
                with self.assertRaises(m.Refused):self.project(before,None,ref,files,old)

    def test_start_before_is_only_missing_plus_the_three_fixed_loaded_fields(self):
        for field,bad in [('InvocationID','c'*32),('LastTriggerUSec','foreign'),('Result','failed'),
                ('NextElapseUSecRealtime','n/a'),('ActiveState','active'),('MainPID','1'),
                ('DropInPaths','/foreign.conf'),('FragmentPath','/foreign.timer'),('UnitFileState','static')]:
            with self.subTest(field=field):
                before,a,ref,files,value = retire_fixture();a['startBefore'][field]=bad
                with self.assertRaises(m.Refused):self.project(before,a,ref,files,value)

    def test_current_before_must_equal_the_entire_derived_stop_row(self):
        for field,bad in [('InvocationID','c'*32),('LastTriggerUSec','foreign'),('Result','failed'),
                ('NextElapseUSecRealtime',''),('UnitFileState','enabled'),('SubState','waiting'),
                ('ControlGroup','/foreign'),('FragmentPath','/foreign.timer')]:
            with self.subTest(field=field):
                before,a,ref,files,value = retire_fixture();before[field]=bad
                with self.assertRaises(m.Refused):self.project(before,a,ref,files,value)

    def test_original_job_envelope_scope_causality_and_full_properties_remain_required(self):
        changes = [('operation','Reload'),('unit','jcv-private-load-'+'c'*32+'.timer'),
                   ('jobId',True),('jobPath','/org/freedesktop/systemd1/job/999'),('pid',0),
                   ('startTicks',True),('result','failed'),('foreignJobs',[['foreign']])]
        for stage in ('startProof','stopProof'):
            for field,bad in changes:
                with self.subTest(stage=stage,field=field):
                    before,a,ref,files,value = retire_fixture();a[stage][field]=bad
                    with self.assertRaises(m.Refused):self.project(before,a,ref,files,value)
            for field in ('LastTriggerUSec','Result','FragmentPath'):
                with self.subTest(stage=stage,property=field):
                    before,a,ref,files,value = retire_fixture();a[stage]['properties'][field]='foreign'
                    with self.assertRaises(m.Refused):self.project(before,a,ref,files,value)

    def test_pair_sources_must_match_but_wal_must_prove_the_historical_source(self):
        before,a,ref,files,value = retire_fixture();a['stopProof']['sourceSha256']='f'*64
        with self.assertRaises(m.Refused):self.project(before,a,ref,files,value)
        # A historical helper can differ from today's retire source.  This is
        # algebraically valid; only root's sealed transaction witness owns it.
        a['startProof']['sourceSha256']='f'*64
        value['retireActivationSha256']=m._retire_activation_sha256(a)
        self.assertEqual(self.project(before,a,ref,files,value),m._MISSING_TIMER)

    def test_closed_pair_and_nested_property_shapes_refuse_extra_or_missing_keys(self):
        for change in ('extra','missing','start-extra','stop-extra','properties-missing','startBefore-extra'):
            with self.subTest(change=change):
                before,a,ref,files,value=retire_fixture()
                if change=='extra':a['transaction']='caller-claim'
                elif change=='missing':a.pop('stopProof')
                elif change=='start-extra':a['startProof']['transaction']='caller-claim'
                elif change=='stop-extra':a['stopProof']['transaction']='caller-claim'
                elif change=='properties-missing':a['stopProof']['properties'].pop('MainPID')
                else:a['startBefore']['extra']=''
                with self.assertRaises(m.Refused):self.project(before,a,ref,files,value)

    def test_only_retire_can_carry_activation_and_files_must_already_be_absent(self):
        ref,files,value=t.proof();a=pair()
        with self.assertRaises(m.Refused):self.project(dict(m._MISSING_TIMER),a,ref,files,value)
        before,a,ref,files,value=retire_fixture();files[UNIT]=copy.deepcopy(ref['row'])
        with self.assertRaises(m.Refused):self.project(before,a,ref,files,value)
        before,a,ref,files,value=retire_fixture()
        files['timers.target.wants/'+UNIT]={**t.row('symlink',99),'mode':0o777,'target':DIRECTORY+'/'+UNIT}
        with self.assertRaises(m.Refused):self.project(before,a,ref,files,value)

    def test_proof_binds_exact_activation_hash_and_default_envelope_stays_closed(self):
        for change in ('missing','mismatch','extra'):
            with self.subTest(change=change):
                before,a,ref,files,value=retire_fixture()
                if change=='missing':value.pop('retireActivationSha256')
                elif change=='mismatch':value['retireActivationSha256']='0'*64
                else:value['activation']=a
                with self.assertRaises(m.Refused):self.project(before,a,ref,files,value)
        ref,files,value=t.proof('RetireUnit');value['retireActivationSha256']='0'*64
        with self.assertRaises(m.Refused):self.project(t.loaded(),None,ref,files,value)

    def test_retire_proof_cannot_adopt_foreign_missing_properties_or_lose_cause(self):
        for change in ('InvocationID','LastTriggerUSec','LoadState','calls','signals','foreignJobs'):
            with self.subTest(change=change):
                before,a,ref,files,value=retire_fixture()
                if change in m.PROPS:value['properties'][change]='foreign'
                elif change=='foreignJobs':value[change]=[['foreign']]
                else:value[change]=[]
                with self.assertRaises(m.Refused):self.project(before,a,ref,files,value)

    def test_fixed_real_deadline_service_mapping_and_private_default(self):
        unit='jcv-podcast-friday-cards-deadline.timer'
        text=('[Unit]\nDescription=SYNTHETIC fixed deadline mapping\n[Timer]\n'
              'Unit=jcv-podcast@friday-cards-deadline.service\nPersistent=false\n'
              'OnActiveSec=1h\n[Install]\nWantedBy=timers.target\n')
        def load(text):
            ref={'row':t.row('file',13,bytes=len(text.encode()),sha256=hashlib.sha256(text.encode()).hexdigest()),'text':text}
            return m._unit_load_policy(dict(m._MISSING_TIMER),unit=unit,operation='LoadUnit',unit_install_dir=DIRECTORY,
                                      unit_file=ref,file_state={'':t.row(),unit:ref['row']})
        self.assertEqual(load(text),t.loaded(unit))
        for bad in (text.replace('Unit=jcv-podcast@friday-cards-deadline.service\n',''),
                    text.replace('jcv-podcast@friday-cards-deadline.service',unit[:-6]+'.service'),
                    text.replace('jcv-podcast@friday-cards-deadline.service','foreign.service')):
            with self.assertRaises(m.Refused):load(bad)
        ref,files=t.fixture()
        self.assertEqual(m._unit_load_policy(dict(m._MISSING_TIMER),unit=UNIT,operation='LoadUnit',
            unit_install_dir=DIRECTORY,unit_file=ref,file_state=files),t.loaded())

    def test_payload_exact_closed_shape_and_expired_authority_refuse_before_child(self):
        before,a,ref,files,_=retire_fixture()
        # Validate the production payload's real readonly account/home guard;
        # the protocol/projector fixtures otherwise keep SYNTHETIC path names.
        native_directory=OWNER.pw_dir+'/.config/systemd/user'
        for props in (before,a['startBefore'],a['startProof']['properties'],a['stopProof']['properties']):
            props['FragmentPath']=native_directory+'/'+UNIT
        payload={'owner':{'name':OWNER.pw_name,'uid':OWNER.pw_uid,'gid':OWNER.pw_gid},'home':OWNER.pw_dir,
                 'operation':'RetireUnit','unit':UNIT,'before':before,'timeout':1,'deadline':time.monotonic()+8,
                 'policy':{'unit_install_dir':native_directory,'unit_file':ref,'file_state':files,'retire_activation':a}}
        m._validate_load_payload(payload)
        for change in ('policy-extra','pair-extra','operation','expired','home'):
            with self.subTest(change=change):
                bad=copy.deepcopy(payload)
                if change=='policy-extra':bad['policy']['callerAuthority']=True
                elif change=='pair-extra':bad['policy']['retire_activation']['callerAuthority']=True
                elif change=='operation':bad['operation']='StartUnit'
                elif change=='expired':bad['deadline']=time.monotonic()-1
                else:bad['home']='/SYNTHETIC/unapproved-home'
                with self.assertRaises(m.Refused):m._validate_load_payload(bad)

    def protocol(self,bus,*,show=None,deadline=None,activation=None):
        before,a,ref,files,_=retire_fixture()
        return m._unit_load_protocol(bus,'RetireUnit',UNIT,before,
            {'unit_install_dir':DIRECTORY,'unit_file':ref,'file_state':files,'retire_activation':a if activation is None else activation},
            1,show or (lambda unit,timeout:dict(m._MISSING_TIMER)),lambda directory:copy.deepcopy(files),
            lambda refs:self.fail('Retire must not read a new fragment'),
            deadline_monotonic=time.monotonic()+2 if deadline is None else deadline)

    def test_synthetic_retire_protocol_calls_only_load_and_binds_pair_hash(self):
        bus=t.FakeBus();value=self.protocol(bus)
        self.assertEqual(bus.calls,['LoadUnit'])
        self.assertEqual(value['properties'],m._MISSING_TIMER)
        self.assertEqual(value['retireActivationSha256'],m._retire_activation_sha256(pair()))

    def test_synthetic_retained_object_foreign_job_and_expiry_never_reload_or_unref(self):
        bus=t.FakeBus()
        with self.assertRaisesRegex(m.Refused,'^SYSTEMD_RETIRE_REQUIRES_RELOAD$'):
            self.protocol(bus,show=lambda unit,timeout:pair()['stopProof']['properties'])
        self.assertEqual(bus.calls,['LoadUnit'])
        bus=t.FakeBus()
        with self.assertRaisesRegex(m.Refused,'^AUTHORITY_EXPIRED$'):
            self.protocol(bus,deadline=time.monotonic()-1)
        self.assertEqual(bus.calls,[])
        with self.assertRaisesRegex(m.Refused,'^SYSTEMD_JOB_CONFLICT$'):self.protocol(t.FakeBus(conflict=True))


class NativePrivateTests(unittest.TestCase):
    def test_real_uuid_load_start_stop_cas_unlink_and_retire_exact_missing(self):
        self.assertEqual(os.getuid(),0,'Native proof requires real root -> real approved owner')
        self.assertEqual(os.geteuid(),0)
        self.assertGreater(OWNER.pw_uid,0,'Invoke via sudo from the approved nonzero owner')
        self.assertGreater(OWNER.pw_gid,0)
        native_directory=OWNER.pw_dir+'/.config/systemd/user'
        owner={'name':OWNER.pw_name,'uid':OWNER.pw_uid,'gid':OWNER.pw_gid}
        base='jcv-private-load-'+uuid.uuid4().hex;unit=base+'.timer';service=base+'.service'
        directory=Path(native_directory);owned={};descriptors=[];holder=None;parent=os.open(directory,os.O_RDONLY|os.O_DIRECTORY|os.O_CLOEXEC)
        record={'unit':unit,'service':service,'sourceSha256':SHA,'operations':[],'observations':[],
                'globalReload':False,'externalUnref':False,'bootstrapEdge':'explicit immutable source-bundle fixture',
                'nativeSessionOrSixModuleEntry':False,'files':{},'success':False}
        def demote():os.setgroups([]);os.setgid(owner['gid']);os.setuid(owner['uid']);os.chdir(OWNER.pw_dir)
        env={'HOME':OWNER.pw_dir,'USER':OWNER.pw_name,'LOGNAME':OWNER.pw_name,'PATH':'/usr/bin:/bin',
             'LANG':'C.UTF-8','LC_ALL':'C.UTF-8','XDG_RUNTIME_DIR':'/run/user/%d'%OWNER.pw_uid,
             'DBUS_SESSION_BUS_ADDRESS':'unix:path=/run/user/%d/bus'%OWNER.pw_uid}
        def command(*args):
            cp=subprocess.run(['/usr/bin/systemctl','--user',*args],stdin=subprocess.DEVNULL,capture_output=True,
                env=env,preexec_fn=demote,start_new_session=True,timeout=5)
            return {'args':list(args),'exit':cp.returncode,'stdout':cp.stdout.decode(),'stderr':cp.stderr.decode()}
        def observe(label,name,props=m.PROPS):
            value=command('show',name,'--all',*[arg for key in props for arg in ('-p',key)])
            record['observations'].append({'label':label,**value})
            self.assertEqual(value['exit'],0)
            values=dict(line.split('=',1) for line in value['stdout'].splitlines())
            if name.endswith('.timer'):
                for key in ('MainPID','ControlGroup'):
                    if key not in values:values[key]=''
                self.assertEqual(set(values),set(m.PROPS))
            return values
        def create(name,raw):
            fd=os.open(name,os.O_RDWR|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW|os.O_CLOEXEC,0o600,dir_fd=parent)
            descriptors.append(fd);os.fchown(fd,OWNER.pw_uid,OWNER.pw_gid)
            offset=0
            while offset<len(raw):offset+=os.write(fd,raw[offset:])
            os.fsync(fd);st=os.fstat(fd)
            ref={'row':{'type':'file','mode':0o600,'uid':st.st_uid,'gid':st.st_gid,'dev':st.st_dev,'ino':st.st_ino,
                        'bytes':st.st_size,'sha256':hashlib.sha256(os.pread(fd,st.st_size,0)).hexdigest()},'text':raw.decode()}
            ro=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_CLOEXEC,dir_fd=parent);descriptors.append(ro)
            self.assertEqual((os.fstat(ro).st_dev,os.fstat(ro).st_ino),(st.st_dev,st.st_ino))
            owned[name]=(ref,ro);record['files'][name]=copy.deepcopy(ref['row']);return ref,ro
        def unlink(name):
            ref,ro=owned[name];st=os.stat(name,dir_fd=parent,follow_symlinks=False)
            self.assertEqual((st.st_dev,st.st_ino,st.st_uid,st.st_gid,st.st_size),
                (ref['row']['dev'],ref['row']['ino'],ref['row']['uid'],ref['row']['gid'],ref['row']['bytes']))
            self.assertEqual(m._manager_inventory(native_directory)[name],ref['row'])
            self.assertEqual(hashlib.sha256(os.pread(ro,st.st_size,0)).hexdigest(),ref['row']['sha256'])
            os.unlink(name,dir_fd=parent);owned.pop(name);os.fsync(parent)
        try:
            self.assertEqual(observe('baseline-missing',unit),m._MISSING_TIMER)
            create(service,b'[Unit]\nDescription=Private UUID activation retirement proof\n[Service]\nType=oneshot\nExecStart=/usr/bin/true\n')
            raw=('[Unit]\nDescription=Private UUID activation retirement proof\n[Timer]\nOnActiveSec=1h\nUnit='+service+'\n[Install]\nWantedBy=timers.target\n').encode()
            ref,ro=create(unit,raw);files=m._manager_inventory(native_directory)
            # A standalone LoadUnit does not keep the object alive: its own
            # temporary reference is released and the inactive unit may be
            # GC'd (that path is test_native_unit_load's NativePrivate case).
            # The existing missing-unit primitive's single RefUnit itself loads
            # and HOLDS the unit for the activation pair below.
            holder=m.run_unit_reference(owner,OWNER.pw_dir,unit,dict(m._MISSING_TIMER),deadline_monotonic=time.monotonic()+8,
                timeout_sec=5,policy={'unit_install_dir':native_directory,'unit_file':ref,'file_state':files})
            record['operations'].append(holder.proof)
            initial=holder.proof['properties']
            self.assertEqual(initial,t.loaded(unit,directory=native_directory))
            self.assertEqual((holder.proof['branch'],holder.proof['calls'],holder.proof['sourceSha256'],holder.proof['before']),
                             ('missing',[{'method':'RefUnit','unit':unit}],SHA,m._MISSING_TIMER))
            record['startAttempted']=True
            start=m.run_timer_job(owner,OWNER.pw_dir,'StartUnit',unit,initial,timeout_sec=5,deadline_monotonic=time.monotonic()+8)
            record['operations'].append(start)
            active=m.project_timer_activation(initial,start,unit=unit,operation='StartUnit',source_sha256=SHA)
            stop=m.run_timer_job(owner,OWNER.pw_dir,'StopUnit',unit,active,timeout_sec=5,deadline_monotonic=time.monotonic()+8)
            record['operations'].append(stop)
            stopped=m.project_timer_activation(active,stop,unit=unit,operation='StopUnit',source_sha256=SHA)
            activation={'startBefore':initial,'startProof':start,'stopProof':stop}
            record['retireActivation']=copy.deepcopy(activation)
            unlink(unit);missing_files=m._manager_inventory(native_directory)
            self.assertEqual(os.pread(ro,len(raw),0),raw)
            # Own holder only; with the fragment unlinked and the timer stopped the
            # release must prove this unit's GC (removed + two NoSuchUnit).
            record['operations'].append(holder.close(deadline_monotonic=time.monotonic()+8,expected=stopped,gc=True));holder=None
            retire=m.run_unit_load(owner,OWNER.pw_dir,'RetireUnit',unit,stopped,unit_install_dir=native_directory,
                unit_file=ref,file_state=missing_files,retire_activation=activation,timeout_sec=5,
                deadline_monotonic=time.monotonic()+8)
            record['operations'].append(retire)
            self.assertEqual(m.project_unit_load(stopped,retire,unit=unit,operation='RetireUnit',source_sha256=SHA,
                unit_install_dir=native_directory,unit_file=ref,file_state=missing_files,retire_activation=activation),m._MISSING_TIMER)
            self.assertEqual(observe('retire-exact-missing',unit),m._MISSING_TIMER)
            self.assertEqual(m._manager_inventory(native_directory),missing_files)
            self.assertEqual(observe('service-never-started',service,('LoadState','ActiveState','SubState','MainPID','InvocationID')),
                {'LoadState':'loaded','ActiveState':'inactive','SubState':'dead','MainPID':'0','InvocationID':''})
            self.assertEqual(os.pread(ro,len(raw),0),raw)
            record['success']=True
        except BaseException as exc:
            record['error']={'type':type(exc).__name__,'message':str(exc)}
            record['observations'].append({'label':'failure-timer-readback',**command('show',unit,'--all')})
            raise
        finally:
            try:
                # Cleanup targets only this just-created UUID; it never reloads
                # a manager or releases another connection's reference.
                record['cleanupStop']=command('stop',unit)
                if holder is not None:
                    try:record['operations'].append(holder.close(deadline_monotonic=time.monotonic()+8,
                                                                 expected=holder.proof['properties'],gc=False))
                    except Exception as exc:record.setdefault('cleanupErrors',[]).append(str(exc))
                    holder=None
                for name in tuple(owned):unlink(name)
                self.assertFalse(os.path.lexists(directory/unit));self.assertFalse(os.path.lexists(directory/service))
                record['cleanupTimer']=observe('cleanup-timer',unit)
                record['cleanupService']=observe('cleanup-service',service,('LoadState','ActiveState','SubState','MainPID','InvocationID'))
                self.assertEqual(record['cleanupTimer'],m._MISSING_TIMER)
                self.assertEqual(record['cleanupService'],{'LoadState':'not-found','ActiveState':'inactive','SubState':'dead','MainPID':'0','InvocationID':''})
                record['cleanup']='exact UUID files removed, timer/service not-found + inactive read back'
            finally:
                for fd in descriptors:os.close(fd)
                os.close(parent)
                (HERE/'native-activation-retire-proof.json').write_text(json.dumps(record,indent=2)+'\n')


if __name__=='__main__':unittest.main(verbosity=2)
