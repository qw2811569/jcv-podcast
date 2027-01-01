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
                    if Path(argv[1]).name == 'check-drive-receive-ambush-format.mjs':
                        return subprocess.CompletedProcess(argv, 0, b'{"status":"FORMAT_OK","count":0,"message":""}')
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
                'podcast/tools/lib/drive-candidate-diagnostics.mjs',
                'podcast/tools/check-drive-receive-ambush-format.mjs',
                'podcast/tools/lib/research-mainline-writer-picks.mjs',
                'podcast/app-tools/ambush-picks/ambush-picks-v1.0.3.py']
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
                                    'podcast/tools/lib/telegram-transport.mjs','podcast/tools/lib/telegram-channel-config.mjs',
                                    'podcast/tools/check-drive-receive-ambush-format.mjs',
                                    'podcast/tools/lib/research-mainline-writer-picks.mjs',
                                    'podcast/app-tools/ambush-picks/ambush-picks-v1.0.3.py'):
                        reduced=json.loads(sealed);reduced['files']=[r for r in rows if r['path']!=missing]
                        manifest.write_text(json.dumps(reduced))
                        reduced_env={**env,'PODCAST_VM_MANIFEST_SHA256':hashlib.sha256(manifest.read_bytes()).hexdigest()}
                        with self.assertRaisesRegex(ValueError,'RUNTIME_REQUIRED_PIN_MISSING'):m.verify_release(contract_path,reduced_env)
                    manifest.write_bytes(sealed)
                    # Blocker #2: missing or corrupt ambush-picks-v1.0.3.py stops at verify_release with rc=2.
                    checker=root/'podcast/app-tools/ambush-picks/ambush-picks-v1.0.3.py'
                    orig_checker=checker.read_bytes()
                    for broken in (None, orig_checker+b'#tampered'):
                        if broken is None: checker.unlink()
                        else: checker.write_bytes(broken)
                        import contextlib, io
                        out=io.StringIO()
                        with patch.dict(os.environ, env, clear=False), contextlib.redirect_stdout(out):
                            rc=m.main(['--runtime-contract', str(contract_path)])
                        parsed=json.loads(out.getvalue())
                        self.assertEqual(rc, 2)
                        self.assertEqual((parsed['status'], parsed['stage'], parsed['reason'], parsed['notification']),
                                         ('STOPPED', 'verify_release', 'RUNTIME_SOURCE_PIN_MISMATCH', 'unverified_contract'))
                    checker.write_bytes(orig_checker)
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

    def test_ambush_receive_format_ten_scenarios_and_cli_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp).resolve(); m,c,_=self.fixture(root)
            podcast,rec,cand=Path(c['podcast_dir']),Path(c['received_root']),Path(c['candidate_root'])
            ep,air='ep902','2027-01-08'
            reg_path=podcast/'episode-registry.json'
            def set_reg(status='in_production'):
                reg_path.write_text(json.dumps({'active_episode':ep,'episodes':{ep:{'episode':902,'air_date':air,'slot_type':'fri','status':status}}}))
            set_reg('in_production')
            def put_rev(rev, file_names, complete=None):
                d=rec/ep/f'r{rev}'; d.mkdir(parents=True,exist_ok=True)
                files=[]
                for name in file_names:
                    raw=f'content-{rev}-{name}'.encode()
                    (d/name).write_bytes(raw)
                    files.append({'name':name,'path':str(d/name),'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()})
                if complete is None: complete=len(file_names)==3
                rp=d/'receipt.json'
                rp.write_text(json.dumps({'episode':ep,'revision':rev,'complete':complete,'files':files}))
                return {'revision':rev,'receipt':str(rp),'complete':complete}
            def mark_delivered(rev):
                d=cand/ep/f'r{rev}'; d.mkdir(parents=True,exist_ok=True)
                (d/'delivery-state.json').write_text(json.dumps({'status':'DELIVERED','episode':ep,'revision':rev,'complete':True}))
            class Drive:
                def close(self): pass
            sent,channel=[],['notified']
            def fake_alert(title, body):
                if channel[0]=='notified': sent.append((title,body))
                return channel[0]
            def run_case(revs, fmt_map, *, deliver_fn=None, when='2027-01-08T16:00:00+08:00'):
                complete_revs=[r for r in revs if r['complete']]
                latest=complete_revs[-1]['revision'] if complete_revs else None
                newer_inc=any(not r['complete'] and (latest is None or r['revision']>latest) for r in revs)
                reason='NO_UNAMBIGUOUS_COMPLETE_REVISION' if latest is None else ('OLDER_COMPLETE_NEWER_INCOMPLETE' if newer_inc else 'LATEST_COMPLETE')
                sel={'episode':ep,'selection_reason':reason,'selected_revision':latest,'latest_seen_revision':revs[-1]['revision'],
                     'latest_complete_revision':latest,'ready_receipts':[],'revisions':revs}
                seen=[]
                def fmt(contract,episode,revision,air_date):
                    seen.append(revision); return fmt_map[revision]
                calls=[]
                def d_fn(argv):
                    calls.append(argv)
                    return deliver_fn(argv) if deliver_fn else {'status':'DELIVERED'}
                now=dt.datetime.fromisoformat(when)
                orig=m.run_tick
                def wrapped(contract,path,trace):
                    return orig(contract,path,now=now,drive_factory=Drive,discover=lambda *a:sel,
                                deliver=d_fn,format_checker=fmt,ambush_alert=fake_alert,trace=trace)
                rc,out=self.run_main(m,c,wrapped)
                return rc,json.loads(out),seen,calls
            state_file=Path(c['state_root'])/'ambush-last-sent'/f'{ep}.json'
            all3=['broadcast-script.md','title-and-description.md','candidate-review.md']
            r1=put_rev(1,all3)
            # 1. Valid -> quiet
            rc,res,seen,_=run_case([r1],{1:{'status':'FORMAT_OK','count':0,'message':''}})
            self.assertEqual((rc,seen,len(sent)),(0,[1],0)); self.assertFalse(state_file.exists())
            # 2. Errors -> send once, repeat -> quiet
            msg1='第 1 輪偷偷埋伏有 2 處格式要改，不改會入不了帳\n1. [FORMAT] 入選1.代碼：寫了「9991」，應該「有效代碼」'
            rc,res,_,_=run_case([r1],{1:{'status':'FORMAT_ERROR','count':2,'message':msg1}})
            self.assertEqual((rc,res.get('ambush_notice'),len(sent)),(0,'notified',1))
            dl='\n要改的話，21:00 前把整份稿交成新的一輪'
            self.assertEqual(json.loads(state_file.read_text()),{'message':msg1+dl})
            rc,res,_,_=run_case([r1],{1:{'status':'FORMAT_ERROR','count':2,'message':msg1}})
            self.assertEqual((rc,res.get('ambush_notice'),len(sent)),(0,'quiet',1))
            # 3. Newer round partial fix -> send updated once
            r2=put_rev(2,all3)
            msg2='第 2 輪偷偷埋伏有 1 處格式要改，不改會入不了帳\n1. [FORMAT] 入選1.進場理由：寫了「空白」，應該「填寫理由」'
            rc,res,_,_=run_case([r1,r2],{2:{'status':'FORMAT_ERROR','count':1,'message':msg2}})
            self.assertEqual((rc,res.get('ambush_notice'),len(sent)),(0,'notified',2))
            self.assertEqual(json.loads(state_file.read_text()),{'message':msg2+dl})
            # 4. Newer round all fixed -> quiet, last-sent untouched
            r3=put_rev(3,all3)
            rc,res,_,_=run_case([r1,r2,r3],{3:{'status':'FORMAT_OK','count':0,'message':''}})
            self.assertEqual((rc,len(sent)),(0,2))
            self.assertEqual(json.loads(state_file.read_text()),{'message':msg2+dl})
            # 5. Tool error -> send once; recover with errors -> send format alert
            r4=put_rev(4,all3)
            rc,res,_,_=run_case([r1,r2,r3,r4],{4:{'status':'TOOL_ERROR','error_code':'TOOL_TIMEOUT'}})
            self.assertEqual((rc,len(sent)),(0,3))
            self.assertIn('第 4 輪：檢查格式的工具跑不起來（TOOL_TIMEOUT）',sent[-1][1])
            msg4='第 4 輪偷偷埋伏有 1 處格式要改，不改會入不了帳\n1. [FORMAT] 入選1.代碼：寫了「9992」，應該「有效代碼」'
            rc,res,_,_=run_case([r1,r2,r3,r4],{4:{'status':'FORMAT_ERROR','count':1,'message':msg4}})
            self.assertEqual((rc,len(sent)),(0,4)); self.assertEqual(sent[-1][1],f'{msg4}\n要改的話，21:00 前把整份稿交成新的一輪\n（16:00 檢查）')
            # 6. No channel / disabled -> no save; restored -> send
            r5=put_rev(5,all3)
            msg5='第 5 輪偷偷埋伏有 1 處格式要改，不改會入不了帳\n1. [FORMAT] 入選1.代碼：寫了「9993」，應該「有效代碼」'
            for ch in ('no_channel','disabled'):
                channel[0]=ch
                rc,res,_,_=run_case([r1,r2,r3,r4,r5],{5:{'status':'FORMAT_ERROR','count':1,'message':msg5}})
                self.assertEqual((rc,res.get('ambush_notice'),len(sent)),(0,ch,4))
                self.assertEqual(json.loads(state_file.read_text()),{'message':msg4+dl})
            channel[0]='notified'
            rc,res,_,_=run_case([r1,r2,r3,r4,r5],{5:{'status':'FORMAT_ERROR','count':1,'message':msg5}})
            self.assertEqual((rc,res.get('ambush_notice'),len(sent)),(0,'notified',5))
            # 7. Empty r7 and partial 2-file r8 -> evaluate r6 (latest with review)
            r6=put_rev(6,all3)
            r7_empty=put_rev(7,[],complete=False)
            r8_part=put_rev(8,['broadcast-script.md','title-and-description.md'],complete=False)
            rc,res,seen,_=run_case([r6,r7_empty,r8_part],{6:{'status':'FORMAT_OK','count':0,'message':''}})
            self.assertEqual((rc,seen,len(sent)),(0,[6],5))
            # 8. Published + r9 > delivered r6 -> send once, no deliver, exit 0, repeat -> quiet
            set_reg('published'); mark_delivered(6)
            r9=put_rev(9,all3)
            rc,res,seen,calls=run_case([r6,r9],{9:{'status':'FORMAT_OK','count':0,'message':''}},
                                       deliver_fn=lambda a:{'status':'PUBLISHED_ALREADY_DELIVERED'})
            self.assertEqual((rc,res['status'],seen,len(sent)),(0,'RECEIVED_AFTER_PUBLISH',[9],6))
            self.assertTrue(all('--revision' in a and a[a.index('--revision')+1]!='9' for a in calls))
            self.assertIn('已上架，第 9 輪原件已存、不會換掉播出內容',sent[-1][1])
            rc,res,_,_=run_case([r6,r9],{9:{'status':'FORMAT_OK','count':0,'message':''}},
                                deliver_fn=lambda a:{'status':'PUBLISHED_ALREADY_DELIVERED'})
            self.assertEqual((rc,res['status'],len(sent)),(0,'RECEIVED_AFTER_PUBLISH',6))
            # 9. Published + delivered r6 + no newer -> exit 0, quiet
            sent_before=len(sent)
            rc,res,seen,calls=run_case([r6],{6:{'status':'FORMAT_OK','count':0,'message':''}},
                                       deliver_fn=lambda a:{'status':'PUBLISHED_ALREADY_DELIVERED'})
            self.assertEqual((rc,res['status'],len(sent)),(0,'PUBLISHED_ALREADY_DELIVERED',sent_before))
            # 10. Real checker wrapper: 16 errors -> header 16, 12 lines + 另外還有 4 處, <=3400 chars
            fake_tool=podcast/'fake-ambush.py'
            errs=[{'code':'FORMAT','field':f'欄位{i}','got':f'錯{i}','expected':f'對{i}'} for i in range(1,17)]
            fake_tool.write_text('import sys\nprint(' + repr(json.dumps({'ok':False,'errors':errs,'record':{'picked_by':'寫稿對話','model':'test-m'}},ensure_ascii=False)) + ')\nsys.exit(1)\n')
            cal=podcast/ep/f'research-mainline-trading-calendar-{air}.json'; cal.parent.mkdir(parents=True,exist_ok=True)
            cal.write_text(json.dumps({'stat':'ok','queryYear':2027,'date':'20270101','title':'116 年市場開休市日期','fields':['日期','名稱','說明'],'data':[['2027-01-01','中華民國開國紀念日','放假一日']],'total':1}))
            r10=put_rev(10,all3)
            checker_cli=Path(__file__).with_name('check-drive-receive-ambush-format.mjs')
            proc=subprocess.run(['node',str(checker_cli),'--podcast-dir',str(podcast),'--received-root',str(rec),
                                 '--episode',ep,'--revision','10','--air-date',air,'--checker-tool',str(fake_tool.relative_to(podcast))],
                                capture_output=True,text=True,check=True)
            parsed=json.loads(proc.stdout)
            self.assertEqual(parsed['status'],'FORMAT_ERROR',parsed)
            lines=parsed['message'].splitlines()
            self.assertEqual(parsed['status'],'FORMAT_ERROR')
            self.assertEqual(parsed['count'],16)
            self.assertIn('16 處',lines[0])
            self.assertEqual(len(lines),14)
            self.assertEqual(lines[-1],'另外還有 4 處')
            self.assertLessEqual(len(parsed['message']),3400)
            # Fixed CLI error code
            bad=subprocess.run(['node',str(checker_cli),'--podcast-dir',str(podcast),'--received-root',str(rec),
                                '--episode',ep,'--revision','bad','--air-date',air],capture_output=True,text=True)
            self.assertEqual(bad.returncode,1)
            self.assertEqual(bad.stderr.strip(),'AMBUSH_FORMAT_CLI_ERROR INVALID_REVISION')

    def test_ambush_round4_regressions(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp).resolve(); m,c,_=self.fixture(root)
            podcast=self.fake_alert(c)
            rec,cand=Path(c['received_root']),Path(c['candidate_root'])
            ep,air='ep903','2027-01-08'
            (podcast/'episode-registry.json').write_text(json.dumps({'active_episode':ep,'episodes':{ep:{'episode':903,'air_date':air,'slot_type':'fri','status':'in_production'}}}))
            sent_log=podcast/'sent'
            def sent_rows():
                return [json.loads(line) for line in sent_log.read_text().splitlines()] if sent_log.exists() else []
            def put_rev(rev, file_names, review_text=None, complete=None):
                d=rec/ep/f'r{rev}'; d.mkdir(parents=True,exist_ok=True)
                files=[]
                for name in file_names:
                    raw=(review_text if name=='candidate-review.md' and review_text is not None else f'body-{rev}-{name}').encode('utf-8')
                    (d/name).write_bytes(raw)
                    files.append({'name':name,'path':str(d/name),'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()})
                if complete is None: complete=len(file_names)==3
                rp=d/'receipt.json'
                rp.write_text(json.dumps({'episode':ep,'revision':rev,'complete':complete,'files':files}))
                return {'revision':rev,'receipt':str(rp),'complete':complete}
            class Drive:
                def close(self): pass
            def run_at(when, revs, fmt_map, *, ambush_alert=None):
                comp=[r for r in revs if r['complete']]
                latest=comp[-1]['revision'] if comp else None
                newer_inc=any(not r['complete'] and (latest is None or r['revision']>latest) for r in revs)
                reason='NO_UNAMBIGUOUS_COMPLETE_REVISION' if latest is None else ('OLDER_COMPLETE_NEWER_INCOMPLETE' if newer_inc else 'LATEST_COMPLETE')
                sel={'episode':ep,'selection_reason':reason,'selected_revision':latest,'latest_seen_revision':revs[-1]['revision'],
                     'latest_complete_revision':latest,'ready_receipts':[],'revisions':revs}
                seen=[]
                def fmt(contract,episode,revision,air_date):
                    seen.append(revision); return fmt_map[revision]
                now=dt.datetime.fromisoformat(when)
                res=m.run_tick(c,root/'contract.json',now=now,drive_factory=Drive,discover=lambda *a:sel,
                               deliver=lambda a:{'status':'DELIVERED'},format_checker=fmt,ambush_alert=ambush_alert)
                return res,seen
            all3=['broadcast-script.md','title-and-description.md','candidate-review.md']
            r1=put_rev(1,all3)
            msg_a='第 1 輪偷偷埋伏有 1 處格式要改，不改會入不了帳\n1. [FORMAT] 本人說好：缺欄'
            msg_b='第 1 輪：檢查格式的工具跑不起來（TOOL_TIMEOUT）'
            # Blocker 1: real sendOpsAlert A -> B -> A sends 3 messages with （HH:MM 檢查）, state excludes it
            state_file=Path(c['state_root'])/'ambush-last-sent'/f'{ep}.json'
            for ts,fmt_res,want_n,hhmm in (
                ('2027-01-08T16:00:00+08:00',{'status':'FORMAT_ERROR','count':1,'message':msg_a},1,'16:00'),
                ('2027-01-08T16:05:00+08:00',{'status':'TOOL_ERROR','error_code':'TOOL_TIMEOUT'},2,'16:05'),
                ('2027-01-08T16:10:00+08:00',{'status':'FORMAT_ERROR','count':1,'message':msg_a},3,'16:10'),
                ('2027-01-08T16:15:00+08:00',{'status':'FORMAT_ERROR','count':1,'message':msg_a},3,'16:15'),
                ('2027-01-08T16:20:00+08:00',{'status':'FORMAT_ERROR','count':1,'message':msg_a},3,'16:20'),
            ):
                res,_=run_at(ts,[r1],{1:fmt_res})
                self.assertEqual(len(sent_rows()),want_n)
                if want_n in (1,3) and hhmm!='16:15' and hhmm!='16:20':
                    self.assertTrue(sent_rows()[-1]['body'].endswith(f'（{hhmm} 檢查）'))
            self.assertNotIn('檢查）',json.loads(state_file.read_text())['message'])
            self.assertIn('要改的話，21:00 前把整份稿交成新的一輪',json.loads(state_file.read_text())['message'])
            # Blocker 1: deduped does NOT save state, next tick retries
            r1d=put_rev(2,all3)
            msg_d='第 2 輪偷偷埋伏有 1 處格式要改，不改會入不了帳\n1. [FORMAT] 本人說好：缺欄'
            res,_=run_at('2027-01-08T16:25:00+08:00',[r1d],{2:{'status':'FORMAT_ERROR','count':1,'message':msg_d}},ambush_alert=lambda t,b:'deduped')
            self.assertEqual(res.get('ambush_notice'),'deduped')
            self.assertEqual(json.loads(state_file.read_text())['message'],msg_a+'\n要改的話，21:00 前把整份稿交成新的一輪')
            res,_=run_at('2027-01-08T16:30:00+08:00',[r1d],{2:{'status':'FORMAT_ERROR','count':1,'message':msg_d}})
            self.assertEqual(res.get('ambush_notice'),'notified')
            self.assertEqual(json.loads(state_file.read_text())['message'],msg_d+'\n要改的話，21:00 前把整份稿交成新的一輪')
            # Major 1: r2 complete w/ error + r3 partial (title + review OK) -> reports r2; once r3 complete OK -> quiet
            sent_before=len(sent_rows())
            r3_part=put_rev(3,['title-and-description.md','candidate-review.md'],complete=False)
            res,seen=run_at('2027-01-08T16:35:00+08:00',[r1d,r3_part],
                            {2:{'status':'FORMAT_ERROR','count':1,'message':'第 2 輪偷偷埋伏有 1 處格式要改，不改會入不了帳\n1. [FORMAT] 失效條件：缺欄'},
                             3:{'status':'FORMAT_OK','count':0,'message':''}})
            self.assertEqual((seen,len(sent_rows())),([2,3],sent_before+1))
            self.assertIn('失效條件',sent_rows()[-1]['body'])
            r3_full=put_rev(3,all3,complete=True)
            res,seen=run_at('2027-01-08T16:40:00+08:00',[r1d,r3_full],{3:{'status':'FORMAT_OK','count':0,'message':''}})
            self.assertEqual((seen,len(sent_rows())),([3],sent_before+1))
            # Blocker 2: NO episode calendar -> shared-rules.json archived 2027 (2027-01-08) & 2026 (2026-12-25) work
            real_v103=Path(__file__).resolve().parents[1]/'app-tools/ambush-picks/ambush-picks-v1.0.3.py'
            tool_copy=podcast/'app-tools/ambush-picks/ambush-picks-v1.0.3.py'; tool_copy.parent.mkdir(parents=True,exist_ok=True)
            tool_copy.write_bytes(real_v103.read_bytes())
            checker_cli=Path(__file__).with_name('check-drive-receive-ambush-format.mjs')
            no_approved='## 偷偷埋伏\n- 結果：空手\n- 誰選的：寫稿對話，test-model\n- 空手原因：無\n'
            for idx,date_str in ((4,'2027-01-08'),(5,'2026-12-25')):
                put_rev(idx,['candidate-review.md'],review_text=no_approved,complete=False)
                p=subprocess.run(['node',str(checker_cli),'--podcast-dir',str(podcast),'--received-root',str(rec),
                                  '--episode',ep,'--revision',str(idx),'--air-date',date_str],capture_output=True,text=True,check=True)
                out=json.loads(p.stdout)
                self.assertEqual(out['status'],'FORMAT_ERROR',out)
                self.assertIn('本人說好',out['message'])
            # Minor 1: exit code / JSON mismatches -> TOOL_EXIT_MISMATCH
            for idx,(rc_val,payload) in enumerate((
                (2,{'ok':False,'errors':[{'code':'FORMAT','field':'x','got':'a','expected':'b'}],'record':{}}),
                (0,{'ok':False,'errors':[{'code':'FORMAT','field':'x','got':'a','expected':'b'}],'record':{}}),
                (1,{'ok':True,'errors':[],'record':{}}),
            ),start=6):
                ft=podcast/f'bad-exit-{idx}.py'
                ft.write_text('import sys\nprint('+repr(json.dumps(payload))+f')\nsys.exit({rc_val})\n')
                put_rev(idx,['candidate-review.md'],complete=False)
                p=subprocess.run(['node',str(checker_cli),'--podcast-dir',str(podcast),'--received-root',str(rec),
                                  '--episode',ep,'--revision',str(idx),'--air-date','2027-01-08',
                                  '--checker-tool',str(ft.relative_to(podcast))],capture_output=True,text=True,check=True)
                self.assertEqual(json.loads(p.stdout),{'status':'TOOL_ERROR','error_code':'TOOL_EXIT_MISMATCH'})
            # Minor 2: line > 300 chars truncated with …
            long_val='長'*400
            ft_long=podcast/'long-line.py'
            ft_long.write_text('import sys\nprint('+repr(json.dumps({'ok':False,'errors':[{'code':'FORMAT','field':'欄位','got':long_val,'expected':'短'}],'record':{'picked_by':'寫稿對話','model':'test-m'}},ensure_ascii=False))+')\nsys.exit(1)\n')
            put_rev(9,['candidate-review.md'],complete=False)
            p=subprocess.run(['node',str(checker_cli),'--podcast-dir',str(podcast),'--received-root',str(rec),
                              '--episode',ep,'--revision','9','--air-date','2027-01-08',
                              '--checker-tool',str(ft_long.relative_to(podcast))],capture_output=True,text=True,check=True)
            out_long=json.loads(p.stdout)
            bullet=out_long['message'].splitlines()[1]
            self.assertLessEqual(len(bullet),300)
            self.assertTrue(bullet.endswith('…'))
            # Round 5: Blocker 1 (_is_valid_published_today rejects missing/wrong episode), Major 4 (same field diff expected kept), Minor 2 (unknown status -> BAD_STATUS, deliver continues)
            self.assertFalse(m._is_valid_published_today({'episodes':{ep:{'status':'published','air_date':air}}},ep,air))
            self.assertFalse(m._is_valid_published_today({'episodes':{ep:{'status':'published','air_date':air,'episode':904}}},ep,air))
            self.assertTrue(m._is_valid_published_today({'episodes':{ep:{'status':'published','air_date':air,'episode':903}}},ep,air))
            (podcast/'episode-registry.json').write_text(json.dumps({'active_episode':ep,'episodes':{ep:{'air_date':air,'slot_type':'fri','status':'published'}}}))
            d_calls=[]
            r10=put_rev(10,all3)
            sel10={'episode':ep,'selection_reason':'LATEST_COMPLETE','selected_revision':10,'latest_seen_revision':10,'latest_complete_revision':10,'ready_receipts':[],'revisions':[r10]}
            res_missing_ep=m.run_tick(c,root/'contract.json',now=dt.datetime.fromisoformat('2027-01-08T16:45:00+08:00'),
                                      drive_factory=Drive,discover=lambda *a:sel10,
                                      deliver=lambda a:(d_calls.append(a) or {'status':'STOPPED','reason':'CANDIDATE_IDENTITY_OR_RECORDING_CHANGED'}),
                                      format_checker=lambda *a:{'status':'FORMAT_OK','count':0,'message':''})
            self.assertEqual((len(d_calls),res_missing_ep['status']),(1,'STOPPED'))
            # Minor 2: unrecognized format_checker status -> notified BAD_STATUS, delivery continues
            (podcast/'episode-registry.json').write_text(json.dumps({'active_episode':ep,'episodes':{ep:{'episode':903,'air_date':air,'slot_type':'fri','status':'in_production'}}}))
            alerts_m2=[]
            res_weird=m.run_tick(c,root/'contract.json',now=dt.datetime.fromisoformat('2027-01-08T16:50:00+08:00'),
                                 drive_factory=Drive,discover=lambda *a:sel10,deliver=lambda a:{'status':'DELIVERED'},
                                 format_checker=lambda *a:{'status':'WEIRD_STATUS'},
                                 ambush_alert=lambda t,b:(alerts_m2.append(b) or 'notified'))
            self.assertEqual((res_weird['status'],res_weird.get('ambush_notice'),len(alerts_m2)),('DELIVERED','notified',1))
            self.assertIn('第 10 輪：檢查格式的工具跑不起來（BAD_STATUS）',alerts_m2[0])
            # Major 4: two errors with same code+field but different expected are both kept
            ft_dup=podcast/'diff-expected.py'
            dup_errs=[{'code':'FORMAT','field':'欄位甲','got':'寫一','expected':'要求A'},
                      {'code':'FORMAT','field':'欄位甲','got':'寫二','expected':'要求B'}]
            ft_dup.write_text('import sys\nprint('+repr(json.dumps({'ok':False,'errors':dup_errs,'record':{'picked_by':'寫稿對話','model':'test-m'}},ensure_ascii=False))+')\nsys.exit(1)\n')
            put_rev(11,['candidate-review.md'],complete=False)
            p_dup=subprocess.run(['node',str(checker_cli),'--podcast-dir',str(podcast),'--received-root',str(rec),
                                  '--episode',ep,'--revision','11','--air-date','2027-01-08',
                                  '--checker-tool',str(ft_dup.relative_to(podcast))],capture_output=True,text=True,check=True)
            out_dup=json.loads(p_dup.stdout)
            self.assertEqual(out_dup['count'],2)
            self.assertIn('要求A',out_dup['message'])
            self.assertIn('要求B',out_dup['message'])

    def test_ambush_round7_duplicate_old_folder_still_checks_saved_newer_round(self):
        valid_r3 = (
            '## 偷偷埋伏\n- 結果：空手\n- 誰選的：寫稿對話，test-model\n- 本人說好：還沒\n'
            '- 空手原因：沒有合適標的\n### 候選池\n'
            '|代號|名稱|市場|怎麼找到的|完整研究過|這週漲跌|選或不選的原因|\n'
            '|---|---|---|---|---|---|---|\n'
            '|9999|假股甲|上市|下週有法說或公告|是|1%|先觀察|\n'
            '|9998|假股乙|上櫃|同一條供應鏈|是|1%|先觀察|\n'
        ).encode('utf-8')
        dt_mod=load().module('discover_drive_test',Path(__file__).with_name('discover-drive-deliveries.test.py'))
        cases = (
            ('dup_r1_complete_r2', True, False, [2], 'NO_LATEST_COMPLETE', False),
            ('dup_r1_complete_r2_partial_r3', True, True, [2, 3], 'NO_LATEST_COMPLETE', False),
            ('normal_r1_complete_r2_partial_r3', False, True, [2, 3], 'DELIVERED', True),
        )
        for label, dup_r1, add_r3, want_checked, want_status, want_delivered in cases:
            with self.subTest(case=label), tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp).resolve(); m,c,_=self.fixture(root)
                c['node_binary']='node'
                podcast=Path(c['podcast_dir']); rec=Path(c['received_root'])
                ep,air='ep67','2027-01-08'
                (podcast/'episode-registry.json').write_text(json.dumps({
                    'active_episode':ep,
                    'episodes':{ep:{'episode':67,'air_date':air,'slot_type':'fri','status':'in_production'}},
                }))
                real_v103=Path(__file__).resolve().parents[1]/'app-tools/ambush-picks/ambush-picks-v1.0.3.py'
                tool_copy=podcast/'app-tools/ambush-picks/ambush-picks-v1.0.3.py'
                tool_copy.parent.mkdir(parents=True,exist_ok=True)
                tool_copy.write_bytes(real_v103.read_bytes())
                d=dt_mod.FakeDrive()
                d.revision(1)
                if dup_r1: d.add('other-r1','r1','ep-folder',dt_mod.FOLDER)
                ids=d.revision(2)
                d.blobs[ids['candidate-review.md']]='## 偷偷埋伏\n- 結果：空手\n'.encode('utf-8')
                if add_r3:
                    ids3=d.revision(3,missing=('broadcast-script.md',))
                    d.blobs[ids3['candidate-review.md']]=valid_r3
                d.close=lambda:None
                checked,alerts,delivered=[],[],[]
                def wrap_fmt(contract,episode,revision,selection_date):
                    checked.append(revision)
                    return m._check_ambush_format_cli(contract,episode,revision,selection_date)
                res=m.run_tick(
                    c,root/'contract.json',
                    now=dt.datetime.fromisoformat('2027-01-08T13:40:00+08:00'),
                    drive_factory=lambda:d,
                    deliver=lambda argv:(delivered.append(argv) or {'status':'DELIVERED'}),
                    format_checker=wrap_fmt,
                    ambush_alert=lambda title,body:(alerts.append((title,body)) or 'notified'),
                )
                self.assertEqual(res['status'],want_status)
                self.assertEqual(res.get('ambush_notice'),'notified')
                self.assertEqual(checked,want_checked)
                self.assertEqual(len(alerts),1)
                self.assertEqual(bool(delivered),want_delivered)
                self.assertTrue((rec/ep/'r2'/'receipt.json').is_file())
                # Minor 1: verify actual missing field names from r2 (not a tool error)
                body=alerts[0][1]
                self.assertNotIn('跑不起來',body)
                for field in ('誰選的','本人說好','空手原因'):
                    self.assertIn(field,body)
        # Round 8 Blocker 2 (two short candidate-pool rows kept) & Major 1 (bad URL -> CATALYST + missing fields)
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp).resolve(); m,c,_=self.fixture(root)
            podcast=Path(c['podcast_dir']); rec=Path(c['received_root'])
            ep='ep67'
            real_v103=Path(__file__).resolve().parents[1]/'app-tools/ambush-picks/ambush-picks-v1.0.3.py'
            tool_copy=podcast/'app-tools/ambush-picks/ambush-picks-v1.0.3.py'
            tool_copy.parent.mkdir(parents=True,exist_ok=True)
            tool_copy.write_bytes(real_v103.read_bytes())
            checker_cli=Path(__file__).with_name('check-drive-receive-ambush-format.mjs')
            def run_fmt(rev, air, text):
                d=rec/ep/f'r{rev}'; d.mkdir(parents=True,exist_ok=True)
                raw=text.encode('utf-8')
                (d/'candidate-review.md').write_bytes(raw)
                (d/'receipt.json').write_text(json.dumps({'episode':ep,'revision':rev,'complete':False,'files':[
                    {'name':'candidate-review.md','path':str(d/'candidate-review.md'),'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}
                ]}))
                p=subprocess.run(['node',str(checker_cli),'--podcast-dir',str(podcast),'--received-root',str(rec),
                                  '--episode',ep,'--revision',str(rev),'--air-date',air],capture_output=True,text=True,check=True)
                return json.loads(p.stdout)
            pool_review=(
                '## 偷偷埋伏\n- 結果：空手\n- 誰選的：寫稿對話，test-model\n- 本人說好：還沒\n'
                '- 空手原因：沒有合適標的\n### 候選池\n'
                '|代號|名稱|市場|怎麼找到的|完整研究過|這週漲跌|選或不選的原因|\n'
                '|---|---|---|---|---|---|---|\n'
                '|9999|假股甲|上市|下週有法說或公告|是|1%|先觀察|\n'
                '|9998|假股乙|上櫃|同一條供應鏈|是|1%|先觀察|\n'
                '|9997|假股丙|上市|同一條供應鏈|是|1%|\n'
                '|9996|假股丁|上市|同一條供應鏈|是|\n'
            )
            out_pool=run_fmt(1,'2027-01-01',pool_review)
            self.assertEqual(out_pool['status'],'FORMAT_ERROR',out_pool)
            self.assertEqual(out_pool['count'],2,out_pool)
            self.assertIn('候選池第 3 列',out_pool['message'])
            self.assertIn('候選池第 4 列',out_pool['message'])
            self.assertIn('6 欄',out_pool['message'])
            self.assertIn('5 欄',out_pool['message'])
            bad_url_review='## 偷偷埋伏\n- 結果：空手\n### 入選 1\n- 催化出處：https://[來源]\n'
            out_url=run_fmt(2,'2027-01-08',bad_url_review)
            self.assertEqual(out_url['status'],'FORMAT_ERROR',out_url)
            self.assertIn('本人說好',out_url['message'])
            raw_url=subprocess.run(['python3','-I',str(tool_copy),'格式','--review',str(rec/ep/'r2'/'candidate-review.md'),
                                    '--prev-close-date','2026-12-31','--last-close-date','2027-01-08','--json'],
                                   capture_output=True,text=True,check=False)
            self.assertEqual(raw_url.returncode,1)
            raw_errs=json.loads(raw_url.stdout)['errors']
            self.assertTrue(any(e['code']=='CATALYST' and '催化出處' in e['field'] for e in raw_errs),raw_errs)
            # Round 9 Major 1: short row 3 must not shift row 4's error index
            r9_review=(
                '## 偷偷埋伏\n- 結果：空手\n- 誰選的：寫稿對話，test-model\n- 本人說好：還沒\n'
                '- 空手原因：沒有合適標的\n### 候選池\n'
                '|代號|名稱|市場|怎麼找到的|完整研究過|這週漲跌|選或不選的原因|\n'
                '|---|---|---|---|---|---|---|\n'
                '|9999|假股甲|上市|下週有法說或公告|是|1%|先觀察|\n'
                '|9998|假股乙|上櫃|同一條供應鏈|是|1%|先觀察|\n'
                '|9997|假股丙|上市|同一條供應鏈|是|1%|\n'
                '|9996|假股丁|上市|同一條供應鏈|是|待補|先觀察|\n'
            )
            out_r9=run_fmt(3,'2027-01-08',r9_review)
            self.assertEqual(out_r9['status'],'FORMAT_ERROR',out_r9)
            self.assertEqual(out_r9['count'],2,out_r9)
            self.assertIn('候選池第 3 列',out_r9['message'])
            self.assertIn('候選池[4].這週漲跌',out_r9['message'])
            # Pkg round 3: distinct got values on different rows are not collapsed; same field collapses to 1 line
            ft_got=podcast/'diff-got.py'
            got_errs=[{'code':'FORMAT','field':'候選池[3].這週漲跌','got':'寫法甲','expected':'百分比數字或 沒有'},
                      {'code':'FORMAT','field':'候選池[4].這週漲跌','got':'寫法乙','expected':'百分比數字或 沒有'}]
            ft_got.write_text('import sys\nprint('+repr(json.dumps({'ok':False,'errors':got_errs,'record':{'picked_by':'寫稿對話','model':'test-m'}},ensure_ascii=False))+')\nsys.exit(1)\n')
            d4=rec/ep/'r4'; d4.mkdir(parents=True,exist_ok=True)
            raw4=b'placeholder'
            (d4/'candidate-review.md').write_bytes(raw4)
            (d4/'receipt.json').write_text(json.dumps({'episode':ep,'revision':4,'complete':False,'files':[
                {'name':'candidate-review.md','path':str(d4/'candidate-review.md'),'bytes':len(raw4),'sha256':hashlib.sha256(raw4).hexdigest()}
            ]}))
            p_got=subprocess.run(['node',str(checker_cli),'--podcast-dir',str(podcast),'--received-root',str(rec),
                                  '--episode',ep,'--revision','4','--air-date','2027-01-08',
                                  '--checker-tool',str(ft_got.relative_to(podcast))],capture_output=True,text=True,check=True)
            out_got=json.loads(p_got.stdout)
            self.assertEqual(out_got['count'],2,out_got)
            self.assertIn('寫法甲',out_got['message'])
            self.assertIn('寫法乙',out_got['message'])
            ft_same=podcast/'same-field.py'
            same_errs=[{'code':'FORMAT','field':'候選池[3].這週漲跌','got':'壞值','expected':'要求A'},
                       {'code':'PRICE','field':'候選池[3].這週漲跌','got':'壞值','expected':'要求B'}]
            ft_same.write_text('import sys\nprint('+repr(json.dumps({'ok':False,'errors':same_errs,'record':{'picked_by':'寫稿對話','model':'test-m'}},ensure_ascii=False))+')\nsys.exit(1)\n')
            d4b=rec/ep/'r12'; d4b.mkdir(parents=True,exist_ok=True)
            (d4b/'candidate-review.md').write_bytes(raw4)
            (d4b/'receipt.json').write_text(json.dumps({'episode':ep,'revision':12,'complete':False,'files':[
                {'name':'candidate-review.md','path':str(d4b/'candidate-review.md'),'bytes':len(raw4),'sha256':hashlib.sha256(raw4).hexdigest()}
            ]}))
            p_same=subprocess.run(['node',str(checker_cli),'--podcast-dir',str(podcast),'--received-root',str(rec),
                                   '--episode',ep,'--revision','12','--air-date','2027-01-08',
                                   '--checker-tool',str(ft_same.relative_to(podcast))],capture_output=True,text=True,check=True)
            out_same=json.loads(p_same.stdout)
            self.assertEqual((out_same['status'],out_same['count']),('FORMAT_ERROR',1),out_same)
            self.assertIn('要求A；也要 要求B',out_same['message'])
            # Round 10: deleted 入選 1 leaving only 入選 2 must keep original heading title everywhere
            r10_review=(
                '## 偷偷埋伏\n- 結果：選股\n- 誰選的：寫稿對話，test-model\n- 本人說好：還沒\n- 空手原因：無\n'
                '### 候選池\n'
                '|代號|名稱|市場|怎麼找到的|完整研究過|這週漲跌|選或不選的原因|\n'
                '|---|---|---|---|---|---|---|\n'
                '|9999|假股甲|上市|下週有法說或公告|是|1%|先觀察|\n'
                '|9998|假股乙|上櫃|同一條供應鏈|是|1%|有法說|\n'
                '### 入選 2\n- 代號：9998\n- 名稱：假股乙\n- 市場：上櫃\n- 上週收盤：100\n- 這週收盤：101\n'
                '- 這週漲跌：1%\n- 屬於：安靜\n- 入選理由：法說\n- 這一期數字：10\n- 去年同期數字：9\n'
                '- 下週催化：法說\n- 催化日期：2027-01-12\n- 和同業比：成長較快\n- 失效條件：營收衰退\n'
            )
            out_r10=run_fmt(5,'2027-01-08',r10_review)
            self.assertEqual(out_r10['status'],'FORMAT_ERROR',out_r10)
            self.assertIn('入選 2.催化出處',out_r10['message'])
            self.assertNotIn('入選1',out_r10['message'])
            self.assertNotIn('入選 1',out_r10['message'])
            raw_r10=subprocess.run(['python3','-I',str(tool_copy),'格式','--review',str(rec/ep/'r5'/'candidate-review.md'),
                                    '--prev-close-date','2026-12-31','--last-close-date','2027-01-08','--json'],
                                   capture_output=True,text=True,check=False)
            self.assertEqual(raw_r10.returncode,1)
            self.assertNotIn('入選1',raw_r10.stdout)
            self.assertNotIn('入選 1',raw_r10.stdout)
            raw_r10_doc=json.loads(raw_r10.stdout)
            self.assertTrue(all('入選 2' in e['field'] for e in raw_r10_doc['errors']),raw_r10_doc['errors'])
            self.assertNotIn('_title',json.dumps(raw_r10_doc['record'],ensure_ascii=False))
            # Integration follow-up: Item 3 (deadline from window.end, omitted >= end, kept on published w/ format error),
            # Item 4 (missing field emits FORMAT 缺欄 + COUNT 空白 -> count 1), Item 5 (duplicate receipt file -> REVIEW_INVALID)
            deadline_end='20:30'
            c_dl={**c,'window':{**c['window'],'end':deadline_end}}
            self.assertEqual(m._ambush_deadline_line(dt.datetime.fromisoformat('2027-01-08T20:59:00+08:00'),'21:00'),'要改的話，21:00 前把整份稿交成新的一輪')
            self.assertIsNone(m._ambush_deadline_line(dt.datetime.fromisoformat('2027-01-08T21:00:00+08:00'),'21:00'))
            self.assertIsNone(m._ambush_deadline_line(dt.datetime.fromisoformat('2027-01-08T21:05:00+08:00'),'21:00'))
            (podcast/'episode-registry.json').write_text(json.dumps({
                'active_episode':ep,
                'episodes':{ep:{'episode':67,'air_date':'2027-01-08','slot_type':'fri','status':'published'}},
            }))
            (Path(c['candidate_root'])/ep/'r5').mkdir(parents=True,exist_ok=True)
            (Path(c['candidate_root'])/ep/'r5'/'delivery-state.json').write_text(json.dumps({'status':'DELIVERED','episode':ep,'revision':5,'complete':True}))
            dl_alerts=[]
            r_dl=put_rev_pub=rec/ep/'r6'; r_dl.mkdir(parents=True,exist_ok=True)
            raw_dl=b'## test'
            (r_dl/'candidate-review.md').write_bytes(raw_dl)
            (r_dl/'receipt.json').write_text(json.dumps({'episode':ep,'revision':6,'complete':False,'files':[
                {'name':'candidate-review.md','path':str(r_dl/'candidate-review.md'),'bytes':len(raw_dl),'sha256':hashlib.sha256(raw_dl).hexdigest()}
            ]}))
            sel_dl={'episode':ep,'selection_reason':'NO_UNAMBIGUOUS_COMPLETE_REVISION','selected_revision':None,'latest_seen_revision':6,'latest_complete_revision':None,'ready_receipts':[],
                    'revisions':[{'revision':6,'receipt':str(r_dl/'receipt.json'),'complete':False}]}
            class DriveDl:
                def close(self): pass
            m.run_tick(c_dl,root/'contract.json',now=dt.datetime.fromisoformat('2027-01-08T20:00:00+08:00'),
                       drive_factory=DriveDl,discover=lambda *a:sel_dl,deliver=lambda a:{'status':'DELIVERED'},
                       format_checker=lambda *a:{'status':'FORMAT_ERROR','count':1,'message':'第 6 輪格式錯'},
                       ambush_alert=lambda t,b:(dl_alerts.append(b) or 'notified'))
            self.assertEqual(len(dl_alerts),1)
            self.assertIn('已上架，第 6 輪原件已存',dl_alerts[0])
            self.assertIn(f'要改的話，{deadline_end} 前把整份稿交成新的一輪',dl_alerts[0])
            # Tool error only -> no deadline line
            dl_err=[]
            c_dl2={**c,'state_root':str(root/'state2')}
            m.run_tick(c_dl2,root/'contract.json',now=dt.datetime.fromisoformat('2027-01-08T20:00:00+08:00'),
                       drive_factory=DriveDl,discover=lambda *a:sel_dl,deliver=lambda a:{'status':'DELIVERED'},
                       format_checker=lambda *a:{'status':'TOOL_ERROR','error_code':'TOOL_TIMEOUT'},
                       ambush_alert=lambda t,b:(dl_err.append(b) or 'notified'))
            self.assertNotIn('要改的話',dl_err[0])
            # Item 4: missing 空手原因 (emits FORMAT 缺欄 + COUNT 空白) -> count 1, keep 缺欄 only
            miss_cash=(
                '## 偷偷埋伏\n- 結果：空手\n- 誰選的：寫稿對話，test-model\n- 本人說好：還沒\n'
                '### 候選池\n|代號|名稱|市場|怎麼找到的|完整研究過|這週漲跌|選或不選的原因|\n'
                '|---|---|---|---|---|---|---|\n'
                '|9999|假股甲|上市|下週有法說或公告|是|1%|先觀察|\n'
                '|9998|假股乙|上櫃|同一條供應鏈|是|1%|先觀察|\n'
            )
            out_cash=run_fmt(7,'2027-01-08',miss_cash)
            self.assertEqual((out_cash['status'],out_cash['count']),('FORMAT_ERROR',1),out_cash)
            self.assertIn('缺欄',out_cash['message'])
            self.assertNotIn('空白',out_cash['message'])
            # Item 5: duplicate candidate-review.md entry in receipt.json -> REVIEW_INVALID
            d8=rec/ep/'r8'; d8.mkdir(parents=True,exist_ok=True)
            raw8=b'dup'
            (d8/'candidate-review.md').write_bytes(raw8)
            row8={'name':'candidate-review.md','path':str(d8/'candidate-review.md'),'bytes':len(raw8),'sha256':hashlib.sha256(raw8).hexdigest()}
            (d8/'receipt.json').write_text(json.dumps({'episode':ep,'revision':8,'complete':False,'files':[row8,row8]}))
            p_dup_rec=subprocess.run(['node',str(checker_cli),'--podcast-dir',str(podcast),'--received-root',str(rec),
                                      '--episode',ep,'--revision','8','--air-date','2027-01-08'],capture_output=True,text=True,check=True)
            self.assertEqual(json.loads(p_dup_rec.stdout),{'status':'TOOL_ERROR','error_code':'REVIEW_INVALID'})
            # Pkg round 2 case 1: delete only 誰選的 (FORMAT 缺欄 + （空白）) -> count 1
            miss_who=(
                '## 偷偷埋伏\n- 結果：空手\n- 本人說好：還沒\n- 空手原因：沒有合適標的\n'
                '### 候選池\n|代號|名稱|市場|怎麼找到的|完整研究過|這週漲跌|選或不選的原因|\n'
                '|---|---|---|---|---|---|---|\n'
                '|9999|假股甲|上市|下週有法說或公告|是|1%|先觀察|\n'
                '|9998|假股乙|上櫃|同一條供應鏈|是|1%|先觀察|\n'
            )
            out_who=run_fmt(9,'2027-01-08',miss_who)
            self.assertEqual((out_who['status'],out_who['count']),('FORMAT_ERROR',1),out_who)
            self.assertIn('缺欄',out_who['message'])
            self.assertNotIn('空白',out_who['message'])
            # Pkg round 3: blank 誰選的 label kept -> count 1 with both expected hints
            blank_who=(
                '## 偷偷埋伏\n- 誰選的：\n- 結果：空手\n- 本人說好：還沒\n- 空手原因：沒有合適標的\n'
                '### 候選池\n|代號|名稱|市場|怎麼找到的|完整研究過|這週漲跌|選或不選的原因|\n'
                '|---|---|---|---|---|---|---|\n'
                '|9999|假股甲|上市|下週有法說或公告|是|1%|先觀察|\n'
                '|9998|假股乙|上櫃|同一條供應鏈|是|1%|先觀察|\n'
            )
            out_blank_who=run_fmt(10,'2027-01-08',blank_who)
            self.assertEqual((out_blank_who['status'],out_blank_who['count']),('FORMAT_ERROR',1),out_blank_who)
            self.assertIn('寫稿對話 或 排程任務',out_blank_who['message'])
            self.assertIn('模型名',out_blank_who['message'])
            # Pkg round 3: complete empty-hand draft pasted twice -> count 1, 找到 2 段 only
            valid_cash=(
                '## 偷偷埋伏\n- 誰選的：寫稿對話，test-model\n- 結果：空手\n- 本人說好：還沒\n- 空手原因：沒有合適標的\n'
                '### 候選池\n|代號|名稱|市場|怎麼找到的|完整研究過|這週漲跌|選或不選的原因|\n'
                '|---|---|---|---|---|---|---|\n'
                '|9999|假股甲|上市|下週有法說或公告|是|1%|先觀察|\n'
                '|9998|假股乙|上櫃|同一條供應鏈|是|1%|先觀察|\n'
            )
            out_dup_sec=run_fmt(11,'2027-01-08',valid_cash+'\n'+valid_cash)
            self.assertEqual((out_dup_sec['status'],out_dup_sec['count']),('FORMAT_ERROR',1),out_dup_sec)
            self.assertIn('找到 2 段',out_dup_sec['message'])
            for other in ('誰選的','空手原因','候選池'):
                self.assertNotIn(other,out_dup_sec['message'])
            # Pkg round 4: two pool rows both 6 cols -> count 2; 10 pasted sections -> count 1, 找到 10 段
            two_6_cols=(
                '## 偷偷埋伏\n- 結果：空手\n- 誰選的：寫稿對話，test-model\n- 本人說好：還沒\n'
                '- 空手原因：沒有合適標的\n### 候選池\n'
                '|代號|名稱|市場|怎麼找到的|完整研究過|這週漲跌|選或不選的原因|\n'
                '|---|---|---|---|---|---|---|\n'
                '|9999|假股甲|上市|下週有法說或公告|是|1%|先觀察|\n'
                '|9998|假股乙|上櫃|同一條供應鏈|是|1%|先觀察|\n'
                '|9997|假股丙|上市|同一條供應鏈|是|1%|\n'
                '|9996|假股丁|上市|同一條供應鏈|是|1%|\n'
            )
            out_two_6=run_fmt(13,'2027-01-08',two_6_cols)
            self.assertEqual((out_two_6['status'],out_two_6['count']),('FORMAT_ERROR',2),out_two_6)
            out_dup_10=run_fmt(14,'2027-01-08','\n'.join([valid_cash]*10))
            self.assertEqual((out_dup_10['status'],out_dup_10['count']),('FORMAT_ERROR',1),out_dup_10)
            self.assertIn('找到 10 段',out_dup_10['message'])

if __name__ == '__main__': unittest.main()
