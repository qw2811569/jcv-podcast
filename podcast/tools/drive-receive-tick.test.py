import sys
sys.dont_write_bytecode = True
import copy, datetime as dt, fcntl, hashlib, importlib.util, json, subprocess, tempfile, unittest
from unittest.mock import patch
from pathlib import Path

def load():
    source = Path(__file__).with_name('run-drive-receive-tick.py')
    if not source.exists(): raise AssertionError('receive tick source absent')
    spec = importlib.util.spec_from_file_location('receive_tick', source)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m

class TickTests(unittest.TestCase):
    def test_window_boundaries_taipei(self):
        m = load()
        window = {'timezone': 'Asia/Taipei', 'weekdays': [2, 4], 'start': '13:35', 'end': '21:00'}
        contract = json.loads((Path(__file__).parents[2]/'deploy/drive-candidate-runtime.production.json').read_text())
        self.assertEqual(contract['window'], window)
        for iso, expected in [('2026-10-28T05:34:59+00:00', False), ('2026-10-28T05:35:00+00:00', True),
                              ('2026-10-30T12:59:59+00:00', True), ('2026-10-30T13:00:00+00:00', False),
                              ('2026-10-29T06:00:00+00:00', False), ('2026-10-30T20:59:00+08:00', True)]:
            with self.subTest(iso=iso): self.assertEqual(m.in_window(dt.datetime.fromisoformat(iso), window), expected)
    def fixture(self, root):
        m = load(); contract = json.loads((Path(__file__).parents[2]/'deploy/drive-candidate-runtime.production.json').read_text())
        contract.update(podcast_dir=str(root/'podcast'), candidate_root=str(root/'candidates'),
                        received_root=str(root/'received'), state_root=str(root/'state'), lock_path=str(root/'receive.lock'),
                        node_binary=str(root/'node'))
        (root/'podcast').mkdir(); (root/'podcast/episode-registry.json').write_text(json.dumps({'active_episode':'ep67'}))
        (root/'state').mkdir()
        selection = {'episode': 'ep67', 'selection_reason':'LATEST_COMPLETE', 'selected_revision':2,
                     'latest_seen_revision':2, 'latest_complete_revision':2,
                     'ready_receipts': [], 'revisions':[{'revision':2,'receipt':str(root/'received/ep67/r2/receipt.json'),'complete':True}]}
        return m, contract, selection
    def test_tick_retries_unacked_selection_even_when_discover_dedupes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); m, c, selection = self.fixture(root); calls = []
            class Drive:
                def close(self): pass
            def discover(ep, received, state, drive):
                calls.append('discover'); (state/'ep67.json').write_text(json.dumps(selection)); return selection
            def deliver(argv):
                self.assertEqual(argv[0], c['node_binary']); self.assertIn('--runtime-contract', argv)
                self.assertIn(str(root/'received/ep67/r2/receipt.json'), argv); calls.append('07')
                return {'status':'DELIVERED'}
            result = m.run_tick(c, root/'contract.json', now=dt.datetime.fromisoformat('2026-10-30T06:00:00+00:00'),
                                drive_factory=Drive, discover=discover, deliver=deliver)
            self.assertEqual(result['status'], 'DELIVERED'); self.assertEqual(calls, ['discover','07'])
    def test_late_complete_r3_is_received_at_2059_and_not_after_2100(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); m,c,selection=self.fixture(root)
            selection['selected_revision']=selection['latest_seen_revision']=selection['latest_complete_revision']=3
            selection['revisions']=[{'revision':3,'receipt':str(root/'received/ep67/r3/receipt.json'),'complete':True}]
            calls=[]
            class Drive:
                def close(self): pass
            def discover(*args):
                (root/'state/ep67.json').write_text(json.dumps(selection)); return selection
            def deliver(argv):
                calls.append(argv); return {'status':'DELIVERED'}
            before=dt.datetime.fromisoformat('2026-10-30T20:59:00+08:00')
            self.assertEqual(m.run_tick(c,root/'contract.json',now=before,drive_factory=Drive,discover=discover,deliver=deliver)['status'],'DELIVERED')
            self.assertEqual(calls[0][-1],str(root/'state/ep67.json'))
            self.assertIn(str(root/'received/ep67/r3/receipt.json'),calls[0])
            after=dt.datetime.fromisoformat('2026-10-30T21:00:00+08:00')
            self.assertEqual(m.run_tick(c,root/'contract.json',now=after,drive_factory=lambda:self.fail('Drive opened after deadline'))['status'],'OUTSIDE_WINDOW')
    def test_outside_window_and_busy_do_no_io(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); m, c, selection = self.fixture(root)
            def forbidden(): self.fail('Drive must not open')
            self.assertEqual(m.run_tick(c, root/'c.json', now=dt.datetime.fromisoformat('2026-10-29T06:00:00+00:00'), drive_factory=forbidden)['status'], 'OUTSIDE_WINDOW')
            with (root/'receive.lock').open('a') as lock:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                self.assertEqual(m.run_tick(c, root/'c.json', now=dt.datetime.fromisoformat('2026-10-30T06:00:00+00:00'), drive_factory=forbidden)['status'], 'BUSY')
            self.assertTrue((root/'receive.lock').exists())
    def test_newer_partial_is_preserved_while_largest_complete_revision_is_delivered(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); m,c,s=self.fixture(root); s['selection_reason']='OLDER_COMPLETE_NEWER_INCOMPLETE'
            s['latest_seen_revision']=3
            s['revisions'].append({'revision':3,'receipt':str(root/'received/ep67/r3/receipt.json'),
                                   'complete':False,'missing':['candidate-review.md'],'warnings':['missing review']})
            class Drive:
                def close(self): pass
            calls=[]
            result=m.run_tick(c, root/'c.json', now=dt.datetime.fromisoformat('2026-10-30T06:00:00+00:00'),
                              drive_factory=Drive, discover=lambda *a:s,
                              deliver=lambda a:(calls.append(a) or {'status':'DELIVERED'}))
            self.assertEqual(result['status'],'DELIVERED')
            self.assertIn(str(root/'received/ep67/r2/receipt.json'),calls[0])
            self.assertEqual(result['newer_partial'][0]['missing'],['candidate-review.md'])

    def test_release_gate_checks_pins_and_formal_identity_without_opening_apps(self):
        from io import BytesIO
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); m,c,s = self.fixture(root)
            (root/'deploy').mkdir()
            contract_path=root/'deploy/drive-candidate-runtime.production.json'
            contract_path.write_text(json.dumps(c))
            config=root/'.podcast-local.json'
            config.write_text(json.dumps({'mode':'production-vm','writerHost':'jcv-dev'}))
            manifest=root/'deploy/vm-runtime-manifest.json'
            required=['deploy/drive-candidate-runtime.production.json',
                'deploy/systemd-user-formal/jcv-podcast-drive-receive.service',
                'deploy/systemd-user-formal/jcv-podcast-drive-receive.timer',
                'podcast/tools/discover-drive-deliveries.py','podcast/tools/receive-drive-drafts.py',
                'podcast/tools/run-drive-receive-tick.py','podcast/tools/run-drive-candidate-delivery.mjs',
                'podcast/tools/lib/drive-native-adapter.py','podcast/tools/lib/drive-session/readonly-apps-client.py',
                'podcast/tools/lib/drive-candidate-delivery.mjs',
                'podcast/tools/lib/drive-candidate-diagnostics.mjs']
            rows=[]
            for rel in required:
                path=root/rel
                if path!=contract_path:path.parent.mkdir(parents=True,exist_ok=True);path.write_text('sealed test source')
                rows.append({'path':rel,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
            manifest.write_text(json.dumps({'schema':'podcast-vm-runtime/v1','files':rows}))
            env={'PODCAST_VM_MANIFEST_SHA256':hashlib.sha256(manifest.read_bytes()).hexdigest(),
                 'PODCAST_VM_CONFIG_SHA256':hashlib.sha256(config.read_bytes()).hexdigest()}
            def metadata(request, timeout):
                key=request.full_url.split('/computeMetadata/v1/')[1]
                return BytesIO(m.IDENTITY[key].encode())
            with patch.object(m,'ROOT',root), patch.object(m.urllib.request,'urlopen',metadata):
                self.assertEqual(m.verify_release(contract_path,env),c)
                sealed=manifest.read_bytes()
                reduced=json.loads(sealed);reduced['files']=[r for r in rows if r['path']!='podcast/tools/lib/drive-native-adapter.py']
                manifest.write_text(json.dumps(reduced))
                reduced_env={**env,'PODCAST_VM_MANIFEST_SHA256':hashlib.sha256(manifest.read_bytes()).hexdigest()}
                with self.assertRaisesRegex(ValueError,'RUNTIME_REQUIRED_PIN_MISSING'):m.verify_release(contract_path,reduced_env)
                manifest.write_bytes(sealed)
                with self.assertRaisesRegex(ValueError,'MANIFEST_PIN_MISMATCH'):m.verify_release(contract_path,{})
                contract_path.write_text(contract_path.read_text()+' ')
                with self.assertRaisesRegex(ValueError,'SOURCE_PIN_MISMATCH'):m.verify_release(contract_path,env)
    def test_slow_discovery_cannot_start_writer_after_deadline(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); m,c,s=self.fixture(root)
            class Drive:
                def close(self): pass
            class Clock(dt.datetime):
                values=iter([dt.datetime.fromisoformat('2026-10-30T12:59:59+00:00'),dt.datetime.fromisoformat('2026-10-30T12:59:59+00:00'),dt.datetime.fromisoformat('2026-10-30T13:00:01+00:00')])
                @classmethod
                def now(cls, tz): return next(cls.values)
            with patch.object(m.datetime,'datetime',Clock):
                result=m.run_tick(c,root/'c.json',drive_factory=Drive,discover=lambda *a:s,
                                  deliver=lambda a:self.fail('writer started past deadline'))
            self.assertEqual(result['status'],'OUTSIDE_WINDOW')
    def test_live_clock_rechecks_after_waiting_for_lock(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); m,c,s=self.fixture(root)
            class Clock(dt.datetime):
                values=iter([dt.datetime.fromisoformat('2026-10-30T12:59:59+00:00'),dt.datetime.fromisoformat('2026-10-30T13:00:01+00:00')])
                @classmethod
                def now(cls,tz):return next(cls.values)
            with patch.object(m.datetime,'datetime',Clock):
                result=m.run_tick(c,root/'c.json',drive_factory=lambda:self.fail('Drive opened after deadline'))
            self.assertEqual(result['status'],'OUTSIDE_WINDOW')
    def test_unit_calendar_has_no_tick_at_or_after_deadline(self):
        import re
        timer=(Path(__file__).parents[2]/'deploy/systemd-user-formal/jcv-podcast-drive-receive.timer').read_text()
        calendars=re.findall(r'^OnCalendar=(.+)$',timer,re.M)
        self.assertTrue(calendars)
        for calendar in calendars:
            result=subprocess.run(['systemd-analyze','calendar','--base-time=2026-10-30 13:00:01 UTC',calendar],capture_output=True,text=True,check=True)
            self.assertIn('Wed 2026-11-04',result.stdout)
        evening=subprocess.run(['systemd-analyze','calendar','--base-time=2026-10-30 12:50:01 UTC',calendars[-1]],capture_output=True,text=True,check=True)
        self.assertIn('Fri 2026-10-30 20:55:00 CST',evening.stdout)
        after=subprocess.run(['systemd-analyze','calendar','--base-time=2026-10-30 12:55:01 UTC',calendars[-1]],capture_output=True,text=True,check=True)
        self.assertIn('Wed 2026-11-04',after.stdout)

    def test_failure_releases_lock_and_retry_reaches_writer(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);m,c,s=self.fixture(root)
            class Drive:
                def close(self): pass
            def fail(*args):raise ValueError('DRIVE_TOOL_ERROR')
            at=dt.datetime.fromisoformat('2026-10-30T06:00:00+00:00')
            with self.assertRaisesRegex(ValueError,'DRIVE_TOOL_ERROR'):
                m.run_tick(c,root/'c.json',now=at,drive_factory=Drive,discover=fail)
            result=m.run_tick(c,root/'c.json',now=at,drive_factory=Drive,discover=lambda *a:s,deliver=lambda a:{'status':'DELIVERED'})
            self.assertEqual(result['status'],'DELIVERED')
    def test_verify_only_has_no_drive_or_mutation(self):
        import contextlib,io
        m=load()
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);out=io.StringIO()
            with patch.object(m,'verify_release',return_value={}),patch.object(m,'run_tick',side_effect=AssertionError('must not tick')),contextlib.redirect_stdout(out):
                self.assertEqual(m.main(['--runtime-contract',str(root/'contract.json'),'--verify-only']),0)
            self.assertEqual(json.loads(out.getvalue()),{'status':'VERIFIED_ONLY'})
            self.assertEqual(list(root.iterdir()),[])

if __name__ == '__main__': unittest.main()
