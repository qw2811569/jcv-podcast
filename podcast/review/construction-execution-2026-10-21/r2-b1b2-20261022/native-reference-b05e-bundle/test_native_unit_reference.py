"""SYNTHETIC reference protocol/FD tests; NativePrivateTests is opt-in root/userbus.

The historical candidate-vs-base AST scope audit stays with its R receipt.
PureTests needs no candidate base source or named host account.
"""
import copy,hashlib,importlib.util,json,os,pwd,socket,subprocess,time,unittest,uuid
from pathlib import Path
from unittest import mock
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('reference_candidate',HERE/'native_systemd.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
SOURCE=(HERE/'native_systemd.py').read_bytes();SHA=hashlib.sha256(SOURCE).hexdigest()
m._VERIFIED_BUNDLE={'native_systemd.py':SOURCE}
OWNER=pwd.getpwuid(os.getuid() or int(os.environ.get('SUDO_UID','0')))
owner={'name':OWNER.pw_name,'uid':OWNER.pw_uid,'gid':OWNER.pw_gid}
DIRECTORY='/SYNTHETIC/friday-native-reference-tests/.config/systemd/user'
UNIT='jcv-private-reference-'+'a'*32+'.timer'
def before(unit=UNIT,*,directory=DIRECTORY):
    return {**m._MISSING_TIMER,'LoadState':'loaded','FragmentPath':directory+'/'+unit,'UnitFileState':'disabled'}
def payload(policy=None):
    # The closed payload validator requires the real account's home. Its only
    # filesystem observation is readonly home identity; no userbus is opened.
    return {'owner':owner,'home':OWNER.pw_dir,'unit':UNIT,
            'before':before(directory=OWNER.pw_dir+'/.config/systemd/user'),'timeout':1,
            'deadline':time.monotonic()+30,'controlFd':4,'parentPid':123,'policy':policy}
LOAD_UNIT='jcv-private-load-'+'b'*32+'.timer'
def missing_policy(unit=LOAD_UNIT):
    text='[Unit]\nDescription=Private\n[Timer]\nOnActiveSec=1h\n[Install]\nWantedBy=timers.target\n'
    raw=text.encode();row={'type':'file','mode':0o600,'uid':OWNER.pw_uid,'gid':OWNER.pw_gid,'dev':1,'ino':7,
                           'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}
    state={'':{'type':'directory','mode':0o700,'uid':OWNER.pw_uid,'gid':OWNER.pw_gid,'dev':1,'ino':5},unit:row}
    return {'unit_install_dir':OWNER.pw_dir+'/.config/systemd/user','unit_file':{'row':row,'text':text},'file_state':state}
class Bus:
    """SYNTHETIC one-connection manager: models RefUnit load+hold and Refs."""
    def __init__(self,unit=UNIT,props=None,loaded=True,after=None):
        self.events=[];self.conflict=False;self.unit=unit;self.loaded=loaded
        self.props=copy.deepcopy(props if props is not None else before());self.after=after
        self.refs=[];self.removed=[];self.serial=10;self.gc_signal=True;self.reads=[];self.job_rows=[]
        self.reference_audit=False
    def subscribe(self,s):self.events.append('subscribe');self.sink=s
    def subscribe_manager(self,s):self.events.append('manager');self.manager=s
    def subscribe_removed(self,unit):self.events.append(('removed-match',unit))
    def manager_subscribe(self):self.events.append('subscription')
    def drain(self):pass
    def process(self,_seconds):pass
    def jobs(self):return copy.deepcopy(self.job_rows)
    def manager_owner(self):return ':1.9'
    def manager_uid(self,owner):return OWNER.pw_uid
    def unique_name(self):return ':1.77'
    def bus_fd(self):return 0
    def get_unit(self,name):
        self.events.append(('GetUnit',name))
        return m._load_object_path(name) if self.loaded else None
    def get_property(self,path,interface,prop,signature):
        if prop=='Refs':return list(self.refs)
        value=self.props[prop]
        if signature=='u':return int(value or 0)
        if signature=='t':return 0
        if signature=='as':return [] if not value else value.split()
        if signature=='ay':return bytes.fromhex(value)
        return value
    def reference(self,unit,acquire):
        self.events.append(('reference',unit,acquire))
        if self.conflict:self.sink('JobNew',1,'/org/freedesktop/systemd1/job/1',unit,None)
        if acquire:
            self.refs.append(':1.77')
            if not self.loaded:self.loaded=True;self.props=copy.deepcopy(self.after)
    def unref(self,unit):
        self.events.append(('UnrefUnit',unit));self.refs.remove(':1.77');self.serial+=1;cookie=self.serial
        if self.gc_signal:
            self.loaded=False;self.serial+=1
            self.removed.append({'sender':':1.9','headerPath':'/org/freedesktop/systemd1','name':unit,
                                 'objectPath':m._load_object_path(unit),'cookie':self.serial})
        return cookie
def ready(unit=UNIT):
    return {'managerEpoch':':1.9','sender':':1.77','objectPath':m._load_object_path(unit),'bus':{'fd':0,'dev':os.fstat(0).st_dev,'ino':os.fstat(0).st_ino}}
class PureTests(unittest.TestCase):
    def test_only_fixed_lanes_or_private_uuid_allowed(self):
        for lane in m._REFERENCE_LANES:
            p=payload();p['unit']='jcv-podcast-'+lane+'.timer'
            p['before']=before(p['unit'],directory=OWNER.pw_dir+'/.config/systemd/user');m._reference_payload(p)
        for unit in ('safe.timer','jcv-private-reference-bad.timer','jcv-podcast-cards.service','../bad.timer'):
            p=payload();p['unit']=unit;p['before']=before(unit)
            with self.assertRaises(m.Refused):m._reference_payload(p)
    def test_deadline_home_owner_and_exact_schema_refuse(self):
        for mode in ('deadline','home','owner','extra','missing','bool','absent','nopolicy'):
            p=payload()
            if mode=='deadline':p['deadline']=time.monotonic()-1
            elif mode=='home':p['home']='/SYNTHETIC/unapproved-home'
            elif mode=='owner':p['owner']={**owner,'uid':0}
            elif mode=='extra':p['command']='StartUnit'
            elif mode=='missing':p.pop('deadline')
            elif mode=='bool':p['controlFd']=True
            elif mode=='nopolicy':p.pop('policy')
            else:p['before']=m._MISSING_TIMER
            with self.subTest(mode=mode),self.assertRaises(m.Refused):m._reference_payload(p)
    def test_missing_branch_is_only_exact_missing_load_unit_with_file_only_state(self):
        p=payload(missing_policy());p['unit']=LOAD_UNIT;p['before']=dict(m._MISSING_TIMER)
        after=m._reference_payload(p)
        self.assertEqual((after['LoadState'],after['FragmentPath'],after['UnitFileState']),
                         ('loaded',OWNER.pw_dir+'/.config/systemd/user/'+LOAD_UNIT,'disabled'))
        for mode in ('loaded-before','wrong-unit','dir'):
            q=copy.deepcopy(p)
            if mode=='loaded-before':q['before']=before(LOAD_UNIT)
            elif mode=='wrong-unit':q['unit']=UNIT;q['policy']=missing_policy(UNIT)
            else:q['policy']['unit_install_dir']='/elsewhere'
            with self.subTest(mode=mode),self.assertRaises(m.Refused):m._reference_payload(q)
    def test_control_protocol_exact_order_and_no_authority_expansion(self):
        props=before()
        self.assertEqual(m._reference_command({'op':'check','sequence':1,'expected':props},1),'check')
        self.assertEqual(m._reference_command({'op':'close','sequence':1,'deadline':time.monotonic()+3,
                                               'expected':props,'gc':False},1),'close')
        for value in ({'op':'StartUnit','sequence':1,'expected':props},{'op':'check','sequence':2,'expected':props},
                      {'op':'check','sequence':True,'expected':props},{'op':'check','sequence':1},
                      {'op':'check','sequence':1,'expected':props,'unit':'x'},
                      {'op':'close','sequence':1,'expected':props,'gc':False},
                      {'op':'close','sequence':1,'deadline':time.monotonic()+3,'expected':props,'gc':1},
                      {'op':'close','sequence':1,'deadline':time.monotonic()-1,'expected':props,'gc':False}):
            with self.assertRaises(m.Refused):m._reference_command(value,1)
    def test_seqpacket_framing_and_truncation(self):
        a,b=socket.socketpair(socket.AF_UNIX,socket.SOCK_SEQPACKET)
        try:
            m._reference_send(a,{'op':'check','sequence':1});self.assertEqual(m._reference_receive(b,.2),{'op':'check','sequence':1})
            a.send(b'x'*(m._REFERENCE_LIMIT+1))
            with self.assertRaisesRegex(m.Refused,'REFERENCE_PROTOCOL'):m._reference_receive(b,.2)
        finally:a.close();b.close()
    def test_loaded_ref_reads_on_same_bus_and_binds_sender_epoch_refs(self):
        bus=Bus()
        got=m._reference_acquire(bus,UNIT,before(),before(),None,1,time.monotonic()+3,OWNER.pw_uid)
        self.assertEqual(bus.events[:5],['subscribe','manager',('removed-match',UNIT),'subscription',('GetUnit',UNIT)])
        self.assertEqual([e for e in bus.events if e[0]=='reference'],[('reference',UNIT,True)])
        self.assertEqual((got['properties'],got['sender'],got['managerEpoch'],got['refs'],got['branch']),
                         (before(),':1.77',':1.9',[':1.77'],'loaded'))
        self.assertEqual(got['objectPath'],m._load_object_path(UNIT))
    def test_missing_ref_itself_loads_and_holds_without_loadunit(self):
        policy=missing_policy();after=m._unit_load_policy(m._MISSING_TIMER,unit=LOAD_UNIT,operation='LoadUnit',**policy)
        bus=Bus(LOAD_UNIT,props=m._MISSING_TIMER,loaded=False,after=after)
        with mock.patch.object(m,'_manager_inventory',return_value=policy['file_state']), \
             mock.patch.object(m,'_manager_file_rows',side_effect=lambda refs:{k:v['row'] for k,v in refs.items()}):
            got=m._reference_acquire(bus,LOAD_UNIT,m._MISSING_TIMER,after,policy,1,time.monotonic()+3,OWNER.pw_uid)
        self.assertEqual(got['branch'],'missing');self.assertEqual(got['properties'],after)
        self.assertEqual([e for e in bus.events if type(e) is tuple and e[0] in ('reference','LoadUnit')],
                         [('reference',LOAD_UNIT,True)])
        self.assertEqual(bus.events.index(('GetUnit',LOAD_UNIT)) < bus.events.index(('reference',LOAD_UNIT,True)),True)
    def test_missing_ref_refuses_when_manager_already_holds_or_files_drift(self):
        policy=missing_policy();after=m._unit_load_policy(m._MISSING_TIMER,unit=LOAD_UNIT,operation='LoadUnit',**policy)
        bus=Bus(LOAD_UNIT,props=after,loaded=True,after=after)
        with self.assertRaisesRegex(m.Refused,'SYSTEMD_STATE_MISMATCH'):
            m._reference_acquire(bus,LOAD_UNIT,m._MISSING_TIMER,after,policy,1,time.monotonic()+3,OWNER.pw_uid)
        bus=Bus(LOAD_UNIT,props=m._MISSING_TIMER,loaded=False,after=after)
        with mock.patch.object(m,'_manager_inventory',return_value={}),self.assertRaisesRegex(m.Refused,'SYSTEMD_FILES_CHANGED'):
            m._reference_acquire(bus,LOAD_UNIT,m._MISSING_TIMER,after,policy,1,time.monotonic()+3,OWNER.pw_uid)
        self.assertFalse(any(type(e) is tuple and e[0]=='reference' for e in bus.events))
    def test_ref_conflict_drift_and_expiry_no_success(self):
        bus=Bus();bus.conflict=True
        with self.assertRaisesRegex(m.Refused,'SYSTEMD_JOB_CONFLICT'):
            m._reference_acquire(bus,UNIT,before(),before(),None,1,time.monotonic()+3,OWNER.pw_uid)
        bus=Bus(props={**before(),'InvocationID':'b'*32})
        with self.assertRaisesRegex(m.Refused,'SYSTEMD_STATE_MISMATCH'):
            m._reference_acquire(bus,UNIT,before(),before(),None,1,time.monotonic()+3,OWNER.pw_uid)
        bus=Bus()
        with self.assertRaisesRegex(m.Refused,'AUTHORITY_EXPIRED'):
            m._reference_acquire(bus,UNIT,before(),before(),None,1,time.monotonic()-1,OWNER.pw_uid)
        self.assertFalse(any(type(x) is tuple and x[0]=='reference' for x in bus.events))
        bus=Bus()
        with self.assertRaisesRegex(m.Refused,'REFERENCE_IDENTITY'):
            m._reference_acquire(bus,UNIT,before(),before(),None,1,time.monotonic()+3,OWNER.pw_uid+1)
    def test_check_reads_current_sealed_properties_and_own_ref_only(self):
        bus=Bus();bus.refs=[':1.77']
        self.assertEqual(m._reference_verify(bus,ready(),UNIT,before())[1],[':1.77'])
        with self.assertRaisesRegex(m.Refused,'SYSTEMD_PROPERTIES_CHANGED'):
            m._reference_verify(bus,ready(),UNIT,{**before(),'Result':'exit-code'})
        bus.refs=[':1.5']
        with self.assertRaisesRegex(m.Refused,'REFERENCE_NOT_OWNED'):m._reference_verify(bus,ready(),UNIT,before())
        bus.refs=[':1.77']
        with mock.patch.object(bus,'manager_owner',return_value=':1.10'),self.assertRaisesRegex(m.Refused,'SYSTEMD_OWNER_CHANGED'):
            m._reference_verify(bus,ready(),UNIT,before())
        self.assertFalse(any(type(e) is tuple and e[0] in ('reference','UnrefUnit') for e in bus.events))
    def test_gc_release_invalidates_prior_removed_and_requires_later_exact_signal(self):
        bus=Bus();bus.refs=[':1.77']
        stale={'sender':':1.9','headerPath':'/org/freedesktop/systemd1','name':UNIT,
               'objectPath':m._load_object_path(UNIT),'cookie':3}
        bus.removed.append(stale)  # e.g. emitted by an earlier held daemon-reload
        value={'deadline':time.monotonic()+3,'gc':True,'expected':before()}
        removed,gone,after,refs=m._reference_release(bus,ready(),UNIT,value,1)
        self.assertGreater(removed['cookie'],11);self.assertEqual((gone,after,refs),(2,None,None))
        self.assertEqual([e for e in bus.events if e[0]=='UnrefUnit'],[('UnrefUnit',UNIT)])
        bus=Bus();bus.refs=[':1.77'];bus.gc_signal=False;bus.removed.append(stale)
        with self.assertRaisesRegex(m.Refused,'REFERENCE_GC_UNOBSERVED'):
            m._reference_release(bus,ready(),UNIT,{**value,'deadline':time.monotonic()+3},0.05)
        bus=Bus();bus.refs=[':1.77']
        original=bus.unref
        def foreign(unit):
            cookie=original(unit);bus.removed[-1]['sender']=':1.666';return cookie
        bus.unref=foreign
        with self.assertRaisesRegex(m.Refused,'REFERENCE_GC_UNOBSERVED'):
            m._reference_release(bus,ready(),UNIT,{**value,'deadline':time.monotonic()+3},1)
    def test_pending_same_unit_job_refuses_check_and_release_before_unref(self):
        row=[41,UNIT,'start','waiting','/org/freedesktop/systemd1/job/41',m._load_object_path(UNIT)]
        for gc in (False,True):
            bus=Bus();bus.refs=[':1.77'];bus.job_rows=[row]
            with self.subTest(op='check'),self.assertRaisesRegex(m.Refused,'SYSTEMD_JOB_CONFLICT'):
                m._reference_verify(bus,ready(),UNIT,before())
            with self.subTest(gc=gc),self.assertRaisesRegex(m.Refused,'SYSTEMD_JOB_CONFLICT'):
                m._reference_release(bus,ready(),UNIT,{'deadline':time.monotonic()+3,'gc':gc,'expected':before()},1)
            self.assertFalse(any(e[0]=='UnrefUnit' for e in bus.events if type(e) is tuple))
            self.assertTrue(bus.reference_audit)
    def test_deadline_crossed_during_last_jobs_read_refuses_before_unref(self):
        # Pi B2: the final pre-Unref drain/ListJobs may outlast the deadline.
        for gc in (False,True):
            bus=Bus();bus.refs=[':1.77'];bus.gc_signal=gc;clock=[1.0];reads=[0]
            def jobs(bus=bus):
                reads[0]+=1
                if reads[0]==3:clock[0]=3.0   # third read is release's last pre-Unref ListJobs
                return copy.deepcopy(bus.job_rows)
            bus.jobs=jobs
            with self.subTest(gc=gc),mock.patch.object(m.time,'monotonic',side_effect=lambda:clock[0]):
                m._reference_verify(bus,ready(),UNIT,before())
                with self.assertRaisesRegex(m.Refused,'^AUTHORITY_EXPIRED$'):
                    m._reference_release(bus,ready(),UNIT,{'deadline':2.0,'gc':gc,'expected':before()},1)
            self.assertEqual(reads[0],3)
            self.assertFalse(any(type(e) is tuple and e[0]=='UnrefUnit' for e in bus.events))
            self.assertEqual(bus.refs,[':1.77'])
    def test_deadline_not_crossed_still_sends_single_unref(self):
        for gc in (False,True):
            bus=Bus();bus.refs=[':1.77'];bus.gc_signal=gc
            with self.subTest(gc=gc),mock.patch.object(m.time,'monotonic',return_value=1.0):
                m._reference_release(bus,ready(),UNIT,{'deadline':2.0,'gc':gc,'expected':before()},1)
            self.assertEqual([e for e in bus.events if type(e) is tuple and e[0]=='UnrefUnit'],[('UnrefUnit',UNIT)])
    def test_non_gc_release_keeps_unit_and_drops_only_own_ref(self):
        bus=Bus();bus.refs=[':1.5',':1.77'];bus.gc_signal=False
        removed,gone,after,refs=m._reference_release(bus,ready(),UNIT,
            {'deadline':time.monotonic()+3,'gc':False,'expected':before()},1)
        self.assertEqual((removed,gone,after,refs),(None,0,before(),[':1.5']))
    def test_unprivileged_cannot_spawn(self):
        with mock.patch.object(m.os,'getuid',return_value=OWNER.pw_uid),self.assertRaisesRegex(m.Refused,'PRIVILEGE_FAILURE'):
            m.run_unit_reference(owner,OWNER.pw_dir,UNIT,before(),deadline_monotonic=time.monotonic()+3)
    def test_lost_control_descriptor_fails_closed_without_control_request(self):
        a,b=socket.socketpair(socket.AF_UNIX,socket.SOCK_SEQPACKET)
        h=m.UnitReference.__new__(m.UnitReference);h._closed=False;h._proc=mock.Mock()
        h._proc.poll.return_value=None;h._channel=a;h._sequence=1;h._held=False;a.close()
        try:
            with self.assertRaises(OSError):h.check(before())
            self.assertTrue(h._held)
        finally:b.close()
class NativePrivateTests(unittest.TestCase):
    def test_reference_survives_start_stop_and_releases_only_owned_connection(self):
        self.assertEqual(os.geteuid(),0)
        self.assertGreater(OWNER.pw_uid,0,'Invoke via sudo from the approved nonzero owner')
        self.assertGreater(OWNER.pw_gid,0)
        unit='jcv-private-load-'+uuid.uuid4().hex+'.timer';service=unit[:-6]+'.service'
        directory=Path(OWNER.pw_dir)/'.config/systemd/user';fds={};holders={}
        evidence={'unit':unit,'service':service,'sourceSha256':SHA,'success':False,'operations':[],
                  'noGlobalReload':True,'noForeignUnref':True,'noLoadOnRead':True,'fullNativeSession':False}
        def demote():os.setgroups([]);os.setgid(OWNER.pw_gid);os.setuid(OWNER.pw_uid);os.chdir(OWNER.pw_dir)
        env={'HOME':OWNER.pw_dir,'USER':OWNER.pw_name,'LOGNAME':OWNER.pw_name,'PATH':'/usr/bin:/bin',
             'LANG':'C.UTF-8','LC_ALL':'C.UTF-8','XDG_RUNTIME_DIR':'/run/user/%d'%OWNER.pw_uid,
             'DBUS_SESSION_BUS_ADDRESS':'unix:path=/run/user/%d/bus'%OWNER.pw_uid}
        def getunit(name):
            # Non-loading probe only: never systemctl show (it loads by name).
            p=subprocess.run(['/usr/bin/busctl','--user','call','org.freedesktop.systemd1','/org/freedesktop/systemd1',
                'org.freedesktop.systemd1.Manager','GetUnit','s',name],env=env,preexec_fn=demote,
                start_new_session=True,stdin=subprocess.DEVNULL,capture_output=True,timeout=5)
            return {'exit':p.returncode,'stdout':p.stdout.decode(),'stderr':p.stderr.decode()}
        def create(name,raw):
            fd=os.open(directory/name,os.O_RDWR|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
            os.fchown(fd,OWNER.pw_uid,OWNER.pw_gid);view=memoryview(raw)
            while view:view=view[os.write(fd,view):]
            os.fsync(fd);fds[name]=(fd,os.fstat(fd),hashlib.sha256(raw).hexdigest())
        def unlink(name):
            fd,original,sha=fds[name];st=os.lstat(directory/name)
            self.assertEqual((st.st_dev,st.st_ino,st.st_uid,st.st_gid,st.st_size),
                (original.st_dev,original.st_ino,original.st_uid,original.st_gid,original.st_size))
            self.assertEqual(hashlib.sha256(os.pread(fd,st.st_size+1,0)).hexdigest(),sha)
            os.unlink(directory/name);os.close(fd);del fds[name]
        deadline=lambda:time.monotonic()+8
        try:
            self.assertNotEqual(getunit(unit)['exit'],0)
            create(service,b'[Unit]\nDescription=Private reference lease test\n[Service]\nType=oneshot\nExecStart=/usr/bin/true\n')
            text='[Unit]\nDescription=Private reference lease test\n[Timer]\nOnActiveSec=1h\nUnit='+service+'\n[Install]\nWantedBy=timers.target\n'
            create(unit,text.encode())
            evidence['beforeRefGetUnit']=getunit(unit);self.assertNotEqual(evidence['beforeRefGetUnit']['exit'],0)
            state=m._manager_inventory(str(directory))
            policy={'unit_install_dir':str(directory),'unit_file':{'row':state[unit],'text':text},'file_state':state}
            # Truthful persistent holder: the single missing-branch RefUnit loads AND holds.
            holders['first']=m.run_unit_reference(owner,OWNER.pw_dir,unit,dict(m._MISSING_TIMER),
                deadline_monotonic=deadline(),timeout_sec=5,policy=policy)
            loaded=holders['first'].proof['properties'];evidence['operations'].append(holders['first'].proof)
            evidence['operations'].append(holders['first'].check(loaded))
            with self.assertRaisesRegex(m.Refused,'AUTHORITY_EXPIRED'):
                holders['first'].close(deadline_monotonic=time.monotonic()-1,expected=loaded,gc=False)
            start=m.run_timer_job(owner,OWNER.pw_dir,'StartUnit',unit,loaded,timeout_sec=5,deadline_monotonic=deadline())
            active=m.project_timer_activation(loaded,start,unit=unit,operation='StartUnit',source_sha256=SHA)
            evidence['operations']+=[start,holders['first'].check(active)]
            stop=m.run_timer_job(owner,OWNER.pw_dir,'StopUnit',unit,active,timeout_sec=5,deadline_monotonic=deadline())
            stopped=m.project_timer_activation(active,stop,unit=unit,operation='StopUnit',source_sha256=SHA)
            evidence['operations']+=[stop,holders['first'].check(stopped)]
            # The loaded branch attaches to a unit that is truthfully held.
            holders['other']=m.run_unit_reference(owner,OWNER.pw_dir,unit,stopped,deadline_monotonic=deadline(),timeout_sec=5)
            evidence['operations'].append(holders['other'].proof)
            lost=m.run_unit_reference(owner,OWNER.pw_dir,unit,stopped,deadline_monotonic=deadline(),timeout_sec=5)
            evidence['lostControlProof']=lost.proof
            lost._channel.close()
            with self.assertRaises(OSError):lost.check(stopped)
            self.assertTrue(lost._held);self.assertEqual(lost._proc.wait(timeout=5),70);os.close(lost._source_fd)
            evidence['lostControl']='HELD refusal; child EOF closed only its connection; no release success claimed'
            evidence['operations'].append(holders.pop('first').close(deadline_monotonic=deadline(),expected=stopped,gc=False))
            evidence['operations'].append(holders['other'].check(stopped));evidence['foreignRefPreserved']=True
            unlink(unit);unlink(service)
            evidence['operations'].append(holders['other'].check(stopped))   # cached FragmentPath, file ABSENT
            evidence['operations'].append(holders.pop('other').close(deadline_monotonic=deadline(),expected=stopped,gc=True))
            self.assertNotEqual(getunit(unit)['exit'],0)
            evidence['success']=True
        except BaseException as exc:
            evidence['error']={'type':type(exc).__name__,'message':str(exc)}
            raise
        finally:
            try:
                for name,item in tuple(holders.items()):
                    try:evidence['operations'].append(item.close(deadline_monotonic=time.monotonic()+8,
                                                                 expected=item.proof['properties'],gc=False))
                    except Exception as exc:evidence.setdefault('cleanupErrors',[]).append((name,str(exc)))
                for name in tuple(fds):unlink(name)
                evidence['cleanupTimer']=getunit(unit);evidence['cleanupService']=getunit(service)
                self.assertNotEqual(evidence['cleanupTimer']['exit'],0)
                evidence['cleanup']='exact UUID files absent; GetUnit (non-loading) refuses both names; holders reaped'
            finally:(HERE/'native-reference-proof.json').write_text(json.dumps(evidence,indent=2,default=str)+'\n')

if __name__=='__main__':unittest.main(verbosity=2)
