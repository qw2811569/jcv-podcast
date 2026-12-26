#!/usr/bin/env python3
"""Offline tests for Part 1: receiving friday-published*.json in run-drive-receive-tick.py."""
import sys
sys.dont_write_bytecode = True
import datetime as dt
import fcntl
import hashlib
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

TOOLS = Path(__file__).resolve().parent
FOLDER = 'application/vnd.google-apps.folder'


def load_tick():
    spec = importlib.util.spec_from_file_location('receive_tick', TOOLS / 'run-drive-receive-tick.py')
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def load_discover():
    spec = importlib.util.spec_from_file_location('discover_drive', TOOLS / 'discover-drive-deliveries.py')
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def valid_payload(episode='EP88', *, published_at='2027-01-10T18:00:00+08:00', publication_id='pub-1',
                  last=None, next_rows=None):
    return {
        'schema': 'friday-published/v1',
        'episode': episode,
        'platform': 'instagram',
        'publication_id': publication_id,
        'published_at': published_at,
        'caption': '測試甲 9999 平手；測試乙 9998 中；測試丙 9997 失準',
        'alt_texts': ['第1張', '測試甲 平手 測試乙 中 測試丙 失準', '第3張', '第4張'],
        'last': last if last is not None else [
            {'pos': '偷偷埋伏', 'code': '9999', 'name': '測試甲', 'verdict': '平手'},
            {'pos': '追高別上', 'code': '9998', 'name': '測試乙', 'verdict': '中'},
            {'pos': '流出要避', 'code': '9997', 'name': '測試丙', 'verdict': '失準'},
        ],
        'next': next_rows if next_rows is not None else [
            {'pos': '偷偷埋伏', 'code': None, 'name': '空手'},
            {'pos': '追高別上', 'code': '9998', 'name': '測試乙'},
            {'pos': '流出要避', 'code': '9997', 'name': '測試丙'},
            {'pos': '看戲別當佈局', 'code': '9996', 'name': '測試丁'},
        ],
    }


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode('utf-8')


class FakeDrive:
    def __init__(self, outbox_id):
        self.outbox_id = outbox_id
        self.meta = {}
        self.blobs = {}
        self.children = {}
        self.closed = False
        self.opens = 0

    def add(self, ident, title, parent, mime, raw=None):
        self.meta[ident] = {
            'id': ident,
            'title': title,
            'parent_ids': [parent],
            'mime_type': mime,
            'size': len(raw) if raw is not None else 0,
        }
        self.children.setdefault(parent, [])
        if ident not in self.children[parent]:
            self.children[parent].append(ident)
        if raw is not None:
            self.blobs[ident] = raw

    def put_published(self, episode, filename, raw, *, file_id=None):
        ep_id = f'folder-{episode}'
        cards_id = f'folder-{episode}-cards'
        pub_id = f'folder-{episode}-published'
        if ep_id not in self.meta:
            self.add(ep_id, episode, self.outbox_id, FOLDER)
        if cards_id not in self.meta:
            self.add(cards_id, 'cards', ep_id, FOLDER)
        if pub_id not in self.meta:
            self.add(pub_id, 'published', cards_id, FOLDER)
        ident = file_id or f'file-{episode}-{filename}'
        self.add(ident, filename, pub_id, 'application/json', raw)
        return ident

    def listing(self, folder_id, page_token=None):
        ids = self.children.get(folder_id, [])
        return {
            'files': [dict(self.meta[i]) for i in ids],
            'next_page_token': None,
            'complete': True,
            'completeness': 'declared_complete',
        }

    def metadata(self, ident):
        return dict(self.meta[ident])

    def raw(self, meta):
        return self.blobs[meta['id']]

    def close(self):
        self.closed = True


class FridayPublishedReceiveTests(unittest.TestCase):
    def setup_env(self, root, episodes=None, active='ep88'):
        m = load_tick()
        disc = load_discover()
        podcast = root / 'podcast'
        podcast.mkdir(parents=True, exist_ok=True)
        received = podcast / 'data/drive-received'
        state = podcast / 'data/drive-discovery'
        received.mkdir(parents=True, exist_ok=True)
        state.mkdir(parents=True, exist_ok=True)
        if episodes is None:
            episodes = {
                'ep86': {'episode': 86, 'air_date': '2027-01-01', 'slot_type': 'fri', 'status': 'published'},
                'ep87': {'episode': 87, 'air_date': '2027-01-06', 'slot_type': 'wed', 'status': 'published'},
                'ep88': {'episode': 88, 'air_date': '2027-01-08', 'slot_type': 'fri', 'status': 'published'},
            }
        (podcast / 'episode-registry.json').write_text(json.dumps({
            'schema_version': 1,
            'active_episode': active,
            'episodes': episodes,
        }))
        contract = json.loads((TOOLS.parents[1] / 'deploy/drive-candidate-runtime.production.json').read_text())
        contract.update(
            podcast_dir=str(podcast),
            candidate_root=str(podcast / 'data/drive-candidates'),
            received_root=str(received),
            state_root=str(state),
            lock_path=str(podcast / 'data/drive-receive.lock'),
            node_binary='node',
        )
        drive = FakeDrive(disc.OUTBOX_ID)
        alerts = []
        recorded = []

        def open_drive():
            drive.opens += 1
            return drive

        def alert(title, body):
            alerts.append((title, body))
            return 'notified'

        def record():
            recorded.append('pending')
            return {'status': 'PENDING_DONE'}

        return m, contract, drive, alerts, recorded, open_drive, alert, record

    def tick(self, m, contract, iso, open_drive, alert, record):
        now = dt.datetime.fromisoformat(iso)
        return m.run_tick(
            contract,
            Path(contract['podcast_dir']) / 'contract.json',
            now=now,
            drive_factory=open_drive,
            discover=lambda *a: self.fail('regular discover must not run outside window'),
            deliver=lambda *a: self.fail('regular deliver must not run outside window'),
            friday_alert=alert,
            record_ledger=record,
        )

    def test_time_boundaries_and_reminders(self):
        with tempfile.TemporaryDirectory() as tmp:
            m, c, drive, alerts, recorded, open_drive, alert, record = self.setup_env(Path(tmp))
            # Sun 17:59 -> before window, Drive not opened
            res = self.tick(m, c, '2027-01-10T17:59:00+08:00', open_drive, alert, record)
            self.assertEqual(res['status'], 'OUTSIDE_WINDOW')
            self.assertEqual(drive.opens, 0)

            # Sun 18:00 -> opens Drive, missing cards/published folder is NOT an error
            res = self.tick(m, c, '2027-01-10T18:00:00+08:00', open_drive, alert, record)
            self.assertEqual(res['status'], 'OUTSIDE_WINDOW')
            self.assertEqual(drive.opens, 1)
            self.assertEqual(alerts, [])

            # Hourly throttle: 18:59 does NOT open Drive; 19:00 opens Drive
            self.tick(m, c, '2027-01-10T18:59:00+08:00', open_drive, alert, record)
            self.assertEqual(drive.opens, 1)
            self.tick(m, c, '2027-01-10T19:00:00+08:00', open_drive, alert, record)
            self.assertEqual(drive.opens, 2)

            # Mon 11:59 -> no missing reminder yet
            self.tick(m, c, '2027-01-11T11:59:00+08:00', open_drive, alert, record)
            self.assertEqual(alerts, [])

            # Mon 12:00 -> exact reminder once
            self.tick(m, c, '2027-01-11T12:00:00+08:00', open_drive, alert, record)
            self.assertEqual(len(alerts), 1)
            self.assertIn('EP88 週日的貼文還沒交回發出去的那版；還沒發文就不用理', alerts[0][1])

            # Mon 12:05 -> no resend
            self.tick(m, c, '2027-01-11T12:05:00+08:00', open_drive, alert, record)
            self.assertEqual(len(alerts), 1)

            # Tue after ep89 (wed) and ep90 (fri) are registered & active=ep89 -> still checks ep88
            reg_path = Path(c['podcast_dir']) / 'episode-registry.json'
            reg = json.loads(reg_path.read_text())
            reg['active_episode'] = 'ep89'
            reg['episodes']['ep89'] = {'episode': 89, 'air_date': '2027-01-13', 'slot_type': 'wed', 'status': 'in_production'}
            reg['episodes']['ep90'] = {'episode': 90, 'air_date': '2027-01-15', 'slot_type': 'fri', 'status': 'planned'}
            reg_path.write_text(json.dumps(reg))
            res = self.tick(m, c, '2027-01-12T10:00:00+08:00', open_drive, alert, record)
            self.assertEqual(res['friday_published']['episode'], 'ep88')

            # Next Fri 13:34 -> still checks ep88
            res = self.tick(m, c, '2027-01-15T13:34:00+08:00', open_drive, alert, record)
            self.assertEqual(res['friday_published']['episode'], 'ep88')

            # Normal receive windows: Wed 14:00 and Fri 13:35 -> published step does NOT run
            opens_before = drive.opens
            for iso in ('2027-01-13T14:00:00+08:00', '2027-01-15T13:35:00+08:00'):
                normal_calls = []
                res = m.run_tick(
                    c,
                    Path(c['podcast_dir']) / 'contract.json',
                    now=dt.datetime.fromisoformat(iso),
                    drive_factory=open_drive,
                    discover=lambda *a: (normal_calls.append('discover') or {
                        'selection_reason': 'NO_UNAMBIGUOUS_COMPLETE_REVISION',
                        'selected_revision': None,
                        'latest_complete_revision': None,
                        'revisions': [],
                    }),
                    deliver=lambda *a: self.fail('should not deliver'),
                    friday_alert=alert,
                    record_ledger=record,
                )
                self.assertEqual(res['status'], 'NO_LATEST_COMPLETE')
                self.assertEqual(normal_calls, ['discover'])
                self.assertNotIn('friday_published', res)
            self.assertEqual(drive.opens, opens_before + 2)

    def test_ep86_no_missing_reminder_and_cancelled_friday_skipped(self):
        with tempfile.TemporaryDirectory() as tmp:
            episodes = {
                'ep86': {'episode': 86, 'air_date': '2027-01-01', 'slot_type': 'fri', 'status': 'published'},
            }
            m, c, drive, alerts, recorded, open_drive, alert, record = self.setup_env(Path(tmp), episodes=episodes, active='ep86')
            self.tick(m, c, '2027-01-04T12:30:00+08:00', open_drive, alert, record)
            self.assertEqual(alerts, [])

        with tempfile.TemporaryDirectory() as tmp:
            episodes = {
                'ep86': {'episode': 86, 'air_date': '2027-01-01', 'slot_type': 'fri', 'status': 'published'},
                'ep88': {'episode': 88, 'air_date': '2027-01-08', 'slot_type': 'fri', 'status': 'cancelled'},
            }
            m, c, drive, alerts, recorded, open_drive, alert, record = self.setup_env(Path(tmp), episodes=episodes, active='ep88')
            # ep88 is cancelled, so latest aired Friday is ep86 whose window ended 2027-01-08 13:35.
            res = self.tick(m, c, '2027-01-10T18:00:00+08:00', open_drive, alert, record)
            self.assertEqual(res['status'], 'OUTSIDE_WINDOW')
            self.assertEqual(drive.opens, 0)

    def test_lock_busy_skips_cleanly(self):
        with tempfile.TemporaryDirectory() as tmp:
            m, c, drive, alerts, recorded, open_drive, alert, record = self.setup_env(Path(tmp))
            with Path(c['lock_path']).open('a') as lock:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                res = self.tick(m, c, '2027-01-10T18:00:00+08:00', open_drive, alert, record)
            self.assertEqual(res['status'], 'OUTSIDE_WINDOW')
            self.assertEqual(res['friday_published']['status'], 'BUSY')
            self.assertEqual(drive.opens, 0)

    def test_receive_immutable_versioning_and_malformed_alerts(self):
        with tempfile.TemporaryDirectory() as tmp:
            m, c, drive, alerts, recorded, open_drive, alert, record = self.setup_env(Path(tmp))
            raw_v1 = encoded(valid_payload('EP88', publication_id='pub-1'))
            drive.put_published('ep88', 'friday-published.json', raw_v1)
            drive.put_published('ep88', 'other-notes.txt', b'ignored')

            res = self.tick(m, c, '2027-01-10T18:00:00+08:00', open_drive, alert, record)
            pub_dir = Path(c['received_root']) / 'ep88/cards/published'
            self.assertEqual((pub_dir / 'friday-published.json').read_bytes(), raw_v1)
            self.assertFalse((pub_dir / 'other-notes.txt').exists())
            receipt = json.loads((pub_dir / 'receipt.json').read_text())
            self.assertEqual(receipt['files'][0]['name'], 'friday-published.json')
            self.assertEqual(receipt['files'][0]['bytes'], len(raw_v1))
            self.assertEqual(receipt['files'][0]['sha256'], hashlib.sha256(raw_v1).hexdigest())
            self.assertTrue(receipt['files'][0]['received_at'])
            self.assertEqual(res['friday_published']['saved'], ['friday-published.json'])
            self.assertEqual(alerts, [])

            # Same content next hour -> no duplicate file
            res2 = self.tick(m, c, '2027-01-10T19:01:00+08:00', open_drive, alert, record)
            self.assertEqual(res2['friday_published']['saved'], [])
            self.assertFalse((pub_dir / 'friday-published-2.json').exists())

            # Same filename with changed content -> saved as friday-published-2.json; v1 untouched
            raw_v2 = encoded(valid_payload('EP88', publication_id='pub-2'))
            drive.put_published('ep88', 'friday-published.json', raw_v2, file_id='file-ep88-friday-published.json')
            res3 = self.tick(m, c, '2027-01-10T20:02:00+08:00', open_drive, alert, record)
            self.assertEqual(res3['friday_published']['saved'], ['friday-published-2.json'])
            self.assertEqual((pub_dir / 'friday-published.json').read_bytes(), raw_v1)
            self.assertEqual((pub_dir / 'friday-published-2.json').read_bytes(), raw_v2)

            # Re-polling same changed content -> must NOT create -3.json
            res4 = self.tick(m, c, '2027-01-10T21:03:00+08:00', open_drive, alert, record)
            self.assertEqual(res4['friday_published']['saved'], [])
            self.assertFalse((pub_dir / 'friday-published-3.json').exists())

            # Malformed JSON saved verbatim; Python does NOT alert (Node --pending owns format alerts)
            bad_json = b'{not-json'
            drive.put_published('ep88', 'friday-published-3.json', bad_json)
            self.tick(m, c, '2027-01-10T22:04:00+08:00', open_drive, alert, record)
            self.assertEqual((pub_dir / 'friday-published-3.json').read_bytes(), bad_json)
            self.assertEqual(alerts, [])

    def test_calls_pending_only_on_successful_poll_with_lock_released(self):
        with tempfile.TemporaryDirectory() as tmp:
            m, c, drive, alerts, recorded, open_drive, alert, record = self.setup_env(Path(tmp))
            drive.put_published('ep88', 'friday-published.json', encoded(valid_payload('EP88')))
            lock_free = []

            def check_lock():
                with Path(c['lock_path']).open('a') as lk:
                    fcntl.flock(lk, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    lock_free.append(True)
                return {'status': 'PENDING_DONE'}

            self.tick(m, c, '2027-01-10T18:00:00+08:00', open_drive, alert, check_lock)
            self.assertEqual(lock_free, [True])

            # Throttled tick (not polled) does NOT call Node
            self.tick(m, c, '2027-01-10T18:05:00+08:00', open_drive, alert, check_lock)
            self.assertEqual(lock_free, [True])

            # Real subprocess call passes --pending --write and timeout=180
            seen = []

            def fake_run(argv, **kwargs):
                seen.append((argv, kwargs.get('timeout')))
                return type('P', (), {'returncode': 0})()

            with patch.object(m.subprocess, 'run', side_effect=fake_run):
                self.tick(m, c, '2027-01-10T19:01:00+08:00', open_drive, alert, None)
            self.assertEqual(len(seen), 1)
            self.assertIn('--pending', seen[0][0])
            self.assertIn('--write', seen[0][0])
            self.assertEqual(seen[0][1], 180)

    def test_m4_drive_failure_respects_hourly_throttle(self):
        with tempfile.TemporaryDirectory() as tmp:
            m, c, drive, alerts, recorded, open_drive, alert, record = self.setup_env(Path(tmp))
            attempts = []

            def failing_drive():
                attempts.append(1)
                raise TimeoutError('drive unreachable')

            r1 = self.tick(m, c, '2027-01-10T18:00:00+08:00', failing_drive, alert, record)
            r2 = self.tick(m, c, '2027-01-10T18:05:00+08:00', failing_drive, alert, record)
            r3 = self.tick(m, c, '2027-01-10T19:00:00+08:00', failing_drive, alert, record)
            self.assertTrue(r1['friday_published']['polled'])
            self.assertFalse(r1['friday_published']['poll_ok'])
            self.assertFalse(r2['friday_published']['polled'])
            self.assertTrue(r3['friday_published']['polled'])
            self.assertEqual(recorded, [])
            self.assertEqual(len(attempts), 2)

    def test_all_or_nothing_download_saves_nothing_on_failure(self):
        with tempfile.TemporaryDirectory() as tmp:
            m, c, drive, alerts, recorded, open_drive, alert, record = self.setup_env(Path(tmp))
            pub_dir = Path(c['received_root']) / 'ep88/cards/published'
            drive.put_published('ep88', 'friday-published.json', encoded(valid_payload('EP88', publication_id='pub-1')))
            rev2_id = drive.put_published('ep88', 'friday-published-2.json', encoded(valid_payload('EP88', publication_id='pub-2')))
            orig_raw = drive.raw
            fail_rev2 = [True]

            def flaky_raw(meta):
                if fail_rev2[0] and meta['id'] == rev2_id:
                    raise TimeoutError('rev2 download failed')
                return orig_raw(meta)

            drive.raw = flaky_raw
            res1 = self.tick(m, c, '2027-01-10T18:00:00+08:00', open_drive, alert, record)
            self.assertFalse(res1['friday_published']['poll_ok'])
            self.assertFalse(pub_dir.exists())
            self.assertEqual(recorded, [])

            # Next hour, both succeed -> both saved and Node called once
            fail_rev2[0] = False
            res2 = self.tick(m, c, '2027-01-10T19:00:00+08:00', open_drive, alert, record)
            self.assertTrue(res2['friday_published']['poll_ok'])
            self.assertEqual(res2['friday_published']['saved'], ['friday-published.json', 'friday-published-2.json'])
            self.assertEqual(recorded, ['pending'])

    def test_duplicate_filename_on_drive_alerts_and_saves_nothing(self):
        with tempfile.TemporaryDirectory() as tmp:
            m, c, drive, alerts, recorded, open_drive, alert, record = self.setup_env(Path(tmp))
            pub_dir = Path(c['received_root']) / 'ep88/cards/published'
            drive.put_published('ep88', 'friday-published.json', encoded(valid_payload('EP88', publication_id='pub-1')), file_id='file-1')
            drive.put_published('ep88', 'friday-published.json', encoded(valid_payload('EP88', publication_id='pub-2')), file_id='file-2')
            res = self.tick(m, c, '2027-01-10T18:00:00+08:00', open_drive, alert, record)
            self.assertFalse(res['friday_published']['poll_ok'])
            self.assertFalse(pub_dir.exists())
            self.assertEqual(recorded, [])
            self.assertEqual(len(alerts), 1)
            self.assertEqual(alerts[0][1], 'Drive 上有兩個 friday-published.json，請刪掉一個')

    def test_duplicate_published_folders_on_drive_alerts_and_skips_node(self):
        with tempfile.TemporaryDirectory() as tmp:
            m, c, drive, alerts, recorded, open_drive, alert, record = self.setup_env(Path(tmp))
            drive.add('folder-ep88', 'ep88', drive.outbox_id, FOLDER)
            drive.add('folder-ep88-cards', 'cards', 'folder-ep88', FOLDER)
            drive.add('folder-ep88-published-1', 'published', 'folder-ep88-cards', FOLDER)
            drive.add('folder-ep88-published-2', 'published', 'folder-ep88-cards', FOLDER)
            res = self.tick(m, c, '2027-01-10T18:00:00+08:00', open_drive, alert, record)
            self.assertFalse(res['friday_published']['poll_ok'])
            self.assertEqual(res['friday_published']['ledger_runs'], [])
            self.assertEqual(recorded, [])
            self.assertEqual(len(alerts), 1)
            self.assertEqual(alerts[0][1], 'Drive 上的 published 資料夾有兩個或位置不對，請整理成一個')

    def test_r2_m2_a_b_a_reversion_keeps_latest_revision(self):
        with tempfile.TemporaryDirectory() as tmp:
            m, c, drive, alerts, recorded, open_drive, alert, record = self.setup_env(Path(tmp))
            raw_a = encoded(valid_payload('EP88', publication_id='pub-a'))
            raw_b = encoded(valid_payload('EP88', publication_id='pub-b'))
            pub_dir = Path(c['received_root']) / 'ep88/cards/published'
            drive.put_published('ep88', 'friday-published.json', raw_a, file_id='file-ep88-main')
            self.tick(m, c, '2027-01-10T18:00:00+08:00', open_drive, alert, record)
            drive.put_published('ep88', 'friday-published.json', raw_b, file_id='file-ep88-main')
            self.tick(m, c, '2027-01-10T19:01:00+08:00', open_drive, alert, record)
            drive.put_published('ep88', 'friday-published.json', raw_a, file_id='file-ep88-main')
            res3 = self.tick(m, c, '2027-01-10T20:02:00+08:00', open_drive, alert, record)
            self.assertEqual(res3['friday_published']['saved'], ['friday-published-3.json'])
            self.assertEqual((pub_dir / 'friday-published-3.json').read_bytes(), raw_a)
            res4 = self.tick(m, c, '2027-01-10T21:03:00+08:00', open_drive, alert, record)
            self.assertEqual(res4['friday_published']['saved'], [])
            self.assertFalse((pub_dir / 'friday-published-4.json').exists())


if __name__ == '__main__':
    unittest.main()
