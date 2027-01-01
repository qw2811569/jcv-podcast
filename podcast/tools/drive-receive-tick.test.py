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
                                        drive_factory=Drive, discover=lambda *args:selection, deliver=deliver,
                                        format_checker=lambda *a, **kw: {'status': 'SKIPPED'})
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
                'podcast/tools/lib/ambush-notice.mjs',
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
                    tool_file = root/'podcast/app-tools/ambush-picks/ambush-picks-v1.0.3.py'
                    saved_tool = tool_file.read_bytes()
                    tool_file.unlink()
                    with self.assertRaisesRegex(ValueError,'SOURCE_PIN_MISMATCH'):m.verify_release(contract_path,env)
                    tool_file.write_bytes(saved_tool)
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
const rawArgs = process.argv.slice(2)
const once = rawArgs[0] === '--once'
const [title, body] = once ? rawArgs.slice(1) : rawArgs
const podcastDir = %s
const transport = async message => {
  fs.appendFileSync(podcastDir + '/sent', JSON.stringify(message) + '\\n')
  return { outcome: fs.existsSync(podcastDir + '/fail') ? 'failed' : 'sent' }
}
console.log(JSON.stringify(await sendOpsAlert({podcastDir, title, body, transport, env: {}, once})))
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

    def _write_round_files(self, root, episode, revision, review_text, *, complete=True, include_review=True, at='2027-01-01T05:37:00.000000+00:00'):
        received = root/'received'/episode/f'r{revision}'
        received.mkdir(parents=True, exist_ok=True)
        pairs = [('broadcast-script.md', '口播稿提及假股甲與假股乙。\n'),
                 ('title-and-description.md', '標題與敘述\n')]
        if include_review:
            pairs.append(('candidate-review.md', review_text))
        files = []
        for name, text in pairs:
            raw = text.encode('utf-8')
            path = received/name
            path.write_bytes(raw)
            files.append({'name': name, 'path': str(path), 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()})
        receipt = {'schema': 'drive-candidate-receive/v1', 'episode': episode, 'revision': revision,
                   'complete': complete, 'at': at, 'files': files}
        receipt_path = received/'receipt.json'
        receipt_path.write_text(json.dumps(receipt, ensure_ascii=False), encoding='utf-8')
        return str(receipt_path)

    def _write_delivered(self, root, episode, revision):
        d = root/'candidates'/episode/f'r{revision}'
        d.mkdir(parents=True, exist_ok=True)
        (d/'delivery-state.json').write_text(json.dumps({
            'status': 'DELIVERED', 'episode': episode, 'revision': revision, 'complete': True,
        }), encoding='utf-8')

    def _run_real_format_bridge(self, contract, episode, revision, *, now, after_publish=False, check_unissued=False, tool_rel='app-tools/ambush-picks/ambush-picks-v1.0.3.py', fail_send=False, fake_checker_ok=False, inherit_env=False):
        podcast = Path(contract['podcast_dir'])
        sent_file = podcast/'sent'
        fail_file = podcast/'fail'
        if fail_send: fail_file.write_text('1')
        elif fail_file.exists(): fail_file.unlink()
        checker_uri = Path(__file__).resolve().with_name('check-drive-receive-ambush-format.mjs').as_uri()
        ops_uri = Path(__file__).resolve().with_name('send-ops-alert.mjs').as_uri()
        checker_opt = 'checker: () => ({}),' if fake_checker_ok else ''
        env_expr = 'process.env' if inherit_env else '{}'
        driver = f"""
import fs from 'node:fs'
import {{ checkDriveReceiveAmbushFormat }} from {json.dumps(checker_uri)}
import {{ sendOpsAlert }} from {json.dumps(ops_uri)}
const podcastDir = {json.dumps(str(podcast))}
const sentFile = {json.dumps(str(sent_file))}
const failFile = {json.dumps(str(fail_file))}
const env = {env_expr}
const transport = async msg => {{
  fs.appendFileSync(sentFile, JSON.stringify(msg) + '\\n')
  return {{ outcome: fs.existsSync(failFile) ? 'failed' : 'sent' }}
}}
const notify = args => sendOpsAlert({{ ...args, transport, env }})
const res = await checkDriveReceiveAmbushFormat({{
  podcastDir,
  receivedRoot: {json.dumps(contract['received_root'])},
  stateRoot: {json.dumps(contract['state_root'])},
  episode: {json.dumps(episode)},
  revision: {revision},
  now: new Date({json.dumps(now.isoformat())}),
  afterPublish: {json.dumps(after_publish)},
  checkUnissued: {json.dumps(check_unissued)},
  checkerToolPath: {json.dumps(tool_rel)},
  {checker_opt}
  env,
  notify,
}})
console.log(JSON.stringify(res))
"""
        proc = subprocess.run([shutil.which('node'), '--input-type=module', '-e', driver],
                              capture_output=True, text=True, timeout=30)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        return json.loads(proc.stdout)

    def _valid_review(self):
        return """## 偷偷埋伏

- 結果：空手
- 誰選的：寫稿對話，claude-test
- 本人說好：還沒
- 空手原因：本週沒有符合條件的標的

### 候選池

| 代號 | 名稱 | 市場 | 怎麼找到的 | 完整研究過 | 這週漲跌 | 選或不選的原因 |
| --- | --- | --- | --- | --- | --- | --- |
| 9999 | 假股甲 | 上市 | 下週有法說或公告 | 是 | -1.00% | 假測試理由 |
| 9998 | 假股乙 | 上櫃 | 同一條供應鏈 | 是 | -2.00% | 假測試理由 |
"""

    def _missing_three_review(self):
        return """## 偷偷埋伏

- 結果：選股
- 誰選的：寫稿對話，claude-test
- 空手原因：無

### 候選池

| 代號 | 名稱 | 市場 | 怎麼找到的 | 完整研究過 | 這週漲跌 | 選或不選的原因 |
| --- | --- | --- | --- | --- | --- | --- |
| 9999 | 假股甲 | 上市 | 下週有法說或公告 | 是 | -1.00% | 假測試理由 |
| 9998 | 假股乙 | 上櫃 | 同一條供應鏈 | 是 | -2.00% | 假測試理由 |

### 入選 1

- 代號：9999
- 名稱：假股甲
- 市場：上市
- 12/31 收盤：100
- 這週漲跌：-1.00%
- 屬於：安靜
- 入選理由：假理由
- 這一期數字：2026第三季：營收 1,000千元、毛利率 20%、營益率 10%
- 去年同期數字：2025第三季：營收 900千元、毛利率 18%、營益率 9%
- 下週催化：法說
- 催化日期：2027-01-13
- 催化出處：https://example.invalid/9999
- 和同業比：假比較
"""

    def _setup_fri_podcast(self, root, *, episode='ep88', air_date='2027-01-08', status='in_production', slot_type='fri', issued=False):
        m, c, _ = self.fixture(root)
        podcast = self.fake_alert(c)
        repo_podcast = Path(__file__).resolve().parents[1]
        tool_src = repo_podcast/'app-tools/ambush-picks/ambush-picks-v1.0.3.py'
        tool_dst = podcast/'app-tools/ambush-picks/ambush-picks-v1.0.3.py'
        tool_dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(tool_src, tool_dst)
        (podcast/'episode-registry.json').write_text(json.dumps({
            'active_episode': episode,
            'episodes': {episode: {'episode': int(episode[2:]), 'air_date': air_date, 'slot_type': slot_type, 'status': status}},
        }))
        idx_dir = podcast/'data/strategy-evaluation'
        idx_dir.mkdir(parents=True, exist_ok=True)
        policy_rel = 'data/strategy-evaluation/research-mainline-shadow-policy-v4.json'
        policy_bytes = (repo_podcast/policy_rel).read_bytes()
        (podcast/policy_rel).write_bytes(policy_bytes)
        policy_sha = hashlib.sha256(policy_bytes).hexdigest()
        entries = []
        if issued:
            ep_dir = podcast/episode
            ep_dir.mkdir(parents=True, exist_ok=True)
            iss_file = ep_dir/'research-mainline-shadow-issuance.json'
            iss_file.write_text('{}')
            entries.append({
                'episode': episode,
                'cohort_kind': 'WEEKLY',
                'sequence': 1,
                'selection_date': air_date,
                'issuance_ref': {'path': f'{episode}/research-mainline-shadow-issuance.json',
                                 'sha256': hashlib.sha256(b'{}').hexdigest()},
                'settlement_ref': None,
            })
        (idx_dir/'research-mainline-shadow-index.json').write_text(json.dumps({
            'contract_version': 'research-mainline-shadow-index-v1',
            'strategy_id': 'research-mainline-shadow-v1',
            'active_policy_ref': {'version': 'research-mainline-shadow-v4', 'path': policy_rel, 'sha256': policy_sha},
            'entries': entries,
            'reviews': [],
        }))
        return m, c, podcast

    def test_ambush_format_on_receive_a1_to_a15(self):
        class Drive:
            def close(self): pass
        fri_1337 = dt.datetime.fromisoformat('2027-01-08T13:37:00+08:00')
        fri_2059 = dt.datetime.fromisoformat('2027-01-08T20:59:00+08:00')
        fri_2100 = dt.datetime.fromisoformat('2027-01-08T21:00:00+08:00')

        # A1, A2, A3, A4, A7, A10: real format tool runs BEFORE deliver (even on STOPPED/BUSY/empty ready_receipts)
        for label, deliver_res, expected_rc in [('A1', {'status': 'DELIVERED'}, 0),
                                                ('A2', {'status': 'STOPPED', 'reason': 'CANDIDATE_REGISTRY_IDENTITY'}, 2),
                                                ('A3', {'status': 'BUSY'}, 0)]:
            with self.subTest(label=label), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                m, c, podcast = self._setup_fri_podcast(root)
                rp = self._write_round_files(root, 'ep88', 2, self._missing_three_review())
                sel = {'episode': 'ep88', 'selection_reason': 'LATEST_COMPLETE', 'selected_revision': 2,
                       'latest_seen_revision': 2, 'latest_complete_revision': 2, 'ready_receipts': [],
                       'revisions': [{'revision': 2, 'receipt': rp, 'complete': True}]}
                # Minor #2: wrap v1.0.3.py with counter shim to verify invocation count & ordering
                counter_file = root/'py_calls'
                shim_rel = 'app-tools/ambush-picks/ambush-picks-counter-shim.py'
                real_tool = podcast/'app-tools/ambush-picks/ambush-picks-v1.0.3.py'
                shim_path = podcast/shim_rel
                shim_path.write_text(
                    'import os, subprocess, sys\n'
                    f'open({json.dumps(str(counter_file))}, "a").write("1\\n")\n'
                    f'raise SystemExit(subprocess.call([sys.executable, "-I", {json.dumps(str(real_tool))}, *sys.argv[1:]]))\n',
                    encoding='utf-8',
                )
                raw_before = {name: (root/'received/ep88/r2'/name).read_bytes()
                              for name in ('broadcast-script.md', 'title-and-description.md', 'candidate-review.md')}
                order = []
                fmt_calls = []
                def fmt(rev, ap, cu):
                    order.append('format')
                    fmt_calls.append((rev, ap, cu))
                    return self._run_real_format_bridge(c, 'ep88', rev, now=fri_1337, after_publish=ap, check_unissued=cu, tool_rel=shim_rel)
                def deliver_traced(*a):
                    order.append('deliver')
                    return deliver_res
                orig_run_tick = m.run_tick
                def tick(contract, path, trace):
                    return orig_run_tick(contract, path, now=fri_1337, drive_factory=Drive,
                                         discover=lambda *a: sel, deliver=deliver_traced, format_checker=fmt, trace=trace)
                rc, out = self.run_main(m, c, tick)
                self.assertEqual(rc, expected_rc, out)
                self.assertEqual(fmt_calls, [(2, False, False)])
                self.assertEqual(order, ['format', 'deliver'])
                self.assertEqual(len(counter_file.read_text().splitlines()), 1)
                raw_after = {name: (root/'received/ep88/r2'/name).read_bytes()
                             for name in ('broadcast-script.md', 'title-and-description.md', 'candidate-review.md')}
                self.assertEqual(raw_after, raw_before)
                sent = [json.loads(line) for line in (podcast/'sent').read_text().splitlines()]
                expected_sent = 2 if deliver_res['status'] == 'STOPPED' else 1
                self.assertEqual(len(sent), expected_sent, sent)
                self.assertIn('有交，差 3 欄', sent[0]['title'])
                self.assertIn('本人說好', sent[0]['body'])
                self.assertIn('失效條件', sent[0]['body'])
                self.assertIn('21:00 前補交新的一輪', sent[0]['body'])
                # A4 & A7: scanning same round again with empty ready_receipts does not re-send or re-run Python tool
                rc2, _ = self.run_main(m, c, tick)
                self.assertEqual(rc2, expected_rc)
                self.assertEqual(len((podcast/'sent').read_text().splitlines()), expected_sent)
                self.assertEqual(len(counter_file.read_text().splitlines()), 1)

        # A5 & A6: r2 and r3 both discovered and both checked/notified
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            m, c, podcast = self._setup_fri_podcast(root)
            rp2 = self._write_round_files(root, 'ep88', 2, self._missing_three_review())
            rp3 = self._write_round_files(root, 'ep88', 3, self._missing_three_review())
            sel = {'episode': 'ep88', 'selection_reason': 'LATEST_COMPLETE', 'selected_revision': 3,
                   'latest_seen_revision': 3, 'latest_complete_revision': 3,
                   'revisions': [{'revision': 2, 'receipt': rp2, 'complete': True},
                                 {'revision': 3, 'receipt': rp3, 'complete': True}]}
            m.run_tick(c, root/'c.json', now=fri_1337, drive_factory=Drive, discover=lambda *a: sel,
                       deliver=lambda *a: {'status': 'DELIVERED'},
                       format_checker=lambda rev, ap, cu: self._run_real_format_bridge(c, 'ep88', rev, now=fri_1337, after_publish=ap, check_unissued=cu))
            sent = [json.loads(line) for line in (podcast/'sent').read_text().splitlines()]
            self.assertEqual(len(sent), 2)
            self.assertIn('r2', sent[0]['title'])
            self.assertIn('r3', sent[1]['title'])

        # A8: partial 2-file round does NOT alert; alerts once review arrives
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            m, c, podcast = self._setup_fri_podcast(root)
            rp = self._write_round_files(root, 'ep88', 2, '', complete=False, include_review=False)
            sel = {'episode': 'ep88', 'selection_reason': 'NO_UNAMBIGUOUS_COMPLETE_REVISION', 'selected_revision': None,
                   'latest_seen_revision': 2, 'latest_complete_revision': None,
                   'revisions': [{'revision': 2, 'receipt': rp, 'complete': False, 'missing': ['candidate-review.md']}]}
            called = []
            m.run_tick(c, root/'c.json', now=fri_1337, drive_factory=Drive, discover=lambda *a: sel,
                       deliver=lambda *a: {'status': 'DELIVERED'},
                       format_checker=lambda *a: called.append(a))
            self.assertEqual(called, [])
            self.assertFalse((podcast/'sent').exists())
            rp = self._write_round_files(root, 'ep88', 2, self._missing_three_review(), complete=True, include_review=True)
            sel.update(selection_reason='LATEST_COMPLETE', selected_revision=2, latest_complete_revision=2,
                       revisions=[{'revision': 2, 'receipt': rp, 'complete': True}])
            m.run_tick(c, root/'c.json', now=fri_1337, drive_factory=Drive, discover=lambda *a: sel,
                       deliver=lambda *a: {'status': 'DELIVERED'},
                       format_checker=lambda rev, ap, cu: self._run_real_format_bridge(c, 'ep88', rev, now=fri_1337, after_publish=ap, check_unissued=cu))
            self.assertTrue((podcast/'sent').exists())

        # A9: Wednesday episode does NOT call format checker
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            m, c, podcast = self._setup_fri_podcast(root, episode='ep87', air_date='2027-01-06', slot_type='wed')
            rp = self._write_round_files(root, 'ep87', 1, 'no section at all')
            sel = {'episode': 'ep87', 'selection_reason': 'LATEST_COMPLETE', 'selected_revision': 1,
                   'latest_seen_revision': 1, 'latest_complete_revision': 1,
                   'revisions': [{'revision': 1, 'receipt': rp, 'complete': True}]}
            called = []
            m.run_tick(c, root/'c.json', now=dt.datetime.fromisoformat('2027-01-06T14:00:00+08:00'),
                       drive_factory=Drive, discover=lambda *a: sel,
                       deliver=lambda *a: {'status': 'DELIVERED'},
                       format_checker=lambda *a: called.append(a))
            self.assertEqual(called, [])

        # A10: valid review with no ambush data -> silent, no false pass/fail
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            m, c, podcast = self._setup_fri_podcast(root)
            rp = self._write_round_files(root, 'ep88', 2, self._valid_review())
            sel = {'episode': 'ep88', 'selection_reason': 'LATEST_COMPLETE', 'selected_revision': 2,
                   'latest_seen_revision': 2, 'latest_complete_revision': 2,
                   'revisions': [{'revision': 2, 'receipt': rp, 'complete': True}]}
            res = m.run_tick(c, root/'c.json', now=fri_1337, drive_factory=Drive, discover=lambda *a: sel,
                             deliver=lambda *a: {'status': 'DELIVERED'},
                             format_checker=lambda rev, ap, cu: self._run_real_format_bridge(c, 'ep88', rev, now=fri_1337, after_publish=ap, check_unissued=cu))
            self.assertEqual(res['ambush_format_checks'][0]['status'], 'FORMAT_OK')
            self.assertFalse((podcast/'sent').exists())

        # A11: format tool error / timeout / bad JSON never blocks receive and sends safe alert
        for fault in ('MISSING_TOOL', 'TIMEOUT', 'BAD_JSON', 'RAISE'):
            with self.subTest(fault=fault), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                m, c, podcast = self._setup_fri_podcast(root)
                rp = self._write_round_files(root, 'ep88', 2, self._valid_review())
                sel = {'episode': 'ep88', 'selection_reason': 'LATEST_COMPLETE', 'selected_revision': 2,
                       'latest_seen_revision': 2, 'latest_complete_revision': 2,
                       'revisions': [{'revision': 2, 'receipt': rp, 'complete': True}]}
                if fault == 'MISSING_TOOL':
                    res = m.run_tick(c, root/'c.json', now=fri_1337, drive_factory=Drive, discover=lambda *a: sel,
                                     deliver=lambda *a: {'status': 'DELIVERED'},
                                     format_checker=lambda rev, ap, cu: self._run_real_format_bridge(c, 'ep88', rev, now=fri_1337, tool_rel='app-tools/ambush-picks/nonexistent.py'))
                elif fault == 'RAISE':
                    res = m.run_tick(c, root/'c.json', now=fri_1337, drive_factory=Drive, discover=lambda *a: sel,
                                     deliver=lambda *a: {'status': 'DELIVERED'},
                                     format_checker=lambda *a: (_ for _ in ()).throw(RuntimeError('SECRET_DRAFT_PATH')))
                else:
                    real_run = m.subprocess.run
                    def fake_run(argv, **kw):
                        if 'check-drive-receive-ambush-format.mjs' in str(argv[1]):
                            if fault == 'TIMEOUT': raise subprocess.TimeoutExpired(argv, 60)
                            return subprocess.CompletedProcess(argv, 0, b'{not-json', b'')
                        return real_run(argv, **kw)
                    with patch.object(m.subprocess, 'run', side_effect=fake_run):
                        res = m.run_tick(c, root/'c.json', now=fri_1337, drive_factory=Drive, discover=lambda *a: sel,
                                         deliver=lambda *a: {'status': 'DELIVERED'})
                self.assertEqual(res['status'], 'DELIVERED')
                self.assertEqual(res['ambush_format_checks'][0]['status'], 'TOOL_ERROR')
                sent_text = (podcast/'sent').read_text()
                self.assertIn('格式檢查失敗', sent_text)
                self.assertNotIn('SECRET_DRAFT_PATH', sent_text)

        # A12: first Telegram failure retries notification WITHOUT re-running Python tool
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            m, c, podcast = self._setup_fri_podcast(root)
            self._write_round_files(root, 'ep88', 2, self._missing_three_review())
            counter_file = root/'a12_py_calls'
            shim_rel = 'app-tools/ambush-picks/ambush-picks-a12-shim.py'
            real_tool = podcast/'app-tools/ambush-picks/ambush-picks-v1.0.3.py'
            (podcast/shim_rel).write_text(
                'import subprocess, sys\n'
                f'open({json.dumps(str(counter_file))}, "a").write("1\\n")\n'
                f'raise SystemExit(subprocess.call([sys.executable, "-I", {json.dumps(str(real_tool))}, *sys.argv[1:]]))\n',
                encoding='utf-8',
            )
            r1 = self._run_real_format_bridge(c, 'ep88', 2, now=fri_1337, tool_rel=shim_rel, fail_send=True)
            self.assertEqual(r1['notification_action'], 'send_failed')
            self.assertEqual(len(counter_file.read_text().splitlines()), 1)
            r2 = self._run_real_format_bridge(c, 'ep88', 2, now=fri_1337, tool_rel=shim_rel, fail_send=False)
            self.assertTrue(r2.get('cached'))
            self.assertEqual(r2['notification_action'], 'notified')
            self.assertEqual(len(counter_file.read_text().splitlines()), 1)

        # A13: 20:59 receives r3, 21:00 returns OUTSIDE_WINDOW
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            m, c, _ = self._setup_fri_podcast(root)
            rp = self._write_round_files(root, 'ep88', 3, self._valid_review())
            sel = {'episode': 'ep88', 'selection_reason': 'LATEST_COMPLETE', 'selected_revision': 3,
                   'latest_seen_revision': 3, 'latest_complete_revision': 3,
                   'revisions': [{'revision': 3, 'receipt': rp, 'complete': True}]}
            r_in = m.run_tick(c, root/'c.json', now=fri_2059, drive_factory=Drive, discover=lambda *a: sel,
                              deliver=lambda *a: {'status': 'DELIVERED'},
                              format_checker=lambda rev, ap, cu: self._run_real_format_bridge(c, 'ep88', rev, now=fri_2059))
            self.assertEqual(r_in['status'], 'DELIVERED')
            r_out = m.run_tick(c, root/'c.json', now=fri_2100, drive_factory=lambda: self.fail('Drive opened after close'))
            self.assertEqual(r_out['status'], 'OUTSIDE_WINDOW')

        # A14: one quiet + one STOPPED -> still exits 2
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            m, c, _ = self._setup_fri_podcast(root)
            rp2 = self._write_round_files(root, 'ep88', 2, self._valid_review())
            rp3 = self._write_round_files(root, 'ep88', 3, 'title', complete=False, include_review=False)
            sel = {'episode': 'ep88', 'selection_reason': 'OLDER_COMPLETE_NEWER_INCOMPLETE', 'selected_revision': 2,
                   'latest_seen_revision': 3, 'latest_complete_revision': 2,
                   'revisions': [{'revision': 2, 'receipt': rp2, 'complete': True},
                                 {'revision': 3, 'receipt': rp3, 'complete': False, 'missing': ['candidate-review.md']}]}
            seq = iter([{'status': 'DELIVERED'}, {'status': 'STOPPED', 'reason': 'CANDIDATE_SELECTION_DRIFT'}])
            orig_run_tick = m.run_tick
            rc, out = self.run_main(m, c, lambda contract, path, trace: orig_run_tick(
                contract, path, now=fri_1337, drive_factory=Drive, discover=lambda *a: sel,
                deliver=lambda *a: next(seq), trace=trace,
                format_checker=lambda rev, ap, cu: self._run_real_format_bridge(c, 'ep88', rev, now=fri_1337)))
            self.assertEqual(rc, 2)
            self.assertEqual(json.loads(out)['stopped_rounds'], 1)

        # A15 (Minor #3): failing-format review proves PODCAST_DISABLE_TELEGRAM_ALERT=1 -> disabled, unset -> notified
        for env_val, exp_action in (('1', 'disabled'), (None, 'notified')):
            with self.subTest(disable=env_val), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                m, c, podcast = self._setup_fri_podcast(root)
                rp = self._write_round_files(root, 'ep88', 2, self._missing_three_review())
                sel = {'episode': 'ep88', 'selection_reason': 'LATEST_COMPLETE', 'selected_revision': 2,
                       'latest_seen_revision': 2, 'latest_complete_revision': 2,
                       'revisions': [{'revision': 2, 'receipt': rp, 'complete': True}]}
                patch_env = {'PODCAST_DISABLE_TELEGRAM_ALERT': env_val} if env_val is not None else {}
                with patch.dict(os.environ, patch_env, clear=False):
                    if env_val is None: os.environ.pop('PODCAST_DISABLE_TELEGRAM_ALERT', None)
                    res = m.run_tick(c, root/'c.json', now=fri_1337, drive_factory=Drive, discover=lambda *a: sel,
                                     deliver=lambda *a: {'status': 'DELIVERED'},
                                     format_checker=lambda rev, ap, cu: self._run_real_format_bridge(c, 'ep88', rev, now=fri_1337, inherit_env=True))
                    self.assertEqual(res['status'], 'DELIVERED')
                    self.assertEqual(res['ambush_format_checks'][0]['notification_action'], exp_action)
                    if exp_action == 'disabled':
                        self.assertFalse((podcast/'sent').exists())
                    else:
                        self.assertTrue((podcast/'sent').exists())

    def test_blocker1_blocker2_major1_regressions(self):
        class Drive:
            def close(self): pass
        fri_1337 = dt.datetime.fromisoformat('2027-01-08T13:37:00+08:00')

        # Blocker #1: tick passes --today <local_date> before --selection
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            m, c, _ = self._setup_fri_podcast(root, episode='ep86', air_date='2027-01-01', status='published')
            rp = self._write_round_files(root, 'ep86', 2, self._valid_review())
            self._write_delivered(root, 'ep86', 2)
            sel = {'episode': 'ep86', 'selection_reason': 'LATEST_COMPLETE', 'selected_revision': 2,
                   'latest_seen_revision': 2, 'latest_complete_revision': 2,
                   'revisions': [{'revision': 2, 'receipt': rp, 'complete': True}]}
            captured = []
            def deliver(argv):
                captured.append(argv)
                return {'status': 'STOPPED', 'reason': 'CANDIDATE_IDENTITY_OR_RECORDING_CHANGED'}
            orig_run_tick = m.run_tick
            rc, out = self.run_main(m, c, lambda contract, path, trace: orig_run_tick(
                contract, path, now=fri_1337, drive_factory=Drive, discover=lambda *a: sel,
                deliver=deliver, format_checker=lambda *a: {'status': 'FORMAT_OK'}, trace=trace))
            self.assertEqual(rc, 2)
            val = json.loads(out)
            self.assertEqual(val['stopped_rounds'], 1)
            self.assertIn('--today', captured[0])
            idx = captured[0].index('--today')
            self.assertEqual(captured[0][idx + 1], '2027-01-08')
            self.assertEqual(captured[0][-2], '--selection')

        # Blocker #2: missing/corrupted ambush-picks-v1.0.3.py in release pin stops at verify_release with rc=2 & unverified_contract
        for mode in ('missing', 'corrupted'):
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as tmp:
                import io, contextlib
                root = Path(tmp).resolve()
                m, c, _ = self.fixture(root)
                repo_root = Path(__file__).resolve().parents[2]
                manifest = json.loads((repo_root/'deploy/vm-runtime-manifest.json').read_text(encoding='utf-8'))
                tool_rel = 'podcast/app-tools/ambush-picks/ambush-picks-v1.0.3.py'
                tool_entry = next(row for row in manifest['files'] if row['path'] == tool_rel)
                fake_root = root/'fake-root'
                (fake_root/'deploy').mkdir(parents=True, exist_ok=True)
                if mode == 'corrupted':
                    bad_tool = fake_root/tool_rel
                    bad_tool.parent.mkdir(parents=True, exist_ok=True)
                    bad_tool.write_bytes(b'# tampered\n')
                fake_manifest = {'schema': manifest['schema'], 'files': [tool_entry]}
                fake_manifest_raw = json.dumps(fake_manifest).encode('utf-8')
                (fake_root/'deploy/vm-runtime-manifest.json').write_bytes(fake_manifest_raw)
                manifest_sha = hashlib.sha256(fake_manifest_raw).hexdigest()
                c_path = root/'contract.json'
                c_path.write_text(json.dumps(c), encoding='utf-8')
                buf = io.StringIO()
                with patch.object(m, 'ROOT', fake_root), patch.dict(os.environ, {'PODCAST_VM_MANIFEST_SHA256': manifest_sha}), contextlib.redirect_stdout(buf):
                    rc = m.main(['--runtime-contract', str(c_path)])
                out = json.loads(buf.getvalue())
                self.assertEqual(rc, 2)
                self.assertEqual(out['status'], 'STOPPED')
                self.assertEqual(out['stage'], 'verify_release')
                self.assertEqual(out['reason'], 'RUNTIME_SOURCE_PIN_MISMATCH')
                self.assertEqual(out['notification'], 'unverified_contract')

        # Major #1: receipt with files: [] is treated as not received yet (zero format calls, zero alerts)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            m, c, podcast = self._setup_fri_podcast(root, episode='ep88', air_date='2027-01-08', status='published')
            received = root/'received/ep88/r3'
            received.mkdir(parents=True, exist_ok=True)
            rp = received/'receipt.json'
            rp.write_text(json.dumps({'schema': 'drive-candidate-receive/v1', 'episode': 'ep88', 'revision': 3,
                                      'complete': False, 'at': '2027-01-08T05:37:00.000000+00:00', 'files': []}),
                          encoding='utf-8')
            sel = {'episode': 'ep88', 'selection_reason': 'NO_UNAMBIGUOUS_COMPLETE_REVISION', 'selected_revision': None,
                   'latest_seen_revision': 3, 'latest_complete_revision': None,
                   'revisions': [{'revision': 3, 'receipt': str(rp), 'complete': False}]}
            called = []
            res = m.run_tick(c, root/'c.json', now=fri_1337, drive_factory=Drive, discover=lambda *a: sel,
                             deliver=lambda *a: {'status': 'DELIVERED'}, format_checker=lambda *a: called.append(a))
            self.assertEqual(res['status'], 'NO_LATEST_COMPLETE')
            self.assertEqual(called, [])
            self.assertFalse((podcast/'sent').exists())

    def test_16_cell_matrix_with_received_after_publish(self):
        class Drive:
            def close(self): pass
        fri_1800 = dt.datetime.fromisoformat('2027-01-08T18:00:00+08:00')
        # (published, issued, new_round, fmt_ok, expected_rc, expected_status, expect_alert_substr, expect_deliver_called)
        cases = [
            (False, False, False, True,  0, 'DELIVERED', None, True),
            (False, False, False, False, 0, 'DELIVERED', '有交，差', True),
            (False, False, True,  True,  0, 'DELIVERED', None, True),
            (False, False, True,  False, 0, 'DELIVERED', '有交，差', True),
            (False, True,  False, True,  0, 'DELIVERED', None, True),
            (False, True,  False, False, 0, 'DELIVERED', '有交，差', True),
            (False, True,  True,  True,  0, 'DELIVERED', None, True),
            (False, True,  True,  False, 0, 'DELIVERED', '有交，差', True),
            (True,  False, False, True,  0, 'PUBLISHED_ALREADY_DELIVERED', '尚未入帳', True),
            (True,  False, False, False, 0, 'PUBLISHED_ALREADY_DELIVERED', '有交，差', True),
            (True,  False, True,  True,  0, 'RECEIVED_AFTER_PUBLISH', '已上架後收到新一輪 r3', False),
            (True,  False, True,  False, 0, 'RECEIVED_AFTER_PUBLISH', '已上架後收到新一輪 r3', False),
            (True,  True,  False, True,  0, 'PUBLISHED_ALREADY_DELIVERED', None, True),
            (True,  True,  False, False, 0, 'PUBLISHED_ALREADY_DELIVERED', '有交，差', True),
            (True,  True,  True,  True,  0, 'RECEIVED_AFTER_PUBLISH', '已上架後收到新一輪 r3', False),
            (True,  True,  True,  False, 0, 'RECEIVED_AFTER_PUBLISH', '已上架後收到新一輪 r3', False),
        ]
        for published, issued, new_round, fmt_ok, exp_rc, exp_status, exp_substr, exp_deliver in cases:
            with self.subTest(published=published, issued=issued, new_round=new_round, fmt_ok=fmt_ok), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                m, c, podcast = self._setup_fri_podcast(root, status='published' if published else 'in_production', issued=issued)
                rev = 3 if new_round else 2
                review = self._valid_review() if fmt_ok else self._missing_three_review()
                rp = self._write_round_files(root, 'ep88', rev, review)
                if not new_round:
                    self._write_delivered(root, 'ep88', rev)
                sel = {'episode': 'ep88', 'selection_reason': 'LATEST_COMPLETE', 'selected_revision': rev,
                       'latest_seen_revision': rev, 'latest_complete_revision': rev,
                       'revisions': [{'revision': rev, 'receipt': rp, 'complete': True}]}
                deliver_calls = []
                def deliver(argv):
                    deliver_calls.append(argv)
                    return {'status': 'PUBLISHED_ALREADY_DELIVERED' if published else 'DELIVERED'}
                orig_run_tick = m.run_tick
                def tick(contract, path, trace):
                    return orig_run_tick(contract, path, now=fri_1800, drive_factory=Drive,
                                         discover=lambda *a: sel, deliver=deliver, trace=trace,
                                         format_checker=lambda r, ap, cu: self._run_real_format_bridge(c, 'ep88', r, now=fri_1800, after_publish=ap, check_unissued=cu, fake_checker_ok=issued))
                rc, out = self.run_main(m, c, tick)
                val = json.loads(out)
                self.assertEqual(rc, exp_rc, val)
                self.assertEqual(val['status'], exp_status, val)
                self.assertEqual(bool(deliver_calls), exp_deliver, val)
                sent_path = podcast/'sent'
                if exp_substr is None:
                    self.assertFalse(sent_path.exists())
                else:
                    sent = [json.loads(line) for line in sent_path.read_text().splitlines()]
                    self.assertEqual(len(sent), 1, sent)
                    self.assertIn(exp_substr, sent[0]['title'])
                    if published and new_round:
                        self.assertIn('不會換掉已播出內容', sent[0]['body'])
                        if not fmt_ok:
                            self.assertIn('本人說好', sent[0]['body'])
                        else:
                            self.assertNotIn('差 ', sent[0]['title'])
                    # Second tick for the exact same round must be completely quiet
                    rc2, _ = self.run_main(m, c, tick)
                    self.assertEqual(rc2, exp_rc)
                    self.assertEqual(len(sent_path.read_text().splitlines()), 1)

    def test_round2_multi_round_empty_receipt_and_pre_publish_filtering(self):
        class Drive:
            def close(self): pass
        fri_1800 = dt.datetime.fromisoformat('2027-01-08T18:00:00+08:00')

        # Blocker #1 (Rule #7): r2 delivered (unissued) + r3 empty receipt -> r3 skipped, r2 STILL checks ledger & alerts
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            m, c, podcast = self._setup_fri_podcast(root, episode='ep88', air_date='2027-01-08', status='published', issued=False)
            rp2 = self._write_round_files(root, 'ep88', 2, self._valid_review(), at='2027-01-08T08:00:00+00:00')
            self._write_delivered(root, 'ep88', 2)
            r3_dir = root/'received/ep88/r3'
            r3_dir.mkdir(parents=True, exist_ok=True)
            rp3 = r3_dir/'receipt.json'
            rp3.write_text(json.dumps({'schema': 'drive-candidate-receive/v1', 'episode': 'ep88', 'revision': 3,
                                       'complete': False, 'at': '2027-01-08T09:50:00+00:00', 'files': []}), encoding='utf-8')
            sel = {'episode': 'ep88', 'selection_reason': 'OLDER_COMPLETE_NEWER_INCOMPLETE', 'selected_revision': 2,
                   'latest_seen_revision': 3, 'latest_complete_revision': 2,
                   'revisions': [{'revision': 2, 'receipt': rp2, 'complete': True},
                                 {'revision': 3, 'receipt': str(rp3), 'complete': False}]}
            fmt_calls = []
            def fmt(r, ap, cu):
                fmt_calls.append((r, ap, cu))
                return self._run_real_format_bridge(c, 'ep88', r, now=fri_1800, after_publish=ap, check_unissued=cu, fake_checker_ok=False)
            res = m.run_tick(c, root/'c.json', now=fri_1800, drive_factory=Drive, discover=lambda *a: sel,
                             deliver=lambda *a: {'status': 'PUBLISHED_ALREADY_DELIVERED'}, format_checker=fmt)
            self.assertEqual(res['status'], 'PUBLISHED_ALREADY_DELIVERED')
            self.assertEqual(fmt_calls, [(2, False, True)], 'empty r3 must NOT suppress r2 unissued check')
            sent = [json.loads(line) for line in (podcast/'sent').read_text().splitlines()]
            self.assertEqual(len(sent), 1)
            self.assertIn('尚未入帳', sent[0]['title'])

        # Major #2 (Rule #7): r2 & r3 received BEFORE publish, only r3 delivered -> r2 is NOT reported as after-publish
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            m, c, podcast = self._setup_fri_podcast(root, episode='ep88', air_date='2027-01-08', status='published', issued=True)
            reg_path = podcast/'episode-registry.json'
            reg = json.loads(reg_path.read_text(encoding='utf-8'))
            reg['episodes']['ep88']['published_at'] = '2027-01-08T17:30:00+08:00'
            reg_path.write_text(json.dumps(reg), encoding='utf-8')
            rp2 = self._write_round_files(root, 'ep88', 2, self._missing_three_review(), at='2027-01-08T14:00:00+08:00')
            rp3 = self._write_round_files(root, 'ep88', 3, self._valid_review(), at='2027-01-08T15:00:00+08:00')
            self._write_delivered(root, 'ep88', 3)
            sel = {'episode': 'ep88', 'selection_reason': 'LATEST_COMPLETE', 'selected_revision': 3,
                   'latest_seen_revision': 3, 'latest_complete_revision': 3,
                   'revisions': [{'revision': 2, 'receipt': rp2, 'complete': True},
                                 {'revision': 3, 'receipt': rp3, 'complete': True}]}
            fmt_calls = []
            def fmt(r, ap, cu):
                fmt_calls.append((r, ap, cu))
                return self._run_real_format_bridge(c, 'ep88', r, now=fri_1800, after_publish=ap, check_unissued=cu, fake_checker_ok=True)
            res = m.run_tick(c, root/'c.json', now=fri_1800, drive_factory=Drive, discover=lambda *a: sel,
                             deliver=lambda *a: {'status': 'PUBLISHED_ALREADY_DELIVERED'}, format_checker=fmt)
            self.assertEqual(res['status'], 'PUBLISHED_ALREADY_DELIVERED')
            self.assertEqual(fmt_calls, [(3, False, True)], 'older pre-publish r2 must NOT run or alert')
            self.assertFalse((podcast/'sent').exists())

        # Rule #7 via RSS last-good.json: r4 arriving AFTER pubDate is flagged as after_publish
        with tempfile.TemporaryDirectory() as tmp:
            import base64
            root = Path(tmp)
            m, c, podcast = self._setup_fri_podcast(root, episode='ep88', air_date='2027-01-08', status='published', issued=True)
            rss_dir = podcast/'data/rss-last-good'
            rss_dir.mkdir(parents=True, exist_ok=True)
            rss_xml = (
                '<rss><channel><item><title>EP.88｜測試標題</title>'
                '<pubDate>Fri, 08 Jan 2027 09:30:00 +0000</pubDate>'
                '</item></channel></rss>'
            ).encode('utf-8')
            (rss_dir/'last-good.json').write_text(json.dumps({
                'rss_base64': base64.b64encode(rss_xml).decode('ascii'),
            }), encoding='utf-8')
            rp2 = self._write_round_files(root, 'ep88', 2, self._missing_three_review(), at='2027-01-08T14:00:00+08:00')
            rp3 = self._write_round_files(root, 'ep88', 3, self._valid_review(), at='2027-01-08T15:00:00+08:00')
            rp4 = self._write_round_files(root, 'ep88', 4, self._valid_review(), at='2027-01-08T17:45:00+08:00')
            self._write_delivered(root, 'ep88', 3)
            sel = {'episode': 'ep88', 'selection_reason': 'LATEST_COMPLETE', 'selected_revision': 4,
                   'latest_seen_revision': 4, 'latest_complete_revision': 4,
                   'revisions': [{'revision': 2, 'receipt': rp2, 'complete': True},
                                 {'revision': 3, 'receipt': rp3, 'complete': True},
                                 {'revision': 4, 'receipt': rp4, 'complete': True}]}
            fmt_calls = []
            def fmt(r, ap, cu):
                fmt_calls.append((r, ap, cu))
                return self._run_real_format_bridge(c, 'ep88', r, now=fri_1800, after_publish=ap, check_unissued=cu, fake_checker_ok=True)
            res = m.run_tick(c, root/'c.json', now=fri_1800, drive_factory=Drive, discover=lambda *a: sel,
                             deliver=lambda *a: self.fail('new post-publish r4 must not deliver'), format_checker=fmt)
            self.assertEqual(res['status'], 'RECEIVED_AFTER_PUBLISH')
            self.assertEqual(fmt_calls, [(4, True, True)])
            sent = [json.loads(line) for line in (podcast/'sent').read_text().splitlines()]
            self.assertEqual(len(sent), 1)
            self.assertIn('已上架後收到新一輪 r4', sent[0]['title'])

        # Rule #6: tool error fallback alert on published round carries published/no-replace + ledger reminder
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            m, c, podcast = self._setup_fri_podcast(root, episode='ep88', air_date='2027-01-08', status='published', issued=False)
            rp = self._write_round_files(root, 'ep88', 3, self._valid_review(), at='2027-01-08T17:45:00+08:00')
            self._write_delivered(root, 'ep88', 2)
            sel = {'episode': 'ep88', 'selection_reason': 'LATEST_COMPLETE', 'selected_revision': 3,
                   'latest_seen_revision': 3, 'latest_complete_revision': 3,
                   'revisions': [{'revision': 3, 'receipt': rp, 'complete': True}]}
            res = m.run_tick(c, root/'c.json', now=fri_1800, drive_factory=Drive, discover=lambda *a: sel,
                             deliver=lambda *a: self.fail('must not deliver'),
                             format_checker=lambda *a: (_ for _ in ()).throw(RuntimeError('BOOM')))
            self.assertEqual(res['status'], 'RECEIVED_AFTER_PUBLISH')
            sent_text = (podcast/'sent').read_text()
            self.assertIn('已上架，不會換掉已播出內容', sent_text)
            self.assertIn('請確認核對與入帳結果', sent_text)

if __name__ == '__main__': unittest.main()
