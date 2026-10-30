import sys
sys.dont_write_bytecode = True
import datetime, hashlib, importlib.util, json, tempfile, unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('drive_cycle', Path(__file__).with_name('drive-cycle.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class CycleTest(unittest.TestCase):
    def test_wednesday_friday_slot_is_once_and_missed_day_is_not_replayed(self):
        self.assertEqual(m.slot_for(datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI)), ('2026-11-04', 'wed'))
        self.assertIsNone(m.slot_for(datetime.datetime(2026, 11, 4, 15, 35, tzinfo=m.TAIPEI), {'2026-11-04:wed'}))
        self.assertIsNone(m.slot_for(datetime.datetime(2026, 11, 5, 15, 35, tzinfo=m.TAIPEI)))
        self.assertEqual(m.slot_for(datetime.datetime(2026, 11, 6, 15, 35, tzinfo=m.TAIPEI)), ('2026-11-06', 'fri'))

    def test_taipei_clock_controls_date_and_pre_slot_never_starts(self):
        self.assertIsNone(m.slot_for(datetime.datetime(2026, 11, 4, 15, 34, tzinfo=m.TAIPEI)))
        self.assertEqual(m.slot_for(datetime.datetime(2026, 11, 4, 7, 35, tzinfo=datetime.timezone.utc)), ('2026-11-04', 'wed'))
        self.assertIsNone(m.slot_for(datetime.datetime(2026, 11, 4, 23, 59, tzinfo=datetime.timezone.utc)))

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
