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
def payload():
    # The closed payload validator requires the real account's home. Its only
    # filesystem observation is readonly home identity; no userbus is opened.
    return {'owner':owner,'home':OWNER.pw_dir,'unit':UNIT,
            'before':before(directory=OWNER.pw_dir+'/.config/systemd/user'),'timeout':1,
            'deadline':time.monotonic()+30,'controlFd':4,'parentPid':123}
class Bus:
    def __init__(self):self.events=[];self.conflict=False
    def subscribe(self,s):self.events.append('subscribe');self.sink=s
    def subscribe_manager(self,s):self.events.append('manager');self.manager=s
    def manager_subscribe(self):self.events.append('subscription')
    def drain(self):pass
    def jobs(self):return []
    def reference(self,unit,acquire):
        self.events.append(('reference',unit,acquire))
        if self.conflict:self.sink('JobNew',1,'/org/freedesktop/systemd1/job/1',unit,None)
class PureTests(unittest.TestCase):
    def test_only_fixed_lanes_or_private_uuid_allowed(self):
        for lane in m._REFERENCE_LANES:
            p=payload();p['unit']='jcv-podcast-'+lane+'.timer'
            p['before']=before(p['unit'],directory=OWNER.pw_dir+'/.config/systemd/user');m._reference_payload(p)
        for unit in ('safe.timer','jcv-private-reference-bad.timer','jcv-podcast-cards.service','../bad.timer'):
            p=payload();p['unit']=unit;p['before']=before(unit)
            with self.assertRaises(m.Refused):m._reference_payload(p)
    def test_deadline_home_owner_and_exact_schema_refuse(self):
        for mode in ('deadline','home','owner','extra','missing','bool','absent'):
            p=payload()
            if mode=='deadline':p['deadline']=time.monotonic()-1
            elif mode=='home':p['home']='/SYNTHETIC/unapproved-home'
            elif mode=='owner':p['owner']={**owner,'uid':0}
            elif mode=='extra':p['command']='StartUnit'
            elif mode=='missing':p.pop('deadline')
            elif mode=='bool':p['controlFd']=True
            else:p['before']=m._MISSING_TIMER
            with self.subTest(mode=mode),self.assertRaises(m.Refused):m._reference_payload(p)
    def test_control_protocol_exact_order_and_no_authority_expansion(self):
        self.assertEqual(m._reference_command({'op':'check','sequence':1},1),'check')
        self.assertEqual(m._reference_command({'op':'close','sequence':1,'deadline':time.monotonic()+3},1),'close')
        for value in ({'op':'StartUnit','sequence':1},{'op':'check','sequence':2},
                      {'op':'check','sequence':True},{'op':'check','sequence':1,'unit':'x'},
                      {'op':'close','sequence':1},{'op':'close','sequence':1,'deadline':time.monotonic()-1}):
            with self.assertRaises(m.Refused):m._reference_command(value,1)
    def test_seqpacket_framing_and_truncation(self):
        a,b=socket.socketpair(socket.AF_UNIX,socket.SOCK_SEQPACKET)
        try:
            m._reference_send(a,{'op':'check','sequence':1});self.assertEqual(m._reference_receive(b,.2),{'op':'check','sequence':1})
            a.send(b'x'*(m._REFERENCE_LIMIT+1))
            with self.assertRaisesRegex(m.Refused,'REFERENCE_PROTOCOL'):m._reference_receive(b,.2)
        finally:a.close();b.close()
    def test_ref_before_reads_is_subscribed_and_properties_exact(self):
        bus=Bus()
        with mock.patch.object(m,'_unit_load_show',return_value=before()):
            got=m._reference_acquire(bus,UNIT,before(),1,time.monotonic()+3)
        self.assertEqual(bus.events,['subscribe','manager','subscription',('reference',UNIT,True)])
        self.assertEqual(got['properties'],before());self.assertEqual(got['foreignJobs'],[])
    def test_ref_conflict_drift_and_expiry_no_success(self):
        bus=Bus();bus.conflict=True
        with mock.patch.object(m,'_unit_load_show',return_value=before()),self.assertRaisesRegex(m.Refused,'SYSTEMD_JOB_CONFLICT'):
            m._reference_acquire(bus,UNIT,before(),1,time.monotonic()+3)
        bus=Bus()
        with mock.patch.object(m,'_unit_load_show',side_effect=[before(),{**before(),'InvocationID':'b'*32},before()]),self.assertRaises(m.Refused):
            m._reference_acquire(bus,UNIT,before(),1,time.monotonic()+3)
        bus=Bus()
        with mock.patch.object(m,'_unit_load_show',return_value=before()),self.assertRaisesRegex(m.Refused,'AUTHORITY_EXPIRED'):
            m._reference_acquire(bus,UNIT,before(),1,time.monotonic()-1)
        self.assertFalse(any(isinstance(x,tuple) for x in bus.events))
    def test_unprivileged_cannot_spawn(self):
        with mock.patch.object(m.os,'getuid',return_value=OWNER.pw_uid),self.assertRaisesRegex(m.Refused,'PRIVILEGE_FAILURE'):
            m.run_unit_reference(owner,OWNER.pw_dir,UNIT,before(),deadline_monotonic=time.monotonic()+3)
    def test_lost_control_descriptor_fails_closed_without_control_request(self):
        a,b=socket.socketpair(socket.AF_UNIX,socket.SOCK_SEQPACKET)
        h=m.UnitReference.__new__(m.UnitReference);h._closed=False;h._proc=mock.Mock()
        h._proc.poll.return_value=None;h._channel=a;h._sequence=1;h._held=False;a.close()
        try:
            with self.assertRaises(OSError):h.check()
            self.assertTrue(h._held)
        finally:b.close()
class NativePrivateTests(unittest.TestCase):
    def test_reference_survives_start_stop_and_releases_only_owned_connection(self):
        self.assertEqual(os.geteuid(),0)
        self.assertGreater(OWNER.pw_uid,0,'Invoke via sudo from the approved nonzero owner')
        self.assertGreater(OWNER.pw_gid,0)
        unit='jcv-private-reference-'+uuid.uuid4().hex+'.timer';service=unit[:-6]+'.service'
        directory=Path(OWNER.pw_dir)/'.config/systemd/user';fds={};holder=None;other=None
        evidence={'unit':unit,'service':service,'sourceSha256':SHA,'success':False,'operations':[],
                  'noGlobalReload':True,'noForeignUnref':True,'fullNativeSession':False}
        def demote():os.setgroups([]);os.setgid(OWNER.pw_gid);os.setuid(OWNER.pw_uid);os.chdir(OWNER.pw_dir)
        env={'HOME':OWNER.pw_dir,'USER':OWNER.pw_name,'LOGNAME':OWNER.pw_name,'PATH':'/usr/bin:/bin',
             'LANG':'C.UTF-8','LC_ALL':'C.UTF-8','XDG_RUNTIME_DIR':'/run/user/%d'%OWNER.pw_uid,
             'DBUS_SESSION_BUS_ADDRESS':'unix:path=/run/user/%d/bus'%OWNER.pw_uid}
        def command(*args):
            p=subprocess.run(['/usr/bin/systemctl','--user',*args],env=env,preexec_fn=demote,
                start_new_session=True,stdin=subprocess.DEVNULL,capture_output=True,timeout=5)
            if p.returncode:raise AssertionError((args,p.returncode,p.stderr.decode()))
            return p.stdout.decode()
        def show(name):
            raw=command('show',name,'--all',*[v for k in m.PROPS for v in ('-p',k)])
            result=dict(x.split('=',1) for x in raw.splitlines())
            if name.endswith('.timer'):
                result.setdefault('MainPID','');result.setdefault('ControlGroup','')
            return result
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
        try:
            self.assertEqual(show(unit),m._MISSING_TIMER)
            create(service,b'[Unit]\nDescription=Private reference lease test\n[Service]\nType=oneshot\nExecStart=/usr/bin/true\n')
            create(unit,('[Unit]\nDescription=Private reference lease test\n[Timer]\nOnActiveSec=1h\nUnit='+service+'\n[Install]\nWantedBy=timers.target\n').encode())
            initial=show(unit);self.assertEqual(initial,before(unit,directory=str(directory)))
            holder=m.run_unit_reference(owner,OWNER.pw_dir,unit,initial,deadline_monotonic=time.monotonic()+8,timeout_sec=5)
            evidence['operations'].append(holder.proof)
            evidence['operations'].append(holder.check())
            with self.assertRaisesRegex(m.Refused,'AUTHORITY_EXPIRED'):holder.close(deadline_monotonic=time.monotonic()-1)
            self.assertEqual(holder.check()['status'],'HELD')
            start=m.run_timer_job(owner,OWNER.pw_dir,'StartUnit',unit,initial,timeout_sec=5,deadline_monotonic=time.monotonic()+8)
            evidence['operations'].append(start)
            active=m.project_timer_activation(initial,start,unit=unit,operation='StartUnit',source_sha256=SHA)
            evidence['operations'].append(holder.check())
            stop=m.run_timer_job(owner,OWNER.pw_dir,'StopUnit',unit,active,timeout_sec=5,deadline_monotonic=time.monotonic()+8)
            evidence['operations'].append(stop)
            stopped=m.project_timer_activation(active,stop,unit=unit,operation='StopUnit',source_sha256=SHA)
            self.assertEqual(stopped['InvocationID'],active['InvocationID'])
            evidence['stoppedReadbacks']=[show(unit),show(unit)]
            self.assertEqual(evidence['stoppedReadbacks'],[stopped,stopped])
            evidence['operations'].append(holder.check())
            # An independent connection on this SAME UUID proves closing one
            # holder cannot release the other connection's reference.
            other=m.run_unit_reference(owner,OWNER.pw_dir,unit,stopped,deadline_monotonic=time.monotonic()+8,timeout_sec=5)
            evidence['operations'].append(other.proof)
            evidence['operations'].append(holder.close(deadline_monotonic=time.monotonic()+8));holder=None
            self.assertEqual(other.check()['status'],'HELD');self.assertEqual(show(unit),stopped)
            evidence['foreignRefPreserved']=True
            evidence['operations'].append(other.close(deadline_monotonic=time.monotonic()+8));other=None
            lost=m.run_unit_reference(owner,OWNER.pw_dir,unit,show(unit),deadline_monotonic=time.monotonic()+8,timeout_sec=5)
            evidence['lostControlProof']=lost.proof
            lost._channel.close()
            with self.assertRaises(OSError):lost.check()
            self.assertTrue(lost._held)
            self.assertEqual(lost._proc.wait(timeout=5),70)
            os.close(lost._source_fd)
            evidence['lostControl']='HELD refusal; child EOF closed only its connection; no release success claimed'
            unlink(unit);unlink(service)
            self.assertEqual(show(unit),m._MISSING_TIMER)
            evidence['success']=True
        except BaseException as exc:
            evidence['error']={'type':type(exc).__name__,'message':str(exc)}
            evidence['failureReadback']=show(unit)
            raise
        finally:
            try:
                if show(unit)['ActiveState']=='active':command('stop',unit)
                for item in (holder,other):
                    if item is not None:
                        evidence['operations'].append(item.close(deadline_monotonic=time.monotonic()+8))
                for name in tuple(fds):unlink(name)
                evidence['cleanupTimer']=show(unit);evidence['cleanupService']=show(service)
                self.assertEqual(evidence['cleanupTimer'],m._MISSING_TIMER)
                self.assertEqual(evidence['cleanupService']['LoadState'],'not-found')
                self.assertEqual(evidence['cleanupService']['ActiveState'],'inactive')
                evidence['cleanup']='exact UUID files absent; timer/service not-found inactive; holder processes reaped'
            finally:(HERE/'native-reference-proof.json').write_text(json.dumps(evidence,indent=2)+'\n')

if __name__=='__main__':unittest.main(verbosity=2)
