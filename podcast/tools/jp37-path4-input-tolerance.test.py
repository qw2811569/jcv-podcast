import sys
sys.dont_write_bytecode = True
import base64
import contextlib
import datetime
import hashlib
import importlib.util
import io
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

TOOLS = Path(__file__).resolve().parent

def load_mod(name, rel):
    spec = importlib.util.spec_from_file_location(name, TOOLS / rel)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod

fr = load_mod('formal_reader', 'lib/drive-session/formal-reader.py')
fs_mod = load_mod('feed_status', 'lib/feed-status.py')
dc = load_mod('drive_cycle', 'drive-cycle.py')
wait_mod = load_mod('wait_drive_session', 'wait-drive-session.py')


class Path4ToleranceTest(unittest.TestCase):
    def _setup_formal_tree(self, tmp):
        root = Path(tmp) / 'podcast'
        root.mkdir(parents=True)
        def write_raw(rel, raw):
            p = root / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            if isinstance(raw, str):
                raw = raw.encode('utf-8')
            p.write_bytes(raw)
            return {'path': rel, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}

        registry = {
            'active_episode': 'ep80',
            'episodes': {
                'ep80': {'episode': 80, 'air_date': '2026-12-11', 'slot_type': 'fri', 'status': 'in_production'},
                'ep78': {'episode': 78, 'air_date': '2026-12-04', 'slot_type': 'fri', 'status': 'published'},
            },
        }
        write_raw('episode-registry.json', json.dumps(registry))
        good_pdf = write_raw('ep80/editorial-intake-sources/research/REPORT.PDF', b'%PDF-1.4\n%%EOF')
        pptx = write_raw('ep80/editorial-intake-sources/research/DECK.PPTX', b'PK-dummy-pptx')
        # A-P4-02 AppleDouble dotfile should be skipped
        write_raw('ep80/editorial-intake-sources/research/._REPORT.PDF', b'appledouble')
        # A-P4-03 corrupt optional brief.writing.json + follow with bad relative escape
        write_raw('ep80/cowork/brief.writing.json', '{corrupt-writing-brief')
        # A-P4-04 provenance: null, window: null, plus A-P4-05 uppercase card files
        write_raw('ep80/weekly-scorecard-delivery.json', json.dumps({'episode': 'ep80', 'window': None}))
        write_raw('ep80/deliverables.json', json.dumps({
            'episode': 'EP80',
            'slot': 'fri',
            'artifacts': {'board': '每週台股大小事/EP80-card.HTML', 'img': '每週台股大小事/EP80-01.PNG'},
        }))
        write_raw('ep80/每週台股大小事/card-data.json', json.dumps({'ok': True}))
        write_raw('ep80/每週台股大小事/EP80-card.HTML', '<html><body>hi</body></html>')
        write_raw('ep80/每週台股大小事/EP80-01.PNG', b'\x89PNG\r\n\x1a\n')
        write_raw('ep78/published-calls.json', json.dumps({'episode': 'EP78'}))
        write_raw('ep80/cowork/brief.research.json', json.dumps({
            'episode': 'ep80',
            'air_date': '2026-12-11',
            'slot_type': 'fri',
            'phase': 'research',
            'required_inputs': [
                {'role': 'research_pdf', **good_pdf},
                {'role': 'unsupported_pptx', **pptx},
            ],
            'bad_follow': {'path': '../outside/leak.json'},
        }))
        return root, good_pdf

    def test_a_p4_01_to_05_and_c_p4_01_formal_reader_tolerance(self):
        with tempfile.TemporaryDirectory() as tmp:
            root, good_pdf = self._setup_formal_tree(tmp)
            with patch.object(fr, 'ROOT', root), patch.object(fr.socket, 'gethostname', return_value='Mac-mini.local'):
                snapshot = fr.collect({'episode': 'ep80', 'air_date': '2026-12-11', 'slot': 'fri'})
                paths = [row['path'] for row in snapshot['files']]
                self.assertIn('ep80/editorial-intake-sources/research/REPORT.PDF', paths)
                self.assertNotIn('ep80/editorial-intake-sources/research/._REPORT.PDF', paths)
                self.assertNotIn('ep80/editorial-intake-sources/research/DECK.PPTX', paths)
                self.assertIn('ep80/每週台股大小事/EP80-card.HTML', paths)
                self.assertIn('ep80/每週台股大小事/EP80-01.PNG', paths)
                self.assertIn('ep80/editorial-intake-sources/research/DECK.PPTX:unsupported_format', snapshot['gaps'])
                self.assertIn('ep80/cowork/brief.writing.json:invalid', snapshot['gaps'])
                self.assertIn('ep80/cowork/brief.research.json:invalid_follow_path', snapshot['gaps'])

                # A-P4-01 read_source_batch accepts uppercase .PDF
                brief_bytes = (root / 'ep80/cowork/brief.research.json').read_bytes()
                reg_bytes = (root / 'episode-registry.json').read_bytes()
                anchors = [
                    {'path': 'episode-registry.json', 'bytes': len(reg_bytes), 'sha256': hashlib.sha256(reg_bytes).hexdigest()},
                    {'path': 'ep80/cowork/brief.research.json', 'bytes': len(brief_bytes), 'sha256': hashlib.sha256(brief_bytes).hexdigest()},
                ]
                verified = fr.read_source_batch({'anchors': anchors, 'rows': [good_pdf], 'verify_only': True})
                self.assertEqual(verified['verified'], [good_pdf['path']])

    def test_a_p4_10_card_material_rows_and_a_p4_11_drive_cycle_title_fallback(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            card_root = root / 'card-materials' / 'ep80' / 'originals'
            (card_root / 'ep80').mkdir(parents=True)
            img = card_root / 'ep80' / 'IMG.PNG'
            img.write_bytes(b'\x89PNG\r\n')
            reg_path = card_root / 'episode-registry.json'
            reg_bytes = b'{}'
            reg_path.write_bytes(reg_bytes)
            reg_sha = hashlib.sha256(reg_bytes).hexdigest()
            img_sha = hashlib.sha256(img.read_bytes()).hexdigest()
            packet_path = root / 'session-packet.json'
            packet_path.write_text(json.dumps({'episode': 'ep80', 'slot': 'fri', 'air_date': '2026-12-11'}))
            cards_manifest = card_root / 'card-materials-manifest.json'
            cards_manifest.write_text(json.dumps({
                'schema': 'drive-card-materials/v1',
                'episode': 'ep80',
                'slot': 'fri',
                'air_date': '2026-12-11(Fri)',
                'registry_sha256': reg_sha,
                'gaps': [],
                'files': [
                    {'source': 'episode-registry.json', 'folder_path': 'card-materials/ep80/originals',
                     'file_name': 'episode-registry.json', 'mime_type': 'application/json',
                     'operation': 'upload_or_reuse_exact', 'publish_last': False,
                     'local_path': str(reg_path), 'bytes': len(reg_bytes), 'sha256': reg_sha},
                    {'source': 'ep80/IMG.PNG', 'folder_path': 'card-materials/ep80/originals/ep80',
                     'file_name': 'IMG.PNG', 'mime_type': 'image/png',
                     'operation': 'upload_or_reuse_exact', 'publish_last': False,
                     'local_path': str(img), 'bytes': img.stat().st_size, 'sha256': img_sha},
                ],
            }))
            root_manifest = {
                'episode': 'ep80',
                'card_materials_gaps': [],
                'files': [
                    {'source': 'episode-registry.json', 'sha256': reg_sha},
                    {'source': 'packet', 'local_path': str(packet_path)},
                ],
                'card_materials': {
                    'episode': 'ep80',
                    'slot': 'fri',
                    'folder_path': 'card-materials/ep80/originals',
                    'file_name': 'card-materials-manifest.json',
                    'mime_type': 'application/json',
                    'operation': 'upload_or_reuse_exact',
                    'publish_last': False,
                    'local_path': str(cards_manifest),
                    'bytes': cards_manifest.stat().st_size,
                    'sha256': hashlib.sha256(cards_manifest.read_bytes()).hexdigest(),
                },
            }
            rows, folders, _meta = dc.card_material_rows(root_manifest)
            self.assertEqual(len(rows), 3)
            self.assertIn('card-materials/ep80/originals/ep80', folders)

            # A-P4-11: listing row with {"name": None, "title": "editorial-method.md"}
            method_bytes = b'# method\n'
            method_sha = hashlib.sha256(method_bytes).hexdigest()
            ev_root = root / 'evidence'
            ev_root.mkdir()
            class FakeDrive:
                def listing(self, folder_id):
                    return {'files': [{'id': 'm1', 'name': None, 'title': 'editorial-method.md'}]}
                def metadata(self, ident):
                    return {'id': 'm1', 'name': None, 'title': 'editorial-method.md', 'parent_ids': [dc.METHOD_FOLDER], 'mime_type': 'text/markdown'}
                def raw(self, meta):
                    return method_bytes
                def close(self):
                    pass

            local_method = root / 'editorial-method.md'
            local_method.write_bytes(method_bytes)
            with patch.object(dc, 'native_drive', FakeDrive):
                plan = dc.check_methods({
                    'files': [],
                    'method_candidates': [{
                        'folder_id': dc.METHOD_FOLDER, 'mime_type': 'text/markdown',
                        'file_name': 'editorial-method.md', 'local_path': str(local_method),
                        'bytes': len(method_bytes), 'sha256': method_sha,
                    }],
                }, ev_root)
            self.assertEqual(plan['method_gaps'], [])

    def test_c_p4_08_alert_slot_outcome_covers_wed_stopped_and_skip_summary(self):
        with tempfile.TemporaryDirectory() as tmp:
            coord = Path(tmp) / 'coord.md'
            calls = []
            def runner(cmd, **kw):
                calls.append(cmd)
                return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')

            with contextlib.redirect_stderr(io.StringIO()):
                res_wed = dc.alert_slot_outcome(
                    {'status': 'STOPPED', 'date': '2026-12-09', 'slot': 'wed', 'reason': 'TEST_STOP', 'stage': 'prepare', 'preparation': {'episode': 'ep79'}},
                    coordination=coord, notification_root=Path(tmp), runner=runner,
                )
            self.assertEqual(res_wed['status'], 'WEDNESDAY_FEED_STOPPED')
            self.assertEqual(res_wed['notification']['action'], 'notified')
            self.assertEqual(calls[-1][-2], '週三放料 STOPPED')

            res_skip = dc.alert_slot_outcome(
                {'status': 'DONE', 'date': '2026-12-09', 'slot': 'wed', 'episode': 'ep79',
                 'preparation': {'episode': 'ep79', 'file_count': 3, 'gaps': ['optional/x.json:missing']}},
                coordination=coord, notification_root=Path(tmp), runner=runner,
            )
            self.assertEqual(res_skip['status'], 'DRIVE_FEED_SKIP_ALERT')
            self.assertRegex(calls[-1][-1], r'跳過 1 項、共 4 項')

    def test_a_p4_13_and_c_p4_06_feed_status_corrupt_archive_and_null_dict_gaps(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'inbox').mkdir(parents=True)
            status_file = root / 'inbox' / 'feed-status.json'
            status_file.write_text('{broken-ledger-json')
            lock_marker = root / '2026-12-11-fri-1.json'
            lock_marker.write_text('{"status":"DONE"}')
            alerts = []
            fs_obj = fs_mod.FeedStatus(root, date='2026-12-11', slot='fri', episode='ep80',
                                      notify=lambda t, b: alerts.append((t, b)))
            res = fs_obj.run('prepare', lambda: {'status': None, 'gaps': [None, {'code': 'GAP_DICT'}], 'reason': None})
            self.assertIsInstance(res, dict)
            archived = list((root / 'inbox').glob('feed-status.corrupt.*.json'))
            self.assertEqual(len(archived), 1)
            self.assertEqual(archived[0].read_text(), '{broken-ledger-json')
            self.assertEqual(lock_marker.read_text(), '{"status":"DONE"}')
            self.assertEqual(len(alerts), 1)
            self.assertRegex(alerts[0][1], r'跳過 1 項、共 1 項')

            rows = json.loads(status_file.read_text())['attempts']
            self.assertEqual(rows[-1]['result'], 'OK')
            self.assertEqual(rows[-1]['missing'], ['{"code": "GAP_DICT"}'])

            # B gate: symlink feed-status.json still fails closed
            sym_root = Path(tmp) / 'sym'
            (sym_root / 'inbox').mkdir(parents=True)
            target = Path(tmp) / 'real.json'
            target.write_text('{}')
            (sym_root / 'inbox' / 'feed-status.json').symlink_to(target)
            fs_sym = fs_mod.FeedStatus(sym_root, date='2026-12-11', slot='fri', episode='ep80')
            with self.assertRaisesRegex(ValueError, 'FEED_STATUS_SYMLINK'):
                fs_sym.record('prepare', 'STARTED')

    def test_a_p4_14_15_and_n2_retry_and_recovery_in_wait_drive_session(self):
        reader = (TOOLS / 'read-drive-formal-inputs.mjs').resolve().as_uri()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            # Null gaps/card_gaps in collect & prepare + N2 bridge_process retries once then recovers before deadline
            calls = []
            clock = [0]

            def runner(command, **kwargs):
                calls.append(command)
                out_path = Path(command[command.index('--out') + 1])
                if 'read-drive-formal-inputs.mjs' in command[1]:
                    if len(calls) == 1:
                        # Simulate N2 failure_kind='bridge_process' on batch-1
                        out_path.with_name(out_path.stem + '-error.json').write_text(json.dumps({
                            'stage': 'batch-1', 'failure_kind': 'bridge_process', 'closedObserved': False, 'exitCode': 1,
                        }))
                        return subprocess.CompletedProcess(command, 1, b'', b'BRIDGE_TRANSPORT_FAILED_SEE_TRANSPORT_RECEIPT: batch-1')
                    out_path.write_text(json.dumps({
                        'episode': 'ep80', 'at_utc': '2026-12-09T07:40:00Z',
                        'gaps': None, 'card_gaps': None, 'files': [],
                    }))
                    return subprocess.CompletedProcess(command, 0, b'', b'')
                # prepare-drive-session mock
                out_dir = out_path
                out_dir.mkdir(parents=True, exist_ok=True)
                manifest = out_dir / 'upload-manifest.json'
                manifest.write_text(json.dumps({'episode': 'ep80', 'dryrun': False, 'ready': True, 'status': 'READY', 'core_ready': True, 'gaps': [], 'core_gaps': []}))
                (out_dir / 'readiness.json').write_text(json.dumps({'status': 'READY', 'gaps': None}))
                return subprocess.CompletedProcess(command, 0, b'', b'')

            args = [
                '--bridge-exec', str(root / 'unused'), '--root', str(root / 'runs'),
                '--method-root', str(root / 'methods'), '--episode', 'ep80',
                '--air-date', '2026-12-09', '--slot', 'wed', '--feed-status-root', str(root / 'state'),
            ]
            with contextlib.redirect_stdout(io.StringIO()):
                rc = wait_mod.main(
                    args,
                    wall_now=datetime.datetime.fromisoformat('2026-12-09T15:35:00+08:00'),
                    now=lambda: clock[0],
                    sleep=lambda dt: clock.__setitem__(0, clock[0] + dt),
                    runner=runner,
                )
            self.assertEqual(rc, 0)
            self.assertEqual(clock[0], 300)
            self.assertEqual(len(calls), 3)
            ready_files = list((root / 'runs').glob('*/ready.json'))
            self.assertEqual(len(ready_files), 1)
            self.assertEqual(json.loads(ready_files[0].read_text())['file_count'], 0)

            # Minor 2: persistent WAITING_TRANSPORT cutoff reports transport stage & error (not "no research originals")
            tr_clock = [0]
            def transport_fail_runner(command, **kwargs):
                out_path = Path(command[command.index('--out') + 1])
                out_path.with_name(out_path.stem + '-error.json').write_text(json.dumps({
                    'stage': 'plan', 'failure_kind': 'bridge_process', 'closedObserved': False, 'exitCode': 1,
                }))
                return subprocess.CompletedProcess(command, 1, b'', b'BRIDGE_TRANSPORT_FAILED_SEE_TRANSPORT_RECEIPT: plan')

            with contextlib.redirect_stdout(io.StringIO()):
                tr_rc = wait_mod.main(
                    [
                        '--bridge-exec', str(root / 'unused'), '--root', str(root / 'tr-runs'),
                        '--method-root', str(root / 'methods'), '--episode', 'ep80',
                        '--air-date', '2026-12-09', '--slot', 'fri',
                    ],
                    wall_now=datetime.datetime.fromisoformat('2026-12-09T15:35:00+08:00'),
                    now=lambda: tr_clock[0],
                    sleep=lambda dt: tr_clock.__setitem__(0, tr_clock[0] + dt),
                    runner=transport_fail_runner,
                )
            self.assertEqual(tr_rc, 3)
            tr_stopped = json.loads(next((root / 'tr-runs').glob('*.STOPPED.json')).read_text())
            self.assertEqual(tr_stopped['status'], 'STOPPED')
            self.assertIn('transport failed at stage=plan (bridge_process)', tr_stopped['reason'])

            # A-P4-15: wed SOURCE_CHANGED_DURING_READ retries to 16:30 cutoff
            wed_calls = []
            wed_clock = [0]
            def wed_runner(command, **kwargs):
                wed_calls.append(wed_clock[0])
                out_path = Path(command[command.index('--out') + 1])
                out_path.with_name(out_path.stem + '-error.json').write_text(json.dumps({
                    'stage': 'verify', 'closedObserved': True, 'exitCode': 1,
                    'transient_source_drift': 'SOURCE_CHANGED_DURING_READ: ep80/cowork/brief.research.json',
                }))
                return subprocess.CompletedProcess(command, 1, b'', b'FORMAL_READER_FAILED')

            wed_args = [
                '--bridge-exec', str(root / 'unused'), '--root', str(root / 'wed-runs'),
                '--method-root', str(root / 'methods'), '--episode', 'auto',
                '--air-date', '2026-12-09', '--slot', 'wed',
            ]
            with contextlib.redirect_stdout(io.StringIO()):
                wed_rc = wait_mod.main(
                    wed_args,
                    wall_now=datetime.datetime.fromisoformat('2026-12-09T15:35:00+08:00'),
                    now=lambda: wed_clock[0],
                    sleep=lambda dt: wed_clock.__setitem__(0, wed_clock[0] + dt),
                    runner=wed_runner,
                )
            self.assertEqual(wed_rc, 3)
            self.assertEqual(wed_calls, list(range(0, 3300, 300)))


if __name__ == '__main__':
    unittest.main()
