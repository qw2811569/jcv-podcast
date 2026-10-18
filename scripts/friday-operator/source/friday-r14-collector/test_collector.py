"""SYNTHETIC tests: actual tmpfs files/git; injected metadata/systemd/proc."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

import native_collector as c


def sha(data): return hashlib.sha256(data).hexdigest()


class Fixture(c.NativeBackend):
    native = False
    def __init__(self, base):
        self.repo = base / 'repo'; self.repo.mkdir()
        self.home = base / 'home'; self.home.mkdir()
        self.proc = base / 'proc'; self.proc.mkdir(); (self.proc/'locks').write_text('')
        self.cgroup = base / 'cgroup'; self.cgroup.mkdir()
        self.unit_dirs = (base / 'units',); self.unit_dirs[0].mkdir()
        self.calls = []; self.wrong = False; self.after = None
        self.expected_protected = {}
        for rel in c.PROTECTED:
            p=self.repo/rel; p.parent.mkdir(parents=True,exist_ok=True); p.write_bytes(b'preserved')
            self.expected_protected[rel]=sha(b'preserved')
        (self.repo/'podcast/.tmp').mkdir(parents=True)
        (self.repo/'podcast/ep65/empty').mkdir(parents=True)
        (self.repo/'source.py').write_bytes(b'pass\n')
        (self.repo/'manifest.json').write_text(json.dumps({'files':[{'path':'source.py','sha256':sha(b'pass\n')}]}))
        (self.repo/'.podcast-local.json').write_bytes(b'{"token":"DO_NOT_EXPORT"}')
        self.pin = self.unit_dirs[0]/'runtime-pin.conf'
        self.pin.write_text('Environment=PODCAST_VM_MANIFEST_SHA256='+sha((self.repo/'manifest.json').read_bytes())+'\nEnvironment=PODCAST_VM_CONFIG_SHA256='+sha((self.repo/'.podcast-local.json').read_bytes())+'\n')
        for args in [('init','-q'),('config','user.name','fixture'),('config','user.email','fixture@example.invalid'),('add','.'),('commit','-qm','fixture'),('remote','add','origin',c.ORIGIN)]:
            subprocess.run(['git',*args],cwd=self.repo,check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        self.head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=self.repo).decode().strip()
    def identity(self):
        self.calls.append('identity')
        return dict(c.IDENTITY, name='jcv-code-dev') if self.wrong else dict(c.IDENTITY)
    def root_check(self): self.calls.append('root')
    def run(self, kind, *args):
        self.calls.append(kind)
        if kind.startswith('git-'): return self.execute(self.command(kind,*args),drop=False)
        if kind=='shared': return json.dumps({'status':'PASS','revision':79,'stateSha256':'a'*64}).encode()
        if kind in ('unit-list','unit-files'): return b''
        if kind=='unit-env': return self.pin.read_bytes().replace(b'Environment=',b'').replace(b'\n',b' ')
        if kind=='unit-show':
            unit=args[0]
            absent='friday-cards-deadline.timer' in unit
            d={k:'' for k in c.PROPS}
            d.update(LoadState='not-found' if absent else 'loaded',ActiveState='inactive',SubState='dead',UnitFileState='disabled',MainPID='0',ControlGroup='',InvocationID='',FragmentPath='',DropInPaths='',Result='success',LastTriggerUSec='n/a')
            return '\n'.join(k+'='+v for k,v in d.items()).encode()
        raise AssertionError(kind)
    def boundary(self, stage):
        if self.after and stage=='after-first': self.after(); self.after=None


class CollectorTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(dir='/dev/shm'); self.addCleanup(self.tmp.cleanup)
        self.b=Fixture(Path(self.tmp.name))
        self.doc={'repo':str(self.b.repo),'home':str(self.b.home),'head':self.b.head,'target':self.b.head,
                  'shared':{'revision':79,'stateSha256':'a'*64},'manifest':'manifest.json',
                  'manifestSha256':sha((self.b.repo/'manifest.json').read_bytes()),
                  'source':{'source.py':sha(b'pass\n')},'exports':1,'config':'.podcast-local.json',
                  'pinFile':str(self.b.pin),'changedPaths':['source.py'],'aliases':[]}
    def policy(self): return c.Policy(self.doc,c.digest(self.doc))
    def cap(self): return c.capture(self.policy(),self.b)
    def test_capture_has_exact_snapshot_keys_and_private_catalog(self):
        r=self.cap(); self.assertEqual(set(r.snapshot),c.SNAPSHOT_KEYS)
        self.assertEqual(r.receipt['evidence'],'SYNTHETIC'); self.assertFalse(r.receipt['deployAllowed'])
        self.assertIn('repo:podcast/ep65/empty',r.private_catalog)
    def test_metadata_mismatch_has_zero_later_operations(self):
        self.b.wrong=True
        with self.assertRaisesRegex(c.Refused,'WRONG_HOST'): self.cap()
        self.assertEqual(self.b.calls,['identity'])
    def test_external_policy_pin_required(self):
        with self.assertRaisesRegex(c.Refused,'POLICY_PIN'): c.capture(c.Policy(self.doc,'0'*64),self.b)
        self.assertEqual(self.b.calls,[])
    def test_repeated_capture_reaudits_proc(self):
        self.cap(); p=self.b.proc/'123'; (p/'fd').mkdir(parents=True); (p/'fdinfo').mkdir()
        (p/'stat').write_text('123 (test) S '+'0 '*18+'42 0')
        (p/'cmdline').write_bytes(b'node\0podcast/tools/worker.mjs\0SECRET\0')
        (p/'cgroup').write_text('0::/jcv-podcast-test')
        r=self.cap(); self.assertEqual(r.snapshot['writers']['proc'][0]['pid'],123)
        self.assertNotIn('SECRET',json.dumps(r.receipt))
    def test_fd_writer_found(self):
        p=self.b.proc/'123'; (p/'fd').mkdir(parents=True); (p/'fdinfo').mkdir()
        (p/'stat').write_text('123 (x) S '+'0 '*18+'42 0'); (p/'cmdline').write_bytes(b'other\0')
        (p/'cgroup').write_text('0::/other'); (p/'fd/4').symlink_to(self.b.repo/'source.py')
        (p/'fdinfo/4').write_text('flags:\t0100001\n')
        self.assertTrue(self.cap().snapshot['writers']['proc'])
    def test_race_changes_file_rejected(self):
        self.b.after=lambda:(self.b.repo/'source.py').write_bytes(b'changed')
        with self.assertRaises(c.Refused): self.cap()
    def test_symlink_leaf_not_followed(self):
        (self.b.repo/'podcast/ep65/link').symlink_to('/secret/outside')
        r=self.cap(); row=r.private_catalog['repo:podcast/ep65/link']
        self.assertEqual(row['type'],'symlink'); self.assertEqual(row['target'],'/secret/outside')
        self.assertTrue(r.snapshot['dirty']['aliases'])
    def test_permission_gap_refused_real_reader(self):
        f=self.b.repo/'podcast/ep65/private'; f.write_text('private'); f.chmod(0)
        if os.geteuid()==0:
            # Actual child with an unprivileged uid encounters kernel EACCES.
            result=subprocess.run(['/usr/bin/python3','-c','import os; os.setgid(65534); os.setuid(65534); open('+repr(str(f))+').read()'],capture_output=True)
            self.assertNotEqual(result.returncode,0)
        else:
            with self.assertRaisesRegex(c.Refused,'READ_GAP'): self.cap()
    def test_ignored_collision_and_staged_digest(self):
        (self.b.repo/'.gitignore').write_text('collision\n'); (self.b.repo/'collision').write_text('x')
        self.doc['changedPaths']=['collision']
        subprocess.run(['git','add','source.py'],cwd=self.b.repo,check=True)
        r=self.cap(); self.assertIn('collision',r.snapshot['dirty']['ignoredCollisions'])
        self.assertEqual(len(r.snapshot['dirty']['indexSha']),64)
    def test_deadline_absent_not_eleven_lane_verification(self):
        r=self.cap(); self.assertNotIn(c.DEADLINE,r.snapshot['timers'])
        self.assertIn('deadline:ABSENT',r.contract_gaps)
        self.assertFalse(r.snapshot['coverage']['sharedBothHosts'])
    def test_source_drift_refused(self):
        (self.b.repo/'source.py').write_text('drift')
        with self.assertRaisesRegex(c.Refused,'SOURCE'): self.cap()
    def test_config_never_in_receipt(self):
        r=self.cap(); self.assertNotIn('DO_NOT_EXPORT',json.dumps(r.receipt)); self.assertNotIn('token',json.dumps(r.receipt))
    def test_command_closed_set(self):
        with self.assertRaises(c.Refused): self.b.command('git-shell','status; id')
        with self.assertRaises(c.Refused): self.b.command('unit-show','x;id')
        self.assertNotIn('sh',self.b.command('git-head'))
    def test_synthetic_cannot_be_native_by_injection(self):
        self.b.native=True
        self.assertEqual(self.cap().receipt['evidence'],'SYNTHETIC')
    def test_import_no_io(self):
        source=Path(c.__file__)
        code='import builtins,importlib.util,os,sys; p=sys.argv[1]; s=importlib.util.spec_from_file_location("probe",p); m=importlib.util.module_from_spec(s); sys.modules["probe"]=m; builtins.open=lambda *a,**k:(_ for _ in ()).throw(Exception("IO")); os.listdir=builtins.open; s.loader.exec_module(m)'
        result=subprocess.run(['python3','-B','-c',code,str(source)],capture_output=True)
        self.assertEqual(result.returncode,0,result.stderr)


class AdditionalBehaviorTests(CollectorTests):
    # Inherit fixture construction, explicitly select these tests via runner below.
    def test_head_tree_cannot_be_replaced_by_staged_index(self):
        path=self.b.repo/'source.py'; path.write_bytes(b'staged override\n')
        subprocess.run(['git','add','source.py'],cwd=self.b.repo,check=True)
        self.doc['source']['source.py']=sha(path.read_bytes())
        manifest=self.b.repo/'manifest.json'; manifest.write_text(json.dumps({'files':[{'path':'source.py','sha256':self.doc['source']['source.py']}]}))
        self.doc['manifestSha256']=sha(manifest.read_bytes())
        self.b.pin.write_text('Environment=PODCAST_VM_MANIFEST_SHA256='+sha(manifest.read_bytes())+'\nEnvironment=PODCAST_VM_CONFIG_SHA256='+sha((self.b.repo/'.podcast-local.json').read_bytes())+'\n')
        with self.assertRaisesRegex(c.Refused,'SOURCE_HEAD'): self.cap()
    def test_public_fields_do_not_accept_control_group_escape(self):
        class BadGroup(Fixture):
            def run(self,kind,*args):
                raw=super().run(kind,*args)
                if kind=='unit-show': return raw.replace(b'ControlGroup=\n',b'ControlGroup=/../../secret\n')
                return raw
        self.b.__class__=BadGroup
        with self.assertRaisesRegex(c.Refused,'CGROUP_PATH'): self.cap()
    def test_directory_parent_alias_cannot_escape(self):
        outside=Path(self.tmp.name)/'outside'; outside.mkdir(); (outside/'x').write_text('secret')
        (self.b.repo/'alias').symlink_to(outside,target_is_directory=True)
        with self.assertRaisesRegex(c.Refused,'READ_GAP'): c.inventory(self.b.repo/'alias'/'x')
    def test_process_permission_gap_is_never_empty(self):
        p=self.b.proc/'123'; (p/'fd').mkdir(parents=True); (p/'fdinfo').mkdir()
        (p/'stat').write_text('123 (x) S '+'0 '*18+'42 0'); (p/'cmdline').write_bytes(b'x\0'); (p/'cgroup').write_text('0::/test')
        (p/'fd').chmod(0)
        with self.assertRaisesRegex(c.Refused,'PROC_PERMISSION'): self.cap()
    def test_process_really_vanished_can_be_excluded(self):
        p=self.b.proc/'123'; p.mkdir(); p.rmdir()
        self.assertEqual(self.cap().snapshot['writers']['proc'],[])
    def test_native_command_reader_executes_actual_git_without_shell(self):
        backend=c.NativeBackend(); backend.repo=self.b.repo; backend.home=self.b.home
        self.assertEqual(backend.execute(backend.command('git-head'),drop=False).decode().strip(),self.b.head)
        with self.assertRaisesRegex(c.Refused,'COMMAND_NOT_ALLOWED'): backend.execute(('/usr/bin/false',),drop=False)
    def test_capture_freshness_detects_ignored_new_directory(self):
        self.b.after=lambda:(self.b.repo/'podcast/ep99').mkdir()
        with self.assertRaisesRegex(c.Refused,'CAPTURE_RACE'): self.cap()

class ReaderBoundaryTests(CollectorTests):
    def test_executor_rejects_arbitrary_readonly_command_before_launch(self):
        backend=c.NativeBackend(); backend.repo=self.b.repo; backend.home=self.b.home
        with self.assertRaisesRegex(c.Refused,'COMMAND_NOT_ALLOWED'):
            backend.execute(('/usr/bin/printf','UNDECLARED_READER'),drop=False)
    def test_unit_root_alias_does_not_assert_installed_coverage(self):
        self.b.unit_dirs[0].rename(Path(self.tmp.name)/'moved-units')
        self.b.unit_dirs[0].symlink_to(Path(self.tmp.name)/'moved-units',target_is_directory=True)
        self.b.pin=self.b.unit_dirs[0]/'runtime-pin.conf'
        with self.assertRaises(c.Refused): self.cap()

class AuditBoundaryTests(CollectorTests):
    def test_cli_wrong_host_before_policy_file_or_root_reader(self):
        from unittest.mock import patch
        import contextlib
        import io
        self.b.wrong=True
        output=io.StringIO()
        with patch.object(c,'NativeBackend',return_value=self.b), contextlib.redirect_stdout(output):
            status=c.main(['inspect','--policy','/must-not-read','--policy-sha256','0'*64])
        self.assertEqual(status,2); self.assertEqual(json.loads(output.getvalue())['reason'],'WRONG_HOST')
        self.assertEqual(self.b.calls,['identity'])
    def test_missing_kernel_lock_table_refused(self):
        (self.b.proc/'locks').unlink()
        with self.assertRaisesRegex(c.Refused,'KERNEL_LOCK_PERMISSION'): self.cap()
    def test_metadata_race_detected_after_sample(self):
        original=self.b.identity; count=[0]
        def identity():
            count[0]+=1
            value=original()
            if count[0]>1: value['instanceId']='DIFFERENT'
            return value
        self.b.identity=identity
        with self.assertRaisesRegex(c.Refused,'METADATA_RACE'): self.cap()
    def test_real_cgroup_processes_observed_and_permission_gaps_refused(self):
        p=self.b.cgroup/'jcv-podcast-test'; p.mkdir(); f=p/'cgroup.procs'; f.write_text('123\n')
        rows=c.cgroup_audit(self.b,{'/jcv-podcast-test'})
        self.assertEqual(rows['/jcv-podcast-test'],[123])
        f.chmod(0)
        with self.assertRaisesRegex(c.Refused,'CGROUP_PERMISSION'): c.cgroup_audit(self.b,{'/jcv-podcast-test'})
    def test_process_disappears_after_enumeration(self):
        import shutil
        proc=self.b.proc; pid=proc/'123'; pid.mkdir()
        class RacingProc(type(Path())):
            def iterdir(inner):
                entries=list(super().iterdir())
                if pid.exists(): shutil.rmtree(pid)
                return iter(entries)
        self.b.proc=RacingProc(proc)
        self.assertEqual(c.proc_audit(self.b),[])
    def test_native_child_credentials_do_not_change_parent(self):
        from unittest.mock import patch
        backend=c.NativeBackend(); backend.repo=self.b.repo; backend.home=self.b.home
        before=os.geteuid()
        with patch.object(c.subprocess,'run',return_value=subprocess.CompletedProcess([],0,b'ok',b'')) as run:
            self.assertEqual(backend.execute(backend.command('git-head')),b'ok')
        kwargs=run.call_args.kwargs; owner=c.pwd.getpwnam('chenkuichen')
        self.assertEqual(kwargs['user'],owner.pw_uid); self.assertEqual(kwargs['group'],owner.pw_gid)
        self.assertFalse(kwargs['shell']); self.assertEqual(os.geteuid(),before)

class DirtyScopeTests(CollectorTests):
    def test_ignored_directory_contains_every_private_dirty_entry(self):
        (self.b.repo/'.gitignore').write_text('ignored/\n')
        directory=self.b.repo/'ignored'; directory.mkdir(); (directory/'private').write_text('private')
        self.assertIn('ignored/private',self.cap().snapshot['dirty']['entries'])
