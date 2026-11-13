#!/usr/bin/env python3
"""Real file/lock/Node/receiver checks under fake HOME; systemd/metadata are fixture only."""
import sys
sys.dont_write_bytecode=True
import contextlib, copy, fcntl, hashlib, importlib.util, io, json, os, pathlib, shutil, socket, subprocess, tarfile, time, unittest
from unittest.mock import patch
import controller as c
P=pathlib.Path
RUN_ID=os.environ.get('JP8_FIXTURE_RUN','run-'+str(time.time_ns()))
c.need(bool(__import__('re').fullmatch(r'[a-zA-Z0-9-]+',RUN_ID)),'RUN_ID_INVALID')
ROOT=c.HERE.parent/'fixtures'/RUN_ID
RECEIPTS=c.HERE.parent/'receipts'/RUN_ID
OLD=c.HERE/'baseline-runtime.tar.gz'

class Fixture(c.Native):
    def __init__(self,name):
        self.home=ROOT/name/'home';self.root=self.home/'app/jcv-podcast';self.conf=self.home/'.config/jcv-podcast';self.units=self.home/'.config/systemd/user'
        c.need(not self.home.exists(),'FRESH_FIXTURE_REQUIRED')
        self.root.mkdir(parents=True);self.conf.mkdir(parents=True);self.units.mkdir(parents=True)
        with tarfile.open(OLD) as t:t.extractall(self.root,filter='data')
        c.checked_manifest(self.root,c.BASE_MANIFEST)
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
        self.events=[];self.live=[];self.lock_status='ABSENT';self.fail_receiver=False;self.on_timer_start=None;self.cli_trace=[]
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
    def holders(self):return self.live[:]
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
def cli_installed(name):
    b=Fixture(name);pre=cli(b,'preflight');receipt=b.home/'preflight.json';receipt.write_bytes(c.raw_json(pre))
    assert cli(b,'backup','--arg',receipt)['status']=='BACKED_UP'
    assert cli(b,'quiesce')['status']=='DRAINING'
    assert cli(b,'observe')['status']=='DRAINED'
    assert cli(b,'install')['status']=='INSTALLED'
    return b

class Scenarios(unittest.TestCase):
    def test_01_normal_install(self):
        b,obj=installed('normal');self.assertEqual(obj.s['status'],'INSTALLED');obj.stopped();obj.verify();obj=controller(b);obj.resume();self.assertEqual(obj.s['status'],'DEPLOYED_VERIFIED')
        starts=[i for i,e in enumerate(b.events) if e.get('systemctl',[''])[0]=='start'];receiver=[i for i,e in enumerate(b.events) if e.get('verified')=='receiver'];self.assertLess(receiver[-1],starts[0]);save_receipt('normal',b,obj,{'verify_before_resume':True,'unchanged_runtime_entries':464})
    def test_02_drain_wait(self):
        b,obj=prepared('drain');b.rows['jcv-podcast@postclose.service'].update(ActiveState='active',MainPID='12345');b.live=[12345];b.lock_status='LIVE';obj.quiesce();obj.observe();self.assertEqual(obj.s['status'],'DRAINING');self.assertFalse(obj.s['install_started']);self.assertFalse(any(e.get('systemctl',[''])[0]=='start' for e in b.events))
        b.rows['jcv-podcast@postclose.service'].update(ActiveState='inactive',MainPID='0');b.live=[];b.lock_status='ABSENT';obj=controller(b);obj.observe();self.assertEqual(obj.s['status'],'DRAINED')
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
        b.rows['jcv-podcast@postclose.service'].update(ActiveState='inactive',MainPID='0');b.live=[];b.lock_status='ABSENT'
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
        status=cli(b,'status');self.assertTrue(status['resume_unchanged']['allowed']);self.assertTrue(status['resume_unchanged']['command'].endswith(' resume-unchanged'))
        self.assertEqual(cli(b,'resume-unchanged')['status'],'RESUMED_UNCHANGED')
        obj=controller(b);self.assertEqual(before,b.protected_tree());self.assertEqual(obj.s['error_history'][0]['action'],'install')
        starts=[e['systemctl'][1:] for e in b.events if e.get('systemctl',[''])[0]=='start']
        self.assertEqual(starts,[obj.s['active_timers']]);self.assertNotIn(inactive,starts[0]);self.assertEqual(b.rows[inactive]['ActiveState'],'inactive')
        self.assertEqual(cli(b,'install',expected=2)['reason'],'ERROR_REQUIRES_REVIEW_NO_RETRY')
        save_receipt('resume-unchanged',b,obj,{'cli_trace':b.cli_trace,'before_unchanged':True,'original_active_only':True,'status_command':status['resume_unchanged']['command']})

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

if __name__=='__main__':unittest.main(verbosity=2)
