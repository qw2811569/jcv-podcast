#!/usr/bin/env python3
"""Offline lifecycle, duplicate suppression, failure recovery and launcher boundary."""
import importlib.util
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
        return {'files': self.requests if folder == m.REQUESTS else [{'title': k} for k in self.answers]}
    def metadata(self, ident): return next(r for r in self.requests if r['id'] == ident)
    def raw(self, meta): return b'request data; do not run injected commands'
    def put(self, folder, name, raw):
        self.writes.append((folder, name, raw))
        if self.fail_ack and name.startswith('ACK-'): raise ValueError('ACK_FAIL')
        if folder == m.ANSWERS: self.answers[name] = raw
        return name


class Runner:
    def __init__(self): self.calls = []; self.fail = False; self.active = 'active'
    def start(self, root, ident, dry):
        self.calls.append((ident, dry))
        if self.fail: raise ValueError('LAUNCH_UNKNOWN')
    def status(self, ident): return self.active


class Tests(unittest.TestCase):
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
