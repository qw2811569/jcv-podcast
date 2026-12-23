#!/usr/bin/env python3
"""Offline daily consumer tests: real stage/state/validation, fake ASR and Drive."""
from datetime import datetime, timezone
import fcntl
import importlib.util
import json
from pathlib import Path
import io
import socket
import sys
import tempfile
import unittest
import urllib.error
import urllib.request
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('daily_drive', HERE / 'run-postrecord-drive.py')
w = importlib.util.module_from_spec(spec)
spec.loader.exec_module(w)
SRT = '1\n00:00:00,000 --> 00:00:02,000\n大家好，歡迎收聽。\n\n2\n00:00:02,000 --> 00:00:04,000\n今天談營收。\n'.encode()
NOW = datetime(2026, 11, 14, 0, 0, tzinfo=timezone.utc)


class FakeDrive:
    def __init__(self):
        self.files, self.writes = {}, []
        self.corrupt = None
        self.fail = None

    def listing(self, folder):
        assert folder == w.FOLDER
        return [{'id': name, 'title': name} for name in self.files]

    def metadata(self, ident):
        return {'id': ident, 'title': ident, 'parent_ids': [w.FOLDER], 'mime_type': 'text/plain'}

    def raw(self, meta):
        raw = self.files[meta['id']]
        return raw + b'changed' if meta['id'] == self.corrupt else raw

    def put(self, folder, name, raw):
        assert folder == w.FOLDER
        if self.files.get(name) == raw:
            return name
        if name in self.files and name != 'transcript-status.json':
            raise ValueError('DRIVE_CONTENT_CONFLICT:' + name)
        self.files[name] = raw
        self.writes.append(name)
        if self.fail == name:
            raise RuntimeError('provider: connection lost after create')
        return name


class DailyDriveTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='pd-')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / 'podcast'
        self.root.mkdir()
        (self.root / 'tools').symlink_to(HERE, target_is_directory=True)
        (self.root / 'vendor').symlink_to(HERE.parent / 'vendor', target_is_directory=True)
        self.registry = {'ep71': {'episode': 71, 'status': 'published', 'air_date': '2026-11-11'},
                         'ep72': {'episode': 72, 'status': 'in_production', 'air_date': '2026-11-13'}}
        (self.root / 'episode-registry.json').write_text(json.dumps({'episodes': self.registry}))
        self.settings = {'state_root': str(Path(self.temp.name) / 'state'), 'cache_folder_id': w.FOLDER,
            'first_auto_episode': 71, 'python': sys.executable, 'model': '/local/pinned-large-v3', 'model_files': {}}
        self.drive = FakeDrive()
        self.asr_calls, self.download_calls = 0, 0
        self.output = SRT
        self.duration = 4.5

    def rss(self, episodes=(71, 72)):
        items = ''.join(f'<item><title>EP.{n}｜離線測試</title><guid>{n}</guid>'
            '<pubDate>Fri, 13 Nov 2026 12:00:00 +0000</pubDate>'
            f'<enclosure url="https://audio.example.test/ep{n}.mp3"/></item>' for n in episodes)
        return ('<rss><channel>' + items + '</channel></rss>').encode()

    def download(self, url, output, limit):
        self.download_calls += 1
        output.write_bytes(b'fake audio bytes')

    def transcribe(self, audio, output, **kwargs):
        self.asr_calls += 1
        # ASR receives the native lock fd, just as the production subprocess does.
        self.assertGreaterEqual(kwargs['lock_fd'], 0)
        output.write_bytes(self.output)

    def run_tick(self, **kwargs):
        return w.tick(self.root, self.settings, self.drive, now=NOW, rss_bytes=kwargs.pop('rss_bytes', self.rss()),
            transcribe=kwargs.pop('transcribe', self.transcribe), download=self.download,
            probe=lambda *_: self.duration, **kwargs)

    def test_normal_scan_backfills_71_72_and_replay_skips_all_asr_and_writes(self):
        report = self.run_tick()
        self.assertEqual(report['status'], 'complete', report)
        self.assertEqual(report['checked_episodes'], ['ep71', 'ep72'])
        self.assertEqual([r['result'] for r in report['results']], ['新交', '新交'])
        self.assertEqual(self.asr_calls, 2)
        for ep in ('ep71', 'ep72'):
            for name in w.file_names(ep)[:2]:
                meta = json.loads(self.drive.files[name + '.meta.json'])
                self.assertEqual(meta['bytes'], len(self.drive.files[name]))
                self.assertEqual(meta['sha256'], w.worker.sha(self.drive.files[name]))
                self.assertEqual(meta['tail_gap_seconds'], 0.5)
                self.assertFalse(meta['production_independent'])
        originals = {n: raw for n, raw in self.drive.files.items() if n != 'transcript-status.json'}
        self.drive.writes.clear()
        again = self.run_tick()
        self.assertEqual([r['result'] for r in again['results']], ['已有', '已有'])
        self.assertEqual(self.asr_calls, 2)
        self.assertEqual(self.download_calls, 2)
        self.assertEqual({n: raw for n, raw in self.drive.files.items() if n != 'transcript-status.json'}, originals)
        self.assertEqual(set(self.drive.writes), {'transcript-status.json'})

    def test_missing_audio_is_status_not_an_asr_failure(self):
        report = self.run_tick(rss_bytes=self.rss((71,)))
        self.assertEqual([r['result'] for r in report['results']], ['新交', '沒音檔'])
        self.assertEqual(self.asr_calls, 1)
        self.assertNotIn('ep72-audio.srt', self.drive.files)

    def test_empty_and_whitespace_transcripts_never_upload(self):
        for raw in (b'', b'\n\n', b'1\n00:00:00,000 --> 00:00:04,000\n   \n'):
            with self.subTest(raw=raw):
                self.output = raw
                result = self.run_tick()
                self.assertTrue(all(r['result'] == '失敗' for r in result['results']))
                self.assertEqual(set(self.drive.files), {'transcript-status.json'})

    def test_valid_utf8_uncertain_glyphs_are_preserved_as_unreviewed_draft(self):
        # Real EP71 ASR emitted two U+FFFD glyphs in otherwise valid SRT.
        self.output = SRT.replace('大家好'.encode(), '大家\ufffd好\ufffd'.encode())
        report = self.run_tick()
        self.assertEqual([r['result'] for r in report['results']], ['新交', '新交'])
        self.assertEqual(self.drive.files['ep71-audio.srt'], self.output)
        self.assertEqual(self.drive.files['ep71-correction-input.txt'].count('\ufffd'.encode()), 2)
        meta = json.loads(self.drive.files['ep71-audio.srt.meta.json'])
        self.assertEqual(meta['replacement_character_count'], 2)
        self.assertEqual(meta['review_status'], 'asr_draft_unreviewed')

    def test_malformed_utf8_still_never_uploads(self):
        self.output = SRT.replace('大家好'.encode(), b'\xff')
        report = self.run_tick()
        self.assertTrue(all(r['error_type'] == 'UnicodeDecodeError' for r in report['results']))
        self.assertEqual(set(self.drive.files), {'transcript-status.json'})

    def test_tail_gap_boundary_and_symmetric_overrun(self):
        for duration in (64, 65):
            with self.subTest(duration=duration):
                self.duration = duration
                report = self.run_tick()
                self.assertTrue(all('TRANSCRIPT_TAIL_GAP' in r['error'] for r in report['results']))
                self.assertEqual(set(self.drive.files), {'transcript-status.json'})
        with self.assertRaisesRegex(ValueError, 'TRANSCRIPT_TAIL_GAP'):
            w.check_tail([{'end': 65}], 4)
        self.assertAlmostEqual(w.check_tail([{'end': 4}], 63.999), 59.999)

    def test_invalid_durations_fail_closed(self):
        for duration in (None, True, 0, -1, float('nan'), float('inf')):
            with self.subTest(duration=duration), self.assertRaises(ValueError):
                w.check_tail([{'end': 4}], duration)

    def test_readback_mismatch_is_failure_and_error_is_in_status(self):
        self.drive.corrupt = 'ep71-audio.srt'
        report = self.run_tick()
        self.assertEqual(report['results'][0]['result'], '失敗')
        self.assertEqual(report['results'][0]['error'], 'DRIVE_READBACK_MISMATCH')
        remote_status = json.loads(self.drive.files['transcript-status.json'])
        self.assertEqual(remote_status, report)
        self.assertEqual(remote_status['attempted_at'], NOW.isoformat())
        self.assertEqual(remote_status['results'][0]['audio_source']['kind'], 'firstory_rss')
        self.assertEqual(remote_status['checked_episodes'], ['ep71', 'ep72'])

    def test_partial_upload_lost_response_reconciles_without_asr_or_duplicate(self):
        self.drive.fail = 'ep71-audio.srt'
        first = self.run_tick()
        self.assertEqual(first['results'][0]['error'], 'provider: connection lost after create')
        self.drive.fail = None
        self.drive.writes.clear()
        again = self.run_tick()
        self.assertEqual([r['result'] for r in again['results']], ['新交', '已有'])
        self.assertEqual(self.asr_calls, 2)
        self.assertNotIn('ep71-audio.srt', self.drive.writes)
        self.assertEqual(len([n for n in self.drive.files if n.startswith('ep71-')]), 4)

    def test_exhausted_asr_retains_budget_and_download(self):
        def fail(*_args, **_kwargs):
            raise RuntimeError('ASR original error: unavailable device')
        for _ in range(3):
            report = self.run_tick(transcribe=fail)
            self.assertEqual(report['results'][0]['error'], 'ASR original error: unavailable device')
        report = self.run_tick(transcribe=fail)
        self.assertEqual(report['results'][0]['error'], 'RETRY_EXHAUSTED:asr')
        self.assertEqual(self.download_calls, 2)
        state = json.loads((Path(self.settings['state_root']) / 'ep71/state.json').read_text())
        self.assertEqual(state['stages']['asr']['attempts'], 3)
        self.assertEqual(len(list((Path(self.settings['state_root']) / 'attempts').glob('*.json'))), 4)

    def test_source_drift_does_not_reset_budget(self):
        def fail(*_args, **_kwargs):
            raise RuntimeError('interrupted engine')
        self.run_tick(transcribe=fail)
        self.settings['model'] = '/different-model'
        report = self.run_tick()
        self.assertIn('SOURCE_CHANGED', report['results'][0]['error'])
        self.assertEqual(self.asr_calls, 0)

    def test_new_rss_audio_source_does_not_reuse_old_qualified_bundle(self):
        self.run_tick()
        changed = self.rss().replace(b'/ep71.mp3', b'/ep71-rerecorded.mp3')
        self.drive.writes.clear()
        report = self.run_tick(rss_bytes=changed)
        self.assertEqual(report['results'][0]['result'], '失敗')
        self.assertIn('SOURCE_CHANGED', report['results'][0]['error'])
        self.assertEqual(report['results'][1]['result'], '已有')
        self.assertEqual(self.asr_calls, 2)
        self.assertEqual(set(self.drive.writes), {'transcript-status.json'})
        # A fresh host without the prior state must reject that old pair too.
        self.settings['state_root'] = str(Path(self.temp.name) / 'fresh-host-state')
        again = self.run_tick(rss_bytes=changed)
        self.assertIn('SOURCE_CHANGED', again['results'][0]['error'])

    def test_audio_drift_during_asr_is_not_repinned_into_new_meta(self):
        def change_audio(audio, output, **kwargs):
            self.transcribe(audio, output, **kwargs)
            audio.write_bytes(b'another recording')
        report = self.run_tick(transcribe=change_audio)
        self.assertTrue(all('OUTPUT_CHANGED' in r['error'] for r in report['results']))
        self.assertEqual(set(self.drive.files), {'transcript-status.json'})

    def test_source_drift_during_asr_stops_before_upload(self):
        real_identify = w.worker.identify
        changed = False
        def identify(path):
            value = real_identify(path)
            return {**value, 'sha256': '0' * 64} if changed and path.name == 'transcribe.py' else value
        def transcribe(*args, **kwargs):
            nonlocal changed
            self.transcribe(*args, **kwargs)
            changed = True
        with patch.object(w.worker, 'identify', side_effect=identify):
            report = self.run_tick(transcribe=transcribe)
        self.assertIn('SOURCE_CHANGED', report['results'][0]['error'])
        self.assertEqual(set(self.drive.files), {'transcript-status.json'})

    def test_remote_payload_drift_never_overwrites(self):
        self.run_tick()
        self.drive.files['ep71-audio.srt'] += b'drift'
        before = dict(self.drive.files)
        self.drive.writes.clear()
        report = self.run_tick()
        self.assertEqual(report['results'][0]['result'], '失敗')
        self.assertEqual(self.drive.files['ep71-audio.srt'], before['ep71-audio.srt'])
        self.assertEqual(set(self.drive.writes), {'transcript-status.json'})

    def test_deleted_remote_payload_does_not_claim_old_receipt_as_new_delivery(self):
        self.run_tick()
        del self.drive.files['ep71-audio.srt']
        result = self.run_tick()
        self.assertIn('DRIVE_DELIVERY_DRIFT', result['results'][0]['error'])
        self.assertNotIn('ep71-audio.srt', self.drive.files)

    def test_unknown_partial_is_retained_without_asr(self):
        self.drive.files['ep71-audio.srt'] = SRT
        result = self.run_tick()
        self.assertEqual(result['results'][0]['error'], 'DRIVE_PARTIAL_WITHOUT_LOCAL_RECEIPT')
        self.assertEqual(self.asr_calls, 1)  # ep72 is independent and still delivered.

    def test_rss_fails_still_uploads_failure_status(self):
        result = self.run_tick(rss_bytes=b'broken xml')
        self.assertEqual(result['status'], 'failed')
        self.assertTrue(result['errors'][0]['error'])
        self.assertEqual(json.loads(self.drive.files['transcript-status.json']), result)
        self.assertEqual(self.asr_calls, 0)

    def test_status_transport_failure_keeps_local_attempt(self):
        self.drive.fail = 'transcript-status.json'
        report = self.run_tick()
        self.assertIn('status_upload_errors', report)
        self.assertTrue(list((Path(self.settings['state_root']) / 'attempts').glob('*.json')))

    def test_interrupted_asr_status_names_only_visited_episodes_and_retry_keeps_budget(self):
        def interrupt(*_args, **_kwargs):
            raise KeyboardInterrupt('injected controller interruption')
        with self.assertRaises(KeyboardInterrupt):
            self.run_tick(transcribe=interrupt)
        status = json.loads(self.drive.files['transcript-status.json'])
        self.assertEqual(status['current_episode'], 'ep71')
        self.assertEqual(status['checked_episodes'], ['ep71'])
        self.assertEqual(status['scheduled_episodes'], ['ep71', 'ep72'])
        state_file = Path(self.settings['state_root']) / 'ep71/state.json'
        self.assertEqual(json.loads(state_file.read_text())['stages']['asr']['attempts'], 1)
        report = self.run_tick()
        self.assertEqual(report['results'][0]['result'], '新交')
        self.assertEqual(json.loads(state_file.read_text())['stages']['asr']['attempts'], 2)

    def test_transport_startup_failure_keeps_local_attempt_before_network(self):
        class UnavailableReader:
            @staticmethod
            def NativeDrive():
                raise RuntimeError('Apps transport unavailable')
        with patch.object(w.adapter, 'load_reader', return_value=UnavailableReader):
            self.drive = w.adapter.TranscriptDrive(Path(self.settings['state_root']) / 'spool')
            report = self.run_tick()
            self.drive.close()
        self.assertEqual(report['status'], 'failed')
        self.assertTrue(all(r['error'] == 'Apps transport unavailable' for r in report['results']))
        local = json.loads((Path(self.settings['state_root']) / 'transcript-status.json').read_text())
        self.assertEqual(local['status_upload_error'], 'Apps transport unavailable')
        self.assertEqual(self.asr_calls, 0)

    def test_rss_backfill_does_not_require_new_registry_entries(self):
        (self.root / 'episode-registry.json').write_text('{"episodes":{}}')
        report = self.run_tick()
        self.assertEqual(report['checked_episodes'], ['ep71', 'ep72'])
        self.assertEqual([r['result'] for r in report['results']], ['新交', '新交'])

    def test_legacy_registry_does_not_hide_first_missing_episode(self):
        (self.root / 'episode-registry.json').write_text('{"episodes":{"ep69":{"episode":69,"status":"published","air_date":"2026-11-01"}}}')
        result = self.run_tick(rss_bytes=self.rss((69,)))
        self.assertEqual(result['checked_episodes'], ['ep71'])
        self.assertEqual(result['results'][0]['result'], '沒音檔')

    def test_ambiguous_rss_never_downloads_that_episode(self):
        report = self.run_tick(rss_bytes=self.rss((71, 71, 72)))
        self.assertEqual(report['results'][0]['error'], 'RSS_EPISODE_AMBIGUOUS:ep71')
        self.assertEqual(self.download_calls, 1)

    def test_global_lock_does_not_run_duplicate(self):
        state = Path(self.settings['state_root'])
        state.mkdir()
        with (state / 'worker.lock').open('w') as stream:
            fcntl.flock(stream, fcntl.LOCK_EX)
            self.assertEqual(self.run_tick(), {'status': 'BUSY'})
        self.assertEqual(self.asr_calls, 0)

    def test_invalid_configuration_refuses_before_any_drive_write(self):
        for key, value in (('first_auto_episode', 70), ('cache_folder_id', 'other'), ('max_audio_bytes', 0), ('state_root', 'relative')):
            with self.subTest(key=key), self.assertRaises(ValueError):
                w.tick(self.root, {**self.settings, key: value}, self.drive, rss_bytes=self.rss())
        self.assertFalse(self.drive.writes)

    # ---- JP-81：live 失敗時改用 last-good.json，並回報來源與抓取時間 ----

    def _run_live_tick(self, feed_fn, *, now=NOW, transcribe=None):
        with patch.object(urllib.request, 'urlopen', side_effect=feed_fn):
            return w.tick(self.root, self.settings, self.drive, now=now, rss_bytes=None,
                transcribe=transcribe or self.transcribe, download=self.download,
                probe=lambda *_: self.duration)

    def _rss_with_dates(self, rows):
        items = ''.join(f'<item><title>EP.{n}｜離線測試</title><guid>{n}</guid>'
            f'<pubDate>{pub}</pubDate>'
            f'<enclosure url="https://audio.example.test/ep{n}.mp3"/></item>' for n, pub in rows)
        return ('<rss><channel>' + items + '</channel></rss>').encode()

    def test_live_fetch_stores_last_good_and_reports_live_source(self):
        xml = self.rss((71, 72))
        fetched_at = datetime(2026, 11, 14, 0, 0, tzinfo=timezone.utc)
        report = self._run_live_tick(lambda *_a, **_k: io.BytesIO(xml), now=fetched_at)
        self.assertEqual(report['status'], 'complete', report)
        self.assertEqual(report['rss_source'], 'live')
        self.assertEqual(report['rss_fetched_at'], fetched_at.isoformat())
        saved = json.loads((self.root / 'data/rss-last-good/last-good.json').read_text())
        self.assertEqual(saved['fetched_at'], fetched_at.isoformat())
        remote_status = json.loads(self.drive.files['transcript-status.json'])
        self.assertEqual(remote_status['rss_source'], 'live')
        self.assertEqual(remote_status['rss_fetched_at'], fetched_at.isoformat())

    def test_outage_uses_last_good_and_reports_source_and_fetched_at(self):
        xml = self.rss((71, 72))
        fetched_at = datetime(2026, 11, 13, 23, 0, tzinfo=timezone.utc)
        rss = w.worker.rss_module(self.root)
        rss.store_last_good(self.root, xml, fetched_at=fetched_at.isoformat())

        for label, side_effect in (
            ('network', lambda *_a, **_k: (_ for _ in ()).throw(urllib.error.URLError('down'))),
            ('http_503', lambda req, **_k: (_ for _ in ()).throw(urllib.error.HTTPError(req.full_url, 503, 'Unavailable', {}, io.BytesIO(b'')))),
            ('html', lambda *_a, **_k: io.BytesIO(b'<html>502 Bad Gateway</html>')),
        ):
            with self.subTest(label=label):
                report = self._run_live_tick(side_effect, now=NOW)
                self.assertEqual(report['status'], 'complete', report)
                self.assertEqual(report['rss_source'], 'last_good')
                self.assertEqual(report['rss_fetched_at'], fetched_at.isoformat())
                remote_status = json.loads(self.drive.files['transcript-status.json'])
                self.assertEqual(remote_status['rss_source'], 'last_good')
                self.assertEqual(remote_status['rss_fetched_at'], fetched_at.isoformat())

    def test_last_good_uses_fetched_at_cutoff_not_now_for_published_check(self):
        xml = self._rss_with_dates([
            (71, 'Fri, 13 Nov 2026 12:00:00 +0000'),
            (72, 'Fri, 13 Nov 2026 23:30:00 +0000'),
        ])
        fetched_at = datetime(2026, 11, 13, 23, 0, tzinfo=timezone.utc)
        rss = w.worker.rss_module(self.root)
        rss.store_last_good(self.root, xml, fetched_at=fetched_at.isoformat())
        # NOW 是 11/14 00:00，晚於 ep72 的 23:30，但存檔抓取當時（23:00）還沒上架
        report = self._run_live_tick(lambda *_a, **_k: (_ for _ in ()).throw(urllib.error.URLError('down')), now=NOW)
        self.assertEqual(report['status'], 'complete', report)
        self.assertEqual(report['rss_source'], 'last_good')
        by_ep = {r['episode']: r for r in report['results']}
        self.assertEqual(by_ep['ep71']['result'], '新交')
        self.assertEqual(by_ep['ep72']['result'], '沒音檔')

    def test_last_good_missing_episode_is_no_audio_not_guessed(self):
        fetched_at = datetime(2026, 11, 13, 23, 0, tzinfo=timezone.utc)
        rss = w.worker.rss_module(self.root)
        rss.store_last_good(self.root, self.rss((71,)), fetched_at=fetched_at.isoformat())
        report = self._run_live_tick(lambda *_a, **_k: (_ for _ in ()).throw(urllib.error.URLError('down')), now=NOW)
        self.assertEqual(report['status'], 'complete', report)
        by_ep = {r['episode']: r for r in report['results']}
        self.assertEqual(by_ep['ep71']['result'], '新交')
        self.assertEqual(by_ep['ep72']['result'], '沒音檔')
        self.assertNotIn('ep72-audio.srt', self.drive.files)

    def test_outage_without_last_good_or_http_404_records_error(self):
        # 沒有存檔 + 斷線
        report = self._run_live_tick(lambda *_a, **_k: (_ for _ in ()).throw(urllib.error.URLError('down')), now=NOW)
        self.assertEqual(report['status'], 'failed')
        self.assertTrue(report['errors'])
        self.assertEqual(self.asr_calls, 0)

        # 有存檔但回 404 / 403：不退回存檔
        fetched_at = datetime(2026, 11, 13, 23, 0, tzinfo=timezone.utc)
        rss = w.worker.rss_module(self.root)
        rss.store_last_good(self.root, self.rss((71, 72)), fetched_at=fetched_at.isoformat())
        for code in (404, 403):
            with self.subTest(code=code):
                report = self._run_live_tick(
                    lambda req, c=code, **_k: (_ for _ in ()).throw(urllib.error.HTTPError(req.full_url, c, f'Status {c}', {}, io.BytesIO(b''))),
                    now=NOW,
                )
                self.assertEqual(report['status'], 'failed')
                self.assertIn(f'HTTP {code}', report['errors'][0]['error'])
                self.assertEqual(self.asr_calls, 0)

    def test_round1_last_good_then_round2_live_never_triggers_source_changed(self):
        xml = self.rss((71, 72))
        fetched_at = datetime(2026, 11, 13, 23, 0, tzinfo=timezone.utc)
        rss = w.worker.rss_module(self.root)
        rss.store_last_good(self.root, xml, fetched_at=fetched_at.isoformat())

        # 第一輪用存檔：ep71 ASR 失敗留待續跑、ep72 交付完成
        calls = {'n': 0}
        def partial_asr(audio, output, **kwargs):
            calls['n'] += 1
            if 'ep71' in str(audio):
                raise RuntimeError('transient asr failure')
            self.transcribe(audio, output, **kwargs)

        round1 = self._run_live_tick(
            lambda *_a, **_k: (_ for _ in ()).throw(urllib.error.URLError('down')),
            now=NOW,
            transcribe=partial_asr,
        )
        self.assertEqual(round1['rss_source'], 'last_good')
        r1 = {r['episode']: r for r in round1['results']}
        self.assertEqual(r1['ep71']['result'], '失敗')
        self.assertEqual(r1['ep72']['result'], '新交')

        # 第二輪 live 連上且內容相同：ep71 順利續跑新交、ep72 順利辨識為已有，皆無 SOURCE_CHANGED
        round2 = self._run_live_tick(lambda *_a, **_k: io.BytesIO(xml), now=NOW)
        self.assertEqual(round2['status'], 'complete', round2)
        self.assertEqual(round2['rss_source'], 'live')
        r2 = {r['episode']: r for r in round2['results']}
        self.assertEqual(r2['ep71']['result'], '新交')
        self.assertEqual(r2['ep72']['result'], '已有')
        self.assertEqual(r1['ep72']['audio_source'], r2['ep72']['audio_source'])
        for ep in ('ep71', 'ep72'):
            self.assertNotIn('SOURCE_CHANGED', str(r2[ep].get('error') or ''))


class AdapterTest(unittest.TestCase):
    def test_native_text_error_is_preserved(self):
        class Reader:
            thread_id = 'offline'
            def listing(self, folder):
                return {'files': []}
            def rpc(self, method, params, timeout):
                return {'isError': True, 'content': [{'type': 'text', 'text': '403 PERMISSION_DENIED: missing Drive write scope'}]}
        reader = Reader()
        reader.client = reader
        with tempfile.TemporaryDirectory(prefix='pe-') as temp:
            transport = w.adapter.TranscriptDrive(Path(temp), reader=reader)
            with self.assertRaisesRegex(RuntimeError, '^403 PERMISSION_DENIED: missing Drive write scope$'):
                transport.put(w.FOLDER, 'ep71-audio.srt', SRT)

    def test_adapter_limits_scope_and_does_fresh_readback(self):
        with tempfile.TemporaryDirectory(prefix='pa-') as temp:
            fake = FakeDrive()
            fake.thread_id = 'offline'
            fake.client = fake
            fake.close = lambda: None
            original_listing = fake.listing
            fake.listing = lambda folder: {'files': original_listing(folder)}
            events = []
            def rpc(method, params, timeout):
                events.append((method, params))
                args = params['arguments']
                name = args.get('file_name', args.get('fileId'))
                fake.files[name] = Path(args['file_uri']).read_bytes()
                return {'structuredContent': {'id': name}}
            fake.rpc = rpc
            transport = w.adapter.TranscriptDrive(Path(temp), reader=fake)
            transport.put(w.FOLDER, 'ep71-audio.srt', SRT)
            self.assertEqual(len(events), 1)
            transport.put(w.FOLDER, 'ep71-audio.srt', SRT)
            self.assertEqual(len(events), 1)
            with self.assertRaisesRegex(ValueError, 'DRIVE_CONTENT_CONFLICT'):
                transport.put(w.FOLDER, 'ep71-audio.srt', b'other')
            for folder, name in ((w.FOLDER, 'ep70-audio.srt'), ('other', 'ep71-audio.srt'), (w.FOLDER, 'registry.json')):
                with self.assertRaises(ValueError):
                    transport.put(folder, name, b'denied')
            transport.put(w.FOLDER, 'transcript-status.json', b'{"a":1}')
            transport.put(w.FOLDER, 'transcript-status.json', b'{"a":2}')
            self.assertEqual(events[-1][1]['tool'], 'google_drive.update_file')
            self.assertEqual(events[-1][1]['arguments']['fileId'], 'transcript-status.json')
            fake.corrupt = 'ep72-audio.srt'
            with self.assertRaisesRegex(ValueError, 'DRIVE_READBACK_MISMATCH'):
                transport.put(w.FOLDER, 'ep72-audio.srt', SRT)
            self.assertTrue(all(e[0] == 'mcpServer/tool/call' for e in events))
            self.assertTrue(all(e[1]['tool'] in ('google_drive.upload_file', 'google_drive.update_file') for e in events))


class RuntimeTest(unittest.TestCase):
    def test_drive_has_its_own_enable_and_model_source_pins_without_notion(self):
        with tempfile.TemporaryDirectory(prefix='pr-') as temp:
            repo = Path(temp)
            model = repo / 'model'
            model.mkdir()
            model_files = {}
            for name in ('config.json', 'model.bin', 'tokenizer.json'):
                (model / name).write_bytes(b'local model fixture')
                model_files[name] = w.worker.identify(model / name)['sha256']
            config = {'mode': 'production-vm', 'writerHost': 'Mac-mini', 'recordingNotionWriter': 'claude-app',
                'postrecord': {'enabled': False, 'notion_append_enabled': False},
                'postrecord_drive': {'enabled': True, 'python': sys.executable,
                    'model': str(model), 'model_files': model_files}}
            config_file = repo / '.podcast-local.json'
            config_file.write_bytes(w.worker.encoded(config))
            names = set(w.worker.REQUIRED_SOURCES) | {'tools/run-postrecord-drive.py',
                'tools/lib/transcript-drive-adapter.py', 'tools/lib/drive-native-adapter.py',
                'tools/lib/drive-session/readonly-apps-client.py'}
            pins = []
            for name in sorted(names):
                file = repo / 'podcast' / name
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(b'source fixture')
                pins.append({'path': 'podcast/' + name, 'sha256': w.worker.identify(file)['sha256']})
            manifest = repo / 'deploy/vm-runtime-manifest.json'
            manifest.parent.mkdir()
            manifest.write_bytes(w.worker.encoded({'schema': 'podcast-vm-runtime/v1', 'files': pins}))
            env = {'PODCAST_VM_CONFIG_SHA256': w.worker.identify(config_file)['sha256'],
                'PODCAST_VM_MANIFEST_SHA256': w.worker.identify(manifest)['sha256']}
            self.assertEqual(w.worker.verify_runtime(repo, target='drive', hostname='Mac-mini', env=env), config['postrecord_drive'])
            with self.assertRaisesRegex(ValueError, 'POSTRECORD_NOT_CONFIGURED'):
                w.worker.verify_runtime(repo, hostname='Mac-mini', env=env)
            for bad_host in ('jcv-code-dev', 'jcv-dev'):
                with self.assertRaisesRegex(ValueError, 'WRITER_HOST_MISMATCH'):
                    w.worker.verify_runtime(repo, target='drive', hostname=bad_host, env=env)
            with self.assertRaisesRegex(ValueError, 'CONFIG_PIN_MISMATCH'):
                w.worker.verify_runtime(repo, target='drive', hostname='Mac-mini', env={})
            (model / 'model.bin').write_bytes(b'drift')
            with self.assertRaisesRegex(ValueError, 'LOCAL_MODEL_PIN_MISMATCH'):
                w.worker.verify_runtime(repo, target='drive', hostname='Mac-mini', env=env)
            (model / 'model.bin').write_bytes(b'local model fixture')
            missing = [p for p in pins if not p['path'].endswith('transcript-drive-adapter.py')]
            manifest.write_bytes(w.worker.encoded({'schema': 'podcast-vm-runtime/v1', 'files': missing}))
            env['PODCAST_VM_MANIFEST_SHA256'] = w.worker.identify(manifest)['sha256']
            with self.assertRaisesRegex(ValueError, 'POSTRECORD_DRIVE_SOURCE_PINS_REQUIRED'):
                w.worker.verify_runtime(repo, target='drive', hostname='Mac-mini', env=env)
            manifest.write_bytes(w.worker.encoded({'schema': 'podcast-vm-runtime/v1', 'files': pins}))
            env['PODCAST_VM_MANIFEST_SHA256'] = w.worker.identify(manifest)['sha256']
            (repo / 'podcast/tools/run-postrecord-drive.py').write_bytes(b'drift')
            with self.assertRaisesRegex(ValueError, 'SOURCE_PIN_MISMATCH'):
                w.worker.verify_runtime(repo, target='drive', hostname='Mac-mini', env=env)


if __name__ == '__main__':
    unittest.main()
