import sys
sys.dont_write_bytecode = True
import copy, datetime as dt, fcntl, hashlib, importlib.util, json, os, shutil, subprocess, tempfile, unittest
from unittest.mock import patch
from pathlib import Path

def load():
    source = Path(__file__).with_name('run-drive-receive-tick.py')
    if not source.exists(): raise AssertionError('receive tick source absent')
    spec = importlib.util.spec_from_file_location('receive_tick', source)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m

class TickTests(unittest.TestCase):
    def test_received_preflight(self):
        import contextlib, io
        # Fake Drive and both transports. Run the actual preflight CLI parser,
        # candidate checks, receipt writer and notification dedupe in Node.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            m, contract, _ = self.fixture(root)
            podcast = root/'podcast'
            episode = 'ep901'
            (root/'.podcast-local.json').write_text(json.dumps({'recordingNotionWriter':'claude-app'}))
            (podcast/'episode-registry.json').write_text(json.dumps({'active_episode':episode, 'episodes':{
                episode:{'air_date':'2032-01-02', 'slot_type':'fri', 'status':'in_production'}}}))
            contract.update(candidate_root=str(podcast/'data/drive-candidates'),
                            received_root=str(podcast/'data/drive-received'), node_binary='node')
            latest = podcast/'data/recording-preflight'/episode/'latest.json'
            alerts = []
            calls, messages = [], root/'telegram.jsonl'
            def telegram():
                return [json.loads(s) for s in messages.read_text().splitlines()] if messages.exists() else []
            class Drive:
                def close(self): pass
            node = subprocess.run
            wrapper = """
                import fs from 'node:fs'
                const [script, podcastDir, messages, ...argv] = process.argv.slice(1)
                process.argv = [process.execPath]
                const { runRecordingPreflightCli } = await import(script)
                const { notifyLaneResult, settleSecondaries } = await import(new URL('./lib/production-notify.mjs', 'file://' + script))
                const notify = args => notifyLaneResult({...args, transport: async () => ({outcome:'sent'}),
                    secondaries:[{channel:'telegram', transport:async message => {
                        fs.appendFileSync(messages, JSON.stringify(message) + '\\n')
                        return {outcome:'sent', channel:'telegram'}
                    }}]})
                process.exitCode = await runRecordingPreflightCli({argv, podcastDir, notify})
                await settleSecondaries()
            """
            def tick(revision, script, fault=None):
                received = Path(contract['received_root'])/episode/f'r{revision}'
                receipt = received/'receipt.json'
                row = dict(revision=revision, complete=True, receipt=str(receipt))
                selection = dict(selection_reason='LATEST_COMPLETE', selected_revision=revision,
                                 latest_seen_revision=revision, latest_complete_revision=revision, revisions=[row])
                directory = Path(contract['candidate_root'])/episode/f'r{revision}'
                state = directory/'delivery-state.json'
                def deliver(argv):
                    if not state.exists():
                        directory.mkdir(parents=True)
                        received.mkdir(parents=True)
                        sources = {}
                        for name, raw in [('broadcast-script.md',script), ('title-and-description.md',b'title'),
                                          ('candidate-review.md',b'review')]:
                            (directory/name).write_bytes(raw)
                            (received/name).write_bytes(raw)
                            sources[name] = dict(sha256=hashlib.sha256(raw).hexdigest(), bytes=len(raw))
                        receipt.write_text(json.dumps(dict(episode=episode, revision=revision, complete=True,
                            files=[dict(name=k, path=str(received/k), **v) for k,v in sources.items()])))
                        state.write_text(json.dumps(dict(status='DELIVERED', episode=episode, revision=revision,
                            received_receipt=dict(sha256=hashlib.sha256(receipt.read_bytes()).hexdigest()),
                            candidate_path=str(directory), complete=True, sources=sources)))
                    return {'status':'DELIVERED'}
                def child(argv, **kwargs):
                    if Path(argv[1]).name == 'send-ops-alert.mjs':
                        alerts.append(argv[-1])
                        return subprocess.CompletedProcess(argv, 0, b'{"action":"notified"}')
                    calls.append(revision)
                    if fault == 'TIMEOUT': raise subprocess.TimeoutExpired(argv, kwargs['timeout'])
                    if fault == 'ERROR': raise OSError('private error')
                    if fault == 'CHILD': return subprocess.CompletedProcess(argv, 1, b'', b'private error')
                    result = node(['node','--input-type=module','-e',wrapper,'--',argv[1],str(podcast),str(messages),
                                   *argv[2:]], **kwargs)
                    if fault == 'AFTER_WRITE': raise subprocess.TimeoutExpired(argv, kwargs['timeout'])
                    return result
                log = io.StringIO()
                with patch.object(m.subprocess,'run',side_effect=child), contextlib.redirect_stderr(log):
                    result = m.run_tick(contract, root/'contract.json', now=dt.datetime.fromisoformat('2032-01-02T14:00:00+08:00'),
                                        drive_factory=Drive, discover=lambda *args:selection, deliver=deliver)
                self.assertEqual(result['status'], 'DELIVERED')
                print(f'r{revision}', result['status'], 'preflight', result.get('preflight'), 'latest', latest.exists(),
                      'calls', len(calls), 'Telegram', len(telegram()), log.getvalue().strip())
                if fault and fault != 'AFTER_WRITE':
                    self.assertIn(fault, result['preflight']['reason'])
                    self.assertIn(result['preflight']['reason'], log.getvalue())
                    self.assertNotIn('private error', str(result) + log.getvalue())
                return state.stat().st_mtime_ns
            first = tick(0, b'one')
            self.assertEqual(calls, [0])
            self.assertEqual(tick(0, b'one'), first)
            self.assertEqual(len(telegram()), 1)
            self.assertEqual(json.loads(latest.read_bytes())['checked_draft']['revision'], 'r0')
            for rev, raw, status in [(1,b'one','READY'), (2,b'two','READY'), (3,b' ','CODE_ACTION_REQUIRED')]:
                tick(rev, raw)
                receipt = json.loads(latest.read_bytes())
                self.assertEqual(receipt['episode'], episode)
                original = Path(contract['received_root'])/episode/f'r{rev}'/'receipt.json'
                checked = receipt['checked_draft']
                self.assertEqual(checked, dict(episode=episode, revision=f'r{rev}', checked_at=receipt['checked_at'],
                    script_sha256=hashlib.sha256(raw).hexdigest(), receipt_sha256=hashlib.sha256(original.read_bytes()).hexdigest()))
                self.assertIsNotNone(dt.datetime.fromisoformat(checked['checked_at'].replace('Z','+00:00')).tzinfo)
                print('checked_draft', checked)
                self.assertEqual(receipt['status'], status)
                self.assertEqual(len(telegram()), rev)
                self.assertIn('r0' if rev == 1 else f'r{rev}', str(telegram()[-1]))
            self.assertEqual(calls, [0,1,2,3])
            self.assertEqual(len(telegram()), 3)
            print(messages.read_text().strip())
            tick(3, b' ')
            self.assertEqual(calls.count(3), 1, 'a written CODE_ACTION_REQUIRED counts')
            before = latest.read_bytes()
            stamp = tick(4, b'recovery', 'ERROR')
            self.assertEqual(latest.read_bytes(), before)
            self.assertEqual(tick(4, b'recovery'), stamp)
            tick(4, b'recovery')
            self.assertEqual(calls.count(4), 2)
            self.assertEqual(json.loads(latest.read_bytes())['checked_draft']['revision'], 'r4')
            self.assertEqual(alerts, [])
            before = latest.read_bytes()
            for fault in ['TIMEOUT','CHILD','TIMEOUT']:
                tick(5, b'timeout', fault)
                self.assertEqual(latest.read_bytes(), before)
                self.assertEqual(len(alerts), int(calls.count(5) == 3))
            tick(5, b'timeout')
            self.assertEqual(calls.count(5), 3)
            self.assertEqual(alerts, ['ep901 r5 錄前檢查跑不起來：PREFLIGHT_TIMEOUT'])
            print('ops alert', alerts[0])
            self.assertEqual(len(telegram()), 4)
            tick(6, b'two')
            (podcast/episode).mkdir()
            (podcast/episode/'owner-dependency.json').write_text('{}')
            tick(7, b'two')
            self.assertEqual(len(telegram()), 6)
            self.assertIn('CODE_ACTION_REQUIRED', telegram()[-1]['body'])
            self.assertIn('r7', telegram()[-1]['title'])
            tick(8, b'written', 'AFTER_WRITE')
            tick(8, b'written')
            self.assertEqual(calls.count(8), 1, 'timeout after writing must not retry')
            self.assertEqual(len(alerts), 1)

    def test_t26_real_discovery_partial_pair_reaches_real_candidate_consumer(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); m,c,_=self.fixture(root)
            helpers=m.module('discover_helpers',Path(__file__).with_name('discover-drive-deliveries.test.py'))
            drive=helpers.FakeDrive(); drive.revision(2, missing=['candidate-review.md'])
            drive.close=lambda:None
            # Synthetic Drive seam; exact tracked EP67 originals, true discovery,
            # tick and Node CLI consumer. No native/recording claim.
            identity={'host':'Mac-mini'}
            registry={'active_episode':'ep67','episodes':{'ep67':{'status':'in_production','air_date':'2026-10-28'}}}
            (root/'podcast/episode-registry.json').write_text(json.dumps(registry))
            # Run the real CLI against the same isolated tree that receives the files.
            tools = root/'podcast/tools'
            tools.mkdir()
            cli = Path(__file__).resolve().with_name('podcast-recording-preflight.mjs')
            shutil.copyfile(cli, tools/cli.name)
            (tools/'lib').symlink_to(cli.parent/'lib', target_is_directory=True)
            (root/'.podcast-local.json').write_text(json.dumps({'recordingNotionWriter':'claude-app'}))
            m.ROOT = root
            c.update(schema='drive-candidate-runtime/v1',identity=identity,node_binary='node',
                     received_root=str(root/'podcast/data/drive-received'),
                     candidate_root=str(root/'podcast/data/drive-candidates'))
            contract=root/'contract.json';contract.write_text(json.dumps(c))
            calls=[]
            def deliver(argv):
                calls.append(argv)
                source=Path(__file__).with_name('run-drive-candidate-delivery.mjs')
                script='const argv=process.argv.slice(1);process.argv=[process.execPath];const {runDriveCandidateCli}=await import('+json.dumps(source.as_uri())+'); console.log(JSON.stringify(await runDriveCandidateCli({argv,readHostIdentity:async()=>('+json.dumps(identity)+')})))'
                child=subprocess.run(['node','--input-type=module','-e',script,'--',*argv[2:]],text=True,capture_output=True)
                self.assertEqual(child.returncode,0,child.stderr)
                return json.loads(child.stdout)
            at=dt.datetime.fromisoformat('2026-10-30T06:00:00+00:00')
            result=m.run_tick(c,contract,now=at,drive_factory=lambda:drive,discover=helpers.m.discover,deliver=deliver)
            self.assertEqual(result['status'],'DELIVERED')
            self.assertNotIn('preflight', result)
            self.assertIsNone(result['selected_revision'])
            self.assertEqual(result['readable_revision'],2)
            self.assertFalse(result['complete'])
            self.assertIn('MISSING_CANDIDATE_REVIEW',result['warnings'])
            self.assertEqual(result['recording_handoff']['status'],'CANDIDATE_ONLY')
            candidate=Path(result['candidate_path'])
            receipt = Path(c['received_root'])/registry['active_episode']/'r2/receipt.json'
            for row in json.loads(receipt.read_text())['files']:
                self.assertEqual((candidate/row['name']).read_bytes(),Path(row['path']).read_bytes())
            replay=m.run_tick(c,contract,now=at,drive_factory=lambda:drive,discover=helpers.m.discover,deliver=deliver)
            self.assertEqual(replay['signature'],result['signature'])
            self.assertEqual(len(calls),2)
            drive.add(helpers.FIXTURE['candidate-review.md']['id']+'_2','candidate-review.md','rev-2',
                      'text/markdown',helpers.RAW['candidate-review.md'])
            with patch.dict(os.environ, {'PODCAST_DISABLE_TELEGRAM_ALERT':'1', 'PODCAST_DISABLE_DESKTOP_ALERT':'1'}):
                completed=m.run_tick(c,contract,now=at,drive_factory=lambda:drive,discover=helpers.m.discover,deliver=deliver)
            self.assertTrue(completed['complete'])
            self.assertEqual(completed['preflight'], {'status':'READY', 'revision':'r2'})
            latest = root/'podcast/data/recording-preflight'/registry['active_episode']/'latest.json'
            checked = json.loads(latest.read_bytes())['checked_draft']
            self.assertEqual(checked['revision'], 'r2')
            self.assertEqual(checked['script_sha256'], completed['sources']['broadcast-script.md']['sha256'])
            self.assertEqual(checked['receipt_sha256'], hashlib.sha256(receipt.read_bytes()).hexdigest())
            self.assertEqual(completed['selected_revision'],2)
            self.assertEqual(completed['sources']['broadcast-script.md'],result['sources']['broadcast-script.md'])
            self.assertTrue((candidate/'candidate-review.md').is_file())

    def test_older_partial_does_not_block_a_newer_complete_revision(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);m,c,s=self.fixture(root)
            s['revisions'].insert(0,{'revision':1,'receipt':str(root/'received/ep67/r1/receipt.json'),
                                    'complete':False,'missing':['candidate-review.md']})
            class Drive:
                def close(self):pass
            calls=[]
            result=m.run_tick(c,root/'contract.json',now=dt.datetime.fromisoformat('2026-10-30T06:00:00+00:00'),
                drive_factory=Drive,discover=lambda *args:s,deliver=lambda argv:(calls.append(argv) or {'status':'DELIVERED'}))
            self.assertEqual(len(calls),1)
            self.assertEqual(result['selected_revision'],2)

    def test_partial_with_wrong_identity_or_path_or_ambiguous_revision_never_delivers(self):
        for fault in ('wrong-episode','wrong-path','ambiguous','missing-pair'):
            with self.subTest(fault=fault), tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp);m,c,s=self.fixture(root)
                s.update(selected_revision=None,latest_complete_revision=None,selection_reason='NO_UNAMBIGUOUS_COMPLETE_REVISION')
                row=s['revisions'][0];row['complete']=False
                receipt=Path(row['receipt']);receipt.parent.mkdir(parents=True)
                receipt.write_text(json.dumps({'episode':'ep98' if fault=='wrong-episode' else 'ep67',
                    'revision':2,'complete':False,'files':[{'name':'broadcast-script.md'}]}))
                if fault=='wrong-path':row['receipt']=str(root/'foreign.json')
                if fault=='ambiguous':s['warnings']=['REVISION_FOLDER_AMBIGUOUS_OR_WRONG_PARENT:r3']
                class Drive:
                    def close(self):pass
                def run():return m.run_tick(c,root/'contract.json',now=dt.datetime.fromisoformat('2026-10-30T06:00:00+00:00'),
                    drive_factory=Drive,discover=lambda *args:s,deliver=lambda argv:self.fail('invalid partial delivered'))
                if fault in ('wrong-episode','wrong-path'):
                    with self.assertRaisesRegex(ValueError,'RUNTIME_PARTIAL_RECEIPT'):run()
                else:self.assertEqual(run()['status'],'NO_LATEST_COMPLETE')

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
            partial=root/'received/ep67/r3/receipt.json'; partial.parent.mkdir(parents=True)
            partial.write_text(json.dumps({'episode':'ep67','revision':3,'complete':False,
                'files':[{'name':'broadcast-script.md'},{'name':'title-and-description.md'}]}))
            class Drive:
                def close(self): pass
            calls=[]
            result=m.run_tick(c, root/'c.json', now=dt.datetime.fromisoformat('2026-10-30T06:00:00+00:00'),
                              drive_factory=Drive, discover=lambda *a:s,
                              deliver=lambda a:(calls.append(a) or {'status':'DELIVERED'}))
            self.assertEqual(result['status'],'DELIVERED')
            self.assertIn(str(root/'received/ep67/r2/receipt.json'),calls[0])
            self.assertEqual(result['newer_partial'][0]['missing'],['candidate-review.md'])
            self.assertEqual(result['selected_revision'],2)
            self.assertEqual(result['readable_revision'],3)
            self.assertEqual(len(calls),2)

    def test_release_gate_checks_pins_and_formal_identity_without_opening_apps(self):
        from io import BytesIO
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); m,c,s = self.fixture(root)
            (root/'deploy').mkdir()
            contract_path=root/'deploy/drive-candidate-runtime.production.json'
            contract_path.write_text(json.dumps(c))
            config=root/'.podcast-local.json'
            config.write_text(json.dumps({'mode':'production-vm','writerHost':'Mac-mini'}))
            manifest=root/'deploy/vm-runtime-manifest.json'
            required=['deploy/drive-candidate-runtime.production.json',
                'deploy/systemd-user-formal/jcv-podcast-drive-receive.service',
                'deploy/systemd-user-formal/jcv-podcast-drive-receive.timer',
                'podcast/tools/discover-drive-deliveries.py','podcast/tools/receive-drive-drafts.py',
                'podcast/tools/run-drive-receive-tick.py','podcast/tools/run-drive-candidate-delivery.mjs',
                'podcast/tools/lib/drive-native-adapter.py','podcast/tools/lib/drive-session/readonly-apps-client.py',
                'podcast/tools/lib/drive-api-reader.py','podcast/tools/lib/drive_api_uploader.py',
                'podcast/tools/send-ops-alert.mjs','podcast/tools/lib/telegram-transport.mjs',
                'podcast/tools/lib/telegram-channel-config.mjs',
                'podcast/tools/podcast-recording-preflight.mjs','podcast/tools/lib/production-notify.mjs',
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
            with patch.object(m,'ROOT',root):
                with patch('socket.gethostname',return_value='Mac-mini.local'):
                    self.assertEqual(m.verify_release(contract_path,env),c)
                for bad_host in ('jcv-dev', 'jcv-code-dev', 'linux-ci'):
                    with patch('socket.gethostname',return_value=bad_host), self.assertRaisesRegex(ValueError,'RUNTIME_FORMAL_HOST_REQUIRED'):
                        m.verify_release(contract_path,env)
                with patch('socket.gethostname',return_value='Mac-mini.local'):
                    sealed_contract=contract_path.read_bytes()
                    sealed=manifest.read_bytes()
                    legacy_contract={**c,'host':'jcv-dev','identity':{'instance/name':'jcv-dev'}}
                    contract_path.write_text(json.dumps(legacy_contract))
                    legacy_rows=[{**r,'sha256':hashlib.sha256(contract_path.read_bytes()).hexdigest()} if r['path']=='deploy/drive-candidate-runtime.production.json' else r for r in rows]
                    manifest.write_text(json.dumps({'schema':'podcast-vm-runtime/v1','files':legacy_rows}))
                    legacy_env={**env,'PODCAST_VM_MANIFEST_SHA256':hashlib.sha256(manifest.read_bytes()).hexdigest()}
                    with self.assertRaisesRegex(ValueError,'RUNTIME_CONTRACT_INVALID'):
                        m.verify_release(contract_path,legacy_env)
                    contract_path.write_bytes(sealed_contract)
                    manifest.write_bytes(sealed)
                    config.write_text(json.dumps({'mode':'production-vm','writerHost':'jcv-dev'}))
                    bad_cfg_env={**env,'PODCAST_VM_CONFIG_SHA256':hashlib.sha256(config.read_bytes()).hexdigest()}
                    with self.assertRaisesRegex(ValueError,'RUNTIME_CONFIG_PIN_MISMATCH'):
                        m.verify_release(contract_path,bad_cfg_env)
                    config.write_text(json.dumps({'mode':'production-vm','writerHost':'Mac-mini'}))
                    for missing in ('podcast/tools/podcast-recording-preflight.mjs','podcast/tools/lib/production-notify.mjs',
                                    'podcast/tools/lib/drive-native-adapter.py','podcast/tools/lib/drive-api-reader.py',
                                    'podcast/tools/lib/drive_api_uploader.py','podcast/tools/send-ops-alert.mjs',
                                    'podcast/tools/lib/telegram-transport.mjs','podcast/tools/lib/telegram-channel-config.mjs'):
                        reduced=json.loads(sealed);reduced['files']=[r for r in rows if r['path']!=missing]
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
        # systemd-analyze displays the next elapse in the process timezone.
        calendar_env={**os.environ,'TZ':'Asia/Taipei'}
        timer=(Path(__file__).parents[2]/'deploy/systemd-user-formal/jcv-podcast-drive-receive.timer').read_text()
        calendars=re.findall(r'^OnCalendar=(.+)$',timer,re.M)
        self.assertTrue(calendars)
        for calendar in calendars:
            result=subprocess.run(['systemd-analyze','calendar','--base-time=2026-10-30 13:00:01 UTC',calendar],capture_output=True,text=True,check=True,env=calendar_env)
            self.assertIn('Wed 2026-11-04',result.stdout)
        evening=subprocess.run(['systemd-analyze','calendar','--base-time=2026-10-30 12:50:01 UTC',calendars[-1]],capture_output=True,text=True,check=True,env=calendar_env)
        self.assertIn('Fri 2026-10-30 20:55:00 CST',evening.stdout)
        after=subprocess.run(['systemd-analyze','calendar','--base-time=2026-10-30 12:55:01 UTC',calendars[-1]],capture_output=True,text=True,check=True,env=calendar_env)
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

    def test_stopped_line_names_stage_and_redacted_error_class(self):
        # EP77 (2026-12-02): 82 ticks printed only RUNTIME_INPUT_OR_TRANSPORT_ERROR.
        import contextlib,io
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);m,c,s=self.fixture(root);original=m.run_tick
            at=dt.datetime.fromisoformat('2026-12-02T06:00:00+00:00')
            def child_died():
                error=RuntimeError('BOUNDED_RPC_METADATA_DEADLINE');error.rpc_method,error.child_exit='initialize',1;raise error
            class Drive:
                def close(self):pass
            def leaky(*args):raise RuntimeError('auth failed token=sk-secret /Users/someone/.codex')
            cases=[(dict(drive_factory=child_died),{'status':'STOPPED','reason':'RUNTIME_INPUT_OR_TRANSPORT_ERROR',
                     'stage':'drive_open','error':'RuntimeError: BOUNDED_RPC_METADATA_DEADLINE','rpc_method':'initialize','child_exit':1}),
                   (dict(drive_factory=Drive,discover=leaky),{'status':'STOPPED','reason':'RUNTIME_INPUT_OR_TRANSPORT_ERROR',
                     'stage':'discover','error':'RuntimeError'}),
                   (dict(drive_factory=Drive,discover=lambda *a:(_ for _ in ()).throw(ValueError('LIST_LIMIT_REACHED'))),
                    {'status':'STOPPED','reason':'LIST_LIMIT_REACHED','stage':'discover','error':'ValueError: LIST_LIMIT_REACHED'})]
            for injected,expected in cases:
                out=io.StringIO()
                tick=lambda contract,path,trace:original(contract,path,now=at,trace=trace,**injected)
                with patch.object(m,'verify_release',return_value=c),patch.object(m,'run_tick',tick),contextlib.redirect_stdout(out):
                    self.assertEqual(m.main(['--runtime-contract',str(root/'contract.json')]),2)
                self.assertEqual(json.loads(out.getvalue()),{**expected,'notification':'send_failed'})
                self.assertNotIn('secret',out.getvalue());self.assertNotIn('/Users',out.getvalue())
            out=io.StringIO()
            with patch.object(m,'verify_release',side_effect=ValueError('RUNTIME_MANIFEST_PIN_MISMATCH')),contextlib.redirect_stdout(out):
                self.assertEqual(m.main(['--runtime-contract',str(root/'contract.json')]),2)
            self.assertEqual(json.loads(out.getvalue())['stage'],'verify_release')
            self.assertEqual(json.loads(out.getvalue())['notification'],'unverified_contract')

    def run_main(self,m,c,tick):
        import contextlib,io
        out=io.StringIO()
        with patch.object(m,'verify_release',return_value=c),patch.object(m,'run_tick',tick),contextlib.redirect_stdout(out):
            rc=m.main(['--runtime-contract','/nonexistent/contract.json'])
        return rc,out.getvalue()

    def fake_alert(self, c):
        # Keep the real ops key, lock, channel check and receipts. Never load credentials.
        podcast = Path(c['podcast_dir'])
        c['node_binary'] = shutil.which('node')
        ops = Path(__file__).resolve().with_name('send-ops-alert.mjs')
        (podcast/'tools').mkdir()
        (podcast/'tools/send-ops-alert.mjs').write_text("""
import { sendOpsAlert } from %s
import fs from 'node:fs'
const [title, body] = process.argv.slice(2)
const podcastDir = %s
const transport = async message => {
  fs.appendFileSync(podcastDir + '/sent', JSON.stringify(message) + '\\n')
  return { outcome: fs.existsSync(podcastDir + '/fail') ? 'failed' : 'sent' }
}
console.log(JSON.stringify(await sendOpsAlert({podcastDir, title, body, transport, env: {}})))
""" % (json.dumps(ops.as_uri()), json.dumps(str(podcast))))
        notify = podcast/'data/production-notify'
        notify.mkdir(parents=True)
        (notify/'telegram-channel.json').write_text(json.dumps({'enabled': True, 'env_file': str(podcast/'unused')}))
        return podcast

    def test_token_rejection_daily_alert(self):
        with tempfile.TemporaryDirectory() as tmp:
            m,c,_ = self.fixture(Path(tmp))
            podcast = self.fake_alert(c)
            reader = m.module('reader', Path(__file__).resolve().parent/'lib/drive-api-reader.py')
            drive = reader.DriveApiReader.__new__(reader.DriveApiReader)
            drive.api = m.module('api', reader.UPLOADER)
            def rejected(contract, path, trace):
                trace['stage'] = 'discover'
                def refresh():
                    raise drive.api.Stop('TOKEN_REFRESH_REJECTED', 'HTTP 400 invalid_grant')
                drive._call(refresh)
            def tick(at, run=rejected):
                class Clock(dt.datetime):
                    @classmethod
                    def now(cls,tz): return cls.fromisoformat(at).astimezone(tz)
                with patch.object(m.datetime,'datetime',Clock):
                    rc,out = self.run_main(m,c,run)
                self.assertEqual(rc,2)
                return json.loads(out)
            first = tick('2026-12-16T05:36:00+00:00')
            self.assertEqual(first['reason'],'TOKEN_REFRESH_REJECTED')
            self.assertEqual(first.get('notification'),'notified')
            self.assertEqual(tick('2026-12-16T05:41:00+00:00')['notification'],'deduped')
            def changed(contract,path,trace):
                trace['stage'] = 'drive_open'
                raise ValueError('TOKEN_REFRESH_REJECTED')
            self.assertEqual(tick('2026-12-16T12:55:00+00:00',changed)['notification'],'deduped')
            def other(contract,path,trace):
                trace['stage'] = 'discover'
                try: raise drive.api.Stop('DRIVE_READ_REJECTED','HTTP 403 fake-token drive-id draft.md')
                except drive.api.Stop: raise ValueError('DRIVE_READ_REJECTED') from None
            self.assertEqual(tick('2026-12-16T12:56:00+00:00',other)['notification'],'notified')
            self.assertEqual(tick('2026-12-16T16:01:00+00:00')['notification'],'notified')
            sent = [json.loads(line) for line in (podcast/'sent').read_text().splitlines()]
            self.assertEqual(len(sent),3)
            self.assertEqual([row['body'] for row in sent], [
                '2026-12-16 discover TOKEN_REFRESH_REJECTED invalid_grant',
                '2026-12-16 discover DRIVE_READ_REJECTED',
                '2026-12-17 discover TOKEN_REFRESH_REJECTED invalid_grant'])
            self.assertNotRegex(json.dumps(sent),r'fake-token|drive-id|draft.md')

    def test_waits_do_not_touch_notifications(self):
        with tempfile.TemporaryDirectory() as tmp:
            m,c,_ = self.fixture(Path(tmp))
            for status in ('OUTSIDE_WINDOW','BUSY','NO_LATEST_COMPLETE'):
                with patch.object(m.subprocess,'run') as node:
                    rc,out = self.run_main(m,c,lambda *a,**kw:{'status':status})
                    node.assert_not_called()
                self.assertEqual((rc,json.loads(out)),(0,{'status':status}))
                self.assertFalse((Path(c['podcast_dir'])/'data/production-notify').exists())

    def test_failed_alert_retries_and_preserves_stop(self):
        with tempfile.TemporaryDirectory() as tmp:
            m,c,_ = self.fixture(Path(tmp))
            podcast = self.fake_alert(c)
            (podcast/'fail').touch()
            stop = {'status':'STOPPED','stage':'discover','reason':'TOKEN_REFRESH_REJECTED'}
            for expected in ('send_failed','notified'):
                rc,out = self.run_main(m,c,lambda *a,**kw:dict(stop))
                self.assertEqual((rc,json.loads(out)),(2,{**stop,'notification':expected}))
                if expected == 'send_failed': (podcast/'fail').unlink()
            self.assertEqual(len((podcast/'sent').read_text().splitlines()),2)

    def test_only_program_defined_codes_reach_reason_or_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);m,c,s=self.fixture(root)
            def raising(error):
                def tick(contract,path,trace):trace['stage']='discover';raise error
                return tick
            weird=RuntimeError('BOUNDED_RPC_METADATA_DEADLINE');weird.rpc_method,weird.child_exit='sk-SECRET/x',True
            huge=RuntimeError('BOUNDED_RPC_METADATA_DEADLINE');huge.rpc_method,huge.child_exit='mcpServer/tool/call',10**12
            forged=RuntimeError('RPC_ERROR_CODE_12345');forged.rpc_code=429
            cases=[(ValueError('DRIVE_SECRET_TOKEN_ABC'),{'reason':'RUNTIME_INPUT_OR_TRANSPORT_ERROR','error':'ValueError'}),
                   (ValueError('SKLIVE1234ABCDSECRET'),{'reason':'RUNTIME_INPUT_OR_TRANSPORT_ERROR','error':'ValueError'}),
                   (RuntimeError('READONLY_SECRET_VALUE'),{'reason':'RUNTIME_INPUT_OR_TRANSPORT_ERROR','error':'RuntimeError'}),
                   (RuntimeError('RPC_ERROR_CODE_SECRET'),{'reason':'RUNTIME_INPUT_OR_TRANSPORT_ERROR','error':'RuntimeError'}),
                   (RuntimeError('RPC_ERROR_CODE_INVALID'),{'reason':'RUNTIME_INPUT_OR_TRANSPORT_ERROR','error':'RuntimeError: RPC_ERROR_CODE_INVALID'}),
                   # A plain exception that merely looks like a decoded RPC code prints its class only.
                   (RuntimeError('RPC_ERROR_CODE_429'),{'reason':'RUNTIME_INPUT_OR_TRANSPORT_ERROR','error':'RuntimeError'}),
                   (RuntimeError('RPC_ERROR_CODE_987654'),{'reason':'RUNTIME_INPUT_OR_TRANSPORT_ERROR','error':'RuntimeError'}),
                   (forged,{'reason':'RUNTIME_INPUT_OR_TRANSPORT_ERROR','error':'RuntimeError'}),
                   (ValueError('RPC_ERROR_CODE_INVALID'),{'reason':'RUNTIME_INPUT_OR_TRANSPORT_ERROR','error':'ValueError: RPC_ERROR_CODE_INVALID'}),
                   (ValueError('READONLY_TOOLS_UNAVAILABLE'),{'reason':'READONLY_TOOLS_UNAVAILABLE','error':'ValueError: READONLY_TOOLS_UNAVAILABLE'}),
                   (RuntimeError('READONLY_APP_SERVER_OVERRIDE_UNLOADABLE'),{'reason':'READONLY_APP_SERVER_OVERRIDE_UNLOADABLE','error':'RuntimeError: READONLY_APP_SERVER_OVERRIDE_UNLOADABLE'}),
                   (weird,{'reason':'RUNTIME_INPUT_OR_TRANSPORT_ERROR','error':'RuntimeError: BOUNDED_RPC_METADATA_DEADLINE'}),
                   (huge,{'reason':'RUNTIME_INPUT_OR_TRANSPORT_ERROR','error':'RuntimeError: BOUNDED_RPC_METADATA_DEADLINE','rpc_method':'mcpServer/tool/call'})]
            for error,expected in cases:
                rc,out=self.run_main(m,c,raising(error))
                self.assertEqual(rc,2)
                self.assertEqual(json.loads(out),{'status':'STOPPED','stage':'discover','notification':'send_failed',**expected},out)
                self.assertNotIn('SECRET',out)
    def test_slow_apps_open_cannot_start_discovery_after_deadline(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); m,c,s=self.fixture(root); closed=[]
            class Drive:
                def close(self): closed.append(True)
            class Clock(dt.datetime):
                values=iter([dt.datetime.fromisoformat('2026-10-30T12:59:00+00:00'),dt.datetime.fromisoformat('2026-10-30T12:59:00+00:00'),dt.datetime.fromisoformat('2026-10-30T13:00:01+00:00')])
                @classmethod
                def now(cls, tz): return next(cls.values)
            with patch.object(m.datetime,'datetime',Clock):
                result=m.run_tick(c,root/'c.json',drive_factory=Drive,discover=lambda *a:self.fail('discovery after deadline'),
                                  deliver=lambda a:self.fail('writer after deadline'))
            self.assertEqual(result,{'status':'OUTSIDE_WINDOW'});self.assertEqual(closed,[True])
    def test_07_json_stop_keeps_only_its_own_defined_code(self):
        m=load()
        class Done:
            def __init__(self,out,rc):self.stdout,self.returncode=out.encode(),rc
        for out,rc,expected in ((json.dumps({'status':'STOPPED','reason':'CANDIDATE_REGISTRY_IDENTITY'}),2,{'status':'STOPPED','reason':'CANDIDATE_REGISTRY_IDENTITY'}),
                                (json.dumps({'status':'STOPPED','reason':'CANDIDATE_SECRET_TOKEN_XYZ'}),2,{'status':'STOPPED','reason':'CANDIDATE_INPUT_OR_DELIVERY_ERROR'}),
                                (json.dumps({'status':'STOPPED','reason':{'k':'v'}}),2,{'status':'STOPPED','reason':'CANDIDATE_INPUT_OR_DELIVERY_ERROR'}),
                                (json.dumps({'status':'DELIVERED','candidate_path':'/private'}),0,{'status':'DELIVERED'}),
                                (json.dumps({'status':'BUSY'}),0,{'status':'BUSY'})):
            with patch.object(m.subprocess,'run',return_value=Done(out,rc)):
                self.assertEqual(m.deliver_cli(['node']),expected)
        with patch.object(m.subprocess,'run',return_value=Done(json.dumps({'status':'sk-SECRET'}),2)):
            with self.assertRaisesRegex(ValueError,'^RUNTIME_DELIVERY_RESPONSE_INVALID$'):m.deliver_cli(['node'])
    def test_mixed_rounds_report_each_round_and_exit_nonzero_on_any_stop(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); m,c,s=self.fixture(root); s['selection_reason']='OLDER_COMPLETE_NEWER_INCOMPLETE'
            s['latest_seen_revision']=3
            s['revisions'].append({'revision':3,'receipt':str(root/'received/ep67/r3/receipt.json'),'complete':False,'missing':['candidate-review.md']})
            partial=root/'received/ep67/r3/receipt.json'; partial.parent.mkdir(parents=True)
            partial.write_text(json.dumps({'episode':'ep67','revision':3,'complete':False,
                'files':[{'name':'broadcast-script.md'},{'name':'title-and-description.md'}]}))
            class Drive:
                def close(self): pass
            at=dt.datetime.fromisoformat('2026-10-30T06:00:00+00:00')
            def tick_with(results):
                answers=iter(results)
                return lambda contract,path,trace:m.__dict__['_orig_run_tick'](contract,path,now=at,trace=trace,drive_factory=Drive,
                                                                       discover=lambda *a:s,deliver=lambda a:next(answers))
            m._orig_run_tick=m.run_tick
            podcast = self.fake_alert(c)
            rc,out=self.run_main(m,c,tick_with([{'status':'DELIVERED'},{'status':'STOPPED','reason':'CANDIDATE_SELECTION_DRIFT'}]))
            value=json.loads(out)
            self.assertEqual(value['notification'],'notified')
            self.assertTrue(json.loads((podcast/'sent').read_text())['body'].endswith(' deliver CANDIDATE_SELECTION_DRIFT'))
            self.assertEqual(rc,2);self.assertEqual(value['status'],'DELIVERED');self.assertEqual(value['stage'],'deliver')
            self.assertEqual(value['stopped_rounds'],1)
            self.assertEqual(value['deliveries'],[{'revision':2,'status':'DELIVERED'},{'revision':3,'status':'STOPPED','reason':'CANDIDATE_SELECTION_DRIFT'}])
            rc,out=self.run_main(m,c,tick_with([{'status':'DELIVERED'},{'status':'DELIVERED'}]))
            value=json.loads(out)
            self.assertEqual(rc,0);self.assertNotIn('stopped_rounds',value);self.assertNotIn('stage',value)
            self.assertEqual([r['status'] for r in value['deliveries']],['DELIVERED','DELIVERED'])
            rc,out=self.run_main(m,c,tick_with([{'status':'STOPPED','reason':'CANDIDATE_REGISTRY_IDENTITY'},{'status':'DELIVERED'}]))
            value=json.loads(out)
            self.assertEqual(value['notification'],'notified')
            self.assertEqual(rc,2);self.assertEqual((value['status'],value['reason'],value['stage']),('STOPPED','CANDIDATE_REGISTRY_IDENTITY','deliver'))

    def test_decoded_rpc_code_prints_only_through_the_real_decoder(self):
        source=Path(__file__).parent/'lib/drive-session/readonly-apps-client.py'
        spec=importlib.util.spec_from_file_location('tick_rpc_client',source)
        client_module=importlib.util.module_from_spec(spec);spec.loader.exec_module(client_module)
        child=("import sys,json\nfor line in sys.stdin:\n row=json.loads(line)\n"
               " print(json.dumps({'id':row['id'],'error':{'code':row['params']['code'],'message':'sk-SECRET'}}),flush=True)\n")
        popen=subprocess.Popen
        with patch.object(client_module.subprocess,'Popen',lambda argv,**kw:popen([sys.executable,'-c',child],**kw)):
            client=client_module.AppServer()
        decoded=[]
        try:
            for code in (429,-32000,'1234','sk-SECRET',True):
                try:client.rpc('mcpServer/tool/call',{'code':code})
                except RuntimeError as error:decoded.append(error)
        finally:
            client.close()
            for pipe in (client.process.stdin,client.process.stdout,client.process.stderr):pipe.close()
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);m,c,s=self.fixture(root)
            outputs=[]
            for error in decoded:
                def tick(contract,path,trace,error=error):trace['stage']='discover';raise error
                rc,out=self.run_main(m,c,tick);self.assertEqual(rc,2);self.assertNotIn('SECRET',out)
                outputs.append(json.loads(out)['error'])
        self.assertEqual(outputs,['RuntimeError: RPC_ERROR_CODE_429','RuntimeError: RPC_ERROR_CODE_-32000',
                                  'RuntimeError: RPC_ERROR_CODE_INVALID','RuntimeError: RPC_ERROR_CODE_INVALID','RuntimeError: RPC_ERROR_CODE_INVALID'])
    def test_window_closing_after_a_stopped_round_keeps_the_stop_and_exits_nonzero(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); m,c,s=self.fixture(root); s['selection_reason']='OLDER_COMPLETE_NEWER_INCOMPLETE'
            s['latest_seen_revision']=3
            s['revisions'].append({'revision':3,'receipt':str(root/'received/ep67/r3/receipt.json'),'complete':False,'missing':['candidate-review.md']})
            partial=root/'received/ep67/r3/receipt.json'; partial.parent.mkdir(parents=True)
            partial.write_text(json.dumps({'episode':'ep67','revision':3,'complete':False,
                'files':[{'name':'broadcast-script.md'},{'name':'title-and-description.md'}]}))
            class Drive:
                def close(self): pass
            inside=dt.datetime.fromisoformat('2026-10-30T12:58:00+00:00');outside=dt.datetime.fromisoformat('2026-10-30T13:00:01+00:00')
            def clock(first):
                class Clock(dt.datetime):
                    # start, after lock, after Apps open, before r2, before r3 (closed)
                    values=iter([inside,inside,inside,inside,outside,outside])
                    @classmethod
                    def now(cls,tz):return next(cls.values)
                return Clock
            orig=m.run_tick
            self.fake_alert(c)
            for first,expected_rc in (({'status':'STOPPED','reason':'CANDIDATE_REGISTRY_IDENTITY'},2),({'status':'DELIVERED'},0)):
                calls=[]
                tick=lambda contract,path,trace:orig(contract,path,trace=trace,drive_factory=Drive,discover=lambda *a:s,
                                                     deliver=lambda a:(calls.append(a) or first))
                with patch.object(m.datetime,'datetime',clock(first)):
                    rc,out=self.run_main(m,c,tick)
                value=json.loads(out)
                self.assertEqual(len(calls),1);self.assertEqual(rc,expected_rc);self.assertEqual(value['status'],'OUTSIDE_WINDOW')
                self.assertEqual(value['deliveries'],[{'revision':2,**first}])
                if expected_rc:
                    self.assertEqual(value['notification'],'notified')
                    self.assertEqual((value['stage'],value['stopped_rounds'],value['window_closed_before_revision']),('deliver',1,3))
                else:
                    self.assertNotIn('notification',value)
                    self.assertNotIn('stopped_rounds',value)

if __name__ == '__main__': unittest.main()
