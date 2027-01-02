import os
import shutil
import sys
sys.dont_write_bytecode = True
import base64, contextlib, datetime, hashlib, importlib.util, io, json, subprocess, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
os.environ.setdefault('PODCAST_PYTHON_BIN', sys.executable)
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
            return subprocess.run(['node', '--input-type=module', '-e', script], capture_output=True, env=kwargs.get('env'), timeout=kwargs.get('timeout', 30))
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
            return subprocess.run(['node', '--input-type=module', '-e', script], capture_output=True, env=kwargs.get('env'), timeout=kwargs.get('timeout', 30))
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
                self.assertEqual(kw.get('env', {}).get('PODCAST_PYTHON_BIN'), sys.executable)
                calls.append(cmd)
                return self._run_mac_local_real(formal, cmd, **kw)
            args1 = ['--mac-local', '--root', str(root / 'pack1'), '--method-root', str(methods),
                     '--episode', 'auto', '--air-date', '2026-11-04', '--slot', 'wed']
            with contextlib.redirect_stdout(io.StringIO()), patch.dict(os.environ, {
                'PODCAST_PYTHON_BIN': str(root / 'wrong-python'),
            }):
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
    """Minimal keep-last snapshot pruning tests (fake ep9999 / code 9999, offline)."""

    def _helper(self):
        return NumbersFirstSupplementTest()

    def _snap(self, *, tick=1, numbers=False, brief=False, date='2026-11-04', slot='wed'):
        extra = {'ep9999/holdings-source.md': f'fake holdings code=9999 tick={tick}\n'}
        return self._helper()._snapshot(date=date, slot=slot, episode='ep9999',
                                        numbers=numbers, research=brief, extra=extra)

    def _run_wed(self, root, runner, *, hour=16, minute=0, mac_local=False, extra_args=()):
        methods = self._helper()._make_methods(root)
        clock = [0]
        route = ['--mac-local'] if mac_local else ['--bridge-exec', str(root / 'unused')]
        args = [*route, '--root', str(root / 'runs'), '--method-root', str(methods),
                '--episode', 'auto', '--air-date', '2026-11-04', '--slot', 'wed', *extra_args]
        stderr_buf = io.StringIO()
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(stderr_buf):
            rc = m.main(args, wall_now=datetime.datetime(2026, 11, 4, hour, minute, tzinfo=m.TAIPEI),
                        now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t), runner=runner)
        run_dir = next(p for p in (root / 'runs').iterdir() if p.is_dir())
        return rc, run_dir, stderr_buf.getvalue()

    def _pruned(self, run_dir):
        log = run_dir / 'snapshot-pruned.jsonl'
        return [json.loads(line) for line in log.read_text().splitlines() if line.strip()] if log.exists() else []

    def test_six_collects_keep_only_last_and_log_five(self):
        with tempfile.TemporaryDirectory() as tmp:
            sizes = {}
            def runner(cmd, **kw):
                if cmd[1].endswith('read-drive-formal-inputs.mjs'):
                    idx = len(sizes) + 1
                    raw = json.dumps(self._snap(tick=idx)).encode()
                    out = Path(cmd[cmd.index('--out') + 1]); out.write_bytes(raw)
                    sizes[out.name] = len(raw)
                    return subprocess.CompletedProcess(cmd, 0, b'ok', b'')
                return subprocess.run(cmd, **kw)
            rc, run_dir, _ = self._run_wed(Path(tmp), runner, hour=16, minute=0)
            self.assertEqual(rc, 0)
            self.assertEqual(sorted(p.name for p in run_dir.glob('*-snapshot.json')), ['06-snapshot.json'])
            rows = self._pruned(run_dir)
            self.assertEqual(len(rows), 5)
            for idx, row in enumerate(rows, 1):
                self.assertEqual((row['file'], row['bytes'], row['kept']),
                                 (f'{idx:02d}-snapshot.json', sizes[f'{idx:02d}-snapshot.json'], f'{idx + 1:02d}-snapshot.json'))
                self.assertTrue(row['at'])

    def test_fifth_succeeds_sixth_fails_ships_fifth(self):
        with tempfile.TemporaryDirectory() as tmp:
            written = {}
            def runner(cmd, **kw):
                if cmd[1].endswith('read-drive-formal-inputs.mjs'):
                    idx = len(written) + 1
                    out = Path(cmd[cmd.index('--out') + 1])
                    if idx == 6:
                        written['06'] = b''
                        out.with_name(out.stem + '-error.json').write_text(json.dumps({
                            'stage': 'batch-1', 'closedObserved': True, 'exitCode': 1,
                            'transient_source_drift': 'SOURCE_ABSENT_ANCHOR_CHANGED: ep9999/cowork/brief.research.json',
                        }))
                        return subprocess.CompletedProcess(cmd, 1, b'', b'FORMAL_READER_FAILED')
                    raw = json.dumps(self._snap(tick=idx)).encode()
                    out.write_bytes(raw); written[out.name] = raw
                    return subprocess.CompletedProcess(cmd, 0, b'ok', b'')
                return subprocess.run(cmd, **kw)
            rc, run_dir, _ = self._run_wed(Path(tmp), runner, hour=16, minute=0)
            self.assertEqual(rc, 0)
            self.assertEqual(sorted(p.name for p in run_dir.glob('*-snapshot.json')), ['05-snapshot.json'])
            ready = json.loads((run_dir / 'ready.json').read_text())
            self.assertEqual(Path(ready['formal_snapshot']).name, '05-snapshot.json')
            self.assertEqual(hashlib.sha256(written['05-snapshot.json']).hexdigest(), ready['formal_snapshot_sha256'])

    def test_source_drift_resets_last_snapshot_and_never_ships_old(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); formal = root / 'formal'; helper = self._helper()
            helper._write_formal_tree(formal, episode='ep9999', date='2026-11-04', slot='wed', pin_mode='absent')
            for rel in ('ep9999/sector-board.json', 'ep9999/market-pack.json', 'ep9999/deliverables.json'):
                (formal / rel).unlink()
            calls = [0]
            def runner(cmd, **kw):
                if cmd[1].endswith('read-drive-formal-inputs.mjs'):
                    calls[0] += 1
                    if calls[0] == 1:
                        return helper._run_mac_local_real(formal, cmd, **kw)
                    out = Path(cmd[cmd.index('--out') + 1])
                    diag = out.with_name(out.stem + '-batch-1.json')
                    trans = out.with_name(out.stem + '-batch-1-transport.json')
                    reason = 'SOURCE_CHANGED_DURING_READ: ep9999/editorial-intake-sources/research/r.json'
                    rcpt = {'source_route': 'mac-local/v1', 'closedObserved': True, 'exitCode': 1, 'models': 0, 'external_mutations': 0}
                    diag.write_text(json.dumps({'reason': reason, 'episode': 'ep9999'}))
                    trans.write_text(json.dumps(rcpt))
                    out.with_name(out.stem + '-error.json').write_text(json.dumps({
                        **rcpt, 'stage': 'batch-1', 'reason': reason, 'episode': 'ep9999',
                        'air_date': '2026-11-04', 'slot': 'wed', 'temporary': False,
                        'isolated_output': str(diag), 'isolated_transport': str(trans),
                    }))
                    return subprocess.CompletedProcess(cmd, 1, b'', b'FORMAL_READER_FAILED')
                return helper._run_mac_local_real(formal, cmd, **kw)
            rc, run_dir, _ = self._run_wed(root, runner, hour=16, minute=20, mac_local=True)
            self.assertEqual(rc, 3)
            self.assertFalse((run_dir / 'ready.json').exists())
            self.assertFalse(list(run_dir.rglob('upload-manifest.json')))
            self.assertEqual(sorted(p.name for p in run_dir.glob('*-snapshot.json')), ['01-snapshot.json'])
            self.assertEqual(self._pruned(run_dir), [])

    def test_nobrief_keeps_active_snapshot_and_ready_sha_matches(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); formal = root / 'formal'; helper = self._helper()
            helper._write_formal_tree(formal, episode='ep9999', date='2026-11-04', slot='wed', pin_mode='bad_episode')
            rc, run_dir, _ = self._run_wed(root, lambda cmd, **kw: helper._run_mac_local_real(formal, cmd, **kw),
                                           hour=15, minute=35, mac_local=True)
            self.assertEqual(rc, 0)
            ready = json.loads((run_dir / 'ready.json').read_text())
            pinned = Path(ready['formal_snapshot'])
            self.assertEqual(pinned.name, '01-nobrief-snapshot.json')
            self.assertTrue(pinned.is_file())
            self.assertEqual(hashlib.sha256(pinned.read_bytes()).hexdigest(), ready['formal_snapshot_sha256'])
            self.assertEqual(sorted(p.name for p in run_dir.glob('*-snapshot.json')), ['01-nobrief-snapshot.json'])
            self.assertEqual([r['file'] for r in self._pruned(run_dir)], ['01-snapshot.json'])

    def test_unlink_permission_error_logs_and_finishes(self):
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as tmp:
            tick = [0]
            def runner(cmd, **kw):
                if cmd[1].endswith('read-drive-formal-inputs.mjs'):
                    tick[0] += 1
                    Path(cmd[cmd.index('--out') + 1]).write_text(json.dumps(self._snap(tick=tick[0], numbers=(tick[0] >= 2))))
                    return subprocess.CompletedProcess(cmd, 0, b'ok', b'')
                return subprocess.run(cmd, **kw)
            with patch.object(Path, 'unlink', side_effect=PermissionError(13, 'Permission denied')):
                rc, run_dir, stderr = self._run_wed(Path(tmp), runner, hour=15, minute=35)
            self.assertEqual(rc, 0)
            self.assertEqual(Path(json.loads((run_dir / 'ready.json').read_text())['formal_snapshot']).name, '02-snapshot.json')
            self.assertIn('SNAPSHOT_PRUNE_FAILED 01-snapshot.json PermissionError', stderr)

    def test_supplement_timeout_keeps_and_ships_previous_snapshot(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); helper = self._helper(); methods = helper._make_methods(root)
            snap1 = self._snap(tick=1, numbers=True)
            snap_late = self._helper()._snapshot(
                date='2026-11-04', slot='wed', episode='ep9999', numbers=True, research=False,
                extra={'ep9999/late.json': {'code': '9999'}},
            )
            prev = helper._build_pack1(root / 'p1', methods, snap1)
            clock = [0]; reads = []
            def runner(cmd, **kw):
                if cmd[1].endswith('read-drive-formal-inputs.mjs'):
                    reads.append(clock[0])
                    if len(reads) >= 3:
                        clock[0] += 300
                        raise subprocess.TimeoutExpired(cmd, kw['timeout'])
                    Path(cmd[cmd.index('--out') + 1]).write_text(json.dumps(snap1 if len(reads) == 1 else snap_late))
                    return subprocess.CompletedProcess(cmd, 0, b'ok', b'')
                return subprocess.run(cmd, **kw)
            args = ['--bridge-exec', str(root / 'unused'), '--root', str(root / 'supp'),
                    '--method-root', str(methods), '--episode', 'ep9999', '--air-date', '2026-11-04',
                    '--slot', 'wed', '--supplement', '--previous-manifest', str(prev)]
            with contextlib.redirect_stdout(io.StringIO()):
                rc = m.main(args, wall_now=datetime.datetime(2026, 11, 4, 17, 0, tzinfo=m.TAIPEI),
                            now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t), runner=runner)
            self.assertEqual(rc, 0)
            run_dir = next(p for p in (root / 'supp').iterdir() if p.is_dir())
            ready = json.loads((run_dir / 'ready.json').read_text())
            self.assertEqual((ready['status'], ready['send_reason'], Path(ready['formal_snapshot']).name),
                             ('READY_PARTIAL', 'cutoff', '02-snapshot.json'))
            self.assertTrue(Path(ready['formal_snapshot']).is_file())
            self.assertEqual(hashlib.sha256(Path(ready['formal_snapshot']).read_bytes()).hexdigest(),
                             ready['formal_snapshot_sha256'])
            self.assertEqual(sorted(p.name for p in run_dir.glob('*-snapshot.json')), ['02-snapshot.json'])
            self.assertEqual([r['file'] for r in self._pruned(run_dir)], ['01-snapshot.json'])

    def test_jp122_already_published_stops_immediately_and_missing_brief_marks_noop(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); helper = self._helper(); methods = helper._make_methods(root)
            snap1 = self._snap(tick=1, numbers=True)
            prev = helper._build_pack1(root / 'p1', methods, snap1)
            calls = []
            def pub_runner(cmd, **kw):
                calls.append(cmd)
                if cmd[1].endswith('read-drive-formal-inputs.mjs'):
                    target = Path(cmd[cmd.index('--out') + 1])
                    stem = str(target)[:-5]
                    Path(stem + '-plan.json').write_text(json.dumps({'reason': 'EPISODE_ALREADY_PUBLISHED', 'episode': 'ep9999'}))
                    Path(stem + '-plan-transport.json').write_text(json.dumps({
                        'source_route': 'mac-local/v1', 'closedObserved': True, 'exitCode': 1,
                        'models': 0, 'external_mutations': 0}))
                    Path(stem + '-error.json').write_text(json.dumps({
                        'source_route': 'mac-local/v1', 'closedObserved': True, 'exitCode': 1,
                        'models': 0, 'external_mutations': 0, 'stage': 'plan',
                        'reason': 'EPISODE_ALREADY_PUBLISHED', 'episode': 'ep9999',
                        'air_date': '2026-11-04', 'slot': 'wed', 'temporary': False,
                        'isolated_output': stem + '-plan.json',
                        'isolated_transport': stem + '-plan-transport.json'}))
                    return subprocess.CompletedProcess(cmd, 1, b'', b'FORMAL_READER_FAILED: plan: EPISODE_ALREADY_PUBLISHED')
                return subprocess.run(cmd, **kw)
            args = ['--mac-local', '--root', str(root / 'pub-supp'),
                    '--method-root', str(methods), '--episode', 'ep9999', '--air-date', '2026-11-04',
                    '--slot', 'wed', '--supplement', '--previous-manifest', str(prev)]
            with contextlib.redirect_stdout(io.StringIO()), self.assertRaisesRegex(SystemExit, 'READINESS_ERROR_STOP'):
                m.main(args, wall_now=datetime.datetime(2026, 11, 4, 16, 5, tzinfo=m.TAIPEI),
                       now=lambda: 0, sleep=self.fail, runner=pub_runner)
            self.assertEqual(len(calls), 1)
            self.assertFalse((root / 'pub-supp/2026-11-04-wed-supplement.STOPPED.json').exists())
            run_dir = next(p for p in (root / 'pub-supp').iterdir() if p.is_dir())
            stopped = json.loads((run_dir / 'stopped.json').read_text())
            self.assertEqual(stopped['failure_reason'], 'EPISODE_ALREADY_PUBLISHED')
            self.assertEqual(stopped['episode'], 'ep9999')

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp); helper = self._helper(); methods = helper._make_methods(root)
            snap1 = self._snap(tick=1, numbers=True)
            prev = helper._build_pack1(root / 'p1', methods, snap1)
            clock = [0]
            def noop_runner(cmd, **kw):
                if cmd[1].endswith('read-drive-formal-inputs.mjs'):
                    Path(cmd[cmd.index('--out') + 1]).write_text(json.dumps(snap1))
                    return subprocess.CompletedProcess(cmd, 0, b'ok', b'')
                return subprocess.run(cmd, **kw)
            args = ['--bridge-exec', str(root / 'unused'), '--root', str(root / 'noop-supp'),
                    '--method-root', str(methods), '--episode', 'ep9999', '--air-date', '2026-11-04',
                    '--slot', 'wed', '--supplement', '--previous-manifest', str(prev)]
            out_buf = io.StringIO()
            with contextlib.redirect_stdout(out_buf):
                rc = m.main(args, wall_now=datetime.datetime(2026, 11, 4, 17, 5, tzinfo=m.TAIPEI),
                            now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t), runner=noop_runner)
            self.assertEqual(rc, 0)
            last_line = json.loads([line for line in out_buf.getvalue().splitlines() if line.startswith('{')][-1])
            self.assertEqual((last_line['status'], last_line.get('brief_missing')), ('NO_NEW_FILES', True))


if __name__ == '__main__': unittest.main()
