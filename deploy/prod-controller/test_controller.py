#!/usr/bin/env python3
"""Real file/lock/Node/receiver checks under fake HOME; systemd/metadata are fixture only.
In the repo: python3 deploy/prod-controller/test_controller.py (builds a throwaway sealed package from Git, no root, no network).
In a package: python3 -m unittest -v test_controller"""
import sys
sys.dont_write_bytecode=True
import contextlib, copy, fcntl, hashlib, importlib.util, io, json, os, pathlib, shutil, socket, subprocess, tarfile, tempfile, time, unittest
from unittest.mock import patch
import controller as c
P=pathlib.Path
RUN_ID=os.environ.get('JP8_FIXTURE_RUN','run-'+str(time.time_ns()))
c.need(bool(__import__('re').fullmatch(r'[a-zA-Z0-9-]+',RUN_ID)),'RUN_ID_INVALID')
ROOT=c.HERE.parent/'fixtures'/RUN_ID
RECEIPTS=c.HERE.parent/'receipts'/RUN_ID
OLD=c.HERE/'baseline-runtime.tar.gz'
MADE=[]  # JP-77: fixture homes of the running test, removed after it (about 140 MB each)

def setUpModule():c.need((c.HERE/'seal.json').is_file(),'NO_SEALED_PACKAGE_HERE run: python3 deploy/prod-controller/test_controller.py')

def make_prior(b):
    """JP-105 synthetic stand-in for the kept 2026-11-28 attempt: shape only (state/inventory/archive/blob, 0-byte command lock).
    Real bytes stay on the host; the Linux simulation rebuilds it by actually running the old sealed controller."""
    for name,want in c.PRIOR_ATTEMPTS.items():
        d=b.backup.parent/name;(d/'files').mkdir(parents=True,mode=0o700)
        (d/'files'/'0').write_bytes(b'synthetic base blob\n');(d/'inventory.json').write_bytes(c.raw_json({'synthetic':True}))
        with tarfile.open(d/'restore.tar.gz','w:gz') as t:t.add(d/'inventory.json',arcname='inventory.json')
        (d/'state.json').write_bytes(c.raw_json({'attempt':name,'status':want['status'],'seal_sha256':want['seal_sha256'],'error':'FORMAL_CLOSURE_FAILED','restore_wrote':True,'synthetic':True}))
        (b.backup.parent/(name+'.command.lock')).touch(mode=0o644)

class Fixture(c.Native):
    session_only=False  # unit scenarios drive single steps; test_62 turns the production rule back on
    def __init__(self,name,prior=True):
        self.home=ROOT/name/'home';self.root=self.home/'app/jcv-podcast';self.conf=self.home/'.config/jcv-podcast';self.units=self.home/'.config/systemd/user'
        c.need(not self.home.exists(),'FRESH_FIXTURE_REQUIRED');MADE.append(self.home.parent)
        self.root.mkdir(parents=True);self.conf.mkdir(parents=True);self.units.mkdir(parents=True)
        with tarfile.open(OLD) as t:t.extractall(self.root,filter='data')
        c.checked_manifest(self.root,c.BASE_MANIFEST)
        # v9 runbook stages an empty parent; the controller never creates directories for runtime files.
        (self.root/'podcast/tools/lib/twse-holiday-schedule').mkdir()
        self.backup=self.home/'.local/state/jcv-podcast/deploy-backups'/c.ATTEMPT
        self.node=P(shutil.which('node'));self.env={'HOME':str(self.home),'PATH':str(self.node.parent)+':/usr/bin:/bin','TZ':'Asia/Taipei','PYTHONDONTWRITEBYTECODE':'1','PODCAST_DISABLE_DESKTOP_ALERT':'1','PODCAST_DISABLE_TELEGRAM_ALERT':'1'}
        cfg={'mode':'production-vm','writerHost':'jcv-dev','recordingNotionWriter':'claude-app','enabledLanes':c.LANES}
        (self.root/'.podcast-local.json').write_bytes(c.raw_json(cfg));c.BASE_CONFIG=c.digest(self.root/'.podcast-local.json')
        self.conf.joinpath('release.json').write_bytes(c.raw_json({'release_sha':c.BASE,'manifest_sha256':c.BASE_MANIFEST}))
        ep=self.root/'podcast/ep72';ep.mkdir();ep.joinpath('original.md').write_text('synthetic protected content\n')
        generated=self.root/'podcast/產業地圖/assets/industry-data.generated.js';generated.parent.mkdir(parents=True,exist_ok=True);generated.write_text('export default {} // synthetic external generated input\n')
        (self.root/'podcast/episode-registry.json').write_bytes(c.raw_json({'schema_version':1,'active_episode':'ep72','episodes':{'ep72':{'episode':72,'air_date':'2026-11-13','slot_type':'fri','status':'in_production'}}}))
        self.expected={c.PINS[0]:c.BASE_MANIFEST,c.PINS[1]:c.BASE_CONFIG}
        pin=self.units/'jcv-podcast@.service.d/runtime-pin.conf';pin.parent.mkdir();pin.write_text('[Service]\n'+''.join('Environment='+k+'='+v+'\n' for k,v in self.expected.items()));pin.chmod(0o640)
        self.conf.joinpath('drive-receive-pins.env').write_text(''.join(k+'='+v+'\n' for k,v in self.expected.items()))
        self.rows={'jcv-podcast@.service':{'template':True}}
        for lane in [*c.LANES,'drive-receive']:
            timer='jcv-podcast-'+lane+'.timer';service='jcv-podcast-drive-receive.service' if lane=='drive-receive' else 'jcv-podcast@'+lane+'.service'
            fragment='jcv-podcast-drive-receive.service' if lane=='drive-receive' else 'jcv-podcast@.service'
            # Deliberate installed-old-unit bytes prove no blanket copy is used.
            (self.units/timer).write_text('[Timer]\nOnCalendar=Thu *-*-* 20:00:00\n# installed old bytes\n')
            (self.units/fragment).write_text('[Service]\n# installed old bytes, no new hooks\n')
            self.rows[timer]={'Id':timer,'LoadState':'loaded','ActiveState':'active','SubState':'waiting','UnitFileState':'enabled','FragmentPath':str(self.units/timer),'DropInPaths':'','Triggers':service,'NextElapseUSecRealtime':'Thu 2026-11-12 20:00:00 CST','TimersCalendar':'OnCalendar=Thu *-*-* 20:00:00','TimersMonotonic':''}
            self.rows[service]={'Id':service,'LoadState':'loaded','ActiveState':'inactive','SubState':'dead','UnitFileState':'static','FragmentPath':str(self.units/fragment),'DropInPaths':str(pin) if lane!='drive-receive' else '', 'MainPID':'0','ControlPID':'0','Triggers':'','NextElapseUSecRealtime':'','TimersCalendar':'','TimersMonotonic':''}
        for rel in ['podcast/.tmp/post-close/producer.lock','podcast/data/drive-receive.lock']:
            p=self.root/rel;p.parent.mkdir(parents=True,exist_ok=True);p.touch(mode=0o600)
        self.events=[];self.live=[];self.lock_status='SELF_HELD';self.shared_status='HELD_BY_ANCESTOR';self.fail_receiver=False;self.on_timer_start=None;self.cli_trace=[];self.controllers_live=[]
        self.jobs_live=[];self.clock0=time.time()
        if prior:make_prior(self)
    def guard(self):
        c.need(self.home.is_relative_to(ROOT) and self.home!=P('/home/chenkuichen'),'FIXTURE_SCOPE');return {'fixture':True}
    def run(self,args,env=None):
        if str(args[0])=='git':return '05e80e06458efb78c07e17915358c9bf1606d606\n'
        return super().run(args,env)
    def ctl(self,*args):
        self.events.append({'at':time.time(),'systemctl':list(args)})
        action=args[0]
        if action in ('stop','start'):
            for name in args[1:]:
                c.need(name.endswith('.timer'),'NEVER_STOP_SERVICE');self.rows[name]['ActiveState']='inactive' if action=='stop' else 'active'
                self.rows[name]['NextElapseUSecRealtime']='n/a' if action=='stop' else 'Thu 2026-11-12 20:00:00 CST'
                self.rows[name]['TimersCalendar']='{ OnCalendar=Thu *-*-* 20:00:00 ; next_elapse='+self.rows[name]['NextElapseUSecRealtime']+' }'
            if action=='start' and self.on_timer_start:self.on_timer_start()
            return ''
        if action=='daemon-reload':return ''
        if action=='list-unit-files':return '\n'.join(n+' '+v.get('UnitFileState','static') for n,v in sorted(self.rows.items()))
        if action=='list-units':return '\n'.join(n+' loaded '+v.get('ActiveState','inactive')+' dead synthetic' for n,v in sorted(self.rows.items()) if not v.get('template'))
        if action=='show':
            name=args[1];prop=next(a for a in args[2:] if a.startswith('--property='))
            if prop=='--property='+c.PROPS:return '\n'.join(k+'='+str(v) for k,v in self.rows[name].items())
            if prop=='--property=Environment':
                if name=='jcv-podcast-drive-receive.service':return 'TZ=Asia/Taipei'
                text=(self.units/'jcv-podcast@.service.d/runtime-pin.conf').read_text();return ' '.join(k+'='+v for k,v in c.pins(text).items())
            if prop=='--property=EnvironmentFiles':return str(self.conf/'drive-receive-pins.env')+' (ignore_errors=no)' if name=='jcv-podcast-drive-receive.service' else ''
        raise RuntimeError('UNEXPECTED_FIXTURE_SYSTEMCTL')
    def snapshot(self):return c.Native.snapshot(self)
    def lock(self):return {'status':self.lock_status}
    def shared_lock(self):return {'status':self.shared_status},frozenset()
    def authorize(self):return {'fixture':True}  # real anchor path: test_76 (root-written anchor, real wrapper)
    def holders(self):return self.live[:]
    def controllers(self):return self.controllers_live[:]
    def jobs(self):return self.jobs_live[:]
    def now(self):  # fixed Saturday noon plus real elapsed time: gates never wrap midnight
        import datetime,zoneinfo
        return datetime.datetime(2026,11,28,12,0,0,tzinfo=zoneinfo.ZoneInfo('Asia/Taipei'))+datetime.timedelta(seconds=time.time()-self.clock0)
    def sleep(self,seconds):time.sleep(0.01)
    def verify(self,expected):
        results={}
        for lane in c.LANES:
            code="import {verifyLaneGate} from './podcast/tools/run-temporary-vm-lane.mjs';console.log(JSON.stringify(verifyLaneGate({lane:"+json.dumps(lane)+",expectedMode:'production-vm',hostname:'jcv-dev'})))"
            results[lane]=json.loads(super().run([self.node,'--input-type=module','-e',code],expected));assert results[lane]['ok'] is True
            self.events.append({'at':time.time(),'verified':lane})
        if self.fail_receiver:raise RuntimeError('SYNTHETIC_RECEIVER_FAILURE')
        source=self.root/'podcast/tools/run-drive-receive-tick.py'
        spec=importlib.util.spec_from_file_location('fixture_receiver',source);mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod);mod.ROOT=self.root
        original_safe=mod.safe
        def mapped(value):
            p=P(value)
            if not p.is_relative_to(self.home) and p.is_relative_to('/home/chenkuichen'):p=self.home/p.relative_to('/home/chenkuichen')
            return original_safe(p)
        def metadata(req,timeout=5):
            key=req.full_url.split('/computeMetadata/v1/')[-1];assert key in c.IDENTITY;return io.BytesIO(c.IDENTITY[key].encode())
        mod.safe=mapped
        before=self.protected_tree()
        with patch.object(mod.urllib.request,'urlopen',metadata):mod.verify_release(self.root/'deploy/drive-candidate-runtime.production.json',expected)
        assert before==self.protected_tree(),'receiver verify must not write data/lock/state'
        results['receiver']={'status':'VERIFIED_ONLY','fixture_injections':['ROOT','fixed home paths','metadata identity']}
        self.events.append({'at':time.time(),'verified':'receiver'});return results
    def protected_tree(self):return {str(p):c.record(p) for p in (self.root/'podcast').rglob('*') if p.is_file() or p.is_symlink()}



ANCHOR_DIR='/etc/jcv-podcast/jp107-anchor.d'
def sudo_ok():
    return shutil.which('sudo') is not None and subprocess.run(['sudo','-n','true'],capture_output=True).returncode==0
def write_anchor(registry_bytes,seal_sha):
    """JP-107 test trust anchor: root-written file named by the registry digest (needs passwordless sudo)."""
    name=hashlib.sha256(registry_bytes).hexdigest()
    body=json.dumps({'schema':'jp107-trust-anchor/v1','registry_sha256':name,'controller_seal_sha256':seal_sha}).encode()
    subprocess.run(['sudo','-n','install','-d','-o','root','-g','root','-m','0755','/etc/jcv-podcast',ANCHOR_DIR],check=True)
    subprocess.run(['sudo','-n','sh','-c','umask 022; cat > "$1.tmp" && chown root:root "$1.tmp" && chmod 0644 "$1.tmp" && mv "$1.tmp" "$1"','_',ANCHOR_DIR+'/'+name+'.json'],input=body,check=True)
    return ANCHOR_DIR+'/'+name+'.json'
def remove_anchor(path):subprocess.run(['sudo','-n','rm','-f',path],check=False)

class RealLockFixture(Fixture):
    """JP-107: same synthetic host, but the common lock, holder/controller process checks and the trust anchor are
    the real Native ones; each command runs in its own process under its own real deploy-staged.mjs wrapper."""
    session_only=True
    lock=c.Native.lock;shared_lock=c.Native.shared_lock;holders=c.Native.holders;controllers=c.Native.controllers;authorize=c.Native.authorize
    fail_once=False
    def verify(self,expected):
        if self.fail_once:self.fail_once=False;raise RuntimeError('SYNTHETIC_VERIFY_FAILURE_ONCE')  # first verify only; rollback's verify passes
        return Fixture.verify(self,expected)
def tree(d):
    """Read-only identity of everything under d (type, mode, inode, links, size, mtime, content hash)."""
    out={}
    for p in sorted(P(d).rglob('*')):
        st=p.lstat();out[str(p)]=(stat_kind(st),st.st_mode,st.st_ino,st.st_nlink,st.st_size,st.st_mtime_ns,hashlib.sha256(p.read_bytes()).hexdigest() if p.is_file() and not p.is_symlink() else None)
    return out
def stat_kind(st):
    import stat as S
    return 'dir' if S.S_ISDIR(st.st_mode) else 'file' if S.S_ISREG(st.st_mode) else 'link' if S.S_ISLNK(st.st_mode) else 'other'

DRIVER=r"""import contextlib,io,json,os,pickle,sys
sys.dont_write_bytecode=True
sys.path.insert(0,os.getcwd())
import controller as c,test_controller as t
state=sys.argv[1]
with open(state,'rb') as f:b=pickle.load(f)
c.BASE_CONFIG=c.digest(b.root/'.podcast-local.json')
out=io.StringIO()
refuse=getattr(b,'refuse_install_writes',False) and sys.argv[2]=='session'
with (t.writes_refused(b) if refuse else contextlib.nullcontext()),contextlib.redirect_stdout(out):rc=c.main(sys.argv[2:],backend=b)
with open(state+'.tmp','wb') as f:pickle.dump(b,f)
os.replace(state+'.tmp',state)
print(json.dumps({'rc':rc,'result':json.loads(out.getvalue())}))
"""

def controller(b):return c.Controller(b)
def prepared(name):
    b=Fixture(name);obj=controller(b);pre=obj.preflight();obj.backup(pre);return b,controller(b)
def drained(name):
    b,obj=prepared(name);obj.quiesce();obj=controller(b);obj.observe();assert obj.s['status']=='DRAINED';return b,controller(b)
def installed(name):
    b,obj=drained(name);obj.install();return b,controller(b)
def save_receipt(name,b,obj,extra=None):
    RECEIPTS.mkdir(parents=True,exist_ok=True)
    receipt={'scenario':name,'status':'PASS','scope':'real isolated filesystem, atomic writes, advisory locks, Node gate and receiver verification; synthetic systemd, hostname, metadata and host config; no production access','home':str(b.home),'state':obj.public(),'events':b.events,'checks':obj.s.get('checks',{}),'rollback_checks':obj.s.get('rollback_checks',{}),**(extra or {})}
    (RECEIPTS/(name+'.json')).write_bytes(c.raw_json(receipt))

def cli(b,action,*args,expected=0):
    output=io.StringIO()
    with contextlib.redirect_stdout(output):rc=c.main([action,*map(str,args)],backend=b)
    result=json.loads(output.getvalue())
    b.cli_trace.append({'action':action,'exit':rc,'status':result.get('status'),'reason':result.get('reason')})
    assert rc==expected,(action,rc,result)
    return result
def cli_installed(name,setup=None):
    b=Fixture(name)
    if setup:setup(b)
    pre=cli(b,'preflight');receipt=b.home/'preflight.json';receipt.write_bytes(c.raw_json(pre))
    assert cli(b,'backup','--arg',receipt)['status']=='BACKED_UP'
    assert cli(b,'quiesce')['status']=='DRAINING'
    assert cli(b,'observe')['status']=='DRAINED'
    assert cli(b,'install')['status']=='INSTALLED'
    return b

def raw_cli(b,action,*args):
    output=io.StringIO()
    with contextlib.redirect_stdout(output):rc=c.main([action,*map(str,args)],backend=b)
    return rc,json.loads(output.getvalue())
CARD_JOB_LINKS={'r063-copy/baseline-before-r063/node_modules':'node_modules','r064-copy/baseline-gates/data':'podcast/data',
    'r064-copy/baseline-gates/ep50':'podcast/ep50','r064-copy/baseline-gates/ep58':'podcast/ep58','r064-copy/baseline-gates/ep60':'podcast/ep60',
    'r064-copy/baseline-gates/ep62':'podcast/ep62','r064-copy/baseline-gates/node_modules':'node_modules','r064-copy/baseline-gates/vendor':'podcast/vendor'}
def card_job_links(b):
    """Same 8 paths and absolute dir targets as production preflight 2026-11-21 (target mode 0700 for ep62)."""
    base=b.root/'podcast/data/card-jobs/ep62';links={}
    for rel,target in CARD_JOB_LINKS.items():
        t=b.root/target;t.mkdir(parents=True,exist_ok=True)
        if target=='podcast/ep62':t.chmod(0o700);(t/'note.md').write_text('synthetic ep62\n')
        p=base/rel;p.parent.mkdir(parents=True,exist_ok=True);p.symlink_to(t);links[p]=t
    tool=base/'r064-copy/baseline-gates/tools/podcast-recording-preflight.mjs';tool.parent.mkdir(parents=True,exist_ok=True);tool.write_text('// synthetic old copy\n')
    return links

def starts(b):return [e['systemctl'][1:] for e in b.events if e.get('systemctl',[''])[0]=='start']
def verified(b):return [e['verified'] for e in b.events if 'verified' in e]
def cli_drained(name):
    b=Fixture(name);pre=cli(b,'preflight');receipt=b.home/'preflight.json';receipt.write_bytes(c.raw_json(pre))
    cli(b,'backup','--arg',receipt);cli(b,'quiesce');assert cli(b,'observe')['status']=='DRAINED'
    return b
def census(b,obj):
    """What each planned path is right now."""
    now={'base':0,'target':0,'new_present':0,'new_absent':0}
    for name,row in obj.s['planned'].items():
        is_new=name in obj.s['new_files'];here=c.record(name)
        if is_new:now['new_absent' if here=={'kind':'absent'} else 'new_present']+=1
        else:now['base' if here==obj.entry(obj.s['entries'][name]) else 'target' if here==row['record'] else 'other']+=1
    return now
ALL_BASE={'base':27,'target':0,'new_present':0,'new_absent':14}
PROOF={'old_files_equal_base':27,'new_files_absent':14,'pending_files':0}
@contextlib.contextmanager
def writes_refused(b,when=lambda p:True):
    """Real atomic(), but creating the temp file for a program, pin or release path is refused, as on 2026-11-24."""
    real=P.open
    def denied(p,mode='r',*a,**k):
        if mode=='xb' and p.name.endswith('.pending') and not p.is_relative_to(b.backup) and when(p):raise PermissionError(13,'Permission denied',str(p))
        return real(p,mode,*a,**k)
    with patch.object(P,'open',denied):yield
def first_write_fails(name):
    """JP-77: install_started true, the very first temp file refused: nothing in the tree ever changed."""
    b=cli_drained(name);before=b.protected_tree()
    with writes_refused(b):result=cli(b,'install',expected=2)
    obj=controller(b);assert 'Permission denied' in result['reason'] and result['reason'].endswith(".pending'"),result
    assert (obj.s['status'],obj.s['install_started'],census(b,obj))==('INSTALLING',True,ALL_BASE),(obj.s['status'],census(b,obj))
    assert b.protected_tree()==before
    return b,obj
def rollback_fails_too(b):
    with writes_refused(b):assert 'Permission denied' in cli(b,'rollback',expected=2)['reason']
    obj=controller(b);assert (obj.s['status'],census(b,obj))==('ROLLBACK_FAILED',ALL_BASE),(obj.s['status'],census(b,obj))
    return obj

class Scenarios(unittest.TestCase):
    def tearDown(self):
        while MADE:
            d=MADE.pop()
            if not os.environ.get('JP8_KEEP_FIXTURES'):shutil.rmtree(d,ignore_errors=True)
    def refused(self,b,reason,status,started=0):
        """status and resume-unchanged both refuse for this reason; nothing started, phase kept, all timers still held."""
        told=cli(b,'status');self.assertEqual((told['status'],told['resume_unchanged']['allowed']),(status,False));self.assertIn(reason,told['resume_unchanged']['reason'])
        tree=b.protected_tree();self.assertIn(reason,cli(b,'resume-unchanged',expected=2)['reason']);self.assertEqual(b.protected_tree(),tree)
        obj=controller(b);self.assertEqual(obj.s['status'],status);obj.stopped();self.assertEqual(len(starts(b)),started);self.assertNotIn('UNCHANGED',obj.s['status'])
    def allowed(self,b,verify_first=False):
        told=cli(b,'status')['resume_unchanged'];self.assertEqual((told.get('conditions_met'),told.get('proof'),told.get('verify_first')),(True,PROOF,verify_first),told);self.assertIn('NO_REGISTRY_GIVEN',told['reason'])  # JP-107 r4: runnable only with an anchored registry
    def test_01_normal_install(self):
        b,obj=installed('normal');self.assertEqual(obj.s['status'],'INSTALLED');obj.stopped();obj.verify();obj=controller(b);obj.resume();self.assertEqual(obj.s['status'],'DEPLOYED_VERIFIED')
        starts=[i for i,e in enumerate(b.events) if e.get('systemctl',[''])[0]=='start'];receiver=[i for i,e in enumerate(b.events) if e.get('verified')=='receiver'];self.assertLess(receiver[-1],starts[0]);save_receipt('normal',b,obj,{'verify_before_resume':True,'unchanged_runtime_entries':len(obj.package())-len([x for x in obj.s['planned'] if P(x).is_relative_to(b.root)])})
    def test_02_drain_wait(self):
        b,obj=prepared('drain');b.rows['jcv-podcast@postclose.service'].update(ActiveState='active',MainPID='12345');b.live=[12345];b.lock_status='LIVE';obj.quiesce();obj.observe();self.assertEqual(obj.s['status'],'DRAINING');self.assertFalse(obj.s['install_started']);self.assertFalse(any(e.get('systemctl',[''])[0]=='start' for e in b.events))
        b.rows['jcv-podcast@postclose.service'].update(ActiveState='inactive',MainPID='0');b.live=[];b.lock_status='SELF_HELD';obj=controller(b);obj.observe();self.assertEqual(obj.s['status'],'DRAINED')
        fd=(b.root/'podcast/data/drive-receive.lock').open('r+');fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
        with self.assertRaises(BlockingIOError):obj.install()
        fd.close();self.assertFalse(obj.s['install_started']);obj.install();obj.verify();obj.resume();save_receipt('drain',b,obj,{'waited_without_kill':True,'real_flock_contention_blocked_install':True})
    def test_03_unknown_stop(self):
        b,obj=drained('unknown');obj.s['status']='UNRECOGNIZED';obj.save();before=b.protected_tree();events=len(b.events)
        with self.assertRaisesRegex(RuntimeError,'UNKNOWN_STATE_STOP'):controller(b)
        self.assertEqual(before,b.protected_tree());self.assertEqual(events,len(b.events));obj.s['status']='STOPPED';save_receipt('unknown',b,obj,{'actual_persisted_status':c.load(obj.statefile)['status'],'unknown_preserved':True,'no_start':True})
    def test_04_installed_rollback(self):
        b,obj=installed('rollback');after=obj.s['planned'];obj.verify();obj.resume();obj=controller(b);result=obj.rollback();self.assertEqual(result['status'],'ROLLED_BACK')
        for name,row in obj.s['entries'].items():self.assertEqual(c.record(name),obj.entry(row))
        final_start=max(i for i,e in enumerate(b.events) if e.get('systemctl',[''])[0]=='start');final_verify=max(i for i,e in enumerate(b.events) if e.get('verified')=='receiver');self.assertLess(final_verify,final_start)
        save_receipt('rollback',b,obj,{'restored_entries_exact':len(obj.s['entries']),'restored_receiver_before_timer_start':True,'changed_paths':list(after)})
    def test_05_rollback_verify_failure_holds(self):
        b,obj=installed('rollback-fail');b.fail_receiver=True
        with self.assertRaisesRegex(RuntimeError,'SYNTHETIC_RECEIVER_FAILURE'):obj.rollback()
        obj.stopped();self.assertFalse(any(e.get('systemctl',[''])[0]=='start' for e in b.events));self.assertEqual(c.digest(b.root/'deploy/vm-runtime-manifest.json'),c.BASE_MANIFEST)
        save_receipt('rollback-verify-failure',b,obj,{'timers_held_after_restoration':True})
    def test_06_external_drift_holds(self):
        b,obj=installed('drift');config=b.root/'.podcast-local.json';config.write_bytes(config.read_bytes()+b' ')
        with self.assertRaisesRegex(RuntimeError,'EXTERNAL_DRIFT'):obj.rollback()
        obj.stopped();self.assertTrue(config.read_bytes().endswith(b' '));save_receipt('external-drift',b,obj,{'drift_preserved':True})
    def test_07_dead_lock_stops(self):
        b,obj=prepared('dead-lock');b.lock_status='DEAD_OR_REUSED';obj.quiesce()
        with self.assertRaisesRegex(RuntimeError,'UNKNOWN_OR_DEAD_LOCK_STOP'):obj.observe()
        self.assertFalse(obj.s['install_started']);obj.stopped();save_receipt('dead-lock',b,obj)

    def test_08_timeout_without_source_write(self):
        b,obj=prepared('timeout');b.live=[12345];obj.quiesce();obj.s['drain_started']=time.time()-1801;obj.save();obj.observe();self.assertEqual(obj.s['status'],'STOPPED');self.assertFalse(obj.s['install_started']);self.assertTrue(all(b.rows[n]['ActiveState']=='active' for n in obj.s['active_timers']));obj.cas();save_receipt('drain-timeout',b,obj,{'source_untouched_original_timers_resumed':True})
    def test_09_next_drift_stops_resumed_timers(self):
        b,obj=installed('next-drift');obj.verify();obj.s['before']['units']['jcv-podcast-postclose.timer']['NextElapseUSecRealtime']='Fri 2026-11-13 20:00:00 CST';obj.save()
        with self.assertRaisesRegex(RuntimeError,'CALENDAR_NEXT_CHANGED'):obj.resume()
        obj.stopped();self.assertEqual(obj.s['status'],'STOPPED');save_receipt('next-drift',b,obj,{'resumed_timers_stopped_again':True})

    def test_10_native_snapshot_timer_without_pids(self):
        b,obj=prepared('native-shape');snap=b.snapshot();timers=[v for n,v in snap.items() if n.endswith('.timer')];self.assertTrue(timers);self.assertTrue(all('MainPID' not in v and 'ControlPID' not in v for v in timers));self.assertEqual(obj.s['status'],'BACKED_UP')
        b.rows['jcv-podcast@postclose.service'].pop('MainPID')
        with self.assertRaisesRegex(RuntimeError,'PID_UNKNOWN'):b.snapshot()
        b.rows['jcv-podcast@postclose.service']['MainPID']='0';save_receipt('native-snapshot-shape',b,obj,{'real_Native_snapshot_used':True,'timer_pids_absent':True,'service_pid_missing_rejected':True})

    def test_11_cli_normal_install_and_rollback(self):
        b=cli_installed('cli-normal');self.assertEqual(cli(b,'verify')['status'],'VERIFIED');self.assertEqual(cli(b,'resume')['status'],'DEPLOYED_VERIFIED')
        self.assertEqual(cli(b,'rollback')['status'],'ROLLED_BACK')
        save_receipt('cli-normal',b,controller(b),{'actual_cli':True,'cli_trace':b.cli_trace})
    def test_12_cli_error_then_busy_rollback_continues(self):
        b=cli_installed('cli-error-drain');self.assertEqual(cli(b,'verify')['status'],'VERIFIED')
        def natural_trigger():
            b.rows['jcv-podcast@postclose.service'].update(ActiveState='active',MainPID='12345')
            b.rows['jcv-podcast-postclose.timer']['NextElapseUSecRealtime']='n/a'
            b.live=[12345];b.lock_status='LIVE'
        b.on_timer_start=natural_trigger
        result=cli(b,'resume',expected=2);self.assertIn('TIMER_NEXT_MISSING',result['reason'])
        b.on_timer_start=None;obj=controller(b);obj.stopped()
        self.assertEqual(b.rows['jcv-podcast@postclose.service']['ActiveState'],'active')
        self.assertEqual(cli(b,'rollback')['status'],'ROLLBACK_DRAINING')
        self.assertEqual(cli(b,'observe')['status'],'ROLLBACK_DRAINING')
        b.rows['jcv-podcast@postclose.service'].update(ActiveState='inactive',MainPID='0');b.live=[];b.lock_status='SELF_HELD'
        self.assertEqual(cli(b,'observe')['status'],'ROLLBACK_READY')
        self.assertEqual(cli(b,'restore')['status'],'ROLLED_BACK')
        obj=controller(b);self.assertEqual(obj.s['error_history'][0]['action'],'resume')
        self.assertIn('TIMER_NEXT_MISSING',obj.s['error_history'][0]['reason'])
        save_receipt('cli-error-drain',b,obj,{'actual_cli':True,'original_error_preserved':True,'cli_trace':b.cli_trace})
    def test_13_cli_error_does_not_allow_install_verify_resume_retry(self):
        b=cli_installed('cli-no-retry');b.fail_receiver=True;self.assertEqual(cli(b,'verify',expected=2)['reason'],'SYNTHETIC_RECEIVER_FAILURE');b.fail_receiver=False
        for action in ['install','verify','resume']:
            self.assertEqual(cli(b,action,expected=2)['reason'],'ERROR_REQUIRES_REVIEW_NO_RETRY')
        self.assertEqual(cli(b,'status')['status'],'INSTALLED');obj=controller(b);obj.stopped()
        self.assertEqual(obj.s['error_history'][0]['reason'],'SYNTHETIC_RECEIVER_FAILURE')
        self.assertEqual(cli(b,'rollback')['status'],'ROLLED_BACK')
        save_receipt('cli-no-retry',b,controller(b),{'actual_cli':True,'retry_fence_preserved':True,'cli_trace':b.cli_trace})
    def test_14_cli_unknown_state_preserved(self):
        b,obj=prepared('cli-unknown');obj.s['status']='UNRECOGNIZED';obj.save();raw=obj.statefile.read_bytes();before=b.snapshot()
        self.assertEqual(cli(b,'observe',expected=2)['reason'],'UNKNOWN_STATE_STOP')
        self.assertEqual(obj.statefile.read_bytes(),raw);self.assertEqual(b.snapshot(),before)
        save_receipt('cli-unknown',b,obj,{'actual_cli':True,'unknown_state_bytes_preserved':True,'timer_state_preserved':True,'cli_trace':b.cli_trace})


    def test_15_unreadable_protected_blocks_before_quiesce(self):
        b=Fixture('unreadable');path=b.root/'podcast/data/notion-transcript-sync/ep70-20261107-corrected-append/notion-append-prefix.json'
        path.parent.mkdir(parents=True);path.write_text('synthetic protected bytes');path.chmod(0)
        try:
            result=cli(b,'preflight',expected=2)
            self.assertEqual(result['status'],'PREFLIGHT_BLOCKED')
            row=next(x for x in result['blocked_paths'] if x['path']==str(path))
            self.assertEqual((row['uid'],row['gid'],row['mode']),(os.getuid(),os.getgid(),'0o0'))
            self.assertFalse(row['access_r_ok']);self.assertFalse(row['read_1_byte'])
            self.assertFalse(b.backup.exists());self.assertFalse(any(e.get('systemctl',[''])[0] in ('start','stop') for e in b.events))
            RECEIPTS.mkdir(parents=True,exist_ok=True);(RECEIPTS/'unreadable-preflight.json').write_bytes(c.raw_json({'result':result,'no_backup':not b.backup.exists(),'timer_events':b.events}))
        finally:path.chmod(0o600)

    def test_16_cli_install_failure_resume_only_original_active(self):
        b=Fixture('unchanged');inactive='jcv-podcast-biaotai-preview.timer';b.rows[inactive].update(ActiveState='inactive',NextElapseUSecRealtime='n/a')
        pre=cli(b,'preflight');receipt=b.home/'preflight.json';receipt.write_bytes(c.raw_json(pre));cli(b,'backup','--arg',receipt);cli(b,'quiesce');cli(b,'observe')
        before=b.protected_tree()
        with (b.root/'podcast/data/drive-receive.lock').open('r+') as held:
            fcntl.flock(held,fcntl.LOCK_EX|fcntl.LOCK_NB)
            cli(b,'install',expected=2)
        obj=controller(b);self.assertIs(obj.s['install_started'],False)
        status=cli(b,'status');self.assertTrue(status['resume_unchanged']['conditions_met']);self.assertIn('NO_REGISTRY_GIVEN',status['resume_unchanged']['reason'])
        self.assertEqual(cli(b,'resume-unchanged')['status'],'RESUMED_UNCHANGED')
        obj=controller(b);self.assertEqual(before,b.protected_tree());self.assertEqual(obj.s['error_history'][0]['action'],'install')
        starts=[e['systemctl'][1:] for e in b.events if e.get('systemctl',[''])[0]=='start']
        self.assertEqual(starts,[obj.s['active_timers']]);self.assertNotIn(inactive,starts[0]);self.assertEqual(b.rows[inactive]['ActiveState'],'inactive')
        self.assertEqual(cli(b,'install',expected=2)['reason'],'ERROR_REQUIRES_REVIEW_NO_RETRY')
        save_receipt('resume-unchanged',b,obj,{'cli_trace':b.cli_trace,'before_unchanged':True,'original_active_only':True,'status_command':status['resume_unchanged'].get('command') or status['resume_unchanged']['reason']})

    def test_17_started_install_refuses_resume_unchanged(self):
        b=cli_installed('unchanged-started');obj=controller(b);self.assertIs(obj.s['install_started'],True)
        self.assertFalse(cli(b,'status')['resume_unchanged']['allowed']);result=cli(b,'resume-unchanged',expected=2)
        self.assertIn('UNCHANGED_',result['reason']);obj=controller(b);obj.stopped()
        self.assertFalse(any(e.get('systemctl',[''])[0]=='start' for e in b.events))
        save_receipt('resume-unchanged-started-refused',b,obj,{'cli_trace':b.cli_trace})

    def test_18_unchanged_drift_refuses_status_and_resume(self):
        b,obj=drained('unchanged-drift')
        with (b.root/'podcast/data/drive-receive.lock').open('r+') as held:
            fcntl.flock(held,fcntl.LOCK_EX|fcntl.LOCK_NB);cli(b,'install',expected=2)
        (b.root/'podcast/ep72/original.md').write_text('external changed protected bytes')
        status=cli(b,'status');self.assertFalse(status['resume_unchanged']['allowed']);self.assertIn('PROTECTED_DRIFT',status['resume_unchanged']['reason'])
        self.assertIn('PROTECTED_DRIFT',cli(b,'resume-unchanged',expected=2)['reason']);controller(b).stopped()
        self.assertFalse(any(e.get('systemctl',[''])[0]=='start' for e in b.events))

    def test_19_real_open_checked_when_access_returns_true(self):
        b=Fixture('open-denied');path=b.root/'podcast/ep72/original.md';original=P.open
        def denied(p,*args,**kwargs):
            if p==path:raise PermissionError(13,'synthetic ACL read denial',str(p))
            return original(p,*args,**kwargs)
        with patch.object(c.os,'access',return_value=True),patch.object(P,'open',denied):result=cli(b,'preflight',expected=2)
        row=next(x for x in result['blocked_paths'] if x['path']==str(path));self.assertTrue(row['access_r_ok']);self.assertFalse(row['read_1_byte'])
        self.assertFalse(b.backup.exists())

    def test_20_closure_external_read_blocks_preflight(self):
        b=Fixture('closure-denied');path=b.root/'podcast/產業地圖/assets/industry-data.generated.js';path.chmod(0)
        try:
            result=cli(b,'preflight',expected=2);self.assertEqual(result['status'],'PREFLIGHT_BLOCKED');self.assertIn(str(path),[x['path'] for x in result['blocked_paths']]);self.assertFalse(b.backup.exists())
        finally:path.chmod(0o600)

    def test_21_preflight_inventory_includes_generated_restore_reads(self):
        b=Fixture('inventory');pre=cli(b,'preflight');paths={x['path'] for x in pre['read_inventory']['read_paths']}
        self.assertIn(str(b.root/'podcast/ep72/original.md'),paths);self.assertIn(str(b.root/'podcast/產業地圖/assets/industry-data.generated.js'),paths)
        self.assertIn(str(b.backup/'restore.tar.gz'),pre['generated_read_paths']);self.assertTrue(all(x['readable'] for x in pre['read_inventory']['read_paths']))


    def test_22_unreadable_directory_has_metadata(self):
        b=Fixture('directory-denied');path=b.root/'podcast/data/denied';path.mkdir();(path/'hidden.json').write_text('synthetic');path.chmod(0)
        try:
            result=cli(b,'preflight',expected=2);self.assertEqual(result['status'],'PREFLIGHT_BLOCKED')
            row=next(x for x in result['blocked_paths'] if x['path']==str(path));self.assertEqual((row['uid'],row['gid'],row['mode']),(os.getuid(),os.getgid(),'0o0'))
            self.assertFalse(b.backup.exists());self.assertFalse(any(e.get('systemctl',[''])[0]=='stop' for e in b.events))
        finally:path.chmod(0o700)

    def test_23_unchanged_resume_readback_failure_cannot_retry(self):
        b,obj=drained('unchanged-resume-failure')
        with (b.root/'podcast/data/drive-receive.lock').open('r+') as held:
            fcntl.flock(held,fcntl.LOCK_EX|fcntl.LOCK_NB);cli(b,'install',expected=2)
        def no_next():b.rows['jcv-podcast-release.timer']['NextElapseUSecRealtime']='n/a'
        b.on_timer_start=no_next;self.assertIn('TIMER_NEXT_MISSING',cli(b,'resume-unchanged',expected=2)['reason'])
        obj=controller(b);obj.stopped();self.assertEqual(obj.s['status'],'STOPPED');self.assertTrue(obj.s['resume_unchanged_started'])
        count=len([e for e in b.events if e.get('systemctl',[''])[0]=='start']);b.on_timer_start=None
        self.assertFalse(cli(b,'status')['resume_unchanged']['allowed']);self.assertEqual(cli(b,'resume-unchanged',expected=2)['reason'],'UNCHANGED_RESUME_ONCE_ONLY')
        self.assertEqual(count,len([e for e in b.events if e.get('systemctl',[''])[0]=='start']))
        save_receipt('resume-unchanged-no-retry',b,controller(b),{'cli_trace':b.cli_trace,'one_start_only':count==1})


    def test_24_readable_but_unwritable_advisory_blocks_preflight(self):
        for index,rel in enumerate(['podcast/.tmp/post-close/producer.lock','podcast/data/drive-receive.lock']):
            with self.subTest(lock=rel):
                b=Fixture('read-only-lock-'+str(index));path=b.root/rel;path.chmod(0o400)
                try:
                    self.assertTrue(os.access(path,os.R_OK))
                    with path.open('rb') as readable:self.assertEqual(readable.read(1),b'')
                    with self.assertRaises(PermissionError):path.open('r+')
                    result=cli(b,'preflight',expected=2);self.assertEqual(result['status'],'PREFLIGHT_BLOCKED')
                    row=next(x for x in result['blocked_paths'] if x['path']==str(path))
                    self.assertTrue(row['access_r_ok']);self.assertTrue(row['read_1_byte']);self.assertEqual(row['required_open'],'r+');self.assertFalse(row['required_open_ok'])
                    self.assertEqual((row['uid'],row['gid'],row['mode']),(os.getuid(),os.getgid(),'0o400'))
                    self.assertFalse(b.backup.exists());self.assertFalse(any(e.get('systemctl',[''])[0] in ('stop','start') for e in b.events))
                    RECEIPTS.mkdir(parents=True,exist_ok=True);(RECEIPTS/('read-only-advisory-'+str(index)+'.json')).write_bytes(c.raw_json({'status':'PASS','result':result,'no_backup':not b.backup.exists(),'no_quiesce':True}))
                finally:path.chmod(0o600)

    # JP-59: sealed new files (TARGET manifest minus BASE manifest) are created, never overwritten.
    def test_25_existing_or_symlinked_new_file_blocks_preflight(self):
        for kind in ('file','symlink'):
            with self.subTest(kind=kind):
                b=Fixture('new-file-exists-'+kind);path=b.root/c.NEW_FILES[4]
                if kind=='file':path.write_text('pre-existing operator bytes\n')
                else:path.symlink_to(b.root/'README.md')
                result=cli(b,'preflight',expected=2);self.assertEqual(result['status'],'PREFLIGHT_BLOCKED')
                row=next(x for x in result['blocked_paths'] if x['path']==str(path))
                self.assertEqual(row['required'],'create');self.assertFalse(row['absent']);self.assertEqual(row['error'],'NEW_FILE_ALREADY_EXISTS')
                self.assertEqual([x['path'] for x in result['blocked_paths']],[str(path)])
                if kind=='file':self.assertEqual(path.read_text(),'pre-existing operator bytes\n')
                else:self.assertTrue(path.is_symlink())
                self.assertFalse(b.backup.exists());self.assertFalse(any(e.get('systemctl',[''])[0] in ('stop','start') for e in b.events))
                RECEIPTS.mkdir(parents=True,exist_ok=True);(RECEIPTS/('new-file-exists-'+kind+'.json')).write_bytes(c.raw_json({'status':'PASS','result':result,'no_backup':True,'no_quiesce':True}))
    def test_26_new_file_write_mismatch_stops_and_rollback_keeps_it(self):
        b,obj=drained('new-file-mismatch');target=str(b.root/c.NEW_FILES[3]);real=c.atomic
        def tampered(path,raw,mode=0o600):return real(path,raw+b'# tampered\n' if str(path)==target else raw,mode)
        with patch.object(c,'atomic',tampered):
            with self.assertRaisesRegex(RuntimeError,'NEW_FILE_WRITE_MISMATCH '+target):obj.install()
        self.assertTrue(obj.s['install_started']);self.assertNotEqual(obj.s['status'],'INSTALLED')
        obj=controller(b)
        with self.assertRaisesRegex(RuntimeError,'NEW_FILE_CHANGED_KEPT '+target):obj.rollback()
        self.assertTrue(P(target).read_bytes().endswith(b'# tampered\n'));obj.stopped()
        self.assertFalse(any(e.get('systemctl',[''])[0]=='start' for e in b.events))
        save_receipt('new-file-write-mismatch',b,obj,{'install_stopped_named':target,'rollback_kept_changed_file':True})
    def test_27_rollback_keeps_new_file_changed_after_install(self):
        b=cli_installed('new-file-rollback-keep');self.assertEqual(cli(b,'verify')['status'],'VERIFIED');self.assertEqual(cli(b,'resume')['status'],'DEPLOYED_VERIFIED')
        path=b.root/c.NEW_FILES[0];path.write_bytes(path.read_bytes()+b'\n')
        result=cli(b,'rollback',expected=2);self.assertEqual(result['reason'],'NEW_FILE_CHANGED_KEPT '+str(path))
        self.assertTrue(path.read_bytes().endswith(b'\n\n'));obj=controller(b);self.assertEqual(obj.s['status'],'ROLLBACK_FAILED')
        save_receipt('new-file-rollback-keep',b,obj,{'cli_trace':b.cli_trace,'changed_new_file_kept':str(path)})
    def test_28_new_files_created_with_package_mode_and_removed_by_rollback(self):
        b,obj=installed('new-files');package=obj.package();manifest={r['path']:r['sha256'] for r in c.load(b.root/'deploy/vm-runtime-manifest.json')['files']}
        for rel in c.NEW_FILES:
            p=b.root/rel;self.assertTrue(p.is_file() and not p.is_symlink())
            self.assertEqual(c.digest(p),manifest[rel]);self.assertEqual(p.stat().st_mode&0o7777,package[rel][1]&0o7777)
        self.assertEqual([x for x in b.units.rglob('*transcript-drive*')],[])
        for name in ('jcv-podcast-transcript-drive.service','jcv-podcast-transcript-drive.timer'):
            for where in (b.units,b.units/'timers.target.wants',b.units/'default.target.wants'):
                self.assertEqual(obj.s['entries'][str(where/name)],{'kind':'absent'})
        obj.verify();obj.resume();self.assertEqual(obj.s['status'],'DEPLOYED_VERIFIED')
        self.assertFalse(any('transcript-drive' in ' '.join(e.get('systemctl',[])) for e in b.events))
        obj=controller(b);self.assertEqual(obj.rollback()['status'],'ROLLED_BACK')
        for rel in c.NEW_FILES:self.assertFalse((b.root/rel).exists() or (b.root/rel).is_symlink())
        save_receipt('new-files-create-and-remove',b,obj,{'new_files':list(c.NEW_FILES),'units_not_installed':True,'removed_on_rollback':True})

    # JP-70: production preflight 2026-11-21 PREFLIGHT_BLOCKED on exactly these 8 protected symlinks
    # (READ_REQUIRES_REGULAR_FILE); dev checkout has the same 8 links pointing back into the repo.
    def test_29_card_jobs_dir_symlinks_replay_ready_and_kept(self):
        b=Fixture('card-jobs-replay');links=card_job_links(b)
        rc,result=raw_cli(b,'preflight');blocked=[(x['path'],x.get('error')) for x in result.get('blocked_paths',[])]
        self.assertEqual((rc,result['status'],blocked),(0,'PREFLIGHT_READY',[]))
        rows={x['path']:x for x in result['read_inventory']['read_paths']}
        for path,target in links.items():
            row=rows[str(path)];self.assertEqual((row['kind'],row['follow'],row['readable'],row['target']),('symlink',False,True,str(target)))
            self.assertNotIn('read_1_byte',row);self.assertEqual(result['protected'][str(path)]['kind'],'link')
        # The data -> podcast/data loop is not walked: nothing below any link is in the inventory.
        self.assertFalse([k for k in rows if any(k.startswith(str(x)+'/') for x in links)])
        before={str(x):c.record(x) for x in links}
        receipt=b.home/'preflight.json';receipt.write_bytes(c.raw_json(result))
        for action,status in [('backup','BACKED_UP'),('quiesce','DRAINING'),('observe','DRAINED'),('install','INSTALLED'),('verify','VERIFIED'),('resume','DEPLOYED_VERIFIED')]:
            self.assertEqual(cli(b,action,*(['--arg',receipt] if action=='backup' else []))['status'],status)
        self.assertEqual({str(x):c.record(x) for x in links},before)
        self.assertEqual(cli(b,'rollback')['status'],'ROLLED_BACK');self.assertEqual({str(x):c.record(x) for x in links},before)
        obj=controller(b);self.assertFalse([k for k in obj.s['entries'] if '/podcast/data/card-jobs/' in k])
        save_receipt('card-jobs-symlink-replay',b,obj,{'cli_trace':b.cli_trace,'symlink_rows':[rows[str(x)] for x in links],'links_unchanged_after_install_and_rollback':True})

    def test_30_symlink_loops_are_recorded_not_walked(self):
        b=Fixture('symlink-loops');d=b.root/'podcast/data/loop';d.mkdir(parents=True)
        (d/'data').symlink_to(b.root/'podcast/data');(d/'self').symlink_to('self');(d/'a').symlink_to('b');(d/'b').symlink_to('a')
        rc,result=raw_cli(b,'preflight');self.assertEqual((rc,result['status'],result.get('blocked_paths')),(0,'PREFLIGHT_READY',None))
        rows=[x for x in result['read_inventory']['read_paths'] if x['path'].startswith(str(d)+'/')]
        self.assertEqual(sorted(x['path'] for x in rows),sorted(str(d/n) for n in ('a','b','data','self')))
        self.assertTrue(all(x['kind']=='symlink' and x['readable'] for x in rows))
        self.assertEqual(result['protected'][str(d/'self')],{**result['protected'][str(d/'self')],'kind':'link','target':'self'})

    def test_31_dangling_symlink_is_recorded_not_blocked(self):
        b=Fixture('symlink-dangling');link=b.root/'podcast/data/dangling.json';link.symlink_to(b.root/'podcast/data/missing-target.json')
        rc,result=raw_cli(b,'preflight');self.assertEqual((rc,result['status']),(0,'PREFLIGHT_READY'))
        row=next(x for x in result['read_inventory']['read_paths'] if x['path']==str(link))
        self.assertEqual((row['kind'],row['readable'],row['target']),('symlink',True,str(b.root/'podcast/data/missing-target.json')))
        self.assertEqual(result['protected'][str(link)]['kind'],'link')

    def test_32_unreadable_regular_file_still_blocks_with_links_present(self):
        b=Fixture('symlink-plus-unreadable');links=card_job_links(b)
        secret=b.root/'podcast/data/secret.json';secret.write_text('synthetic');secret.chmod(0)
        via=b.root/'podcast/data/via-link.json';via.symlink_to(secret)
        try:
            rc,result=raw_cli(b,'preflight')
            self.assertEqual((rc,result['status']),(2,'PREFLIGHT_BLOCKED'))
            # Only the real unreadable regular file blocks; the link to it is metadata, the 8 dir links pass.
            self.assertEqual([x['path'] for x in result['blocked_paths']],[str(secret)])
            row=result['blocked_paths'][0];self.assertFalse(row['access_r_ok']);self.assertFalse(row['read_1_byte'])
            self.assertFalse(b.backup.exists());self.assertFalse(any(e.get('systemctl',[''])[0] in ('start','stop') for e in b.events))
        finally:secret.chmod(0o600)

    def test_33_protected_link_read_by_closure_is_followed(self):
        b=Fixture('symlink-closure-read');path=b.root/'podcast/產業地圖/assets/industry-data.generated.js'
        target=b.root/'outside-target.js';target.write_bytes(path.read_bytes());target.chmod(0);path.unlink();path.symlink_to(target)
        real=c.Controller.protected_paths
        try:
            with patch.object(c.Controller,'protected_paths',lambda self:real(self)|{path}):rc,result=raw_cli(b,'preflight')
            self.assertEqual((rc,result['status']),(2,'PREFLIGHT_BLOCKED'))
            row=next(x for x in result['blocked_paths'] if x['path']==str(path))
            self.assertEqual((row['kind'],row['followed']['readable']),('symlink',False));self.assertFalse(b.backup.exists())
        finally:target.chmod(0o600)

    # JP-75: production 2026-11-24 install and rollback both died on podcast/tools/lib/drive-session/ (root:root 755,
    # files inside readable) after PREFLIGHT_READY. chmod 555 stands in for the foreign owner; no root needed.
    def blocked_before_anything(self,b,rc,result,before):
        self.assertEqual((rc,result['status']),(2,'PREFLIGHT_BLOCKED'));self.assertFalse(b.backup.exists())
        self.assertFalse(any(e.get('systemctl',[''])[0] in ('start','stop') for e in b.events));self.assertEqual(b.protected_tree(),before);self.no_temp(b)
    def no_temp(self,b):self.assertEqual([str(x) for x in b.home.rglob('*') if x.name.endswith(('.probe','.pending'))],[])
    def test_34_unwritable_dir_with_readable_files_blocks_preflight(self):
        b=Fixture('dir-unwritable');d=b.root/'podcast/tools/lib/drive-session';f=d/'card-materials.mjs';before=b.protected_tree();d.chmod(0o555)
        try:
            self.assertTrue(c.readable(f)['readable']);self.assertNotEqual(f.read_bytes(),controller(b).package()['podcast/tools/lib/drive-session/card-materials.mjs'][0])
            rc,result=raw_cli(b,'preflight');self.blocked_before_anything(b,rc,result,before)
            self.assertEqual([x['path'] for x in result['blocked_paths']],[str(d)]);row=result['blocked_paths'][0]
            me=c.owner_text(os.getuid(),os.getgid())
            self.assertEqual((row['required'],row['owner'],row['uid'],row['gid'],row['mode']),('dir_write',me,os.getuid(),os.getgid(),'0o555'))
            self.assertEqual(row['error'],'DIR_NOT_WRITABLE '+me+' 0o555 Permission denied');self.assertFalse(row['access_w_ok']);self.assertFalse(row['probe_create_remove'])
            # The owner is already right here, so chown would not help: the advice must be the mode, same single directory.
            self.assertEqual(row['fix'],['chmod u+rwx '+str(d)]);self.assertIn('card-materials.mjs',row['files']);self.assertEqual(row['phases'],['install','rollback'])
            self.assertEqual(d.stat().st_mode&0o7777,0o555)
            RECEIPTS.mkdir(parents=True,exist_ok=True);(RECEIPTS/'dir-unwritable-preflight.json').write_bytes(c.raw_json({'status':'PASS','blocked_paths':result['blocked_paths'],'no_backup':True,'no_quiesce':True}))
        finally:d.chmod(0o755)
        self.assertEqual(cli(b,'preflight')['status'],'PREFLIGHT_READY')

    def test_35_all_writable_is_ready_and_checks_exactly_what_install_and_rollback_write(self):
        b=Fixture('dir-writable');before=b.protected_tree();pre=cli(b,'preflight');self.assertEqual(pre['status'],'PREFLIGHT_READY')
        rows=pre['read_inventory']['write_dirs'];self.assertTrue(rows and all(x['writable'] and x['access_w_ok'] and x['probe_create_remove'] and 'error' not in x for x in rows))
        self.assertEqual(pre['read_inventory']['blocked_paths'],[]);self.assertEqual(b.protected_tree(),before);self.no_temp(b)
        receipt=b.home/'preflight.json';receipt.write_bytes(c.raw_json(pre))  # backup re-runs preflight and needs an identical result
        touched={'install':set(),'rollback':set()};phase=['install'];real,unlink=c.atomic,os.unlink
        def spy(path,raw,mode=0o600):touched[phase[0]].add(str(path));return real(path,raw,mode)
        def spy_unlink(path,*a,**k):touched[phase[0]].add(str(path));return unlink(path,*a,**k)
        for action,status in [('backup','BACKED_UP'),('quiesce','DRAINING'),('observe','DRAINED')]:self.assertEqual(cli(b,action,*(['--arg',receipt] if action=='backup' else []))['status'],status)
        with patch.object(c,'atomic',spy),patch.object(c.os,'unlink',spy_unlink):
            self.assertEqual(cli(b,'install')['status'],'INSTALLED');phase[0]='rollback';self.assertEqual(cli(b,'rollback')['status'],'ROLLED_BACK')
        state=str(b.backup/'state.json');checked={(str(P(x['path'])/n) if not n.startswith('/') else n) for x in rows for n in x['files']}
        for name in touched:
            self.assertEqual(touched[name],checked)  # nothing written outside, nothing checked needlessly
            self.assertTrue(all(name in x['phases'] for x in rows))
        obj=controller(b);self.assertEqual(checked,set(obj.s['planned'])|{state});self.no_temp(b)
        save_receipt('dir-writable',b,obj,{'cli_trace':b.cli_trace,'checked_dirs':[x['path'] for x in rows],'checked_files':len(checked),'install_writes_equal_checked':True,'rollback_writes_equal_checked':True})

    def test_36_unwritable_rollback_dirs_block_preflight(self):
        b=Fixture('dir-rollback');b.backup.parent.mkdir(parents=True,exist_ok=True);before=b.protected_tree()
        (b.backup.parent/(c.ATTEMPT+'.command.lock')).touch()
        # what rollback needs: put back pins and release.json, remove a new file, save state.json
        for d in (b.units/'jcv-podcast@.service.d',b.conf,b.root/'podcast/tools/lib/drive-session',b.root/'deploy/systemd-user-formal',b.backup.parent):
            with self.subTest(dir=str(d.relative_to(b.home))):
                mode=d.stat().st_mode&0o7777;d.chmod(0o555)
                try:
                    rc,result=raw_cli(b,'preflight');self.blocked_before_anything(b,rc,result,before)
                    row=next(x for x in result['blocked_paths'] if x['path']==str(d));self.assertEqual(row['required'],'dir_write');self.assertIn('rollback',row['phases']);self.assertIn('DIR_NOT_WRITABLE',row['error']);self.assertEqual(row['fix'],['chmod u+rwx '+str(d)])
                finally:d.chmod(mode)
        # refused even earlier, before the command lock exists: still PREFLIGHT_BLOCKED with the directory named
        (b.backup.parent/(c.ATTEMPT+'.command.lock')).unlink()
        # JP-105: that shape has no deploy-backups at all, so the kept prior attempt waits outside meanwhile
        aside=b.home/'prior-aside';aside.mkdir()
        for name in c.PRIOR_ATTEMPTS:
            for x in (name,name+'.command.lock'):(b.backup.parent/x).rename(aside/x)
        for d in (b.backup.parent,b.backup.parent.parent):
            with self.subTest(early=str(d.relative_to(b.home))):
                if d!=b.backup.parent:b.backup.parent.rmdir()
                d.chmod(0o555)
                try:
                    rc,result=raw_cli(b,'preflight');self.blocked_before_anything(b,rc,result,before)
                    row=next(x for x in result['blocked_paths'] if x.get('required')=='dir_write');self.assertEqual(row['path'],str(d));self.assertIn('rollback',row['phases']);self.assertEqual(row['fix'],['chmod u+rwx '+str(d)])
                finally:d.chmod(0o755)
        # root:root 700 shape: the parent cannot be entered at all, the diagnosis itself must not raise
        d=b.backup.parent.parent
        for mode in (0o000,0o600):
            with self.subTest(no_enter=oct(mode)):
                d.chmod(mode)
                try:rc,result=raw_cli(b,'preflight')
                finally:d.chmod(0o755)
                self.blocked_before_anything(b,rc,result,before)
                row=next(x for x in result['blocked_paths'] if x.get('required')=='dir_write');self.assertEqual((row['path'],row['mode'],row['fix']),(str(d),oct(mode),['chmod u+rwx '+str(d)]))
        with patch.object(c,'writable_dir',side_effect=OSError(5,'diagnosis failed')),patch.object(P,'mkdir',side_effect=PermissionError(13,'Permission denied',str(b.backup.parent))):rc,result=raw_cli(b,'preflight')
        self.assertEqual((rc,result['status']),(2,'PREFLIGHT_BLOCKED'));self.assertIn('Permission denied',result['reason'])
        b.backup.parent.mkdir(parents=True,exist_ok=True)
        for x in aside.iterdir():x.rename(b.backup.parent/x.name)
        self.assertEqual(cli(b,'preflight')['status'],'PREFLIGHT_READY')

    def test_37_real_create_decides_and_failed_probe_leaves_nothing(self):
        b=Fixture('dir-probe');d=b.root/'podcast/tools/lib/drive-session';names=sorted(x.name for x in d.iterdir())
        d.chmod(0o555)
        try:
            with patch.object(c.os,'access',return_value=True):row=c.writable_dir(d,['install'],[])
            self.assertEqual((row['access_w_ok'],row['probe_create_remove'],row['writable']),(True,False,False));self.assertIn('Permission denied',row['error'])
        finally:d.chmod(0o755)
        for name in ('write','fsync'):  # disk full after the probe was created
            with patch.object(c.os,name,side_effect=OSError(28,'No space left on device')):row=c.writable_dir(d,['install'],[])
            self.assertFalse(row['writable']);self.assertIn('No space left on device',row['error']);self.assertEqual(row['fix'],[]);self.assertNotIn('leftover_probe',row)
            self.assertEqual(sorted(x.name for x in d.iterdir()),names)
        # reason is the real errno and only a permission errno earns a fix: a foreign-owned dir on a full or read-only disk gets none
        st=d.stat();foreign=os.stat_result((st.st_mode,st.st_ino,st.st_dev,st.st_nlink,0,0,*st[6:]));real=P.stat
        for code,text in ((28,'No space left on device'),(30,'Read-only file system'),(13,'Permission denied')):
            with patch.object(P,'stat',lambda q,*a,**k:foreign if q==d else real(q,*a,**k)),patch.object(c.os,'access',return_value=code==28),patch.object(c.os,'open',side_effect=OSError(code,text)):row=c.writable_dir(d,['install'],[])
            self.assertEqual((row['writable'],row['owner'],row['error'].split(' ',3)[3]),(False,'root:root',text))
            self.assertEqual(row['fix'],['sudo chown '+c.owner_text(os.geteuid(),os.getegid())+' '+str(d)] if code==13 else [])
        with patch.object(c.os,'unlink',side_effect=PermissionError(1,'Operation not permitted')):row=c.writable_dir(d,['install'],[])
        self.assertFalse(row['writable']);left=P(row['leftover_probe']);self.assertTrue(left.exists());left.unlink()
        self.assertTrue(c.writable_dir(d,['install'],[])['writable']);self.assertEqual(sorted(x.name for x in d.iterdir()),names)
        link=b.root/'podcast/link-dir';link.symlink_to(d);row=c.writable_dir(link,['install'],[]);self.assertEqual((row['writable'],row['error']),(False,'UNSAFE_PATH'))

    @unittest.skipIf(os.geteuid()==0,'root can write everywhere')
    def test_38_root_owned_755_dir_gets_single_dir_chown_advice_and_is_not_changed(self):
        d=P('/usr/lib/python3');st=d.stat();self.assertEqual((st.st_uid,st.st_gid,st.st_mode&0o7777),(0,0,0o755))  # same shape as production
        with patch.object(c.subprocess,'run',side_effect=AssertionError('must not run anything')),patch.object(c.os,'chmod',side_effect=AssertionError),patch.object(c.os,'chown',side_effect=AssertionError):
            row=c.writable_dir(d,['install','rollback'],['x.py'])
        self.assertEqual((row['writable'],row['owner'],row['mode']),(False,'root:root','0o755'));self.assertEqual(row['error'],'DIR_NOT_WRITABLE root:root 0o755 Permission denied')
        self.assertEqual(row['fix'],['sudo chown '+c.owner_text(os.geteuid(),os.getegid())+' '+str(d)]);self.assertNotIn('-R',' '.join(row['fix']))
        now=d.stat();self.assertEqual((now.st_uid,now.st_gid,now.st_mode,now.st_mtime_ns),(st.st_uid,st.st_gid,st.st_mode,st.st_mtime_ns))
        RECEIPTS.mkdir(parents=True,exist_ok=True);(RECEIPTS/'dir-root-owned-advice.json').write_bytes(c.raw_json({'status':'PASS','row':row}))

    def test_39_unwritable_dir_and_unreadable_file_are_reported_together(self):
        b=Fixture('dir-and-file');d=b.root/'podcast/tools/lib/drive-session';secret=b.root/'podcast/data/secret.json';secret.write_text('synthetic');before=b.protected_tree()
        d.chmod(0o555);secret.chmod(0)
        try:
            rc,result=raw_cli(b,'preflight');self.assertEqual((rc,result['status']),(2,'PREFLIGHT_BLOCKED'))
            self.assertEqual([x['path'] for x in result['blocked_paths']],[str(secret),str(d)]);self.assertFalse(b.backup.exists())
        finally:d.chmod(0o755);secret.chmod(0o600)
        self.assertFalse(any(e.get('systemctl',[''])[0] in ('start','stop') for e in b.events));self.no_temp(b)

    def test_40_unwritable_dir_whose_package_files_do_not_change_does_not_block(self):
        b=Fixture('dir-untouched');b.backup.parent.mkdir(parents=True,exist_ok=True);obj=controller(b);package=obj.package();new=obj.new_paths(package)
        written={x['path'] for x in obj.write_dirs(package,new)};idle=sorted({str((b.root/rel).parent) for rel in package}-written)
        self.assertGreater(len(idle),5);modes={d:P(d).stat().st_mode&0o7777 for d in idle}
        for d in idle:P(d).chmod(0o555)
        try:
            pre=cli(b,'preflight');self.assertEqual(pre['status'],'PREFLIGHT_READY');self.assertEqual({x['path'] for x in pre['read_inventory']['write_dirs']},written|{str(b.backup.parent)})
        finally:
            for d in idle:P(d).chmod(modes[d])

    # M2: an unwritable dir already found must survive whatever else goes wrong later in the same preflight.
    def test_41_unwritable_dir_is_kept_when_a_later_check_fails_another_way(self):
        b=Fixture('dir-then-other');d=b.root/'podcast/tools/lib/drive-session';hidden=b.root/'podcast/data/denied';hidden.mkdir();(hidden/'x.json').write_text('synthetic');before=b.protected_tree()
        d.chmod(0o555);hidden.chmod(0)
        try:rc,result=raw_cli(b,'preflight')
        finally:d.chmod(0o755);hidden.chmod(0o700)
        self.blocked_before_anything(b,rc,result,before);self.assertEqual([x['path'] for x in result['blocked_paths']],[str(hidden),str(d)]);self.assertIn('Permission denied',result['reason'])
        self.assertTrue(result['write_dirs'] and 'DIR_NOT_WRITABLE' in result['blocked_paths'][1]['error'])
        pid=b.rows['jcv-podcast@postclose.service'].pop('MainPID');d.chmod(0o555)  # unit snapshot fails: not an OSError at all
        try:rc,result=raw_cli(b,'preflight')
        finally:d.chmod(0o755);b.rows['jcv-podcast@postclose.service']['MainPID']=pid
        self.blocked_before_anything(b,rc,result,before);self.assertEqual((result['reason'],[x['path'] for x in result['blocked_paths']]),('PID_UNKNOWN',[str(d)]))
        self.assertEqual(cli(b,'preflight')['status'],'PREFLIGHT_READY')

    # JP-77: install started and failed, but every file is (or is again) BASE: resume-unchanged may start the original timers, once.
    def test_42_first_pending_refused_all_base_resumes_once(self):
        b,obj=first_write_fails('started-unchanged');inactive=[n for n,v in obj.s['before']['units'].items() if n.endswith('.timer') and v['ActiveState']!='active'];self.assertEqual(inactive,[])
        before=b.protected_tree();self.allowed(b);self.assertEqual(starts(b),[])
        result=cli(b,'resume-unchanged');self.assertEqual((result['status'],result['proof']),('RESUMED_UNCHANGED',PROOF))
        obj=controller(b);self.assertEqual((obj.s['unchanged_proof'],obj.s['resume_unchanged_from']),(PROOF,'INSTALLING'));self.assertEqual(b.protected_tree(),before)
        self.assertEqual(starts(b),[obj.s['active_timers']]);self.assertTrue(all(b.rows[n]['ActiveState']=='active' for n in obj.s['active_timers']));self.assertEqual(verified(b),[])
        # once per attempt, also when the timers are held again, and no other way forward for this attempt
        self.assertEqual(cli(b,'resume-unchanged',expected=2)['reason'],'UNCHANGED_RESUME_ONCE_ONLY');b.ctl('stop',*obj.s['active_timers'])
        self.assertEqual(cli(b,'resume-unchanged',expected=2)['reason'],'UNCHANGED_RESUME_ONCE_ONLY');self.assertEqual(len(starts(b)),1)
        for action in ('install','verify','resume'):self.assertEqual(cli(b,action,expected=2)['reason'],'ERROR_REQUIRES_REVIEW_NO_RETRY')
        self.assertEqual(cli(b,'rollback',expected=2)['reason'],'PHASE_ROLLBACK_STOP')
        save_receipt('started-all-base-resumed',b,controller(b),{'cli_trace':b.cli_trace,'proof':PROOF})

    def test_43_replay_20261124_half_installed_refused_then_rollback_failed_all_base_resumes(self):
        # v9 order: 5 new and 6 old paths are written before drive-session/ refuses; rollback restores those first.
        b=cli_drained('replay-20261124');before=b.protected_tree();d=b.root/'podcast/tools/lib/drive-session';d.chmod(0o555)
        try:
            self.assertIn('/podcast/tools/lib/drive-session/card-materials.mjs.'+c.ATTEMPT,cli(b,'install',expected=2)['reason'])
            obj=controller(b);half=census(b,obj);self.assertEqual(half,{'base':21,'target':6,'new_present':5,'new_absent':9})
            self.refused(b,'UNCHANGED_','INSTALLING')
            self.assertIn('/podcast/tools/lib/drive-session/card-materials.mjs.'+c.ATTEMPT,cli(b,'rollback',expected=2)['reason'])
            obj=controller(b);self.assertEqual((obj.s['status'],census(b,obj)),('ROLLBACK_FAILED',ALL_BASE));self.assertEqual(b.protected_tree(),before)
            self.allowed(b,verify_first=True);self.assertEqual((starts(b),verified(b)),([],[]))
            # rollback changed files here, so its own barrier comes first: refused while an entrypoint does not verify, and that does not use up the one try
            b.fail_receiver=True;self.assertEqual(cli(b,'resume-unchanged',expected=2)['reason'],'SYNTHETIC_RECEIVER_FAILURE');obj=controller(b);obj.stopped();self.assertEqual((obj.s['status'],starts(b)),('ROLLBACK_FAILED',[]))
            b.fail_receiver=False;result=cli(b,'resume-unchanged');self.assertEqual((result['status'],result['proof']),('RESUMED_UNCHANGED',PROOF))
        finally:d.chmod(0o755)
        obj=controller(b);self.assertEqual(starts(b),[obj.s['active_timers']]);self.assertEqual(b.protected_tree(),before)
        last=max(i for i,e in enumerate(b.events) if e.get('verified')=='receiver');first=min(i for i,e in enumerate(b.events) if e.get('systemctl',[''])[0]=='start');self.assertLess(last,first)
        self.assertEqual([x['action'] for x in obj.s['error_history']][:1],['install']);self.assertEqual(cli(b,'resume-unchanged',expected=2)['reason'],'UNCHANGED_RESUME_ONCE_ONLY')
        save_receipt('replay-20261124',b,controller(b),{'cli_trace':b.cli_trace,'after_install':half,'after_rollback':ALL_BASE,'proof':PROOF})

    def test_44_one_planned_path_not_base_is_refused(self):
        b,obj=first_write_fails('started-drift');package=obj.package();old=str(b.root/'podcast/tools/lib/drive-session/card-materials.mjs');new=str(b.root/c.NEW_FILES[3]);raw=P(old).read_bytes();mode=P(old).stat().st_mode&0o7777
        blob=b.backup/'files'/obj.s['entries'][old]['blob'];kept=blob.read_bytes();rel='podcast/tools/lib/drive-session/card-materials.mjs'
        def put(path,data,m=None):P(path).write_bytes(data);P(path).chmod(m if m is not None else 0o644)
        def link():P(new).symlink_to(b.root/'README.md')
        for case,change,undo,reason in [
            ('one file already TARGET',lambda:put(old,package[rel][0],mode),lambda:put(old,raw,mode),'UNCHANGED_FILE_NOT_BASE '+old),
            ('one byte off',lambda:put(old,raw+b' ',mode),lambda:put(old,raw,mode),'UNCHANGED_FILE_NOT_BASE '+old),
            ('mode only',lambda:P(old).chmod(0o600),lambda:P(old).chmod(mode),'UNCHANGED_FILE_NOT_BASE '+old),
            ('old file gone',lambda:P(old).unlink(),lambda:put(old,raw,mode),'UNCHANGED_FILE_NOT_BASE '+old),
            ('new file present with package bytes',lambda:put(new,package[c.NEW_FILES[3]][0]),lambda:P(new).unlink(),'UNCHANGED_NEW_FILE_PRESENT '+new),
            ('new file is a link',link,lambda:P(new).unlink(),'UNCHANGED_NEW_FILE_PRESENT '+new),
            ('backup blob damaged',lambda:blob.write_bytes(kept+b' '),lambda:blob.write_bytes(kept),'UNCHANGED_FILE_NOT_BASE '+old)]:
            with self.subTest(case):
                change();self.refused(b,reason,'INSTALLING');undo()
        # not planned, but backed up: the wider inventory check still applies
        config=b.root/'.podcast-local.json';same=config.read_bytes();config.write_bytes(same+b' ');self.refused(b,'EXTERNAL_DRIFT '+str(config),'INSTALLING');config.write_bytes(same)
        self.allowed(b);self.assertEqual(cli(b,'rollback')['status'],'ROLLED_BACK')  # a refusal changed nothing: the normal way out still works
        save_receipt('started-drift-refused',b,controller(b),{'cli_trace':b.cli_trace})

    def test_45_any_pending_file_left_is_refused(self):
        b,obj=first_write_fails('started-pending');hexes='.'+c.ATTEMPT+'.0123456789abcdef.pending'
        for left in [b.root/('podcast/tools/lib/drive-session/card-materials.mjs'+hexes),b.root/('deploy/postrecord-drive.example.json'+hexes),b.root/('package.json'+hexes),
                     b.conf/('release.json'+hexes),b.backup/('state.json'+hexes),b.root/'podcast/tools/someone-else.pending']:
            with self.subTest(str(left.relative_to(b.home))):
                left.write_text('half');self.refused(b,'UNCHANGED_PENDING_LEFT '+str(left),'INSTALLING');self.assertEqual(left.read_text(),'half');left.unlink()
        d=b.root/'podcast/tools/lib/drive-session';d.chmod(0o300)  # cannot be listed: not proven, so refused
        try:self.refused(b,'Permission denied','INSTALLING')
        finally:d.chmod(0o755)
        self.allowed(b)

    def test_46_rollback_failed_without_any_write_resumes_without_barrier(self):
        b,obj=first_write_fails('rollback-failed-unchanged');before=b.protected_tree();obj=rollback_fails_too(b);self.assertNotIn('restore_wrote',obj.s)
        left=b.root/('package.json.'+c.ATTEMPT+'.0123456789abcdef.pending');left.write_text('half');self.refused(b,'UNCHANGED_PENDING_LEFT','ROLLBACK_FAILED');left.unlink()
        old=b.root/'package.json';raw=old.read_bytes();old.write_bytes(obj.package()['package.json'][0]);self.refused(b,'UNCHANGED_FILE_NOT_BASE '+str(old),'ROLLBACK_FAILED');old.write_bytes(raw)
        self.assertEqual(cli(b,'rollback',expected=2)['reason'],'PHASE_ROLLBACK_STOP');self.allowed(b)
        self.assertEqual(cli(b,'resume-unchanged')['status'],'RESUMED_UNCHANGED');obj=controller(b)
        self.assertEqual((starts(b),verified(b),b.protected_tree()),([obj.s['active_timers']],[],before));self.assertEqual(obj.s['resume_unchanged_from'],'ROLLBACK_FAILED')
        self.assertEqual(cli(b,'resume-unchanged',expected=2)['reason'],'UNCHANGED_RESUME_ONCE_ONLY');self.assertEqual(len(starts(b)),1)
        save_receipt('rollback-failed-all-base-resumed',b,controller(b),{'cli_trace':b.cli_trace,'proof':PROOF})

    def test_47_restored_but_not_verified_still_needs_the_rollback_barrier(self):
        b,obj=first_write_fails('rollback-barrier');b.fail_receiver=True  # writable again: rollback restores all, then its barrier fails
        self.assertEqual(cli(b,'rollback',expected=2)['reason'],'SYNTHETIC_RECEIVER_FAILURE');obj=controller(b);self.assertEqual((obj.s['status'],census(b,obj),starts(b)),('ROLLBACK_FAILED',ALL_BASE,[]))
        self.allowed(b,verify_first=True);self.assertEqual(cli(b,'resume-unchanged',expected=2)['reason'],'SYNTHETIC_RECEIVER_FAILURE')
        obj=controller(b);obj.stopped();self.assertEqual((obj.s['status'],starts(b)),('ROLLBACK_FAILED',[]));self.assertFalse(obj.s.get('resume_unchanged_started'))
        b.fail_receiver=False
        with patch.object(c.Controller,'closure',side_effect=RuntimeError('FORMAL_CLOSURE_FAILED')):self.assertEqual(cli(b,'resume-unchanged',expected=2)['reason'],'FORMAL_CLOSURE_FAILED')
        self.assertEqual(starts(b),[]);self.assertEqual(cli(b,'resume-unchanged')['status'],'RESUMED_UNCHANGED')

    def test_48_restore_killed_midway_keeps_the_barrier(self):
        # rollback process killed after it changed files: phase RESTORING on disk, no Python cleanup. The next command turns it into ROLLBACK_FAILED.
        b=cli_drained('restore-killed');card='card-materials.mjs.'
        with writes_refused(b,lambda p:p.name.startswith(card)):cli(b,'install',expected=2)
        class Killed(BaseException):pass
        real=c.atomic
        def killed(path,raw,mode=0o600):
            if P(path).name=='card-materials.mjs':raise Killed
            return real(path,raw,mode)
        with patch.object(c,'atomic',killed),self.assertRaises(Killed):raw_cli(b,'rollback')
        self.refused(b,'UNCHANGED_INSTALL_FAILURE_REQUIRED','RESTORING');self.assertEqual(cli(b,'rollback',expected=2)['reason'],'PHASE_ROLLBACK_STOP')
        obj=controller(b);self.assertEqual((obj.s['status'],census(b,obj),obj.s['restore_wrote']),('ROLLBACK_FAILED',ALL_BASE,True));self.allowed(b,verify_first=True)
        b.fail_receiver=True;self.assertEqual(cli(b,'resume-unchanged',expected=2)['reason'],'SYNTHETIC_RECEIVER_FAILURE');self.assertEqual(starts(b),[])

    def test_49_completed_or_unrecorded_install_never_qualifies(self):
        # install finished, verify failed, someone tried install again (leaves an install error in history), rollback restored all but could not verify
        b=cli_installed('completed-install');b.fail_receiver=True;cli(b,'verify',expected=2);self.assertEqual(cli(b,'install',expected=2)['reason'],'ERROR_REQUIRES_REVIEW_NO_RETRY');self.assertEqual(cli(b,'rollback',expected=2)['reason'],'SYNTHETIC_RECEIVER_FAILURE')
        obj=controller(b);self.assertEqual((obj.s['status'],census(b,obj)),('ROLLBACK_FAILED',ALL_BASE));self.assertIn('install',[x['action'] for x in obj.s['error_history']])
        b.fail_receiver=False;self.refused(b,'UNCHANGED_INSTALL_FAILURE_REQUIRED','ROLLBACK_FAILED')
        # install killed before it could record an error: a second, refused install must not create the permit
        b=cli_drained('killed-install')
        class Killed(BaseException):pass
        with patch.object(c,'atomic',side_effect=lambda p,r,m=0o600,real=c.atomic:real(p,r,m) if P(p).is_relative_to(b.backup) else (_ for _ in ()).throw(Killed())),self.assertRaises(Killed):raw_cli(b,'install')
        obj=controller(b);self.assertEqual((obj.s['status'],census(b,obj),obj.s.get('error')),('INSTALLING',ALL_BASE,None));self.refused(b,'UNCHANGED_INSTALL_FAILURE_REQUIRED','INSTALLING')
        cli(b,'install',expected=2);self.assertNotIn('install_failed_after_start',controller(b).s);self.refused(b,'UNCHANGED_INSTALL_FAILURE_REQUIRED','INSTALLING')

    def test_50_protected_or_timer_drift_is_refused(self):
        b,obj=first_write_fails('started-other-drift');note=b.root/'podcast/ep72/original.md';raw=note.read_bytes();timer='jcv-podcast-release.timer'
        note.write_bytes(raw+b'x');self.refused(b,'UNCHANGED_PROTECTED_DRIFT','INSTALLING');note.write_bytes(raw)
        extra=b.root/'podcast/data/extra.json';extra.write_text('{}');self.refused(b,'UNCHANGED_PROTECTED_DRIFT','INSTALLING');extra.unlink()
        b.rows[timer]['ActiveState']='active';told=cli(b,'status')['resume_unchanged'];self.assertEqual((told['allowed'],told['reason']),(False,'TIMER_NOT_STOPPED'))  # someone already started one by hand
        self.assertEqual(cli(b,'resume-unchanged',expected=2)['reason'],'TIMER_NOT_STOPPED');b.rows[timer]['ActiveState']='inactive'
        b.rows[timer]['UnitFileState']='disabled';self.refused(b,'UNIT_CONTRACT_CHANGED','INSTALLING');b.rows[timer]['UnitFileState']='enabled'
        b.rows['jcv-podcast-added.timer']={**b.rows[timer],'Id':'jcv-podcast-added.timer'};self.refused(b,'UNIT_CONTRACT_CHANGED','INSTALLING');del b.rows['jcv-podcast-added.timer']
        obj=controller(b);active=obj.s['active_timers'];obj.s['active_timers']=active[:-1];obj.save();self.refused(b,'UNCHANGED_TIMER_SET_DRIFT','INSTALLING')
        obj=controller(b);obj.s['active_timers']=active;obj.save();b.live=[12345];self.refused(b,'UNCHANGED_BUSY','INSTALLING');b.live=[]
        with (b.root/'podcast/data/drive-receive.lock').open('r+') as held:
            fcntl.flock(held,fcntl.LOCK_EX|fcntl.LOCK_NB);self.refused(b,'Resource temporarily unavailable','INSTALLING')
        self.allowed(b)

    def test_51_failed_resume_from_rollback_failed_stays_terminal(self):
        b,obj=first_write_fails('rollback-failed-resume-failure');rollback_fails_too(b)
        def no_next():b.rows['jcv-podcast-release.timer']['NextElapseUSecRealtime']='n/a'
        b.on_timer_start=no_next;self.assertIn('TIMER_NEXT_MISSING',cli(b,'resume-unchanged',expected=2)['reason']);b.on_timer_start=None
        obj=controller(b);obj.stopped();self.assertEqual((obj.s['status'],len(starts(b))),('ROLLBACK_FAILED',1))
        self.refused(b,'UNCHANGED_RESUME_ONCE_ONLY','ROLLBACK_FAILED',started=1);self.assertEqual(cli(b,'rollback',expected=2)['reason'],'PHASE_ROLLBACK_STOP')

    def test_52_any_single_thing_rollback_put_back_needs_the_barrier(self):
        with self.subTest('only one new file had been created'):
            b=cli_drained('put-back-new')
            with writes_refused(b,lambda p:not p.name.startswith('postrecord-drive.example.json.')):cli(b,'install',expected=2)
            self.assertEqual(census(b,controller(b)),{'base':27,'target':0,'new_present':1,'new_absent':13});self.refused(b,'UNCHANGED_NEW_FILE_PRESENT','INSTALLING')
            self.assertTrue(rollback_fails_too(b).s['restore_wrote']);self.allowed(b,verify_first=True)
        with self.subTest('only old files differ: someone removed the new ones first'):
            b=cli_drained('put-back-old')
            with writes_refused(b,lambda p:p.name.startswith('card-materials.mjs.')):cli(b,'install',expected=2)
            obj=controller(b)
            for name in obj.s['new_files']:P(name).unlink(missing_ok=True)
            self.assertEqual(census(b,obj),{'base':21,'target':6,'new_present':0,'new_absent':14});self.refused(b,'UNCHANGED_FILE_NOT_BASE','INSTALLING')
            with writes_refused(b,lambda p:p.name.startswith('card-materials.mjs.')):cli(b,'rollback',expected=2)
            obj=controller(b);self.assertEqual((obj.s['status'],census(b,obj)),('ROLLBACK_FAILED',ALL_BASE));self.assertTrue(obj.s['restore_wrote']);self.allowed(b,verify_first=True)

    def test_53_timers_already_started_by_rollback_are_not_started_again(self):
        b,obj=first_write_fails('rollback-timer-failure')
        def no_next():b.rows['jcv-podcast-release.timer']['NextElapseUSecRealtime']='n/a'
        b.on_timer_start=no_next;self.assertIn('TIMER_NEXT_MISSING',cli(b,'rollback',expected=2)['reason']);b.on_timer_start=None
        obj=controller(b);obj.stopped();self.assertEqual((obj.s['status'],census(b,obj),len(starts(b))),('ROLLBACK_FAILED',ALL_BASE,1))
        self.refused(b,'UNCHANGED_TIMER_START_ALREADY_TRIED','ROLLBACK_FAILED',started=1)

    def test_54_refused_resume_never_ends_a_rollback_in_progress(self):
        b=cli_drained('rollback-in-progress');before=b.protected_tree()
        with writes_refused(b,lambda p:p.name.startswith('card-materials.mjs.')):cli(b,'install',expected=2)
        self.assertEqual(census(b,controller(b)),{'base':21,'target':6,'new_present':5,'new_absent':9})
        b.live=[12345];self.assertEqual(cli(b,'rollback')['status'],'ROLLBACK_DRAINING');self.refused(b,'UNCHANGED_INSTALL_FAILURE_REQUIRED','ROLLBACK_DRAINING')
        b.live=[];self.assertEqual(cli(b,'observe')['status'],'ROLLBACK_READY');self.refused(b,'UNCHANGED_INSTALL_FAILURE_REQUIRED','ROLLBACK_READY')
        self.assertEqual(cli(b,'restore')['status'],'ROLLED_BACK');self.assertEqual(b.protected_tree(),before);self.assertEqual(len(starts(b)),1)
        # every other refused action still ends it, as in v6
        b=cli_installed('rollback-in-progress-other');b.live=[12345];self.assertEqual(cli(b,'rollback')['status'],'ROLLBACK_DRAINING');cli(b,'verify',expected=2);self.assertEqual(controller(b).s['status'],'ROLLBACK_FAILED')

    # JP-105: the nine runtime receipts the 2026-11-28 rollback closure reported, the kept prior attempt and its lock.
    def nine(self,b):
        rels=list(c.load(c.HERE/c.POLICY)['runtime_state']['paths']);self.assertEqual(len(rels),9)
        for rel in rels:p=b.root/rel;p.parent.mkdir(parents=True,exist_ok=True);p.write_text('{"synthetic":true}\n')
        return rels
    def no_attempt(self,b,before_prior):
        self.assertFalse(b.backup.exists());self.assertEqual(starts(b),[]);self.assertFalse([e for e in b.events if e.get('systemctl',[''])[0]=='stop'])
        self.assertEqual(c.tree_fingerprint(b.backup.parent/'p3-120da3cd-v9'),before_prior)
    def prior_tree(self,b):return c.tree_fingerprint(b.backup.parent/'p3-120da3cd-v9')
    def test_55_nine_runtime_receipts_deploy_and_roll_back_with_prior_kept(self):
        empty={'missing':[],'unresolved_code':[],'unshipped':[]}
        b=Fixture('jp105-nine');self.nine(b);prior=self.prior_tree(b);lock=(b.backup.parent/'p3-120da3cd-v9.command.lock').stat()
        pre=cli(b,'preflight');inv=pre['read_inventory']
        self.assertEqual((pre['status'],inv['closure_gate']),('PREFLIGHT_READY',{'BASE':empty,'TARGET':empty}))
        self.assertEqual([x['kind'] for x in inv['runtime_state']],['file']*9)
        self.assertEqual(set(pre['peer_attempts']),{'p3-120da3cd-v9','p3-120da3cd-v9.command.lock'})
        receipt=b.home/'preflight.json';receipt.write_bytes(c.raw_json(pre))
        for action,want in [('backup','BACKED_UP'),('quiesce','DRAINING'),('observe','DRAINED'),('install','INSTALLED'),('verify','VERIFIED'),('resume','DEPLOYED_VERIFIED')]:
            self.assertEqual(cli(b,action,*(['--arg',receipt] if action=='backup' else []))['status'],want)
        obj=controller(b);self.assertEqual([(x['action'],x['unshipped'],x['runtime_state_blocked']) for x in obj.s['closure_observations']],[('verify',[],[]),('resume',[],[])])
        self.assertEqual(self.prior_tree(b),prior);now=(b.backup.parent/'p3-120da3cd-v9.command.lock').stat();self.assertEqual((now.st_ino,now.st_size,now.st_mtime_ns),(lock.st_ino,lock.st_size,lock.st_mtime_ns))
        b=cli_installed('jp105-nine-rollback',self.nine);prior=self.prior_tree(b)
        self.assertEqual(cli(b,'rollback')['status'],'ROLLED_BACK');obj=controller(b)
        self.assertEqual([(x['action'],x['unshipped']) for x in obj.s['closure_observations']],[('restore',[])]);c.checked_manifest(b.root,c.BASE_MANIFEST)
        self.assertTrue(all(not (b.root/rel).exists() for rel in c.NEW_FILES));self.assertEqual(self.prior_tree(b),prior)
        save_receipt('jp105-nine-rollback',b,obj,{'cli_trace':b.cli_trace})
    def test_56_unknown_runtime_file_blocks_at_preflight_before_anything(self):
        b=Fixture('jp105-unknown');self.nine(b);prior=self.prior_tree(b);rel='podcast/.tmp/shorts-analysis/trio-review.md'
        (b.root/rel).parent.mkdir(parents=True);(b.root/rel).write_text('synthetic unknown runtime file\n')
        rc,result=raw_cli(b,'preflight');self.assertEqual((rc,result['status']),(2,'PREFLIGHT_BLOCKED'))
        self.assertEqual({(x['path'],tuple(x['items'])) for x in result['blocked_paths'] if x.get('error')=='CLOSURE_UNSHIPPED'},{('BASE unshipped',(rel,)),('TARGET unshipped',(rel,))})
        self.no_attempt(b,prior)
    def test_57_runtime_receipt_type_and_parent_shape(self):
        rel='podcast/.tmp/post-close/latest.json';parent_rel='podcast/.tmp/weekly-scorecard/last-attempt.json'
        b=Fixture('jp105-shape');self.nine(b);prior=self.prior_tree(b);other=b.home/'elsewhere';other.mkdir();src=other/'last-attempt.json';src.write_text('{}\n')
        def fresh(r):
            p=b.root/r
            if p.parent.is_symlink():p.parent.unlink()
            if p.is_dir() and not p.is_symlink():p.rmdir()
            p.parent.mkdir(parents=True,exist_ok=True)
            if os.path.lexists(p):p.unlink()
            p.write_text('{}\n');return p
        shapes=[('symlink',rel,'RUNTIME_STATE_NOT_REGULAR symlink',lambda p:(p.unlink(),p.symlink_to(src))),
                ('dir',rel,'RUNTIME_STATE_NOT_REGULAR dir',lambda p:(p.unlink(),p.mkdir())),
                ('hardlink',rel,'RUNTIME_STATE_MULTI_LINK',lambda p:(p.unlink(),os.link(src,p))),
                ('parent-symlink',parent_rel,'RUNTIME_STATE_PARENT_NOT_DIR',lambda p:(shutil.rmtree(p.parent),p.parent.symlink_to(other)))]
        for name,r,error,change in shapes:
            with self.subTest(shape=name):
                p=fresh(r);change(p)
                rc,result=raw_cli(b,'preflight');self.assertEqual((rc,result['status']),(2,'PREFLIGHT_BLOCKED'))
                self.assertEqual([x['error'].split(' /')[0] for x in result['blocked_paths']],[error],result['blocked_paths'])
                self.assertEqual(result['blocked_paths'][0]['path'],str(b.root/r));self.no_attempt(b,prior)
                fresh(r)
        self.assertEqual(cli(b,'preflight')['status'],'PREFLIGHT_READY')
        # swapped after install: verify refuses, the observation is kept per action and rollback still restores BASE
        b=cli_installed('jp105-shape-verify',self.nine);p=b.root/rel;p.unlink();p.symlink_to(b.root/'package.json')
        self.assertEqual(cli(b,'verify',expected=2)['reason'],'RUNTIME_STATE_TYPE');obj=controller(b)
        self.assertEqual([(x['action'],[y['error'] for y in x['runtime_state_blocked']]) for x in obj.s['closure_observations']],[('verify',['RUNTIME_STATE_NOT_REGULAR symlink'])])
        p.unlink();p.write_text('{}\n');self.assertEqual(cli(b,'rollback')['status'],'ROLLED_BACK')
        self.assertEqual([x['action'] for x in controller(b).s['closure_observations']],['verify','restore'])
    def test_58_policy_is_exact_paths_not_a_directory_rule(self):
        spec=importlib.util.spec_from_file_location('jp105_closure',c.HERE/'closure.py');mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
        root=ROOT/'jp105-boundary';MADE.append(root);exact=['data/author-jobs/ep64/latest.json','data/card-jobs/ep64/latest.json','data/vm-runtime/postclose/latest.json','.tmp/post-close/latest.json']
        near=['data/author-jobs/ep65/latest.json','data/author-jobs/ep640/latest.json','data/author-jobs/ep64/extra/latest.json','data/author-jobs/ep64/state.json',
              'data/card-jobs/ep63/latest.json','data/vm-runtime/release/latest.json','data/vm-runtime/postclose/history.json','.tmp/post-close/preclose-latest.json','data/industry-map/2026-11-27.json']
        code=''.join("read('"+x+"')\n" for x in exact+near)
        for rel in exact+near:p=root/'podcast'/rel;p.parent.mkdir(parents=True,exist_ok=True);p.write_text('{}\n')
        src=root/'podcast/tools/probe.mjs';src.parent.mkdir(parents=True,exist_ok=True);src.write_text(code)
        r=mod.dependency_closure(root,['podcast/tools/probe.mjs'],policy_path=c.HERE/c.POLICY)
        self.assertEqual(sorted(set(r['files'])-{'podcast/tools/probe.mjs'}),sorted('podcast/'+x for x in near))
        self.assertTrue({'podcast/'+x for x in exact}<=set(r['external']))
        policy=c.load(c.HERE/c.POLICY);self.assertTrue(all('*' not in x and not x.endswith('/') for x in policy['paths']))
    def test_59_prior_attempt_and_peer_locks(self):
        b=Fixture('jp105-peers');self.nine(b);prior=self.prior_tree(b);d=b.backup.parent;lockfile=d/'p3-120da3cd-v9.command.lock'
        # an old command holding its lock: the new attempt refuses before reading anything, writes nothing
        with lockfile.open('a') as held:
            fcntl.flock(held,fcntl.LOCK_EX|fcntl.LOCK_NB)
            for action in ('preflight','status'):
                rc,result=raw_cli(b,action);self.assertEqual(rc,2);self.assertEqual(result['reason'],'PEER_ATTEMPT_LOCK_HELD p3-120da3cd-v9.command.lock')
        self.no_attempt(b,prior)
        b.controllers_live=[4242];rc,result=raw_cli(b,'preflight');self.assertEqual(result['reason'],'CONTROLLER_PROCESS_PRESENT 4242');b.controllers_live=[]
        # while a new command runs, an old command cannot take its own lock (checked from inside the held section)
        seen=[]
        def probe_old():
            with lockfile.open('a') as f:
                try:fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB);seen.append('ACQUIRED')
                except BlockingIOError:seen.append('REFUSED')
            return []
        b.controllers=probe_old;self.assertEqual(cli(b,'preflight')['status'],'PREFLIGHT_READY');self.assertEqual(seen,['REFUSED']);del b.controllers
        # a second new attempt racing with its own lock held, unknown entries, prior state or lock gone
        other=d/'p3-120da3cd-v9r9.command.lock';other.touch()
        with other.open('a') as held:
            fcntl.flock(held,fcntl.LOCK_EX|fcntl.LOCK_NB);self.assertEqual(raw_cli(b,'preflight')[1]['reason'],'PEER_ATTEMPT_LOCK_HELD p3-120da3cd-v9r9.command.lock')
        # unheld but unsealed: an attempt this package cannot prove follows the same lock is refused, not watched
        self.assertEqual(raw_cli(b,'preflight')[1]['reason'],'UNSEALED_ATTEMPT_LOCK p3-120da3cd-v9r9.command.lock');other.unlink()
        cases=[('unknown file',lambda:(d/'notes.txt').write_text('x'),lambda:(d/'notes.txt').unlink(),'UNKNOWN_DEPLOY_BACKUP_ENTRY notes.txt'),
               ('unsealed attempt',lambda:((d/'sat-x').mkdir(),(d/'sat-x/state.json').write_bytes(c.raw_json({'attempt':'sat-x','status':'RESUMED_UNCHANGED'}))),lambda:shutil.rmtree(d/'sat-x'),'UNSEALED_ATTEMPT_PRESENT sat-x'),
               ('unsealed package',lambda:(b.home/'.local/share/old-pkg/controller').mkdir(parents=True) or (b.home/'.local/share/old-pkg/controller/seal.json').write_bytes(c.raw_json({'attempt':'sat-2f7dde62-r7'})),lambda:shutil.rmtree(b.home/'.local/share/old-pkg'),'CONTROLLER_PACKAGE_IDENTITY '+str(b.home/'.local/share/old-pkg/controller')+' missing'),
               ('package without seal',lambda:(b.home/'.local/share/bare/controller').mkdir(parents=True) or (b.home/'.local/share/bare/controller/controller.py').write_text('#'),lambda:shutil.rmtree(b.home/'.local/share/bare'),'CONTROLLER_PACKAGE_IDENTITY '+str(b.home/'.local/share/bare/controller')+' missing'),
               ('prior lock missing',lambda:lockfile.rename(b.home/'lock-aside'),lambda:(b.home/'lock-aside').rename(lockfile),'PRIOR_LOCK_MISSING p3-120da3cd-v9'),
               ('prior status',lambda:self.edit_prior(b,status='ROLLED_BACK'),lambda:self.edit_prior(b,status='ROLLBACK_FAILED'),'PRIOR_ATTEMPT_STATE p3-120da3cd-v9'),
               ('prior gone',lambda:(d/'p3-120da3cd-v9').rename(b.home/'prior-aside'),lambda:(b.home/'prior-aside').rename(d/'p3-120da3cd-v9'),'PRIOR_ATTEMPT_MISSING p3-120da3cd-v9')]
        for name,make,undo,reason in cases:
            with self.subTest(case=name):
                make()
                try:rc,result=raw_cli(b,'preflight');self.assertEqual((rc,result['reason']),(2,reason))
                finally:undo()
        prior=self.prior_tree(b)
        # the sealed prior package itself is allowed only byte-identical (seal and controller.py); here the fixture
        # bytes stand in for the real ones through package_identity (the drill uses the real rebuilt old package)
        old=b.home/'.local/share/jcv-podcast-v9/controller';old.mkdir(parents=True);(old/'seal.json').write_bytes(c.raw_json({'attempt':'p3-120da3cd-v9'}));(old/'controller.py').write_text('# old')
        self.assertEqual(raw_cli(b,'preflight')[1]['reason'],'CONTROLLER_PACKAGE_IDENTITY '+str(old)+' bytes')
        real_identity=c.package_identity
        stand_in=lambda attempt:(c.digest(old/'seal.json'),c.digest(old/'controller.py')) if attempt=='p3-120da3cd-v9' else real_identity(attempt)
        patcher=patch.object(c,'package_identity',stand_in);patcher.start();self.addCleanup(patcher.stop)
        pre=cli(b,'preflight');self.assertEqual(set(pre['peer_attempts']),{'p3-120da3cd-v9','p3-120da3cd-v9.command.lock'})
        receipt=b.home/'preflight.json';receipt.write_bytes(c.raw_json(pre))
        # prior bytes changed between preflight and backup: drift, nothing made
        blob=d/'p3-120da3cd-v9/files/0';raw=blob.read_bytes();blob.write_bytes(raw+b'x')
        self.assertEqual(cli(b,'backup','--arg',receipt,expected=2)['reason'],'PREFLIGHT_DRIFT');self.assertFalse(b.backup.exists());blob.write_bytes(raw)
        self.assertEqual(cli(b,'backup','--arg',receipt)['status'],'BACKED_UP')
        # changed after backup: the next CAS refuses before any timer stops
        blob.write_bytes(raw+b'x');self.assertEqual(cli(b,'quiesce',expected=2)['reason'],'PEER_ATTEMPT_DRIFT');self.assertFalse([e for e in b.events if e.get('systemctl',[''])[0]=='stop'])
        blob.write_bytes(raw);self.assertEqual(self.prior_tree(b),prior)
    def edit_prior(self,b,**kw):
        p=b.backup.parent/'p3-120da3cd-v9/state.json';v=c.load(p);v.update(kw);p.write_bytes(c.raw_json(v))
    def test_60_release_tick_between_preflight_and_backup_is_drift(self):
        b=Fixture('jp105-tick');self.nine(b);prior=self.prior_tree(b);pre=cli(b,'preflight');receipt=b.home/'preflight.json';receipt.write_bytes(c.raw_json(pre))
        b.rows['jcv-podcast-release.timer']['NextElapseUSecRealtime']='Sat 2026-11-28 06:51:07 CST'
        self.assertEqual(cli(b,'backup','--arg',receipt,expected=2)['reason'],'PREFLIGHT_DRIFT');self.no_attempt(b,prior)
    # JP-105 r1
    def gates(self,b,q=600,i=900,r=1200,end=1500,reserve=120):
        at=lambda sec:(b.now()+__import__('datetime').timedelta(seconds=sec)).strftime('%H%M%S')
        return ['--quiesce-by',at(q),'--install-by',at(i),'--resume-by',at(r),'--window-end',at(end),'--rollback-reserve',str(reserve)]
    def session(self,b,*extra,expected=0,gates=None):
        pre=cli(b,'preflight');receipt=b.home/('pre-'+str(time.time_ns())+'.json');receipt.write_bytes(c.raw_json(pre))
        return cli(b,'session','--arg',receipt,*(gates or self.gates(b)),*extra,expected=expected)
    def blob_change(self,b):
        f=b.backup.parent/'p3-120da3cd-v9/files/0';f.write_bytes(f.read_bytes()+b'history changed\n')
    def test_61_history_change_after_stop_is_recorded_and_rollback_completes(self):
        # after install: forward verify refuses; rollback proves exclusion again, records the change and restores BASE
        b=cli_installed('jp105r1-hist-installed',self.nine);self.blob_change(b)
        self.assertEqual(cli(b,'verify',expected=2)['reason'],'PEER_ATTEMPT_DRIFT')
        r=cli(b,'rollback');self.assertEqual((r['status'],r['peer_drift']),('ROLLED_BACK',1));obj=controller(b)
        self.assertEqual([(x['reason'],x['changed']) for x in obj.s['peer_drift']],[('PEER_ATTEMPT_DRIFT',['p3-120da3cd-v9'])])
        c.checked_manifest(b.root,c.BASE_MANIFEST);self.assertTrue(all(b.rows[n]['ActiveState']=='active' for n in obj.s['active_timers']))
        # after quiesce, before install
        b=cli_drained('jp105r1-hist-drained');self.blob_change(b)
        self.assertEqual(cli(b,'install',expected=2)['reason'],'PEER_ATTEMPT_DRIFT')
        self.assertEqual(cli(b,'rollback')['status'],'ROLLED_BACK')
        # a current writer is never stepped over: another controller process present, or the old lock held, at restore time
        for name,arrange,undo,reason in [('process',lambda b:setattr(b,'controllers_live',[777]),lambda b:setattr(b,'controllers_live',[]),'CONTROLLER_PROCESS_PRESENT 777')]:
            b=cli_installed('jp105r1-hist-writer-'+name,self.nine);self.blob_change(b);cli(b,'verify',expected=2)
            b.live=[12345];self.assertEqual(cli(b,'rollback')['status'],'ROLLBACK_DRAINING');b.live=[]
            self.assertEqual(cli(b,'observe')['status'],'ROLLBACK_READY')
            arrange(b);self.assertIn(reason,cli(b,'restore',expected=2)['reason']);undo(b)
        # the protected-data or tree drift rule is unchanged during the same rollback
        b=cli_installed('jp105r1-hist-plus-tree',self.nine);self.blob_change(b);(b.root/'package.json').write_text('{}')
        self.assertIn('EXTERNAL_DRIFT',cli(b,'rollback',expected=2)['reason']);self.assertEqual(controller(b).s['status'],'ROLLBACK_FAILED')
    def test_62_session_holds_every_lock_from_backup_to_resume(self):
        b=Fixture('jp105r1-session');self.nine(b);prior=self.prior_tree(b);lockfile=b.backup.parent/'p3-120da3cd-v9.command.lock';seen=[]
        def try_old_lock():
            with lockfile.open('a') as f:
                try:fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB);seen.append('ACQUIRED')
                except BlockingIOError:seen.append('REFUSED')
        real_verify=b.verify
        def verify(expected):try_old_lock();return real_verify(expected)
        b.verify=verify;real_save=c.Controller.save
        def save(obj):try_old_lock();return real_save(obj)
        with patch.object(c.Controller,'save',save):r=self.session(b)
        self.assertEqual(r['status'],'DEPLOYED_VERIFIED');self.assertEqual([x['step'] for x in r['steps']],['backup','quiesce','observe','install','verify','resume'])
        self.assertTrue(seen) ;self.assertEqual(set(seen),{'REFUSED'})  # every state write and the verify happened under the old lock
        self.assertEqual(self.prior_tree(b),prior);self.assertEqual([x['action'] for x in controller(b).s['closure_observations']],['verify','resume'])
        # production rule: single forward steps refused outside a session
        b=Fixture('jp105r1-session-only');b.session_only=True;pre=cli(b,'preflight');receipt=b.home/'p.json';receipt.write_bytes(c.raw_json(pre))
        self.assertEqual(cli(b,'backup','--arg',receipt,expected=2)['reason'],'SESSION_REQUIRED');self.assertFalse(b.backup.exists())
        # verify fails once: no resume, the single rollback restores BASE in the same process
        b=Fixture('jp105r1-session-verify');self.nine(b);calls=[]
        real=b.verify
        def flaky(expected):
            calls.append(1)
            if len(calls)==1:raise RuntimeError('SYNTHETIC_VERIFY_FAILURE')
            return real(expected)
        b.verify=flaky;r=self.session(b,expected=2)
        self.assertEqual((r['status'],[x['step'] for x in r['steps']]),('ROLLED_BACK',['backup','quiesce','observe','install','rollback']))
        self.assertEqual([x['action'] for x in controller(b).s['error_history']],['session:verify']);c.checked_manifest(b.root,c.BASE_MANIFEST)
        # restore verification fails too: stays ROLLBACK_FAILED, timers held
        b=Fixture('jp105r1-session-restore-fails');self.nine(b);b.fail_receiver=True;r=self.session(b,expected=2)
        self.assertEqual(r['status'],'ROLLBACK_FAILED');controller(b).stopped()
        # nothing stops: deadline passed, reserve short, a tick or a queued job since preflight
        def no_stop(b,r,reason):
            self.assertEqual((r['status'],r['error']),('BACKED_UP',reason));self.assertFalse([e for e in b.events if e.get('systemctl',[''])[0]=='stop'])
        b=Fixture('jp105r1-late');r=self.session(b,expected=2,gates=self.gates(b,q=-5));no_stop(b,r,'QUIESCE_DEADLINE_PASSED')
        b=Fixture('jp105r1-reserve');r=self.session(b,expected=2,gates=self.gates(b,end=100,q=10,i=20,r=30,reserve=120));no_stop(b,r,'ROLLBACK_RESERVE_SHORT')
        b=Fixture('jp105r1-tick');real_backup=c.Controller.backup
        def backup_then_tick(obj,pre):
            out=real_backup(obj,pre);b.rows['jcv-podcast-release.timer']['LastTriggerUSec']='tick during backup writes';return out
        with patch.object(c.Controller,'backup',backup_then_tick):r=self.session(b,expected=2)
        no_stop(b,r,'TIMER_TICK_SINCE_PREFLIGHT jcv-podcast-release.timer')
        b=Fixture('jp105r1-jobs');real_backup2=c.Controller.backup
        def backup_then_job(obj,pre):out=real_backup2(obj,pre);b.jobs_live=['42 jcv-podcast@release.service start waiting'];return out
        with patch.object(c.Controller,'backup',backup_then_job):r=self.session(b,expected=2)
        no_stop(b,r,'JOBS_QUEUED 1')
    def test_63_resume_rechecks_closure_and_receipt_types(self):
        for name,change,reason in [('symlink',lambda b:((b.root/'podcast/.tmp/post-close/latest.json').unlink(),(b.root/'podcast/.tmp/post-close/latest.json').symlink_to(b.root/'package.json')),'RUNTIME_STATE_TYPE'),
                                   ('unknown',lambda b:((b.root/'podcast/.tmp/shorts-analysis').mkdir(),(b.root/'podcast/.tmp/shorts-analysis/trio-review.md').write_text('x')),'FORMAL_CLOSURE_FAILED')]:
            with self.subTest(case=name):
                b=cli_installed('jp105r1-resume-'+name,self.nine);self.assertEqual(cli(b,'verify')['status'],'VERIFIED');change(b)
                self.assertEqual(cli(b,'resume',expected=2)['reason'],reason);obj=controller(b);obj.stopped();self.assertEqual(starts(b),[])
                self.assertEqual([x['action'] for x in obj.s['closure_observations']],['verify','resume'])
    def test_64_receipts_never_read_before_their_type_gate(self):
        b=Fixture('jp105r1-noread');self.nine(b);p=b.root/'podcast/.tmp/post-close/latest.json';target=b.home/'outside.json';target.write_text('{}');p.unlink();p.symlink_to(target)
        touched=[];real=c.readable
        def spy(path):touched.append(str(path));return real(path)
        with patch.object(c,'readable',spy):rc,result=raw_cli(b,'preflight')
        self.assertEqual((rc,result['status']),(2,'PREFLIGHT_BLOCKED'));self.assertNotIn(str(p),touched);self.assertNotIn(str(target),touched)
        # regular receipts are lstat-checked only: never opened by the readability probe either
        p.unlink();p.write_text('{}');touched.clear()
        with patch.object(c,'readable',spy):self.assertEqual(cli(b,'preflight')['status'],'PREFLIGHT_READY')
        self.assertFalse(set(touched)&{str(b.root/x) for x in c.load(c.HERE/c.POLICY)['runtime_state']['paths']})
    def test_65_real_deploy_backups_shape_2026_11_28_is_refused_whole(self):
        """Names, kinds and readability from done-jcv-podcast-jp105-v9-readonly-followup.md (08:15) and
        done-jcv-podcast-jp105-legacy-attempt-inventory.md (09:14): per-attempt .command.lock files do not exclude each
        other on the host and SAT uses a root .controller-lock, so none of these may count as history. Every one is
        named, nothing starts; a held SAT controller-lock changes nothing (it is not a lock this package can rely on)."""
        b=Fixture('jp105r1-real-backups');self.nine(b);prior=self.prior_tree(b);d=b.backup.parent
        codex=['codex43-80bcd244','codex76-5ab3e9ff',*('codex'+x for x in ('45','46','48','49','60','68','68r4','68r5','69'))]
        dirs=[*codex,'prod-data-recovery-20261104-edcfbbea','sat-2f7dde62-r7','sat-2f7dde62-r7-recover']
        for x in dirs:(d/x).mkdir()
        unreadable=[d/'codex43-80bcd244',d/'codex76-5ab3e9ff']
        for x in unreadable:x.chmod(0)  # root 700 on the host: not readable
        for x,status in [('jp58-d561f472-v5','ROLLBACK_FAILED'),('preflight-narrow-20261112-2ce3ba0c-v3','DRAINED')]:
            (d/x).mkdir();(d/x/'state.json').write_bytes(c.raw_json({'attempt':x,'status':status}))
        for x in ['jp58-d561f472-v4.command.lock','jp58-d561f472-v5.command.lock','preflight-narrow-20261112-2ce3ba0c-v3.command.lock','sat-2f7dde62-r7.controller-lock']:(d/x).touch()
        try:
            with (d/'sat-2f7dde62-r7.controller-lock').open('r') as sat:
                fcntl.flock(sat,fcntl.LOCK_EX|fcntl.LOCK_NB)  # a SAT-style holder: still refused for the entries themselves
                rc,result=raw_cli(b,'preflight');reason=result['reason']
        finally:
            for x in unreadable:x.chmod(0o755)
        self.assertEqual(rc,2);self.assertTrue(reason.startswith('PEER_ENTRIES_REFUSED '),reason)
        want={'UNSEALED_ATTEMPT_PRESENT '+x for x in dirs+['jp58-d561f472-v5','preflight-narrow-20261112-2ce3ba0c-v3']}|{'UNSEALED_ATTEMPT_LOCK '+x for x in ['jp58-d561f472-v4.command.lock','jp58-d561f472-v5.command.lock','preflight-narrow-20261112-2ce3ba0c-v3.command.lock']}|{'UNKNOWN_DEPLOY_BACKUP_ENTRY sat-2f7dde62-r7.controller-lock'}
        self.assertEqual(set(reason[len('PEER_ENTRIES_REFUSED '):].split(' | ')),want)
        self.no_attempt(b,prior)
        # held by a running old controller of another attempt: refused even earlier, at the lock
        with (d/'preflight-narrow-20261112-2ce3ba0c-v3.command.lock').open('a') as held:
            fcntl.flock(held,fcntl.LOCK_EX|fcntl.LOCK_NB);self.assertEqual(raw_cli(b,'preflight')[1]['reason'],'PEER_ATTEMPT_LOCK_HELD preflight-narrow-20261112-2ce3ba0c-v3.command.lock')
    # JP-105 r2
    def test_66_rollback_never_treats_an_unknown_entry_as_history(self):
        d_cases=[('unsealed dir',lambda d:(d/'codex99').mkdir()),('other lock naming',lambda d:(d/'sat-x.controller-lock').touch()),
                 ('unsealed lock',lambda d:(d/'sat-y.command.lock').touch()),('stray file',lambda d:(d/'notes.txt').write_text('x'))]
        for name,make in d_cases:
            with self.subTest(case=name):
                b=cli_installed('jp105r2-unknown-'+name.replace(' ','-'),self.nine);self.blob_change(b);make(b.backup.parent)
                self.assertNotEqual(cli(b,'verify',expected=2)['reason'],'PEER_ATTEMPT_DRIFT')
                r=cli(b,'rollback',expected=2);obj=controller(b)
                # JP-105 r3: refused before the rollback even changes phase; nothing restored, no history recorded
                self.assertEqual(obj.s['status'],'INSTALLED');self.assertFalse(obj.s.get('peer_drift'));self.assertFalse(obj.s.get('restore_wrote'))
                self.assertTrue(any(k in r['reason'] for k in ('UNSEALED','UNKNOWN_DEPLOY_BACKUP_ENTRY')),r['reason'])
        # the prior attempt's lock replaced (new inode) is not "content": refused too
        b=cli_installed('jp105r2-lock-replaced',self.nine);lock=b.backup.parent/'p3-120da3cd-v9.command.lock';lock.unlink();lock.touch()
        cli(b,'verify',expected=2);r=cli(b,'rollback',expected=2);self.assertIn('PEER_DRIFT_NOT_PRIOR_CONTENT p3-120da3cd-v9.command.lock',r['reason'])
        self.assertFalse(controller(b).s.get('restore_wrote'))
    def test_67_package_identity_rechecked_at_every_cas(self):
        b=Fixture('jp105r2-identity');self.nine(b);pre=cli(b,'preflight');receipt=b.home/'p.json';receipt.write_bytes(c.raw_json(pre))
        self.assertEqual(cli(b,'backup','--arg',receipt)['status'],'BACKED_UP')
        own=b.backup;self.assertEqual(c.digest(own/'controller.py'),c.digest(c.HERE/'controller.py'))  # own copy accepted byte-identical
        # a package appearing after backup (copy of this package with a changed executable): the next CAS refuses before any stop
        pkg=b.home/'.local/share/copy/controller';pkg.mkdir(parents=True);shutil.copy(c.HERE/'seal.json',pkg/'seal.json');(pkg/'controller.py').write_bytes((c.HERE/'controller.py').read_bytes()+b'#')
        self.assertEqual(cli(b,'quiesce',expected=2)['reason'],'CONTROLLER_PACKAGE_IDENTITY '+str(pkg)+' bytes');self.assertFalse([e for e in b.events if e.get('systemctl',[''])[0]=='stop'])
        # a tampered copy inside deploy-backups is refused the same way
        b=Fixture('jp105r2-identity-backups');p=b.backup.parent/'p3-120da3cd-v9';(p/'seal.json').write_bytes(b'{"attempt":"p3-120da3cd-v9"}');(p/'controller.py').write_text('#')
        self.assertEqual(raw_cli(b,'preflight')[1]['reason'],'CONTROLLER_PACKAGE_IDENTITY '+str(p)+' bytes')
    def test_68_stop_gate_runs_after_the_expensive_checks(self):
        for name,late,want,g in [('tick',lambda b:b.rows['jcv-podcast-release.timer'].update(LastTriggerUSec='tick during CAS hashing'),'TIMER_TICK_SINCE_PREFLIGHT jcv-podcast-release.timer',{}),
                               ('job',lambda b:setattr(b,'jobs_live',['9 jcv-podcast@release.service start waiting']),'JOBS_QUEUED 1',{}),
                               ('busy',lambda b:setattr(b,'live',[4321]),'BUSY_BEFORE_QUIESCE',{}),
                               ('reserve',lambda b:setattr(b,'clock0',b.clock0-1400),'ROLLBACK_RESERVE_SHORT',dict(q=1450,i=1460,r=1470,end=1500,reserve=120))]:
            with self.subTest(case=name):
                b=Fixture('jp105r2-gate-'+name);real=c.Controller.cas
                def cas(obj,installed=False,b=b,late=late):
                    out=real(obj,installed);(late(b) if obj.s['status']=='BACKED_UP' else None);return out
                with patch.object(c.Controller,'cas',cas):r=self.session(b,expected=2,gates=self.gates(b,**g))
                self.assertEqual((r['status'],r['error']),('BACKED_UP',want))
                self.assertEqual([x['step'] for x in r['steps']],['backup']);self.assertFalse([e for e in b.events if e.get('systemctl',[''])[0]=='stop'])
    def test_69_session_install_failure_keeps_the_resume_unchanged_path(self):
        b=Fixture('jp105r2-session-install');self.nine(b)
        with writes_refused(b):r=self.session(b,expected=2)
        obj=controller(b);self.assertEqual(r['status'],'ROLLBACK_FAILED')
        self.assertEqual([x['action'] for x in obj.s['error_history']],['session:install','session:rollback'])
        self.assertTrue(obj.s.get('install_failed_after_start'));self.assertEqual(census(b,obj),ALL_BASE)
        self.allowed(b,verify_first=False);self.assertEqual(cli(b,'resume-unchanged')['status'],'RESUMED_UNCHANGED')
        # exact label only: a session verify failure never qualifies
        b=Fixture('jp105r2-session-verify-only');self.nine(b);b.fail_receiver=True;r=self.session(b,expected=2)
        self.assertEqual(r['status'],'ROLLBACK_FAILED');self.assertIn('UNCHANGED_',cli(b,'status')['resume_unchanged']['reason'])
    # JP-105 r3
    def test_70_rollback_from_backed_up_refuses_unknown_entries_before_any_stop(self):
        for name,make in [('unsealed dir',lambda d:(d/'codex99').mkdir()),('other lock naming',lambda d:(d/'sat-x.controller-lock').touch()),
                          ('unsealed lock',lambda d:(d/'sat-y.command.lock').touch()),('stray file',lambda d:(d/'notes.txt').write_text('x'))]:
            with self.subTest(case=name):
                b=Fixture('jp105r3-backed-'+name.replace(' ','-'));self.nine(b);pre=cli(b,'preflight');receipt=b.home/'p.json';receipt.write_bytes(c.raw_json(pre))
                self.assertEqual(cli(b,'backup','--arg',receipt)['status'],'BACKED_UP');make(b.backup.parent)
                r=cli(b,'rollback',expected=2);obj=controller(b)
                self.assertTrue(any(k in r['reason'] for k in ('UNSEALED','UNKNOWN_DEPLOY_BACKUP_ENTRY')),r['reason'])
                self.assertEqual(obj.s['status'],'BACKED_UP');self.assertNotIn('drain_started',obj.s)
                self.assertFalse([e for e in b.events if e.get('systemctl',[''])[0]=='stop'])
                self.assertTrue(all(b.rows[n]['ActiveState']=='active' for n in obj.s['active_timers']))
        # sealed prior content changed at BACKED_UP: recorded, rollback proceeds as before
        b=Fixture('jp105r3-backed-prior');self.nine(b);pre=cli(b,'preflight');receipt=b.home/'p.json';receipt.write_bytes(c.raw_json(pre))
        cli(b,'backup','--arg',receipt);self.blob_change(b);r=cli(b,'rollback');self.assertEqual((r['status'],r['peer_drift']),('ROLLED_BACK',1))
    def test_71_last_queries_eating_the_deadline_or_reserve_never_reach_the_stop(self):
        for name,g,shift,want in [('deadline',{},700,'QUIESCE_DEADLINE_PASSED'),('reserve',dict(q=1450,i=1460,r=1470,end=1500,reserve=120),1400,'ROLLBACK_RESERVE_SHORT')]:
            with self.subTest(case=name):
                b=Fixture('jp105r3-gate-'+name);real=c.Controller.pre_quiesce;calls=[]
                def slow(obj,b=b,shift=shift):
                    out=real(obj);calls.append(1)
                    if len(calls)==2:b.clock0-=shift  # the in-gate queries take this long
                    return out
                with patch.object(c.Controller,'pre_quiesce',slow):r=self.session(b,expected=2,gates=self.gates(b,**g))
                self.assertEqual((r['status'],r['error'],len(calls)),('BACKED_UP',want,2))
                self.assertFalse([e for e in b.events if e.get('systemctl',[''])[0]=='stop'])
    # JP-105 r4
    def test_72_slow_durable_write_before_stop_withdraws_without_stopping(self):
        for name,g,shift,want in [('deadline',{},700,'QUIESCE_DEADLINE_PASSED'),('reserve',dict(q=1450,i=1460,r=1470,end=1500,reserve=120),1400,'ROLLBACK_RESERVE_SHORT')]:
            with self.subTest(case=name):
                b=Fixture('jp105r4-fsync-'+name);real=c.Controller.phase
                def slow(obj,phase,b=b,shift=shift):
                    out=real(obj,phase)
                    if phase=='DRAINING':b.clock0-=shift  # the state file and directory fsync took this long
                    return out
                with patch.object(c.Controller,'phase',slow):r=self.session(b,expected=2,gates=self.gates(b,**g))
                obj=controller(b)
                self.assertEqual((r['status'],r['error']),('BACKED_UP',want));self.assertEqual([x['step'] for x in r['steps']],['backup'])
                self.assertFalse([e for e in b.events if e.get('systemctl',[''])[0]=='stop']);self.assertTrue(all(b.rows[n]['ActiveState']=='active' for n in obj.s['active_timers']))
                self.assertNotIn('drain_started',obj.s);self.assertEqual(obj.s['quiesce_withdrawn']['reason'],want)
                self.assertEqual([x['action'] for x in obj.s['error_history']],['session:quiesce'])
                # the recovery view still reads: status works, nothing qualifies for resume-unchanged, the backup still CAS-checks
                told=cli(b,'status');self.assertEqual((told['status'],told['resume_unchanged']['allowed']),('BACKED_UP',False));obj.cas()
        # unchanged normal path: a write within budget still stops and deploys
        b=Fixture('jp105r4-fsync-ok');self.nine(b);r=self.session(b)
        self.assertEqual(r['status'],'DEPLOYED_VERIFIED');self.assertIn('seconds_to_window_end',controller(b).s['quiesce_clock_after_write'])
    # JP-105 r5
    def test_73_stop_intent_write_failure_or_interruption_never_counts_as_stopped(self):
        class Killed(BaseException):pass  # stands in for the process dying at that point: nothing after it runs
        no_stop=lambda b:self.assertFalse([e for e in b.events if e.get('systemctl',[''])[0]=='stop'])
        on_disk=lambda b:c.load(b.backup/'state.json')
        real_phase=c.Controller.phase;real_save=c.Controller.save
        # (1) the DRAINING write fails before it lands, or lands and its fsync then fails, after eating the budget
        for name,lands in [('write-fails',False),('fsync-fails',True)]:
            with self.subTest(case=name):
                b=Fixture('jp105r5-'+name)
                def phase(obj,ph,b=b,lands=lands):
                    if ph=='DRAINING':
                        b.clock0-=700
                        if lands:real_phase(obj,ph)
                        raise OSError(5,'Input/output error')
                    return real_phase(obj,ph)
                with patch.object(c.Controller,'phase',phase):r=self.session(b,expected=2)
                no_stop(b);self.assertEqual((r['status'],r['steps'][-1]['step']),('BACKED_UP','backup'));self.assertNotIn('stop_unconfirmed',r)
                st=on_disk(b);self.assertEqual(st['status'],'BACKED_UP');self.assertNotIn('drain_started',st);self.assertNotIn('stop_intent',st)
                self.assertIn('Input/output error',st['quiesce_withdrawn']['reason']);self.assertEqual([x['action'] for x in st['error_history']],['session:quiesce'])
                self.assertTrue(all(b.rows[n]['ActiveState']=='active' for n in st['active_timers']))
        # (2) DRAINING lands, then every later write fails too: the disk keeps the intent, flagged, and nothing acts on it
        b=Fixture('jp105r5-all-writes-fail');broken=[]
        def phase(obj,ph):
            out=real_phase(obj,ph)
            if ph=='DRAINING':broken.append(1);raise OSError(28,'No space left on device')
            return out
        def save(obj):
            if broken:raise OSError(28,'No space left on device')
            return real_save(obj)
        with patch.object(c.Controller,'phase',phase),patch.object(c.Controller,'save',save):cli(b,'session','--arg',self.receipt(b),*self.gates(b),expected=2)
        no_stop(b);st=on_disk(b);self.assertEqual((st['status'],st.get('stop_intent'),st.get('stop_sent')),('DRAINING',True,None))
        told=cli(b,'status');self.assertEqual((told['status'],told.get('stop_unconfirmed')),('DRAINING',True))
        # (3) the process dies after DRAINING is durable, before the stop: same identifiable state, nothing sent
        b=Fixture('jp105r5-killed-before-stop')
        def die(obj,ph):
            out=real_phase(obj,ph)
            if ph=='DRAINING':raise Killed()
            return out
        with patch.object(c.Controller,'phase',die),self.assertRaises(Killed):cli(b,'session','--arg',self.receipt(b),*self.gates(b))
        no_stop(b);told=cli(b,'status');self.assertEqual((told['status'],told.get('stop_unconfirmed')),('DRAINING',True))
        # (4) the stop call itself fails (sent or not unknown): no automatic rollback, flagged for the owner
        b=Fixture('jp105r5-stop-call-fails');real_ctl=b.ctl
        def ctl(*args):
            if args[0]=='stop':raise RuntimeError('COMMAND_FAILED systemctl exit=1')
            return real_ctl(*args)
        b.ctl=ctl;r=self.session(b,expected=2)
        self.assertEqual((r['status'],r.get('stop_unconfirmed'),[x['step'] for x in r['steps']]),('DRAINING',True,['backup']))
        st=on_disk(b);self.assertNotIn('stop_sent',st);self.assertNotIn('rollback',[x['action'] for x in st['error_history']])
        self.assertEqual(cli(b,'status').get('stop_unconfirmed'),True)
        # (5) the real-stop contract is unchanged: stop_sent recorded, a later failure still rolls back in the same session
        b=Fixture('jp105r5-real-stop');self.nine(b);calls=[];real_verify=b.verify
        def flaky(expected):
            calls.append(1)
            if len(calls)==1:raise RuntimeError('SYNTHETIC_VERIFY_FAILURE')
            return real_verify(expected)
        b.verify=flaky;r=self.session(b,expected=2)
        self.assertEqual((r['status'],r['steps'][-1]['step']),('ROLLED_BACK','rollback'));self.assertTrue(controller(b).s['stop_sent'])
    def test_74_jp107_every_writing_command_needs_the_shared_deploy_lock_from_its_sealed_wrapper(self):
        # Without the proven ancestor hold nothing is created: no command lock, no state, no backup dir content.
        b=Fixture('jp107-no-shared-lock');b.shared_status='UNPROVEN'
        before=sorted(str(x) for x in b.backup.parent.rglob('*')) if b.backup.parent.exists() else []
        for action in ('preflight','session','rollback','restore','observe'):
            rc,result=raw_cli(b,action);self.assertEqual(rc,2);self.assertEqual(result['reason'],'SHARED_DEPLOY_LOCK_NOT_HELD UNPROVEN',action)
        after=sorted(str(x) for x in b.backup.parent.rglob('*')) if b.backup.parent.exists() else []
        self.assertEqual(before,after);self.assertFalse((b.backup.parent/(c.ATTEMPT+'.command.lock')).exists())
        # Under the hold, an ABSENT lock means it vanished: observation stops, a baseline is never taken.
        b,obj=prepared('jp107-lock-vanished');obj.quiesce();b.lock_status='ABSENT'
        with self.assertRaisesRegex(RuntimeError,'UNKNOWN_OR_DEAD_LOCK_STOP'):controller(b).observe()
        b.lock_status='SELF_HELD';obj=controller(b);obj.observe();self.assertEqual(obj.s['status'],'DRAINED')
    def test_75_jp107_sealed_shared_lock_tools_and_narrow_process_exclusion(self):
        seal=c.load(c.HERE/'seal.json')
        for name in c.SHARED_FILES:self.assertEqual(seal['artifacts']['shared-deploy-lock/'+name],c.digest(c.HERE/'shared-deploy-lock'/name))
        self.assertEqual(c.SHARED,c.HERE/'shared-deploy-lock')
        # Only the exact excluded pids leave the process checks; a look-alike holder elsewhere still counts.
        d=P(tempfile.mkdtemp());script=d/'deploy-staged.mjs';script.write_text('setTimeout(()=>{},20000)\n')
        node=shutil.which('node')
        if not node:self.skipTest('node required')
        proc=subprocess.Popen([node,str(script)])
        try:
            deadline=time.time()+5
            while proc.pid not in c.holder_processes() and time.time()<deadline:time.sleep(0.05)
            self.assertIn(proc.pid,c.holder_processes());self.assertNotIn(proc.pid,c.holder_processes(frozenset({proc.pid})))
        finally:proc.kill();proc.wait()
    def real_wrapper_setup(self,b,vectors):
        """Registry (exact allowed vectors) + root-written anchor for this root-owned package; returns a runner that
        executes one action in a fresh process under its own real wrapper (new lock pid/inode every time)."""
        import pickle
        node=shutil.which('node');self.assertTrue(node)
        state=b.home/'fixture.pickle';driver=b.home/'driver.py';driver.write_text(DRIVER);driver.chmod(0o600)
        spec=lambda p:{'path':str(p),'type':'file','sha256':c.digest(p),'mode':format(p.stat().st_mode&0o7777,'04o'),'uid':p.stat().st_uid}
        reg={'schema':'jp107-shared-deploy-lock-registry/v2','synthetic':True,'runtime_root':os.path.realpath(b.root),'lock_owner_uid':os.getuid(),
             'production_lock_module_sha256':c.digest(b.root/'podcast/tools/lib/production-lock.mjs'),'package_dir':os.path.realpath(c.HERE),
             'python':os.path.realpath(sys.executable),'node':os.path.realpath(node),'node_sha256':c.digest(P(os.path.realpath(node))),
             'retained':[{'id':c.CONTROLLER_ENTRY,'argv':[os.path.realpath(sys.executable),'-B',str(driver)],'cwd':os.path.realpath(c.HERE),
                          'files':[spec(driver)],'dependencies':[],'allowed_args':[[str(state),*v] for v in vectors]}],
             'retire_batches':[],'preserved':[],'timers':[]}
        data=json.dumps(reg,sort_keys=True).encode();registry=b.home/'registry.json';registry.write_bytes(data)
        anchor=write_anchor(data,c.digest(c.HERE/'seal.json'));self.addCleanup(remove_anchor,anchor)
        with open(state,'wb') as f:pickle.dump(b,f)
        env={**os.environ,'JP8_FIXTURE_RUN':RUN_ID}
        def parse(r,action):
            status=[json.loads(x) for x in r.stderr.splitlines() if x.startswith('{"tool":"jp107-deploy-staged"')]
            out=[json.loads(x) for x in r.stdout.splitlines() if x.startswith('{"rc"')]
            return {'action':action,'wrapper_rc':r.returncode,'status':status,'out':out,'stderr_tail':r.stderr[-600:]}
        def run(*a,argv=None):
            cmd=argv or [node,str(c.SHARED/'deploy-staged.mjs'),'--registry',str(registry),'--entry',c.CONTROLLER_ENTRY,'--',str(state),*a]
            r=parse(subprocess.run(cmd,cwd=c.HERE,env=env,capture_output=True,text=True,timeout=600),(a or cmd[-1:])[0])
            if r['action']=='preflight' and r['out']:(b.home/'pre.json').write_bytes(c.raw_json(r['out'][0]['result']))
            print(json.dumps({'jp107_real_wrapper_run':{k:v for k,v in r.items() if k!='stderr_tail'},'argv':cmd},default=str),flush=True)
            return r
        def load():
            with open(state,'rb') as f:return pickle.load(f)
        return run,load,registry
    @contextlib.contextmanager
    def real_wrapper_serial(self):
        """Real /proc holder checks see the whole machine: two real-wrapper tests in parallel workers would see each
        other's wrapper as a busy holder.  They take turns."""
        with open(os.path.join(tempfile.gettempdir(),'jp107-real-wrapper-tests.lock'),'a') as f:
            fcntl.flock(f,fcntl.LOCK_EX);yield
    def in_root_owned_install(self,name):
        """The wrapper/controller only accept the owner-approved root-owned install (11/28 23:5x).  A package built
        in a temp dir is installed that way via sudo and this very test re-run from there (same RUN_ID)."""
        if c.root_owned_chain(c.HERE/'seal.json'):return False
        base=P('/opt/jcv-podcast-jp107-test')/(RUN_ID+'-'+str(time.time_ns()))
        sh=lambda *a:subprocess.run(['sudo','-n',*a],check=True)
        try:
            sh('install','-d','-o','root','-g','root','-m','0755','/opt/jcv-podcast-jp107-test',str(base))
            sh('cp','-R',str(c.HERE),str(base/'controller'));sh('chown','-R','root:root',str(base/'controller'))
            sh('find',str(base/'controller'),'-type','d','-exec','chmod','0555','{}','+');sh('find',str(base/'controller'),'-type','f','-exec','chmod','0444','{}','+')
            sh('install','-d','-o',str(os.getuid()),'-g',str(os.getgid()),'-m','0700',str(base/'fixtures'),str(base/'receipts'))
            with self.real_wrapper_serial():
                r=subprocess.run([sys.executable,'-B','-m','unittest','-v','test_controller.Scenarios.'+name],cwd=base/'controller',
                                 env={**os.environ,'JP8_FIXTURE_RUN':RUN_ID,'PYTHONDONTWRITEBYTECODE':'1','JP107_SERIAL_HELD':'1'},capture_output=True,text=True,timeout=1500)
            print(r.stdout,flush=True)
            self.assertTrue(r.returncode==0 and 'OK' in r.stderr and 'skipped' not in r.stderr,r.stderr[-3000:])
        finally:
            subprocess.run(['sudo','-n','rm','-rf',str(base)],check=False)
        return True
    def test_76_jp107_real_wrapper_preflight_then_session_and_failure_recovery(self):
        if not (sudo_ok() and shutil.which('node') and os.path.isdir('/proc/self/fd')):self.skipTest('needs Linux /proc, node and passwordless sudo for the root-written trust anchor (not verified here)')
        if self.in_root_owned_install('test_76_jp107_real_wrapper_preflight_then_session_and_failure_recovery'):return
        with (contextlib.nullcontext() if os.environ.get('JP107_SERIAL_HELD') else self.real_wrapper_serial()):self.real_76()
    def real_76(self):
        for label,fail in (('normal',False),('verify_failure_rolls_back',True)):
            with self.subTest(case=label):
                b=RealLockFixture('jp107-real-'+label);b.fail_once=fail
                gates=self.gates(b);receipt=str(b.home/'pre.json')
                run,load,_=self.real_wrapper_setup(b,[['preflight'],['session','--arg',receipt,*gates]])
                runs=[run('preflight'),run('session','--arg',receipt,*gates)];b=load()
                pre,ses=runs
                self.assertEqual((pre['wrapper_rc'],pre['out'][0]['result']['status']),(0,'PREFLIGHT_READY'),pre['stderr_tail'])
                held=[x['pid'] for r in runs for x in r['status'] if x['status']=='LOCK_HELD'];self.assertEqual(len(set(held)),2,'two wrappers, two lock holders')
                self.assertTrue(all(r['status'][-1]['status']=='LOCK_RELEASED' and any(x['status']=='CHAIN_DRAINED' for x in r['status']) for r in runs))
                want=('DEPLOYED_VERIFIED',0) if not fail else ('ROLLED_BACK',2)
                self.assertEqual((ses['out'][0]['result']['status'],ses['out'][0]['rc']),want,ses['stderr_tail'])
                self.assertFalse((b.root/c.COMMON_LOCK_REL).exists())
                self.assertTrue(all(v.get('ActiveState')=='active' for n,v in b.rows.items() if n.endswith('.timer')),'six timers active again')
                before=tree(b.backup.parent)
                told=cli(b,'status');self.assertEqual(told['status'],want[0])
                self.assertEqual(before,tree(b.backup.parent))
    def test_78_jp107_status_hint_is_the_exact_command_the_real_wrapper_accepts(self):
        # Install refused before any write (advisory lock busy) inside a real-wrapper session; the read-only status
        # (no wrapper) given the anchored registry prints a command; that exact argv, run as is, resumes unchanged.
        if not (sudo_ok() and shutil.which('node') and os.path.isdir('/proc/self/fd')):self.skipTest('needs Linux /proc, node and passwordless sudo for the root-written trust anchor (not verified here)')
        if self.in_root_owned_install('test_78_jp107_status_hint_is_the_exact_command_the_real_wrapper_accepts'):return
        with (contextlib.nullcontext() if os.environ.get('JP107_SERIAL_HELD') else self.real_wrapper_serial()):self.real_78()
    def real_78(self):
        # install's first temp file is refused (as test_69), inside the session run by the real wrapper
        b=RealLockFixture('jp107-real-hint');self.nine(b);b.refuse_install_writes=True;gates=self.gates(b);receipt=str(b.home/'pre.json')
        run,load,registry=self.real_wrapper_setup(b,[['preflight'],['session','--arg',receipt,*gates],['resume-unchanged']])
        self.assertEqual(run('preflight')['out'][0]['result']['status'],'PREFLIGHT_READY')
        ses=run('session','--arg',receipt,*gates)
        self.assertEqual((ses['out'][0]['rc'],ses['out'][0]['result']['status']),(2,'ROLLBACK_FAILED'),ses['stderr_tail']);b=load()
        b.refuse_install_writes=False
        import pickle
        with open(b.home/'fixture.pickle','wb') as f:pickle.dump(b,f)
        before=tree(b.backup.parent)
        told=cli(b,'status','--arg',registry)['resume_unchanged']
        self.assertEqual(before,tree(b.backup.parent),'status wrote nothing')
        self.assertTrue(told['allowed'],told);no=cli(b,'status')['resume_unchanged']
        self.assertEqual((no['allowed'],no.get('conditions_met')),(False,True),'without an anchored registry: no runnable command, not allowed')
        # An anchored registry (same seal) naming another copy of the package: the wrapper would refuse
        # (WRAPPER_NOT_FROM_PACKAGE), so the hint is not runnable and not allowed.
        copy=b.home/'other-copy'/'controller';shutil.copytree(c.HERE,copy)
        other=json.loads(registry.read_bytes());other['package_dir']=os.path.realpath(copy)
        data=json.dumps(other,sort_keys=True).encode();reg2=b.home/'registry-other.json';reg2.write_bytes(data)
        self.addCleanup(remove_anchor,write_anchor(data,c.digest(c.HERE/'seal.json')))
        elsewhere=cli(b,'status','--arg',reg2)['resume_unchanged']
        self.assertEqual(elsewhere['allowed'],False);self.assertIn('REGISTRY_PACKAGE_DIR_IS_NOT_THIS_PACKAGE',elsewhere['reason'])
        # A path alias of this very package (symlink): the wrapper requires the registry value itself to be the
        # physical path (PACKAGE_NOT_PHYSICAL), so the hint applies the same rule and is not allowed.
        alias=b.home/'alias-controller';alias.symlink_to(os.path.realpath(c.HERE))
        other['package_dir']=str(alias);data=json.dumps(other,sort_keys=True).encode();reg3=b.home/'registry-alias.json';reg3.write_bytes(data)
        self.addCleanup(remove_anchor,write_anchor(data,c.digest(c.HERE/'seal.json')))
        aliased=cli(b,'status','--arg',reg3)['resume_unchanged']
        self.assertEqual(aliased['allowed'],False);self.assertIn('REGISTRY_PACKAGE_DIR_NOT_PHYSICAL',aliased['reason'])
        # An anchored registry without node_sha256 (required by the wrapper's registry load): not runnable, not allowed.
        bare=json.loads(registry.read_bytes());del bare['node_sha256']
        data=json.dumps(bare,sort_keys=True).encode();reg4=b.home/'registry-no-node-sha.json';reg4.write_bytes(data)
        self.addCleanup(remove_anchor,write_anchor(data,c.digest(c.HERE/'seal.json')))
        incomplete=cli(b,'status','--arg',reg4)['resume_unchanged']
        self.assertEqual(incomplete['allowed'],False);self.assertIn('REGISTRY_INCOMPLETE_FOR_WRAPPER node_sha256',incomplete['reason'])
        r0=run(argv=[told['argv'][0],told['argv'][1],'--registry',str(reg4),'--entry',c.CONTROLLER_ENTRY,'--',*told['argv'][7:]])
        self.assertEqual((r0['wrapper_rc'],r0['status'][0].get('code')),(65,'REGISTRY_NODE_SHA256'),'the wrapper indeed refuses it')
        # lock_owner_uid beyond JavaScript's safe integers (Number.isSafeInteger false in the wrapper): same verdict.
        huge=json.loads(registry.read_bytes());huge['lock_owner_uid']=2**53+1
        data=json.dumps(huge,sort_keys=True).encode();reg5=b.home/'registry-huge-uid.json';reg5.write_bytes(data)
        self.addCleanup(remove_anchor,write_anchor(data,c.digest(c.HERE/'seal.json')))
        big=cli(b,'status','--arg',reg5)['resume_unchanged']
        self.assertEqual(big['allowed'],False);self.assertIn('REGISTRY_INCOMPLETE_FOR_WRAPPER lock_owner_uid',big['reason'])
        r5=run(argv=[told['argv'][0],told['argv'][1],'--registry',str(reg5),'--entry',c.CONTROLLER_ENTRY,'--',*told['argv'][7:]])
        self.assertEqual((r5['wrapper_rc'],r5['status'][0].get('code')),(65,'REGISTRY_OWNER'),'the wrapper indeed refuses it')
        for v,ok in ((1000,True),(1000.0,True),(True,False),(1000.5,False),(2**53-1,True),(2**53,False),('1000',False)):
            self.assertEqual(c.js_safe_integer(v),ok,v)
        self.assertEqual(told['argv'][1],str(P(os.path.realpath(c.HERE))/'shared-deploy-lock/deploy-staged.mjs'))
        r=run(argv=told['argv'])
        self.assertEqual((r['wrapper_rc'],r['out'][0]['result']['status']),(0,'RESUMED_UNCHANGED'),r['stderr_tail'])
        self.assertEqual(r['status'][-1]['status'],'LOCK_RELEASED')
    def test_77_jp107_status_is_read_only_and_points_at_the_locked_entry(self):
        b=Fixture('jp107-status-ro');parent=b.backup.parent
        before=sorted(str(p) for p in parent.rglob('*')) if parent.exists() else None
        rc,result=raw_cli(b,'status');self.assertEqual((rc,result['reason']),(2,'NO_ATTEMPT'))
        self.assertEqual(before,sorted(str(p) for p in parent.rglob('*')) if parent.exists() else None)
        self.assertFalse((parent/(c.ATTEMPT+'.command.lock')).exists())
        # A state where resume-unchanged is allowed (install failed before any write), judged by the read-only
        # status without the shared lock (ABSENT): the hint is present and points at the wrapper-protected entry.
        b=Fixture('jp107-status-hint');inactive='jcv-podcast-biaotai-preview.timer';b.rows[inactive].update(ActiveState='inactive',NextElapseUSecRealtime='n/a')
        pre=cli(b,'preflight');receipt=b.home/'preflight.json';receipt.write_bytes(c.raw_json(pre));cli(b,'backup','--arg',receipt);cli(b,'quiesce');cli(b,'observe')
        with (b.root/'podcast/data/drive-receive.lock').open('r+') as held:
            fcntl.flock(held,fcntl.LOCK_EX|fcntl.LOCK_NB);cli(b,'install',expected=2)
        b.lock_status='ABSENT';before=tree(b.backup.parent)
        told=cli(b,'status')['resume_unchanged']
        self.assertEqual(before,tree(b.backup.parent))
        self.assertEqual((told['allowed'],told.get('conditions_met')),(False,True),told)
        self.assertIn('NO_REGISTRY_GIVEN',told['reason'])  # a runnable command needs an anchored registry: test_78
        b.lock_status='LIVE';told=cli(b,'status')['resume_unchanged'];self.assertFalse(told['allowed'] or told.get('conditions_met'),'someone else holds the lock: busy')
        b.lock_status='SELF_HELD';self.assertEqual(cli(b,'resume-unchanged')['status'],'RESUMED_UNCHANGED')
    def receipt(self,b):
        pre=cli(b,'preflight');p=b.home/('pre-'+str(time.time_ns())+'.json');p.write_bytes(c.raw_json(pre));return p

def run_from_repo():
    """The repo holds sources only: build the sealed package from Git in a temp dir, then run every test there, each in its own process."""
    import build_package, concurrent.futures, tempfile
    names=unittest.defaultTestLoader.getTestCaseNames(Scenarios);jobs=min(4,os.cpu_count() or 1);began=time.time()
    with tempfile.TemporaryDirectory(prefix='prod-controller-',ignore_cleanup_errors=True) as tmp:
        package=P(tmp).resolve()/'controller';print('package from Git, seal.json',build_package.build(package),flush=True)
        env={**os.environ,'JP8_FIXTURE_RUN':'repo'}
        def one(name):
            t=time.time();r=subprocess.run([sys.executable,'-m','unittest','-v','test_controller.Scenarios.'+name],cwd=package,env=env,capture_output=True,text=True,timeout=900)
            return name,r.returncode==0 and 'Ran 1 test' in r.stderr,'OK (skipped=1)' in r.stderr,time.time()-t,r.stdout+r.stderr
        failed=skipped=0
        with concurrent.futures.ThreadPoolExecutor(jobs) as pool:
            for name,ok,skip,seconds,text in pool.map(one,names):
                failed+=not ok;skipped+=skip;print(f'{name} ... {"skipped" if skip else "ok" if ok else "FAIL"} ({seconds:.1f}s)',flush=True)
                if not ok:print(text,flush=True)
    print(f'Ran {len(names)} tests in {time.time()-began:.1f}s with {jobs} processes: {len(names)-failed-skipped} passed, {skipped} skipped, {failed} failed',flush=True)
    return 1 if failed or not names else 0

if __name__=='__main__':
    if (c.HERE/'seal.json').is_file():unittest.main(verbosity=2)
    else:sys.exit(run_from_repo())
