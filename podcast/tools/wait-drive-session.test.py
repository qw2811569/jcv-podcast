import shutil
import sys
sys.dont_write_bytecode = True
import base64, contextlib, datetime, hashlib, importlib.util, io, json, os, subprocess, tempfile, unittest
from pathlib import Path
spec = importlib.util.spec_from_file_location('wait_drive', Path(__file__).with_name('wait-drive-session.py'))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)


class WaitTest(unittest.TestCase):
    def test_mac_local_failure_retries_only_closed_temporary_reads_within_the_slot(self):
        for reason, closed, mutations, expected in [
            ('LOCAL_SOURCE_IO_EAGAIN', True, 0, [0, 300, 600, 900, 1200]),
            ('SOURCE_REFERENCE_BINDING_MISMATCH: ep78/source.json', True, 0, [0]),
            ('LOCAL_SOURCE_IO_EAGAIN', False, 0, [0]),
            ('LOCAL_SOURCE_IO_EAGAIN', True, None, [0]),
        ]:
            with self.subTest(reason=reason, closed=closed, mutations=mutations), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); clock = [0]; reads = []; episodes = []
                def runner(command, **_):
                    self.assertIn('--mac-local', command)
                    self.assertNotIn('--bridge-exec', command)
                    self.assertTrue(command[1].endswith('read-drive-formal-inputs.mjs'))
                    reads.append(clock[0]); episodes.append(command[command.index('--episode') + 1])
                    out = Path(command[command.index('--out') + 1])
                    diagnostic = out.with_name(out.stem + '-plan.json')
                    transport = out.with_name(out.stem + '-plan-transport.json')
                    receipt = {'source_route': 'mac-local/v1', 'closedObserved': closed, 'exitCode': 1, 'models': 0,
                               'external_mutations': mutations}
                    diagnostic.write_text(json.dumps({'reason': reason, 'episode': 'ep78'}))
                    transport.write_text(json.dumps(receipt))
                    out.with_name(out.stem + '-error.json').write_text(json.dumps({**receipt, 'stage': 'plan',
                        'reason': reason, 'episode': 'ep78', 'air_date': '2026-12-04', 'slot': 'fri',
                        'isolated_output': str(diagnostic), 'isolated_transport': str(transport), 'temporary': True}))
                    return subprocess.CompletedProcess(command, 1, b'', b'FORMAL_READER_FAILED')
                args = ['--mac-local', '--root', str(root/'runs'), '--method-root', str(root/'methods'),
                        '--episode', 'auto', '--air-date', '2026-12-04', '--slot', 'fri']
                def execute():
                    return m.main(args, wall_now=datetime.datetime(2026, 12, 4, 15, 35, tzinfo=m.TAIPEI),
                                  now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t), runner=runner)
                with contextlib.redirect_stdout(io.StringIO()):
                    if len(expected) > 1:
                        self.assertEqual(execute(), 3)
                        self.assertEqual(clock[0], 1500)
                    else:
                        with self.assertRaisesRegex(SystemExit, 'READINESS_ERROR_STOP'):
                            execute()
                    with self.assertRaisesRegex(SystemExit, 'READINESS_SLOT_ALREADY_STOPPED'):
                        execute()
                self.assertEqual(reads, expected)
                self.assertEqual(episodes, ['auto'] + ['ep78'] * (len(expected) - 1))
                stopped = json.loads(next(root.glob('runs/*.STOPPED.json')).read_bytes())
                self.assertEqual(stopped['status'], 'STOPPED')
                self.assertEqual(stopped['late_first_allowed'], len(expected) > 1)
                if closed and mutations == 0:
                    self.assertEqual(stopped['failure_reason'], reason)
                    self.assertEqual(stopped['episode'], 'ep78')
                self.assertFalse(list(root.rglob('upload-manifest.json')))
                self.assertEqual(stopped['external_mutations'], 0)

    def test_bridge_process_error_is_in_history_and_never_retries(self):
        reader=(Path(__file__).parent/'read-drive-formal-inputs.mjs').resolve().as_uri()
        for kind,message in [('dns','Error: getaddrinfo ENOTFOUND bridge.invalid'),
                             ('login','Error: Bridge login required'),('timeout','spawnSync node ETIMEDOUT'),
                             ('upstream-looking','ValueError: REGISTRY_TARGET_MISSING: 2026-11-18 wed; waiting for upstream episode initialization')]:
            with self.subTest(kind=kind), tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp);calls=[]
                result=('{status:null,signal:"SIGTERM",error:Object.assign(new Error('+json.dumps(message)+'),{code:"ETIMEDOUT"})}'
                        if kind=='timeout' else '{status:1,stderr:'+json.dumps(message + ' https://demo:fixture-pass@bridge.invalid Bearer fixture-token')+'}')
                code=f'''import {{collectFormal}} from {json.dumps(reader)};
try {{collectFormal({{bridgeExec:'offline',target:process.argv[1],request:{{slot:'wed',air_date:'2026-11-18'}},run:()=>({result})}})}}
catch(error) {{console.error(error.message);process.exitCode=1}}'''
                def runner(command,**kwargs):
                    calls.append(command)
                    return subprocess.run(['node','--input-type=module','-e',code,command[command.index('--out')+1]],**kwargs)
                args=['--bridge-exec',str(root/'unused'),'--root',str(root/'runs'),'--method-root',str(root/'methods'),
                      '--episode','auto','--air-date','2026-11-18','--slot','wed','--feed-status-root',str(root/'state')]
                def execute():
                    return m.main(args,wall_now=datetime.datetime.fromisoformat('2026-11-18T15:35:00+08:00'),
                                  now=lambda:0,sleep=self.fail,runner=runner)
                with contextlib.redirect_stdout(io.StringIO()),self.assertRaisesRegex(SystemExit,'READINESS_ERROR_STOP'):
                    execute()
                rows=json.loads((root/'state/inbox/feed-status.json').read_text())['attempts']
                self.assertIn(message,rows[-1]['error'])
                self.assertNotIn('fixture-pass', rows[-1]['error'])
                self.assertNotIn('fixture-token', rows[-1]['error'])
                self.assertFalse(rows[-1]['unknown_write'])
                self.assertEqual(len(calls),1)
                with self.assertRaisesRegex(SystemExit,'READINESS_SLOT_ALREADY_STOPPED'): execute()
                self.assertEqual(len(calls),1)

    def test_error_receipt_cannot_read_outside_the_attempt_or_follow_a_symlink(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);run=root/'run';run.mkdir();snapshot=run/'01-snapshot.json'
            outside=root/'outside.json';outside.write_text('OUTSIDE_CONTENT_MUST_NOT_BE_READ')
            witness=run/'01-snapshot-error.json'
            for kind,suffix in [('remote','.json'),('bridge_process','-bridge-error.txt')]:
                witness.write_text(json.dumps({'stage':'plan','failure_kind':kind,'isolated_output':str(outside)}))
                text=m.collector_error(snapshot,b'FORMAL_READER_FAILED: plan')
                self.assertNotIn('OUTSIDE_CONTENT_MUST_NOT_BE_READ',text)
                self.assertIn('OUTSIDE_ATTEMPT',text)
                original=run/('01-snapshot-plan'+suffix);original.symlink_to(outside)
                witness.write_text(json.dumps({'stage':'plan','failure_kind':kind,'isolated_output':str(original)}))
                self.assertNotIn('OUTSIDE_CONTENT_MUST_NOT_BE_READ',m.collector_error(snapshot,b'failed'))

    def test_real_node_error_envelope_keeps_remote_original_in_attempt_history(self):
        reader=(Path(__file__).parent/'read-drive-formal-inputs.mjs').resolve().as_uri()
        for reason in ['SOURCE_REFERENCE_BINDING_MISMATCH: ep73/raw.json',
                       'SOURCE_REQUIRED_MISSING: ep73/cowork/brief.research.json']:
            with self.subTest(reason=reason), tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp)
                code=f'''import fs from 'node:fs'; import {{collectFormal}} from {json.dumps(reader)};
const run=(_bin,[_heap,_operator,output])=>{{
fs.writeFileSync(output+'.json',{json.dumps('Traceback (most recent call last):\nValueError: '+reason+'\n')});
fs.writeFileSync(output+'-transport.json',JSON.stringify({{exitCode:1,closedObserved:true}}));return {{status:0}};
}};
try {{collectFormal({{bridgeExec:'offline-fixture',target:process.argv[1],request:{{slot:'wed',air_date:'2026-11-18'}},run}})}}
catch(error) {{console.error(error.message);process.exitCode=1}}'''
                def runner(command,**kwargs):
                    self.assertTrue(command[1].endswith('read-drive-formal-inputs.mjs'))
                    return subprocess.run(['node','--input-type=module','-e',code,command[command.index('--out')+1]],**kwargs)
                args=['--bridge-exec',str(root/'unused'),'--root',str(root/'runs'),'--method-root',str(root/'methods'),
                      '--episode','auto','--air-date','2026-11-18','--slot','wed','--feed-status-root',str(root/'state')]
                with contextlib.redirect_stdout(io.StringIO()),self.assertRaisesRegex(SystemExit,'READINESS_ERROR_STOP'):
                    m.main(args,wall_now=datetime.datetime.fromisoformat('2026-11-18T15:35:00+08:00'),now=lambda:0,runner=runner)
                rows=json.loads((root/'state/inbox/feed-status.json').read_text())['attempts']
                error=next(row for row in rows if row['phase']=='collect' and row['result']=='ERROR')['error']
                self.assertIn('FORMAL_READER_FAILED: plan',error)
                self.assertIn('ValueError: '+reason,error)

    def test_slot_windows_keep_wednesday_and_limit_friday_first_to_1600(self):
        for date, slot, start, end in [('2026-11-04','wed','15:35','16:30'),('2026-11-06','fri','15:35','16:00')]:
            a,b=m.slot_window(date,slot)
            self.assertEqual((a.strftime('%H:%M'),b.strftime('%H:%M')),(start,end))
            self.assertEqual((b-a).total_seconds(),3300 if slot=='wed' else 1500)
            self.assertEqual(a.utcoffset(),datetime.timedelta(hours=8))

    def test_absolute_cutoff_with_five_minute_retries_including_1630(self):
        clock = [0]; calls = []
        def attempt(n, final): calls.append((n, final)); return None
        result = m.wait_until_ready(attempt, start=0, deadline=3300, now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t))
        self.assertIsNone(result); self.assertEqual(clock[0], 3300); self.assertEqual(len(calls), 12)
        self.assertEqual(calls[-1], (12, True)); self.assertTrue(all(not final for _, final in calls[:-1]))

    def test_ready_stops_without_another_attempt(self):
        clock = [0]; calls = []
        def attempt(n, final): calls.append(n); return 'ready' if n == 3 else None
        result = m.wait_until_ready(attempt, start=0, deadline=3300, now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t))
        self.assertEqual(result, 'ready'); self.assertEqual(calls, [1, 2, 3]); self.assertEqual(clock[0], 600)

    def test_late_start_keeps_original_cutoff_and_early_start_waits(self):
        for initial, expected in [(-60, [0, 300, 600]), (590, [590, 600]), (900, [900])]:
            clock = [initial]; calls = []
            def attempt(n, final): calls.append(clock[0]); return None
            m.wait_until_ready(attempt, start=0, deadline=600, now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t))
            self.assertEqual(calls, expected)

    def test_inflight_collection_crossing_cutoff_does_not_start_another_attempt(self):
        clock = [3299]; calls = []
        def attempt(n, final):
            calls.append(n); clock[0] = 3301; return None
        self.assertIsNone(m.wait_until_ready(attempt, start=0, deadline=3300, now=lambda: clock[0], sleep=lambda _: None))
        self.assertEqual(calls, [1])

    def exercise(self, *, research=True, supplements=False, prior_originals=True, missing_bound=False, other_raw=False, transient_drift=False, changed_source=False, late_first=False, hour=15, minute=35, air_date='2026-10-30', slot='fri', transport_error=False, episode='ep68', drift=False):
        """Real local builder behind a fake readonly collector; never contacts Bridge or Drive."""
        with tempfile.TemporaryDirectory() as directory, contextlib.redirect_stdout(io.StringIO()):
            root = Path(directory); methods = root / 'methods'; methods.mkdir()
            shutil.copytree(Path(__file__).resolve().parents[2] / 'podcast/method', methods / 'method')
            for name in ['editorial-method.md', 'voice-profile-奎叔.md', 'voice-lexicon-奎叔.md', 'audience-and-tone.md', 'pre-write-transcript-review.md']:
                (methods / name).write_text('method fixture\n')
            entry = {'air_date': air_date, 'slot_type': slot, 'status': 'in_production'}
            registry = {'active_episode': 'ep68', 'episodes': {'ep68': entry, 'ep66': {'episode': 66, 'air_date': '2026-10-23', 'slot_type': slot, 'status': 'published'}}}
            values = {'episode-registry.json': registry}
            if other_raw: values['ep68/holdings-source.md']='本人確認的持倉原件；測試資料，不含真交易。'
            if supplements:
                values['ep68/每週台股大小事/calendar.json']={'window':{'start':'2026-11-02','end':'2026-11-08'},'events':[]}
                values['ep66/event-forward-register.json']={'events':[]}
            if drift: prior_originals=False
            if slot == 'fri' and prior_originals:
                for name in ['published-calls.json', 'frozen-calls.json', 'forecast-contracts.json']:
                    values['ep66/' + name] = {'episode': 'ep66'}
            if research: values['ep68/editorial-intake-sources/research/research-news.json'] = {'episode': 'ep68', 'as_of_date': air_date}
            if research:
                original = json.dumps(values['ep68/editorial-intake-sources/research/research-news.json']).encode()
                refs = [{'role': 'research_news', 'path': 'ep68/editorial-intake-sources/research/research-news.json',
                         'bytes': len(original), 'sha256': hashlib.sha256(original).hexdigest()}]
                if missing_bound:
                    refs.append({'role': 'research_news_source_2', 'path': 'data/raw/missing.txt',
                                 'bytes': 1, 'sha256': '0' * 64})
                values['ep68/cowork/brief.research.json'] = {'episode': 'ep68', 'air_date': air_date,
                    'slot_type': slot, 'phase': 'research', 'required_inputs': refs}
            if supplements:
                values['ep68/weekly-scorecard-delivery.json'] = {'episode': 'ep68', 'window': {'end': air_date}}
                values['ep68/weekly-scorecard-2026-10-30-data.csv'] = 'code,day\n2330,2026-10-30(Fri)\n'
                for name in ['reveal-scan-contract.json', 'reveal-daily.json', 'verdicts.computed.json']: values['ep68/' + name] = {'episode': 'ep68'}
                for name in ['event-forward-register.json', 'published-calls.json', 'frozen-calls.json', 'forecast-contracts.json']: values['ep66/' + name] = {'episode': 'ep66'}
            rows = []
            for relative, value in values.items():
                raw = (value if isinstance(value, str) else json.dumps(value)).encode()
                rows.append({'path': relative, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(), 'base64': base64.b64encode(raw).decode()})
            snapshot = {'at_utc':air_date+'T19:00:00+08:00','episode': 'ep68', 'active_episode': 'ep68', 'registry_entry': entry, 'identity': {'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605'}, 'files': rows, 'gaps': []}
            clock = [0]; reads = []
            def runner(command, **kwargs):
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    reads.append(clock[0])
                    if (transient_drift or changed_source) and len(reads)==1:
                        target=Path(command[command.index('--out')+1])
                        target.with_name(target.stem+'-error.json').write_text(json.dumps({'stage':'batch-1','closedObserved':True,'exitCode':1,'transient_source_drift':('SOURCE_CHANGED_DURING_READ: ep68/cowork/brief.research.json' if changed_source else 'SOURCE_ABSENT_ANCHOR_CHANGED: ep68/cowork/brief.research.json')}))
                        return subprocess.CompletedProcess(command,1,b'',b'FORMAL_READER_FAILED')
                    if transport_error: return subprocess.CompletedProcess(command, 2, b'', b'fixture transport failure')
                    current = json.loads(json.dumps(snapshot))
                    if drift and len(reads) > 1:
                        current['episode'] = 'ep70'; current['active_episode'] = 'ep70'
                    Path(command[command.index('--out') + 1]).write_text(json.dumps(current))
                    return subprocess.CompletedProcess(command, 0, b'fixture read only', b'')
                return subprocess.run(command, **kwargs)
            args = ['--bridge-exec', str(root / 'unused-bridge'), '--root', str(root / 'runs'), '--method-root', str(methods), '--episode', episode, '--air-date', air_date, '--slot', slot]
            if late_first: args.append('--late-first')
            rc = m.main(args, wall_now=datetime.datetime.fromisoformat(air_date).replace(hour=hour, minute=minute, tzinfo=m.TAIPEI), now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t), runner=runner)
            run = next(p for p in (root / 'runs').iterdir() if p.is_dir())
            pointer = json.loads((run / ('ready.json' if rc == 0 else 'stopped.json')).read_text())
            manifests = list(run.glob('*-packet/upload-manifest.json'))
            if rc == 0:
                self.assertEqual(hashlib.sha256(Path(pointer['formal_snapshot']).read_bytes()).hexdigest(),pointer['formal_snapshot_sha256'])
                self.assertEqual(hashlib.sha256(Path(pointer['manifest']).read_bytes()).hexdigest(),pointer['manifest_sha256'])
                self.assertEqual(Path(pointer['formal_snapshot']).parent,run)
                self.assertEqual(pointer['captured_at'],json.loads(Path(pointer['formal_snapshot']).read_text())['at_utc'])
                manifest = json.loads(Path(pointer['manifest']).read_text())
                self.assertEqual(manifest['files'][-1]['publish_last'], True)
                self.assertEqual(json.loads(Path(manifest['files'][-1]['local_path']).read_text()), {'episode': 'ep68', 'air_date': air_date, 'slot': slot, 'data_as_of': air_date, 'phase': 'writing', **({'feed_number':1} if slot=='fri' else {})})
                pointer['note'] = Path(manifest['files'][-2]['local_path']).read_text()
            return rc, pointer, reads, len(manifests)

    def test_core_ready_other_missing_returns_partial_uploadable_packet_immediately(self):
        rc, pointer, reads, manifests = self.exercise()
        self.assertEqual((rc, pointer['status'], len(reads), manifests), (0, 'READY_PARTIAL', 1, 1))
        self.assertTrue(any('ep66/event-forward-register.json' in gap for gap in pointer['gaps']))
        self.assertNotIn('ep66/event-forward-register.json', pointer['note'])
        self.assertIn('正式機本來就不產的', pointer['note'])

    def test_friday_no_research_ships_available_prior_originals_with_gap(self):
        rc, pointer, reads, manifests = self.exercise(research=False)
        self.assertEqual((rc, pointer['status'], len(reads), manifests), (0, 'READY_PARTIAL', 5, 1))
        self.assertEqual(reads,list(range(0,1500,300)))
        self.assertTrue(pointer['core_gaps'])

    def test_friday_missing_prior_originals_ships_bound_research_with_gap(self):
        rc, pointer, reads, manifests = self.exercise(prior_originals=False)
        self.assertEqual((rc, pointer['status'], len(reads), manifests), (0, 'READY_PARTIAL', 5, 1))
        self.assertEqual(reads, list(range(0,1500,300)))
        self.assertTrue(any('ep66/published-calls.json' in gap for gap in pointer['core_gaps']))

    def test_wednesday_main_1535_reads_twelve_times_and_stops_at_1630(self):
        rc, pointer, reads, manifests = self.exercise(research=False, slot='wed', air_date='2026-11-04', hour=15, minute=35)
        self.assertEqual((rc, pointer['status'], len(reads), manifests), (3, 'STOPPED', 11, 0))
        self.assertEqual(reads, list(range(0, 3300, 300)))
        self.assertIn('16:30 Taipei cutoff', pointer['reason'])

    def test_wednesday_with_other_originals_still_waits_for_research_until_1630(self):
        rc,pointer,reads,manifests=self.exercise(research=False,other_raw=True,slot='wed',air_date='2026-11-04')
        self.assertEqual((rc,pointer['status'],len(reads),manifests),(0,'READY_PARTIAL',11,1))
        self.assertEqual(reads,list(range(0,3300,300)))
        self.assertFalse(pointer['core_ready'])
        self.assertIn('missing producer brief',' '.join(pointer['core_gaps']))

    def test_closed_absent_brief_drift_retries_on_next_tick_without_resetting_deadline(self):
        rc,pointer,reads,manifests=self.exercise(transient_drift=True)
        self.assertEqual((rc,pointer['status'],reads,manifests),(0,'READY_PARTIAL',[0,300],1))

    def test_friday_changed_source_retries_and_note_uses_snapshot_time(self):
        rc,pointer,reads,manifests=self.exercise(changed_source=True)
        self.assertEqual((rc,reads,manifests),(0,[0,300],1))
        self.assertIn('2026-10-30(Fri) 19:00:00 Asia/Taipei',pointer['note'])
        self.assertNotIn('15:20 Asia/Taipei',pointer['note'])

    def test_late_first_collects_at_1840_with_feed_one_identity(self):
        rc,pointer,reads,manifests=self.exercise(late_first=True,hour=18,minute=40)
        self.assertEqual((rc,reads,manifests,pointer['feed_number']),(0,[0],1,1))

    def test_all_present_returns_ready(self):
        rc, pointer, reads, manifests = self.exercise(supplements=True)
        self.assertEqual((rc, pointer['status'], len(reads), manifests), (0, 'READY', 1, 1))

    def test_partial_research_waits_to_1600_then_warns_and_emits_packet(self):
        rc, pointer, reads, manifests = self.exercise(missing_bound=True)
        self.assertEqual((rc, pointer['status'], len(reads), manifests), (0, 'READY_PARTIAL', 5, 1))
        self.assertEqual(reads,list(range(0,1500,300)))
        self.assertFalse(pointer['core_ready']); self.assertIn('研究原件齊備=false', pointer['note'])
        self.assertIn('data/raw/missing.txt', pointer['note'])

    def test_friday_start_after_1935_does_not_extend_wait(self):
        rc, pointer, reads, manifests = self.exercise(research=False, hour=19, minute=50)
        self.assertEqual((rc, pointer['status'], reads, manifests), (3, 'STOPPED', [], 0))

    def test_transport_error_stops_without_retry(self):
        with self.assertRaisesRegex(SystemExit, 'READINESS_ERROR_STOP'):
            self.exercise(transport_error=True)

    def test_auto_episode_pins_formal_identity_and_rejects_changed_episode(self):
        rc, pointer, reads, _ = self.exercise(episode='auto')
        self.assertEqual((rc, pointer['episode'], len(reads)), (0, 'ep68', 1))
        with self.assertRaisesRegex(SystemExit, 'PINNED_EPISODE_CHANGED'):
            self.exercise(research=False, episode='auto', drift=True)

    def test_collector_receives_only_remaining_cutoff_budget(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);clock=[0.0];timeouts=[]
            def runner(command, **kwargs):
                self.assertTrue(command[1].endswith('read-drive-formal-inputs.mjs'))
                timeouts.append(kwargs['timeout'])
                self.assertEqual(command[command.index('--timeout-ms')+1],'10000')
                clock[0]+=kwargs['timeout']
                raise subprocess.TimeoutExpired(command,kwargs['timeout'])
            args=['--bridge-exec',str(root/'bridge.mjs'),'--root',str(root/'runs'),'--method-root',str(root/'methods'),
                  '--episode','auto','--air-date','2026-11-06','--slot','fri']
            with contextlib.redirect_stdout(io.StringIO()),self.assertRaisesRegex(SystemExit,'READINESS_COMMAND_TIMEOUT'):
                m.main(args,wall_now=datetime.datetime(2026,11,6,15,59,50,tzinfo=m.TAIPEI),
                       now=lambda:clock[0],sleep=lambda t:clock.__setitem__(0,clock[0]+t),runner=runner)
            self.assertEqual(timeouts,[10]);self.assertEqual(clock[0],10)
            self.assertFalse(list((root/'runs').glob('*/*-snapshot.json')))

    def test_friday_source_drift_retries_to_1600_without_moving_cutoff_or_publishing_unstable_bytes(self):
        for closed in [False, True]:
            with self.subTest(closed=closed), tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp);clock=[0];reads=[]
                def runner(command,**kwargs):
                    reads.append(clock[0]);target=Path(command[command.index('--out')+1])
                    target.with_name(target.stem+'-error.json').write_text(json.dumps({'stage':'verify','closedObserved':closed,
                        'exitCode':1,'transient_source_drift':'SOURCE_CHANGED_DURING_READ: ep70/cowork/brief.research.json'}))
                    return subprocess.CompletedProcess(command,1,b'',b'FORMAL_READER_FAILED')
                args=['--bridge-exec',str(root/'bridge'),'--root',str(root/'runs'),'--method-root',str(root/'methods'),
                    '--episode','auto','--air-date','2026-11-06','--slot','fri']
                def execute():return m.main(args,wall_now=datetime.datetime(2026,11,6,15,35,tzinfo=m.TAIPEI),
                    now=lambda:clock[0],sleep=lambda t:clock.__setitem__(0,clock[0]+t),runner=runner)
                with contextlib.redirect_stdout(io.StringIO()):
                    if closed:self.assertEqual(execute(),3)
                    else:
                        with self.assertRaisesRegex(SystemExit,'READINESS_ERROR_STOP'):execute()
                self.assertEqual(reads,list(range(0,1500,300)) if closed else [0])
                self.assertEqual(clock[0],1500 if closed else 0)
                self.assertFalse(list(root.rglob('upload-manifest.json')))
                stopped=json.loads(next(root.glob('runs/*.STOPPED.json')).read_bytes())
                self.assertEqual(stopped['status'],'STOPPED')
                if closed:self.assertIn('16:00',stopped['reason'])

    def test_only_isolated_plan_upstream_error_can_wait_without_creating_snapshot(self):
        for stage in ['plan','batch-1']:
            with self.subTest(stage=stage),tempfile.TemporaryDirectory() as tmp:
                root=Path(tmp);clock=[0];reads=[]
                def runner(command,**kwargs):
                    reads.append(clock[0]);target=Path(command[command.index('--out')+1])
                    gap='REGISTRY_TARGET_MISSING: 2026-11-06 fri; waiting for upstream episode initialization'
                    target.with_name(target.stem+'-error.json').write_text(json.dumps({'stage':stage,'closedObserved':True,'exitCode':1,'upstream_gap':gap}))
                    return subprocess.CompletedProcess(command,1,b'',b'FORMAL_READER_FAILED')
                args=['--bridge-exec',str(root/'bridge.mjs'),'--root',str(root/'runs'),'--method-root',str(root/'methods'),
                      '--episode','auto','--air-date','2026-11-06','--slot','fri']
                def execute():
                    return m.main(args,wall_now=datetime.datetime(2026,11,6,15,35,tzinfo=m.TAIPEI),
                                  now=lambda:clock[0],sleep=lambda t:clock.__setitem__(0,clock[0]+t),runner=runner)
                with contextlib.redirect_stdout(io.StringIO()):
                    if stage=='plan':self.assertEqual(execute(),3);self.assertEqual(reads,list(range(0,1500,300)))
                    else:
                        with self.assertRaisesRegex(SystemExit,'READINESS_ERROR_STOP'):execute()
                self.assertFalse(list((root/'runs').glob('*/*-snapshot.json')))


class MacOutputIsolationTest(unittest.TestCase):
    def test_mac_run_root_inside_a_formal_clone_is_refused_before_mkdir(self):
        clone = Path('/Volumes/JCV-Projects/runtime/jcv-podcast')
        existed = clone.exists()
        for root in (clone/'runs', clone/'podcast/.tmp/runs', Path.home()/'app/jcv-podcast/podcast/runs'):
            args = ['--mac-local', '--root', str(root), '--method-root', '/nonexistent/methods',
                    '--episode', 'auto', '--air-date', '2026-12-11', '--slot', 'fri']
            def runner(*_a, **_k): raise AssertionError('collector must not start')
            with self.subTest(str(root)), self.assertRaisesRegex(SystemExit, '^FORMAL_OUTPUT_INSIDE_RUNTIME$'):
                m.main(args, wall_now=datetime.datetime(2026, 12, 11, 15, 35, tzinfo=m.TAIPEI), runner=runner)
        self.assertEqual(clone.exists(), existed)

    def test_mac_feed_status_root_inside_a_formal_clone_is_refused_before_mkdir(self):
        clone = Path('/Volumes/JCV-Projects/runtime/jcv-podcast')
        existed = clone.exists()
        with tempfile.TemporaryDirectory() as tmp:
            args = ['--mac-local', '--root', str(Path(tmp)/'runs'), '--method-root', '/nonexistent/methods',
                    '--episode', 'auto', '--air-date', '2026-12-11', '--slot', 'fri', '--feed-status-root', str(clone/'state')]
            def runner(*_a, **_k): raise AssertionError('collector must not start')
            with self.assertRaisesRegex(SystemExit, '^FORMAL_OUTPUT_INSIDE_RUNTIME$'):
                m.main(args, wall_now=datetime.datetime(2026, 12, 11, 15, 35, tzinfo=m.TAIPEI), runner=runner)
            self.assertFalse((Path(tmp)/'runs').exists())
        self.assertEqual(clone.exists(), existed)


class NumbersFirstSupplementTest(unittest.TestCase):
    def _make_methods(self, root):
        methods = root / 'methods'
        if not methods.exists():
            methods.mkdir()
            shutil.copytree(Path(__file__).resolve().parents[2] / 'podcast/method', methods / 'method')
            for name in ['editorial-method.md', 'voice-profile-奎叔.md', 'voice-lexicon-奎叔.md', 'audience-and-tone.md', 'pre-write-transcript-review.md']:
                (methods / name).write_text('method fixture\n')
        return methods

    def _snapshot(self, *, date='2026-11-04', slot='wed', episode='ep69', numbers=False, research=False, extra=None, gaps=None):
        num = int(episode[2:])
        entry = {'episode': num, 'air_date': date, 'slot_type': slot, 'status': 'in_production'}
        values = {'episode-registry.json': {'active_episode': episode, 'episodes': {episode: entry}}}
        if numbers and slot == 'wed':
            values[f'{episode}/sector-board.json'] = {'episode': num, 'window': {'as_of': date}}
            values[f'{episode}/market-pack.json'] = {'episode': num, 'as_of': date}
            values[f'{episode}/deliverables.json'] = {'schema_version': 1, 'episode': num, 'slot': 'wed'}
        if research:
            raw = json.dumps({'episode': episode, 'code': '9991'}).encode()
            values[f'{episode}/editorial-intake-sources/research/r.json'] = raw
            refs = [{'role': 'research', 'path': f'{episode}/editorial-intake-sources/research/r.json',
                     'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}]
            if gaps and any(g.endswith('.pdf:capacity') for g in gaps):
                pdf = next(g[:-len(':capacity')] for g in gaps if g.endswith('.pdf:capacity'))
                refs.append({'role': 'research_pdf', 'path': pdf, 'bytes': 40000000, 'sha256': 'a' * 64})
            values[f'{episode}/cowork/brief.research.json'] = {
                'episode': episode, 'air_date': date, 'slot_type': slot, 'phase': 'research', 'required_inputs': refs
            }
        if extra:
            values.update(extra)
        rows = []
        for rel, val in values.items():
            raw = val if isinstance(val, bytes) else (val if isinstance(val, str) else json.dumps(val)).encode()
            rows.append({'path': rel, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(),
                         'base64': base64.b64encode(raw).decode()})
        return {
            'at_utc': f'{date}T16:05:00+08:00', 'episode': episode, 'active_episode': episode,
            'registry_entry': entry, 'identity': {'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605'},
            'files': rows, 'gaps': list(gaps or []),
        }

    def test_jp82_wednesday_numbers_ready_at_1605_sends_immediately_instead_of_1630(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            methods = self._make_methods(root)
            clock = [0]
            reads = []
            def runner(command, **kwargs):
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    reads.append(clock[0])
                    # 15:35..16:00 (ticks 0..1500) have no numbers; 16:05 (tick 1800) has numbers only.
                    snap = self._snapshot(numbers=(clock[0] >= 1800), research=False)
                    Path(command[command.index('--out') + 1]).write_text(json.dumps(snap))
                    return subprocess.CompletedProcess(command, 0, b'ok', b'')
                return subprocess.run(command, **kwargs)
            args = ['--bridge-exec', str(root / 'unused'), '--root', str(root / 'runs'),
                    '--method-root', str(methods), '--episode', 'auto', '--air-date', '2026-11-04', '--slot', 'wed']
            with contextlib.redirect_stdout(io.StringIO()):
                rc = m.main(args, wall_now=datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI),
                            now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t), runner=runner)
            run = next(p for p in (root / 'runs').iterdir() if p.is_dir())
            pointer = json.loads((run / 'ready.json').read_text())
            self.assertEqual(rc, 0)
            self.assertEqual(reads, [0, 300, 600, 900, 1200, 1500, 1800])
            self.assertEqual(pointer['status'], 'READY_PARTIAL')
            self.assertEqual(pointer['core_ready'], False)
            self.assertEqual(pointer['numbers_ready'], True)
            self.assertEqual(pointer['send_reason'], 'numbers')

    def test_jp82_wednesday_numbers_and_research_together_at_1605_sends_single_pack(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            methods = self._make_methods(root)
            clock = [0]
            def runner(command, **kwargs):
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    snap = self._snapshot(numbers=True, research=True)
                    Path(command[command.index('--out') + 1]).write_text(json.dumps(snap))
                    return subprocess.CompletedProcess(command, 0, b'ok', b'')
                return subprocess.run(command, **kwargs)
            args = ['--bridge-exec', str(root / 'unused'), '--root', str(root / 'runs'),
                    '--method-root', str(methods), '--episode', 'auto', '--air-date', '2026-11-04', '--slot', 'wed']
            with contextlib.redirect_stdout(io.StringIO()):
                rc = m.main(args, wall_now=datetime.datetime(2026, 11, 4, 16, 5, tzinfo=m.TAIPEI),
                            now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t), runner=runner)
            run = next(p for p in (root / 'runs').iterdir() if p.is_dir())
            pointer = json.loads((run / 'ready.json').read_text())
            self.assertEqual(rc, 0)
            self.assertEqual(pointer['core_ready'], True)
            self.assertEqual(pointer['numbers_ready'], True)
            self.assertEqual(pointer['send_reason'], 'research')

    def test_jp82_supplement_slot_windows_and_validation(self):
        self.assertEqual(m.slot_window('2026-11-04', 'wed', supplement=True),
                         (datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI),
                          datetime.datetime(2026, 11, 4, 17, 10, tzinfo=m.TAIPEI)))
        self.assertEqual(m.slot_window('2026-11-06', 'fri', supplement=True),
                         (datetime.datetime(2026, 11, 6, 15, 35, tzinfo=m.TAIPEI),
                          datetime.datetime(2026, 11, 6, 16, 30, tzinfo=m.TAIPEI)))
        with self.assertRaises(ValueError):
            m.slot_window('2026-11-06', 'fri', 2, supplement=True)

    def _build_pack1(self, root, methods, snap, *, deadline=False):
        root.mkdir(parents=True, exist_ok=True)
        snap_file = root / 'first-snapshot.json'
        snap_file.write_text(json.dumps(snap))
        out = root / 'first-packet'
        cmd = ['node', str(Path(__file__).with_name('prepare-drive-session.mjs')),
               '--snapshot', str(snap_file), '--out', str(out),
               '--data-as-of', snap['registry_entry']['air_date'],
               '--method-root', str(methods)]
        if deadline:
            cmd.append('--deadline-reached')
        res = subprocess.run(cmd, capture_output=True, text=True, check=True)
        return out / 'upload-manifest.json'

    def test_jp82_supplement_no_new_files_at_1710_returns_zero_without_stop_marker(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            methods = self._make_methods(root)
            snap1 = self._snapshot(numbers=True, research=False)
            prev = self._build_pack1(root, methods, snap1)
            clock = [0]
            reads = []
            def runner(command, **kwargs):
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    reads.append(clock[0])
                    Path(command[command.index('--out') + 1]).write_text(json.dumps(snap1))
                    return subprocess.CompletedProcess(command, 0, b'ok', b'')
                return subprocess.run(command, **kwargs)
            args = ['--bridge-exec', str(root / 'unused'), '--root', str(root / 'supp-runs'),
                    '--method-root', str(methods), '--episode', 'ep69', '--air-date', '2026-11-04',
                    '--slot', 'wed', '--supplement', '--previous-manifest', str(prev)]
            out_buf = io.StringIO()
            with contextlib.redirect_stdout(out_buf):
                rc = m.main(args, wall_now=datetime.datetime(2026, 11, 4, 16, 5, tzinfo=m.TAIPEI),
                            now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t), runner=runner)
            last_line = json.loads([line for line in out_buf.getvalue().splitlines() if line.startswith('{')][-1])
            self.assertEqual(rc, 0)
            self.assertEqual(last_line['status'], 'NO_NEW_FILES')
            self.assertEqual(last_line['feed_number'], 'supplement')
            # Last tick at 17:10 (3900s from 16:05) reuses last snapshot (no remote read at deadline).
            self.assertEqual(reads, list(range(0, 3900, 300)))
            self.assertFalse(list((root / 'supp-runs').glob('*.STOPPED.json')))

    def test_jp82_supplement_partial_at_1710_and_pdf_capacity_skip_ships_early(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            methods = self._make_methods(root)
            snap1 = self._snapshot(numbers=True, research=False)
            prev = self._build_pack1(root, methods, snap1)
            # Case A: partial new file, no brief -> waits to 17:10 and sends with send_reason=cutoff.
            snap_partial = self._snapshot(numbers=True, research=False, extra={'ep69/late.json': {'code': '9991'}})
            clock = [0]
            def runner_a(command, **kwargs):
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    Path(command[command.index('--out') + 1]).write_text(json.dumps(snap_partial))
                    return subprocess.CompletedProcess(command, 0, b'ok', b'')
                return subprocess.run(command, **kwargs)
            args_a = ['--bridge-exec', str(root / 'unused'), '--root', str(root / 'supp-a'),
                      '--method-root', str(methods), '--episode', 'ep69', '--air-date', '2026-11-04',
                      '--slot', 'wed', '--supplement', '--previous-manifest', str(prev)]
            with contextlib.redirect_stdout(io.StringIO()):
                rc = m.main(args_a, wall_now=datetime.datetime(2026, 11, 4, 16, 5, tzinfo=m.TAIPEI),
                            now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t), runner=runner_a)
            run_a = next(p for p in (root / 'supp-a').iterdir() if p.is_dir())
            ptr_a = json.loads((run_a / 'ready.json').read_text())
            self.assertEqual((rc, ptr_a['status'], ptr_a['send_reason']), (0, 'READY_PARTIAL', 'cutoff'))
            # Case B: JP-79 capacity-skipped PDF arrives with brief at 16:15 -> ships immediately (doesn't wait for 17:10).
            snap_pdf = self._snapshot(numbers=True, research=True, gaps=['ep69/editorial-intake-sources/research/big.pdf:capacity'])
            clock_b = [0]
            reads_b = []
            def runner_b(command, **kwargs):
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    reads_b.append(clock_b[0])
                    chosen = snap_pdf if clock_b[0] >= 600 else snap1
                    Path(command[command.index('--out') + 1]).write_text(json.dumps(chosen))
                    return subprocess.CompletedProcess(command, 0, b'ok', b'')
                return subprocess.run(command, **kwargs)
            args_b = ['--bridge-exec', str(root / 'unused'), '--root', str(root / 'supp-b'),
                      '--method-root', str(methods), '--episode', 'ep69', '--air-date', '2026-11-04',
                      '--slot', 'wed', '--supplement', '--previous-manifest', str(prev)]
            with contextlib.redirect_stdout(io.StringIO()):
                rc_b = m.main(args_b, wall_now=datetime.datetime(2026, 11, 4, 16, 5, tzinfo=m.TAIPEI),
                              now=lambda: clock_b[0], sleep=lambda t: clock_b.__setitem__(0, clock_b[0] + t), runner=runner_b)
            run_b = next(p for p in (root / 'supp-b').iterdir() if p.is_dir())
            ptr_b = json.loads((run_b / 'ready.json').read_text())
            self.assertEqual((rc_b, reads_b, ptr_b['send_reason'], ptr_b['core_ready']), (0, [0, 300, 600], 'research', True))

    def test_jp82_supplement_stop_marker_uses_supplement_key(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            methods = self._make_methods(root)
            snap1 = self._snapshot(numbers=True, research=False)
            prev = self._build_pack1(root, methods, snap1)
            clock = [0]
            reads = []
            def runner(command, **kwargs):
                reads.append(clock[0])
                return subprocess.CompletedProcess(command, 2, b'', b'collector error')
            args = ['--bridge-exec', str(root / 'unused'), '--root', str(root / 'supp-stop'),
                    '--method-root', str(methods), '--episode', 'ep69', '--air-date', '2026-11-04',
                    '--slot', 'wed', '--supplement', '--previous-manifest', str(prev)]
            with contextlib.redirect_stdout(io.StringIO()):
                rc = m.main(args, wall_now=datetime.datetime(2026, 11, 4, 16, 5, tzinfo=m.TAIPEI),
                            now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t), runner=runner)
            self.assertEqual(rc, 3)
            self.assertEqual(reads, list(range(0, 3900, 300)))
            stopped = json.loads((root / 'supp-stop/2026-11-04-wed-supplement.STOPPED.json').read_text())
            self.assertEqual(stopped['episode'], 'ep69')
            self.assertIn('17:10 Taipei cutoff', stopped['reason'])
            # PINNED_EPISODE_CHANGED still stops immediately without retrying.
            pin_calls = []
            def pin_runner(command, **kwargs):
                pin_calls.append(1)
                return subprocess.CompletedProcess(command, 1, b'', b'ValueError: PINNED_EPISODE_CHANGED\n')
            args_pin = ['--bridge-exec', str(root / 'unused'), '--root', str(root / 'supp-pin-stop'),
                        '--method-root', str(methods), '--episode', 'ep69', '--air-date', '2026-11-04',
                        '--slot', 'wed', '--supplement', '--previous-manifest', str(prev)]
            with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(SystemExit, 'READINESS_ERROR_STOP'):
                m.main(args_pin, wall_now=datetime.datetime(2026, 11, 4, 16, 5, tzinfo=m.TAIPEI),
                       now=lambda: 0, sleep=self.fail, runner=pin_runner)
            self.assertEqual(len(pin_calls), 1)

    def test_jp82_fix1_non_aligned_start_160950_timeout_uses_last_snapshot(self):
        # (a) New file seen before 17:05, subsequent read times out -> ships cutoff;
        # (b) No new file, subsequent read times out -> NO_NEW_FILES exit 0, no stop marker.
        for has_new in (True, False):
            with self.subTest(has_new=has_new), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                methods = self._make_methods(root)
                snap1 = self._snapshot(numbers=True, research=False)
                snap_late = self._snapshot(numbers=True, research=False, extra={'ep69/late.json': {'code': '9991'}}) if has_new else snap1
                prev = self._build_pack1(root, methods, snap1)
                clock = [0]
                reads = []
                def runner(command, **kwargs):
                    if command[1].endswith('read-drive-formal-inputs.mjs'):
                        reads.append(clock[0])
                        # Align ticks: 0 (16:09:50), 10 (16:10:00), 310 (16:15:00), ..., 3310 (17:05:00).
                        if clock[0] >= 3310:
                            clock[0] += 300
                            raise subprocess.TimeoutExpired(command, kwargs['timeout'])
                        chosen = snap_late if (has_new and clock[0] >= 3010) else snap1
                        Path(command[command.index('--out') + 1]).write_text(json.dumps(chosen))
                        return subprocess.CompletedProcess(command, 0, b'ok', b'')
                    return subprocess.run(command, **kwargs)
                args = ['--bridge-exec', str(root / 'unused'), '--root', str(root / 'supp'),
                        '--method-root', str(methods), '--episode', 'ep69', '--air-date', '2026-11-04',
                        '--slot', 'wed', '--supplement', '--previous-manifest', str(prev)]
                out_buf = io.StringIO()
                with contextlib.redirect_stdout(out_buf):
                    rc = m.main(args, wall_now=datetime.datetime(2026, 11, 4, 16, 9, 50, tzinfo=m.TAIPEI),
                                now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t), runner=runner)
                self.assertEqual(rc, 0)
                self.assertEqual(reads[0], 0)
                self.assertEqual(reads[1], 10)
                self.assertEqual(reads[-1], 3310)
                self.assertFalse(list((root / 'supp').glob('*.STOPPED.json')))
                if has_new:
                    run = next(p for p in (root / 'supp').iterdir() if p.is_dir())
                    ptr = json.loads((run / 'ready.json').read_text())
                    self.assertEqual((ptr['status'], ptr['send_reason']), ('READY_PARTIAL', 'cutoff'))
                else:
                    last_line = json.loads([line for line in out_buf.getvalue().splitlines() if line.startswith('{')][-1])
                    self.assertEqual(last_line['status'], 'NO_NEW_FILES')

    def test_jp82_fix2_supplement_started_after_deadline_stops_not_no_new_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            methods = self._make_methods(root)
            snap1 = self._snapshot(numbers=True, research=False)
            prev = self._build_pack1(root, methods, snap1)
            args = ['--bridge-exec', str(root / 'unused'), '--root', str(root / 'supp-late'),
                    '--method-root', str(methods), '--episode', 'ep69', '--air-date', '2026-11-04',
                    '--slot', 'wed', '--supplement', '--previous-manifest', str(prev)]
            out_buf = io.StringIO()
            with contextlib.redirect_stdout(out_buf):
                rc = m.main(args, wall_now=datetime.datetime(2026, 11, 4, 17, 15, tzinfo=m.TAIPEI),
                            now=lambda: 0, sleep=self.fail, runner=self.fail)
            self.assertEqual(rc, 3)
            marker = json.loads((root / 'supp-late/2026-11-04-wed-supplement.STOPPED.json').read_text())
            self.assertEqual((marker['status'], marker['episode']), ('STOPPED', 'ep69'))

    def test_jp82_fix8_stop_marker_keeps_pinned_episode_on_first_failure(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            methods = self._make_methods(root)
            args = ['--bridge-exec', str(root / 'unused'), '--root', str(root / 'pin-stop'),
                    '--method-root', str(methods), '--episode', 'ep69', '--air-date', '2026-11-04', '--slot', 'wed']
            with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(SystemExit, 'READINESS_ERROR_STOP'):
                m.main(args, wall_now=datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI),
                       now=lambda: 0, sleep=self.fail,
                       runner=lambda cmd, **kw: subprocess.CompletedProcess(cmd, 2, b'', b'err'))
            stopped = json.loads((root / 'pin-stop/2026-11-04-wed.STOPPED.json').read_text())
            self.assertEqual(stopped['episode'], 'ep69')

    def _write_formal_tree(self, formal_root, *, episode='ep69', date='2026-11-04', slot='wed',
                           brief_content=None, pin_mode='valid', extra_files=None):
        num = int(episode[2:])
        def put(rel, val):
            target = formal_root / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            raw = val if isinstance(val, bytes) else (val if isinstance(val, str) else json.dumps(val)).encode()
            target.write_bytes(raw)
            return {'path': rel, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}
        entry = {'episode': num, 'air_date': date, 'slot_type': slot, 'status': 'in_production'}
        put('episode-registry.json', {'active_episode': episode, 'episodes': {episode: entry}})
        if slot == 'wed':
            put(f'{episode}/sector-board.json', {'episode': num, 'window': {'as_of': date}})
            put(f'{episode}/market-pack.json', {'episode': num, 'as_of': date})
            put(f'{episode}/deliverables.json', {'schema_version': 1, 'episode': num, 'slot': 'wed'})
        else:
            mp = put(f'{episode}/market-pack.json', {'episode': num, 'as_of': date})
            sb = put(f'{episode}/editorial-intake-sources/sector-board.json', {'episode': num, 'window': {'as_of': date}})
            put(f'{episode}/editorial-intake.postclose-delta.json', {
                'episode': episode, 'phase': 'postclose_delta',
                'market_delta': {'after_as_of': date + 'T13:30:00+08:00'},
                'current_source_receipts': [
                    {'id': 'current_market_pack', **mp},
                    {'id': 'current_sector_board', **sb},
                ],
            })
        r_ref = put(f'{episode}/editorial-intake-sources/research/r.json', {'episode': episode, 'code': '9991'})
        if brief_content is not None:
            put(f'{episode}/cowork/brief.research.json', brief_content)
        elif pin_mode != 'absent':
            ref = dict(r_ref, role='research')
            if pin_mode == 'mismatch':
                ref['sha256'] = '0' * 64
            brief_ep = 'ep99' if pin_mode == 'bad_episode' else episode
            put(f'{episode}/cowork/brief.research.json', {
                'episode': brief_ep, 'air_date': date, 'slot_type': slot,
                'phase': 'research', 'required_inputs': [ref],
            })
        for rel, val in (extra_files or {}).items():
            put(rel, val)

    def _run_mac_local_real(self, formal_root, command, **kwargs):
        tools = Path(__file__).resolve().parent
        if command[1].endswith('read-drive-formal-inputs.mjs'):
            out = command[command.index('--out') + 1]
            episode = command[command.index('--episode') + 1]
            air_date = command[command.index('--air-date') + 1]
            slot = command[command.index('--slot') + 1]
            request = {'episode': episode, 'air_date': air_date, 'slot': slot, 'require_active': True}
            if '--without-brief' in command:
                request['without_brief'] = command[command.index('--without-brief') + 1]
            reader_url = (tools / 'read-drive-formal-inputs.mjs').as_uri()
            patch_code = (
                f"source_context = lambda mac_local: ({{'kind': 'mac-local/v1', "
                f"'host_uuid_sha256': {'a' * 64!r}, 'volume_uuid_sha256': {'b' * 64!r}, "
                f"'root': {str(formal_root)!r}}}, Path({str(formal_root)!r}))\n"
                "open_original = lambda root, path, mac_local: path.open('rb')\n"
            )
            script = f"""
import {{ spawnSync }} from 'node:child_process';
import {{ collectFormal }} from {json.dumps(reader_url)};
const patch = {json.dumps(patch_code)};
const run = (bin, args, opts) => {{
  const idx = opts.input.indexOf('\\nprint(json.dumps(mac_stage(');
  const patched = opts.input.slice(0, idx) + '\\n' + patch + opts.input.slice(idx);
  return spawnSync(bin, args, {{ ...opts, input: patched }});
}};
try {{
  const res = collectFormal({{
    macLocal: true,
    target: {json.dumps(out)},
    formalRoot: {json.dumps(str(formal_root))},
    request: {json.dumps(request)},
    run,
  }});
  console.log(JSON.stringify(res));
}} catch (error) {{
  console.error(error.message);
  process.exitCode = 1;
}}
"""
            return subprocess.run(['node', '--input-type=module', '-e', script], capture_output=True, timeout=kwargs.get('timeout', 30))
        if command[1].endswith('prepare-drive-session.mjs'):
            def opt(flag):
                return command[command.index(flag) + 1] if flag in command else None
            prep_url = (tools / 'prepare-drive-session.mjs').as_uri()
            prev = opt('--previous-manifest')
            script = f"""
import fs from 'node:fs';
import {{ buildSession }} from {json.dumps(prep_url)};
const res = buildSession({{
  snapshot: JSON.parse(fs.readFileSync({json.dumps(opt('--snapshot'))})),
  out: {json.dumps(opt('--out'))},
  dataAsOf: {json.dumps(opt('--data-as-of'))},
  macLocal: {'--mac-local' in command and 'true' or 'false'},
  methodRoot: {json.dumps(opt('--method-root'))},
  deadlineReached: {'--deadline-reached' in command and 'true' or 'false'},
  feedNumber: {int(opt('--feed-number') or 1)},
  previousManifest: {json.dumps(prev)} ? JSON.parse(fs.readFileSync({json.dumps(prev)})) : undefined,
  supplement: {'--supplement' in command and 'true' or 'false'},
  lateFirst: {'--late-first' in command and 'true' or 'false'},
  formalRoot: {json.dumps(str(formal_root))},
}});
console.log(JSON.stringify(res));
if (['NOT_READY', 'STOPPED', 'NO_NEW_FILES'].includes(res.status)) process.exitCode = 3;
"""
            return subprocess.run(['node', '--input-type=module', '-e', script], capture_output=True, timeout=kwargs.get('timeout', 30))
        return subprocess.run(command, **kwargs)

    def test_jp82_fix14_mac_local_real_brief_binding_mismatch_ships_numbers_and_supplement_stops_or_recovers(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            formal = root / 'formal'
            methods = self._make_methods(root)
            self._write_formal_tree(formal, pin_mode='mismatch')
            # Pack 1 (--mac-local): brief pin mismatch -> falls back to --without-brief and ships numbers at 15:35.
            calls = []
            def runner1(cmd, **kw):
                calls.append(cmd)
                return self._run_mac_local_real(formal, cmd, **kw)
            args1 = ['--mac-local', '--root', str(root / 'pack1'), '--method-root', str(methods),
                     '--episode', 'auto', '--air-date', '2026-11-04', '--slot', 'wed']
            with contextlib.redirect_stdout(io.StringIO()):
                rc1 = m.main(args1, wall_now=datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI),
                             now=lambda: 0, sleep=self.fail, runner=runner1)
            self.assertEqual(rc1, 0)
            self.assertTrue(any('--without-brief' in c for c in calls))
            run1 = next(p for p in (root / 'pack1').iterdir() if p.is_dir())
            ptr1 = json.loads((run1 / 'ready.json').read_text())
            self.assertEqual((ptr1['status'], ptr1['core_ready'], ptr1['numbers_ready'], ptr1['send_reason']),
                             ('READY_PARTIAL', False, True, 'numbers'))
            m1 = json.loads(Path(ptr1['manifest']).read_text())
            note1 = Path(m1['files'][-2]['local_path']).read_text()
            first_screen = note1.split('## 本集固定單元')[0]
            self.assertIn('研究重點核對不過，先不送', first_screen)
            self.assertIn('SOURCE_REFERENCE_BINDING_MISMATCH', first_screen)
            self.assertIn('ep69/editorial-intake-sources/research/r.json', first_screen)
            # Supplement stays broken until 17:10 cutoff -> retries and stops with last reason code.
            clock_s = [0]
            reads_s = []
            def runner_s(cmd, **kw):
                if cmd[1].endswith('read-drive-formal-inputs.mjs'):
                    reads_s.append(clock_s[0])
                return self._run_mac_local_real(formal, cmd, **kw)
            args_s = ['--mac-local', '--root', str(root / 'supp-fail'), '--method-root', str(methods),
                      '--episode', 'ep69', '--air-date', '2026-11-04', '--slot', 'wed',
                      '--supplement', '--previous-manifest', ptr1['manifest']]
            with contextlib.redirect_stdout(io.StringIO()):
                rc_s = m.main(args_s, wall_now=datetime.datetime(2026, 11, 4, 16, 5, tzinfo=m.TAIPEI),
                              now=lambda: clock_s[0], sleep=lambda t: clock_s.__setitem__(0, clock_s[0] + t), runner=runner_s)
            self.assertEqual(rc_s, 3)
            self.assertGreater(len(reads_s), 1)
            stopped = json.loads((root / 'supp-fail/2026-11-04-wed-supplement.STOPPED.json').read_text())
            self.assertEqual(stopped['failure_reason'],
                             'SOURCE_REFERENCE_BINDING_MISMATCH: ep69/editorial-intake-sources/research/r.json')
            # Supplement recovers when brief becomes valid on tick 2 (16:10).
            clock_r = [0]
            reads_r = []
            def runner_r(cmd, **kw):
                if cmd[1].endswith('read-drive-formal-inputs.mjs'):
                    reads_r.append(clock_r[0])
                    if len(reads_r) == 2:
                        self._write_formal_tree(formal, pin_mode='valid')
                return self._run_mac_local_real(formal, cmd, **kw)
            args_r = ['--mac-local', '--root', str(root / 'supp-ok'), '--method-root', str(methods),
                      '--episode', 'ep69', '--air-date', '2026-11-04', '--slot', 'wed',
                      '--supplement', '--previous-manifest', ptr1['manifest']]
            with contextlib.redirect_stdout(io.StringIO()):
                rc_r = m.main(args_r, wall_now=datetime.datetime(2026, 11, 4, 16, 5, tzinfo=m.TAIPEI),
                              now=lambda: clock_r[0], sleep=lambda t: clock_r.__setitem__(0, clock_r[0] + t), runner=runner_r)
            self.assertEqual(rc_r, 0)
            self.assertEqual(reads_r, [0, 300])
            run_r = next(p for p in (root / 'supp-ok').iterdir() if p.is_dir())
            ptr_r = json.loads((run_r / 'ready.json').read_text())
            self.assertEqual((ptr_r['core_ready'], ptr_r['send_reason']), (True, 'research'))
            mr = json.loads(Path(ptr_r['manifest']).read_text())
            self.assertTrue(any(r['source'] == 'ep69/cowork/brief.research.json' for r in mr['files']))

    def test_jp82_fix14_mac_local_real_corrupt_brief_json_ships_numbers(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            formal = root / 'formal'
            methods = self._make_methods(root)
            self._write_formal_tree(formal, brief_content='{"episode": "ep69",')
            args = ['--mac-local', '--root', str(root / 'pack1'), '--method-root', str(methods),
                    '--episode', 'auto', '--air-date', '2026-11-04', '--slot', 'wed']
            with contextlib.redirect_stdout(io.StringIO()):
                rc = m.main(args, wall_now=datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI),
                            now=lambda: 0, sleep=self.fail,
                            runner=lambda cmd, **kw: self._run_mac_local_real(formal, cmd, **kw))
            self.assertEqual(rc, 0)
            run1 = next(p for p in (root / 'pack1').iterdir() if p.is_dir())
            ptr1 = json.loads((run1 / 'ready.json').read_text())
            self.assertEqual((ptr1['status'], ptr1['numbers_ready'], ptr1['send_reason']),
                             ('READY_PARTIAL', True, 'numbers'))
            m1 = json.loads(Path(ptr1['manifest']).read_text())
            first_screen = Path(m1['files'][-2]['local_path']).read_text().split('## 本集固定單元')[0]
            self.assertIn('ep69/cowork/brief.research.json', first_screen)
            self.assertIn('研究重點核對不過，先不送', first_screen)
            self.assertIn('LOCAL_SOURCE_JSON_INVALID', first_screen)

    def test_jp82_fix14_mac_local_real_prepare_reject_brief_falls_back_and_supplement_uses_last_reason(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            formal = root / 'formal'
            methods = self._make_methods(root)
            self._write_formal_tree(formal, pin_mode='bad_episode')
            args1 = ['--mac-local', '--root', str(root / 'pack1'), '--method-root', str(methods),
                     '--episode', 'auto', '--air-date', '2026-11-04', '--slot', 'wed']
            with contextlib.redirect_stdout(io.StringIO()):
                rc1 = m.main(args1, wall_now=datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI),
                             now=lambda: 0, sleep=self.fail,
                             runner=lambda cmd, **kw: self._run_mac_local_real(formal, cmd, **kw))
            self.assertEqual(rc1, 0)
            run1 = next(p for p in (root / 'pack1').iterdir() if p.is_dir())
            ptr1 = json.loads((run1 / 'ready.json').read_text())
            self.assertEqual((ptr1['numbers_ready'], ptr1['send_reason']), (True, 'numbers'))
            m1 = json.loads(Path(ptr1['manifest']).read_text())
            first_screen = Path(m1['files'][-2]['local_path']).read_text().split('## 本集固定單元')[0]
            self.assertIn('RESEARCH_BRIEF_IDENTITY_OR_INPUTS_MISMATCH', first_screen)
            # Supplement: tick 1 fails with SOURCE_REFERENCE_BINDING_MISMATCH, tick 2+ fails with RESEARCH_BRIEF_IDENTITY_OR_INPUTS_MISMATCH.
            clock_s = [0]
            tick = [0]
            def runner_s(cmd, **kw):
                if cmd[1].endswith('read-drive-formal-inputs.mjs'):
                    tick[0] += 1
                    self._write_formal_tree(formal, pin_mode='mismatch' if tick[0] == 1 else 'bad_episode')
                return self._run_mac_local_real(formal, cmd, **kw)
            args_s = ['--mac-local', '--root', str(root / 'supp'), '--method-root', str(methods),
                      '--episode', 'ep69', '--air-date', '2026-11-04', '--slot', 'wed',
                      '--supplement', '--previous-manifest', ptr1['manifest']]
            with contextlib.redirect_stdout(io.StringIO()):
                rc_s = m.main(args_s, wall_now=datetime.datetime(2026, 11, 4, 16, 5, tzinfo=m.TAIPEI),
                              now=lambda: clock_s[0], sleep=lambda t: clock_s.__setitem__(0, clock_s[0] + t), runner=runner_s)
            self.assertEqual(rc_s, 3)
            stopped = json.loads((root / 'supp/2026-11-04-wed-supplement.STOPPED.json').read_text())
            self.assertEqual(stopped['failure_reason'], 'RESEARCH_BRIEF_IDENTITY_OR_INPUTS_MISMATCH')

    def test_jp82_fix14_absent_brief_late_first_feed2_and_mainline_unchanged(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            formal = root / 'formal'
            methods = self._make_methods(root)
            # (a) Absent brief + non-brief error -> NO --without-brief, STOPPED immediately.
            self._write_formal_tree(formal, pin_mode='absent')
            reg_path = formal / 'episode-registry.json'
            reg = json.loads(reg_path.read_text())
            reg['episodes']['ep69']['previous_published_episode'] = 'ep67'
            reg['episodes']['ep67'] = {'episode': 67, 'air_date': '2026-10-28', 'slot_type': 'wed', 'status': 'published'}
            reg_path.write_text(json.dumps(reg))
            (formal / 'ep67').mkdir(parents=True, exist_ok=True)
            (formal / 'ep67/transcript-authority.json').write_text(json.dumps({'episode': 'ep67', 'generation': 0}))
            calls_a = []
            def runner_a(cmd, **kw):
                calls_a.append(cmd)
                return self._run_mac_local_real(formal, cmd, **kw)
            args_a = ['--mac-local', '--root', str(root / 'absent-stop'), '--method-root', str(methods),
                      '--episode', 'auto', '--air-date', '2026-11-04', '--slot', 'wed']
            with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(SystemExit, 'READINESS_ERROR_STOP'):
                m.main(args_a, wall_now=datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI),
                       now=lambda: 0, sleep=self.fail, runner=runner_a)
            self.assertFalse(any('--without-brief' in c for c in calls_a))
            # Direct collectFormal with without_brief when brief absent must fail.
            direct = self._run_mac_local_real(formal, [
                'node', 'read-drive-formal-inputs.mjs', '--mac-local',
                '--out', str(root / 'direct-absent.json'), '--episode', 'ep69',
                '--air-date', '2026-11-04', '--slot', 'wed',
                '--without-brief', 'LOCAL_SOURCE_JSON_INVALID',
            ])
            self.assertNotEqual(direct.returncode, 0)
            self.assertIn(b'WITHOUT_BRIEF_REQUIRES_PRESENT_BRIEF', direct.stderr)
            # (b) --late-first with broken brief -> falls back to --without-brief immediately and ships with brief_withheld at cutoff.
            formal_fri = root / 'formal-fri'
            self._write_formal_tree(formal_fri, episode='ep70', date='2026-11-06', slot='fri', pin_mode='mismatch')
            calls_lf = []
            clock_lf = [0]
            def runner_lf(cmd, **kw):
                calls_lf.append(cmd)
                return self._run_mac_local_real(formal_fri, cmd, **kw)
            args_lf = ['--mac-local', '--root', str(root / 'late-first'), '--method-root', str(methods),
                       '--episode', 'auto', '--air-date', '2026-11-06', '--slot', 'fri', '--late-first']
            with contextlib.redirect_stdout(io.StringIO()):
                rc_lf = m.main(args_lf, wall_now=datetime.datetime(2026, 11, 6, 18, 40, tzinfo=m.TAIPEI),
                               now=lambda: clock_lf[0], sleep=lambda t: clock_lf.__setitem__(0, clock_lf[0] + t), runner=runner_lf)
            self.assertEqual(rc_lf, 0)
            self.assertTrue(any('--without-brief' in c for c in calls_lf))
            run_lf = next(p for p in (root / 'late-first').iterdir() if p.is_dir())
            ptr_lf = json.loads((run_lf / 'ready.json').read_text())
            self.assertIn('SOURCE_REFERENCE_BINDING_MISMATCH', ptr_lf['brief_withheld'])
            # (c) Friday --feed-number 2 with broken brief -> falls back to --without-brief and ships with brief_withheld.
            snap_f1 = self._snapshot(date='2026-11-06', slot='fri', episode='ep70', numbers=False, research=False,
                                     extra={'ep70/holdings-source.md': 'fixture'})
            prev_f1 = self._build_pack1(root / 'f1-base', methods, snap_f1, deadline=True)
            calls_f2 = []
            def runner_f2(cmd, **kw):
                calls_f2.append(cmd)
                return self._run_mac_local_real(formal_fri, cmd, **kw)
            args_f2 = ['--mac-local', '--root', str(root / 'feed2'), '--method-root', str(methods),
                       '--episode', 'ep70', '--air-date', '2026-11-06', '--slot', 'fri',
                       '--feed-number', '2', '--previous-manifest', str(prev_f1)]
            with contextlib.redirect_stdout(io.StringIO()):
                rc_f2 = m.main(args_f2, wall_now=datetime.datetime(2026, 11, 6, 18, 40, tzinfo=m.TAIPEI),
                               now=lambda: 0, sleep=self.fail, runner=runner_f2)
            self.assertEqual(rc_f2, 0)
            self.assertTrue(any('--without-brief' in c for c in calls_f2))
            run_f2 = next(p for p in (root / 'feed2').iterdir() if p.is_dir())
            ptr_f2 = json.loads((run_f2 / 'ready.json').read_text())
            self.assertIn('SOURCE_REFERENCE_BINDING_MISMATCH', ptr_f2['brief_withheld'])
            self.assertEqual(ptr_f2['feed_number'], 2)
            # (d) mainline_only refuses without_brief.
            reader_spec = importlib.util.spec_from_file_location('fr_test', Path(__file__).parent / 'lib/drive-session/formal-reader.py')
            fr = importlib.util.module_from_spec(reader_spec); reader_spec.loader.exec_module(fr)
            from unittest.mock import patch
            with patch.object(fr, 'source_context', return_value=({'kind': 'mac-local/v1'}, formal_fri)), \
                    patch.object(fr, 'open_original', side_effect=lambda r, p, m_: p.open('rb')):
                with self.assertRaisesRegex(ValueError, 'WITHOUT_BRIEF_NOT_ALLOWED_FOR_MAINLINE'):
                    fr.collect({'air_date': '2026-11-06', 'slot': 'fri', 'without_brief': 'LOCAL_SOURCE_JSON_INVALID'},
                               mac_local=True, mainline_only=True)

    def test_jp82_r2_without_brief_retryable_second_read_waits_and_ships_wed_and_fri(self):
        for episode, date, slot in (('ep69', '2026-11-04', 'wed'), ('ep70', '2026-11-06', 'fri')):
            with self.subTest(slot=slot), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                formal = root / 'formal'
                methods = self._make_methods(root)
                self._write_formal_tree(formal, episode=episode, date=date, slot=slot, pin_mode='mismatch')
                clock = [0]
                nb_calls = [0]
                def runner(cmd, **kw):
                    if cmd[1].endswith('read-drive-formal-inputs.mjs') and '--without-brief' in cmd:
                        nb_calls[0] += 1
                        if nb_calls[0] == 1:
                            out = Path(cmd[cmd.index('--out') + 1])
                            diag = out.with_name(out.stem + '-batch-1.json')
                            trans = out.with_name(out.stem + '-batch-1-transport.json')
                            reason = f'SOURCE_CHANGED_DURING_READ: {episode}/market-pack.json'
                            receipt = {'source_route': 'mac-local/v1', 'closedObserved': True, 'exitCode': 1,
                                       'models': 0, 'external_mutations': 0}
                            diag.write_text(json.dumps({'reason': reason, 'episode': episode}))
                            trans.write_text(json.dumps(receipt))
                            out.with_name(out.stem + '-error.json').write_text(json.dumps({
                                **receipt, 'stage': 'batch-1', 'reason': reason, 'episode': episode,
                                'air_date': date, 'slot': slot, 'temporary': False,
                                'isolated_output': str(diag), 'isolated_transport': str(trans),
                            }))
                            return subprocess.CompletedProcess(cmd, 1, b'', b'FORMAL_READER_FAILED')
                    return self._run_mac_local_real(formal, cmd, **kw)
                args = ['--mac-local', '--root', str(root / 'pack1'), '--method-root', str(methods),
                        '--episode', 'auto', '--air-date', date, '--slot', slot]
                with contextlib.redirect_stdout(io.StringIO()):
                    rc = m.main(args, wall_now=datetime.datetime.fromisoformat(date + 'T15:35:00').replace(tzinfo=m.TAIPEI),
                                now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t), runner=runner)
                self.assertEqual(rc, 0)
                self.assertEqual(nb_calls[0], 2)
                self.assertEqual(clock[0], 300)
                run = next(p for p in (root / 'pack1').iterdir() if p.is_dir())
                ptr = json.loads((run / 'ready.json').read_text())
                self.assertEqual((ptr['numbers_ready'], ptr['send_reason']), (True, 'numbers'))
                self.assertIn('SOURCE_REFERENCE_BINDING_MISMATCH', ptr['brief_withheld'])
        # Non-retryable second failure keeps second reason in failure_reason AND first in brief_reason.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            formal = root / 'formal'
            methods = self._make_methods(root)
            self._write_formal_tree(formal, pin_mode='mismatch')
            def runner_fail2(cmd, **kw):
                if cmd[1].endswith('read-drive-formal-inputs.mjs') and '--without-brief' in cmd:
                    out = Path(cmd[cmd.index('--out') + 1])
                    diag = out.with_name(out.stem + '-plan.json')
                    trans = out.with_name(out.stem + '-plan-transport.json')
                    reason = 'SOURCE_REQUIRED_MISSING: ep69/other.json'
                    receipt = {'source_route': 'mac-local/v1', 'closedObserved': True, 'exitCode': 1,
                               'models': 0, 'external_mutations': 0}
                    diag.write_text(json.dumps({'reason': reason, 'episode': 'ep69'}))
                    trans.write_text(json.dumps(receipt))
                    out.with_name(out.stem + '-error.json').write_text(json.dumps({
                        **receipt, 'stage': 'plan', 'reason': reason, 'episode': 'ep69',
                        'air_date': '2026-11-04', 'slot': 'wed', 'temporary': False,
                        'isolated_output': str(diag), 'isolated_transport': str(trans),
                    }))
                    return subprocess.CompletedProcess(cmd, 1, b'', b'FORMAL_READER_FAILED')
                return self._run_mac_local_real(formal, cmd, **kw)
            args = ['--mac-local', '--root', str(root / 'fail2'), '--method-root', str(methods),
                    '--episode', 'auto', '--air-date', '2026-11-04', '--slot', 'wed']
            with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(SystemExit, 'READINESS_ERROR_STOP'):
                m.main(args, wall_now=datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI),
                       now=lambda: 0, sleep=self.fail, runner=runner_fail2)
            stopped = json.loads((root / 'fail2/2026-11-04-wed.STOPPED.json').read_text())
            self.assertEqual(stopped['failure_reason'], 'SOURCE_REQUIRED_MISSING: ep69/other.json')
            self.assertIn('SOURCE_REFERENCE_BINDING_MISMATCH', stopped['brief_reason'])

    def test_jp82_r2_supplement_fallback_when_remaining_le_300s_measured_at_failure_time(self):
        # Case 1: slow read starts at 16:22 (480s left), finishes at 16:25:10 (290s left) -> falls back immediately and ships new file.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            formal = root / 'formal'
            methods = self._make_methods(root)
            self._write_formal_tree(formal, episode='ep70', date='2026-11-06', slot='fri', pin_mode='mismatch')
            snap1 = self._snapshot(date='2026-11-06', slot='fri', episode='ep70', numbers=False, research=False,
                                   extra={'ep70/holdings-source.md': 'fixture'})
            prev = self._build_pack1(root / 'p1', methods, snap1, deadline=True)
            clock = [0]
            def runner_slow(cmd, **kw):
                if cmd[1].endswith('read-drive-formal-inputs.mjs') and '--without-brief' not in cmd:
                    clock[0] = 190  # 16:22:00 + 190s = 16:25:10 -> 290s remaining (<= 300)
                return self._run_mac_local_real(formal, cmd, **kw)
            args = ['--mac-local', '--root', str(root / 'supp-ok'), '--method-root', str(methods),
                    '--episode', 'ep70', '--air-date', '2026-11-06', '--slot', 'fri',
                    '--supplement', '--previous-manifest', str(prev)]
            with contextlib.redirect_stdout(io.StringIO()):
                rc = m.main(args, wall_now=datetime.datetime(2026, 11, 6, 16, 22, tzinfo=m.TAIPEI),
                            now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t), runner=runner_slow)
            self.assertEqual(rc, 0)
            run = next(p for p in (root / 'supp-ok').iterdir() if p.is_dir())
            ptr = json.loads((run / 'ready.json').read_text())
            self.assertEqual((ptr['send_reason'], ptr['numbers_ready']), ('cutoff', True))
            self.assertIn('SOURCE_REFERENCE_BINDING_MISMATCH', ptr['brief_withheld'])
        # Case 2: no new files when falling back at <=300s -> MUST STOP with brief reason, NEVER NO_NEW_FILES.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            formal = root / 'formal'
            methods = self._make_methods(root)
            self._write_formal_tree(formal, episode='ep69', date='2026-11-04', slot='wed', pin_mode='mismatch')
            # First pack ships without brief (already has the numbers files).
            args1 = ['--mac-local', '--root', str(root / 'p1'), '--method-root', str(methods),
                     '--episode', 'auto', '--air-date', '2026-11-04', '--slot', 'wed']
            with contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(m.main(args1, wall_now=datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI),
                                        now=lambda: 0, sleep=self.fail,
                                        runner=lambda cmd, **kw: self._run_mac_local_real(formal, cmd, **kw)), 0)
            p1_manifest = json.loads((next(p for p in (root / 'p1').iterdir() if p.is_dir()) / 'ready.json').read_text())['manifest']
            clock_b = [0]
            args_s = ['--mac-local', '--root', str(root / 'supp-none'), '--method-root', str(methods),
                      '--episode', 'ep69', '--air-date', '2026-11-04', '--slot', 'wed',
                      '--supplement', '--previous-manifest', p1_manifest]
            out_buf = io.StringIO()
            with contextlib.redirect_stdout(out_buf):
                rc_s = m.main(args_s, wall_now=datetime.datetime(2026, 11, 4, 17, 5, tzinfo=m.TAIPEI),
                              now=lambda: clock_b[0], sleep=lambda t: clock_b.__setitem__(0, clock_b[0] + t),
                              runner=lambda cmd, **kw: self._run_mac_local_real(formal, cmd, **kw))
            self.assertEqual(rc_s, 3)
            self.assertNotIn('NO_NEW_FILES', out_buf.getvalue())
            stopped = json.loads((root / 'supp-none/2026-11-04-wed-supplement.STOPPED.json').read_text())
            self.assertIn('SOURCE_REFERENCE_BINDING_MISMATCH', stopped['failure_reason'])

    def test_jp82_fix5_without_brief_missing_brief_codes_retry_and_stop_at_cutoff(self):
        cases = [
            ('ep69', '2026-11-04', 'wed', 'mac', 'WITHOUT_BRIEF_REQUIRES_PRESENT_BRIEF'),
            ('ep70', '2026-11-06', 'fri', 'mac', 'SOURCE_SKIPPED_BRIEF_MISSING: ep70/cowork/brief.research.json'),
            ('ep69', '2026-11-04', 'wed', 'bridge', 'WITHOUT_BRIEF_REQUIRES_PRESENT_BRIEF'),
            ('ep70', '2026-11-06', 'fri', 'bridge', 'SOURCE_SKIPPED_BRIEF_MISSING: ep70/cowork/brief.research.json'),
        ]
        def write_error(out, *, route, reason, episode, date, slot):
            diag = out.with_name(out.stem + '-batch-1.json')
            trans = out.with_name(out.stem + '-batch-1-transport.json')
            if route == 'mac':
                receipt = {'source_route': 'mac-local/v1', 'closedObserved': True, 'exitCode': 1,
                           'models': 0, 'external_mutations': 0}
                diag.write_text(json.dumps({'reason': reason, 'episode': episode}))
                trans.write_text(json.dumps(receipt))
                out.with_name(out.stem + '-error.json').write_text(json.dumps({
                    **receipt, 'stage': 'batch-1', 'reason': reason, 'episode': episode,
                    'air_date': date, 'slot': slot, 'temporary': False, 'brief_present': True,
                    'isolated_output': str(diag), 'isolated_transport': str(trans),
                }))
            else:
                diag.write_text('Traceback (most recent call last):\nValueError: ' + reason + '\n')
                trans.write_text(json.dumps({'closedObserved': True, 'exitCode': 1}))
                out.with_name(out.stem + '-error.json').write_text(json.dumps({
                    'stage': 'batch-1', 'closedObserved': True, 'exitCode': 1,
                    'reason': reason, 'brief_present': True,
                    'isolated_output': str(diag), 'isolated_transport': str(trans),
                }))
        for episode, date, slot, route, vanished_code in cases:
            with self.subTest(slot=slot, route=route, code=vanished_code, mode='recover'), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); formal = root / 'formal'; methods = self._make_methods(root)
                self._write_formal_tree(formal, episode=episode, date=date, slot=slot, pin_mode='mismatch')
                clock = [0]; nb_calls = [0]
                def runner(cmd, **kw):
                    if cmd[1].endswith('read-drive-formal-inputs.mjs') and '--without-brief' in cmd:
                        nb_calls[0] += 1
                        if nb_calls[0] == 1:
                            write_error(Path(cmd[cmd.index('--out') + 1]), route=route, reason=vanished_code,
                                        episode=episode, date=date, slot=slot)
                            return subprocess.CompletedProcess(cmd, 1, b'', b'FORMAL_READER_FAILED')
                    elif cmd[1].endswith('read-drive-formal-inputs.mjs') and route == 'bridge':
                        write_error(Path(cmd[cmd.index('--out') + 1]), route=route,
                                    reason=f'SOURCE_REFERENCE_BINDING_MISMATCH: {episode}/r.json',
                                    episode=episode, date=date, slot=slot)
                        return subprocess.CompletedProcess(cmd, 1, b'', b'FORMAL_READER_FAILED')
                    if route == 'bridge' and cmd[1].endswith('read-drive-formal-inputs.mjs'):
                        extra_fri = None
                        if slot == 'fri':
                            mp_raw = json.dumps({'episode': int(episode[2:]), 'as_of': date}).encode()
                            sb_raw = json.dumps({'episode': int(episode[2:]), 'window': {'as_of': date}}).encode()
                            extra_fri = {
                                f'{episode}/market-pack.json': mp_raw,
                                f'{episode}/editorial-intake-sources/sector-board.json': sb_raw,
                                f'{episode}/editorial-intake.postclose-delta.json': {
                                    'episode': episode, 'phase': 'postclose_delta',
                                    'market_delta': {'after_as_of': date + 'T13:30:00+08:00'},
                                    'current_source_receipts': [
                                        {'id': 'current_market_pack', 'path': f'{episode}/market-pack.json', 'sha256': hashlib.sha256(mp_raw).hexdigest()},
                                        {'id': 'current_sector_board', 'path': f'{episode}/editorial-intake-sources/sector-board.json', 'sha256': hashlib.sha256(sb_raw).hexdigest()},
                                    ],
                                },
                            }
                        snap = self._snapshot(date=date, slot=slot, episode=episode, numbers=True, research=False, extra=extra_fri)
                        Path(cmd[cmd.index('--out') + 1]).write_text(json.dumps(snap))
                        return subprocess.CompletedProcess(cmd, 0, b'ok', b'')
                    return self._run_mac_local_real(formal, cmd, **kw)
                route_args = ['--mac-local'] if route == 'mac' else ['--bridge-exec', str(root / 'unused')]
                args = [*route_args, '--root', str(root / 'runs'), '--method-root', str(methods),
                        '--episode', 'auto', '--air-date', date, '--slot', slot]
                with contextlib.redirect_stdout(io.StringIO()):
                    rc = m.main(args, wall_now=datetime.datetime.fromisoformat(date + 'T15:35:00').replace(tzinfo=m.TAIPEI),
                                now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t), runner=runner)
                self.assertEqual(rc, 0)
                self.assertEqual(nb_calls[0], 2)
                self.assertEqual(clock[0], 300)
            with self.subTest(slot=slot, route=route, code=vanished_code, mode='cutoff'), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp); formal = root / 'formal'; methods = self._make_methods(root)
                self._write_formal_tree(formal, episode=episode, date=date, slot=slot, pin_mode='mismatch')
                clock = [0]
                def runner_stop(cmd, **kw):
                    if cmd[1].endswith('read-drive-formal-inputs.mjs') and '--without-brief' in cmd:
                        write_error(Path(cmd[cmd.index('--out') + 1]), route=route, reason=vanished_code,
                                    episode=episode, date=date, slot=slot)
                        return subprocess.CompletedProcess(cmd, 1, b'', b'FORMAL_READER_FAILED')
                    elif cmd[1].endswith('read-drive-formal-inputs.mjs') and route == 'bridge':
                        write_error(Path(cmd[cmd.index('--out') + 1]), route=route,
                                    reason=f'SOURCE_REFERENCE_BINDING_MISMATCH: {episode}/r.json',
                                    episode=episode, date=date, slot=slot)
                        return subprocess.CompletedProcess(cmd, 1, b'', b'FORMAL_READER_FAILED')
                    return self._run_mac_local_real(formal, cmd, **kw)
                route_args = ['--mac-local'] if route == 'mac' else ['--bridge-exec', str(root / 'unused')]
                args = [*route_args, '--root', str(root / 'stop'), '--method-root', str(methods),
                        '--episode', 'auto', '--air-date', date, '--slot', slot]
                with contextlib.redirect_stdout(io.StringIO()):
                    rc = m.main(args, wall_now=datetime.datetime.fromisoformat(date + 'T15:35:00').replace(tzinfo=m.TAIPEI),
                                now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t), runner=runner_stop)
                self.assertEqual(rc, 3)
                marker_name = f'{date}-{slot}' + ('-1' if slot == 'fri' else '') + '.STOPPED.json'
                stopped = json.loads((root / 'stop' / marker_name).read_text())
                self.assertEqual(stopped['failure_reason'], vanished_code)
                self.assertIn('SOURCE_REFERENCE_BINDING_MISMATCH', stopped['brief_reason'])


class SnapshotKeepLastTest(unittest.TestCase):
    """Offline tests for keep-last snapshot pruning using fake ep9999 and code 9999."""

    def _make_methods(self, root):
        methods = root / 'methods'
        if not methods.exists():
            methods.mkdir(parents=True)
            shutil.copytree(Path(__file__).resolve().parents[2] / 'podcast/method', methods / 'method')
            for name in [
                'editorial-method.md',
                'voice-profile-奎叔.md',
                'voice-lexicon-奎叔.md',
                'audience-and-tone.md',
                'pre-write-transcript-review.md',
            ]:
                (methods / name).write_text('method fixture\n')
        return methods

    def _snapshot(self, *, date='2026-11-04', slot='wed', episode='ep9999', tick=1,
                  with_holdings=True, with_numbers=False, with_brief=False,
                  brief_bad_episode=False, extra=None, gaps=None, at_utc=None,
                  entry_override=None):
        num = int(episode[2:])
        entry = {'episode': num, 'air_date': date, 'slot_type': slot, 'status': 'in_production'}
        if entry_override:
            entry.update(entry_override)
        episodes = {episode: entry}
        if slot == 'fri':
            prior = f'ep{num - 2}'
            episodes[prior] = {'episode': num - 2, 'air_date': '2026-10-30', 'slot_type': 'fri', 'status': 'published'}
        values = {'episode-registry.json': {'active_episode': episode, 'episodes': episodes}}
        if with_holdings:
            values[f'{episode}/holdings-source.md'] = f'fake holdings fixture code=9999 tick={tick}\n'
        if with_numbers and slot == 'wed':
            values[f'{episode}/sector-board.json'] = {'episode': num, 'window': {'as_of': date}}
            values[f'{episode}/market-pack.json'] = {'episode': num, 'as_of': date}
            values[f'{episode}/deliverables.json'] = {'schema_version': 1, 'episode': num, 'slot': 'wed'}
        if with_brief:
            raw = json.dumps({'episode': episode, 'code': '9999', 'tick': tick}).encode()
            values[f'{episode}/editorial-intake-sources/research/r.json'] = raw
            refs = [{
                'role': 'research',
                'path': f'{episode}/editorial-intake-sources/research/r.json',
                'bytes': len(raw),
                'sha256': hashlib.sha256(raw).hexdigest(),
            }]
            values[f'{episode}/cowork/brief.research.json'] = {
                'episode': 'ep9998' if brief_bad_episode else episode,
                'air_date': date,
                'slot_type': slot,
                'phase': 'research',
                'required_inputs': refs,
            }
        if extra:
            values.update(extra)
        rows = []
        for rel, val in values.items():
            raw = val if isinstance(val, bytes) else (val if isinstance(val, str) else json.dumps(val)).encode()
            rows.append({
                'path': rel,
                'bytes': len(raw),
                'sha256': hashlib.sha256(raw).hexdigest(),
                'base64': base64.b64encode(raw).decode(),
            })
        return {
            'at_utc': at_utc or f'{date}T16:{(tick - 1) * 5 % 60:02d}:00+08:00',
            'episode': episode,
            'active_episode': episode,
            'registry_entry': entry,
            'identity': {'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605'},
            'files': rows,
            'gaps': list(gaps or []),
        }

    def _read_history(self, run_dir):
        hist = run_dir / 'snapshot-history.jsonl'
        if not hist.exists():
            return []
        return [json.loads(line) for line in hist.read_text(encoding='utf-8').splitlines() if line.strip()]

    def _write_mac_error(self, out_path, *, reason, episode='ep9999', date='2026-11-04',
                         slot='wed', stage='batch-1', closed=True, temporary=False, brief_present=False):
        diag = out_path.with_name(out_path.stem + f'-{stage}.json')
        trans = out_path.with_name(out_path.stem + f'-{stage}-transport.json')
        receipt = {
            'source_route': 'mac-local/v1',
            'closedObserved': closed,
            'exitCode': 1,
            'models': 0,
            'external_mutations': 0,
        }
        diag.write_text(json.dumps({'reason': reason, 'episode': episode}))
        trans.write_text(json.dumps(receipt))
        payload = {
            **receipt,
            'stage': stage,
            'reason': reason,
            'episode': episode,
            'air_date': date,
            'slot': slot,
            'temporary': temporary,
            'isolated_output': str(diag),
            'isolated_transport': str(trans),
        }
        if brief_present:
            payload['brief_present'] = True
        out_path.with_name(out_path.stem + '-error.json').write_text(json.dumps(payload))

    def _write_formal_tree(self, formal_root, *, episode='ep9999', date='2026-11-04', slot='wed',
                           pin_mode='valid', tick=1):
        num = int(episode[2:])
        def put(rel, val):
            target = formal_root / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            raw = val if isinstance(val, bytes) else (val if isinstance(val, str) else json.dumps(val)).encode()
            target.write_bytes(raw)
            return {'path': rel, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}
        entry = {'episode': num, 'air_date': date, 'slot_type': slot, 'status': 'in_production'}
        put('episode-registry.json', {'active_episode': episode, 'episodes': {episode: entry}})
        put(f'{episode}/sector-board.json', {'episode': num, 'window': {'as_of': date}})
        put(f'{episode}/market-pack.json', {'episode': num, 'as_of': date})
        put(f'{episode}/deliverables.json', {'schema_version': 1, 'episode': num, 'slot': slot})
        r_ref = put(f'{episode}/editorial-intake-sources/research/r.json', {'episode': episode, 'code': '9999', 'tick': tick})
        if pin_mode != 'absent':
            ref = dict(r_ref, role='research')
            if pin_mode == 'mismatch':
                ref['sha256'] = '0' * 64
            put(f'{episode}/cowork/brief.research.json', {
                'episode': 'ep9998' if pin_mode == 'bad_episode' else episode,
                'air_date': date,
                'slot_type': slot,
                'phase': 'research',
                'required_inputs': [ref],
            })

    def _run_mac_local_real(self, formal_root, command, **kwargs):
        tools = Path(__file__).resolve().parent
        if command[1].endswith('read-drive-formal-inputs.mjs'):
            out = command[command.index('--out') + 1]
            request = {
                'episode': command[command.index('--episode') + 1],
                'air_date': command[command.index('--air-date') + 1],
                'slot': command[command.index('--slot') + 1],
                'require_active': True,
            }
            if '--without-brief' in command:
                request['without_brief'] = command[command.index('--without-brief') + 1]
            reader_url = (tools / 'read-drive-formal-inputs.mjs').as_uri()
            patch_code = (
                f"source_context = lambda mac_local: ({{'kind': 'mac-local/v1', "
                f"'host_uuid_sha256': {'a' * 64!r}, 'volume_uuid_sha256': {'b' * 64!r}, "
                f"'root': {str(formal_root)!r}}}, Path({str(formal_root)!r}))\n"
                "open_original = lambda root, path, mac_local: path.open('rb')\n"
            )
            script = f"""
import {{ spawnSync }} from 'node:child_process';
import {{ collectFormal }} from {json.dumps(reader_url)};
const patch = {json.dumps(patch_code)};
const run = (bin, args, opts) => {{
  const idx = opts.input.indexOf('\\nprint(json.dumps(mac_stage(');
  const patched = opts.input.slice(0, idx) + '\\n' + patch + opts.input.slice(idx);
  return spawnSync(bin, args, {{ ...opts, input: patched }});
}};
try {{
  const res = collectFormal({{
    macLocal: true,
    target: {json.dumps(out)},
    formalRoot: {json.dumps(str(formal_root))},
    request: {json.dumps(request)},
    run,
  }});
  console.log(JSON.stringify(res));
}} catch (error) {{
  console.error(error.message);
  process.exitCode = 1;
}}
"""
            return subprocess.run(['node', '--input-type=module', '-e', script], capture_output=True, timeout=kwargs.get('timeout', 30))
        if command[1].endswith('prepare-drive-session.mjs'):
            opt = lambda f: command[command.index(f) + 1] if f in command else None
            prep_url = (tools / 'prepare-drive-session.mjs').as_uri()
            prev = opt('--previous-manifest')
            script = f"""
import fs from 'node:fs';
import {{ buildSession }} from {json.dumps(prep_url)};
const res = buildSession({{
  snapshot: JSON.parse(fs.readFileSync({json.dumps(opt('--snapshot'))})),
  out: {json.dumps(opt('--out'))},
  dataAsOf: {json.dumps(opt('--data-as-of'))},
  macLocal: {'true' if '--mac-local' in command else 'false'},
  methodRoot: {json.dumps(opt('--method-root'))},
  deadlineReached: {'true' if '--deadline-reached' in command else 'false'},
  feedNumber: {int(opt('--feed-number') or 1)},
  previousManifest: {json.dumps(prev)} ? JSON.parse(fs.readFileSync({json.dumps(prev)})) : undefined,
  supplement: {'true' if '--supplement' in command else 'false'},
  lateFirst: {'true' if '--late-first' in command else 'false'},
  formalRoot: {json.dumps(str(formal_root))},
}});
console.log(JSON.stringify(res));
if (['NOT_READY', 'STOPPED', 'NO_NEW_FILES'].includes(res.status)) process.exitCode = 3;
"""
            return subprocess.run(['node', '--input-type=module', '-e', script], capture_output=True, timeout=kwargs.get('timeout', 30))
        return subprocess.run(command, **kwargs)

    def test_six_successful_collects_keep_only_last_and_log_five_without_reread(self):
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            methods = self._make_methods(root)
            clock = [0]
            written_meta = {}
            open_counts = {}
            orig_os_open = m.os.open

            def tracked_os_open(path_arg, flags, *args, **kwargs):
                name = path_arg.name if isinstance(path_arg, Path) else str(path_arg)
                if name.endswith('-snapshot.json'):
                    open_counts[name] = open_counts.get(name, 0) + 1
                return orig_os_open(path_arg, flags, *args, **kwargs)

            def runner(command, **kwargs):
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    idx = len(written_meta) + 1
                    snap_path = Path(command[command.index('--out') + 1])
                    raw = json.dumps(self._snapshot(date='2026-11-04', slot='wed', tick=idx)).encode()
                    snap_path.write_bytes(raw)
                    # Sidecar files must remain untouched.
                    snap_path.with_name(snap_path.stem + '-transport.json').write_text('{"closedObserved":true}\n')
                    snap_path.with_name(snap_path.stem + '-error.json').write_text('{"note":"keep"}\n')
                    written_meta[snap_path.name] = (len(raw), hashlib.sha256(raw).hexdigest())
                    return subprocess.CompletedProcess(command, 0, b'ok', b'')
                return subprocess.run(command, **kwargs)

            args = [
                '--bridge-exec', str(root / 'unused-bridge'),
                '--root', str(root / 'runs'),
                '--method-root', str(methods),
                '--episode', 'auto',
                '--air-date', '2026-11-04',
                '--slot', 'wed',
                '--feed-status-root', str(root / 'status'),
            ]
            with patch.object(m.os, 'open', side_effect=tracked_os_open), contextlib.redirect_stdout(io.StringIO()):
                rc = m.main(
                    args,
                    wall_now=datetime.datetime(2026, 11, 4, 16, 0, tzinfo=m.TAIPEI),
                    now=lambda: clock[0],
                    sleep=lambda t: clock.__setitem__(0, clock[0] + t),
                    runner=runner,
                )
            self.assertEqual(rc, 0)
            run_dir = next(p for p in (root / 'runs').iterdir() if p.is_dir())
            remaining = sorted(p.name for p in run_dir.glob('*-snapshot.json'))
            self.assertEqual(remaining, ['06-snapshot.json'])
            history = self._read_history(run_dir)
            intents = [h for h in history if h['action'] == 'snapshot_delete_intent']
            deleted = [h for h in history if h['action'] == 'snapshot_deleted']
            self.assertEqual(len(intents), 5)
            self.assertEqual(len(deleted), 5)
            for idx, (intent, entry) in enumerate(zip(intents, deleted), 1):
                fname = f'{idx:02d}-snapshot.json'
                exp_bytes, exp_sha = written_meta[fname]
                self.assertEqual(intent['file'], fname)
                self.assertEqual(entry['file'], fname)
                self.assertEqual(entry['bytes'], exp_bytes)
                self.assertEqual(entry['sha256'], exp_sha)
                self.assertTrue(entry['time_taipei'].endswith('+08:00'))
                self.assertEqual(entry['replaced_by'], f'{idx + 1:02d}-snapshot.json')
                self.assertLess(history.index(intent), history.index(entry))
            # Deleted snapshots were only opened once (no re-read for SHA during unlink).
            for idx in range(1, 6):
                self.assertEqual(open_counts.get(f'{idx:02d}-snapshot.json', 0), 1)
            # Sidecars, packets, logs, readiness.json, and feed-status.json remain intact.
            for idx in range(1, 7):
                self.assertTrue((run_dir / f'{idx:02d}-snapshot-transport.json').is_file())
                self.assertTrue((run_dir / f'{idx:02d}-snapshot-error.json').is_file())
                self.assertTrue((run_dir / f'{idx:02d}-packet/readiness.json').is_file())
                self.assertTrue((run_dir / f'{idx:02d}-0.log').is_file())
                self.assertTrue((run_dir / f'{idx:02d}-1.log').is_file())
            status_rows = json.loads((root / 'status/inbox/feed-status.json').read_text())['attempts']
            prep_done = [r['result'] for r in status_rows if r['phase'] == 'prepare' and r['result'] != 'STARTED']
            self.assertEqual(prep_done[:6], ['NOT_READY'] * 6)
            self.assertEqual(prep_done[6], 'READY_PARTIAL')

    def test_fifth_succeeds_sixth_collect_fails_ships_fifth_unchanged(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            methods = self._make_methods(root)
            clock = [0]
            written = {}

            def runner(command, **kwargs):
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    idx = len(written) + 1
                    snap_path = Path(command[command.index('--out') + 1])
                    if idx == 6:
                        written['06-fail'] = b''
                        snap_path.with_name(snap_path.stem + '-error.json').write_text(json.dumps({
                            'stage': 'batch-1',
                            'closedObserved': True,
                            'exitCode': 1,
                            'transient_source_drift': 'SOURCE_ABSENT_ANCHOR_CHANGED: ep9999/cowork/brief.research.json',
                        }))
                        return subprocess.CompletedProcess(command, 1, b'', b'FORMAL_READER_FAILED')
                    raw = json.dumps(self._snapshot(date='2026-11-04', slot='wed', tick=idx)).encode()
                    snap_path.write_bytes(raw)
                    written[snap_path.name] = raw
                    return subprocess.CompletedProcess(command, 0, b'ok', b'')
                return subprocess.run(command, **kwargs)

            args = [
                '--bridge-exec', str(root / 'unused-bridge'),
                '--root', str(root / 'runs'),
                '--method-root', str(methods),
                '--episode', 'auto',
                '--air-date', '2026-11-04',
                '--slot', 'wed',
            ]
            with contextlib.redirect_stdout(io.StringIO()):
                rc = m.main(
                    args,
                    wall_now=datetime.datetime(2026, 11, 4, 16, 0, tzinfo=m.TAIPEI),
                    now=lambda: clock[0],
                    sleep=lambda t: clock.__setitem__(0, clock[0] + t),
                    runner=runner,
                )
            self.assertEqual(rc, 0)
            run_dir = next(p for p in (root / 'runs').iterdir() if p.is_dir())
            self.assertEqual(sorted(p.name for p in run_dir.glob('*-snapshot.json')), ['05-snapshot.json'])
            ready = json.loads((run_dir / 'ready.json').read_text())
            self.assertEqual(Path(ready['formal_snapshot']).name, '05-snapshot.json')
            self.assertEqual(
                hashlib.sha256(written['05-snapshot.json']).hexdigest(),
                ready['formal_snapshot_sha256'],
            )
            deleted = [h for h in self._read_history(run_dir) if h['action'] == 'snapshot_deleted']
            self.assertEqual([h['file'] for h in deleted], [f'{i:02d}-snapshot.json' for i in range(1, 5)])

    def test_source_drift_resets_last_snapshot_keeps_old_and_never_ships_it(self):
        # Subcase A: drift with no recovery -> STOPPED, old snapshot retained and never shipped.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            formal = root / 'formal'
            methods = self._make_methods(root)
            self._write_formal_tree(formal, pin_mode='absent', tick=1)
            for rel in ('ep9999/sector-board.json', 'ep9999/market-pack.json', 'ep9999/deliverables.json'):
                (formal / rel).unlink()
            clock = [0]
            calls = [0]

            def runner_a(command, **kwargs):
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    calls[0] += 1
                    snap_path = Path(command[command.index('--out') + 1])
                    if calls[0] == 1:
                        return self._run_mac_local_real(formal, command, **kwargs)
                    self._write_mac_error(
                        snap_path,
                        reason='SOURCE_CHANGED_DURING_READ: ep9999/editorial-intake-sources/research/r.json',
                        date='2026-11-04',
                        slot='wed',
                    )
                    return subprocess.CompletedProcess(command, 1, b'', b'FORMAL_READER_FAILED')
                return self._run_mac_local_real(formal, command, **kwargs)

            args = [
                '--mac-local',
                '--root', str(root / 'runs-a'),
                '--method-root', str(methods),
                '--episode', 'auto',
                '--air-date', '2026-11-04',
                '--slot', 'wed',
            ]
            with contextlib.redirect_stdout(io.StringIO()):
                rc = m.main(
                    args,
                    wall_now=datetime.datetime(2026, 11, 4, 16, 20, tzinfo=m.TAIPEI),
                    now=lambda: clock[0],
                    sleep=lambda t: clock.__setitem__(0, clock[0] + t),
                    runner=runner_a,
                )
            self.assertEqual(rc, 3)
            run_a = next(p for p in (root / 'runs-a').iterdir() if p.is_dir())
            self.assertFalse((run_a / 'ready.json').exists())
            self.assertFalse(list(run_a.rglob('upload-manifest.json')))
            # Retained for post-mortem inspection.
            self.assertEqual(sorted(p.name for p in run_a.glob('*-snapshot.json')), ['01-snapshot.json'])
            self.assertEqual(self._read_history(run_a), [])

        # Subcase B: recovery on attempt 3 deletes old 01-snapshot.json and ships 03-snapshot.json.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            formal = root / 'formal'
            methods = self._make_methods(root)
            self._write_formal_tree(formal, pin_mode='absent', tick=1)
            for rel in ('ep9999/sector-board.json', 'ep9999/market-pack.json', 'ep9999/deliverables.json'):
                (formal / rel).unlink()
            clock = [0]
            calls = [0]
            snap3_raw = None

            def runner_b(command, **kwargs):
                nonlocal snap3_raw
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    calls[0] += 1
                    snap_path = Path(command[command.index('--out') + 1])
                    if calls[0] == 2:
                        self._write_mac_error(
                            snap_path,
                            reason='LOCAL_SOURCE_IO_EAGAIN',
                            date='2026-11-04',
                            slot='wed',
                            stage='plan',
                            temporary=True,
                        )
                        return subprocess.CompletedProcess(command, 1, b'', b'FORMAL_READER_FAILED')
                    if calls[0] == 3:
                        self._write_formal_tree(formal, pin_mode='valid', tick=3)
                    res = self._run_mac_local_real(formal, command, **kwargs)
                    if calls[0] == 3:
                        snap3_raw = snap_path.read_bytes()
                    return res
                return self._run_mac_local_real(formal, command, **kwargs)

            args = [
                '--mac-local',
                '--root', str(root / 'runs-b'),
                '--method-root', str(methods),
                '--episode', 'auto',
                '--air-date', '2026-11-04',
                '--slot', 'wed',
            ]
            with contextlib.redirect_stdout(io.StringIO()):
                rc = m.main(
                    args,
                    wall_now=datetime.datetime(2026, 11, 4, 16, 15, tzinfo=m.TAIPEI),
                    now=lambda: clock[0],
                    sleep=lambda t: clock.__setitem__(0, clock[0] + t),
                    runner=runner_b,
                )
            self.assertEqual(rc, 0)
            run_b = next(p for p in (root / 'runs-b').iterdir() if p.is_dir())
            self.assertEqual(sorted(p.name for p in run_b.glob('*-snapshot.json')), ['03-snapshot.json'])
            ready = json.loads((run_b / 'ready.json').read_text())
            self.assertEqual(Path(ready['formal_snapshot']).name, '03-snapshot.json')
            self.assertEqual(ready['formal_snapshot_sha256'], hashlib.sha256(snap3_raw).hexdigest())
            deleted = [h for h in self._read_history(run_b) if h['action'] == 'snapshot_deleted']
            self.assertEqual(len(deleted), 1)
            self.assertEqual(deleted[0]['file'], '01-snapshot.json')
            self.assertEqual(deleted[0]['replaced_by'], '03-snapshot.json')

    def test_nobrief_fallback_keeps_active_nobrief_snapshot_and_prunes_older(self):
        # Part A: normal 01-snapshot.json fails brief validation -> 01-nobrief-snapshot.json replaces it.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            formal = root / 'formal'
            methods = self._make_methods(root)
            self._write_formal_tree(formal, pin_mode='bad_episode')
            args = [
                '--mac-local',
                '--root', str(root / 'runs-a'),
                '--method-root', str(methods),
                '--episode', 'auto',
                '--air-date', '2026-11-04',
                '--slot', 'wed',
            ]
            with contextlib.redirect_stdout(io.StringIO()):
                rc = m.main(
                    args,
                    wall_now=datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI),
                    now=lambda: 0,
                    sleep=self.fail,
                    runner=lambda cmd, **kw: self._run_mac_local_real(formal, cmd, **kw),
                )
            self.assertEqual(rc, 0)
            run_a = next(p for p in (root / 'runs-a').iterdir() if p.is_dir())
            self.assertEqual(sorted(p.name for p in run_a.glob('*-snapshot.json')), ['01-nobrief-snapshot.json'])
            ready_a = json.loads((run_a / 'ready.json').read_text())
            self.assertEqual(Path(ready_a['formal_snapshot']).name, '01-nobrief-snapshot.json')
            deleted_a = [h for h in self._read_history(run_a) if h['action'] == 'snapshot_deleted']
            self.assertEqual([h['file'] for h in deleted_a], ['01-snapshot.json'])
            self.assertEqual(deleted_a[0]['replaced_by'], '01-nobrief-snapshot.json')

        # Part B: multi-tick nobrief waiting keeps latest -nobrief-snapshot.json and deletes earlier one.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            formal = root / 'formal'
            methods = self._make_methods(root)
            self._write_formal_tree(formal, pin_mode='mismatch', tick=1)
            for rel in ('ep9999/sector-board.json', 'ep9999/market-pack.json', 'ep9999/deliverables.json'):
                (formal / rel).unlink()
            clock = [0]
            calls = [0]

            def runner_b(command, **kwargs):
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    snap_path = Path(command[command.index('--out') + 1])
                    if '--without-brief' in command:
                        calls[0] += 1
                        if calls[0] >= 2:
                            self._write_formal_tree(formal, pin_mode='mismatch', tick=calls[0])
                        return self._run_mac_local_real(formal, command, **kwargs)
                    self._write_mac_error(
                        snap_path,
                        reason='SOURCE_REFERENCE_BINDING_MISMATCH: ep9999/r.json',
                        date='2026-11-04',
                        slot='wed',
                        brief_present=True,
                    )
                    return subprocess.CompletedProcess(command, 1, b'', b'FORMAL_READER_FAILED')
                return self._run_mac_local_real(formal, command, **kwargs)

            args = [
                '--mac-local',
                '--root', str(root / 'runs-b'),
                '--method-root', str(methods),
                '--episode', 'auto',
                '--air-date', '2026-11-04',
                '--slot', 'wed',
            ]
            with contextlib.redirect_stdout(io.StringIO()):
                rc = m.main(
                    args,
                    wall_now=datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI),
                    now=lambda: clock[0],
                    sleep=lambda t: clock.__setitem__(0, clock[0] + t),
                    runner=runner_b,
                )
            self.assertEqual(rc, 0)
            run_b = next(p for p in (root / 'runs-b').iterdir() if p.is_dir())
            self.assertEqual(sorted(p.name for p in run_b.glob('*-snapshot.json')), ['02-nobrief-snapshot.json'])
            ready_b = json.loads((run_b / 'ready.json').read_text())
            self.assertEqual(Path(ready_b['formal_snapshot']).name, '02-nobrief-snapshot.json')
            deleted_b = [h for h in self._read_history(run_b) if h['action'] == 'snapshot_deleted']
            self.assertEqual([h['file'] for h in deleted_b], ['01-nobrief-snapshot.json'])
            self.assertEqual(deleted_b[0]['replaced_by'], '02-nobrief-snapshot.json')

    def test_permission_error_on_unlink_logs_failure_and_finishes_normally(self):
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            methods = self._make_methods(root)
            clock = [0]
            tick = [0]

            def runner(command, **kwargs):
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    tick[0] += 1
                    snap_path = Path(command[command.index('--out') + 1])
                    snap = self._snapshot(date='2026-11-04', slot='wed', tick=tick[0], with_numbers=(tick[0] >= 2))
                    snap_path.write_text(json.dumps(snap))
                    return subprocess.CompletedProcess(command, 0, b'ok', b'')
                return subprocess.run(command, **kwargs)

            args = [
                '--bridge-exec', str(root / 'unused-bridge'),
                '--root', str(root / 'runs'),
                '--method-root', str(methods),
                '--episode', 'auto',
                '--air-date', '2026-11-04',
                '--slot', 'wed',
            ]
            with patch.object(m.os, 'unlink', side_effect=PermissionError(13, 'Permission denied')), \
                    contextlib.redirect_stdout(io.StringIO()):
                rc = m.main(
                    args,
                    wall_now=datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI),
                    now=lambda: clock[0],
                    sleep=lambda t: clock.__setitem__(0, clock[0] + t),
                    runner=runner,
                )
            self.assertEqual(rc, 0)
            run_dir = next(p for p in (root / 'runs').iterdir() if p.is_dir())
            ready = json.loads((run_dir / 'ready.json').read_text())
            self.assertEqual(Path(ready['formal_snapshot']).name, '02-snapshot.json')
            history = self._read_history(run_dir)
            self.assertEqual([h['action'] for h in history], ['snapshot_delete_intent', 'snapshot_delete_failed'])
            failed = history[1]
            self.assertEqual(failed['file'], '01-snapshot.json')
            self.assertIn('PermissionError', failed['error'])
            self.assertTrue(failed['sha256'])
            self.assertGreater(failed['bytes'], 0)
            self.assertTrue(failed['time_taipei'].endswith('+08:00'))

    def test_rerun_after_simulated_mid_delete_crash_succeeds_without_touching_old_run(self):
        from unittest.mock import patch

        class SimulatedKill(BaseException):
            pass

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            methods = self._make_methods(root)
            runs = root / 'runs'
            clock1 = [0]
            tick1 = [0]

            def runner1(command, **kwargs):
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    tick1[0] += 1
                    snap_path = Path(command[command.index('--out') + 1])
                    snap = self._snapshot(date='2026-11-04', slot='wed', tick=tick1[0], with_numbers=False)
                    snap_path.write_text(json.dumps(snap))
                    return subprocess.CompletedProcess(command, 0, b'ok', b'')
                return subprocess.run(command, **kwargs)

            args = [
                '--bridge-exec', str(root / 'unused-bridge'),
                '--root', str(runs),
                '--method-root', str(methods),
                '--episode', 'auto',
                '--air-date', '2026-11-04',
                '--slot', 'wed',
                '--feed-status-root', str(root / 'status'),
            ]
            # Simulate a hard kill right during unlink on attempt 2.
            with patch.object(m.os, 'unlink', side_effect=SimulatedKill('killed')), \
                    contextlib.redirect_stdout(io.StringIO()), \
                    self.assertRaises(SimulatedKill):
                m.main(
                    args,
                    wall_now=datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI),
                    now=lambda: clock1[0],
                    sleep=lambda t: clock1.__setitem__(0, clock1[0] + t),
                    runner=runner1,
                )
            crashed_runs = [p for p in runs.iterdir() if p.is_dir()]
            self.assertEqual(len(crashed_runs), 1)
            crashed = crashed_runs[0]
            # 02-snapshot.json survived; 01-snapshot.json was atomically quarantined before SimulatedKill.
            self.assertEqual(sorted(p.name for p in crashed.glob('*-snapshot.json')), ['02-snapshot.json'])
            q_files = list((crashed / m.QUARANTINE_DIR).glob('*-01-snapshot.json'))
            self.assertEqual(len(q_files), 1)
            before_crashed = {p.name: p.read_bytes() for p in crashed.iterdir() if p.is_file()}
            before_q = {p.name: p.read_bytes() for p in q_files}

            # Re-run on the same root/status with 2 valid collects so deletion actually executes.
            clock2 = [0]
            tick2 = [0]

            def runner2(command, **kwargs):
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    tick2[0] += 1
                    snap_path = Path(command[command.index('--out') + 1])
                    snap = self._snapshot(
                        date='2026-11-04', slot='wed', tick=tick2[0],
                        with_numbers=(tick2[0] >= 2),
                    )
                    snap_path.write_text(json.dumps(snap))
                    return subprocess.CompletedProcess(command, 0, b'ok', b'')
                return subprocess.run(command, **kwargs)

            with contextlib.redirect_stdout(io.StringIO()):
                rc = m.main(
                    args,
                    wall_now=datetime.datetime(2026, 11, 4, 15, 45, tzinfo=m.TAIPEI),
                    now=lambda: clock2[0],
                    sleep=lambda t: clock2.__setitem__(0, clock2[0] + t),
                    runner=runner2,
                )
            self.assertEqual(rc, 0)
            # Crashed run files (and quarantined file) remain completely untouched.
            self.assertEqual(
                {p.name: p.read_bytes() for p in crashed.iterdir() if p.is_file()},
                before_crashed,
            )
            self.assertEqual(
                {p.name: p.read_bytes() for p in (crashed / m.QUARANTINE_DIR).iterdir() if p.is_file()},
                before_q,
            )
            new_runs = [p for p in runs.iterdir() if p.is_dir() and p != crashed]
            self.assertEqual(len(new_runs), 1)
            new_run = new_runs[0]
            self.assertTrue((new_run / 'ready.json').is_file())
            self.assertEqual(sorted(p.name for p in new_run.glob('*-snapshot.json')), ['02-snapshot.json'])
            new_hist = self._read_history(new_run)
            self.assertEqual([h['action'] for h in new_hist], ['snapshot_delete_intent', 'snapshot_deleted'])
            self.assertEqual(new_hist[1]['file'], '01-snapshot.json')

    def test_ready_pin_matches_and_prepare_resume_finds_surviving_snapshot(self):
        cycle_spec = importlib.util.spec_from_file_location('drive_cycle_resume', Path(__file__).with_name('drive-cycle.py'))
        cycle = importlib.util.module_from_spec(cycle_spec)
        cycle_spec.loader.exec_module(cycle)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            methods = self._make_methods(root)
            clock = [0]
            tick = [0]

            def runner(command, **kwargs):
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    tick[0] += 1
                    snap_path = Path(command[command.index('--out') + 1])
                    snap = self._snapshot(
                        date='2026-11-04', slot='wed', tick=tick[0],
                        with_numbers=(tick[0] >= 2), with_brief=(tick[0] >= 2),
                        at_utc='2026-11-04T15:36:00+08:00',
                    )
                    snap_path.write_text(json.dumps(snap))
                    return subprocess.CompletedProcess(command, 0, b'ok', b'')
                return subprocess.run(command, **kwargs)

            args = [
                '--bridge-exec', str(root / 'unused-bridge'),
                '--root', str(root / 'runs'),
                '--method-root', str(methods),
                '--episode', 'auto',
                '--air-date', '2026-11-04',
                '--slot', 'wed',
            ]
            with contextlib.redirect_stdout(io.StringIO()):
                rc = m.main(
                    args,
                    wall_now=datetime.datetime(2026, 11, 4, 15, 36, tzinfo=m.TAIPEI),
                    now=lambda: clock[0],
                    sleep=lambda t: clock.__setitem__(0, clock[0] + t),
                    runner=runner,
                )
            self.assertEqual(rc, 0)
            run_dir = next(p for p in (root / 'runs').iterdir() if p.is_dir())
            ready = json.loads((run_dir / 'ready.json').read_text())
            surviving = Path(ready['formal_snapshot'])
            self.assertTrue(surviving.is_file())
            self.assertEqual(sorted(p.name for p in run_dir.glob('*-snapshot.json')), [surviving.name])
            snap_bytes = surviving.read_bytes()
            self.assertEqual(hashlib.sha256(snap_bytes).hexdigest(), ready['formal_snapshot_sha256'])
            # Verify drive-cycle.pinned_snapshot and resume_prepare both consume the surviving snapshot.
            self.assertEqual(
                cycle.pinned_snapshot({'path': str(surviving), 'sha256': ready['formal_snapshot_sha256']}),
                snap_bytes,
            )
            state_root = root / 'resume-state'
            resume_runs = root / 'resume-runs'
            old_run = resume_runs / 'old-stop'
            old_run.mkdir(parents=True)
            state_root.mkdir(parents=True)
            stop_log = old_run / '01-snapshot-plan.json'
            stop_log.write_text('ValueError: SOURCE_REQUIRED_MISSING: ep9999/cowork/brief.research.json\n')
            stop_witness = old_run / '01-snapshot-error.json'
            stop_witness.write_text(json.dumps({
                'stage': 'plan', 'closedObserved': True, 'exitCode': 1, 'isolated_output': str(stop_log),
            }))
            state_file = state_root / '2026-11-04-wed.json'
            original_state = json.dumps({
                'status': 'STOPPED', 'stage': 'prepare', 'date': '2026-11-04', 'slot': 'wed',
                'reason': 'READINESS_ERROR_STOP_SEE_LOG',
                'preparation': {
                    'status': 'STOPPED', 'reason': 'READINESS_ERROR_STOP_SEE_LOG',
                    'pointer': {
                        'status': 'STOPPED', 'reason': 'READINESS_ERROR_STOP_SEE_LOG',
                        'air_date': '2026-11-04', 'slot': 'wed', 'feed_number': 1,
                        'episode': 'ep9999', 'models': 0, 'external_mutations': 0, 'run': str(old_run),
                    },
                },
            }).encode()
            state_file.write_bytes(original_state)
            snap_obj = json.loads(snap_bytes)
            brief_row = next(r for r in snap_obj['files'] if r['path'] == 'ep9999/cowork/brief.research.json')
            brief_obj = json.loads(base64.b64decode(brief_row['base64']))
            checker_file = root / 'checker.json'
            checker_file.write_text(json.dumps({
                'schema': 'drive-prepare-check/v1',
                'episode': 'ep9999',
                'air_date': '2026-11-04',
                'brief_sha256': brief_row['sha256'],
                'snapshot_sha256': ready['formal_snapshot_sha256'],
                'exit_code': 0,
                'stdout': f'COWORK_BRIEF_PASS ep9999 phase=research inputs={len(brief_obj["required_inputs"])} path=ep9999/cowork/brief.research.json',
                'checked_at': '2026-11-04T15:37:00+08:00',
            }))
            authority_file = root / 'authority.txt'
            authority_file.write_text('fixture authority\n')
            accounting_file = root / 'accounting.json'
            accounting_file.write_text(json.dumps({
                'schema': 'drive-prepare-accounting/v1',
                'key': '2026-11-04-wed',
                'original_state_sha256': hashlib.sha256(original_state).hexdigest(),
                'source_id': 'fixture-source',
                'owner': 'fixture-owner',
                'authority': {'path': str(authority_file), 'sha256': hashlib.sha256(authority_file.read_bytes()).hexdigest()},
                'used': {'service_starts': 0, 'prepare_resumes': 0, 'models': 0, 'external_mutations': 0},
                'limits': {'service_starts': 1, 'prepare_resumes': 1, 'models': 1, 'external_mutations': 500},
                'reserve': {'service_starts': 0, 'prepare_resumes': 1, 'models': 1, 'external_mutations': 500},
            }))
            def bind(path):
                return {'path': str(path), 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}
            request_file = root / 'request.json'
            request_file.write_text(json.dumps({
                'schema': 'drive-prepare-resume/v1',
                'key': '2026-11-04-wed',
                'episode': 'ep9999',
                'reason': 'fixture resume after pruning',
                'original_state_sha256': hashlib.sha256(original_state).hexdigest(),
                'runtime_sha256': hashlib.sha256(Path(cycle.__file__).read_bytes()).hexdigest(),
                'stop_witness': bind(stop_witness),
                'stop_log': bind(stop_log),
                'snapshot': bind(surviving),
                'brief_sha256': brief_row['sha256'],
                'checker': bind(checker_file),
                'accounting': bind(accounting_file),
            }))
            req_sha = hashlib.sha256(request_file.read_bytes()).hexdigest()
            def fake_upload(rec):
                return {
                    'status': 'DONE', 'episode': rec['episode'],
                    'model_attempts': [{'status': 'DONE'}], 'external_mutations': 1,
                }
            from unittest.mock import patch
            fake_plan = {
                'status': 'PLANNED_EXISTING_IDS_ONLY',
                'external_mutations': 0,
                'methods': [],
                'method_gaps': [],
            }
            with patch.object(cycle, 'check_methods', return_value=fake_plan):
                res = cycle.resume_prepare(
                    datetime.datetime(2026, 11, 4, 15, 45, tzinfo=m.TAIPEI),
                    state_root, resume_runs, '2026-11-04-wed', request_file, req_sha, fake_upload,
                )
            self.assertEqual(res['status'], 'DONE', res)
            self.assertEqual(res['preparation']['formal_snapshot'], str(surviving))
            self.assertEqual(res['preparation']['formal_snapshot_sha256'], ready['formal_snapshot_sha256'])

    def test_shipped_files_identical_to_base_52843a3e_raw_bytes(self):
        base_commit = '52843a3e'
        tools_dir = Path(__file__).resolve().parent
        repo_root = tools_dir.parents[1]
        base_src = subprocess.run(
            ['git', '-C', str(repo_root), 'show', f'{base_commit}:podcast/tools/wait-drive-session.py'],
            capture_output=True,
        )
        if base_src.returncode != 0:
            self.fail(f'Unable to load base {base_commit}: {base_src.stderr.decode(errors="replace").strip()}')
        base_tmp = Path(tempfile.mkdtemp(prefix='wait-base-'))
        try:
            base_copy = base_tmp / 'wait-drive-session.py'
            base_copy.write_bytes(base_src.stdout)
            (base_tmp / 'lib').symlink_to(tools_dir / 'lib')
            (base_tmp / 'prepare-drive-session.mjs').symlink_to(tools_dir / 'prepare-drive-session.mjs')
            (base_tmp / 'read-drive-formal-inputs.mjs').symlink_to(tools_dir / 'read-drive-formal-inputs.mjs')
            base_spec = importlib.util.spec_from_file_location('wait_drive_base_52843a3e', base_copy)
            base_mod = importlib.util.module_from_spec(base_spec)
            base_spec.loader.exec_module(base_mod)

            def execute(mod):
                with tempfile.TemporaryDirectory() as tmp:
                    root = Path(tmp)
                    methods = self._make_methods(root)
                    clock = [0]
                    tick = [0]

                    def runner(command, **kwargs):
                        if command[1].endswith('read-drive-formal-inputs.mjs'):
                            tick[0] += 1
                            snap_path = Path(command[command.index('--out') + 1])
                            snap_path.write_text(json.dumps(self._snapshot(date='2026-11-04', slot='wed', tick=tick[0])))
                            return subprocess.CompletedProcess(command, 0, b'ok', b'')
                        if command[1].endswith('prepare-drive-session.mjs'):
                            # Node 24 CLI entry guard compares process.argv[1] against realpath; pass realpath directly.
                            command = [command[0], str(tools_dir / 'prepare-drive-session.mjs'), *command[2:]]
                        return subprocess.run(command, **kwargs)

                    args = [
                        '--bridge-exec', str(root / 'unused-bridge'),
                        '--root', str(root / 'runs'),
                        '--method-root', str(methods),
                        '--episode', 'auto',
                        '--air-date', '2026-11-04',
                        '--slot', 'wed',
                        '--feed-status-root', str(root / 'status'),
                    ]
                    with contextlib.redirect_stdout(io.StringIO()):
                        rc = mod.main(
                            args,
                            wall_now=datetime.datetime(2026, 11, 4, 16, 0, tzinfo=mod.TAIPEI),
                            now=lambda: clock[0],
                            sleep=lambda t: clock.__setitem__(0, clock[0] + t),
                            runner=runner,
                        )
                    self.assertEqual(rc, 0)
                    run_dir = next(p for p in (root / 'runs').iterdir() if p.is_dir())
                    ready = json.loads((run_dir / 'ready.json').read_text())
                    manifest = json.loads(Path(ready['manifest']).read_text())
                    payloads = {}
                    for row in [*manifest['files'], *manifest.get('method_candidates', [])]:
                        payloads[row['file_name']] = Path(row['local_path']).read_bytes()
                    if manifest.get('card_materials'):
                        cm_path = Path(manifest['card_materials']['local_path'])
                        cm_raw = cm_path.read_bytes()
                        payloads['__card_materials_manifest__'] = cm_raw.replace(str(run_dir).encode(), b'<RUN_DIR>')
                        for cm_row in json.loads(cm_raw).get('files', []):
                            payloads['__card__:' + cm_row['source']] = Path(cm_row['local_path']).read_bytes()
                    status_rows = json.loads((root / 'status/inbox/feed-status.json').read_text())['attempts']
                    norm_status = [
                        {k: v for k, v in r.items() if k not in ('attempt_id', 'time_taipei')}
                        for r in status_rows
                    ]
                    return (
                        sorted(p.name for p in run_dir.glob('*-snapshot.json')),
                        {k: ready[k] for k in ('status', 'episode', 'feed_number', 'core_ready', 'numbers_ready',
                                               'send_reason', 'gaps', 'core_gaps', 'captured_at',
                                               'formal_snapshot_sha256')},
                        payloads,
                        norm_status,
                    )

            snaps_base, ready_base, files_base, status_base = execute(base_mod)
            snaps_new, ready_new, files_new, status_new = execute(m)
            self.assertGreaterEqual(len(files_base), 4)
            self.assertGreaterEqual(len(files_new), 4)
            self.assertEqual(len(snaps_base), 6)
            self.assertEqual(snaps_new, ['06-snapshot.json'])
            self.assertEqual(ready_new, ready_base)
            self.assertEqual(files_new, files_base)
            self.assertEqual(status_new, status_base)
        finally:
            shutil.rmtree(base_tmp, ignore_errors=True)

    def test_safety_guards_skip_symlink_dir_outside_sidecars_ready_pin_and_bad_identity(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            run_dir = root / 'run'
            outside = root / 'outside'
            run_dir.mkdir()
            outside.mkdir()
            outside_file = outside / '01-snapshot.json'
            outside_file.write_text('{"keep":true}\n')
            sym_path = run_dir / '02-snapshot.json'
            sym_path.symlink_to(outside_file)
            dir_path = run_dir / '03-snapshot.json'
            dir_path.mkdir()
            sidecar = run_dir / '04-snapshot-error.json'
            sidecar.write_text('{"keep":true}\n')
            pinned = run_dir / '05-snapshot.json'
            pinned.write_text('{"pinned":true}\n')
            (run_dir / 'ready.json').write_text(json.dumps({'formal_snapshot': str(pinned)}))
            new_snap = run_dir / '06-snapshot.json'
            new_snap.write_text('{"current":true}\n')
            _, new_meta = m._read_snapshot_once(new_snap)

            owned = {
                outside_file: {'size': 14, 'sha256': 'a' * 64},
                sym_path: {'size': 14, 'sha256': 'b' * 64},
                dir_path: {'size': 0, 'sha256': 'c' * 64},
                sidecar: {'size': 14, 'sha256': 'd' * 64},
                pinned: {'size': 16, 'sha256': 'e' * 64},
            }
            m._prune_superseded_snapshots(
                run_dir, owned, keep_paths={new_snap}, replaced_by=new_snap, replaced_by_meta=new_meta,
            )
            self.assertTrue(outside_file.is_file())
            self.assertTrue(sym_path.is_symlink())
            self.assertTrue(dir_path.is_dir())
            self.assertTrue(sidecar.is_file())
            self.assertTrue(pinned.is_file())
            self.assertTrue(new_snap.is_file())
            history = self._read_history(run_dir)
            reasons = {h['file']: h.get('reason') for h in history}
            self.assertEqual(reasons['01-snapshot.json'], 'OUTSIDE_RUN_DIR')
            self.assertEqual(reasons['02-snapshot.json'], 'SYMLINK')
            self.assertEqual(reasons['03-snapshot.json'], 'DIRECTORY')
            self.assertEqual(reasons['04-snapshot-error.json'], 'INVALID_SNAPSHOT_NAME')

        # Direct identity checks for mismatched episode, active_episode, registry_entry.episode, air_date, slot_type.
        valid_payload = self._snapshot(date='2026-11-04', slot='wed', tick=1)
        self.assertTrue(m._is_valid_snapshot_payload(valid_payload, expected_episode='ep9999', air_date='2026-11-04', slot='wed'))
        self.assertFalse(m._is_valid_snapshot_payload(valid_payload, expected_episode='ep9998', air_date='2026-11-04', slot='wed'))
        self.assertFalse(m._is_valid_snapshot_payload(valid_payload, expected_episode='ep9999', air_date='2026-11-05', slot='wed'))
        self.assertFalse(m._is_valid_snapshot_payload(valid_payload, expected_episode='ep9999', air_date='2026-11-04', slot='fri'))
        bad_active = {**valid_payload, 'active_episode': 'ep9998'}
        self.assertFalse(m._is_valid_snapshot_payload(bad_active, expected_episode='ep9999', air_date='2026-11-04', slot='wed'))
        bad_entry_ep = {**valid_payload, 'registry_entry': {**valid_payload['registry_entry'], 'episode': 9998}}
        self.assertFalse(m._is_valid_snapshot_payload(bad_entry_ep, expected_episode='ep9999', air_date='2026-11-04', slot='wed'))

        # Replaced file identity mismatch & replaced run_dir symlink must NOT unlink.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            run_dir = root / 'run'
            run_dir.mkdir()
            run_stat = os.lstat(run_dir)
            run_id = (run_stat.st_dev, run_stat.st_ino)
            replaced = run_dir / '01-snapshot.json'
            replaced.write_text('{"small":true}\n')
            _, orig_meta = m._read_snapshot_once(replaced)
            # Replace same filename with a different inode and size.
            temp_new = run_dir / '.tmp-swap'
            temp_new.write_text('{"replaced":' + '"x"' * 180 + '}\n')
            os.replace(temp_new, replaced)
            new_snap = run_dir / '02-snapshot.json'
            new_snap.write_text('{"current":true}\n')
            _, new_meta = m._read_snapshot_once(new_snap)
            owned = {replaced: orig_meta}
            m._prune_superseded_snapshots(
                run_dir, owned, keep_paths={new_snap}, replaced_by=new_snap,
                run_identity=run_id, replaced_by_meta=new_meta,
            )
            self.assertTrue(replaced.is_file())
            self.assertGreater(replaced.stat().st_size, 100)
            history = self._read_history(run_dir)
            self.assertEqual(history[-1]['action'], 'snapshot_delete_skipped')
            self.assertEqual(history[-1]['reason'], 'SNAPSHOT_IDENTITY_CHANGED')

            # Replace run_dir with a symlink to another directory -> skip without touching target.
            real_target = root / 'real_target'
            real_target.mkdir()
            victim = real_target / '01-snapshot.json'
            victim.write_text('{"victim":true}\n')
            _, victim_meta = m._read_snapshot_once(victim)
            link_run = root / 'link_run'
            link_run.symlink_to(real_target)
            stderr_buf = io.StringIO()
            with contextlib.redirect_stderr(stderr_buf):
                m._prune_superseded_snapshots(
                    link_run, {link_run / '01-snapshot.json': victim_meta},
                    keep_paths={link_run / '02-snapshot.json'},
                    replaced_by=link_run / '02-snapshot.json',
                    run_identity=run_id,
                )
            self.assertTrue(victim.is_file())
            self.assertIn('SNAPSHOT_PRUNE_SKIPPED', stderr_buf.getvalue())

        # Bad air_date/slot_type snapshot must NOT promote, delete, or run prepare.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            methods = self._make_methods(root)
            clock = [0]
            calls = [0]
            prepare_calls = [0]

            def runner(command, **kwargs):
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    calls[0] += 1
                    snap_path = Path(command[command.index('--out') + 1])
                    if calls[0] == 2:
                        snap = self._snapshot(
                            date='2026-11-04', slot='wed', tick=2,
                            entry_override={'air_date': '2026-11-05'},
                        )
                    else:
                        snap = self._snapshot(date='2026-11-04', slot='wed', tick=calls[0])
                    snap_path.write_text(json.dumps(snap))
                    return subprocess.CompletedProcess(command, 0, b'ok', b'')
                if command[1].endswith('prepare-drive-session.mjs'):
                    prepare_calls[0] += 1
                return subprocess.run(command, **kwargs)

            args = [
                '--bridge-exec', str(root / 'unused-bridge'),
                '--root', str(root / 'runs'),
                '--method-root', str(methods),
                '--episode', 'auto',
                '--air-date', '2026-11-04',
                '--slot', 'wed',
            ]
            with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(SystemExit, 'READINESS_ERROR_STOP'):
                m.main(
                    args,
                    wall_now=datetime.datetime(2026, 11, 4, 16, 15, tzinfo=m.TAIPEI),
                    now=lambda: clock[0],
                    sleep=lambda t: clock.__setitem__(0, clock[0] + t),
                    runner=runner,
                )
            self.assertEqual(prepare_calls[0], 1)
            run_dir = next(p for p in (root / 'runs').iterdir() if p.is_dir())
            # 02-snapshot.json had mismatched air_date: never promoted, so 01-snapshot.json was NOT deleted.
            self.assertEqual(sorted(p.name for p in run_dir.glob('*-snapshot.json')), ['01-snapshot.json', '02-snapshot.json'])
            self.assertEqual(self._read_history(run_dir), [])

    def test_rejects_explicit_episode_mismatch_and_nan_json_before_prepare_or_delete(self):
        # (a) Explicit --episode ep9999 with collector returning ep9998 (normal and fallback).
        for mode in ('normal', 'fallback'):
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                methods = self._make_methods(root)
                prepare_calls = [0]

                def runner(command, **kwargs):
                    if command[1].endswith('read-drive-formal-inputs.mjs'):
                        snap_path = Path(command[command.index('--out') + 1])
                        if mode == 'fallback' and '--without-brief' not in command:
                            self._write_mac_error(
                                snap_path,
                                reason='SOURCE_REFERENCE_BINDING_MISMATCH: ep9999/r.json',
                                date='2026-11-04',
                                slot='wed',
                                brief_present=True,
                            )
                            return subprocess.CompletedProcess(command, 1, b'', b'FORMAL_READER_FAILED')
                        snap = self._snapshot(date='2026-11-04', slot='wed', episode='ep9998', tick=1)
                        snap_path.write_text(json.dumps(snap))
                        return subprocess.CompletedProcess(command, 0, b'ok', b'')
                    if command[1].endswith('prepare-drive-session.mjs'):
                        prepare_calls[0] += 1
                    return subprocess.CompletedProcess(command, 0, b'{"status":"READY"}', b'')

                route = ['--mac-local'] if mode == 'fallback' else ['--bridge-exec', str(root / 'unused')]
                args = [
                    *route, '--root', str(root / 'runs'), '--method-root', str(methods),
                    '--episode', 'ep9999', '--air-date', '2026-11-04', '--slot', 'wed',
                ]
                with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(SystemExit, 'PINNED_EPISODE_CHANGED'):
                    m.main(args, wall_now=datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI),
                           now=lambda: 0, sleep=self.fail, runner=runner)
                self.assertEqual(prepare_calls[0], 0)

        # (b) Snapshot containing NaN must be rejected strictly; old snapshot stays intact.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            methods = self._make_methods(root)
            clock = [0]
            tick = [0]

            def runner(command, **kwargs):
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    tick[0] += 1
                    snap_path = Path(command[command.index('--out') + 1])
                    if tick[0] == 2:
                        bad_raw = json.dumps(self._snapshot(date='2026-11-04', slot='wed', tick=2))
                        bad_raw = bad_raw[:-1] + ', "bad_num": NaN}'
                        snap_path.write_text(bad_raw)
                    else:
                        snap_path.write_text(json.dumps(self._snapshot(date='2026-11-04', slot='wed', tick=1)))
                    return subprocess.CompletedProcess(command, 0, b'ok', b'')
                return subprocess.run(command, **kwargs)

            args = [
                '--bridge-exec', str(root / 'unused'), '--root', str(root / 'runs'),
                '--method-root', str(methods), '--episode', 'auto',
                '--air-date', '2026-11-04', '--slot', 'wed',
            ]
            with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(SystemExit, 'READINESS_ERROR_STOP'):
                m.main(args, wall_now=datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI),
                       now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t), runner=runner)
            run_dir = next(p for p in (root / 'runs').iterdir() if p.is_dir())
            self.assertEqual(sorted(p.name for p in run_dir.glob('*-snapshot.json')), ['01-snapshot.json', '02-snapshot.json'])
            self.assertEqual(self._read_history(run_dir), [])

    def test_history_unwritable_fifo_and_write_failure_skip_delete_without_blocking(self):
        from unittest.mock import patch

        # (a) History open PermissionError skips unlink and finishes rc=0 with stderr warning.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            methods = self._make_methods(root)
            clock = [0]
            tick = [0]
            orig_open = m.os.open

            def deny_history(path_arg, flags, *args, **kwargs):
                if str(path_arg) == m.SNAPSHOT_HISTORY_FILE:
                    raise PermissionError(13, 'Permission denied')
                return orig_open(path_arg, flags, *args, **kwargs)

            def runner(command, **kwargs):
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    tick[0] += 1
                    snap_path = Path(command[command.index('--out') + 1])
                    snap_path.write_text(json.dumps(self._snapshot(date='2026-11-04', slot='wed', tick=tick[0], with_numbers=(tick[0] >= 2))))
                    return subprocess.CompletedProcess(command, 0, b'ok', b'')
                return subprocess.run(command, **kwargs)

            stderr_buf = io.StringIO()
            args = [
                '--bridge-exec', str(root / 'unused'), '--root', str(root / 'runs'),
                '--method-root', str(methods), '--episode', 'auto',
                '--air-date', '2026-11-04', '--slot', 'wed',
            ]
            with patch.object(m.os, 'open', side_effect=deny_history), \
                    contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(stderr_buf):
                rc = m.main(args, wall_now=datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI),
                            now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t), runner=runner)
            self.assertEqual(rc, 0)
            run_dir = next(p for p in (root / 'runs').iterdir() if p.is_dir())
            self.assertEqual(sorted(p.name for p in run_dir.glob('*-snapshot.json')), ['01-snapshot.json', '02-snapshot.json'])
            self.assertIn('SNAPSHOT_HISTORY_UNAVAILABLE', stderr_buf.getvalue())

        # (b) FIFO at snapshot-history.jsonl must NOT block and must NOT unlink.
        with tempfile.TemporaryDirectory() as tmp:
            run_dir = Path(tmp) / 'run'
            run_dir.mkdir()
            run_stat = os.lstat(run_dir)
            run_id = (run_stat.st_dev, run_stat.st_ino)
            os.mkfifo(run_dir / m.SNAPSHOT_HISTORY_FILE)
            old_snap = run_dir / '01-snapshot.json'
            old_snap.write_text('{"old":true}\n')
            _, meta = m._read_snapshot_once(old_snap)
            new_snap = run_dir / '02-snapshot.json'
            new_snap.write_text('{"new":true}\n')
            _, new_meta = m._read_snapshot_once(new_snap)
            stderr_buf = io.StringIO()
            with contextlib.redirect_stderr(stderr_buf):
                m._prune_superseded_snapshots(run_dir, {old_snap: meta}, keep_paths={new_snap},
                                              replaced_by=new_snap, run_identity=run_id,
                                              replaced_by_meta=new_meta)
            self.assertTrue(old_snap.is_file())
            self.assertIn('SNAPSHOT_HISTORY_UNAVAILABLE', stderr_buf.getvalue())

        # (c) Cross-round ENOSPC: history_failed persists across calls so neither round deletes.
        with tempfile.TemporaryDirectory() as tmp:
            run_dir = Path(tmp) / 'run'
            run_dir.mkdir()
            run_stat = os.lstat(run_dir)
            run_id = (run_stat.st_dev, run_stat.st_ino)
            owned = {}
            for idx in (1, 2):
                p = run_dir / f'{idx:02d}-snapshot.json'
                p.write_text(f'{{"n":{idx}}}\n')
                _, owned[p] = m._read_snapshot_once(p)
            snap3 = run_dir / '03-snapshot.json'
            snap3.write_text('{"n":3}\n')
            _, meta3 = m._read_snapshot_once(snap3)
            snap4 = run_dir / '04-snapshot.json'
            snap4.write_text('{"n":4}\n')
            _, meta4 = m._read_snapshot_once(snap4)
            prune_state = {}
            stderr_buf = io.StringIO()
            with patch.object(m.os, 'write', side_effect=OSError(28, 'No space left on device')), \
                    contextlib.redirect_stderr(stderr_buf):
                m._prune_superseded_snapshots(run_dir, owned, keep_paths={snap3}, replaced_by=snap3,
                                              run_identity=run_id, prune_state=prune_state,
                                              replaced_by_meta=meta3)
                owned[snap3] = meta3
                m._prune_superseded_snapshots(run_dir, owned, keep_paths={snap4}, replaced_by=snap4,
                                              run_identity=run_id, prune_state=prune_state,
                                              replaced_by_meta=meta4)
            self.assertTrue(prune_state.get('history_failed'))
            self.assertTrue((run_dir / '01-snapshot.json').is_file())
            self.assertTrue((run_dir / '02-snapshot.json').is_file())
            self.assertTrue((run_dir / '03-snapshot.json').is_file())
            self.assertIn('SNAPSHOT_HISTORY_WRITE_FAILED', stderr_buf.getvalue())
            self.assertIn('HISTORY_FAILED_PREVIOUSLY', stderr_buf.getvalue())

    def test_round2_hardlink_toctou_replaced_by_active_ep_fifo_and_close_eio(self):
        from unittest.mock import patch

        # (1) Post-lstat TOCTOU swap: quarantine detects swapped inode and restores without unlinking it.
        with tempfile.TemporaryDirectory() as tmp:
            run_dir = Path(tmp) / 'run'
            run_dir.mkdir()
            run_stat = os.lstat(run_dir)
            run_id = (run_stat.st_dev, run_stat.st_ino)
            old_snap = run_dir / '01-snapshot.json'
            old_snap.write_text('{"old":true}\n')
            _, old_meta = m._read_snapshot_once(old_snap)
            new_snap = run_dir / '02-snapshot.json'
            new_snap.write_text('{"new":true}\n')
            _, new_meta = m._read_snapshot_once(new_snap)
            swapped_payload = b'{"swapped":' + b'"x"' * 180 + b'}\n'
            orig_rename = m.os.rename
            swapped_once = [False]

            def swap_before_rename(src, dst, *args, **kwargs):
                if not swapped_once[0] and src == '01-snapshot.json':
                    swapped_once[0] = True
                    tmp_swap = run_dir / '.swap-in'
                    tmp_swap.write_bytes(swapped_payload)
                    os.replace(tmp_swap, old_snap)
                return orig_rename(src, dst, *args, **kwargs)

            with patch.object(m.os, 'rename', side_effect=swap_before_rename):
                m._prune_superseded_snapshots(
                    run_dir, {old_snap: old_meta}, keep_paths={new_snap},
                    replaced_by=new_snap, run_identity=run_id, replaced_by_meta=new_meta,
                )
            self.assertTrue(old_snap.is_file())
            self.assertEqual(old_snap.read_bytes(), swapped_payload)
            history = self._read_history(run_dir)
            self.assertTrue(any(h.get('reason') == 'SNAPSHOT_IDENTITY_CHANGED_AFTER_QUARANTINE' for h in history))

        # (2) Hard link from snapshot-history.jsonl to new snapshot must be refused.
        with tempfile.TemporaryDirectory() as tmp:
            run_dir = Path(tmp) / 'run'
            run_dir.mkdir()
            run_stat = os.lstat(run_dir)
            run_id = (run_stat.st_dev, run_stat.st_ino)
            old_snap = run_dir / '01-snapshot.json'
            old_snap.write_text('{"old":true}\n')
            _, old_meta = m._read_snapshot_once(old_snap)
            new_snap = run_dir / '02-snapshot.json'
            new_bytes = b'{"new":true,"code":"9999"}\n'
            new_snap.write_bytes(new_bytes)
            _, new_meta = m._read_snapshot_once(new_snap)
            os.link(new_snap, run_dir / m.SNAPSHOT_HISTORY_FILE)
            stderr_buf = io.StringIO()
            with contextlib.redirect_stderr(stderr_buf):
                m._prune_superseded_snapshots(
                    run_dir, {old_snap: old_meta}, keep_paths={new_snap},
                    replaced_by=new_snap, run_identity=run_id, replaced_by_meta=new_meta,
                )
            self.assertTrue(old_snap.is_file())
            self.assertEqual(new_snap.read_bytes(), new_bytes)
            self.assertIn('HISTORY_HARDLINK_REFUSED', stderr_buf.getvalue())

        # (3) Missing or altered replaced_by skips deleting old snapshot.
        with tempfile.TemporaryDirectory() as tmp:
            run_dir = Path(tmp) / 'run'
            run_dir.mkdir()
            run_stat = os.lstat(run_dir)
            run_id = (run_stat.st_dev, run_stat.st_ino)
            old_snap = run_dir / '01-snapshot.json'
            old_snap.write_text('{"old":true}\n')
            _, old_meta = m._read_snapshot_once(old_snap)
            new_snap = run_dir / '02-snapshot.json'
            new_snap.write_text('{"new":true}\n')
            _, new_meta = m._read_snapshot_once(new_snap)
            new_snap.unlink()
            stderr_buf = io.StringIO()
            with contextlib.redirect_stderr(stderr_buf):
                m._prune_superseded_snapshots(
                    run_dir, {old_snap: old_meta}, keep_paths={new_snap},
                    replaced_by=new_snap, run_identity=run_id, replaced_by_meta=new_meta,
                )
            self.assertTrue(old_snap.is_file())
            self.assertIn('REPLACED_BY_UNVERIFIED', stderr_buf.getvalue())

        # (4) Missing active_episode is rejected on both normal and fallback paths before prepare/delete.
        valid_payload = self._snapshot(date='2026-11-04', slot='wed', tick=1)
        missing_active = {k: v for k, v in valid_payload.items() if k != 'active_episode'}
        self.assertFalse(m._is_valid_snapshot_payload(missing_active, expected_episode='ep9999', air_date='2026-11-04', slot='wed'))
        for mode in ('normal', 'fallback'):
            with self.subTest(missing_active=mode), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                methods = self._make_methods(root)
                clock = [0]
                tick = [0]
                prepare_calls = [0]

                def runner(command, **kwargs):
                    if command[1].endswith('read-drive-formal-inputs.mjs'):
                        tick[0] += 1
                        snap_path = Path(command[command.index('--out') + 1])
                        if mode == 'fallback' and '--without-brief' not in command:
                            self._write_mac_error(
                                snap_path,
                                reason='SOURCE_REFERENCE_BINDING_MISMATCH: ep9999/r.json',
                                date='2026-11-04',
                                slot='wed',
                                brief_present=True,
                            )
                            return subprocess.CompletedProcess(command, 1, b'', b'FORMAL_READER_FAILED')
                        payload = self._snapshot(date='2026-11-04', slot='wed', tick=tick[0])
                        if (mode == 'normal' and tick[0] == 2) or (mode == 'fallback'):
                            payload.pop('active_episode', None)
                        snap_path.write_text(json.dumps(payload))
                        return subprocess.CompletedProcess(command, 0, b'ok', b'')
                    if command[1].endswith('prepare-drive-session.mjs'):
                        prepare_calls[0] += 1
                    return subprocess.run(command, **kwargs)

                route = ['--mac-local'] if mode == 'fallback' else ['--bridge-exec', str(root / 'unused')]
                args = [
                    *route, '--root', str(root / 'runs'), '--method-root', str(methods),
                    '--episode', 'auto', '--air-date', '2026-11-04', '--slot', 'wed',
                ]
                with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(SystemExit, 'READINESS_ERROR_STOP'):
                    m.main(args, wall_now=datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI),
                           now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t), runner=runner)
                if mode == 'normal':
                    run_dir = next(p for p in (root / 'runs').iterdir() if p.is_dir())
                    self.assertEqual(sorted(p.name for p in run_dir.glob('*-snapshot.json')), ['01-snapshot.json', '02-snapshot.json'])
                    self.assertEqual(prepare_calls[0], 1)
                else:
                    self.assertEqual(prepare_calls[0], 0)

        # (5) FIFO with no writer at snapshot or ready.json fails non-blocking within 2 seconds.
        import signal
        with tempfile.TemporaryDirectory() as tmp:
            run_dir = Path(tmp) / 'run'
            run_dir.mkdir()
            snap_fifo = run_dir / '01-snapshot.json'
            ready_fifo = run_dir / 'ready.json'
            os.mkfifo(snap_fifo)
            os.mkfifo(ready_fifo)

            def _alarm(_sig, _frame):
                raise TimeoutError('FIFO_OPEN_BLOCKED')

            prev = signal.signal(signal.SIGALRM, _alarm)
            try:
                signal.alarm(2)
                with self.assertRaises((OSError, ValueError)):
                    m._read_snapshot_once(snap_fifo)
                dir_fd, err = m._open_run_dir_fd(run_dir)
                self.assertIsNotNone(dir_fd, err)
                try:
                    self.assertEqual(m._ready_pinned_snapshot(dir_fd), (None, False))
                finally:
                    os.close(dir_fd)
            finally:
                signal.alarm(0)
                signal.signal(signal.SIGALRM, prev)

        # (6) os.close raising EIO during prune cleanup must NOT escape or abort pruning/feed.
        with tempfile.TemporaryDirectory() as tmp:
            run_dir = Path(tmp) / 'run'
            run_dir.mkdir()
            run_stat = os.lstat(run_dir)
            run_id = (run_stat.st_dev, run_stat.st_ino)
            old_snap = run_dir / '01-snapshot.json'
            old_snap.write_text('{"old":true}\n')
            _, old_meta = m._read_snapshot_once(old_snap)
            new_snap = run_dir / '02-snapshot.json'
            new_snap.write_text('{"new":true}\n')
            _, new_meta = m._read_snapshot_once(new_snap)
            orig_close = m.os.close

            def close_with_eio(fd):
                orig_close(fd)
                raise OSError(5, 'Input/output error')

            stderr_buf = io.StringIO()
            with patch.object(m.os, 'close', side_effect=close_with_eio), \
                    contextlib.redirect_stderr(stderr_buf):
                m._prune_superseded_snapshots(
                    run_dir, {old_snap: old_meta}, keep_paths={new_snap},
                    replaced_by=new_snap, run_identity=run_id, replaced_by_meta=new_meta,
                )
            self.assertFalse(old_snap.exists())
            self.assertTrue(new_snap.is_file())
            self.assertIn('SNAPSHOT_CLEANUP_CLOSE_FAILED', stderr_buf.getvalue())


if __name__ == '__main__': unittest.main()
