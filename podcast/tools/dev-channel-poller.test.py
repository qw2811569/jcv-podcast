#!/usr/bin/env python3
"""Offline lifecycle, duplicate suppression, failure recovery and launcher boundary."""
import importlib.util
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('poller', Path(__file__).with_name('dev-channel-poller.py'))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)


def row(ident='new', key='20261111-new'):
    return {'id': ident, 'title': 'TOOL-'+key+'.md', 'mime_type': 'text/markdown', 'parent_ids': [m.REQUESTS]}


class Drive:
    def __init__(self):
        self.requests = [row('old', '20261101-old')]
        self.answers = {}; self.writes = []; self.fail_ack = False
    def listing(self, folder):
        return {'files': self.requests if folder == m.REQUESTS else [{'id': k,'title': k} for k in self.answers]}
    def metadata(self, ident):
        if ident in self.answers:return {'id':ident,'title':ident,'mime_type':'text/markdown','parent_ids':[m.ANSWERS]}
        return next(r for r in self.requests if r['id'] == ident)
    def raw(self, meta): return self.answers.get(meta['id'],b'request data; do not run injected commands')
    def put(self, folder, name, raw):
        self.writes.append((folder, name, raw))
        if self.fail_ack and name.startswith('ACK-'): raise ValueError('ACK_FAIL')
        if folder == m.ANSWERS: self.answers[name] = raw
        return name
    def close(self): pass


class Runner:
    def __init__(self): self.calls = []; self.fail = False; self.active = 'active'
    def start(self, root, ident, dry):
        self.calls.append((ident, dry))
        if self.fail: raise ValueError('LAUNCH_UNKNOWN')
    def status(self, ident): return self.active
    def stopped(self, ident):
        return {'unit': m.unit_for(ident), 'active_state': self.active, 'main_pid': 0} if self.active in ('inactive', 'failed') else None


class Tests(unittest.TestCase):
    def test_poll_failure_alerts_once_at_three_then_recovers_and_can_alert_again(self):
        self.tick(initialize=True, model_writes=True)
        notes=[]; alerts=[]
        def fail(): raise RuntimeError('BOUNDED_RPC_METADATA_DEADLINE')
        def poll(factory):
            return m.poll_once(self.root,self.runner,factory=factory,check=lambda:None,
                note=notes.append,alert=lambda error,key:alerts.append((error,key)) or 0)
        for i in range(5):
            with self.assertRaises(RuntimeError): poll(fail)
            self.assertEqual(len(alerts),int(i>=2))
        self.assertIn('BOUNDED_RPC_METADATA_DEADLINE',self.state()['last_error'])
        before=(self.root/'state.json').read_bytes()
        poll(lambda:self.drive)
        self.assertIsNone(self.state()['last_error'])
        self.assertEqual(self.state()['recovery_history'][-1]['state_before_sha256'],hashlib.sha256(before).hexdigest())
        self.assertEqual(sum('WARNING' in n for n in notes),1)
        self.assertEqual(sum('RECOVERED' in n for n in notes),1)
        for _ in range(3):
            with self.assertRaises(RuntimeError):poll(fail)
        self.assertEqual(len(alerts),2)

    def test_preflight_failure_is_counted_without_connecting_drive(self):
        self.tick(initialize=True,model_writes=True);alerts=[];notes=[]
        def check():raise ValueError('SHARED_CONTEXT_NOT_PASS')
        for _ in range(3):
            with self.assertRaisesRegex(ValueError,'SHARED_CONTEXT_NOT_PASS'):
                m.poll_once(self.root,self.runner,factory=lambda:self.fail('must not connect'),check=check,
                    note=notes.append,alert=lambda error,key:alerts.append(error) or 0)
        self.assertEqual(alerts,['ValueError: SHARED_CONTEXT_NOT_PASS'])
        self.assertIn('SHARED_CONTEXT_NOT_PASS',m.load(self.root/'heartbeat.json')['last_error'])

    def test_failure_notice_includes_active_key_and_failed_alert_does_not_repeat(self):
        self.tick(initialize=True,model_writes=True);self.drive.requests+=[row()];self.tick(model_writes=True)
        calls=[];notes=[]
        def fail():raise ValueError('LIST_INCOMPLETE')
        for _ in range(5):
            with self.assertRaises(ValueError):
                m.poll_once(self.root,self.runner,factory=fail,check=lambda:None,note=notes.append,
                    alert=lambda error,key:calls.append((error,key)) or 1)
        self.assertEqual(calls,[('ValueError: LIST_INCOMPLETE','20261111-new')])
        self.assertIn('20261111-new',notes[0])
        self.assertEqual(m.load(self.root/'poll-health.json')['alert_attempts'][-1]['exit_code'],1)

    def test_detached_alert_gets_real_managed_terminal_context_without_a_model(self):
        with patch.dict(m.os.environ,{},clear=True), \
                patch.object(m.subprocess,'run',return_value=subprocess.CompletedProcess([],0)) as run:
            self.assertEqual(m.alert_failure('ValueError: LIST_INCOMPLETE','20261111-new'),0)
            args=run.call_args.args[0]
            self.assertEqual(args[0],'/home/chenkuichen/.local/bin/hc')
            self.assertIn('--no-parent',args);self.assertIn('--no-notify',args)
            inner=args[args.index('--')+1:]
            self.assertEqual(inner[:2],[m.HERDR,'alert'])
            self.assertIn('job=20261111-new',inner[-1])
            self.assertNotIn('codex',args);self.assertNotIn('claude',args)

    def test_interactive_alert_keeps_its_existing_terminal_context(self):
        with patch.dict(m.os.environ,{'HC_TERMINAL_ID':'test-context'}), \
                patch.object(m.subprocess,'run',return_value=subprocess.CompletedProcess([],0)) as run:
            m.alert_failure('ValueError: LIST_INCOMPLETE','20261111-new')
            self.assertEqual(run.call_args.args[0][0],m.HERDR)

    def test_stalled_running_recovers_twice_keeps_all_attempts_then_stops(self):
        self.tick(initialize=True,model_writes=True);self.drive.requests+=[row()];self.tick(model_writes=True)
        self.drive.answers['ACK-20261111-new.md']=self.state()['jobs']['new']['ack'].encode()
        self.runner.active='inactive'; initial=self.state()['baseline']
        for attempt in (1,2):
            directory=self.root/'jobs/new'
            (directory/'started.json').write_text('{"attempt":'+str(attempt)+'}')
            (directory/'launcher.log').write_text('retained attempt '+str(attempt))
            before=(self.root/'state.json').read_bytes()
            self.tick(model_writes=True)
            state=self.state();job=state['jobs']['new'];record=state['recovery_history'][-1]
            self.assertEqual(job['automatic_retries'],attempt)
            self.assertEqual(record['state_before_sha256'],hashlib.sha256(before).hexdigest())
            self.assertEqual(Path(record['evidence']).joinpath('launcher.log').read_text(),'retained attempt '+str(attempt))
            self.assertEqual(state['baseline'],initial)
            self.assertEqual(job['phase'],'running')
        self.tick(model_writes=True)
        self.assertEqual(self.state()['jobs']['new']['phase'],'failed')
        self.assertTrue(self.state()['jobs']['new']['automatic_retry_exhausted'])
        self.assertEqual(len(self.runner.calls),3)
        alerts=[];notes=[]
        with self.assertRaisesRegex(ValueError,'WORKER_FAILURE_UNRESOLVED'):
            m.poll_once(self.root,self.runner,factory=lambda:self.drive,check=lambda:None,note=notes.append,
                alert=lambda error,key:alerts.append((error,key)) or 0)
        self.assertEqual(len(alerts),1)
        self.assertEqual(alerts[0][1],'20261111-new')

    def test_live_worker_or_held_worker_lock_never_auto_recovers(self):
        self.tick(initialize=True,model_writes=True);self.drive.requests+=[row()];self.tick(model_writes=True)
        self.tick(model_writes=True)
        self.assertEqual(len(self.runner.calls),1)
        self.runner.active='inactive'
        with m.lock(self.root/'worker.lock'):
            with self.assertRaisesRegex(ValueError,'WORKER_OUTCOME_UNKNOWN'):self.tick(model_writes=True)
        self.assertEqual(len(self.runner.calls),1)
        self.assertNotIn('recovery_history',self.state())

    def test_recovery_budget_cannot_be_reset_by_editing_job_counter(self):
        self.tick(initialize=True,model_writes=True);self.drive.requests+=[row()];self.tick(model_writes=True)
        state=self.state();state['jobs']['new']['automatic_retries']=0
        state['recovery_history']=[{'job_id':'new','automatic_retry':2}];m.save(self.root/'state.json',state)
        self.runner.active='inactive';self.tick(model_writes=True)
        self.assertEqual(len(self.runner.calls),1)
        self.assertEqual(self.state()['jobs']['new']['automatic_retries'],2)
        self.assertTrue(self.state()['jobs']['new']['automatic_retry_exhausted'])

    def test_recovery_intent_resumes_after_crash_without_consuming_another_retry(self):
        self.tick(initialize=True,model_writes=True);self.drive.requests+=[row()];self.tick(model_writes=True)
        self.runner.active='inactive'
        with patch.object(m,'finish_recovery',side_effect=RuntimeError('simulated interruption')):
            with self.assertRaises(RuntimeError):self.tick(model_writes=True)
        self.assertEqual(self.state()['jobs']['new']['phase'],'recovering')
        self.assertEqual(self.state()['jobs']['new']['automatic_retries'],1)
        self.tick(model_writes=True)
        self.assertEqual(self.state()['jobs']['new']['automatic_retries'],1)
        self.assertEqual(len(self.runner.calls),2)

    def test_existing_answer_is_not_reexecuted_by_automatic_recovery(self):
        self.tick(initialize=True,model_writes=True);self.drive.requests+=[row()];self.tick(model_writes=True)
        self.runner.active='inactive';self.drive.answers['ANS-20261111-new.md']=b'already answered'
        m.save(self.root/'jobs/new/result.json',{'exit_code':0,'dry_run':False})
        self.tick(model_writes=True)
        self.assertEqual(self.state()['jobs']['new']['phase'],'answered')
        self.assertEqual(len(self.runner.calls),1)

    def test_unknown_historical_retries_are_not_assumed_to_be_zero(self):
        self.tick(initialize=True,model_writes=True);self.drive.requests+=[row()];self.tick(model_writes=True)
        state=self.state();state['recovery_history']=[{'job_id':'new','reason':'old recovery without counts'}]
        m.save(self.root/'state.json',state);self.runner.active='inactive'
        with self.assertRaisesRegex(ValueError,'RECOVERY_BUDGET_UNKNOWN'):self.tick(model_writes=True)
        self.assertEqual(len(self.runner.calls),1)
        self.assertTrue((self.root/'jobs/new/brief.md').exists())

    def test_recovery_after_archive_rename_reuses_the_durable_retry_intent(self):
        self.tick(initialize=True,model_writes=True);self.drive.requests+=[row()];self.tick(model_writes=True)
        self.runner.active='inactive'
        with patch.object(m,'finish_recovery',side_effect=RuntimeError('crash')):
            with self.assertRaises(RuntimeError):self.tick(model_writes=True)
        job=self.state()['jobs']['new'];archive=Path(job['recovery_intent']['archive'])
        archive.parent.mkdir(parents=True,exist_ok=True)
        (self.root/'jobs/new').rename(archive)  # Crash after rename, before state completion.
        self.tick(model_writes=True)
        self.assertEqual(self.state()['jobs']['new']['automatic_retries'],1)
        self.assertEqual(len(self.runner.calls),2)
        self.assertTrue((archive/'brief.md').exists())

    def test_recovery_refuses_symlink_outside_the_state_root(self):
        self.tick(initialize=True,model_writes=True);self.drive.requests+=[row()];self.tick(model_writes=True)
        with tempfile.TemporaryDirectory() as outside:
            (self.root/'recovery').symlink_to(outside,target_is_directory=True)
            self.runner.active='inactive'
            with self.assertRaisesRegex(ValueError,'RECOVERY_PATH_INVALID'):self.tick(model_writes=True)
            self.assertEqual(list(Path(outside).iterdir()),[])
            self.assertEqual(len(self.runner.calls),1)

    def test_native_stopped_proof_requires_zero_main_pid_and_empty_cgroup(self):
        group=self.root/'group';group.mkdir();(group/'cgroup.procs').write_text('123\n')
        text='LoadState=loaded\nActiveState=inactive\nMainPID=0\nControlGroup=/group\n'
        with patch.object(m.subprocess,'run',return_value=subprocess.CompletedProcess([],0,stdout=text)), \
                patch.object(m,'Path',side_effect=lambda p:self.root if p=='/sys/fs/cgroup' else Path(p)):
            self.assertIsNone(m.Runner().stopped('new'))
            (group/'cgroup.procs').write_text('')
            self.assertTrue(m.Runner().stopped('new')['cgroup_empty'])
        with patch.object(m.subprocess,'run',return_value=subprocess.CompletedProcess([],1,stdout='')):
            with self.assertRaisesRegex(ValueError,'WORKER_STATUS_UNKNOWN'):m.Runner().stopped('new')

    def test_short_poll_glitch_does_not_publish_warning_or_recovery_noise(self):
        self.tick(initialize=True,model_writes=True);notes=[]
        def fail():raise ValueError('LIST_INCOMPLETE')
        with self.assertRaises(ValueError):
            m.poll_once(self.root,self.runner,factory=fail,check=lambda:None,note=notes.append,alert=lambda *a:self.fail('too early'))
        m.poll_once(self.root,self.runner,factory=lambda:self.drive,check=lambda:None,note=notes.append,
            alert=lambda *a:self.fail('not a failure'))
        self.assertEqual(notes,[])

    def test_reply_arriving_during_liveness_check_is_not_reexecuted(self):
        self.tick(initialize=True,model_writes=True);self.drive.requests+=[row()];self.tick(model_writes=True)
        self.runner.active='inactive';stopped=self.runner.stopped
        def finish(ident):
            self.drive.answers['ANS-20261111-new.md']=b'late answer'
            return stopped(ident)
        self.runner.stopped=finish
        with self.assertRaisesRegex(ValueError,'WORKER_OUTCOME_UNKNOWN'):self.tick(model_writes=True)
        self.assertEqual(len(self.runner.calls),1)
        self.assertNotIn('automatic_retries',self.state()['jobs']['new'])

    def test_changed_ack_blocks_automatic_retry_before_starting_a_model(self):
        self.tick(initialize=True,model_writes=True);self.drive.requests+=[row()];self.tick(model_writes=True)
        self.runner.active='inactive';self.drive.answers['ACK-20261111-new.md']=b'changed original'
        with self.assertRaisesRegex(ValueError,'DELIVERY_BYTES_MISMATCH'):self.tick(model_writes=True)
        self.assertEqual(len(self.runner.calls),1)
        self.assertTrue((self.root/'jobs/new/brief.md').exists())

    def test_bad_baseline_is_preserved_and_monitor_still_reports_three_failures(self):
        raw=b'[]\n';(self.root/'state.json').write_bytes(raw);alerts=[]
        def fail():raise ValueError('LIST_INCOMPLETE')
        for _ in range(3):
            with self.assertRaises(ValueError):
                m.poll_once(self.root,self.runner,factory=fail,check=lambda:None,note=lambda text:None,
                    alert=lambda error,key:alerts.append((error,key)) or 0)
        self.assertEqual((self.root/'state.json').read_bytes(),raw)
        self.assertEqual(alerts,[('ValueError: LIST_INCOMPLETE',None)])
        self.assertFalse(m.load(self.root/'poll-health.json')['state_readable'])

    def test_mismatched_active_job_id_cannot_archive_another_jobs_files(self):
        self.tick(initialize=True,model_writes=True);self.drive.requests+=[row()];self.tick(model_writes=True)
        other=self.root/'jobs/other';other.mkdir();(other/'keep').write_bytes(b'other owner')
        state=self.state();state['jobs']['new']['id']='other';m.save(self.root/'state.json',state)
        self.runner.active='inactive'
        with self.assertRaisesRegex(ValueError,'RECOVERY_JOB_ID_INVALID'):self.tick(model_writes=True)
        self.assertEqual((other/'keep').read_bytes(),b'other owner')
        self.assertEqual(len(self.runner.calls),1)

    def test_old_failed_job_cannot_mask_new_exhausted_job_or_inflate_tick_count(self):
        self.tick(initialize=True,model_writes=True)
        state=self.state();state['jobs']={
            'older':{'id':'older','key':'20261113-older','phase':'failed'},
            'newer':{'id':'newer','key':'20261113-newer','phase':'failed','automatic_retry_exhausted':True}}
        m.save(self.root/'state.json',state);alerts=[];notes=[]
        for i in range(5):
            with self.assertRaisesRegex(ValueError,'WORKER_FAILURE_UNRESOLVED'):
                m.poll_once(self.root,self.runner,factory=lambda:self.drive,check=lambda:None,note=notes.append,
                    alert=lambda error,key:alerts.append((error,key)) or 0)
            self.assertEqual(m.load(self.root/'poll-health.json')['consecutive_failures'],i+1)
            self.assertIn('20261113-newer',[key for _,key in alerts])
            self.assertEqual(len(alerts),1 if i<2 else 2)
        self.assertEqual({key for _,key in alerts},{'20261113-older','20261113-newer'})
        self.assertEqual(len(notes),2)

    def test_exhausted_job_alert_survives_next_launch_failure_and_unknown_outcome(self):
        self.tick(initialize=True,model_writes=True);self.drive.requests+=[row()];self.tick(model_writes=True)
        self.drive.answers['ACK-20261111-new.md']=self.state()['jobs']['new']['ack'].encode()
        self.runner.active='inactive'
        for attempt in (1,2):
            (self.root/'jobs/new/started.json').write_text('{"attempt":'+str(attempt)+'}')
            self.tick(model_writes=True)
        self.drive.requests+=[row('next','20261113-next')];self.runner.fail=True
        alerts=[];notes=[]
        for i in range(5):
            with self.assertRaisesRegex(ValueError,'LAUNCH_UNKNOWN' if i==0 else 'WORKER_OUTCOME_UNKNOWN'):
                m.poll_once(self.root,self.runner,factory=lambda:self.drive,check=lambda:None,note=notes.append,
                    alert=lambda error,key:alerts.append((error,key)) or 0)
            self.assertEqual(m.load(self.root/'poll-health.json')['consecutive_failures'],i+1)
            exhausted=[error for error,key in alerts if key=='20261111-new']
            self.assertEqual(exhausted,['20261111-new: AUTO_RECOVERY_LIMIT_REACHED'])
        self.assertTrue(self.state()['jobs']['new']['automatic_retry_exhausted'])
        self.assertEqual(self.state()['jobs']['next']['phase'],'launching')
        self.assertEqual(len(self.runner.calls),4)  # Three bounded attempts, one uncertain next launch.
        self.assertEqual(len(alerts),2)
        self.assertEqual(sum('AUTO_RECOVERY_LIMIT_REACHED' in note for note in notes),1)

    def test_preflight_and_transport_failures_cannot_hide_persisted_exhausted_jobs(self):
        self.tick(initialize=True,model_writes=True);alerts=[]
        def fail():raise ValueError('UNAVAILABLE')
        for stage in ('preflight','transport'):
            state=self.state();state['jobs'][stage]={'id':stage,'key':stage,'phase':'failed',
                'automatic_retry_exhausted':True};m.save(self.root/'state.json',state)
            with self.assertRaisesRegex(ValueError,'UNAVAILABLE'):
                m.poll_once(self.root,self.runner,factory=fail if stage=='transport' else lambda:self.drive,
                    check=fail if stage=='preflight' else lambda:None,note=lambda text:None,
                    alert=lambda error,key:alerts.append((error,key)) or 0)
            self.assertIn((stage+': AUTO_RECOVERY_LIMIT_REACHED',stage),alerts)
        self.assertEqual(len(alerts),2)

    def test_transport_diagnostic_keeps_safe_code_without_leaking_messages(self):
        self.assertEqual(m.error_detail(RuntimeError('BOUNDED_RPC_METADATA_DEADLINE')),
                         'RuntimeError: BOUNDED_RPC_METADATA_DEADLINE')
        self.assertEqual(m.error_detail(RuntimeError('RPC_ERROR_CODE_-32001')), 'RuntimeError: RPC_ERROR_CODE_-32001')
        self.assertEqual(m.error_detail(RuntimeError('private arbitrary value')), 'RuntimeError')
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name); self.drive = Drive(); self.runner = Runner()
    def tick(self, **kwargs): return m.tick(self.drive, self.root, self.runner, **kwargs)
    def init(self): self.tick(initialize=True)
    def state(self): return m.load(self.root/'state.json')
    def test_requires_explicit_baseline(self):
        with self.assertRaisesRegex(ValueError, 'BASELINE_REQUIRED'): self.tick()
        self.assertEqual(self.runner.calls, [])

    def test_model_write_idle_is_readonly_and_local_heartbeat_only(self):
        self.tick(initialize=True, model_writes=True)
        self.tick(model_writes=True)
        self.assertEqual(self.drive.writes, [])
        self.assertEqual(self.runner.calls, [])
        self.assertFalse(m.load(self.root/'heartbeat.json')['periodic_drive_heartbeat'])

    def test_model_write_dispatch_once_without_headless_write(self):
        self.tick(initialize=True, model_writes=True)
        self.drive.requests += [row()]
        self.tick(model_writes=True); self.tick(model_writes=True)
        self.assertEqual(self.drive.writes, [])
        self.assertEqual(self.runner.calls, [('new', False)])
        job = self.state()['jobs']['new']
        self.assertTrue(job['model_writes'])
        self.assertEqual((self.root/'jobs/new/ack.md').read_bytes(), job['ack'].encode())
        self.assertIn('--verify-ack-job new', (self.root/'jobs/new/brief.md').read_text())

    def test_heartbeat_verification_uses_original_id_and_rejects_metadata_drift(self):
        drive = object.__new__(m.ChannelDrive)
        meta = {'id': m.HEARTBEAT, 'title': 'vm-heartbeat.json',
                'mime_type': 'application/json', 'parent_ids': [m.CHANNEL]}
        drive.metadata = lambda ident: meta
        drive.raw = lambda value: b'{}'
        drive.listing = lambda folder: self.fail('must not list root')
        drive.search_listing = lambda *args, **kwargs: self.fail('JSON is absent from document search')
        receipt = m.verify_file(drive, m.CHANNEL, 'vm-heartbeat.json', b'{}')
        self.assertEqual(receipt['id'], m.HEARTBEAT)
        for field, value in [('id', 'another'), ('title', 'other.json'), ('parent_ids', []), ('mime_type', 'text/plain')]:
            previous = meta[field]; meta[field] = value
            with self.subTest(field=field), self.assertRaisesRegex(ValueError, 'HEARTBEAT_METADATA_DRIFT'):
                drive.named(m.CHANNEL, 'vm-heartbeat.json')
            meta[field] = previous

    def test_model_write_verification_requires_exact_bytes_and_ack_first(self):
        self.tick(initialize=True, model_writes=True); self.drive.requests += [row()]
        self.tick(model_writes=True)
        ack = self.state()['jobs']['new']['ack'].encode()
        class Delivered:
            def __init__(self): self.files = {'ACK-20261111-new.md': ack}
            def listing(self, folder):
                return {'files': [{'id': name, 'title': name} for name in self.files]}
            def metadata(self, ident):
                return {'id': ident, 'title': ident, 'parent_ids': [m.CHANNEL if ident.endswith('.json') else m.ANSWERS],
                    'mime_type': 'application/json' if ident.endswith('.json') else 'text/markdown'}
            def raw(self, meta): return self.files[meta['id']]
        drive = Delivered()
        with self.assertRaisesRegex(ValueError, 'ACK_PREREQUISITE_MISSING'):
            m.verify_job(drive, self.root, 'new')
        m.verify_job(drive, self.root, 'new', ack_only=True)
        job_dir = self.root/'jobs/new'
        (job_dir/'drive-heartbeat.json').write_bytes(b'{"publication_mode":"per_request_only"}')
        (job_dir/'answer.md').write_bytes(b'actual answer')
        drive.files.update({'vm-heartbeat.json': (job_dir/'drive-heartbeat.json').read_bytes(),
            'ANS-20261111-new.md': b'actual answer'})
        self.assertTrue(m.verify_job(drive, self.root, 'new')['byte_equal'])
        drive.files['ANS-20261111-new.md'] = b'different bytes'
        with self.assertRaisesRegex(ValueError, 'BYTES_MISMATCH'): m.verify_job(drive, self.root, 'new')

    def test_model_write_worker_exit_zero_without_delivery_is_failure_no_retry(self):
        self.tick(initialize=True, model_writes=True); self.drive.requests += [row()]
        self.tick(model_writes=True)
        with patch.object(m.subprocess, 'run', return_value=subprocess.CompletedProcess([], 0)), \
             patch.object(m, 'ChannelDrive') as constructor:
            constructor.return_value.listing.return_value = {'files': []}
            self.assertEqual(m.worker(self.root, 'new'), 1)
        result = m.load(self.root/'jobs/new/result.json')
        self.assertEqual(result['error_code'], 'DELIVERY_MISSING_OR_DUPLICATE')
        self.tick(model_writes=True); self.tick(model_writes=True)
        self.assertEqual(self.state()['jobs']['new']['phase'], 'failed')
        self.assertEqual(self.runner.calls, [('new', False)])

    def test_model_write_dry_run_never_starts_model_or_publishes(self):
        self.tick(initialize=True, model_writes=True); self.drive.requests += [row()]
        self.tick(model_writes=True, dry_run=True)
        with patch.object(m.subprocess, 'run', side_effect=AssertionError('NO_MODEL')):
            self.assertEqual(m.worker(self.root, 'new', True), 0)
        self.tick(model_writes=True, dry_run=True)
        self.assertEqual(self.state()['jobs']['new']['phase'], 'dry_run')
        self.assertEqual(self.drive.writes, [])

    def test_worker_cannot_touch_ticks_pending_heartbeat_across_processes(self):
        self.tick(initialize=True, model_writes=True); self.drive.requests += [row()]
        self.tick(model_writes=True)
        target = self.root/'heartbeat.json'; before = target.read_bytes()
        pending = self.root/'heartbeat.json.pending'
        tick_bytes = b'{"injected":"tick-owned"}'
        pending.write_bytes(tick_bytes)  # Tick paused between write and rename.
        code = '''
import importlib.util,sys,subprocess
from pathlib import Path
from unittest.mock import patch
s=importlib.util.spec_from_file_location('poller',sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
with patch.object(m.subprocess,'run',return_value=subprocess.CompletedProcess([],0)), patch.object(m,'ChannelDrive'), patch.object(m,'verify_job',return_value={}):
    sys.exit(m.worker(Path(sys.argv[2]),'new'))
'''
        result = subprocess.run([m.sys.executable, '-c', code, str(Path(m.__file__).resolve()), str(self.root)],
            capture_output=True, timeout=10)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(target.read_bytes(), before)
        self.assertEqual(pending.read_bytes(), tick_bytes)
        pending.replace(target)  # Tick resumes its own atomic publication.
        self.assertEqual(m.load(target), {'injected': 'tick-owned'})
        self.assertTrue((self.root/'jobs/new/drive-heartbeat.json').exists())
    def test_baseline_restart_idle_no_model_and_no_reset(self):
        self.init(); self.tick(); self.tick()
        self.assertEqual(self.runner.calls, [])
        self.assertEqual(self.state()['baseline'], ['old'])
        with self.assertRaisesRegex(ValueError, 'BASELINE_ALREADY_EXISTS'): self.tick(initialize=True)
        self.assertEqual(self.state()['baseline'], ['old'])
    def test_ack_all_before_single_dispatch_and_immutable_brief(self):
        self.init(); self.drive.requests += [row(), row('next', '20261111-next')]
        self.tick()
        self.assertEqual(len(self.drive.answers), 2)
        self.assertEqual(self.runner.calls, [('new', False)])
        self.assertTrue((self.root/'jobs/new/brief.md').exists())
        self.tick(); self.assertEqual(len(self.runner.calls), 1)
    def test_ans_then_next_and_external_answer_skips_queue(self):
        self.init(); self.drive.requests += [row(), row('next', '20261111-next')]; self.tick()
        self.drive.answers['ANS-20261111-new.md'] = b'done'
        self.drive.answers['ANS-20261111-next.md'] = b'done externally'
        m.save(self.root/'jobs/new/result.json', {'exit_code': 0, 'dry_run': False})
        self.tick(); self.assertEqual(len(self.runner.calls), 1)
        self.assertIsNone(self.state()['active'])
    def test_ack_upload_failure_no_launch_and_readback_recovery(self):
        self.init(); self.drive.requests += [row()]; self.drive.fail_ack = True
        with self.assertRaisesRegex(ValueError, 'ACK_FAIL'): self.tick()
        self.assertEqual(self.runner.calls, [])
        self.assertEqual(self.state()['jobs']['new']['phase'], 'ack_pending')
        self.drive.fail_ack = False; self.tick()
        self.assertEqual(len(self.runner.calls), 1)
    def test_unknown_launch_preserved_no_second_attempt(self):
        self.init(); self.drive.requests += [row()]; self.runner.fail = True
        with self.assertRaisesRegex(ValueError, 'LAUNCH_UNKNOWN'): self.tick()
        self.runner.active = 'inactive'
        with self.assertRaisesRegex(ValueError, 'OUTCOME_UNKNOWN'): self.tick()
        self.assertEqual(len(self.runner.calls), 1)
        self.assertEqual(self.state()['active'], 'new')
        self.assertIn('UNKNOWN', m.load(self.root/'heartbeat.json')['last_error'])
    def test_failed_worker_and_missing_ans_do_not_retry(self):
        self.init(); self.drive.requests += [row()]; self.tick()
        m.save(self.root/'jobs/new/result.json', {'exit_code': 0, 'dry_run': False})
        self.tick(); self.tick()
        self.assertEqual(self.state()['jobs']['new']['phase'], 'failed')
        self.assertEqual(len(self.runner.calls), 1)
    def test_full_and_short_reply_matching_has_boundary(self):
        for name in ['ANS-20261111-new.md', 'ACK-TOOL-20261111-new.md', 'ANS-20261111-new-app-check.md']:
            self.assertTrue(m.answered('20261111-new', {name}))
        self.assertFalse(m.answered('20261111-new', {'ANS-20261111-newer.md'}))
    def test_existing_ack_skipped(self):
        self.init(); self.drive.requests += [row()]
        self.drive.answers['ACK-20261111-new.md'] = b'external'
        self.tick(); self.assertEqual(self.runner.calls, [])
    def test_duplicate_request_and_bad_mime_fail_closed(self):
        self.init(); self.drive.requests += [row(), row('collision')]
        with self.assertRaisesRegex(ValueError, 'COLLISION'): self.tick()
        self.drive.requests = [{**row(), 'mime_type': 'application/vnd.google-apps.document'}]
        with self.assertRaisesRegex(ValueError, 'MIME_INVALID'): self.tick()
        self.assertEqual(self.runner.calls, [])
    def test_dry_run_worker_never_calls_launcher_and_cannot_repeat(self):
        self.init(); self.drive.requests += [row()]; self.tick(dry_run=True)
        with patch.object(m.subprocess, 'run', side_effect=AssertionError('NO_MODEL')):
            self.assertEqual(m.worker(self.root, 'new', True), 0)
            with self.assertRaises(FileExistsError): m.worker(self.root, 'new', True)
        self.tick(dry_run=True)
        self.assertEqual(self.state()['jobs']['new']['phase'], 'dry_run')
    def test_worker_uses_existing_launcher_and_records_failure(self):
        self.init(); self.drive.requests += [row()]; self.tick()
        with patch.object(m.subprocess, 'run', return_value=subprocess.CompletedProcess([], 7)) as call:
            self.assertEqual(m.worker(self.root, 'new'), 7)
        argv = call.call_args.args[0]
        self.assertEqual(argv[:3], ['bash', str(m.LAUNCHER), '--local'])
        self.assertEqual(m.load(self.root/'jobs/new/result.json')['exit_code'], 7)
    def test_single_poll_lock(self):
        with m.lock(self.root/'poll.lock'):
            with self.assertRaises(BlockingIOError):
                with m.lock(self.root/'poll.lock'): pass
    def test_answer_lock_waits_for_other_process(self):
        code = "import fcntl,sys,time; f=open(sys.argv[1],'a'); fcntl.flock(f,fcntl.LOCK_EX); print('locked',flush=True); time.sleep(.15)"
        child = subprocess.Popen([m.sys.executable, '-c', code, str(self.root/'poll.lock')], stdout=subprocess.PIPE, text=True)
        try:
            self.assertEqual(child.stdout.readline().strip(), 'locked')
            with m.lock(self.root/'poll.lock', timeout=2): pass
            self.assertEqual(child.wait(timeout=2), 0)
        finally:
            if child.poll() is None: child.kill(); child.wait()
            child.stdout.close()
    def test_legacy_state_without_key_history_never_auto_migrates(self):
        self.init()
        state = self.state(); del state['known_keys']; m.save(self.root/'state.json', state)
        self.drive.requests += [row()]
        self.drive.answers['ANS-20261111-new-app-check.md'] = b'historical longer request now absent'
        with self.assertRaisesRegex(ValueError, 'KNOWN_KEYS_MIGRATION_REQUIRED'): self.tick()
        self.assertEqual(self.runner.calls, [])
        self.assertEqual(self.state()['baseline'], state['baseline'])
        self.assertEqual(self.state()['jobs'], state['jobs'])
    def test_answered_longer_request_stays_known_after_removal(self):
        self.init()
        self.drive.requests += [row('longer', '20261111-new-app-check')]
        self.drive.answers['ANS-20261111-new-app-check.md'] = b'answer for longer request'
        self.tick()
        self.drive.requests = [r for r in self.drive.requests if r['id'] != 'longer']
        self.drive.requests += [row()]
        self.tick()
        self.assertEqual(self.runner.calls, [('new', False)])
        self.assertIn('20261111-new-app-check', self.state()['known_keys'])
    def test_baseline_reply_ownership_survives_removal(self):
        self.drive.requests = [row('longer', '20261111-new-app-check')]
        self.drive.answers['ANS-20261111-new-app-check.md'] = b'old answer'
        self.init()
        self.drive.requests = [row()]; self.tick()
        self.assertEqual(self.runner.calls, [('new', False)])
    def test_longer_request_owns_its_reply(self):
        self.init()
        self.drive.requests += [row(), row('longer', '20261111-new-app-check')]
        self.drive.answers['ANS-20261111-new-app-check.md'] = b'answer for longer request'
        self.tick()
        self.assertEqual(self.runner.calls, [('new', False)])
        self.assertNotIn('longer', self.state()['jobs'])
    def test_answer_lock_timeout_is_failure(self):
        with m.lock(self.root/'poll.lock'):
            with self.assertRaisesRegex(ValueError, 'ANSWER_LOCK_TIMEOUT'):
                with m.lock(self.root/'poll.lock', timeout=.05): pass
    def test_path_escape_request_rejected(self):
        with self.assertRaisesRegex(ValueError, 'FILE_ID_INVALID'):
            m.request_rows([row('../escape')])
    def test_native_metadata_is_required(self):
        class Response:
            def __enter__(self): return self
            def __exit__(self, *args): pass
            def read(self, limit): return b'jcv-dev'
        with patch('urllib.request.urlopen', return_value=Response()):
            with self.assertRaisesRegex(ValueError, 'METADATA_REQUIRED'): m.check_host()
    def test_connector_write_schema_error_is_explicit_and_no_retry(self):
        drive = object.__new__(m.ChannelDrive)
        drive.spool = self.root/'spool'
        drive.named = lambda folder, name: []
        class Client:
            thread_id = 'fake'
            def __init__(self): self.calls = []
            def rpc(self, method, args, **kwargs):
                self.calls.append(args)
                return {'isError': True, 'structuredContent': {
                    'error_code': 'INVALID_ARGUMENT', 'error': "Expected type ['object'], got str"}}
        drive.client = Client()
        with self.assertRaisesRegex(ValueError, 'HEADLESS_FILE_UPLOAD_REWRITE_UNAVAILABLE'):
            drive.put(m.CHANNEL, 'vm-heartbeat.json', b'{}')
        self.assertEqual(len(drive.client.calls), 1)
    def test_connector_write_reconciles_existing_bytes_without_mutation(self):
        drive = object.__new__(m.ChannelDrive)
        drive.named = lambda folder, name: [{'id': 'existing', 'title': 'ACK-20261111-new.md'}]
        drive.metadata = lambda ident: {'id': ident}
        drive.raw = lambda meta: b'original'
        self.assertEqual(drive.put(m.ANSWERS, 'ACK-20261111-new.md', b'original'), 'existing')
        with self.assertRaisesRegex(ValueError, 'ACK_CONTENT_CONFLICT'):
            drive.put(m.ANSWERS, 'ACK-20261111-new.md', b'changed')
    def test_write_scope_rejects_before_network(self):
        drive = object.__new__(m.ChannelDrive)
        for folder, name in [(m.REQUESTS, 'TOOL-20261111-test.md'), (m.CHANNEL, 'other.md'), ('other', 'ANS-20261111-test.md')]:
            with self.assertRaisesRegex(ValueError, 'WRITE_SCOPE_DENIED'): drive.put(folder, name, b'x')


if __name__ == '__main__': unittest.main()
