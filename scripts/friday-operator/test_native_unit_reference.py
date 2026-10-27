"""SYNTHETIC reference protocol/FD tests; NativePrivateTests is opt-in root/userbus.

StagingServicePrep{Pure,Custody}Tests (F5, design 8cc8d0b2…) use a labeled
SYNTHETIC bus/spawn/metadata/root; StagingServicePrepNativeTests is staging-only
through the installed bootstrap and fails closed anywhere else.

The historical candidate-vs-base AST scope audit stays with its R receipt.
PureTests needs no candidate base source or named host account.
"""
import copy,hashlib,importlib.util,io,json,os,pickle,pwd,socket,subprocess,threading,time,types,unittest,uuid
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

# ---------------------------------------------------------------------------
# F5 staging deadline service prep (Pi ACCEPT_DESIGN 8cc8d0b2…).  Every bus,
# spawn, metadata answer, root uid and account below is SYNTHETIC and labeled;
# the validators, child protocol, FS custody, inventory, journal and the real
# trust._CapturePolicy receiver are the production code.
PREP_UNITS=OWNER.pw_dir+'/.config/systemd/user'
PREP_TEMPLATE=PREP_UNITS+'/jcv-podcast@.service'
PREP_PIN=PREP_UNITS+'/jcv-podcast@.service.d/pins.conf'
MAN,CFG='1'*64,'2'*64
TEMPLATE_TEXT=('[Unit]\nDescription=JCV friday cards deadline\n[Service]\nType=oneshot\n'
               'ExecStart=/usr/bin/true\nEnvironment=PODCAST_LANE=friday-cards-deadline\n')
def pin_text(man=MAN,cfg=CFG):
    return '[Service]\nEnvironment=PODCAST_VM_MANIFEST_SHA256=%s\nEnvironment=PODCAST_VM_CONFIG_SHA256=%s\n'%(man,cfg)
def prep_expected(template=PREP_TEMPLATE,pin=PREP_PIN,man=MAN,cfg=CFG):
    return m._prep_expected(TEMPLATE_TEXT,pin_text(man,cfg),template,pin,{'manifest':man,'config':cfg})
def prep_payload(**changes):
    value={'schema':m._PREP_PAYLOAD_SCHEMA,'prepId':'prep-'+'c'*32,'owner':dict(owner),'home':OWNER.pw_dir,
           'unit':m._PREP_SERVICE,'template':PREP_TEMPLATE,'pinFile':PREP_PIN,'expected':prep_expected(),
           'deadline':time.monotonic()+30,'timeout':1,'controlFd':4,'parentPid':123}
    value.update(changes);return value
class PrepBus(Bus):
    """SYNTHETIC owner manager for the fixed template instance: the one
    RefUnit loads AND holds; typed Service reads include Environment."""
    def __init__(self,expected=None,env=None):
        expected=expected or prep_expected()
        super().__init__(m._PREP_SERVICE,props=expected['properties'],loaded=False,after=expected['properties'])
        self.env=list(expected['environment'] if env is None else env);self.foreign=[];self.timer_loaded=False
        self.callback_error=None;self.queued=[]
    def subscribe_load(self,unit,sink):self.events.append(('load-match',unit));self.load_sink=sink
    def subscribe_owner(self,sink):self.events.append('owner-match');self.owner_sink=sink
    # Like the real sd-bus adapter: a sink refusal is stored as callback_error
    # and raised by every later drain/process (it is never cleared).
    def deliver(self,kind,*args):
        sink={'job':lambda:self.sink,'manager':lambda:self.manager,'load':lambda:self.load_sink,
              'owner':lambda:self.owner_sink}[kind]()
        try:sink(*args)
        except m.Refused as exc:self.callback_error=exc
    def queue(self,kind,*args):self.queued.append((kind,args))   # dispatched at the next drain/process
    def drain(self):
        while self.queued:
            kind,args=self.queued.pop(0);self.deliver(kind,*args)
        if self.callback_error is not None:raise self.callback_error
    def process(self,_seconds):self.drain()
    def close(self):self.events.append('close')
    def get_unit(self,name):
        self.events.append(('GetUnit',name))
        if name==m._PREP_TIMER:return m._load_object_path(name) if self.timer_loaded else None
        return m._load_object_path(name) if name==self.unit and self.loaded else None
    def get_property(self,path,interface,prop,signature):
        if prop=='Environment':return list(self.env)
        if prop=='Refs':return list(self.foreign)+list(self.refs)
        return super().get_property(path,interface,prop,signature)
def refs_sent(bus,method):
    return [e for e in bus.events if type(e) is tuple and e[0]==method]
class PrepChild:
    """SYNTHETIC process boundary: the REAL _prep_child_protocol in a thread
    over a real AF_UNIX SEQPACKET pair and a real memfd source descriptor."""
    def __init__(self,bus,payload=None,start=True):
        self.bus=bus;self.payload=payload or prep_payload()
        self.parent,self.child=socket.socketpair(socket.AF_UNIX,socket.SOCK_SEQPACKET)
        import fcntl   # the source memfd carries the real four seals, like the sealed spawn
        self.source=os.memfd_create('prep-test',os.MFD_CLOEXEC|os.MFD_ALLOW_SEALING);os.write(self.source,SOURCE)
        fcntl.fcntl(self.source,fcntl.F_ADD_SEALS,fcntl.F_SEAL_WRITE|fcntl.F_SEAL_GROW|fcntl.F_SEAL_SHRINK|fcntl.F_SEAL_SEAL)
        self.identity={'pid':4242,'startTicks':7,'sourceSha256':SHA,'unit':m._PREP_SERVICE,'uid':owner['uid'],
                       'gid':owner['gid'],'groups':[],'prepId':self.payload['prepId']}
        self.code=[];self.dead=False;self.host_watch=None
        import tempfile;self.watch_dir=tempfile.mkdtemp(prefix='prep-watch-')
        self.thread=threading.Thread(target=self._run,daemon=True)
        if start:self.thread.start()
    def _run(self):
        # SYNTHETIC parent check: a thread child has no real parent process.
        try:self.code.append(m._prep_child_protocol(self.bus,self.child,self.payload,self.identity,self.source,
                                                     lambda:not self.dead))
        finally:self.child.close()   # SYNTHETIC process exit closes the child's descriptors
    def recv(self,timeout=3):return m._reference_receive(self.parent,timeout)
    def final(self,timeout=3):
        """A reply with its complete ledger: leading EVENTS chunks joined."""
        chunks=[];messages=0
        while True:
            value=self.recv(timeout)
            if value['kind']!='EVENTS':
                if 'events' in value:value['events']=chunks+value['events']
                value['chunks']=messages;return value
            chunks+=value['events'];messages+=1
    def close(self,sequence,abort=None,commit=True,watch_dirs=None,packet=None,fds=None):
        """Drive the v3 close handshake as the parent would: close -> FENCE ->
        a REAL watch (inotify queue + sealed RO map over SCM_RIGHTS) ->
        WATCH_READY -> unref -> TAIL -> commit.  Returns the first ERROR, or
        TAIL after the commit was sent.  ``abort`` names the stage that
        answers abort instead; ``packet``/``fds`` override the handoff (faults)."""
        self.messages={};self.send({'op':'close','sequence':sequence});value=self.final()
        self.messages[value['kind']]=value
        if value['kind']!='FENCE':return value
        if abort=='fence':self.send({'op':'abort','sequence':sequence});return self.final()
        import tempfile
        self.host_watch=m._PrepHostWatch()
        for path in watch_dirs or [self.watch_dir]:
            self.host_watch.ancestry(path);self.host_watch.add(self.host_watch.directory(path),'namespace',path,['*'])
        sealed=self.host_watch.seal(self.payload['prepId'],sequence)
        if packet is not None or fds is not None:
            import array
            raw=m._prep_encode(packet if packet is not None else sealed)
            self.parent.sendmsg([raw],[(socket.SOL_SOCKET,socket.SCM_RIGHTS,array.array('i',fds if fds is not None else
                                                                                       [self.host_watch.fd,self.host_watch.map_fd]))])
        else:self.host_watch.send(self.parent,sealed)
        value=self.final();self.messages[value['kind']]=value
        if value['kind']!='WATCH_READY':return value
        if abort=='ready':self.send({'op':'abort','sequence':sequence});return self.final()
        self.send({'op':'unref','sequence':sequence});value=self.final();self.messages[value['kind']]=value
        if value['kind']!='TAIL':return value
        if abort=='tail':self.send({'op':'abort','sequence':sequence});return self.final()
        if commit:self.send({'op':'commit','sequence':sequence})
        return value
    def send(self,value):m._reference_send(self.parent,value)
    def finish(self,timeout=3):
        try:self.parent.shutdown(socket.SHUT_RDWR)
        except OSError:pass
        self.thread.join(timeout)
        if self.host_watch is not None:self.host_watch.close()
        __import__('shutil').rmtree(self.watch_dir,ignore_errors=True)
        for close in (self.parent.close,self.child.close,lambda:os.close(self.source)):
            try:close()
            except OSError:pass
        return self.code
def held_to_ready(case,bus,payload=None):
    child=PrepChild(bus,payload);before=child.recv()
    case.assertEqual((before['kind'],before['sequence']),('BEFORE',0),before)
    child.send({'op':'ref','sequence':1});ready=child.recv()
    case.assertEqual((ready['kind'],ready['sequence']),('READY',1),ready)
    return child,before,ready
class StagingServicePrepPureTests(unittest.TestCase):
    def test_payload_is_exact_and_selected_only_by_its_discriminator(self):
        self.assertEqual(m._prep_payload(prep_payload()),prep_expected())
        def drop(key):
            value=prep_payload();value.pop(key);return value
        for label,value in (('extra',{**prep_payload(),'command':'StartUnit'}),('missing',drop('deadline')),
                ('schema',prep_payload(schema='friday-native-staging-service-prep-payload/v2')),
                ('timer unit',prep_payload(unit=m._PREP_TIMER)),('other service',prep_payload(unit='jcv-podcast@cards.service')),
                ('template',prep_payload(template=PREP_UNITS+'/jcv-podcast@friday-cards-deadline.service')),
                ('pin outside drop-in',prep_payload(pinFile=PREP_UNITS+'/pins.conf')),
                ('pin not conf',prep_payload(pinFile=PREP_UNITS+'/jcv-podcast@.service.d/pins')),
                ('expired',prep_payload(deadline=time.monotonic()-1)),('nan',prep_payload(deadline=float('nan'))),
                ('bool deadline',prep_payload(deadline=True)),('beyond window',prep_payload(deadline=time.monotonic()+7200)),
                ('bool fd',prep_payload(controlFd=True)),('zero owner',prep_payload(owner={**owner,'uid':0})),
                ('prep id',prep_payload(prepId='../x')),
                ('timer-style MainPID',prep_payload(expected={**prep_expected(),'properties':{**prep_expected()['properties'],'MainPID':''}})),
                ('duplicate pin',prep_payload(expected={**prep_expected(),'environment':prep_expected()['environment']+[prep_expected()['environment'][-1]]})),
                ('missing pin',prep_payload(expected={**prep_expected(),'environment':prep_expected()['environment'][:-1]})),
                ('pins not last',prep_payload(expected={**prep_expected(),'environment':prep_expected()['environment'][::-1]}))):
            with self.subTest(label),self.assertRaises(m.Refused):m._prep_payload(value)
        # The original timer validator refuses the new schema and vice versa.
        with self.assertRaisesRegex(m.Refused,'^BAD_INPUT$'):m._reference_payload(prep_payload())
        with self.assertRaisesRegex(m.Refused,'^BAD_INPUT$'):m._prep_payload(payload())
    def test_sealed_reference_child_dispatch_uses_exact_discriminator(self):
        fd=os.memfd_create('prep-dispatch');os.write(fd,SOURCE);seen=[]
        try:
            for label,value,want in (('prep',prep_payload(),'prep'),('timer',payload(),'timer'),
                                     ('other schema',{**payload(),'schema':'x'},None),
                                     ('prep schema on timer payload',{**payload(),'schema':m._PREP_PAYLOAD_SCHEMA},None)):
                seen.clear();out=io.StringIO()
                stdin=types.SimpleNamespace(buffer=io.BytesIO(json.dumps(value).encode()))
                with self.subTest(label),mock.patch.object(m.sys,'argv',['/proc/self/fd/%d'%fd,'--sealed-reference-child',SHA]), \
                        mock.patch.object(m.sys,'stdin',stdin),mock.patch.object(m.sys,'stdout',out), \
                        mock.patch.object(m,'_prep_child',lambda *a:seen.append('prep') or 0), \
                        mock.patch.object(m,'_reference_child',lambda *a:seen.append('timer') or 0):
                    code=m._main()
                    if want is None:
                        self.assertEqual((code,seen,json.loads(out.getvalue())),(70,[],{'error':'BAD_INPUT'}))
                    else:self.assertEqual((code,seen),(0,[want]))
        finally:os.close(fd)
    def test_closed_template_and_pin_parser(self):
        got=prep_expected()
        self.assertEqual(got['environment'],['PODCAST_LANE=friday-cards-deadline',
            'PODCAST_VM_MANIFEST_SHA256='+MAN,'PODCAST_VM_CONFIG_SHA256='+CFG])
        self.assertEqual(got['properties'],{**dict.fromkeys(m.PROPS,''),'LoadState':'loaded','ActiveState':'inactive',
            'SubState':'dead','UnitFileState':'static','MainPID':'0','FragmentPath':PREP_TEMPLATE,
            'DropInPaths':PREP_PIN,'Result':'success'})
        bad={'EnvironmentFile':TEMPLATE_TEXT+'EnvironmentFile=/etc/x\n','specifier':TEMPLATE_TEXT+'Environment=LANE=%i\n',
             'reset':TEMPLATE_TEXT+'Environment=\n','override':TEMPLATE_TEXT+'Environment=PODCAST_LANE=other\n',
             'quoted':TEMPLATE_TEXT+'Environment="A=1"\n','multi':TEMPLATE_TEXT+'Environment=A=1 B=2\n',
             'install':TEMPLATE_TEXT+'[Install]\nWantedBy=default.target\n','type':TEMPLATE_TEXT.replace('oneshot','simple'),
             'pin in template':TEMPLATE_TEXT+'Environment=PODCAST_VM_CONFIG_SHA256='+CFG+'\n',
             'dependency':TEMPLATE_TEXT.replace('[Service]','Requires=x.service\n[Service]'),'continuation':TEMPLATE_TEXT+'ExecStart=/a \\\n'}
        for label,text in bad.items():
            with self.subTest(label),self.assertRaisesRegex(m.Refused,'^PREP_FILES_UNSUPPORTED$'):
                m._prep_expected(text,pin_text(),PREP_TEMPLATE,PREP_PIN,{'manifest':MAN,'config':CFG})
        for label,pin in (('drift',pin_text(man='3'*64)),('order',pin_text().replace('MANIFEST','X').replace('CONFIG','MANIFEST').replace('X','CONFIG')),
                          ('extra',pin_text()+'Environment=A=1\n'),('section',pin_text().replace('[Service]','[Unit]'))):
            with self.subTest(label),self.assertRaisesRegex(m.Refused,'^PREP_FILES_UNSUPPORTED$'):
                m._prep_expected(TEMPLATE_TEXT,pin,PREP_TEMPLATE,PREP_PIN,{'manifest':MAN,'config':CFG})
    def test_existing_repo_template_parses_and_specifiers_stay_closed(self):
        real=(HERE.parent.parent/'deploy/systemd-user-formal/jcv-podcast@.service').read_text()
        got=m._prep_expected(real,pin_text(),PREP_TEMPLATE,PREP_PIN,{'manifest':MAN,'config':CFG})
        self.assertEqual(got['environment'],['PODCAST_NOTIFY_ISOLATE_SECONDARY=1','TZ=Asia/Taipei','PODCAST_DISABLE_DESKTOP_ALERT=1',
            'PATH=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin:/home/chenkuichen/.local/bin:/usr/local/bin:/usr/bin:/bin',
            'PODCAST_VM_MANIFEST_SHA256='+MAN,'PODCAST_VM_CONFIG_SHA256='+CFG])
        bad={'other specifier':real.replace('--lane %i','--lane %n'),'instance unescaped':real.replace('--begin %i','--begin %I'),
             'home specifier':real.replace('lane %i','lane %h'),'escaped percent':real.replace('lane %i','lane %%'),
             'trailing percent':real.replace('production-vm %i','production-vm %'),
             'specifier in WorkingDirectory':real.replace('/podcast\n','/podcast/%i\n',1),
             'specifier in UMask':real.replace('UMask=0077','UMask=%i'),'specifier in Environment':real.replace('TZ=Asia/Taipei','TZ=%i'),
             'quota specifier':real.replace('CPUQuota=100%','CPUQuota=%i'),'quota double':real.replace('CPUQuota=100%','CPUQuota=100%%'),
             'quota suffix':real.replace('CPUQuota=100%','CPUQuota=100%i'),'EnvironmentFile':real+'EnvironmentFile=/etc/x\n',
             'reset':real+'Environment=\n','duplicate':real+'Environment=TZ=UTC\n','dependency':real.replace('[Service]','After=x.service\n[Service]'),
             'unknown':real+'Restart=always\n'}
        for label,text in bad.items():
            self.assertNotEqual(text,real,label)
            with self.subTest(label),self.assertRaisesRegex(m.Refused,'^PREP_FILES_UNSUPPORTED$'):
                m._prep_expected(text,pin_text(),PREP_TEMPLATE,PREP_PIN,{'manifest':MAN,'config':CFG})
    def test_dropin_search_names_cover_instance_template_dash_and_type(self):
        self.assertEqual(m._prep_dropin_names(),{'service.d','jcv-podcast@friday-cards-deadline.service.d',
            'jcv-podcast@.service.d','jcv-.service.d','jcv-podcast@friday-.service.d','jcv-podcast@friday-cards-.service.d'})
    def test_complete_list_jobs_must_be_empty(self):
        self.assertEqual(m._prep_zero_jobs([]),[])
        other=[9,'jcv-podcast-postclose.service','start','waiting','/org/freedesktop/systemd1/job/9','/org/freedesktop/systemd1/unit/x']
        with self.assertRaisesRegex(m.Refused,'^SYSTEMD_JOB_CONFLICT$'):m._prep_zero_jobs([other])
        with self.assertRaisesRegex(m.Refused,'^SYSTEMD_PROTOCOL_ERROR$'):m._prep_zero_jobs([[9,'x']])
    def test_watch_is_strict_until_ready_then_records_and_fails_on_target(self):
        w=m._PrepWatch()
        with self.assertRaisesRegex(m.Refused,'JOB_CONFLICT'):w.job('JobNew',3,'/org/freedesktop/systemd1/job/3','other.service')
        with self.assertRaisesRegex(m.Refused,'MANAGER_CONFLICT'):w.manager('Reloading',True)
        w.strict=False;w.job('JobNew',4,'/org/freedesktop/systemd1/job/4','other.service');w.manager('Reloading',True)
        w.job('JobNew',6,'/org/freedesktop/systemd1/job/6',m._PREP_TIMER)   # legal B3 N activation: recorded
        w.job('JobRemoved',6,'/org/freedesktop/systemd1/job/6',m._PREP_TIMER,'done')
        self.assertEqual([e['signal'] for e in w.events],['JobNew','Reloading','JobNew','Reloading','JobNew','JobRemoved'])
        with self.assertRaisesRegex(m.Refused,'JOB_CONFLICT'):w.job('JobNew',5,'/org/freedesktop/systemd1/job/5',m._PREP_SERVICE)
        self.assertEqual((len(w.take()),w.take()),(7,[]))   # the whole ledger, once
    def test_child_lifecycle_one_ref_two_reads_check_and_one_gc_unref(self):
        bus=PrepBus();child,before,ready=held_to_ready(self,bus)
        try:
            self.assertEqual(before['before'],{'managerAbsent':{'service':['NoSuchUnit']*2,'timer':['NoSuchUnit']*2,'jobs':[[],[],[]]}})
            first_get=bus.events.index(('GetUnit',m._PREP_SERVICE))
            self.assertLess(bus.events.index('subscription'),first_get)
            self.assertLess(bus.events.index(('removed-match',m._PREP_SERVICE)),first_get)
            self.assertEqual(ready['observed'],{**prep_expected(),'refs':[':1.77']})
            self.assertEqual(ready['calls'],[{'method':'RefUnit','unit':m._PREP_SERVICE}])
            for sequence in (2,3):
                child.send({'op':'check','sequence':sequence});value=child.recv()
                self.assertEqual((value['kind'],value['sequence'],value['observed']),('CHECK',sequence,ready['observed']))
            self.assertEqual(refs_sent(bus,'reference'),[('reference',m._PREP_SERVICE,True)])
            self.assertEqual(refs_sent(bus,'UnrefUnit'),[])
            tail=child.close(4,commit=False)
            self.assertEqual((child.messages['FENCE']['observed'],tail['kind'],tail['observed']),
                             (ready['observed'],'TAIL',{'jobs':[],'managerEpoch':':1.9','refs':[':1.77']}))
            self.assertEqual(child.messages['WATCH_READY']['watchMapSha256'],child.host_watch.map_sha)
            self.assertEqual(refs_sent(bus,'UnrefUnit'),[])   # nothing before the commit
            child.send({'op':'commit','sequence':4});sent=child.recv();released=child.final()
            self.assertEqual((sent['kind'],released['kind'],released['noSuchUnit'],released['connectionClosed']),
                             ('UNREF_SENT','RELEASED',2,True))
            self.assertGreater(released['removed']['cookie'],sent['cookie'])
            self.assertEqual(refs_sent(bus,'UnrefUnit'),[('UnrefUnit',m._PREP_SERVICE)])
            child.thread.join(3);self.assertEqual(child.code,[0])
            self.assertFalse(any(e[0] in ('LoadUnit','StartUnit','StopUnit','Reload') for e in bus.events if type(e) is tuple))
        finally:child.finish()
    def test_child_pre_ref_refusals_send_no_ref(self):
        def loaded(bus):bus.loaded=True
        def timer(bus):bus.timer_loaded=True
        def job(bus):bus.job_rows=[[9,'other.service','start','waiting','/org/freedesktop/systemd1/job/9','/org/freedesktop/systemd1/unit/o']]
        def uid(bus):bus.manager_uid=lambda _o:OWNER.pw_uid+1
        for label,arrange,code in (('service loaded',loaded,'SYSTEMD_STATE_MISMATCH'),('N in manager',timer,'SYSTEMD_STATE_MISMATCH'),
                                   ('any job',job,'SYSTEMD_JOB_CONFLICT'),('manager uid',uid,'REFERENCE_IDENTITY')):
            bus=PrepBus();arrange(bus);child=PrepChild(bus)
            try:
                value=child.recv()
                with self.subTest(label):
                    self.assertEqual((value['kind'],value['sequence'],value['error'],value['refSent']),('ERROR',0,code,False))
                    child.thread.join(3);self.assertEqual(child.code,[70]);self.assertEqual(refs_sent(bus,'reference'),[])
            finally:child.finish()
        for label,command in (('wrong sequence',{'op':'ref','sequence':2}),('extra key',{'op':'ref','sequence':1,'unit':'x'}),
                              ('check first',{'op':'check','sequence':1})):
            bus=PrepBus();child=PrepChild(bus)
            try:
                self.assertEqual(child.recv()['kind'],'BEFORE');child.send(command);value=child.recv()
                with self.subTest(label):
                    self.assertEqual((value['kind'],value['error'],value['refSent']),('ERROR','REFERENCE_PROTOCOL',False))
                    child.thread.join(3);self.assertEqual(refs_sent(bus,'reference'),[])
            finally:child.finish()
        bus=PrepBus();child=PrepChild(bus,prep_payload(deadline=time.monotonic()+0.3))
        try:   # no ref command inside the frozen window: the wait itself expires
            self.assertEqual(child.recv()['kind'],'BEFORE');value=child.recv()
            self.assertEqual((value['error'],value['refSent']),('REFERENCE_HELD',False))
            self.assertEqual(refs_sent(bus,'reference'),[])
        finally:child.finish()
        bus=PrepBus();child=PrepChild(bus);real=time.monotonic
        try:   # the ref command arrives after the frozen deadline
            self.assertEqual(child.recv()['kind'],'BEFORE')
            with mock.patch.object(m.time,'monotonic',lambda:real()+1e6):
                child.send({'op':'ref','sequence':1});value=child.recv()
            self.assertEqual((value['error'],value['refSent']),('AUTHORITY_EXPIRED',False))
            self.assertEqual(refs_sent(bus,'reference'),[])
        finally:child.finish()
        bus=PrepBus();child=PrepChild(bus)
        try:
            self.assertEqual(child.recv()['kind'],'BEFORE');bus.loaded=True   # loaded between BEFORE and the Ref
            child.send({'op':'ref','sequence':1});value=child.recv()
            self.assertEqual((value['error'],value['refSent']),('SYSTEMD_STATE_MISMATCH',False))
            self.assertEqual(refs_sent(bus,'reference'),[])
        finally:child.finish()
    def test_child_post_ref_mismatch_holds_without_any_unref(self):
        env=prep_expected()['environment']
        cases=(('pin missing',lambda b:setattr(b,'env',env[:-1]),'SYSTEMD_PROPERTIES_CHANGED'),
               ('pin duplicated',lambda b:setattr(b,'env',env+[env[-1]]),'SYSTEMD_PROPERTIES_CHANGED'),
               ('extra entry',lambda b:setattr(b,'env',env+['X=1']),'SYSTEMD_PROPERTIES_CHANGED'),
               ('wrong pin',lambda b:setattr(b,'env',env[:-1]+['PODCAST_VM_CONFIG_SHA256='+'9'*64]),'SYSTEMD_PROPERTIES_CHANGED'),
               ('running MainPID',lambda b:b.after.update(MainPID='77'),'SYSTEMD_PROPERTIES_CHANGED'),
               ('invocation',lambda b:b.after.update(InvocationID='a'*32),'SYSTEMD_PROPERTIES_CHANGED'),
               ('cgroup',lambda b:b.after.update(ControlGroup='/user.slice/x'),'SYSTEMD_PROPERTIES_CHANGED'),
               ('foreign ref',lambda b:b.foreign.append(':1.5'),'REFERENCE_NOT_OWNED'))
        for label,arrange,code in cases:
            bus=PrepBus();arrange(bus);child=PrepChild(bus)
            try:
                self.assertEqual(child.recv()['kind'],'BEFORE');child.send({'op':'ref','sequence':1});value=child.recv()
                with self.subTest(label):
                    self.assertEqual((value['kind'],value['sequence'],value['error'],value['refSent'],value['unrefSent']),
                                     ('ERROR',1,code,True,False))
                    for sequence,op in ((2,'check'),(3,'close')):
                        child.send({'op':op,'sequence':sequence});self.assertEqual(child.recv()['error'],'PREP_HELD')
                    self.assertTrue(child.thread.is_alive());self.assertEqual(refs_sent(bus,'UnrefUnit'),[])
                    self.assertIn(':1.77',bus.refs)
            finally:child.finish()
    def test_close_drift_refuses_before_unref_and_keeps_the_connection(self):
        row=[9,'other.service','start','waiting','/org/freedesktop/systemd1/job/9','/org/freedesktop/systemd1/unit/o']
        for label,arrange,code in (('foreign ref',lambda b:b.foreign.append(':1.5'),'REFERENCE_NOT_OWNED'),
                                   ('any job',lambda b:setattr(b,'job_rows',[row]),'SYSTEMD_JOB_CONFLICT'),
                                   ('property',lambda b:b.props.update(Result='exit-code'),'SYSTEMD_PROPERTIES_CHANGED'),
                                   ('environment',lambda b:b.env.append('X=1'),'SYSTEMD_PROPERTIES_CHANGED'),
                                   ('epoch',lambda b:setattr(b,'manager_owner',lambda:':1.10'),'SYSTEMD_OWNER_CHANGED')):
            bus=PrepBus();child,_before,_ready=held_to_ready(self,bus)
            try:
                arrange(bus);child.send({'op':'close','sequence':2});value=child.recv()
                with self.subTest(label):
                    self.assertEqual((value['kind'],value['error'],value['unrefSent']),('ERROR',code,False))
                    child.send({'op':'close','sequence':3});self.assertEqual(child.recv()['error'],'PREP_HELD')
                    self.assertTrue(child.thread.is_alive());self.assertEqual(refs_sent(bus,'UnrefUnit'),[])
            finally:child.finish()
    def test_check_is_read_only_and_refuses_a_foreign_ref_or_drift(self):
        bus=PrepBus();child,_before,ready=held_to_ready(self,bus)
        try:
            for sequence,(arrange,undo,code) in enumerate(((lambda:bus.foreign.append(':1.5'),lambda:bus.foreign.clear(),'REFERENCE_NOT_OWNED'),
                    (lambda:bus.env.append('X=1'),lambda:bus.env.pop(),'SYSTEMD_PROPERTIES_CHANGED')),start=2):
                arrange();child.send({'op':'check','sequence':2*sequence-2});value=child.recv()
                self.assertEqual((value['kind'],value['error'],value['unrefSent']),('ERROR',code,False))
                undo();child.send({'op':'check','sequence':2*sequence-1});value=child.recv()
                self.assertEqual((value['kind'],value['observed']),('CHECK',ready['observed']))
            self.assertEqual((refs_sent(bus,'reference'),refs_sent(bus,'UnrefUnit')),([('reference',m._PREP_SERVICE,True)],[]))
        finally:child.finish()
    def test_signal_already_received_in_the_last_pre_unref_read_refuses_the_unref(self):
        # Pi R4: the final ListJobs returns [] but has dispatched a conflicting
        # job signal (stored callback refusal); an epoch/Refs drift seen in the
        # same final reads also refuses.  Unref=0, connection kept.
        def job(bus):bus.queue('job','JobNew',8,'/org/freedesktop/systemd1/job/8','other.service',None)
        def epoch(bus):bus.manager_owner=lambda:':1.10'
        def refs(bus):bus.foreign.append(':1.5')
        for label,arrange,code in (('completed short-lived job',job,'SYSTEMD_JOB_CONFLICT'),
                                   ('epoch',epoch,'SYSTEMD_OWNER_CHANGED'),('foreign ref',refs,'REFERENCE_NOT_OWNED')):
            bus=PrepBus();child,_b,_r=held_to_ready(self,bus);reads=[0];original=bus.jobs
            def jobs(bus=bus,arrange=arrange):
                reads[0]+=1
                if reads[0]==4:arrange(bus)   # during the tail ListJobs (the last pre-Unref jobs read)
                return original()
            try:
                bus.jobs=jobs;value=child.close(2)
                with self.subTest(label):
                    self.assertEqual((value['kind'],value['error'],value['unrefSent'],reads[0]),('ERROR',code,False,4))
                    self.assertEqual(refs_sent(bus,'UnrefUnit'),[]);self.assertTrue(child.thread.is_alive())
            finally:child.finish()
    def test_received_service_invalidation_before_unref_refuses(self):
        # Pi F5-C2: a PropertiesChanged/UnitRemoved already received in the
        # last pre-Unref read is drift even if no later typed read happens.
        def changed(bus):
            bus.env.append('X=1');bus.queue('load','PropertiesChanged',m._PREP_SERVICE,m._load_object_path(m._PREP_SERVICE),'org.freedesktop.systemd1.Service')
        def removed(bus):bus.queue('load','UnitRemoved',m._PREP_SERVICE,m._load_object_path(m._PREP_SERVICE),'')
        for label,arrange in (('PropertiesChanged',changed),('UnitRemoved',removed)):
            bus=PrepBus();child,_b,_r=held_to_ready(self,bus);reads=[0];original=bus.jobs
            def jobs(bus=bus,arrange=arrange):
                reads[0]+=1
                if reads[0]==4:arrange(bus)   # the tail ListJobs
                return original()
            try:
                bus.jobs=jobs;value=child.close(2)
                with self.subTest(label):
                    self.assertEqual((value['kind'],value['error'],value['unrefSent']),('ERROR','SYSTEMD_PROPERTIES_CHANGED',False))
                    self.assertIn(label,[e['signal'] for e in value['events']])
                    self.assertEqual(refs_sent(bus,'UnrefUnit'),[]);self.assertTrue(child.thread.is_alive())
            finally:child.finish()
    def test_acquire_holding_and_own_gc_service_signals_stay_legal(self):
        bus=PrepBus();original_ref=bus.reference;original_unref=bus.unref
        def reference(unit,acquire):   # the RefUnit's own load signals
            original_ref(unit,acquire);bus.queue('load','UnitNew',unit,m._load_object_path(m._PREP_SERVICE),'');bus.queue('load','PropertiesChanged',unit,m._load_object_path(m._PREP_SERVICE),'org.freedesktop.systemd1.Unit')
        def unref(unit):   # the own GC signals after the Unref
            cookie=original_unref(unit);bus.queue('load','PropertiesChanged',unit,m._load_object_path(m._PREP_SERVICE),'org.freedesktop.systemd1.Unit');bus.queue('load','UnitRemoved',unit,m._load_object_path(m._PREP_SERVICE),'');return cookie
        bus.reference=reference;bus.unref=unref
        child,_b,ready=held_to_ready(self,bus)
        try:
            self.assertEqual([e['signal'] for e in ready['events']],['UnitNew','PropertiesChanged'])
            bus.queue('load','PropertiesChanged',m._PREP_SERVICE,m._load_object_path(m._PREP_SERVICE),'org.freedesktop.systemd1.Unit')   # holding history
            child.send({'op':'check','sequence':2});value=child.final()
            self.assertEqual((value['kind'],[e['signal'] for e in value['events']]),('CHECK',['PropertiesChanged']))
            self.assertEqual(child.close(3)['kind'],'TAIL');sent=child.recv();released=child.final()
            self.assertEqual((sent['kind'],released['kind']),('UNREF_SENT','RELEASED'))
            self.assertEqual([e['signal'] for e in released['events']],['PropertiesChanged','UnitRemoved'])
        finally:child.finish()
    def test_c1_scm_rights_and_map_faults_refuse_and_close_received_fds(self):
        import array
        def fresh():
            bus=PrepBus();child,_b,_r=held_to_ready(self,bus);return bus,child
        cases=[]
        bus,child=fresh();child.send({'op':'close','sequence':2});self.assertEqual(child.final()['kind'],'FENCE');child.finish()
        def run(label,build):
            bus,child=fresh()
            try:
                child.send({'op':'close','sequence':2});self.assertEqual(child.final()['kind'],'FENCE')
                hw=m._PrepHostWatch();child.host_watch=hw
                hw.ancestry(child.watch_dir);hw.add(hw.directory(child.watch_dir),'namespace',child.watch_dir,['*'])
                packet=hw.seal(child.payload['prepId'],2);extra=[]
                fds,packet=build(hw,packet,extra)
                before=len(os.listdir('/proc/self/fd'))
                raw=m._prep_encode(packet)
                child.parent.sendmsg([raw],[(socket.SOL_SOCKET,socket.SCM_RIGHTS,array.array('i',fds))])
                value=child.final()
                with self.subTest(label):
                    self.assertEqual((value['kind'],value.get('error'),value.get('unrefSent')),('ERROR','PREP_WATCH_GAP',False))
                    self.assertEqual(refs_sent(bus,'UnrefUnit'),[]);self.assertTrue(child.thread.is_alive())
                    self.assertEqual(len(os.listdir('/proc/self/fd')),before)   # every received FD closed by the child
                for fd in extra:os.close(fd)
            finally:child.finish()
        def pipe(extra):
            r,w=os.pipe();extra+=[r,w];return r
        def unsealed(hw,extra):
            fd=os.memfd_create('rw');os.write(fd,os.pread(hw.map_fd,hw.map_bytes,0));extra.append(fd);return fd
        def other_map(hw,packet,extra):
            other=m._PrepHostWatch();d=__import__('tempfile').mkdtemp();other.add(other.directory(d),'namespace',d,['*'])
            p2=other.seal(packet['prepId'],2);extra.append(os.dup(other.map_fd));other.close()
            return [hw.fd,extra[-1]],p2
        for label,build in (('one fd',lambda hw,p,e:([hw.fd],p)),
                            ('three fds',lambda hw,p,e:([hw.fd,hw.map_fd,pipe(e)],p)),
                            ('pipe is not a queue',lambda hw,p,e:([pipe(e),hw.map_fd],p)),
                            ('map not sealed/RO',lambda hw,p,e:([hw.fd,unsealed(hw,e)],p)),
                            ('map hash',lambda hw,p,e:([hw.fd,hw.map_fd],{**p,'mapSha256':'0'*64})),
                            ('map bytes',lambda hw,p,e:([hw.fd,hw.map_fd],{**p,'mapBytes':p['mapBytes']+1})),
                            ('kernel watch set differs from map',other_map),
                            ('CTRUNC',lambda hw,p,e:([hw.fd,hw.map_fd]+[hw.fd]*20,p)),
                            ('wrong sequence',lambda hw,p,e:([hw.fd,hw.map_fd],{**p,'sequence':3}))):
            run(label,build)
    def test_c1_kernel_fdinfo_membership_is_checked_against_the_map(self):
        # A forged map keeps every wd of the live queue but alters one field:
        # only the kernel fdinfo comparison (sdev major/minor, ino, mask, wd
        # set) can refuse it.
        import array,fcntl,tempfile
        def forged(hw,change):
            doc=json.loads(os.pread(hw.map_fd,hw.map_bytes+1,0));change(doc['watches'])
            raw=m._prep_encode(doc);rw=os.memfd_create('forged',os.MFD_CLOEXEC|os.MFD_ALLOW_SEALING);os.write(rw,raw)
            fcntl.fcntl(rw,fcntl.F_ADD_SEALS,fcntl.F_SEAL_WRITE|fcntl.F_SEAL_GROW|fcntl.F_SEAL_SHRINK|fcntl.F_SEAL_SEAL)
            ro=os.open('/proc/self/fd/%d'%rw,os.O_RDONLY|os.O_CLOEXEC);os.close(rw)
            return ro,{'schema':m._PREP_WATCH_SCHEMA,'op':'watch','prepId':doc['prepId'],'sequence':doc['sequence'],
                       'mapBytes':len(raw),'mapSha256':hashlib.sha256(raw).hexdigest()}
        def extra(ws):ws.append({**ws[-1],'wd':ws[-1]['wd']+50})
        for label,change in (('inode',lambda ws:ws[0].update(ino=ws[0]['ino']+1)),
                             ('device',lambda ws:ws[0].update(dev=os.makedev(os.major(ws[0]['dev'])+1,os.minor(ws[0]['dev'])))),
                             ('mask',lambda ws:ws[0].update(mask=ws[0]['mask']^m._IN_ATTRIB)),
                             ('missing wd',lambda ws:ws.pop()),('extra wd',extra)):
            bus=PrepBus();child,_b,_r=held_to_ready(self,bus)
            try:
                child.send({'op':'close','sequence':2});self.assertEqual(child.final()['kind'],'FENCE')
                d=tempfile.mkdtemp();hw=m._PrepHostWatch();child.host_watch=hw
                hw.add(hw.directory(d),'namespace',d,['*']);f=os.path.join(d,'x');open(f,'w').write('x')
                while m._prep_inotify_read(hw.fd):pass   # the parent's own pre-handoff drain
                hw.add(hw.open_file(f),'held-file',f,[]);hw.seal(child.payload['prepId'],2)
                ro,packet=forged(hw,change)
                child.parent.sendmsg([m._prep_encode(packet)],[(socket.SOL_SOCKET,socket.SCM_RIGHTS,array.array('i',[hw.fd,ro]))])
                os.close(ro);value=child.final()
                with self.subTest(label):
                    self.assertEqual((value['kind'],value.get('error'),value.get('unrefSent')),('ERROR','PREP_WATCH_GAP',False))
                    self.assertEqual(refs_sent(bus,'UnrefUnit'),[])
            finally:child.finish()
    def test_c1_watch_source_gaps_keep_every_decoded_event_in_order(self):
        # Pi R1: a gap in one raw batch never drops the decoded prefix; the
        # gap is an explicit marker after its cause; the tail is never guessed.
        import struct
        ev=lambda wd,mask,cookie,name=b'':struct.pack('iIII',wd,mask,cookie,len(name))+name
        index={1:{'wd':1,'bindings':[{'role':'namespace','path':'/d','names':['x']}]}}
        valid=ev(1,m._IN_MODIFY,71,b'y\0\0\0');later=ev(1,m._IN_MODIFY,73,b'y\0\0\0')
        got=lambda cookie:{'signal':'inotify','wd':1,'mask':m._IN_MODIFY,'cookie':cookie,'name':'y'}
        cases={'malformed tail':(valid+b'\x01\x00\x00',[got(71),{'signal':'inotify-gap','gap':'parse','offset':20,'tailBytes':3}]),
               'length past end':(valid+struct.pack('iIII',1,2,72,99),[got(71),{'signal':'inotify-gap','gap':'parse','offset':20,'tailBytes':16}]),
               'bad name':(valid+ev(1,2,72,b'\xff\0\0\0'),[got(71),{'signal':'inotify-gap','gap':'parse','offset':20,'tailBytes':20}]),
               'unknown wd':(valid+ev(9,2,72)+later,[got(71),{'signal':'inotify','wd':9,'mask':2,'cookie':72,'name':''},
                                                     {'signal':'inotify-gap','gap':'unknown-wd','wd':9,'mask':2},got(73)]),
               'overflow':(valid+ev(-1,m._IN_Q_OVERFLOW,0)+later,[got(71),{'signal':'inotify','wd':-1,'mask':m._IN_Q_OVERFLOW,'cookie':0,'name':''},
                                                                 {'signal':'inotify-gap','gap':'overflow','wd':-1,'mask':m._IN_Q_OVERFLOW},got(73)]),
               'unmount':(valid+ev(1,m._IN_UNMOUNT,0),[got(71),{'signal':'inotify','wd':1,'mask':m._IN_UNMOUNT,'cookie':0,'name':''},
                                                      {'signal':'inotify-gap','gap':'unmount','wd':1,'mask':m._IN_UNMOUNT}]),
               'limit':(valid+later+valid,[got(71),got(73),{'signal':'inotify-gap','gap':'limit','unaccountedEvents':1,'tailBytes':0}])}
        for label,(raw,expected) in cases.items():
            with self.subTest(label):
                batches=[raw];received=[]
                read=lambda fd:batches.pop(0) if batches else self.fail('read after a gap')
                limit=2 if label=='limit' else m._PREP_WATCH_EVENTS_LIMIT
                with mock.patch.object(m,'_prep_inotify_read',read),mock.patch.object(m,'_PREP_WATCH_EVENTS_LIMIT',limit),\
                     self.assertRaisesRegex(m.Refused,'^PREP_WATCH_GAP$'):
                    m._prep_watch_drain(-1,index,received.append)
                self.assertEqual(received,expected)
        received=[]   # no gap: a relevant decoded event refuses as a change, all accounted
        with mock.patch.object(m,'_prep_inotify_read',lambda fd,b=[valid+later]:b.pop() if b else b''),\
             self.assertRaisesRegex(m.Refused,'^SYSTEMD_FILES_CHANGED$'):
            m._prep_watch_drain(-1,{1:{'wd':1,'bindings':[{'role':'namespace','path':'/d','names':['y']}]}},received.append)
        self.assertEqual(received,[got(71),got(73)])
    def test_c1_watch_gaps_are_named_by_the_real_child_ledger_at_capacity(self):
        # Pi R1 (70eaf241): the REAL child _PrepWatch, not an unbounded list --
        # the lifetime ordinary capacity is shared with history, and a gap
        # marker uses its own bounded reserve, so a full ledger still names
        # its gap; events past the capacity are only counted.
        import struct
        rec=lambda cookie,wd=1,mask=m._IN_MODIFY:struct.pack('iIII',wd,mask,cookie,0)
        index={1:{'wd':1,'bindings':[{'role':'held-file','path':'/diagnostic','names':[]}]}}
        ino=lambda cookie,wd=1,mask=m._IN_MODIFY:{'signal':'inotify','wd':wd,'mask':mask,'cookie':cookie,'name':''}
        def drain(watch,batches):
            reads=list(batches)
            with mock.patch.object(m,'_prep_inotify_read',lambda fd:reads.pop(0) if reads else b''),\
                 self.assertRaisesRegex(m.Refused,'^PREP_WATCH_GAP$'):
                m._prep_watch_drain(-1,index,watch._add,watch._gap,watch.room)
            return reads
        def history(n):
            w=m._PrepWatch();w.strict=False
            for i in range(1,n+1):w.job('JobNew',i,'/org/freedesktop/systemd1/job/%d'%i,'other-%d.service'%i)
            return w
        # Pi's reproduction: empty ledger, 4096 records then one more
        w=history(0);left=drain(w,[b''.join(rec(i) for i in range(4096)),rec(4096)])
        self.assertEqual((w.events[-1],len(w.events),w.room(),left),
                         ({'signal':'inotify-gap','gap':'limit','unaccountedEvents':1,'tailBytes':0},4097,0,[]))   # drain limit and room end together
        self.assertEqual(w.events[:4096],[ino(i) for i in range(4096)])
        tail=b'\x01\x00\x00'
        cases={'parse at the last slot':(4095,[rec(71)+tail],[ino(71),{'signal':'inotify-gap','gap':'parse','offset':16,'tailBytes':3}]),
               'history full':(4096,[rec(71)+tail],[{'signal':'inotify-gap','gap':'capacity','unaccountedEvents':1,'tailBytes':3}]),
               'unknown wd then capacity':(4094,[rec(71)+rec(72,wd=9)+rec(73)],
                   [ino(71),ino(72,wd=9),{'signal':'inotify-gap','gap':'unknown-wd','wd':9,'mask':m._IN_MODIFY},
                    {'signal':'inotify-gap','gap':'capacity','unaccountedEvents':1,'tailBytes':0}]),
               'overflow then capacity':(4094,[rec(71)+rec(0,wd=-1,mask=m._IN_Q_OVERFLOW)+rec(73)],
                   [ino(71),ino(0,wd=-1,mask=m._IN_Q_OVERFLOW),{'signal':'inotify-gap','gap':'overflow','wd':-1,'mask':m._IN_Q_OVERFLOW},
                    {'signal':'inotify-gap','gap':'capacity','unaccountedEvents':1,'tailBytes':0}]),
               'two gap causes, one marker':(4090,[rec(71,wd=9)+rec(72,wd=8)+rec(73)+tail],
                   [ino(71,wd=9),{'signal':'inotify-gap','gap':'unknown-wd','wd':9,'mask':m._IN_MODIFY},ino(72,wd=8),ino(73),
                    {'signal':'inotify-gap','gap':'parse','offset':48,'tailBytes':3}])}
        for label,(n,batches,expected) in cases.items():
            with self.subTest(label):
                w=history(n);cursor=w.take();left=drain(w,batches+[rec(99)])
                self.assertEqual((len(cursor),w.events[n:],left),(n,expected,[rec(99)]))   # history kept, nothing read after the gap
                self.assertLessEqual((w.ordinary,w.gaps),(m._PREP_LEDGER_LIMIT,m._PREP_GAP_RESERVE))
                self.assertEqual(w.take(),expected)   # the not-yet-sent suffix, exactly once
        w=history(m._PREP_LEDGER_LIMIT)   # the ordinary gate is unchanged for bus signals
        with self.assertRaisesRegex(m.Refused,'^SYSTEMD_JOB_CONFLICT$'):w.job('JobNew',9999,'/org/freedesktop/systemd1/job/9999','x.service')
        for _ in range(m._PREP_GAP_RESERVE):w._gap({'signal':'inotify-gap','gap':'parse'})
        with self.assertRaisesRegex(m.Refused,'^PREP_WATCH_GAP$'):w._gap({'signal':'inotify-gap','gap':'parse'})   # bounded
        self.assertEqual(len(w.events),m._PREP_LEDGER_LIMIT+m._PREP_GAP_RESERVE)
    def test_c1_name_owner_changed_in_the_close_window_refuses(self):
        bus=PrepBus();child,_b,_r=held_to_ready(self,bus);reads=[0];original=bus.jobs
        bus.queue('owner','org.freedesktop.systemd1',':1.9',':1.9')   # holding: recorded only
        def jobs():
            reads[0]+=1
            if reads[0]==4:bus.queue('owner','org.freedesktop.systemd1',':1.9',':1.10')
            return original()
        try:
            child.send({'op':'check','sequence':2});self.assertEqual(child.final()['kind'],'CHECK')
            bus.jobs=jobs;value=child.close(3)
            self.assertEqual((value['error'],value['unrefSent'],reads[0]),('SYSTEMD_OWNER_CHANGED',False,4))
            self.assertEqual(refs_sent(bus,'UnrefUnit'),[])
        finally:child.finish()
    def test_c1_abort_at_every_handshake_stage_is_unref_zero(self):
        for stage in ('fence','ready','tail'):
            bus=PrepBus();child,_b,_r=held_to_ready(self,bus)
            try:
                value=child.close(2,abort=stage)
                with self.subTest(stage):
                    self.assertEqual((value['kind'],value['error'],value['unrefSent']),('ERROR','PREP_HELD',False))
                    self.assertEqual(refs_sent(bus,'UnrefUnit'),[]);self.assertTrue(child.thread.is_alive())
            finally:child.finish()
    def test_c1_root_ancestor_counterexample_needs_the_full_ancestry(self):
        # Real kernel: Root's counterexample -- watching only the file inode and
        # its immediate directory sees NOTHING when an unwatched ancestor is
        # renamed and a new subtree is put at the old path; the fixed ancestry
        # chain (next-component filter) sees it.
        import tempfile,shutil
        base=tempfile.mkdtemp();leaf=os.path.join(base,'a/b/c');os.makedirs(leaf);f=os.path.join(leaf,'unit')
        open(f,'w').write('x')
        try:
            narrow=m._PrepHostWatch();ffd=os.open(f,os.O_RDONLY);dfd=os.open(leaf,os.O_RDONLY|os.O_DIRECTORY)
            narrow.owned+=[ffd,dfd];narrow.add(ffd,'held-file',f,[]);narrow.add(dfd,'namespace',leaf,['unit'])
            full=m._PrepHostWatch();full.ancestry(f);full.add(full.open_file(f),'held-file',f,[])
            os.rename(os.path.join(base,'a/b'),os.path.join(base,'a/b-old'));os.makedirs(leaf);open(f,'w').write('x')
            seen=[];self.assertEqual(m._prep_inotify_read(narrow.fd),b'')   # Root's 0 events
            with self.assertRaisesRegex(m.Refused,'^SYSTEMD_FILES_CHANGED$'):m._prep_watch_drain(full.fd,full.watches,seen.append)
            self.assertTrue(any(e['name']=='b' for e in seen))
            with self.assertRaisesRegex(m.Refused,'^SYSTEMD_FILES_CHANGED$'):full.fresh()
        finally:
            narrow.close();full.close();shutil.rmtree(base,ignore_errors=True)
    def test_c1_watch_map_is_canonical_bounded_and_masks_are_merged(self):
        import tempfile
        d=tempfile.mkdtemp();f=os.path.join(d,'x');open(f,'w').write('x')
        hw=m._PrepHostWatch()
        try:
            dfd=hw.directory(d);hw.add(dfd,'namespace',d,['x']);hw.add(dfd,'namespace',d,['*'])   # same wd, two bindings
            hw.add(hw.open_file(f),'held-file',f,[])
            self.assertEqual(len(hw.watches),2)
            wd=[w for w in hw.watches.values() if w['ino']==os.stat(d).st_ino][0]
            self.assertEqual(len(wd['bindings']),2);self.assertEqual(wd['mask'],m._PREP_DIR_MASK)
            packet=hw.seal('prep-'+'c'*32,2);raw=os.pread(hw.map_fd,hw.map_bytes+1,0)
            self.assertEqual(m._prep_encode(json.loads(raw)),raw)
            m._prep_watch_verify(hw.fd,json.loads(raw)['watches'])   # kernel fdinfo: sdev major/minor, merged mask
            # P1: two different masks on ONE inode -- the kernel (fdinfo) keeps the union (IN_MASK_ADD)
            h3=m._PrepHostWatch()
            try:
                first,second=m._PREP_DIR_MASK&~m._IN_ATTRIB,m._IN_ATTRIB
                with mock.patch.object(m,'_PREP_DIR_MASK',first):h3.add(h3.directory(d),'namespace',d,['x'])
                with mock.patch.object(m,'_PREP_DIR_MASK',second):h3.add(h3.directory(d),'namespace',d,['*'])
                (row,)=m._prep_inotify_fdinfo(h3.fd).values()
                self.assertEqual((row['mask'],[w['mask'] for w in h3.watches.values()]),(first|second,[first|second]))
                m._prep_watch_verify(h3.fd,list(h3.watches.values()))
            finally:h3.close()
            with mock.patch.object(m,'_PREP_WATCH_LIMIT',1),self.assertRaisesRegex(m.Refused,'^PREP_WATCH_GAP$'):
                h2=m._PrepHostWatch()
                try:h2.add(h2.directory(d),'namespace',d,['*']);h2.add(h2.open_file(f),'held-file',f,[])
                finally:h2.close()
            with mock.patch.object(m,'_PREP_WATCH_MAP_LIMIT',8),self.assertRaisesRegex(m.Refused,'^PREP_WATCH_GAP$'):hw.seal('prep-'+'c'*32,2)
        finally:hw.close()
    def test_legal_n_activation_is_recorded_and_close_after_restore_releases(self):
        # Pi R5 / Claude S3: B3 apply's N Start/Stop jobs and reload while held
        # are history, not a poison; close requires N absent again.
        bus=PrepBus();child,_b,ready=held_to_ready(self,bus);path='/org/freedesktop/systemd1/job/%d'
        try:
            bus.timer_loaded=True
            for i,args in enumerate((('JobNew',21,path%21,m._PREP_TIMER,None),('JobRemoved',21,path%21,m._PREP_TIMER,'done'))):
                bus.queue('job',*args)
            bus.queue('manager','Reloading',True);bus.queue('manager','Reloading',False)
            child.send({'op':'check','sequence':2});value=child.final()
            self.assertEqual(value['kind'],'CHECK')
            self.assertEqual([e['signal'] for e in value['events']],['JobNew','JobRemoved','Reloading','Reloading'])
            self.assertEqual(child.close(3)['error'],'SYSTEMD_STATE_MISMATCH')   # N still loaded: Unref=0
            self.assertEqual(refs_sent(bus,'UnrefUnit'),[])
        finally:child.finish()
        bus=PrepBus();child,_b,ready=held_to_ready(self,bus)
        try:
            bus.timer_loaded=True;bus.queue('job','JobNew',22,path%22,m._PREP_TIMER,None)
            bus.queue('job','JobRemoved',22,path%22,m._PREP_TIMER,'done');bus.timer_loaded=False   # restored away
            self.assertEqual(child.close(2)['kind'],'TAIL');sent=child.recv();released=child.final()
            self.assertEqual((sent['kind'],released['kind']),('UNREF_SENT','RELEASED'))
        finally:child.finish()
        bus=PrepBus();child,_b,ready=held_to_ready(self,bus)
        try:   # the service itself got a job: it would execute -> sticky refusal
            bus.queue('job','JobNew',23,path%23,m._PREP_SERVICE,None)
            child.send({'op':'check','sequence':2});self.assertEqual(child.final()['error'],'SYSTEMD_JOB_CONFLICT')
            self.assertEqual(child.close(3)['error'],'SYSTEMD_JOB_CONFLICT')
            self.assertEqual(refs_sent(bus,'UnrefUnit'),[])
        finally:child.finish()
    def test_event_ledger_beyond_one_message_is_sent_completely(self):
        bus=PrepBus();child,_b,_r=held_to_ready(self,bus);path='/org/freedesktop/systemd1/job/%d'
        try:
            for i in range(300):bus.queue('job','JobNew',100+i,path%(100+i),'other-%d.service'%i,None)
            child.send({'op':'check','sequence':2});value=child.final()
            self.assertEqual((value['kind'],len(value['events']),value['chunks']),('CHECK',300,2))
            self.assertEqual([e['job'] for e in value['events']],list(range(100,400)))
        finally:child.finish()
    def test_fence_abort_keeps_the_connection_held_with_zero_unref(self):
        bus=PrepBus();child,_b,_r=held_to_ready(self,bus)
        try:
            for stage,sequence in (('fence',2),):
                value=child.close(sequence,abort=stage)
                self.assertEqual((value['kind'],value['error'],value['unrefSent']),('ERROR','PREP_HELD',False))
            child.send({'op':'close','sequence':3});self.assertEqual(child.final()['error'],'PREP_HELD')
            self.assertEqual(refs_sent(bus,'UnrefUnit'),[]);self.assertTrue(child.thread.is_alive())
        finally:child.finish()
    def test_deadline_crossed_in_the_last_pre_unref_read_refuses_the_unref(self):
        real=time.monotonic;offset=[0.0];reads=[0];bus=PrepBus()
        child,_before,_ready=held_to_ready(self,bus)
        original=bus.jobs
        def jobs():
            reads[0]+=1
            if reads[0]==4:offset[0]=1e6   # the tail ListJobs: the last pre-Unref jobs read
            return original()
        try:
            with mock.patch.object(m.time,'monotonic',lambda:real()+offset[0]):
                bus.jobs=jobs;value=child.close(2)
            self.assertEqual((value['error'],value['unrefSent'],reads[0]),('AUTHORITY_EXPIRED',False,4))
            self.assertEqual(refs_sent(bus,'UnrefUnit'),[]);self.assertTrue(child.thread.is_alive())
        finally:child.finish()
    def test_gc_proof_requires_a_later_exact_removed_and_never_resends(self):
        stale={'sender':':1.9','headerPath':'/org/freedesktop/systemd1','name':m._PREP_SERVICE,
               'objectPath':m._load_object_path(m._PREP_SERVICE),'cookie':3}
        def no_signal(b):b.gc_signal=False;b.removed.append(stale)
        def foreign(b):
            original=b.unref
            def unref(unit):
                cookie=original(unit);b.removed[-1]['sender']=':1.666';return cookie
            b.unref=unref
        def still_there(b):
            original=b.unref
            def unref(unit):
                cookie=original(unit);b.loaded=True;return cookie
            b.unref=unref
        for label,arrange in (('stale only',no_signal),('foreign sender',foreign),('still loaded',still_there)):
            bus=PrepBus();child,_b,_r=held_to_ready(self,bus,prep_payload(timeout=0.2))
            try:
                arrange(bus);self.assertEqual(child.close(2)['kind'],'TAIL');sent=child.recv();value=child.final()
                with self.subTest(label):
                    self.assertEqual(sent['kind'],'UNREF_SENT')
                    self.assertEqual((value['kind'],value['error'],value['unrefSent']),('ERROR','REFERENCE_GC_UNOBSERVED',True))
                    child.thread.join(3);self.assertEqual(child.code,[70])
                    self.assertEqual(refs_sent(bus,'UnrefUnit'),[('UnrefUnit',m._PREP_SERVICE)])
            finally:child.finish()
    def test_record_schema_is_closed(self):
        expected=prep_expected()
        base={k:None for k in m._PREP_RECORD_KEYS}
        base.update(schema=m._PREP_SCHEMA,prepId='prep-'+'d'*32,stage='INTENT',sequence=0,status='INTENT',unit=m._PREP_SERVICE,
                    expected=expected,formal=False,deployAllowed=False,before={'manager':{},'files':{},'idle':{},'metadata':{}},
                    jobs=[],events=[],calls=[])
        m._prep_record_check(dict(base))
        ready={**base,'stage':'READY','status':'HELD','sequence':1,'priorRecordSha256':'e'*64,
               'observed':{**expected,'refs':[':1.77']}}
        m._prep_record_check(ready)
        for label,record in (('extra',{**base,'extra':1}),('missing',{k:v for k,v in base.items() if k!='calls'}),
                             ('schema',{**base,'schema':'friday-native-staging-service-prep/v2'}),('formal',{**base,'formal':True}),
                             ('deploy',{**base,'deployAllowed':True}),('stage',{**base,'stage':'APPLIED'}),
                             ('status',{**base,'status':'HELD'}),('prior',{**base,'priorRecordSha256':'e'*64}),
                             ('chain',{**ready,'priorRecordSha256':None}),('intent observed',{**base,'observed':{}}),
                             ('ready observed is expected',{**ready,'observed':{**expected,'environment':[],'refs':[]}}),
                             ('reason',{**base,'reason':'not a code'}),('unit',{**base,'unit':m._PREP_TIMER})):
            with self.subTest(label),self.assertRaisesRegex(m.Refused,'^PREP_JOURNAL$'):m._prep_record_check(record)
    def test_fixture_is_not_constructible_copyable_or_serialisable(self):
        with self.assertRaises(TypeError):m.StagingDeadlineFixture()
        fixture=object.__new__(m.StagingDeadlineFixture)
        for call in (lambda:copy.copy(fixture),lambda:copy.deepcopy(fixture),lambda:pickle.dumps(fixture)):
            with self.assertRaises(TypeError):call()
        import inspect
        self.assertEqual(list(inspect.signature(m.prepare_staging_deadline_fixture).parameters),['capture_policy'])
        self.assertEqual(list(inspect.signature(fixture.check).parameters),[])
        self.assertEqual(list(inspect.signature(fixture.close).parameters),[])
    def test_no_cli_candidate_or_timer_path_reaches_prep(self):
        for name in ('native_entry.py','native_adapter.py','native_capture.py','native_trust.py','native_transaction.py'):
            raw=(HERE/name).read_text()
            with self.subTest(name):
                for token in ('prepare_staging_deadline_fixture','StagingDeadlineFixture','_PREP_PAYLOAD','_prep_','staging-service-prep-payload'):
                    self.assertNotIn(token,raw)
        self.assertIn('choices=("inspect", "apply", "restore")',(HERE/'native_entry.py').read_text())
        self.assertIn('("--sealed-child", "--sealed-manager-child", "--sealed-load-child", "--sealed-reference-child", "--sealed-observer-child")',
                      SOURCE.decode())
        with mock.patch.object(m.os,'getuid',return_value=0),mock.patch.object(m.os,'geteuid',return_value=0), \
                mock.patch.object(m.subprocess,'Popen',side_effect=AssertionError('no child')):
            for unit in (m._PREP_SERVICE,m._PREP_TIMER+'x'):
                with self.subTest(unit),self.assertRaises(m.Refused):
                    m.run_unit_reference(owner,OWNER.pw_dir,unit,before(),deadline_monotonic=time.monotonic()+3)
_CONTRACT=[]
def prep_contracts():
    """The real native_trust and canonical contracts, loaded from this tree."""
    if not _CONTRACT:
        def load(name,path):
            module=types.ModuleType(name);module.__file__=str(path);import sys;sys.modules[name]=module
            exec(compile(path.read_bytes(),str(path),'exec'),module.__dict__);return module
        operator=load('prep_operator_contract',HERE/'source/friday-r13-operator/friday_operator.py')
        collector=load('prep_collector_contract',HERE/'source/friday-r14-collector/native_collector.py')
        guard=load('prep_guard_contract',HERE/'source/friday-r15-bridge/capture_guard.py')
        trust=load('prep_native_trust_under_test',HERE/'native_trust.py')
        capture=load('prep_native_capture_under_test',HERE/'native_capture.py')
        contracts=types.SimpleNamespace(Plan=operator.Plan,Permit=operator.Permit,Capture=collector.Capture,
                                        Refused=operator.Refused,guard=guard,collector=collector,operator=operator)
        _CONTRACT.extend((trust,contracts,operator,capture))
    return _CONTRACT
class FakeProc:
    """SYNTHETIC process handle for the thread-backed child."""
    def __init__(self,child):self.child=child;self.pid=child.identity['pid']
    def poll(self):
        if self.child.dead:return 9
        return None if self.child.thread.is_alive() else (self.child.code or [70])[0]
    def wait(self,timeout=None):
        self.child.thread.join(timeout)
        if self.child.thread.is_alive():raise subprocess.TimeoutExpired('SYNTHETIC',timeout)
        return self.child.code[0]
class StagingServicePrepCustodyTests(unittest.TestCase):
    """Real _CapturePolicy, FS custody FDs, search inventory, closed parser,
    idle observation and private journal on a temp host.  SYNTHETIC: root
    uid, the owner account's home, metadata, spawn/identity and the bus."""
    def setUp(self):
        trust,contracts,operator,capture=prep_contracts()
        self.trust,self.contracts,self.operator,self.capture=trust,contracts,operator,capture
        self.tmp=__import__('tempfile').TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        root=Path(self.tmp.name);self.root=root
        home=root/'home';units=home/'.config/systemd/user';etc=root/'etc-units';repo=root/'repo';vault=root/'vault'
        for d in (units/'jcv-podcast@.service.d',etc,repo/'deploy'):d.mkdir(parents=True)
        vault.mkdir(mode=0o700)
        for d in ('candidates','staging-service-prep'):(vault/d).mkdir(mode=0o700)
        manifest=b'{"files":[]}\n';config=b'{"SYNTHETIC":true}\n'
        (repo/'deploy/vm-runtime-manifest.json').write_bytes(manifest);(root/'host-config.json').write_bytes(config)
        self.man,self.cfg=hashlib.sha256(manifest).hexdigest(),hashlib.sha256(config).hexdigest()
        self.template=units/'jcv-podcast@.service';self.pin=units/'jcv-podcast@.service.d/pins.conf'
        self.template.write_text(TEMPLATE_TEXT);self.pin.write_text(pin_text(self.man,self.cfg))
        for f in (self.template,self.pin):f.chmod(0o644)
        self.home,self.units,self.etc,self.repo,self.vault=home,units,etc,repo,vault
        self.doc={'schema':'friday-native-host/v1','repo':str(repo),'home':str(home),'owner':dict(owner),
            'identity':dict(m._PREP_IDENTITY),'origin':trust.P3_ORIGIN,'shared':{'revision':1,'stateSha256':'a'*64},
            'sharedHelper':{'path':'/opt/shared','bytes':1,'sha256':'b'*64},'peerReceipt':{'path':'/var/peer','bytes':1,'sha256':'c'*64},
            'peerMaxAgeSec':60,'unitDirs':[str(etc),str(units),str(root/'run-units')],'unitInstallDir':str(units),
            'pinFile':str(self.pin),'configPath':str(root/'host-config.json'),
            'producer':{'path':str(repo/'podcast/.tmp/post-close/producer.lock'),'bytes':0,'sha256':hashlib.sha256(b'').hexdigest()},
            'markerPath':str(repo/'podcast/data/.production-tick.lock'),'protected':{'p%d'%i:str(i)*64 for i in range(6)},
            'aliases':[],'vaultRoot':str(vault),'releaseRefs':{}}
        # The host policy is a REAL file (the close watch binds its inode); the
        # SYNTHETIC reader replaces only root custody and returns trust's real
        # witness format for it.
        (root/'etc/jcv-podcast').mkdir(parents=True)
        patch=mock.patch.object(trust,'HOST_CONFIG_PATH',str(root/'etc/jcv-podcast/friday-host.json'));patch.start();self.addCleanup(patch.stop)
        self.files={};self.write_host()
        def reader(path,_contracts,*,expected=None):
            raw=self.files[str(path)]
            if expected is not None and (len(raw)!=expected['bytes'] or hashlib.sha256(raw).hexdigest()!=expected['sha256']):
                raise operator.Refused('REF_DRIFT')
            if str(path)==trust.HOST_CONFIG_PATH:
                st=os.stat(path);return raw,(st.st_dev,st.st_ino,st.st_size,st.st_mtime_ns,st.st_mode,st.st_uid,st.st_gid)
            return raw,('SYNTHETIC',hashlib.sha256(raw).hexdigest())
        account=pwd.struct_passwd((OWNER.pw_name,'x',OWNER.pw_uid,OWNER.pw_gid,'',str(home),'/bin/sh'))
        real_getpwnam=pwd.getpwnam
        self.metadata=[dict(m._PREP_IDENTITY)];self.spawned=[];self.children=[];self.fixtures=[];self.recheck=[]
        self.bus=PrepBus(prep_expected(str(self.template),str(self.pin),self.man,self.cfg));self.child_timeout=1
        modules={'native_systemd':m,'native_trust':trust,'native_capture':capture,
                 'native_adapter':types.SimpleNamespace(_contracts=lambda:contracts)}
        # SYNTHETIC PID-root enumeration only: the pinned _RealReader and the
        # original collector proc/fd, kernel-lock and cgroup audits are real.
        pids=root/'proc';pids.mkdir();os.symlink('/proc/%d'%os.getpid(),pids/str(os.getpid()));os.symlink('/proc/locks',pids/'locks')
        real_init=capture._RealReader.__init__
        def reader_init(reader,*args,**kwargs):
            real_init(reader,*args,**kwargs);reader.proc=capture._StreamingProcPath(pids)
        # Real bootstrap + closure files (the close watch binds them); the
        # witness is native_entry._signature of the actual inode.
        boot=root/'etc/jcv-podcast/friday-bootstrap.json';boot.write_bytes(b'{"SYNTHETIC":"bootstrap"}\n')
        art=root/'opt/jcv-podcast/friday-operator/a1';art.mkdir(parents=True);(art/'native_systemd.py').write_bytes(SOURCE)
        sig=lambda path:(lambda st:(st.st_dev,st.st_ino,st.st_mode,st.st_uid,st.st_gid,st.st_size,st.st_mtime_ns,st.st_ctime_ns))(os.stat(path))
        self.boot,self.art=boot,art
        provenance={'bootstrap':{'path':str(boot),'rawSha256':hashlib.sha256(boot.read_bytes()).hexdigest(),'witness':sig(boot)},
                    'artifactRoot':str(art),'files':{'native_systemd.py':{'sha256':SHA,'witness':sig(art/'native_systemd.py')}}}
        for item in (mock.patch.object(trust,'_read_regular',reader),mock.patch.object(trust,'_secure_parents',lambda *a,**k:None),
                     mock.patch.object(trust,'_CANDIDATE_OWNER',os.getuid()),
                     mock.patch.object(m.pwd,'getpwnam',lambda name:account if name==OWNER.pw_name else real_getpwnam(name)),
                     mock.patch.object(m,'_PREP_NAMESPACE_OWNER',os.getuid()),
                     mock.patch.object(m,'_prep_metadata',lambda:dict(self.metadata[-1])),
                     mock.patch.object(m,'_prep_spawn',self.spawn),mock.patch.object(m,'_prep_reap',self.reap),
                     mock.patch.object(m.StagingDeadlineFixture,'_identity',self.identity),
                     mock.patch.object(m,'_PINNED_NATIVE_MODULES',modules,create=True),
                     mock.patch.object(m,'_BOOTSTRAP_RECHECK',self.bootstrap_recheck,create=True),
                     mock.patch.object(m,'_BOOTSTRAP_PROVENANCE',provenance,create=True),
                     mock.patch.object(capture._RealReader,'__init__',reader_init)):
            item.start();self.addCleanup(item.stop)
        self.policy=trust.load_capture_host_policy(contracts=contracts)
        # Nested subtests call setUp again: capture THIS host's lists rather
        # than reading whichever lists the last setUp left on self.
        self.addCleanup(self.cleanup_children,self.children,self.fixtures)
    def bootstrap_recheck(self):
        # SYNTHETIC closure recheck; ``bootstrap_drift`` models custody drift.
        if getattr(self,'bootstrap_drift',False):m._fail('PREP_NOT_VERIFIED')
        self.recheck.append(1)
    def hold(self,fd):
        self.addCleanup(os.close,fd);return fd
    def flock_producer(self):
        import fcntl
        path=self.repo/'podcast/.tmp/post-close/producer.lock';path.parent.mkdir(parents=True);path.write_bytes(b'')
        fd=os.open(str(path),os.O_RDONLY);fcntl.flock(fd,fcntl.LOCK_EX);self.hold(fd)
    def write_host(self,**changes):
        self.put_host(json.dumps({**self.doc,**changes},sort_keys=True).encode())
    def put_host(self,raw):
        self.files[self.trust.HOST_CONFIG_PATH]=raw;Path(self.trust.HOST_CONFIG_PATH).write_bytes(raw)
    # --- SYNTHETIC process boundary -------------------------------------------------
    def spawn(self,payload,_owner,_home):
        self.spawned.append(payload)
        child=PrepChild(self.bus,dict(payload,timeout=self.child_timeout),start=False);self.children.append(child)
        ident=lambda fd:(os.fstat(fd).st_dev,os.fstat(fd).st_ino,os.fstat(fd).st_mode);st=os.fstat(child.child.fileno())
        spawned={'proc':FakeProc(child),'channel':child.parent,'sourceFd':child.source,'childFd':child.child.fileno(),
                 'sha256':SHA,'bytes':len(SOURCE),'ticks':7,'controlIdentity':ident(child.parent.fileno()),
                 'sourceIdentity':ident(child.source),'childControl':(st.st_dev,st.st_ino)}
        child.thread.start();return spawned
    @staticmethod
    def identity(fixture):
        if fixture._spawn['proc'].poll() is not None:m._fail('REFERENCE_IDENTITY')
    @staticmethod
    def reap(proc):
        try:proc.child.parent.shutdown(socket.SHUT_RDWR)
        except OSError:pass
        proc.child.thread.join(3)
        proc.child.child.close()   # a real child's socket end ends with its process
    def stop_children(self):
        self.cleanup_children(self.children,self.fixtures)
    @staticmethod
    def cleanup_children(children,fixtures):
        # Assertions already checked the intentionally held connection. Only
        # this test's synthetic children end here; then release its own RO
        # custody/source/journal FDs. Never sweep another fixture's handles.
        for child in children:
            try:child.parent.shutdown(socket.SHUT_RDWR)
            except OSError:pass
            child.thread.join(3)
            try:child.child.close()
            except OSError:pass
        for fixture in fixtures:
            if fixture in m._PREP_HELD:m._PREP_HELD.remove(fixture)
            if fixture._host['held']:fixture._teardown(reap=False)
    def prepare(self,policy=None):
        with mock.patch.object(m.os,'getuid',return_value=0),mock.patch.object(m.os,'geteuid',return_value=0):
            try:fixture=m.prepare_staging_deadline_fixture(self.policy if policy is None else policy)
            except Exception as exc:
                fixture=getattr(exc,'fixture',None)
                if fixture is not None:self.fixtures.append(fixture)
                raise
            self.fixtures.append(fixture);return fixture
    def journal(self):
        rows=[]
        for f in sorted((self.vault/'staging-service-prep').iterdir()):
            raw=f.read_bytes();self.assertEqual(f.stat().st_mode&0o777,0o600)
            rows.append((f.name,raw,m._prep_record_check(json.loads(raw))))
        return rows
    def stages(self):return [r[2]['stage'] for r in self.journal()]
    @staticmethod
    def fds():
        __import__('gc').collect()   # earlier subtests' garbage is not this call's leak
        return len(os.listdir('/proc/self/fd'))
    def test_prepare_check_close_with_append_only_hash_chained_journal(self):
        fixture=self.prepare();self.assertEqual(fixture.state,'HELD')
        first=fixture.check();second=fixture.check()
        self.assertEqual((first['status'],second['observed']),('HELD',{**prep_expected(str(self.template),str(self.pin),self.man,self.cfg),'refs':[':1.77']}))
        result=fixture.close();self.assertEqual((result['status'],fixture.state),('RELEASED','RELEASED'))
        rows=self.journal()
        # v3: the second CLOSE_INTENT makes every handshake event durable BEFORE the commit.
        self.assertEqual([r[2]['stage'] for r in rows],['INTENT','REF_ATTEMPTED','READY','CHECK','CHECK','CLOSE_INTENT','CLOSE_INTENT','UNREF_SENT','RELEASED'])
        self.assertEqual(rows[6][2]['policyWitness']['frozen']['rawSha256'],hashlib.sha256(self.files[self.trust.HOST_CONFIG_PATH]).hexdigest())
        prior=None
        for index,(name,raw,record) in enumerate(rows):
            self.assertEqual((record['sequence'],record['priorRecordSha256'],record['formal'],record['deployAllowed']),(index,prior,False,False))
            self.assertTrue(name.startswith(fixture.prep_id+'.%04d.'%index));prior=hashlib.sha256(raw).hexdigest()
        intent=rows[0][2];ready=rows[2][2]
        self.assertIsNone(intent['observed']);self.assertEqual(intent['before']['manager']['managerAbsent']['service'],['NoSuchUnit']*2)
        self.assertEqual(ready['expected']['environment'][-2:],['PODCAST_VM_MANIFEST_SHA256='+self.man,'PODCAST_VM_CONFIG_SHA256='+self.cfg])
        self.assertEqual(ready['observed']['refs'],[':1.77'])
        self.assertEqual(refs_sent(self.bus,'reference'),[('reference',m._PREP_SERVICE,True)])
        self.assertEqual(refs_sent(self.bus,'UnrefUnit'),[('UnrefUnit',m._PREP_SERVICE)])
        for call in (fixture.check,fixture.close):
            with self.assertRaisesRegex(m.Refused,'^PREP_CLOSED$'):call()
        self.assertTrue(self.recheck)
    def test_receiver_closure_root_and_identity_refusals_spawn_nothing(self):
        trust=self.trust
        Other=type('_CapturePolicy',(dict,),{})
        same_name=Other(dict(self.policy));same_name._private=dict(self.policy._private)
        custodied=trust._Custodied(dict(self.policy));custodied._private=dict(self.policy._private)
        for label,value in (('plain dict',dict(self.policy)),('same-name other module',same_name),('release receiver',custodied)):
            with self.subTest(label),self.assertRaisesRegex(m.Refused,'^PREP_RECEIVER_REQUIRED$'):self.prepare(value)
        with self.assertRaisesRegex(m.Refused,'^PRIVILEGE_FAILURE$'):m.prepare_staging_deadline_fixture(self.policy)
        for label,patch in (('no modules',mock.patch.object(m,'_PINNED_NATIVE_MODULES',None)),
                            ('source-tree module',mock.patch.object(m,'_PINNED_NATIVE_MODULES',{**m._PINNED_NATIVE_MODULES,'native_systemd':types.ModuleType('x')})),
                            ('no provenance',mock.patch.object(m,'_BOOTSTRAP_PROVENANCE',None)),
                            ('no bundle',mock.patch.object(m,'_VERIFIED_BUNDLE',None))):
            with self.subTest(label),patch,self.assertRaisesRegex(m.Refused,'^PREP_NOT_VERIFIED$'):self.prepare()
        for label,identity in (('dev project',{**m._PREP_IDENTITY,'project':'jcv-code-dev'}),('other staging',{**m._PREP_IDENTITY,'instanceId':'1'}),
                               ('formal',{'name':'jcv-prod','project':'jcv-prod','instanceId':'2'})):
            self.metadata.append(identity)
            with self.subTest(label),self.assertRaisesRegex(m.Refused,'^PREP_IDENTITY$'):self.prepare()
        self.metadata.append(dict(m._PREP_IDENTITY))
        def fail():m._fail('PREP_METADATA')
        with mock.patch.object(m,'_prep_metadata',fail),self.assertRaisesRegex(m.Refused,'^PREP_METADATA$'):self.prepare()
        self.write_host(identity={**m._PREP_IDENTITY,'name':'claimed-staging'})
        policy=trust.load_capture_host_policy(contracts=self.contracts)
        with self.assertRaisesRegex(m.Refused,'^PREP_IDENTITY$'):self.prepare(policy)
        self.write_host(peerMaxAgeSec=61)   # raw drift after the receiver was loaded
        with self.assertRaisesRegex(self.operator.Refused,'^HOST_CONFIG_DRIFT$'):self.prepare()
        self.assertEqual(self.spawned,[]);self.assertEqual(list((self.vault/'staging-service-prep').iterdir()),[])
    def test_file_inventory_and_idle_refusals_before_any_child(self):
        n=m._PREP_TIMER
        cases=(('EnvironmentFile',lambda:self.template.write_text(TEMPLATE_TEXT+'EnvironmentFile=/etc/x\n'),'PREP_FILES_UNSUPPORTED'),
               ('pin drift',lambda:self.pin.write_text(pin_text('3'*64,self.cfg)),'PREP_FILES_UNSUPPORTED'),
               ('instance override',lambda:(self.etc/m._PREP_SERVICE).write_text(TEMPLATE_TEXT),'PREP_FILES_UNSUPPORTED'),
               ('shadow template',lambda:(self.etc/m._PREP_TEMPLATE).write_text(TEMPLATE_TEXT),'PREP_FILES_UNSUPPORTED'),
               ('dash drop-in',lambda:((self.units/'jcv-.service.d').mkdir(),(self.units/'jcv-.service.d/x.conf').write_text('[Service]\n')),'PREP_FILES_UNSUPPORTED'),
               ('extra drop-in',lambda:(self.units/'jcv-podcast@.service.d/z.conf').write_text('[Service]\n'),'PREP_FILES_UNSUPPORTED'),
               ('service.d',lambda:(self.etc/'service.d').mkdir(),'PREP_FILES_UNSUPPORTED'),
               ('N file',lambda:(self.units/n).write_text('[Timer]\n'),'PREP_FILES_UNSUPPORTED'),
               ('N drop-in',lambda:(self.etc/(n+'.d')).mkdir(),'PREP_FILES_UNSUPPORTED'),
               ('N wants link',lambda:((self.units/'timers.target.wants').mkdir(),os.symlink(str(self.units/n),self.units/'timers.target.wants'/n)),'PREP_FILES_UNSUPPORTED'),
               ('template symlink',lambda:(self.template.rename(self.root/'t'),os.symlink(str(self.root/'t'),self.template)),'PREP_FILES_UNSUPPORTED'),
               ('template writable',lambda:self.template.chmod(0o664),'PREP_FILES_UNSUPPORTED'),
               ('unit dir symlink',lambda:(self.etc.rmdir(),os.symlink(str(self.units),self.etc)),'PREP_FILES_UNSUPPORTED'),
               ('marker',lambda:((self.repo/'podcast/data').mkdir(parents=True),os.symlink('/nonexistent',self.repo/'podcast/data/.production-tick.lock')),'PREP_BUSY'),
               ('own writable repo FD',lambda:self.hold(os.open(str(self.repo/'deploy/vm-runtime-manifest.json'),os.O_RDWR)),'PREP_BUSY'),
               ('producer flock',self.flock_producer,'PREP_BUSY'),
               ('journal missing',lambda:(self.vault/'staging-service-prep').rmdir(),'PREP_JOURNAL'),
               ('journal mode',lambda:(self.vault/'staging-service-prep').chmod(0o750),'PREP_JOURNAL'),
               ('journal owner',lambda:mock.patch.object(m,'_PREP_NAMESPACE_OWNER',0).start(),'PREP_JOURNAL'))
        for label,arrange,code in cases:
            with self.subTest(label):
                self.setUp();arrange();before=self.fds()
                try:
                    with self.assertRaisesRegex(m.Refused,'^'+code+'$'):self.prepare()
                    self.assertEqual((self.spawned,self.fds()),([],before))
                finally:mock.patch.stopall()
    def test_manager_and_pre_ref_recheck_refusals_reap_without_ref(self):
        for label,arrange,code,stages in (
                ('service loaded',lambda:setattr(self.bus,'loaded',True),'SYSTEMD_STATE_MISMATCH',['REFUSED']),
                ('any job',lambda:setattr(self.bus,'job_rows',[[9,'o.service','start','waiting','/org/freedesktop/systemd1/job/9','/org/freedesktop/systemd1/unit/o']]),
                 'SYSTEMD_JOB_CONFLICT',['REFUSED']),
                ('identity right before Ref',lambda:self.metadata.extend([dict(m._PREP_IDENTITY)]) or mock.patch.object(m,'_prep_metadata',
                    mock.Mock(side_effect=[dict(m._PREP_IDENTITY),{**m._PREP_IDENTITY,'instanceId':'0'}])).start(),'PREP_IDENTITY',['INTENT','REFUSED']),
                ('file drift right before Ref',lambda:mock.patch.object(m,'_prep_host_check',mock.Mock(side_effect=m.Refused('SYSTEMD_FILES_CHANGED'))).start(),
                 'SYSTEMD_FILES_CHANGED',['INTENT','REFUSED'])):
            with self.subTest(label):
                self.setUp();arrange();before=self.fds()
                try:
                    with self.assertRaisesRegex(m.Refused,'^'+code+'$'):self.prepare()
                    self.assertEqual(self.stages(),stages);self.assertEqual(refs_sent(self.bus,'reference'),[])
                    self.assertFalse(self.children[-1].thread.is_alive());self.assertEqual(self.fds(),before)
                    self.assertEqual(self.journal()[-1][2]['reason'],code)
                finally:mock.patch.stopall()
    def test_post_ref_mismatch_is_held_and_never_unreffed(self):
        self.bus.env=self.bus.env[:-1]
        with self.assertRaisesRegex(m.Refused,'^SYSTEMD_PROPERTIES_CHANGED$') as caught:self.prepare()
        held=caught.exception.fixture   # C4/S4: the handle without reading any private global
        self.assertIs(type(held),m.StagingDeadlineFixture);self.assertEqual(held.state,'HELD_REQUIRES_OWNER')
        self.assertTrue(held.prep_id.startswith('prep-'))
        self.assertEqual(self.stages(),['INTENT','REF_ATTEMPTED','HELD'])
        self.assertTrue(self.children[-1].thread.is_alive());self.assertEqual(refs_sent(self.bus,'UnrefUnit'),[])
        for call in (held.check,held.close):
            with self.assertRaisesRegex(m.Refused,'^PREP_HELD$'):call()
    def test_close_drift_keeps_the_connection_held_with_zero_unref(self):
        fixture=self.prepare();self.bus.foreign.append(':1.5')
        with self.assertRaisesRegex(m.Refused,'^REFERENCE_NOT_OWNED$'):fixture.close()
        self.assertEqual((fixture.state,self.stages()[-2:]),('HELD_REQUIRES_OWNER',['CLOSE_INTENT','HELD']))
        self.assertIn(fixture,m._PREP_HELD);self.assertTrue(self.children[-1].thread.is_alive())
        self.assertEqual(refs_sent(self.bus,'UnrefUnit'),[])
        with self.assertRaisesRegex(m.Refused,'^PREP_HELD$'):fixture.close()
    def test_unknown_gc_outcome_is_partial_and_never_resent(self):
        self.child_timeout=0.2;fixture=self.prepare();self.bus.gc_signal=False
        with self.assertRaisesRegex(m.Refused,'^PREP_UNKNOWN_PARTIAL$'):fixture.close()
        rows=self.journal()
        self.assertEqual([r[2]['stage'] for r in rows][-3:],['CLOSE_INTENT','UNREF_SENT','LOST'])
        self.assertEqual((rows[-1][2]['status'],fixture.state),('UNKNOWN_PARTIAL','UNKNOWN_PARTIAL'))
        with self.assertRaisesRegex(m.Refused,'^PREP_UNKNOWN_PARTIAL$'):fixture.close()
        self.assertEqual(refs_sent(self.bus,'UnrefUnit'),[('UnrefUnit',m._PREP_SERVICE)])
        self.assertEqual(refs_sent(self.bus,'reference'),[('reference',m._PREP_SERVICE,True)])
    def test_holding_policy_accepts_only_append_only_staging_release_index(self):
        fixture=self.prepare()
        base_raw=b'{"SYNTHETIC":"baseline"}';base_path=str(self.vault/'baselines/b.json');self.files[base_path]=base_raw
        good_base={'path':base_path,'bytes':len(base_raw),'sha256':hashlib.sha256(base_raw).hexdigest()}
        def release(rid,scope='staging',where=None,baseline=None,drop=(),extra=None):
            # A structurally complete descriptor: every RELEASE_KEYS key present
            # (values other than schema/id/scope/baselineRef are not verified here).
            body={k:None for k in self.trust.RELEASE_KEYS}
            body.update(schema='friday-native-release/v1',id=rid,scope=scope,baselineRef=baseline or dict(good_base))
            for key in drop:body.pop(key)
            body.update(extra or {})
            raw=json.dumps(body).encode()
            path=str(where or self.vault/(rid+'.json'));self.files[path]=raw
            return {'path':path,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}
        r1=release('R1');self.write_host(releaseRefs={'R1':r1})
        got=fixture.check();self.assertEqual(got['policyAdvance'],['R1'])
        rows=self.journal()
        self.assertEqual([r[2]['stage'] for r in rows[-2:]],['INDEX_ADVANCE','CHECK'])
        self.assertEqual((rows[-2][2]['policyWitness']['added'],rows[-1][2]['policyWitness']['added']),(['R1'],['R1']))
        self.assertEqual(fixture.check()['policyAdvance'],[])
        for label,refs,code in (('deleted',{},'PREP_POLICY_DRIFT'),
                                ('rebound',{'R1':{**r1,'sha256':'0'*64}},'PREP_POLICY_DRIFT'),
                                ('production scope',{'R1':r1,'R2':release('R2','production')},'PREP_POLICY_DRIFT'),
                                ('prep namespace',{'R1':r1,'R3':release('R3',where=self.vault/'staging-service-prep/r3.json')},'REF_PREP_NAMESPACE'),
                                ('candidate namespace',{'R1':r1,'R4':release('R4',where=self.vault/'candidates/r4.json')},'RELEASE_REF_CANDIDATE_NAMESPACE'),
                                ('bytes drift',{'R1':r1,'R5':{**release('R5'),'bytes':1}},'REF_DRIFT'),
                                ('baseline in candidates',{'R1':r1,'R6':release('R6',baseline={'path':str(self.vault/'candidates/b.json'),'bytes':2,'sha256':'e'*64})},'PREP_POLICY_DRIFT'),
                                ('baseline in prep namespace',{'R1':r1,'R7':release('R7',baseline={'path':str(self.vault/'staging-service-prep/b.json'),'bytes':2,'sha256':'e'*64})},'REF_PREP_NAMESPACE'),
                                ('malformed baseline',{'R1':r1,'R8':release('R8',baseline={'path':str(self.vault/'b.json')})},'PREP_POLICY_DRIFT'),
                                ('NOBASE',{'R1':r1,'R9':release('R9',drop=('baselineRef',))},'PREP_POLICY_DRIFT'),
                                ('CANDIDATEBASE',{'R1':r1,'R10':release('R10',baseline={'path':str(self.vault/'candidates/unapproved.json'),'bytes':2,'sha256':'e'*64})},'PREP_POLICY_DRIFT'),
                                ('missing key',{'R1':r1,'R11':release('R11',drop=('planDigest',))},'PREP_POLICY_DRIFT'),
                                ('extra key',{'R1':r1,'R12':release('R12',extra={'approved':True})},'PREP_POLICY_DRIFT'),
                                ('wrong id',{'R1':r1,'R13':release('R14')},'PREP_POLICY_DRIFT'),
                                ('baseline outside vault',{'R1':r1,'R15':release('R15',baseline={**good_base,'path':'/tmp/b.json'})},'REF_OUTSIDE_VAULT'),
                                ('baseline bytes drift',{'R1':r1,'R16':release('R16',baseline={**good_base,'sha256':'0'*64})},'REF_DRIFT'),
                                ('baseline not schema',{'R1':r1,'R17':release('R17',baseline=[base_path])},'PREP_POLICY_DRIFT')):
            self.write_host(releaseRefs=refs)
            with self.subTest(label),self.assertRaisesRegex(Exception,'^'+code+'$'):fixture.check()
        self.write_host(releaseRefs={'R1':r1},peerMaxAgeSec=61)
        with self.assertRaisesRegex(m.Refused,'^PREP_POLICY_DRIFT$'):fixture.check()
        self.put_host(json.dumps({**self.doc,'releaseRefs':{'R1':r1}},sort_keys=True,indent=1).encode())
        with self.assertRaisesRegex(m.Refused,'^PREP_POLICY_DRIFT$'):fixture.check()   # raw drift, no index advance
        self.assertEqual(fixture.state,'HELD');self.assertEqual(refs_sent(self.bus,'UnrefUnit'),[])
        # Same bytes rewritten: the accepted witness (inode/mtime) drifted -> close refuses, Unref=0.
        self.write_host(releaseRefs={'R1':r1})
        with self.assertRaisesRegex(m.Refused,'^PREP_POLICY_DRIFT$'):fixture.close()
        self.assertEqual((fixture.state,refs_sent(self.bus,'UnrefUnit')),('HELD',[]))
    def test_real_repo_template_and_runtime_manifest_bytes_prepare(self):
        # The EXISTING template (with %i and CPUQuota=100%) and the real runtime
        # manifest (>64 KiB) through the real custody/parser path.
        repo_root=HERE.parent.parent
        self.template.write_bytes((repo_root/'deploy/systemd-user-formal/jcv-podcast@.service').read_bytes())
        manifest=(repo_root/'deploy/vm-runtime-manifest.json').read_bytes();self.assertGreater(len(manifest),65536)
        (self.repo/'deploy/vm-runtime-manifest.json').write_bytes(manifest)
        man=hashlib.sha256(manifest).hexdigest();self.pin.write_text(pin_text(man,self.cfg))
        expected=m._prep_expected(self.template.read_text(),pin_text(man,self.cfg),str(self.template),str(self.pin),{'manifest':man,'config':self.cfg})
        self.bus=PrepBus(expected)
        fixture=self.prepare();self.assertEqual(fixture.state,'HELD')
        self.assertEqual(self.journal()[0][2]['inventoryWitness']['held']['manifest']['row']['bytes'],len(manifest))
        self.assertEqual(fixture.close()['status'],'RELEASED')
    def test_manifest_bound_truncation_and_drift_refuse(self):
        with mock.patch.object(self.trust,'MAX_DOCUMENT',8),self.assertRaisesRegex(m.Refused,'^PREP_FILES_UNSUPPORTED$'):
            self.prepare()   # SYNTHETIC bound below the real size: over-bound refuses
        self.assertEqual(self.spawned,[])
        path=self.repo/'deploy/vm-runtime-manifest.json'
        for label,change in (('truncation',lambda:os.truncate(path,3)),('drift',lambda:path.write_bytes(path.read_bytes()[:-2]+b'X\n'))):
            with self.subTest(label):
                self.setUp();fixture=self.prepare();path=self.repo/'deploy/vm-runtime-manifest.json';change()
                with self.assertRaisesRegex(m.Refused,'^SYSTEMD_FILES_CHANGED$'):fixture.check()
                with self.assertRaisesRegex(m.Refused,'^SYSTEMD_FILES_CHANGED$'):fixture.close()
                self.assertEqual((fixture.state,refs_sent(self.bus,'UnrefUnit')),('HELD',[]))
                self.stop_children()
    def test_host_after_fence_at_ready_never_seals_a_false_ready(self):
        # Pi R3 A: drift during the Ref / typed reads (persisting) refuses READY.
        for label,drift,code in (('config bytes',lambda:(self.root/'host-config.json').write_bytes(b'{"SYNTHETIC":false}\n'),'SYSTEMD_FILES_CHANGED'),
                                 ('template bytes',lambda:self.template.write_text(TEMPLATE_TEXT+'# x\n'),'SYSTEMD_FILES_CHANGED'),
                                 ('metadata',lambda:self.metadata.append({**m._PREP_IDENTITY,'instanceId':'0'}),'PREP_IDENTITY'),
                                 ('bootstrap',lambda:setattr(self,'bootstrap_drift',True),'PREP_NOT_VERIFIED')):
            with self.subTest(label):
                self.setUp();original=self.bus.reference
                def reference(unit,acquire,original=original,drift=drift):
                    original(unit,acquire);drift()
                self.bus.reference=reference
                try:
                    with self.assertRaisesRegex(Exception,'^'+code+'$') as caught:self.prepare()
                    fixture=caught.exception.fixture
                    self.assertEqual((fixture.state,self.stages()),('HELD_REQUIRES_OWNER',['INTENT','REF_ATTEMPTED','HELD']))
                    self.assertEqual(refs_sent(self.bus,'UnrefUnit'),[])
                finally:mock.patch.stopall();self.stop_children()
    def test_close_fence_refuses_observable_host_drift_before_the_unref(self):
        # Pi R3 B: drift during the child's final synchronous reads is seen at
        # the fence inside the sealed protocol, before any Unref.
        for label,drift,code in (('config bytes',lambda:(self.root/'host-config.json').write_bytes(b'{"SYNTHETIC":false}\n'),'SYSTEMD_FILES_CHANGED'),
                                 ('pin replaced',lambda:(self.pin.unlink(),self.pin.write_text(pin_text(self.man,self.cfg))),'SYSTEMD_FILES_CHANGED'),
                                 ('metadata',lambda:self.metadata.append({**m._PREP_IDENTITY,'name':'other'}),'PREP_IDENTITY')):
            with self.subTest(label):
                self.setUp();fixture=self.prepare();reads=[0];original=self.bus.jobs
                def jobs(original=original,drift=drift):
                    reads[0]+=1
                    if reads[0]==1:drift()   # the child's close-window ListJobs, after CLOSE_INTENT
                    return original()
                self.bus.jobs=jobs
                try:
                    with self.assertRaisesRegex(Exception,'^'+code+'$') as caught:fixture.close()
                    self.assertIs(caught.exception.fixture,fixture)
                    self.assertEqual((fixture.state,self.stages()[-2:]),('HELD_REQUIRES_OWNER',['CLOSE_INTENT','HELD']))
                    self.assertEqual(refs_sent(self.bus,'UnrefUnit'),[]);self.assertTrue(self.children[-1].thread.is_alive())
                finally:self.stop_children()
    def fail_stage(self,stage,how,nth=1):
        """SYNTHETIC fault at one journal phase through the REAL append path:
        a zero-byte write or a failing fsync while that record is written."""
        original=m._PrepJournal.append;seen=[0]
        def append(journal,record):
            if record['stage']!=stage:return original(journal,record)
            seen[0]+=1
            if seen[0]!=nth:return original(journal,record)
            patch=(mock.patch.object(m.os,'write',return_value=0) if how=='write' else
                   mock.patch.object(m.os,'fsync',side_effect=OSError('SYNTHETIC')))
            with patch:return original(journal,record)
        return mock.patch.object(m._PrepJournal,'append',append)
    def test_journal_phase_faults_record_the_true_state(self):
        for how in ('write','fsync'):
            with self.subTest(stage='RELEASED',how=how):   # Pi R8: never left HELD after the Unref
                self.setUp();fixture=self.prepare()
                with self.fail_stage('RELEASED',how),self.assertRaisesRegex(m.Refused,'^PREP_UNKNOWN_PARTIAL$') as caught:fixture.close()
                self.assertIs(caught.exception.fixture,fixture);self.assertEqual(fixture.state,'UNKNOWN_PARTIAL')
                with self.assertRaisesRegex(m.Refused,'^PREP_UNKNOWN_PARTIAL$'):fixture.close()
                self.assertEqual(refs_sent(self.bus,'UnrefUnit'),[('UnrefUnit',m._PREP_SERVICE)]);self.stop_children()
            with self.subTest(stage='UNREF_SENT',how=how):
                self.setUp();fixture=self.prepare()
                with self.fail_stage('UNREF_SENT',how),self.assertRaisesRegex(m.Refused,'^PREP_UNKNOWN_PARTIAL$'):fixture.close()
                self.assertEqual(fixture.state,'UNKNOWN_PARTIAL')
                self.assertEqual(refs_sent(self.bus,'UnrefUnit'),[('UnrefUnit',m._PREP_SERVICE)]);self.stop_children()
            with self.subTest(stage='READY',how=how):
                self.setUp()
                with self.fail_stage('READY',how),self.assertRaisesRegex(m.Refused,'^PREP_JOURNAL$') as caught:self.prepare()
                self.assertEqual(caught.exception.fixture.state,'HELD_REQUIRES_OWNER')
                self.assertEqual(refs_sent(self.bus,'UnrefUnit'),[]);self.stop_children()
            with self.subTest(stage='CHECK',how=how):
                self.setUp();fixture=self.prepare()
                with self.fail_stage('CHECK',how),self.assertRaisesRegex(m.Refused,'^PREP_JOURNAL$'):fixture.check()
                self.assertEqual((fixture.state,refs_sent(self.bus,'UnrefUnit')),('HELD',[]))
                self.assertEqual(fixture.close()['status'],'RELEASED');self.stop_children()
            with self.subTest(stage='CLOSE_INTENT',how=how):
                self.setUp();fixture=self.prepare()
                with self.fail_stage('CLOSE_INTENT',how),self.assertRaisesRegex(m.Refused,'^PREP_JOURNAL$'):fixture.close()
                self.assertEqual((fixture.state,refs_sent(self.bus,'UnrefUnit')),('HELD',[]));self.stop_children()
    def test_legal_backup_hardlink_keeps_custody_but_real_drift_refuses(self):
        # Claude S2: a B3 backup hardlink of the same inode changes ctime/nlink
        # irreversibly; identity, bytes, mtime and the fresh path still bind.
        fixture=self.prepare();cfg=self.root/'host-config.json'
        for path,name in ((self.pin,'pin-backup'),(cfg,'config-backup'),(self.repo/'deploy/vm-runtime-manifest.json','manifest-backup')):
            os.link(path,self.vault/name)
        self.assertEqual(fixture.check()['status'],'HELD')
        for name in ('pin-backup','config-backup','manifest-backup'):os.unlink(self.vault/name)
        self.assertEqual(fixture.close()['status'],'RELEASED')
        for label,drift in (('mtime',lambda:os.utime(self.pin,ns=(1,1))),
                            ('inode replaced, same bytes',lambda:(self.root.joinpath('p2').write_text(pin_text(self.man,self.cfg)),
                                                                os.replace(self.root/'p2',self.pin))),
                            ('bytes',lambda:(self.root/'host-config.json').write_bytes(b'{"SYNTHETIC":0}\n'))):
            with self.subTest(label):
                self.setUp();fixture=self.prepare();drift()
                with self.assertRaisesRegex(m.Refused,'^SYSTEMD_FILES_CHANGED$'):fixture.check()
                self.stop_children()
    def test_lane_process_runtime_lock_and_audit_gap_refuse_before_any_child(self):
        # Pi R2: the original collector audits, not a looser scanner.
        import fcntl
        child=subprocess.Popen([__import__('sys').executable,'-I','-B','-c','import sys;sys.stdin.read()',
                                str(self.repo/'podcast/tools/lane.mjs')],stdin=subprocess.PIPE)
        self.addCleanup(lambda:(child.stdin.close(),child.wait(5)))
        os.symlink('/proc/%d'%child.pid,self.root/'proc'/str(child.pid))
        with self.assertRaisesRegex(m.Refused,'^PREP_BUSY$'):self.prepare()   # argv podcast/tools: lane process
        os.unlink(self.root/'proc'/str(child.pid))
        runtime=self.repo/'podcast/data/state.json';runtime.parent.mkdir(parents=True);runtime.write_text('{}')
        fd=os.open(str(runtime),os.O_RDONLY);self.addCleanup(os.close,fd);fcntl.flock(fd,fcntl.LOCK_SH)
        with self.assertRaisesRegex(m.Refused,'^PREP_BUSY$'):self.prepare()   # kernel lock on a runtime file
        fcntl.flock(fd,fcntl.LOCK_UN)
        with mock.patch.object(m.os,'readlink',side_effect=PermissionError('SYNTHETIC')), \
                self.assertRaisesRegex(Exception,'^PROC_PERMISSION_GAP$'):self.prepare()   # audit gap is not idle
        self.assertEqual((self.spawned,list((self.vault/'staging-service-prep').iterdir())),([],[]))
    def durable_jobs(self):
        return [e['job'] for r in self.journal() for e in r[2]['events'] if 'job' in e]
    def queue_history(self,count=300,first=40):
        path='/org/freedesktop/systemd1/job/%d'
        self.bus.queue('job','JobNew',31,path%31,m._PREP_TIMER,None);self.bus.queue('job','JobRemoved',31,path%31,m._PREP_TIMER,'done')
        for i in range(count-2):self.bus.queue('job','JobNew',first+i,path%(first+i),'other-%d.service'%i,None)
        return [31,31]+list(range(first,first+count-2))
    def jobs_hook(self,at,action):
        reads=[0];original=self.bus.jobs
        def jobs():
            reads[0]+=1
            if reads[0]==at:action()
            return original()
        self.bus.jobs=jobs;return reads
    def test_c2_received_property_change_in_last_read_is_unref_zero(self):
        # Root C2 same point: 6th close-window jobs changes Environment and a
        # real PropertiesChanged callback is queued.
        fixture=self.prepare()
        def drift():
            self.bus.env.append('X=1')
            self.bus.queue('load','PropertiesChanged',m._PREP_SERVICE,m._load_object_path(m._PREP_SERVICE),'org.freedesktop.systemd1.Service')
        reads=self.jobs_hook(4,drift)   # the tail ListJobs (the last pre-Unref jobs read)
        with self.assertRaisesRegex(m.Refused,'^SYSTEMD_PROPERTIES_CHANGED$'):fixture.close()
        self.assertEqual((reads[0],fixture.state,self.stages()[-1],refs_sent(self.bus,'UnrefUnit')),(4,'HELD_REQUIRES_OWNER','HELD',[]))
        self.assertNotIn('RELEASED',self.stages());self.assertTrue(self.children[-1].thread.is_alive())
    def test_c3_refused_close_makes_the_whole_ledger_durable_exactly_once(self):
        # Root C3 same point: 300 history events + foreign Ref refuses close.
        fixture=self.prepare();expected=self.queue_history();self.bus.foreign.append(':1.5')
        with self.assertRaisesRegex(m.Refused,'^REFERENCE_NOT_OWNED$'):fixture.close()
        self.assertEqual((self.durable_jobs(),self.stages()[-1],refs_sent(self.bus,'UnrefUnit')),(expected,'HELD',[]))
    def test_c3_fence_host_refusal_keeps_the_whole_ledger(self):
        fixture=self.prepare();expected=self.queue_history()
        self.jobs_hook(1,lambda:(self.root/'host-config.json').write_bytes(b'{"SYNTHETIC":false}\n'))
        with self.assertRaisesRegex(m.Refused,'^SYSTEMD_FILES_CHANGED$'):fixture.close()
        self.assertEqual((self.durable_jobs(),self.stages()[-1],refs_sent(self.bus,'UnrefUnit')),(expected,'HELD',[]))
    def test_c3_chunked_error_after_the_unref_command_is_consumed_whole(self):
        fixture=self.prepare();expected=self.queue_history();path='/org/freedesktop/systemd1/job/%d'
        def late():
            for i in range(150):self.bus.queue('job','JobNew',1000+i,path%(1000+i),'late-%d.service'%i,None)
        reads=self.jobs_hook(4,late);self.addCleanup(lambda:self.assertGreaterEqual(reads[0],4))
        with self.assertRaisesRegex(m.Refused,'^SYSTEMD_JOB_CONFLICT$'):fixture.close()
        self.assertEqual((self.durable_jobs(),fixture.state,refs_sent(self.bus,'UnrefUnit')),
                         (expected+list(range(1000,1150)),'HELD_REQUIRES_OWNER',[]))
    def test_c1_host_drift_after_the_fence_reply_is_unref_zero(self):
        # Root C1 same point at its SEMANTIC position: the last pre-Unref
        # ListJobs (formerly the 6th close-window jobs read; in the v3 order the
        # tail ListJobs after WATCH_READY/unref) really changes host-config
        # bytes.  Required: Unref=0, the hook really fired, connection held.
        fixture=self.prepare()
        reads=self.jobs_hook(4,lambda:(self.root/'host-config.json').write_bytes(b'{"SYNTHETIC":false}\n'))
        with self.assertRaisesRegex(m.Refused,'^(SYSTEMD_FILES_CHANGED|PREP_WATCH_GAP)$') as caught:fixture.close()
        self.assertEqual((reads[0],refs_sent(self.bus,'UnrefUnit'),fixture.state,self.stages()[-1]),
                         (4,[],'HELD_REQUIRES_OWNER','HELD'))
        self.assertIs(caught.exception.fixture,fixture);self.assertTrue(self.children[-1].thread.is_alive())
    # ---- F5-C1 v3 acceptance (Pi ACCEPT_DESIGN 7feb1860…) -------------------------
    def tail_hook(self,point,action):
        """SYNTHETIC timing hook at a SEMANTIC position of the real protocol:
        'jobs' (tail ListJobs), 'epoch' (tail GetNameOwner), 'refs' (tail Refs),
        'final-drain' (the child's non-blocking drain AFTER the commit)."""
        bus=self.bus;state={'jobs':0,'tail':False,'drains':0,'fired':False}
        jobs,owner_,prop,drain=bus.jobs,bus.manager_owner,bus.get_property,bus.drain
        def fire(at):
            if state['tail'] and not state['fired'] and point==at:state['fired']=True;action()
        def j():
            state['jobs']+=1
            if state['jobs']==4:state['tail']=True;fire('jobs')
            return jobs()
        def o():fire('epoch');return owner_()
        def g(path,interface,name,signature):
            if name=='Refs':fire('refs')
            return prop(path,interface,name,signature)
        def d():
            if state['tail']:
                state['drains']+=1
                if state['drains']==3:fire('final-drain')
            return drain()
        bus.jobs,bus.manager_owner,bus.get_property,bus.drain=j,o,g,d
        return state
    @staticmethod
    def inotify_fds():
        count=0
        for fd in os.listdir('/proc/self/fd'):
            try:count+=os.readlink('/proc/self/fd/'+fd)=='anon_inode:inotify'
            except OSError:pass
        return count
    def drifts(self):
        cfg=self.root/'host-config.json';path=self.repo/'deploy/vm-runtime-manifest.json'
        def swap_home():
            os.rename(self.root/'home',self.root/'home-old');__import__('shutil').copytree(self.root/'home-old',self.root/'home',symlinks=True)
        def alias():
            with open(self.vault/'cfg-alias','ab') as stream:stream.write(b' ')
        return {'config bytes':lambda:cfg.write_bytes(b'{"SYNTHETIC":false}\n'),
                'template bytes':lambda:self.template.write_text(TEMPLATE_TEXT+'# x\n'),
                'pin inode':lambda:(self.root.joinpath('p2').write_text(pin_text(self.man,self.cfg)),os.replace(self.root/'p2',self.pin)),
                'manifest bytes':lambda:path.write_bytes(path.read_bytes()+b' '),
                'policy bytes':lambda:self.put_host(self.files[self.trust.HOST_CONFIG_PATH]+b' '),
                'bootstrap bytes':lambda:self.boot.write_bytes(b'{"SYNTHETIC":"changed"}\n'),
                'closure member bytes':lambda:(self.art/'native_systemd.py').write_bytes(SOURCE+b'#'),
                'metadata':lambda:self.metadata.append({**m._PREP_IDENTITY,'instanceId':'7'}),
                'alias write through a hardlink':alias,
                'ancestor swap':swap_home,
                'missing layer created':lambda:(self.root/'run-units').mkdir(),
                'drop-in added':lambda:(self.units/'jcv-podcast@.service.d/x.conf').write_text('[Service]\n'),
                'dependency dir added':lambda:(self.units/'timers.target.wants').mkdir(),
                'strict new hardlink':lambda:os.link(self.pin,self.vault/'pin-new-link')}
    def assert_unref_zero(self,fixture,state,label):
        self.assertTrue(state['fired'],label)
        self.assertEqual((refs_sent(self.bus,'UnrefUnit'),fixture.state,self.stages()[-1]),([],'HELD_REQUIRES_OWNER','HELD'),label)
        self.assertTrue(self.children[-1].thread.is_alive(),label);self.assertEqual(self.inotify_fds(),0,label)
    def test_c1_every_tail_point_refuses_persistent_drift_with_unref_zero(self):
        # Every persistent FS/metadata/bootstrap/policy/alias/namespace drift at
        # each semantic tail read is refused before the one Unref (by the child's
        # live queue and/or the last Root host round).
        for point in ('jobs','epoch','refs'):
            for label in self.drifts():
                with self.subTest(point=point,drift=label):
                    self.setUp()
                    os.link(self.root/'host-config.json',self.vault/'cfg-alias')   # a holding-time alias (legal)
                    fixture=self.prepare();state=self.tail_hook(point,self.drifts()[label])
                    with self.assertRaises(Exception) as caught:fixture.close()
                    self.assertIs(getattr(caught.exception,'fixture',None),fixture)
                    self.assert_unref_zero(fixture,state,label);self.stop_children()
    def test_c1_after_commit_the_child_queue_still_refuses_notified_drift(self):
        # After the commit there is no Root round: the child's last non-blocking
        # queue read must catch every notified FS drift (Unref=0).
        for label,drift in self.drifts().items():
            if label=='metadata':continue   # no change feed: see the boundary test
            with self.subTest(drift=label):
                self.setUp();os.link(self.root/'host-config.json',self.vault/'cfg-alias')
                fixture=self.prepare();state=self.tail_hook('final-drain',self.drifts()[label])
                with self.assertRaisesRegex(m.Refused,'^(SYSTEMD_FILES_CHANGED|PREP_WATCH_GAP)$'):fixture.close()
                self.assert_unref_zero(fixture,state,label);self.stop_children()
    def test_c1_stated_boundary_metadata_after_the_last_round_has_no_feed(self):
        # Honest boundary (Root v3 §5): a metadata change after the last fresh
        # sample has no change feed; it is NOT claimed as covered.
        fixture=self.prepare();state=self.tail_hook('final-drain',lambda:self.metadata.append({**m._PREP_IDENTITY,'name':'x'}))
        self.assertEqual(fixture.close()['status'],'RELEASED');self.assertTrue(state['fired'])
    def test_c1_unrelated_sibling_activity_does_not_poison_the_close(self):
        fixture=self.prepare()
        state=self.tail_hook('jobs',lambda:((self.root/'zz-unrelated').write_text('x'),(self.repo/'unrelated.txt').write_text('x')))
        self.assertEqual(fixture.close()['status'],'RELEASED');self.assertTrue(state['fired']);self.assertEqual(self.inotify_fds(),0)
    def test_c1_index_is_frozen_after_the_close_starts(self):
        def release(rid):
            base_raw=b'{"SYNTHETIC":"baseline"}';base=str(self.vault/'baselines/b.json');self.files[base]=base_raw
            body={k:None for k in self.trust.RELEASE_KEYS}
            body.update(schema='friday-native-release/v1',id=rid,scope='staging',
                        baselineRef={'path':base,'bytes':len(base_raw),'sha256':hashlib.sha256(base_raw).hexdigest()})
            raw=json.dumps(body).encode();path=str(self.vault/(rid+'.json'));self.files[path]=raw
            return {'path':path,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}
        fixture=self.prepare();r1=release('R1');self.write_host(releaseRefs={'R1':r1})
        self.assertEqual(fixture.close()['status'],'RELEASED')   # a legal advance is admitted at the close start, durable first
        stages=self.stages();self.assertLess(stages.index('INDEX_ADVANCE'),stages.index('CLOSE_INTENT'))
        self.setUp();fixture=self.prepare();r1=release('R1')
        state=self.tail_hook('jobs',lambda:self.write_host(releaseRefs={'R1':r1}))   # even a legal advance, inside the frozen window
        with self.assertRaises(Exception):fixture.close()
        self.assert_unref_zero(fixture,state,'frozen advance')
    def test_c1_real_ignored_and_injected_queue_gaps_refuse(self):
        import struct
        fixture=self.prepare();state=self.tail_hook('jobs',lambda:self.etc.rmdir())   # real DELETE_SELF + IGNORED
        with self.assertRaisesRegex(Exception,'^(SYSTEMD_FILES_CHANGED|PREP_WATCH_GAP)$'):fixture.close()
        self.assert_unref_zero(fixture,state,'ignored');self.stop_children()
        for label,raw in (('overflow',struct.pack('iIII',-1,0x4000,0,0)),('unknown wd',struct.pack('iIII',9999,0x2,0,0)),
                          ('unmount',struct.pack('iIII',1,0x2000,0,0)),('truncated',b'\x01\x00\x00')):
            with self.subTest(label):
                self.setUp();fixture=self.prepare();inject=[];real=m._prep_inotify_read
                def read(fd,inject=inject,real=real):return inject.pop() if inject else real(fd)
                state=self.tail_hook('final-drain',lambda raw=raw,inject=inject:inject.append(raw))
                with mock.patch.object(m,'_prep_inotify_read',read),self.assertRaisesRegex(m.Refused,'^PREP_WATCH_GAP$'):
                    fixture.close()   # SYNTHETIC queue content, real child drain path
                self.assert_unref_zero(fixture,state,label);self.stop_children()
    def test_c1_watch_gap_prefix_is_durable_once_on_parent_and_child_paths(self):
        # Pi R1 through the real consumers: the parent pre-handoff drain and
        # the child's post-commit drain.  valid(cookie 71) + malformed tail.
        import struct
        raw=struct.pack('iIII',1,m._IN_MODIFY,71,0)+b'\x01\x00\x00'
        for where in ('parent','child'):
            with self.subTest(where):
                self.setUp();fixture=self.prepare();inject=[];real=m._prep_inotify_read
                def read(fd,inject=inject,real=real):return inject.pop() if inject else real(fd)
                if where=='parent':inject.append(raw);state={'fired':True}
                else:state=self.tail_hook('final-drain',lambda:inject.append(raw))
                handoff=m._PrepHostWatch.send
                def send(watch,channel,packet):
                    sibling=self.root/'unrelated-watch-sibling'
                    sibling.write_bytes(b'noise');sibling.unlink()   # real unrelated namespace events, kept in ledger
                    return handoff(watch,channel,packet)
                with mock.patch.object(m._PrepHostWatch,'send',send),mock.patch.object(m,'_prep_inotify_read',read),\
                        self.assertRaisesRegex(m.Refused,'^PREP_WATCH_GAP$'):
                    fixture.close()
                self.assert_unref_zero(fixture,state,where)
                durable=[e for r in self.journal() for e in r[2]['events'] if e.get('signal') in ('inotify','inotify-gap')]
                # Unrelated namespace activity is retained in the real ledger;
                # this fault's decoded prefix and parse gap remain exact once.
                target=[e for e in durable if e.get('cookie')==71 or e.get('signal')=='inotify-gap']
                self.assertEqual(target,[{'signal':'inotify','wd':1,'mask':m._IN_MODIFY,'cookie':71,'name':''},
                                          {'signal':'inotify-gap','gap':'parse','offset':16,'tailBytes':3}])
                if where=='child':self.assertTrue(any(e.get('name')=='unrelated-watch-sibling' for e in durable))
                self.stop_children()
    def test_c1_precommit_second_close_intent_and_fallback_held_both_fail(self):
        # Pi R2: the second CLOSE_INTENT AND the fallback HELD fail -> explicit
        # sink gap, true HELD, no commit, Unref=0, cursor not advanced.
        fixture=self.prepare();expected=self.queue_history();ops=[];real_send=m._reference_send
        def send(channel,value):ops.append(value.get('op'));return real_send(channel,value)
        with self.fail_stage('CLOSE_INTENT','fsync',nth=2),self.fail_stage('HELD','fsync'),mock.patch.object(m,'_reference_send',send),\
             self.assertRaisesRegex(m.Refused,'^PREP_SINK_GAP$') as caught:fixture.close()
        self.assertIn('unref',ops);self.assertNotIn('commit',ops)
        gap=caught.exception.sinkGap;pending=fixture._ledger[fixture._durable:]
        self.assertEqual((gap['stage'],gap['state'],gap['durableEvents'],fixture._durable),('HELD','HELD_REQUIRES_OWNER',fixture._durable,fixture._durable))
        self.assertEqual(([e['job'] for e in pending if 'job' in e],gap['pendingReceivedEvents']),(expected,len(pending)))
        self.assertIsNotNone(caught.exception.__cause__)
        self.assertEqual((fixture.state,refs_sent(self.bus,'UnrefUnit')),('HELD_REQUIRES_OWNER',[]))
        self.assertTrue(self.children[-1].thread.is_alive())
    def test_c1_chunk_disconnect_and_precommit_sink_failure_keep_true_state(self):
        expected=None
        fixture=self.prepare();expected=self.queue_history()
        child=self.children[-1];original=child.child.send;sent=[0]
        class Cut:   # SYNTHETIC: the child's socket breaks after its first EVENTS chunk
            def __init__(self,sock):self.sock=sock
            def __getattr__(self,name):return getattr(self.sock,name)
            def send(self,raw):
                if b'"kind":"EVENTS"' in raw:
                    sent[0]+=1
                    if sent[0]==2:self.sock.shutdown(socket.SHUT_RDWR);raise OSError('SYNTHETIC cut')
                return self.sock.send(raw)
        self.bus.foreign.append(':1.5')   # the close refuses; its ledger is chunked
        child.child=Cut(child.child)
        # the protocol already holds the original socket object: patch the module send instead
        real_send=m._reference_send
        def send(channel,value):
            if value.get('kind')=='EVENTS':
                sent[0]+=1
                if sent[0]==2:channel.shutdown(socket.SHUT_RDWR);raise OSError('SYNTHETIC cut')
            return real_send(channel,value)
        with mock.patch.object(m,'_reference_send',send),self.assertRaises(Exception):fixture.close()
        child.thread.join(3)
        self.assertEqual((fixture.state,refs_sent(self.bus,'UnrefUnit')),('LOST',[]))
        self.assertEqual(self.durable_jobs(),expected[:128])   # the received prefix is durable, nothing invented
        self.setUp();fixture=self.prepare()
        with self.fail_stage('CLOSE_INTENT','fsync',nth=2),self.assertRaises(Exception):fixture.close()
        self.assertEqual((refs_sent(self.bus,'UnrefUnit'),fixture.state),([],'HELD_REQUIRES_OWNER'))   # no commit after a sink failure
    def test_c1_death_in_the_tail_wait_and_loss_after_commit(self):
        fixture=self.prepare();state=self.tail_hook('refs',lambda:setattr(self.children[-1],'dead',True))
        with self.assertRaises(Exception):fixture.close()
        self.assertEqual((fixture.state,refs_sent(self.bus,'UnrefUnit')),('LOST',[]));self.stop_children()
        self.setUp();fixture=self.prepare();original=self.bus.unref;child=self.children[-1]
        def unref(unit):   # SYNTHETIC: the Unref was sent, then the control connection is lost
            cookie=original(unit);child.child.shutdown(socket.SHUT_RDWR);raise OSError('SYNTHETIC lost')
        self.bus.unref=unref
        with self.assertRaisesRegex(m.Refused,'^PREP_UNKNOWN_PARTIAL$'):fixture.close()
        self.assertEqual((fixture.state,refs_sent(self.bus,'UnrefUnit')),('UNKNOWN_PARTIAL',[('UnrefUnit',m._PREP_SERVICE)]))
        with self.assertRaisesRegex(m.Refused,'^PREP_UNKNOWN_PARTIAL$'):fixture.close()   # never re-sent
        self.assertEqual(len(refs_sent(self.bus,'UnrefUnit')),1)
    def test_c1_control_eof_with_a_live_process_is_lost_not_held(self):
        # The child's control end ends while its process is still reported
        # alive: the close is LOST (connection gone), never a false "held".
        fixture=self.prepare();child=self.children[-1]
        fixture._spawn['proc'].poll=lambda:None   # SYNTHETIC: the process still lives
        state=self.tail_hook('refs',lambda:child.child.shutdown(socket.SHUT_RDWR))
        with self.assertRaises(Exception):fixture.close()
        self.assertTrue(state['fired'])
        self.assertEqual((fixture.state,refs_sent(self.bus,'UnrefUnit'),self.stages()[-1]),('LOST',[],'LOST'))
    def test_c1_last_host_round_refuses_a_policy_drift_the_watch_cannot_see(self):
        # SYNTHETIC reader-level drift with NO FS event (e.g. a stated bind-mount
        # boundary): only the frozen policy check in the last host round sees it.
        fixture=self.prepare();path=self.trust.HOST_CONFIG_PATH
        state=self.tail_hook('refs',lambda:self.files.__setitem__(path,self.files[path]+b' '))
        with self.assertRaisesRegex(m.Refused,'^PREP_POLICY_DRIFT$'):fixture.close()
        self.assert_unref_zero(fixture,state,'reader-only policy drift')
    def test_c1_watch_feasibility_probe_runs_before_the_only_ref(self):
        # Root gap 1 / Pi §3.1: a close watch that cannot be armed refuses at
        # prepare with Ref=0; the normal probe closes all of its FDs and is not
        # the close's watch (which is armed again, once, inside close).
        def ref_events():return [e for e in self.bus.events if type(e) is tuple and e[0]=='reference']
        for label,patch in (('arm',mock.patch.object(m,'_prep_arm_watch',side_effect=m.Refused('PREP_WATCH_GAP'))),
                            ('watch limit',mock.patch.object(m,'_PREP_WATCH_LIMIT',1)),
                            ('map limit',mock.patch.object(m,'_PREP_WATCH_MAP_LIMIT',8)),
                            ('fdinfo',mock.patch.object(m,'_prep_inotify_fdinfo',return_value={}))):
            with self.subTest(label):
                self.setUp();before=self.fds()
                with patch,self.assertRaisesRegex(m.Refused,'^PREP_WATCH_GAP$'):self.prepare()
                self.assertEqual((ref_events(),refs_sent(self.bus,'UnrefUnit'),self.stages()[-1]),([],[],'REFUSED'))
                self.assertEqual((self.inotify_fds(),self.fds()),(0,before))
        self.setUp();real=m._prep_arm_watch;arms=[]
        def arm(ctx,host):arms.append(len(ref_events()));return real(ctx,host)
        with mock.patch.object(m,'_prep_arm_watch',arm):
            fixture=self.prepare()
            self.assertEqual((arms,len(ref_events()),self.inotify_fds()),([0],1,0))   # probed before the Ref, then closed
            self.assertEqual(fixture.close()['status'],'RELEASED')
        self.assertEqual((arms,len(ref_events()),len(refs_sent(self.bus,'UnrefUnit')),self.inotify_fds()),([0,1],1,1,0))
    def test_c1_refused_close_sink_failure_is_explicit_and_keeps_the_pending_prefix(self):
        # Root gap 2: 300 received jobs + foreign Ref refuses; the HELD append
        # fails.  True HELD / Unref=0 / child alive, the received prefix stays
        # pending (not dropped, not durable), the refusal names the sink gap
        # and chains the sink error; no re-Ref, no Unref, no false RELEASED.
        fixture=self.prepare();expected=self.queue_history();self.bus.foreign.append(':1.5')
        for how in ('write','fsync'):
            with self.subTest(how):
                if how=='fsync':self.setUp();fixture=self.prepare();expected=self.queue_history();self.bus.foreign.append(':1.5')
                with self.fail_stage('HELD',how),self.assertRaisesRegex(m.Refused,'^PREP_SINK_GAP$') as caught:fixture.close()
                error=caught.exception;gap=error.sinkGap
                self.assertIs(error.fixture,fixture);self.assertIsNotNone(error.__cause__)
                self.assertEqual((error.reason,gap['reason'],gap['stage'],gap['state']),
                                 ('REFERENCE_NOT_OWNED','REFERENCE_NOT_OWNED','HELD','HELD_REQUIRES_OWNER'))
                pending=fixture._ledger[fixture._durable:]
                self.assertEqual((gap['pendingReceivedEvents'],[e['job'] for e in pending if 'job' in e]),(len(pending),expected))
                self.assertEqual(fixture.sink_gap,gap)
                # the failed append may leave bytes (zero-length / un-fsynced) but is never counted durable
                self.assertEqual((fixture.state,refs_sent(self.bus,'UnrefUnit'),fixture._durable),('HELD_REQUIRES_OWNER',[],gap['durableEvents']))
                names=sorted(f.name for f in (self.vault/'staging-service-prep').iterdir())
                self.assertFalse(any('RELEASED' in n or 'UNREF' in n for n in names),names)
                self.assertTrue(self.children[-1].thread.is_alive())
                self.assertEqual(len([e for e in self.bus.events if type(e) is tuple and e[0]=='reference']),1)
                with self.assertRaisesRegex(m.Refused,'^PREP_HELD$'):fixture.close()   # never retried as a release
                self.assertEqual(refs_sent(self.bus,'UnrefUnit'),[])
                self.stop_children()
    def test_c1_post_unref_sink_failures_stay_unknown_partial_and_explicit(self):
        fixture=self.prepare()
        with self.fail_stage('RELEASED','fsync'),self.fail_stage('LOST','fsync'),\
             self.assertRaisesRegex(m.Refused,'^PREP_UNKNOWN_PARTIAL$') as caught:fixture.close()
        gap=caught.exception.sinkGap
        self.assertEqual((gap['stage'],gap['state'],fixture.state),('LOST','UNKNOWN_PARTIAL','UNKNOWN_PARTIAL'))
        self.assertEqual(len(refs_sent(self.bus,'UnrefUnit')),1)
        with self.assertRaisesRegex(m.Refused,'^PREP_UNKNOWN_PARTIAL$'):fixture.close()   # never re-sent
        self.assertEqual((len(refs_sent(self.bus,'UnrefUnit')),self.inotify_fds()),(1,0))
    def test_c1_child_ledger_capacity_boundary_keeps_history_and_names_the_gap(self):
        # Pi R1 through the real child consumer: holding history near the
        # lifetime capacity, then at the child's post-commit drain a batch that
        # fills EXACTLY the live remaining room (read from the child's own
        # ledger) followed by the gap.  History and prefix durable once, the
        # gap named, Unref=0, child alive, close-only FDs closed.
        import struct
        rec=lambda cookie,wd=1,mask=m._IN_MODIFY:struct.pack('iIII',wd,mask,cookie,0)
        for label in ('parse','unknown wd','overflow','pure capacity'):
            with self.subTest(label):
                self.setUp();watches=[];Real=m._PrepWatch
                class Captured(Real):
                    def __init__(inner):super().__init__();watches.append(inner)
                with mock.patch.object(m,'_PrepWatch',Captured):fixture=self.prepare()
                expected=self.queue_history(count=4088);inject=[];real=m._prep_inotify_read;sizes=[]
                def fill():
                    room=watches[-1].room();sizes.append(room);fill_=b''.join(rec(1000+i) for i in range(room-2))
                    inject.append({'parse':fill_+rec(71)+rec(72)+b'\x01\x00\x00',
                                   'unknown wd':fill_+rec(71)+rec(72,wd=999)+rec(73),   # no live wd
                                   'overflow':fill_+rec(71)+rec(0,wd=-1,mask=m._IN_Q_OVERFLOW)+rec(73),
                                   'pure capacity':fill_+rec(71)+rec(72)+rec(73)+rec(74)}[label])
                def read(fd):return inject.pop() if inject else real(fd)
                state=self.tail_hook('final-drain',fill)
                with mock.patch.object(m,'_prep_inotify_read',read),self.assertRaisesRegex(m.Refused,'^PREP_WATCH_GAP$'):
                    fixture.close()
                self.assert_unref_zero(fixture,state,label)
                self.assertTrue(2<=sizes[0]<=8,sizes)
                events=[e for r in self.journal() for e in r[2]['events']]
                self.assertEqual([e['job'] for e in events if 'job' in e],expected)   # history durable exactly once
                ours=[e for e in events if e.get('signal')=='inotify-gap' or (e.get('signal')=='inotify' and (e['cookie'] in (71,72,73,74) or e['wd']==-1))]
                gap=lambda kind,**d:{'signal':'inotify-gap','gap':kind,**d}
                ino=lambda cookie,wd=1,mask=m._IN_MODIFY:{'signal':'inotify','wd':wd,'mask':mask,'cookie':cookie,'name':''}
                self.assertEqual(ours,{'parse':[ino(71),ino(72),gap('parse',offset=16*sizes[0],tailBytes=3)],
                                       'unknown wd':[ino(71),ino(72,wd=999),gap('unknown-wd',wd=999,mask=m._IN_MODIFY),
                                                     gap('capacity',unaccountedEvents=1,tailBytes=0)],
                                       'overflow':[ino(71),ino(0,wd=-1,mask=m._IN_Q_OVERFLOW),gap('overflow',wd=-1,mask=m._IN_Q_OVERFLOW),
                                                   gap('capacity',unaccountedEvents=1,tailBytes=0)],
                                       'pure capacity':[ino(71),ino(72),gap('capacity',unaccountedEvents=2,tailBytes=0)]}[label])
                self.assertEqual(len([e for e in events if e.get('signal')=='inotify' and 1000<=e['cookie']<1000+sizes[0]]),sizes[0]-2)
                self.stop_children()
    def test_c1_close_releases_all_close_only_fds(self):
        before=self.fds();fixture=self.prepare();self.assertEqual(fixture.close()['status'],'RELEASED')
        self.children[-1].thread.join(3)
        self.assertEqual((self.fds(),self.inotify_fds()),(before,0))
    def test_held_n_history_and_a_long_ledger_are_journaled_completely(self):
        fixture=self.prepare();path='/org/freedesktop/systemd1/job/%d'
        self.bus.timer_loaded=True
        self.bus.queue('job','JobNew',31,path%31,m._PREP_TIMER,None);self.bus.queue('job','JobRemoved',31,path%31,m._PREP_TIMER,'done')
        for i in range(298):self.bus.queue('job','JobNew',40+i,path%(40+i),'other-%d.service'%i,None)
        got=fixture.check();self.assertEqual(len(got['events']),300)
        self.assertEqual(len(self.journal()[-1][2]['events']),300)
        self.bus.timer_loaded=False   # the original restore removed N again
        self.assertEqual(fixture.close()['status'],'RELEASED')
    def test_frozen_deadline_expiry_refuses_check_and_close_without_unref(self):
        fixture=self.prepare();real=time.monotonic
        with mock.patch.object(m.time,'monotonic',lambda:real()+m._PREP_WINDOW+5):
            for call in (fixture.check,fixture.close):
                with self.assertRaisesRegex(m.Refused,'^AUTHORITY_EXPIRED$'):call()
        self.assertEqual((fixture.state,refs_sent(self.bus,'UnrefUnit')),('HELD',[]))
        self.assertNotIn('CLOSE_INTENT',self.stages())
    def test_child_death_is_recorded_lost(self):
        fixture=self.prepare();self.children[-1].dead=True
        with self.assertRaisesRegex(m.Refused,'^REFERENCE_IDENTITY$'):fixture.check()
        self.assertEqual((fixture.state,self.journal()[-1][2]['stage'],self.journal()[-1][2]['status']),('LOST','LOST','LOST'))
        with self.assertRaisesRegex(m.Refused,'^PREP_LOST$'):fixture.close()
        self.assertEqual(refs_sent(self.bus,'UnrefUnit'),[])
    def test_journal_sink_custody(self):
        journal=m._PrepJournal(dict(self.policy))
        record={k:None for k in m._PREP_RECORD_KEYS}
        record.update(schema=m._PREP_SCHEMA,stage='REFUSED',status='REFUSED',unit=m._PREP_SERVICE,expected=prep_expected(),
                      formal=False,deployAllowed=False,jobs=[],events=[],calls=[],reason='PREP_BUSY')
        first=journal.append(dict(record));self.assertEqual(first['sequence'],0)
        with self.assertRaisesRegex(m.Refused,'^PREP_JOURNAL$'):journal.append({**record,'formal':True})
        self.assertEqual(journal.sequence,1)
        collision='%s.%04d.REFUSED.json'%(journal.prep_id,1);fd=os.open(str(self.vault/'staging-service-prep'/collision),os.O_CREAT|os.O_WRONLY,0o600);os.close(fd)
        with self.assertRaisesRegex(m.Refused,'^PREP_JOURNAL$'):journal.append(dict(record))
        os.unlink(self.vault/'staging-service-prep'/collision)
        (self.vault/'staging-service-prep').rename(self.vault/'moved');(self.vault/'staging-service-prep').mkdir(mode=0o700)
        with self.assertRaisesRegex(m.Refused,'^PREP_JOURNAL$'):journal.append(dict(record))   # parent swap
        journal.close()
        shutil=__import__('shutil');shutil.rmtree(self.vault/'staging-service-prep');(self.vault/'moved').rename(self.vault/'staging-service-prep')
        self.assertEqual(json.loads((self.vault/'staging-service-prep'/first['name']).read_bytes())['reason'],'PREP_BUSY')
        with mock.patch.object(m,'_PREP_DIR','../repo'),self.assertRaisesRegex(m.Refused,'^(PREP_JOURNAL|SYSTEMD_FILES_UNSUPPORTED)$'):
            m._PrepJournal(dict(self.policy))
        ref={'path':str(self.vault/'staging-service-prep'/first['name']),'bytes':1,'sha256':'d'*64}
        with self.assertRaisesRegex(self.operator.Refused,'^REF_PREP_NAMESPACE$'):
            self.trust._read_ref(ref,self.vault,self.contracts,{})
class StagingServicePrepNativeTests(unittest.TestCase):
    """STAGING ONLY (root on jcv-staging).  Real sealed child, owner manager,
    metadata and journal, reached solely through the INSTALLED fixed entry's
    verified_modules(); this source tree's prep is never executed as root.
    Anywhere else it fails closed.  Prints only a public summary."""
    def test_staging_service_prep_ref_check_close(self):
        self.assertEqual(os.geteuid(),0,'staging root only, via the installed bootstrap')
        import runpy
        bootstrap=json.loads(Path('/etc/jcv-podcast/friday-bootstrap.json').read_bytes())
        entry_path=Path(bootstrap['artifactRoot'])/'native_entry.py'
        self.assertTrue(entry_path.is_absolute() and not entry_path.is_symlink())
        # C1: run_path of the fixed installed entry -> the same verified_modules
        # map -> that map's _CapturePolicy -> prep; nothing from this checkout.
        modules=runpy.run_path(str(entry_path),run_name='_jcv_installed_entry')['verified_modules']()
        trust=modules['native_trust'];contracts=modules['native_adapter']._contracts()
        policy=trust.load_capture_host_policy(contracts=contracts)
        fixture=modules['native_systemd'].prepare_staging_deadline_fixture(policy)
        summary={'prepId':fixture.prep_id,'state':fixture.state}
        try:
            summary['check']=fixture.check()['record'];summary['close']=fixture.close()['record']
        finally:
            summary['finalState']=fixture.state;print(json.dumps(summary,sort_keys=True))
        self.assertEqual(fixture.state,'RELEASED')

if __name__=='__main__':unittest.main(verbosity=2)
