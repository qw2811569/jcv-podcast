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

        def record(ep):
            recorded.append(ep)
            return {'status': 'RECORDED', 'episode': ep}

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

            # Malformed JSON, renamed field, missing field -> saved verbatim + 1 alert naming field
            bad_json = b'{not-json'
            bad_renamed = encoded({**valid_payload('EP88'), 'published_id': 'renamed'})
            del_obj = valid_payload('EP88')
            del del_obj['alt_texts']
            bad_missing = encoded(del_obj)
            # Remove publication_id on renamed payload so it specifically flags publication_id
            renamed_obj = valid_payload('EP88')
            renamed_obj.pop('publication_id')
            renamed_obj['published_id'] = 'renamed'
            bad_renamed = encoded(renamed_obj)

            drive.put_published('ep88', 'friday-published-3.json', bad_json)
            drive.put_published('ep88', 'friday-published-4.json', bad_renamed)
            drive.put_published('ep88', 'friday-published-5.json', bad_missing)
            self.tick(m, c, '2027-01-10T22:04:00+08:00', open_drive, alert, record)
            self.assertEqual((pub_dir / 'friday-published-3.json').read_bytes(), bad_json)
            self.assertEqual((pub_dir / 'friday-published-4.json').read_bytes(), bad_renamed)
            self.assertEqual((pub_dir / 'friday-published-5.json').read_bytes(), bad_missing)
            self.assertEqual(len(alerts), 3)
            self.assertIn('JSON', alerts[0][1])
            self.assertIn('publication_id', alerts[1][1])
            self.assertIn('alt_texts', alerts[2][1])

            # Next poll does not resend alerts for already-saved malformed files
            self.tick(m, c, '2027-01-10T23:05:00+08:00', open_drive, alert, record)
            self.assertEqual(len(alerts), 3)

    def test_triggers_part2_when_pair_complete_and_unrecorded(self):
        with tempfile.TemporaryDirectory() as tmp:
            m, c, drive, alerts, recorded, open_drive, alert, record = self.setup_env(Path(tmp))
            # Pre-seed ep86 source file locally
            ep86_dir = Path(c['received_root']) / 'ep86/cards/published'
            ep86_dir.mkdir(parents=True)
            (ep86_dir / 'friday-published.json').write_bytes(encoded(valid_payload('EP86', published_at='2027-01-03T18:00:00+08:00')))
            # Deliver ep88 reveal file via Drive
            drive.put_published('ep88', 'friday-published.json', encoded(valid_payload('EP88')))
            self.tick(m, c, '2027-01-10T18:00:00+08:00', open_drive, alert, record)
            self.assertEqual(recorded, ['ep86'])

            # Still unrecorded next hour (no new files saved) -> retries Part 2
            self.tick(m, c, '2027-01-10T18:05:00+08:00', open_drive, alert, record)
            self.assertEqual(recorded, ['ep86', 'ep86'])

            # Once ep86 is in biaotai-history.json friday_published_results and no new files arrived -> quiet
            history = Path(c['podcast_dir']) / 'tools/biaotai-history.json'
            history.parent.mkdir(parents=True, exist_ok=True)
            history.write_text(json.dumps({
                'schema_version': 1,
                'weeks': [],
                'friday_published_results': [{'episode': 'EP86'}],
            }))
            self.tick(m, c, '2027-01-10T18:10:00+08:00', open_drive, alert, record)
            self.assertEqual(recorded, ['ep86', 'ep86'])

            # New -2.json for ep88 arrives -> triggers Part 2 again (post-ledger drift check)
            drive.put_published('ep88', 'friday-published-2.json', encoded(valid_payload('EP88', publication_id='pub-2')))
            self.tick(m, c, '2027-01-10T19:01:00+08:00', open_drive, alert, record)
            self.assertEqual(recorded, ['ep86', 'ep86', 'ep86'])

    def test_triggers_part2_when_next_friday_cancelled(self):
        with tempfile.TemporaryDirectory() as tmp:
            episodes = {
                'ep86': {'episode': 86, 'air_date': '2027-01-01', 'slot_type': 'fri', 'status': 'published'},
                'ep88': {'episode': 88, 'air_date': '2027-01-08', 'slot_type': 'fri', 'status': 'cancelled'},
            }
            m, c, drive, alerts, recorded, open_drive, alert, record = self.setup_env(Path(tmp), episodes=episodes, active='ep88')
            ep86_dir = Path(c['received_root']) / 'ep86/cards/published'
            ep86_dir.mkdir(parents=True)
            (ep86_dir / 'friday-published.json').write_bytes(encoded(valid_payload('EP86', published_at='2027-01-03T18:00:00+08:00')))
            # Window for ep86 is Sun 2027-01-03 18:00 -> Fri 2027-01-08 13:35
            self.tick(m, c, '2027-01-05T10:00:00+08:00', open_drive, alert, record)
            self.assertEqual(recorded, ['ep86'])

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
            self.assertFalse(r2['friday_published']['polled'])
            self.assertTrue(r3['friday_published']['polled'])
            self.assertEqual(len(attempts), 2)

    def test_m5_format_alert_retries_after_send_failed(self):
        with tempfile.TemporaryDirectory() as tmp:
            m, c, drive, alerts, recorded, open_drive, alert, record = self.setup_env(Path(tmp))
            drive.put_published('ep88', 'friday-published.json', b'{bad-json')
            outcomes = iter(['send_failed', 'notified', 'notified'])

            def flaky_alert(title, body):
                alerts.append((title, body))
                return next(outcomes)

            self.tick(m, c, '2027-01-10T18:00:00+08:00', open_drive, flaky_alert, record)
            self.assertEqual(len(alerts), 1)
            # Next tick retries unsent alert even without polling Drive
            self.tick(m, c, '2027-01-10T18:05:00+08:00', open_drive, flaky_alert, record)
            self.assertEqual(len(alerts), 2)
            # Once notified, third tick stays silent
            self.tick(m, c, '2027-01-10T18:10:00+08:00', open_drive, flaky_alert, record)
            self.assertEqual(len(alerts), 2)

    def test_m1_minor_and_m2_code_field_validation(self):
        with tempfile.TemporaryDirectory() as tmp:
            m, *_ = self.setup_env(Path(tmp))
            now = dt.datetime.fromisoformat('2027-01-10T18:00:00+08:00')
            p1 = valid_payload('EP88')
            p1['next'][1].pop('code')
            p1['next'][1]['stock_id'] = '9998'
            errs1 = m.validate_friday_published_bytes(encoded(p1), 'ep88', now)
            self.assertIn('next[1].code 缺失', errs1)

            p2 = valid_payload('EP88')
            p2['next'][1]['code'] = None
            errs2 = m.validate_friday_published_bytes(encoded(p2), 'ep88', now)
            self.assertTrue(any('code 為 null' in e and '測試乙' in e for e in errs2), errs2)

    def test_m3_releases_lock_and_timeout_persists_24h_alert(self):
        with tempfile.TemporaryDirectory() as tmp:
            m, c, drive, alerts, recorded, open_drive, alert, record = self.setup_env(Path(tmp))
            # Seed complete pair for ep86 -> ep88
            for ep, iso in (('ep86', '2027-01-03T18:00:00+08:00'), ('ep88', '2027-01-10T18:00:00+08:00')):
                d = Path(c['received_root']) / ep / 'cards/published'
                d.mkdir(parents=True, exist_ok=True)
                (d / 'friday-published.json').write_bytes(encoded(valid_payload(ep.upper(), published_at=iso)))

            # Receive lock must be released BEFORE record_ledger runs
            lock_free = []

            def check_lock(ep):
                with Path(c['lock_path']).open('a') as lk:
                    fcntl.flock(lk, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    lock_free.append(ep)
                return {'status': 'RECORDED', 'episode': ep}

            self.tick(m, c, '2027-01-10T18:00:00+08:00', open_drive, alert, check_lock)
            self.assertEqual(lock_free, ['ep86'])

            # subprocess uses 180s insurance timeout; TimeoutExpired records first_failed_at and alerts at 24h
            seen_timeouts = []

            def timeout_run(*args, **kwargs):
                seen_timeouts.append(kwargs.get('timeout'))
                raise m.subprocess.TimeoutExpired('node', 180)

            with patch.object(m.subprocess, 'run', side_effect=timeout_run):
                m.run_tick(
                    c, Path(c['podcast_dir']) / 'contract.json',
                    now=dt.datetime.fromisoformat('2027-01-10T18:05:00+08:00'),
                    drive_factory=open_drive, friday_alert=alert,
                )
                self.assertEqual(alerts, [])
                m.run_tick(
                    c, Path(c['podcast_dir']) / 'contract.json',
                    now=dt.datetime.fromisoformat('2027-01-11T18:05:00+08:00'),
                    drive_factory=open_drive, friday_alert=alert,
                )
            self.assertEqual(seen_timeouts, [180, 180])
            self.assertEqual(len(alerts), 1)
            self.assertIn('逾時', alerts[0][1])

            # m1: hour 25 must NOT resend the 24h timeout alert
            with patch.object(m.subprocess, 'run', side_effect=timeout_run):
                m.run_tick(
                    c, Path(c['podcast_dir']) / 'contract.json',
                    now=dt.datetime.fromisoformat('2027-01-11T19:05:00+08:00'),
                    drive_factory=open_drive, friday_alert=alert,
                )
            self.assertEqual(len(alerts), 1)

    def test_r2_m1_partial_download_holds_ledger(self):
        with tempfile.TemporaryDirectory() as tmp:
            m, c, drive, alerts, recorded, open_drive, alert, record = self.setup_env(Path(tmp))
            ep86_dir = Path(c['received_root']) / 'ep86/cards/published'
            ep86_dir.mkdir(parents=True)
            (ep86_dir / 'friday-published.json').write_bytes(encoded(valid_payload('EP86', published_at='2027-01-03T18:00:00+08:00')))
            drive.put_published('ep88', 'friday-published.json', encoded(valid_payload('EP88', publication_id='pub-1')))
            rev2_id = drive.put_published('ep88', 'friday-published-2.json', encoded(valid_payload('EP88', publication_id='pub-2')))
            orig_raw = drive.raw
            fail_rev2 = [True]

            def flaky_raw(meta):
                if fail_rev2[0] and meta['id'] == rev2_id:
                    raise TimeoutError('rev2 download failed')
                return orig_raw(meta)

            drive.raw = flaky_raw
            self.tick(m, c, '2027-01-10T18:00:00+08:00', open_drive, alert, record)
            self.assertEqual(recorded, [])
            # 5 minutes later, still incomplete -> must NOT run old rev1
            self.tick(m, c, '2027-01-10T18:05:00+08:00', open_drive, alert, record)
            self.assertEqual(recorded, [])
            # Next hour, rev2 succeeds -> now ledger runs
            fail_rev2[0] = False
            self.tick(m, c, '2027-01-10T19:00:00+08:00', open_drive, alert, record)
            self.assertEqual(recorded, ['ep86'])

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
            # Re-polling unchanged A does NOT create -4.json
            res4 = self.tick(m, c, '2027-01-10T21:03:00+08:00', open_drive, alert, record)
            self.assertEqual(res4['friday_published']['saved'], [])
            self.assertFalse((pub_dir / 'friday-published-4.json').exists())

    def test_r2_m6_post_ledger_drift_retries_until_notified(self):
        with tempfile.TemporaryDirectory() as tmp:
            m, c, drive, alerts, recorded, open_drive, alert, record = self.setup_env(Path(tmp))
            raw_src = encoded(valid_payload('EP86', published_at='2027-01-03T18:00:00+08:00'))
            raw_rev = encoded(valid_payload('EP88', publication_id='pub-1'))
            for ep, raw in (('ep86', raw_src), ('ep88', raw_rev)):
                d = Path(c['received_root']) / ep / 'cards/published'
                d.mkdir(parents=True, exist_ok=True)
                (d / 'friday-published.json').write_bytes(raw)
            res_dir = Path(c['podcast_dir']) / 'ep86/friday-published'
            res_dir.mkdir(parents=True, exist_ok=True)
            (res_dir / 'result.json').write_text(json.dumps({
                'source_sha256': hashlib.sha256(raw_src).hexdigest(),
                'reveal_sha256': hashlib.sha256(raw_rev).hexdigest(),
            }))
            history = Path(c['podcast_dir']) / 'tools/biaotai-history.json'
            history.parent.mkdir(parents=True, exist_ok=True)
            history.write_text(json.dumps({'schema_version': 1, 'weeks': [], 'friday_published_results': [{'episode': 'EP86'}]}))
            drive.put_published('ep88', 'friday-published-2.json', encoded(valid_payload('EP88', publication_id='pub-2')))
            outcomes = iter([
                {'status': 'POST_LEDGER_DRIFT', 'alert_action': 'send_failed'},
                {'status': 'POST_LEDGER_DRIFT', 'alert_action': 'notified'},
            ])
            calls = []

            def drift_ledger(ep):
                calls.append(ep)
                return next(outcomes)

            self.tick(m, c, '2027-01-10T18:00:00+08:00', open_drive, alert, drift_ledger)
            self.assertEqual(calls, ['ep86'])
            # Retries 5 minutes later after send_failed
            self.tick(m, c, '2027-01-10T18:05:00+08:00', open_drive, alert, drift_ledger)
            self.assertEqual(calls, ['ep86', 'ep86'])
            # Stops retrying once notified
            self.tick(m, c, '2027-01-10T18:10:00+08:00', open_drive, alert, drift_ledger)
            self.assertEqual(calls, ['ep86', 'ep86'])


if __name__ == '__main__':
    unittest.main()
