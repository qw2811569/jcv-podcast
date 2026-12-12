#!/usr/bin/env python3
"""JP-38 regression tests for drive-feed Batch 1 input tolerance and Notification Option 1."""
import sys
sys.dont_write_bytecode = True
import os as _os, tempfile as _tempfile
_os.environ['HOME'] = _tempfile.mkdtemp(prefix='jp38-test-home-')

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


def _load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


fr = _load('jp38_formal_reader', TOOLS / 'lib/drive-session/formal-reader.py')
fs_mod = _load('jp38_feed_status', TOOLS / 'lib/feed-status.py')
wds = _load('jp38_wait_drive_session', TOOLS / 'wait-drive-session.py')
dc = _load('jp38_drive_cycle', TOOLS / 'drive-cycle.py')
dc.DRIVE_API_BASE = 'http://127.0.0.1:9'
dbr = _load('jp38_drive_batch_receipt', TOOLS / 'drive-batch-receipt.py')
dbr.DRIVE_API_BASE = 'http://127.0.0.1:9'

sha = lambda raw: hashlib.sha256(raw).hexdigest()


def _put(root, rel, data):
    raw = data if isinstance(data, (bytes, bytearray)) else (
        data.encode('utf-8') if isinstance(data, str) else (json.dumps(data, ensure_ascii=False, indent=2) + '\n').encode('utf-8'))
    p = root / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(raw)
    return raw


def _collect_local(root, request, *, mac_local=False):
    class Response:
        def __init__(self, value):
            self.value = value
        def __enter__(self):
            return self
        def __exit__(self, *_):
            pass
        def read(self):
            return self.value.encode()

    if mac_local:
        with patch.object(fr, 'source_context', return_value=({'kind': fr.MAC_LOCAL, 'host_uuid_sha256': 'a'*64, 'volume_uuid_sha256': 'b'*64, 'root': str(root)}, root)), \
                patch.object(fr, 'open_original', side_effect=lambda _r, path, _m: path.open('rb')):
            return fr.collect(request, mac_local=True)
    with patch.object(fr, 'ROOT', root), \
            patch.object(fr.urllib.request, 'urlopen', side_effect=lambda req, timeout: Response(fr.IDENTITY[req.full_url.split('/computeMetadata/v1/')[1]])):
        return fr.collect(request, mac_local=False)


def _base_friday_tree(root, *, prev_published=None):
    reg = {
        'active_episode': 'ep68',
        'episodes': {
            'ep68': {'episode': 68, 'air_date': '2026-10-30', 'slot_type': 'fri', 'status': 'in_production', 'previous_published_episode': 'ep66'},
            'ep66': {'episode': 66, 'air_date': '2026-10-23', 'slot_type': 'fri', 'status': 'published'},
        },
    }
    _put(root, 'episode-registry.json', reg)
    if prev_published is not None:
        _put(root, 'ep66/published-calls.json', prev_published)
    else:
        _put(root, 'ep66/published-calls.json', {'episode': 'EP66', 'source': 'legacy'})
    _put(root, 'ep66/deliverables.json', {'artifacts': {'weekly_taiwan_watch': {'html': '每週台股大小事/EP66-cards.html', 'images': ['每週台股大小事/EP66-cards-01.png']}}})
    _put(root, 'ep66/每週台股大小事/EP66-cards.html', b'<html>cards</html>')
    _put(root, 'ep66/每週台股大小事/EP66-cards-01.png', b'\x89PNG\r\n\x1a\n')
    _put(root, 'ep68/下週族群風向/card-data.json', {'episode': 'ep68'})
    font = b'\x00\x01font'
    _put(root, 'vendor/fonts/Gloock-Regular.ttf', font)
    _put(root, 'vendor/fonts/SOURCE.json', {'files': [{'file': 'Gloock-Regular.ttf', 'sha256': sha(font)}]})


class FormalReaderAndSessionBatch1Test(unittest.TestCase):
    def test_a_p4_01_02_03_c_p4_01_uppercase_appledouble_brief_writing_and_pptx(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            _base_friday_tree(root)
            pdf_raw = _put(root, 'ep68/editorial-intake-sources/NOTE.PDF', b'%PDF-1.4\n')
            _put(root, 'ep68/editorial-intake-sources/._NOTE.PDF', b'appledouble')
            _put(root, 'ep68/editorial-intake-sources/._hidden.json', b'{"hidden":true}')
            _put(root, 'ep68/UPPER-DATA.JSON', {'ok': True})
            _put(root, 'ep68/cowork/brief.writing.json', b'{broken-json')
            _put(root, 'ep68/cowork/brief.research.json', {
                'episode': 'ep68',
                'air_date': '2026-10-30',
                'slot_type': 'fri',
                'phase': 'research',
                'required_inputs': [
                    {'path': 'ep68/editorial-intake-sources/NOTE.PDF', 'bytes': len(pdf_raw), 'sha256': sha(pdf_raw)},
                    {'path': 'ep68/slides/deck.PPTX', 'bytes': 123, 'sha256': 'c'*64},
                ],
                'extra_bad_paths': [
                    {'path': 'ep68\\bad.json'},
                    {'path': 'ep68/sub/.hidden.json'},
                    {'path': 'ep68/bad\x01ctrl.json'},
                    {'path': 'ep68/slides/legacy.ppt'},
                ],
                'follow_upper': {'path': 'ep68/UPPER-DATA.JSON'},
            })
            snap = _collect_local(root, {'episode': 'auto', 'air_date': '2026-10-30', 'slot': 'fri', 'require_active': True}, mac_local=True)
            paths = {r['path'] for r in snap['files']}
            self.assertIn('ep68/editorial-intake-sources/NOTE.PDF', paths)
            self.assertIn('ep68/UPPER-DATA.JSON', paths)
            self.assertNotIn('ep68/editorial-intake-sources/._NOTE.PDF', paths)
            self.assertNotIn('ep68/editorial-intake-sources/._hidden.json', paths)
            self.assertIn('ep68/cowork/brief.writing.json:invalid', snap['gaps'])
            self.assertIn('ep68/slides/deck.PPTX:unsupported_format', snap['gaps'])
            self.assertIn('ep68/slides/legacy.ppt:unsupported_format', snap['gaps'])
            self.assertIn('ep68/cowork/brief.research.json:invalid_follow_path', snap['gaps'])

            # A-P4-01: read_source_batch accepts uppercase extensions under mac_local=True
            note_row = next(r for r in snap['files'] if r['path'] == 'ep68/editorial-intake-sources/NOTE.PDF')
            reg_row = next(r for r in snap['files'] if r['path'] == 'episode-registry.json')
            brief_row = next(r for r in snap['files'] if r['path'] == 'ep68/cowork/brief.research.json')
            with patch.object(fr, 'source_context', return_value=({'kind': fr.MAC_LOCAL, 'host_uuid_sha256': 'a'*64, 'volume_uuid_sha256': 'b'*64, 'root': str(root)}, root)), \
                    patch.object(fr, 'open_original', side_effect=lambda _r, path, _m: path.open('rb')):
                batch = fr.read_source_batch({
                    'anchors': [
                        {'path': 'episode-registry.json', 'bytes': reg_row['bytes'], 'sha256': reg_row['sha256']},
                        {'path': 'ep68/cowork/brief.research.json', 'bytes': brief_row['bytes'], 'sha256': brief_row['sha256']},
                    ],
                    'rows': [{'path': note_row['path'], 'bytes': note_row['bytes'], 'sha256': note_row['sha256'], 'offset': 0, 'length': note_row['bytes']}],
                }, mac_local=True)
                self.assertEqual(len(batch['chunks']), 1)
                # B-class: SHA mismatch still fails closed
                with self.assertRaisesRegex(ValueError, 'SOURCE_CHANGED_DURING_READ'):
                    fr.read_source_batch({
                        'anchors': [
                            {'path': 'episode-registry.json', 'bytes': reg_row['bytes'], 'sha256': reg_row['sha256']},
                            {'path': 'ep68/cowork/brief.research.json', 'bytes': brief_row['bytes'], 'sha256': brief_row['sha256']},
                        ],
                        'rows': [{'path': note_row['path'], 'bytes': note_row['bytes'], 'sha256': '0'*64, 'offset': 0, 'length': note_row['bytes']}],
                    }, mac_local=True)

    def test_a_p4_04_and_05_null_nested_dicts_and_uppercase_cards(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            _base_friday_tree(root)
            tx_raw = _put(root, 'ep66/published-transcript.md', b'transcript body\n')
            ev_raw = _put(root, 'ep66/EVIDENCE.JSON', {'ok': 1})
            rc_raw = _put(root, 'ep66/transcript-receipt.json', {'episode_inputs': [{'path': 'ep66/EVIDENCE.JSON', 'bytes': len(ev_raw), 'sha256': sha(ev_raw)}]})
            sel_raw = _put(root, 'ep66/transcript-selection.g1.json', {
                'episode': 'ep66',
                'review_status': 'human_reviewed',
                'selected': {'path': 'ep66/published-transcript.md', 'bytes': len(tx_raw), 'sha256': sha(tx_raw)},
                'provenance': {'transcript_receipt': {'path': 'ep66/transcript-receipt.json', 'bytes': len(rc_raw), 'sha256': sha(rc_raw)}},
            })
            _put(root, 'ep66/transcript-authority.json', {
                'episode': 'ep66', 'generation': 1,
                'selection': {'path': 'ep66/transcript-selection.g1.json', 'sha256': sha(sel_raw)},
            })
            # A-P4-04 null weekly.window; A-P4-05 uppercase card extensions & lowercase ep66- prefix + THUMB skip
            _put(root, 'ep68/weekly-scorecard-delivery.json', {'episode': 'ep68', 'window': None})
            _put(root, 'ep66/deliverables.json', {'artifacts': {'weekly_taiwan_watch': {'html': '每週台股大小事/ep66-UPPER.HTML', 'images': ['每週台股大小事/EP66-PIC.PNG']}}})
            _put(root, 'ep66/每週台股大小事/ep66-UPPER.HTML', b'<html>upper</html>')
            _put(root, 'ep66/每週台股大小事/EP66-PIC.PNG', b'\x89PNG')
            _put(root, 'ep66/每週台股大小事/EP66-THUMB.PNG', b'thumb-skip')
            snap = _collect_local(root, {'episode': 'auto', 'air_date': '2026-10-30', 'slot': 'fri'})
            paths = {r['path'] for r in snap['files']}
            self.assertIn('ep66/EVIDENCE.JSON', paths)
            self.assertIn('ep66/每週台股大小事/ep66-UPPER.HTML', paths)
            self.assertIn('ep66/每週台股大小事/EP66-PIC.PNG', paths)
            self.assertNotIn('ep66/每週台股大小事/EP66-THUMB.PNG', paths)

            # A-P4-04: explicit null in selection/selected/provenance raises structured ValueError, not AttributeError
            _put(root, 'ep66/transcript-authority.json', {'episode': 'ep66', 'generation': 1, 'selection': None})
            with self.assertRaisesRegex(ValueError, 'TRANSCRIPT_SELECTION_PATH_INVALID'):
                _collect_local(root, {'episode': 'auto', 'air_date': '2026-10-30', 'slot': 'fri'})

    def test_prev_published_calls_invalid_or_null_stops_and_notifies(self):
        for payload in (b'{broken-json', b'null'):
            with self.subTest(payload=payload), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                _base_friday_tree(root, prev_published=payload)
                with patch.object(fr, 'source_context', return_value=({'kind': fr.MAC_LOCAL, 'host_uuid_sha256': 'a'*64, 'volume_uuid_sha256': 'b'*64, 'root': str(root)}, root)), \
                        patch.object(fr, 'open_original', side_effect=lambda _r, path, _m: path.open('rb')):
                    with self.assertRaisesRegex(ValueError, '^PREVIOUS_FRIDAY_SNAPSHOT_INVALID$'):
                        fr.collect({'episode': 'auto', 'air_date': '2026-10-30', 'slot': 'fri', 'require_active': True}, mac_local=True)
                    stage = fr.mac_stage('plan', {'episode': 'auto', 'air_date': '2026-10-30', 'slot': 'fri', 'require_active': True})
                    self.assertEqual(stage['error']['reason'], 'PREVIOUS_FRIDAY_SNAPSHOT_INVALID')
                    self.assertFalse(stage['error']['temporary'])

                # Verify end-to-end wait-drive-session + drive-cycle C-P4-08 notification
                run_dir = root / 'run'
                coord = root / 'coord.md'
                state_dir = root / 'state'
                _put(state_dir, 'data/production-notify/telegram-channel.json', {'enabled': True, 'env_file': '/tmp/fake.env'})
                def fake_read(command, **kwargs):
                    out = Path(command[command.index('--out') + 1])
                    stem = Path(str(out)[:-5])
                    Path(f'{stem}-plan.json').write_text(json.dumps({'reason': 'PREVIOUS_FRIDAY_SNAPSHOT_INVALID', 'episode': 'ep68'}) + '\n')
                    Path(f'{stem}-plan-transport.json').write_text(json.dumps({'source_route': wds.MAC_LOCAL, 'closedObserved': True, 'exitCode': 1, 'models': 0, 'external_mutations': 0}) + '\n')
                    Path(f'{stem}-error.json').write_text(json.dumps({
                        'stage': 'plan', 'reason': 'PREVIOUS_FRIDAY_SNAPSHOT_INVALID', 'episode': 'ep68',
                        'air_date': '2026-10-30', 'slot': 'fri', 'temporary': False,
                        'source_route': wds.MAC_LOCAL, 'closedObserved': True, 'exitCode': 1,
                        'models': 0, 'external_mutations': 0,
                        'isolated_output': f'{stem}-plan.json', 'isolated_transport': f'{stem}-plan-transport.json',
                    }) + '\n')
                    return subprocess.CompletedProcess(command, 1, b'', b'PREVIOUS_FRIDAY_SNAPSHOT_INVALID')
                clock = [0.0]
                def adv(dt_sec): clock[0] += dt_sec
                now_utc = datetime.datetime(2026, 10, 30, 7, 35, tzinfo=datetime.timezone.utc)
                with self.assertRaises(SystemExit), contextlib.redirect_stdout(io.StringIO()):
                    wds.main(['--mac-local', '--root', str(run_dir), '--method-root', str(root),
                              '--episode', 'auto', '--air-date', '2026-10-30', '--slot', 'fri'],
                             wall_now=now_utc, now=lambda: clock[0], sleep=adv, runner=fake_read)
                stop_file = run_dir / '2026-10-30-fri-1.STOPPED.json'
                stop_data = json.loads(stop_file.read_text())
                self.assertEqual(stop_data['reason'], 'PREVIOUS_FRIDAY_SNAPSHOT_INVALID')
                sent = []
                def fake_alert_runner(command, **kwargs):
                    sent.append(command[-1])
                    return subprocess.CompletedProcess(command, 0, '{"action":"notified"}', '')
                receipt = dc.alert_slot_outcome({
                    'status': 'STOPPED', 'date': '2026-10-30', 'slot': 'fri', 'feed_number': 1,
                    'stage': 'prepare', 'reason': stop_data['reason'], 'preparation': {'episode': 'ep68'},
                }, coordination=coord, notification_root=state_dir, runner=fake_alert_runner)
                self.assertEqual(receipt['notification']['action'], 'notified')
                self.assertEqual(len(sent), 1)
                self.assertIn('PREVIOUS_FRIDAY_SNAPSHOT_INVALID', sent[0])


class DriveCycleWaiterAndNotificationTest(unittest.TestCase):
    def test_a_p4_10_card_material_rows_uppercase_and_a_p4_11_title_fallback(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            cards_dir = root / 'cards/card-materials/ep80/originals'
            reg_raw = _put(cards_dir, 'episode-registry.json', {'active_episode': 'ep80'})
            png_raw = _put(cards_dir, 'ep80/本週族群榜/EP80-BOARD.PNG', b'\x89PNG')
            cards_manifest = {
                'schema': 'drive-card-materials/v1', 'episode': 'ep80', 'slot': 'wed',
                'air_date': '2026-12-16(Wed)', 'registry_sha256': sha(reg_raw), 'gaps': [],
                'files': [
                    {'source': 'episode-registry.json', 'local_path': str(cards_dir / 'episode-registry.json'),
                     'folder_path': 'card-materials/ep80/originals', 'file_name': 'episode-registry.json',
                     'mime_type': 'application/json', 'bytes': len(reg_raw), 'sha256': sha(reg_raw),
                     'operation': 'upload_or_reuse_exact', 'publish_last': False},
                    {'source': 'ep80/本週族群榜/EP80-BOARD.PNG', 'local_path': str(cards_dir / 'ep80/本週族群榜/EP80-BOARD.PNG'),
                     'folder_path': 'card-materials/ep80/originals/ep80/本週族群榜', 'file_name': 'EP80-BOARD.PNG',
                     'mime_type': 'image/png', 'bytes': len(png_raw), 'sha256': sha(png_raw),
                     'operation': 'upload_or_reuse_exact', 'publish_last': False},
                ],
            }
            cm_raw = _put(cards_dir, 'card-materials-manifest.json', cards_manifest)
            pkt_raw = _put(root, 'session-packet.json', {'episode': 'ep80', 'air_date': '2026-12-16', 'slot': 'wed', 'data_as_of': '2026-12-16', 'phase': 'writing'})
            manifest = {
                'episode': 'ep80', 'card_materials_gaps': [],
                'card_materials': {
                    'episode': 'ep80', 'slot': 'wed', 'folder_path': 'card-materials/ep80/originals',
                    'file_name': 'card-materials-manifest.json', 'mime_type': 'application/json',
                    'publish_last': False, 'operation': 'upload_or_reuse_exact',
                    'local_path': str(cards_dir / 'card-materials-manifest.json'),
                    'bytes': len(cm_raw), 'sha256': sha(cm_raw),
                },
                'files': [
                    {'source': 'episode-registry.json', 'sha256': sha(reg_raw)},
                    {'local_path': str(root / 'session-packet.json'), 'bytes': len(pkt_raw), 'sha256': sha(pkt_raw)},
                ],
            }
            rows, folders, _ = dc.card_material_rows(manifest)
            self.assertEqual(len(rows), 3)
            self.assertIn('card-materials/ep80/originals/ep80/本週族群榜', folders)

            # A-P4-11 check_methods with {"name": None, "title": "editorial-method.md"}
            method_raw = b'# method\n'
            _put(root, 'editorial-method.md', method_raw)
            method_manifest = {
                'files': [],
                'method_candidates': [{
                    'file_name': 'editorial-method.md', 'local_path': str(root / 'editorial-method.md'),
                    'folder_id': dc.METHOD_FOLDER, 'mime_type': 'text/markdown',
                    'bytes': len(method_raw), 'sha256': sha(method_raw),
                    'operation': 'update_existing_id_only_if_raw_sha_differs',
                }],
            }
            class FakeDrive:
                def listing(self, fid):
                    return {'files': [{'id': 'm1', 'name': None, 'title': 'editorial-method.md'}], 'next_page_token': None}
                def metadata(self, fid):
                    return {'id': 'm1', 'name': None, 'title': 'editorial-method.md', 'parent_ids': [dc.METHOD_FOLDER], 'mime_type': 'text/markdown'}
                def raw(self, meta):
                    return method_raw
                def close(self):
                    pass
            with patch.object(dc, 'feed_reader', return_value=FakeDrive()):
                plan = dc.check_methods(method_manifest, root / 'ev')
                self.assertEqual(plan['methods'][0]['operation'], 'reuse')

            # A-P4-11 publish_failure_notice reconciliation with {"name": None, "title": ...}
            state_root = root / 'state'
            _put(state_root, '2026-12-09-wed.json', {
                'date': '2026-12-09', 'slot': 'wed', 'feed_number': 1, 'status': 'STOPPED', 'stage': 'prepare',
                'preparation': {'episode': 'ep79'},
            })
            notice_plan = dc.failure_notice_plan('2026-12-09-wed', json.loads((state_root / '2026-12-09-wed.json').read_text()))
            work = state_root / 'failure-notices/2026-12-09-wed'
            plan_raw = _put(work, 'plan.json', notice_plan)
            binding = {'key': '2026-12-09-wed', 'file_name': 'FEED-FAILURE-EP79-2026-12-09-wed.json', 'sha256': sha(plan_raw)}
            _put(work, 'dispatch.json', {**binding, 'status': 'REQUESTED_UNCONFIRMED'})
            class FakeNoticeReader:
                def listing(self, fid):
                    return {'completeness': 'declared_complete', 'next_page_token': None,
                            'files': [{'id': 'fn1', 'name': None, 'title': binding['file_name']}]}
                def metadata(self, fid):
                    return {'id': 'fn1', 'name': None, 'title': binding['file_name'], 'parent_ids': [dc.INBOX_FOLDER], 'mime_type': 'application/json', 'trashed': False}
                def raw(self, meta):
                    return plan_raw
                def close(self):
                    pass
            notice_res = dc.publish_failure_notice(state_root, '2026-12-09-wed', reader=FakeNoticeReader)
            self.assertEqual(notice_res['status'], 'FAILURE_NOTICE_CONFIRMED')

    def test_a_p4_14_a_p4_15_and_n2_waiter_mac_local_behaviors(self):
        # Test: A-P4-14 null gaps/card_gaps; A-P4-15 Wed SOURCE_CHANGED_DURING_READ retries;
        # N2 proofs: LOCAL_SOURCE_IO_* retries, closedObserved=False stops.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            # 1) A-P4-15 (Wednesday) + A-P4-14 (null gaps) + N2 temporary IO retry -> then READY
            calls = [0]
            def run_retry_then_ok(command, **kwargs):
                calls[0] += 1
                if command[1].endswith('read-drive-formal-inputs.mjs'):
                    out = Path(command[command.index('--out') + 1])
                    stem = Path(str(out)[:-5])
                    if calls[0] == 1:
                        # A-P4-15 Wed SOURCE_CHANGED_DURING_READ
                        reason = 'SOURCE_CHANGED_DURING_READ: ep79/market-pack.json'
                        temp_flag = False
                    elif calls[0] == 2:
                        # N2 proof: LOCAL_SOURCE_IO_EAGAIN retries
                        reason = 'LOCAL_SOURCE_IO_EAGAIN'
                        temp_flag = True
                    else:
                        snap = {'schema': 'drive-formal-snapshot/v1', 'episode': 'ep79', 'at_utc': '2026-12-09T07:40:00Z',
                                'gaps': None, 'card_gaps': None, 'files': []}
                        out.write_text(json.dumps(snap))
                        return subprocess.CompletedProcess(command, 0, b'{}', b'')
                    Path(f'{stem}-plan.json').write_text(json.dumps({'reason': reason, 'episode': 'ep79'}))
                    Path(f'{stem}-plan-transport.json').write_text(json.dumps({'source_route': wds.MAC_LOCAL, 'closedObserved': True, 'exitCode': 1, 'models': 0, 'external_mutations': 0}))
                    Path(f'{stem}-error.json').write_text(json.dumps({
                        'stage': 'plan', 'reason': reason, 'episode': 'ep79', 'air_date': '2026-12-09', 'slot': 'wed',
                        'temporary': temp_flag, 'source_route': wds.MAC_LOCAL, 'closedObserved': True, 'exitCode': 1,
                        'models': 0, 'external_mutations': 0,
                        'isolated_output': f'{stem}-plan.json', 'isolated_transport': f'{stem}-plan-transport.json',
                    }))
                    return subprocess.CompletedProcess(command, 1, b'', reason.encode())
                out_dir = Path(command[command.index('--out') + 1])
                out_dir.mkdir(parents=True, exist_ok=True)
                manifest = out_dir / 'upload-manifest.json'
                manifest.write_text(json.dumps({'episode': 'ep79', 'dryrun': False, 'ready': True, 'status': 'READY', 'core_ready': True, 'gaps': [], 'core_gaps': []}))
                (out_dir / 'readiness.json').write_text(json.dumps({'status': 'READY', 'gaps': None}))
                return subprocess.CompletedProcess(command, 0, b'{}', b'')

            clock = [0.0]
            def adv(dt_sec): clock[0] += dt_sec
            with contextlib.redirect_stdout(io.StringIO()):
                rc = wds.main(['--mac-local', '--root', str(root / 'run-ok'), '--method-root', str(root),
                               '--episode', 'auto', '--air-date', '2026-12-09', '--slot', 'wed'],
                              wall_now=datetime.datetime(2026, 12, 9, 7, 35, tzinfo=datetime.timezone.utc),
                              now=lambda: clock[0], sleep=adv, runner=run_retry_then_ok)
            self.assertEqual(rc, 0)
            self.assertEqual(calls[0], 4)

            # 2) N2 proof: closedObserved=False stops immediately (never retries)
            def run_closed_false(command, **kwargs):
                out = Path(command[command.index('--out') + 1])
                stem = Path(str(out)[:-5])
                Path(f'{stem}-plan.json').write_text(json.dumps({'reason': 'LOCAL_SOURCE_PROCESS_TIMEOUT', 'episode': None}))
                Path(f'{stem}-plan-transport.json').write_text(json.dumps({'source_route': wds.MAC_LOCAL, 'closedObserved': False, 'exitCode': None, 'models': 0, 'external_mutations': 0}))
                Path(f'{stem}-error.json').write_text(json.dumps({
                    'stage': 'plan', 'reason': 'LOCAL_SOURCE_PROCESS_TIMEOUT', 'episode': None, 'air_date': '2026-12-09', 'slot': 'wed',
                    'temporary': False, 'source_route': wds.MAC_LOCAL, 'closedObserved': False, 'exitCode': None,
                    'models': 0, 'external_mutations': 0,
                    'isolated_output': f'{stem}-plan.json', 'isolated_transport': f'{stem}-plan-transport.json',
                }))
                return subprocess.CompletedProcess(command, 1, b'', b'LOCAL_SOURCE_PROCESS_TIMEOUT')

            clock2 = [0.0]
            with self.assertRaises(SystemExit), contextlib.redirect_stdout(io.StringIO()):
                wds.main(['--mac-local', '--root', str(root / 'run-stop'), '--method-root', str(root),
                          '--episode', 'auto', '--air-date', '2026-12-09', '--slot', 'wed'],
                         wall_now=datetime.datetime(2026, 12, 9, 7, 35, tzinfo=datetime.timezone.utc),
                         now=lambda: clock2[0], sleep=lambda s: clock2.__setitem__(0, clock2[0] + s), runner=run_closed_false)
            self.assertTrue((root / 'run-stop/2026-12-09-wed.STOPPED.json').is_file())

    def test_c_p4_08_option1_routing_unmounted_wed_and_ruling2_skip_alerts(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            state_dir = root / 'state-dir'
            formal_root = root / 'fake-formal-volume/runtime/jcv-podcast/podcast'
            unmounted_vol = root / 'missing-volume'
            _put(formal_root, 'data/production-notify/telegram-channel.json', {'enabled': True, 'env_file': '/abs/fake.env'})

            # 1) State dir lacks config, mounted formal root has fake config -> resolves formal_root, writes 0 files there
            with patch.object(fs_mod, '_volume_mounted', return_value=True):
                cfg, source, unmounted = fs_mod.resolve_notification_config(
                    state_dir, formal_fallback=True, formal_volume=root / 'fake-formal-volume',
                    formal_root=formal_root, is_darwin=True)
                self.assertEqual((cfg, source, unmounted), (formal_root, 'formal_root', None))

            # 2) State dir has its own config -> prefers state dir over formal_root
            _put(state_dir, 'data/production-notify/telegram-channel.json', {'enabled': True, 'env_file': '/abs/local.env'})
            with patch.object(fs_mod, '_volume_mounted', return_value=True):
                cfg, source, _ = fs_mod.resolve_notification_config(
                    state_dir, formal_fallback=True, formal_volume=root / 'fake-formal-volume',
                    formal_root=formal_root, is_darwin=True)
                self.assertEqual((cfg, source), (state_dir, 'state'))

            # 3) State dir lacks config and volume unmounted -> no_channel_volume_unmounted + coordination line
            state_unmounted = root / 'state-unmounted'
            coord = root / 'coord.md'
            with patch.object(dc.platform, 'system', return_value='Darwin'), \
                    patch.object(fs_mod, '_volume_mounted', return_value=False), \
                    contextlib.redirect_stderr(io.StringIO()):
                wed_unmounted = dc.alert_slot_outcome({
                    'status': 'STOPPED', 'date': '2026-12-09', 'slot': 'wed',
                    'stage': 'prepare', 'reason': 'FORMAL_MAC_VOLUME_NOT_MOUNTED',
                    'preparation': {'episode': 'ep79'},
                }, coordination=coord, notification_root=state_unmounted, formal_fallback=True,
                   formal_volume=unmounted_vol, formal_root=formal_root)
                self.assertEqual(wed_unmounted['status'], 'WEDNESDAY_FEED_STOPPED')
                self.assertEqual(wed_unmounted['config_source'], 'formal_volume_unmounted')
                self.assertEqual(wed_unmounted['notification']['action'], 'no_channel_volume_unmounted')
                self.assertIn('2026-12-09-wed', coord.read_text())

            # 4) RULING-2 §2: normal optional absences ONLY -> 0 alerts
            sent_messages = []
            def capture_runner(cmd, **kwargs):
                sent_messages.append((cmd[-2], cmd[-1]))
                return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')
            with contextlib.redirect_stderr(io.StringIO()):
                normal_only = dc.alert_slot_outcome({
                    'status': 'DONE', 'date': '2026-12-04', 'slot': 'fri',
                    'preparation': {
                        'episode': 'ep78', 'material_count': 10,
                        'gaps': [
                            '上週預告清單缺件：ep76/每週台股大小事/card-data.json | ep76/event-forward-register.json',
                            'ep78/cowork/brief.writing.json:missing',
                            'card-materials: ep76/每週台股大小事/EP76-01.png: missing/empty original',
                        ],
                    },
                }, coordination=coord, notification_root=state_dir, runner=capture_runner)
                self.assertIsNone(normal_only)
                self.assertEqual(sent_messages, [])

                # Mixed real failures + normal absences -> 1 alert with per-category X/Y counts
                mixed = dc.alert_slot_outcome({
                    'status': 'READY_PARTIAL', 'date': '2026-12-04', 'slot': 'fri',
                    'preparation': {
                        'episode': 'ep78', 'material_count': 9,
                        'gaps': [
                            'ep78/cowork/brief.writing.json:invalid',
                            'ep78/slides/deck.pptx:unsupported_format',
                            '上週預告清單缺件：ep76/card-data.json',
                            'card-materials: ep78/deliverables.json: invalid JSON',
                            'card-materials: ep76/missing.png: missing/empty original',
                        ],
                    },
                }, coordination=coord, notification_root=state_dir, runner=capture_runner)
                self.assertEqual(mixed['status'], 'DRIVE_FEED_SKIP_ALERT')
                self.assertEqual(mixed['categories'], {'research': {'skipped': 2, 'total': 11}, 'card_materials': {'skipped': 1, 'total': 1}})
                self.assertEqual(mixed['normal_missing'], 2)
                self.assertEqual(len(sent_messages), 1)
                self.assertIn('研究原件 2／11', sent_messages[0][1])
                self.assertIn('圖卡材料 1／1', sent_messages[0][1])
                self.assertIn('另有 2 項一般選用檔缺件', sent_messages[0][1])

    def test_c_p3_06_batch_receipt_skips_corrupt_legacy_state_when_latest_done_verified(self):
        with tempfile.TemporaryDirectory() as tmp:
            state_root = Path(tmp) / 'state'
            state_root.mkdir()
            brief_raw = b'{"episode":"ep80"}'
            brief_sha = sha(brief_raw)
            pkt_sha = 'a' * 64
            _put(state_root, '2026-12-11-fri.json', b'{corrupt-legacy-fri')
            _put(state_root, '2026-12-11-fri-1.json', {
                'status': 'DONE', 'date': '2026-12-11', 'slot': 'fri', 'feed_number': 1,
                'upload': {
                    'status': 'DONE', 'episode': 'ep80', 'transport': 'drive-api/v1',
                    'packet_id': dbr.PACKET_ID, 'packet_raw_sha256': pkt_sha,
                    'verified_files': [{'drive_id': 'brief_id', 'sha256': brief_sha, 'readback_sha256': brief_sha}],
                },
            })
            alerts = []
            res = dbr.check_handoff(
                state_root, 'ep80', {'air_date': '2026-12-11', 'slot_type': 'fri'},
                pkt_sha, {'drive_ids': ['brief_id'], 'sha256': brief_sha},
                notify=lambda t, b: alerts.append((t, b)),
            )
            self.assertEqual(res['status'], 'VERIFIED')
            self.assertEqual(res['skipped_feed_states'][0]['key'], '2026-12-11-fri')
            self.assertEqual(len(alerts), 1)
            self.assertIn('狀態檔 1／2', alerts[0][1])

            # Fail closed if newer state key is corrupt or latest DONE check fails
            _put(state_root, '2026-12-11-fri-2.json', b'{corrupt-newer')
            with self.assertRaisesRegex(dbr.BatchError, 'FEED_STATE_JSON_INVALID'):
                dbr.check_handoff(state_root, 'ep80', {'air_date': '2026-12-11', 'slot_type': 'fri'},
                                  pkt_sha, {'drive_ids': ['brief_id'], 'sha256': brief_sha})

    def test_capacity_boundaries_and_80pct_warning(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            reg = {
                'active_episode': 'ep79',
                'episodes': {
                    'ep79': {'episode': 79, 'air_date': '2026-12-09', 'slot_type': 'wed', 'status': 'in_production', 'previous_published_episode': 'ep77'},
                    'ep77': {'episode': 77, 'air_date': '2026-12-02', 'slot_type': 'wed', 'status': 'published'},
                },
            }
            _put(root, 'episode-registry.json', reg)
            req_raw = _put(root, 'ep79/req.json', {'data': 'x' * 4096})
            _put(root, 'ep79/cowork/brief.research.json', {
                'episode': 'ep79', 'air_date': '2026-12-09', 'slot_type': 'wed', 'phase': 'research',
                'required_inputs': [{'path': 'ep79/req.json', 'bytes': len(req_raw), 'sha256': sha(req_raw)}],
            })
            # Compute exact required-input byte total produced by collect() on this fixture
            full = _collect_local(root, {'episode': 'auto', 'air_date': '2026-12-09', 'slot': 'wed'}, mac_local=True)
            budget = full['transport_usage']['research_bytes']
            self.assertEqual(full['transport_usage']['research_limit_bytes'], 256 * 1024 * 1024)
            self.assertFalse(full['transport_usage']['research_warning'])

            # Boundary: MAX_TOTAL - 1 (i.e. used == limit - 1) and == MAX_TOTAL succeed
            for limit in (budget + 1, budget):
                with self.subTest(limit=limit), patch.object(fr, 'MAX_TOTAL', limit):
                    snap = _collect_local(root, {'episode': 'auto', 'air_date': '2026-12-09', 'slot': 'wed'}, mac_local=True)
                    self.assertEqual(snap['transport_usage']['research_bytes'], budget)
                    self.assertTrue(snap['transport_usage']['research_warning'])

            # Boundary: used == limit + 1 fails closed with SOURCE_CAPACITY_EXCEEDED + MiB AND notifies C-P4-08 on Wed & Fri
            with patch.object(fr, 'MAX_TOTAL', budget - 1):
                with self.assertRaisesRegex(ValueError, r'SOURCE_CAPACITY_EXCEEDED: .*MiB'):
                    _collect_local(root, {'episode': 'auto', 'air_date': '2026-12-09', 'slot': 'wed'}, mac_local=True)
                with patch.object(fr, 'source_context', return_value=({'kind': fr.MAC_LOCAL, 'host_uuid_sha256': 'a'*64, 'volume_uuid_sha256': 'b'*64, 'root': str(root)}, root)), \
                        patch.object(fr, 'open_original', side_effect=lambda _r, path, _m: path.open('rb')):
                    stage = fr.mac_stage('plan', {'episode': 'auto', 'air_date': '2026-12-09', 'slot': 'wed', 'require_active': True})
                reason = stage['error']['reason']
                self.assertRegex(reason, r'^SOURCE_CAPACITY_EXCEEDED: .*MiB\)$')
                self.assertFalse(stage['error']['temporary'])

            coord = root / 'coord.md'
            state_dir = root / 'state'
            _put(state_dir, 'data/production-notify/telegram-channel.json', {'enabled': True, 'env_file': '/tmp/fake.env'})
            for slot in ('wed', 'fri'):
                sent = []
                def cap_runner(cmd, **kwargs):
                    sent.append((cmd[-2], cmd[-1]))
                    return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')
                with contextlib.redirect_stderr(io.StringIO()):
                    receipt = dc.alert_slot_outcome({
                        'status': 'STOPPED', 'date': '2026-12-09', 'slot': slot, 'feed_number': 1,
                        'stage': 'prepare', 'reason': reason, 'preparation': {'episode': 'ep79'},
                    }, coordination=coord, notification_root=state_dir, runner=cap_runner)
                self.assertEqual(receipt['notification']['action'], 'notified')
                self.assertEqual(len(sent), 1)
                self.assertIn('SOURCE_CAPACITY_EXCEEDED', sent[0][1])
                self.assertIn('MiB', sent[0][1])

            # 80% threshold checks: exact 80% does not warn; >80% (and 210/256 MiB) warns without stopping
            limit_256 = 256 * 1024 * 1024
            exact_80 = (limit_256 * 4) // 5
            over_80 = exact_80 + 1
            sent_warn = []
            def warn_runner(cmd, **kwargs):
                sent_warn.append((cmd[-2], cmd[-1]))
                return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')

            with contextlib.redirect_stderr(io.StringIO()):
                at_80 = dc.alert_slot_outcome({
                    'status': 'DONE', 'date': '2026-12-04', 'slot': 'fri',
                    'preparation': {
                        'episode': 'ep78', 'material_count': 10, 'gaps': [],
                        'transport_usage': {
                            'research_bytes': exact_80, 'research_limit_bytes': limit_256,
                            'total_bytes': exact_80, 'total_limit_bytes': 352 * 1024 * 1024,
                        },
                    },
                }, coordination=coord, notification_root=state_dir, runner=warn_runner)
                self.assertIsNone(at_80)
                self.assertEqual(sent_warn, [])

                above_80_one = dc.alert_slot_outcome({
                    'status': 'DONE', 'date': '2026-12-04', 'slot': 'fri',
                    'preparation': {
                        'episode': 'ep78', 'material_count': 10, 'gaps': [],
                        'transport_usage': {
                            'research_bytes': over_80, 'research_limit_bytes': limit_256,
                            'total_bytes': over_80, 'total_limit_bytes': 352 * 1024 * 1024,
                        },
                    },
                }, coordination=coord, notification_root=state_dir, runner=warn_runner)
                self.assertEqual(above_80_one['status'], 'DRIVE_FEED_CAPACITY_WARNING')
                self.assertIn('／256 MiB', sent_warn[-1][1])

                warn_210 = dc.alert_slot_outcome({
                    'status': 'DONE', 'date': '2026-12-04', 'slot': 'fri',
                    'preparation': {
                        'episode': 'ep78', 'material_count': 10, 'gaps': [],
                        'transport_usage': {
                            'research_bytes': 210 * 1024 * 1024, 'research_limit_bytes': limit_256,
                            'total_bytes': 210 * 1024 * 1024, 'total_limit_bytes': 352 * 1024 * 1024,
                        },
                    },
                }, coordination=coord, notification_root=state_dir, runner=warn_runner)
                self.assertEqual(warn_210['status'], 'DRIVE_FEED_CAPACITY_WARNING')
                self.assertIn('傳輸量 210／256 MiB', sent_warn[-1][1])

                before = len(sent_warn)
                combined = dc.alert_slot_outcome({
                    'status': 'READY_PARTIAL', 'date': '2026-12-04', 'slot': 'fri',
                    'preparation': {
                        'episode': 'ep78', 'material_count': 9,
                        'gaps': ['ep78/cowork/brief.writing.json:invalid'],
                        'transport_usage': {
                            'research_bytes': 210 * 1024 * 1024, 'research_limit_bytes': limit_256,
                            'total_bytes': 210 * 1024 * 1024, 'total_limit_bytes': 352 * 1024 * 1024,
                        },
                    },
                }, coordination=coord, notification_root=state_dir, runner=warn_runner)
                self.assertEqual(combined['status'], 'DRIVE_FEED_SKIP_ALERT')
                self.assertEqual(len(sent_warn), before + 1)
                self.assertIn('研究原件 1／10', sent_warn[-1][1])
                self.assertIn('傳輸量 210／256 MiB', sent_warn[-1][1])

                # m2: card_bytes > 80% of 96 MiB warns even when research_bytes is small
                card_warn = dc.alert_slot_outcome({
                    'status': 'DONE', 'date': '2026-12-04', 'slot': 'fri',
                    'preparation': {
                        'episode': 'ep78', 'material_count': 10, 'gaps': [],
                        'transport_usage': {
                            'research_bytes': 10 * 1024 * 1024, 'research_limit_bytes': limit_256,
                            'card_bytes': 85 * 1024 * 1024, 'card_limit_bytes': 96 * 1024 * 1024,
                            'total_bytes': 95 * 1024 * 1024, 'total_limit_bytes': 352 * 1024 * 1024,
                        },
                    },
                }, coordination=coord, notification_root=state_dir, runner=warn_runner)
                self.assertEqual(card_warn['status'], 'DRIVE_FEED_CAPACITY_WARNING')
                self.assertIn('圖卡傳輸量 85／96 MiB', sent_warn[-1][1])

    def test_m1_real_build_session_dedup_m1_main_alert_guard_and_m4_font_pin(self):
        # M1 regression: real buildSession() prep output has both X and 'card-materials: snapshot: X'
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            _base_friday_tree(root)
            _put(root, 'ep68/cowork/brief.writing.json', b'{bad-json')
            _put(root, 'ep68/research/OK.PDF', b'%PDF-1.4\n')
            _put(root, 'ep68/cowork/brief.research.json', {
                'episode': 'ep68', 'air_date': '2026-10-30', 'slot_type': 'fri', 'phase': 'research',
                'required_inputs': [{'path': 'ep68/research/OK.PDF', 'bytes': 9, 'sha256': sha(b'%PDF-1.4\n')}],
            })
            # Inject an invalid SHA-256 format font pin (m4) while keeping Gloock absent from files
            _put(root, 'vendor/fonts/SOURCE.json', {'files': [{'file': 'Gloock-Regular.ttf', 'sha256': 'not-a-sha256'}]})
            snap = _collect_local(root, {'episode': 'auto', 'air_date': '2026-10-30', 'slot': 'fri'}, mac_local=True)
            self.assertIn('vendor/fonts/Gloock-Regular.ttf:invalid_pin', snap['card_gaps'])
            snap_file = root / 'snap.json'
            snap_file.write_text(json.dumps(snap))
            out_dir = root / 'pkt'
            node_cmd = (
                f"import fs from 'node:fs';"
                f"import {{ buildSession }} from {(TOOLS / 'prepare-drive-session.mjs').as_uri()!r};"
                f"const res = buildSession({{ snapshot: JSON.parse(fs.readFileSync({str(snap_file)!r})), out: {str(out_dir)!r}, dataAsOf: '2026-10-30', dryrun: false, macLocal: true, deadlineReached: true, formalRoot: {str(root)!r} }});"
                f"console.log(JSON.stringify(res));"
            )
            proc = subprocess.run(['node', '--input-type=module', '-e', node_cmd], capture_output=True, text=True, check=True)
            prep = json.loads(proc.stdout.strip().splitlines()[-1])
            # Confirm buildSession output really contains duplicate snapshot: prefix for brief.writing.json:invalid
            self.assertIn('ep68/cowork/brief.writing.json:invalid', prep['gaps'])
            self.assertIn('card-materials: snapshot: ep68/cowork/brief.writing.json:invalid', prep['gaps'])

            coord = root / 'coord.md'
            state_dir = root / 'state'
            _put(state_dir, 'data/production-notify/telegram-channel.json', {'enabled': True, 'env_file': '/tmp/fake.env'})
            sent = []
            def capture_runner(cmd, **kwargs):
                sent.append((cmd[-2], cmd[-1]))
                return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')
            with contextlib.redirect_stderr(io.StringIO()):
                res = dc.alert_slot_outcome(
                    {'status': prep['status'], 'date': '2026-10-30', 'slot': 'fri', 'preparation': prep},
                    coordination=coord, notification_root=state_dir, runner=capture_runner,
                )
            self.assertEqual(res['status'], 'DRIVE_FEED_SKIP_ALERT')
            # Research counts brief.writing.json:invalid ONCE (1); card_materials counts :invalid_pin + SOURCE.json etc., NOT snapshot: brief.writing.json:invalid!
            self.assertEqual(res['categories']['research']['skipped'], 1)
            self.assertNotIn('card-materials: snapshot: ep68/cowork/brief.writing.json:invalid', sent[0][1])
            self.assertTrue(any('invalid_pin' in g for g in prep['gaps']))

            # m4 direct verification: missing_pin alone does not alert; invalid_pin alerts
            with contextlib.redirect_stderr(io.StringIO()):
                self.assertIsNone(dc.alert_slot_outcome({
                    'status': 'READY_PARTIAL', 'date': '2026-10-30', 'slot': 'fri',
                    'preparation': {'episode': 'ep68', 'material_count': 5, 'gaps': ['card-materials: snapshot: vendor/fonts/Gloock-Regular.ttf:missing_pin']},
                }, coordination=coord, notification_root=state_dir, runner=capture_runner))
                pin_alert = dc.alert_slot_outcome({
                    'status': 'READY_PARTIAL', 'date': '2026-10-30', 'slot': 'fri',
                    'preparation': {'episode': 'ep68', 'material_count': 5, 'gaps': ['card-materials: snapshot: vendor/fonts/Gloock-Regular.ttf:invalid_pin']},
                }, coordination=coord, notification_root=state_dir, runner=capture_runner)
            self.assertEqual(pin_alert['status'], 'DRIVE_FEED_SKIP_ALERT')
            self.assertIn('invalid_pin', sent[-1][1])

            # m1: unexpected exception in alert_slot_outcome does not crash dc.main or swallow result
            stdout, stderr = io.StringIO(), io.StringIO()
            with patch.object(dc, 'require_development_host'), \
                    patch.object(dc, 'no_slot_receipt', return_value=None), \
                    patch.object(dc, 'slot_for', return_value=('2026-12-09', 'wed')), \
                    patch.object(dc, 'execute_slot', return_value={'status': 'DONE', 'date': '2026-12-09', 'slot': 'wed', 'episode': 'ep79'}), \
                    patch.object(dc, 'alert_slot_outcome', side_effect=RuntimeError('boom')), \
                    patch.object(dc, 'after_feed', return_value=None), \
                    contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
                code = dc.main(['--state-root', str(root / 'dc-state'), '--run-root', str(root / 'dc-run')])
            self.assertEqual(code, 0)
            self.assertEqual(json.loads(stdout.getvalue())['status'], 'DONE')
            self.assertIn('SLOT_ALERT_LOCAL_ERROR', stderr.getvalue())


if __name__ == '__main__':
    unittest.main()
