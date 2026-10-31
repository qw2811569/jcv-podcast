import sys
sys.dont_write_bytecode = True
import configparser
import datetime, hashlib, importlib.util, json, subprocess, tempfile, unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('drive_cycle', Path(__file__).with_name('drive-cycle.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class CycleTest(unittest.TestCase):
    def test_method_preflight_reuses_same_raw_and_updates_same_id_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            folder = '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'
            candidates, files = [], []
            for index, name in enumerate(('app-card-rules.md', 'app-writing-rules.md', 'delivery-contract.md')):
                path = root / name
                path.write_text('versioned rule ' + str(index))
                digest = hashlib.sha256(path.read_bytes()).hexdigest()
                candidates.append({'folder_id': folder, 'file_name': name, 'local_path': str(path),
                                   'bytes': path.stat().st_size, 'sha256': digest, 'mime_type': 'text/markdown'})
                files.append({'id': 'existing-' + str(index), 'name': name, 'parents': [folder],
                              'mime_type': 'text/markdown', 'raw_sha256': digest if index == 0 else 'a' * 64})
            manifest = {'method_candidates': candidates}
            inventory = {'folder_id': folder, 'complete': True, 'files': files}
            plan = m.plan_method_updates(manifest, inventory)
            self.assertEqual([r['operation'] for r in plan['methods']], ['reuse', 'update', 'update'])
            self.assertEqual([r['file_id'] for r in plan['methods']], [r['id'] for r in files])
            self.assertEqual(plan['external_mutations'], 0)
            for bad in [dict(inventory, complete=False), dict(inventory, files=files[:2]),
                        dict(inventory, files=files + [files[0]])]:
                with self.assertRaises(ValueError):
                    m.plan_method_updates(manifest, bad)

    def test_missing_remote_method_cli_stops_without_create(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            manifest = root / 'manifest.json'
            folder = '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'
            manifest.write_text(json.dumps({'method_candidates': [
                {'folder_id': folder, 'file_name': 'app-card-rules.md'}]}))
            inventory = root / 'inventory.json'
            inventory.write_text(json.dumps({'folder_id': folder, 'complete': True, 'files': []}))
            result = subprocess.run([sys.executable, str(Path(m.__file__)), '--method-update-manifest',
                                     str(manifest), '--method-inventory', str(inventory)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 3, result.stdout + result.stderr)
            receipt = json.loads(result.stdout)
            self.assertEqual(receipt['status'], 'STOPPED')
            self.assertEqual(receipt['external_mutations'], 0)
            self.assertIn('METHOD_EXISTING_UNIQUE_REQUIRED', receipt['reason'])
            self.assertEqual({p.name for p in root.iterdir()}, {'manifest.json', 'inventory.json'})
            brief = (Path(m.ROOT) / 'deploy/briefs/podcast-drive-feed.md').read_text()
            self.assertIn('--method-update-manifest {{MANIFEST}}', brief)
            self.assertIn('非 exit0 即 STOP', brief)

    def test_replay_rejects_changed_bytes_before_upload_and_does_not_reset_intent(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            packet = root / 'session-packet.json'
            packet.write_text(json.dumps({'episode': 'ep68', 'air_date': '2026-10-30',
                'slot': 'fri', 'data_as_of': '2026-10-30', 'phase': 'writing'}))
            raw = packet.read_bytes()
            manifest = root / 'upload-manifest.json'
            manifest.write_text(json.dumps({'episode': 'ep68', 'ready': True, 'dryrun': False,
                'status': 'READY', 'files': [{'local_path': str(packet), 'sha256': hashlib.sha256(raw).hexdigest(),
                'bytes': len(raw), 'folder_id': '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ',
                'file_id': '1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt', 'publish_last': True}],
                'method_candidates': []}))
            digest = hashlib.sha256(manifest.read_bytes()).hexdigest()
            ready = m.replay_ready(manifest, digest)
            calls = []
            upload = lambda ready: calls.append(ready['manifest_sha256']) or {'status': 'DONE', 'episode': 'ep68'}
            now = datetime.datetime(2026, 11, 1, 10, 0, tzinfo=m.TAIPEI)
            self.assertEqual(m.execute_replay(now, root / 'state', ready, upload)['status'], 'DONE')
            self.assertEqual(m.execute_replay(now, root / 'state', ready, upload)['status'], 'ALREADY_DONE')
            self.assertEqual(calls, [digest])
            packet.write_text('changed')
            with self.assertRaisesRegex(ValueError, 'REPLAY_LOCAL_BYTES_DRIFT'):
                m.replay_ready(manifest, digest)
            with self.assertRaisesRegex(ValueError, 'REPLAY_MANIFEST_PIN_MISMATCH'):
                m.replay_ready(manifest, '0' * 64)

    def test_replay_unknown_result_is_not_retried_and_other_episode_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            now = datetime.datetime(2026, 11, 1, 10, 0, tzinfo=m.TAIPEI)
            ready = {'status': 'READY', 'episode': 'ep68', 'manifest_sha256': 'f' * 64, 'manifest': '/not-used'}
            calls = []
            def unknown(ready):
                calls.append(1)
                raise TimeoutError('unknown external result')
            self.assertEqual(m.execute_replay(now, Path(tmp), ready, unknown)['status'], 'STOPPED')
            self.assertEqual(m.execute_replay(now, Path(tmp), ready, unknown)['status'], 'ALREADY_STOPPED')
            self.assertEqual(calls, [1])
            with self.assertRaisesRegex(ValueError, 'REPLAY_EP68_READY_REQUIRED'):
                m.execute_replay(now, Path(tmp), {**ready, 'episode': 'ep69'}, unknown)

    def test_wednesday_friday_slot_is_once_and_missed_day_is_not_replayed(self):
        self.assertEqual(m.slot_for(datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI)), ('2026-11-04', 'wed'))
        self.assertIsNone(m.slot_for(datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI), {'2026-11-04:wed'}))
        self.assertIsNone(m.slot_for(datetime.datetime(2026, 11, 5, 15, 35, tzinfo=m.TAIPEI)))
        self.assertEqual(m.slot_for(datetime.datetime(2026, 11, 6, 15, 35, tzinfo=m.TAIPEI)), ('2026-11-06', 'fri'))

    def test_confirmed_market_closure_is_a_durable_noop_without_preparation(self):
        with tempfile.TemporaryDirectory() as tmp:
            now = datetime.datetime(2026, 10, 23, 15, 35, tzinfo=m.TAIPEI)
            def forbidden(*_):
                self.fail('closure must not collect or upload')
            result = m.execute_slot(now, Path(tmp), forbidden, forbidden)
            self.assertEqual(result['status'], 'MARKET_CLOSED')
            self.assertEqual(result['date_label'], '2026-10-23(Fri)')
            receipt = json.loads((Path(tmp) / 'noops/2026-10-23.json').read_text())
            self.assertEqual(receipt['status'], 'MARKET_CLOSED')

    def test_taipei_clock_controls_date_and_pre_slot_never_starts(self):
        self.assertIsNone(m.slot_for(datetime.datetime(2026, 11, 4, 15, 34, tzinfo=m.TAIPEI)))
        self.assertEqual(m.slot_for(datetime.datetime(2026, 11, 4, 7, 35, tzinfo=datetime.timezone.utc)), ('2026-11-04', 'wed'))
        self.assertIsNone(m.slot_for(datetime.datetime(2026, 11, 4, 23, 59, tzinfo=datetime.timezone.utc)))

    def test_verify_only_selects_ep69_by_registry_date_without_creating_runtime_state(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            registry = root / 'episode-registry.json'
            registry.write_text(json.dumps({'active_episode': 'ep69', 'episodes': {
                'ep69': {'air_date': '2026-11-04', 'slot_type': 'wed', 'status': 'in_production'}}}))
            command = [sys.executable, str(Path(m.__file__)), '--verify-only', '--air-date', '2026-11-04',
                       '--registry', str(registry), '--expected-episode', 'ep69', '--source-root', str(root),
                       '--state-root', str(root / 'state'), '--run-root', str(root / 'runs')]
            result = subprocess.run(command, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            receipt = json.loads(result.stdout)
            self.assertEqual(receipt['selected_episode'], 'ep69')
            self.assertEqual(receipt['date_label'], '2026-11-04(Wed)')
            self.assertIn('ep69/cowork/brief.research.json', receipt['missing_inputs'])
            self.assertEqual(receipt['external_mutations'], 0)
            self.assertFalse((root / 'state').exists())
            self.assertFalse((root / 'runs').exists())
            self.assertEqual(sorted(p.name for p in root.iterdir()), ['episode-registry.json'])

    def test_one_successful_slot_does_not_reprepare_or_reupload_on_second_tick(self):
        with tempfile.TemporaryDirectory() as tmp:
            calls = []
            prepare = lambda date, slot: calls.append(('prepare', date, slot)) or {'status': 'READY', 'episode': 'ep69', 'manifest': '/fixture/manifest.json'}
            upload = lambda ready: calls.append(('upload', ready['episode'])) or {'status': 'DONE', 'episode': ready['episode'], 'packet_id': 'fixed'}
            now = datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI)
            self.assertEqual(m.execute_slot(now, Path(tmp), prepare, upload)['status'], 'DONE')
            self.assertEqual(m.execute_slot(now, Path(tmp), prepare, upload)['status'], 'ALREADY_DONE')
            self.assertEqual(calls, [('prepare', '2026-11-04', 'wed'), ('upload', 'ep69')])

    def test_zero_research_or_unknown_upload_stops_without_repeating(self):
        with tempfile.TemporaryDirectory() as tmp:
            calls = []
            now = datetime.datetime(2026, 11, 6, 16, 30, tzinfo=m.TAIPEI)
            prepare = lambda *_: calls.append('prepare') or {'status': 'STOPPED', 'reason': 'no research originals'}
            upload = lambda *_: calls.append('upload')
            self.assertEqual(m.execute_slot(now, Path(tmp), prepare, upload)['status'], 'STOPPED')
            self.assertEqual(m.execute_slot(now, Path(tmp), prepare, upload)['status'], 'ALREADY_STOPPED')
            self.assertEqual(calls, ['prepare'])

    def test_capacity_fallback_stays_on_same_packet_and_stops_after_two_models(self):
        calls = []
        def attempt(model, packet):
            calls.append((model, packet))
            if model == 'gpt-6.1-sol': return {'status': 'CAPACITY', 'pre_execution': True, 'external_mutations': 0}
            return {'status': 'DONE', 'episode': 'ep69', 'packet_id': 'fixed'}
        ready = {'episode': 'ep69', 'manifest': '/fixture/manifest.json'}
        result = m.attempt_models(ready, attempt)
        self.assertEqual(result['status'], 'DONE')
        self.assertEqual(calls, [('gpt-6.1-sol', ready), ('gpt-6-sol', ready)])
        calls.clear()
        self.assertEqual(m.attempt_models(ready, lambda model, packet: calls.append(model) or {'status': 'CAPACITY', 'pre_execution': True, 'external_mutations': 0})['status'], 'STOPPED')
        self.assertEqual(calls, ['gpt-6.1-sol', 'gpt-6-sol', 'gpt-5.6-sol'])

    def test_uploader_destination_policy_rejects_test_inbox_before_model(self):
        manifest = {'files': [{'folder_id': '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ'}],
                    'method_candidates': [{'folder_id': '1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW'}]}
        m.validate_destinations(manifest)
        for bad in ('1VU0wOKFfaPaPNpw1IZ3250recfAehnoV', '14CwPIq1n58fOtDxBNmY9DWzhEWkAlOPz',
                    '1lxGit_nmxJlCJLGUStGBbEFN8jRNrMDF', 'unknown'):
            with self.subTest(folder=bad):
                manifest['files'][0]['folder_id'] = bad
                with self.assertRaisesRegex(ValueError, 'DRIVE_FOLDER_OUTSIDE_SCOPE'):
                    m.validate_destinations(manifest)
        manifest['files'][0]['folder_id'] = '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ'
        manifest['method_candidates'][0]['folder_id'] = '1VU0wOKFfaPaPNpw1IZ3250recfAehnoV'
        with self.assertRaisesRegex(ValueError, 'DRIVE_FOLDER_OUTSIDE_SCOPE'):
            m.validate_destinations(manifest)

    def test_development_units_schedule_and_bound_the_existing_feed_cli(self):
        units = Path(m.__file__).resolve().parents[2] / 'deploy/systemd-user'
        service, timer = configparser.ConfigParser(interpolation=None, strict=False), configparser.ConfigParser()
        service.read(units / 'jcv-podcast-drive-feed.service')
        timer.read(units / 'jcv-podcast-drive-feed.timer')
        self.assertEqual(timer['Timer']['OnCalendar'], 'Wed,Fri *-*-* 15:35:00 Asia/Taipei')
        self.assertEqual(timer['Timer']['Persistent'], 'false')
        self.assertEqual(timer['Timer']['Unit'], 'jcv-podcast-drive-feed.service')
        command = service['Service']['ExecStart']
        self.assertIn('/usr/bin/env -i', command)
        self.assertIn('/podcast/tools/drive-cycle.py', command)
        self.assertIn('--state-root %h/.local/state/jcv-podcast/drive-feed/state', command)
        self.assertIn('--run-root %h/.local/state/jcv-podcast/drive-feed/runs', command)
        self.assertEqual(service['Service']['TimeoutStartSec'], '22500s')
        self.assertEqual(service['Service']['MemoryMax'], '4G')
        self.assertEqual(service['Service']['CPUQuota'], '100%')
        self.assertEqual(service['Service']['TasksMax'], '256')

    def test_unknown_write_response_never_triggers_fallback(self):
        calls = []
        result = m.attempt_models({'episode': 'ep69'}, lambda model, packet: calls.append(model) or {'status': 'CAPACITY', 'pre_execution': False, 'external_mutations': None})
        self.assertEqual(result['status'], 'STOPPED')
        self.assertEqual(calls, ['gpt-6.1-sol'])

    def test_only_structured_pre_execution_capacity_error_allows_model_switch(self):
        raw = ('{"type":"thread.started","thread_id":"t"}\n'
               '{"type":"turn.started"}\n'
               '{"type":"turn.failed","error":{"message":"model is at capacity"}}\n')
        self.assertTrue(m.pre_execution_capacity(raw))
        self.assertFalse(m.pre_execution_capacity(raw.replace('turn.failed', 'item.completed')))
        self.assertFalse(m.pre_execution_capacity('{"type":"item.started","item":{"type":"command_execution"}}\n' + raw))
        self.assertFalse(m.pre_execution_capacity('Error: model is at capacity'))

    def test_structured_capacity_diagnostic_allows_the_same_packet_fallback(self):
        events = ('{"type":"thread.started","thread_id":"t"}\n'
                  '{"type":"turn.started"}\n'
                  '{"type":"error","message":"Selected model is at capacity"}\n'
                  '{"type":"turn.failed","error":{"message":"Selected model is at capacity"}}\n')
        self.assertTrue(m.pre_execution_capacity(events))
        self.assertFalse(m.pre_execution_capacity(events.replace('"type":"error"', '"type":"item.started"')))
        self.assertFalse(m.pre_execution_capacity(events.replace('"message":"Selected model is at capacity"}', '"message":"connection unknown"}', 1)))

    def test_non_feed_day_emits_noop_receipt_without_calling_preparation(self):
        with tempfile.TemporaryDirectory() as tmp:
            def forbidden(*_): self.fail('non-feed day cannot collect or upload')
            result = m.execute_slot(datetime.datetime(2026, 11, 5, 15, 35, tzinfo=m.TAIPEI), tmp, forbidden, forbidden)
            self.assertEqual(result['status'], 'NO_SLOT')
            self.assertEqual(json.loads(Path(result['receipt']).read_text())['date_label'], '2026-11-05(Thu)')
            self.assertFalse(list(Path(tmp).glob('*.lock')))

    def test_done_requires_final_note_and_each_raw_drive_readback(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            def write(name, raw):
                p = root / name; p.write_bytes(raw); return str(p)
            def digest(raw): return hashlib.sha256(raw).hexdigest()
            packet = b'{"episode":"ep69"}\n'
            note = '當週最新週評檔名：week.md\n一句主命題：待驗觀點\n'.encode()
            note_path, packet_path = write('START-HERE-final.md', note), write('session-packet.json', packet)
            folder = '1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ'
            rows = [
                {'local_path': note_path, 'folder_id': folder, 'file_name': 'START-HERE-EP69.md', 'source': 'generated routing note', 'bytes': len(note), 'sha256': digest(note), 'publish_last': False},
                {'local_path': packet_path, 'folder_id': folder, 'file_name': 'session-packet.json', 'source': 'registry + verified source period', 'bytes': len(packet), 'sha256': digest(packet), 'publish_last': True, 'file_id': '1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt'},
            ]
            original = {'episode': 'ep69', 'files': [dict(rows[0], local_path='old-note.md'), rows[1]], 'method_candidates': []}
            source_raw = json.dumps(original).encode()
            source_path = write('upload-manifest.json', source_raw)
            final_raw = json.dumps({'episode': 'ep69', 'files': rows, 'method_candidates': []}).encode()
            final_path = write('final-upload-manifest.json', final_raw)
            delivered = {'status': 'DONE', 'episode': 'ep69', 'source_manifest_sha256': digest(source_raw),
                         'final_manifest_path': final_path, 'final_manifest_sha256': digest(final_raw),
                         'packet_id': '1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt', 'packet_raw_sha256': digest(packet),
                         'verified_files': [dict(local_path=row['local_path'], bytes=row['bytes'], sha256=row['sha256'],
                                                 readback_sha256=row['sha256'], drive_id=str(i)) for i, row in enumerate(rows)],
                         'verified_methods': [], 'external_mutations': 1}
            ready = {'episode': 'ep69', 'manifest': source_path, 'manifest_sha256': digest(source_raw)}
            self.assertEqual(m.verify_upload_receipt(ready, delivered)['status'], 'DONE')
            delivered['verified_files'][0]['readback_sha256'] = '0' * 64
            with self.assertRaisesRegex(ValueError, 'DRIVE_READBACK_INCOMPLETE'):
                m.verify_upload_receipt(ready, delivered)


if __name__ == '__main__': unittest.main()
