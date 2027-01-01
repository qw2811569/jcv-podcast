#!/usr/bin/env python3
"""Isolated end-to-end tests for JP2-2 (W2-5 Part 1) mirror/weekly formalization."""
import sys
sys.dont_write_bytecode = True

import datetime as dt
import hashlib
import http.server
import importlib.util
import io
import json
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import tempfile
import threading
import types
import unittest
from unittest.mock import patch

REPO = Path(__file__).resolve().parents[2]


def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


alert = load_module('mirror_telegram_alert', REPO / 'podcast/tools/lib/mirror_telegram_alert.py')
mirror = load_module('blocked_data_mirror', REPO / 'podcast/tools/blocked-data-mirror.py')
weekly = load_module('weekly_market_materials', REPO / 'podcast/tools/weekly-market-materials.py')
weekly_tests = load_module('dev_channel_weekly_test', REPO / 'podcast/tools/dev-channel-weekly.test.py')
mac_deploy = load_module('mirror_weekly_macos', REPO / 'deploy/mirror_weekly_macos.py')
prepare_mirror = load_module('prepare_blocked_data_mirror', REPO / 'deploy/prepare-blocked-data-mirror.py')
prepare_weekly = load_module('prepare_weekly_market', REPO / 'deploy/prepare-weekly-market.py')

FAKE_TOKEN = '999999:FIXTURE-FAKE-TOKEN-VALUE'
FAKE_CHAT = '-1001234567890'


class FakeTelegramServer:
    """Loopback fake Telegram Bot API server for isolated alert testing."""

    def __init__(self):
        self.requests = []
        self.status = 200
        self.body = {'ok': True, 'result': {'message_id': 1}}
        parent = self

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                length = int(self.headers.get('Content-Length', '0'))
                raw = self.rfile.read(length)
                parent.requests.append({
                    'path': self.path,
                    'payload': json.loads(raw.decode('utf-8')) if raw else None,
                })
                encoded = json.dumps(parent.body).encode('utf-8')
                self.send_response(parent.status)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(encoded)))
                self.end_headers()
                self.wfile.write(encoded)

            def log_message(self, format, *args):
                pass

        self._server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.base_url = f'http://127.0.0.1:{self._server.server_port}'
        self._thread = threading.Thread(target=self._server.serve_forever, daemon=True)
        self._thread.start()

    def close(self):
        self._server.shutdown()
        self._server.server_close()


class TelegramAlertTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.env_file = self.root / 'portfolio-runtime.env'
        self.env_file.write_text(
            f'export TELEGRAM_BOT_TOKEN="{FAKE_TOKEN}"\n'
            f"TELEGRAM_CHAT_ID='{FAKE_CHAT}'\n",
            encoding='utf-8',
        )
        os.chmod(self.env_file, 0o600)
        self.server = FakeTelegramServer()
        self.addCleanup(self.server.close)
        self.env = {
            'PODCAST_ENV_FILE': str(self.env_file),
            'TELEGRAM_API_BASE': self.server.base_url,
        }

    def test_send_dedup_resend_error_retry_and_no_secret_leak(self):
        t0 = dt.datetime(2026, 12, 8, 18, 20, tzinfo=mirror.TAIPEI)
        first = alert.notify_failure(
            self.root,
            job='blocked-data-mirror',
            stage='upload',
            reason='TOKEN_REFRESH_REJECTED',
            detail=f'leaked={FAKE_TOKEN}',
            env=self.env,
            now=t0,
        )
        self.assertEqual(first['action'], 'notified')
        self.assertEqual(len(self.server.requests), 1)
        req = self.server.requests[0]
        self.assertEqual(req['path'], f'/bot{FAKE_TOKEN}/sendMessage')
        self.assertEqual(req['payload']['chat_id'], FAKE_CHAT)
        self.assertIn('blocked-data-mirror', req['payload']['text'])
        self.assertNotIn(FAKE_TOKEN, req['payload']['text'])

        # Within 1 hour: deduplicated
        dup = alert.notify_failure(
            self.root,
            job='blocked-data-mirror',
            stage='upload',
            reason='TOKEN_REFRESH_REJECTED',
            env=self.env,
            now=t0 + dt.timedelta(minutes=59),
        )
        self.assertEqual(dup['action'], 'deduped')
        self.assertEqual(len(self.server.requests), 1)

        # Different error code: not deduplicated
        other = alert.notify_failure(
            self.root,
            job='blocked-data-mirror',
            stage='upload',
            reason='DRIVE_READ_FAILED',
            env=self.env,
            now=t0 + dt.timedelta(minutes=10),
        )
        self.assertEqual(other['action'], 'notified')
        self.assertEqual(len(self.server.requests), 2)

        # After 1 hour: resends
        resend = alert.notify_failure(
            self.root,
            job='blocked-data-mirror',
            stage='upload',
            reason='TOKEN_REFRESH_REJECTED',
            env=self.env,
            now=t0 + dt.timedelta(minutes=60),
        )
        self.assertEqual(resend['action'], 'notified')
        self.assertEqual(len(self.server.requests), 3)

        # Failure does not mark sent and retries immediately on next call
        self.server.status = 500
        self.server.body = {'ok': False, 'description': 'internal error'}
        stderr = io.StringIO()
        with patch('sys.stderr', stderr):
            failed = alert.notify_failure(
                self.root,
                job='weekly-market',
                stage='collect',
                reason='CALENDAR_UNAVAILABLE',
                env=self.env,
                now=t0,
            )
        self.assertEqual((failed['action'], failed['error']), ('send_failed', 'HTTP_500_OK_false'))
        self.assertNotIn(FAKE_TOKEN, stderr.getvalue())

        self.server.status = 200
        self.server.body = {'ok': True}
        retried = alert.notify_failure(
            self.root,
            job='weekly-market',
            stage='collect',
            reason='CALENDAR_UNAVAILABLE',
            env=self.env,
            now=t0 + dt.timedelta(minutes=1),
        )
        self.assertEqual(retried['action'], 'notified')

        log_text = (self.root / 'state/ops-alert/log.jsonl').read_text(encoding='utf-8')
        self.assertNotIn(FAKE_TOKEN, log_text)
        for state_file in (self.root / 'state/ops-alert').glob('*.json'):
            self.assertNotIn(FAKE_TOKEN, state_file.read_text(encoding='utf-8'))

    def test_disabled_missing_credentials_and_invalid_api_base(self):
        disabled = alert.notify_failure(
            self.root,
            job='weekly-market',
            stage='collect',
            reason='ERR',
            env={**self.env, 'PODCAST_DISABLE_TELEGRAM_ALERT': '1'},
        )
        self.assertEqual(disabled['action'], 'disabled')

        stderr = io.StringIO()
        with patch('sys.stderr', stderr):
            missing = alert.notify_failure(
                self.root,
                job='weekly-market',
                stage='collect',
                reason='ERR',
                env={'PODCAST_ENV_FILE': str(self.root / 'missing.env'), 'TELEGRAM_API_BASE': self.server.base_url},
            )
        self.assertEqual(missing['action'], 'credentials_missing')

        for bad_base in ('https://evil.example.com', 'http://127.0.0.1:8080/extra', 'https://api.telegram.org:8443'):
            with patch('sys.stderr', io.StringIO()):
                bad = alert.notify_failure(
                    self.root,
                    job='weekly-market',
                    stage='collect',
                    reason='ERR',
                    env={'PODCAST_ENV_FILE': str(self.env_file), 'TELEGRAM_API_BASE': bad_base},
                )
            self.assertEqual((bad['action'], bad['error']), ('send_failed', 'INVALID_API_BASE'))
        self.assertEqual(len(self.server.requests), 0)

    def test_symlinked_or_missing_state_root_refused_and_non_utf8_env_degrades(self):
        missing_root = self.root / 'does-not-exist'
        with patch('sys.stderr', io.StringIO()):
            res_missing = alert.notify_failure(
                missing_root, job='blocked-data-mirror', stage='cutover', reason='ERR', env=self.env)
        self.assertEqual((res_missing['action'], res_missing['error']), ('alert_error', 'STATE_ROOT_MISSING'))
        self.assertFalse(missing_root.exists())

        real_target = self.root / 'real-target'
        real_target.mkdir()
        link_root = self.root / 'link-root'
        link_root.symlink_to(real_target)
        with patch('sys.stderr', io.StringIO()):
            res_link_root = alert.notify_failure(
                link_root, job='blocked-data-mirror', stage='cutover', reason='ERR', env=self.env)
        self.assertEqual((res_link_root['action'], res_link_root['error']), ('alert_error', 'UNSAFE_STATE_ROOT'))
        self.assertFalse((real_target / 'state').exists())

        link_state_base = self.root / 'link-state-base'
        link_state_base.mkdir()
        (link_state_base / 'state').symlink_to(real_target)
        with patch('sys.stderr', io.StringIO()):
            res_link_state = alert.notify_failure(
                link_state_base, job='blocked-data-mirror', stage='upload', reason='ERR', env=self.env)
        self.assertEqual((res_link_state['action'], res_link_state['error']), ('alert_error', 'UNSAFE_STATE_DIR'))

        link_alert_base = self.root / 'link-alert-base'
        (link_alert_base / 'state').mkdir(parents=True)
        (link_alert_base / 'state/ops-alert').symlink_to(real_target)
        with patch('sys.stderr', io.StringIO()):
            res_link_alert = alert.notify_failure(
                link_alert_base, job='blocked-data-mirror', stage='upload', reason='ERR', env=self.env)
        self.assertEqual((res_link_alert['action'], res_link_alert['error']), ('alert_error', 'UNSAFE_ALERT_DIR'))

        bad_utf8 = self.root / 'bad-utf8.env'
        bad_utf8.write_bytes(b'\xff\xfeTELEGRAM_BOT_TOKEN=abc\n')
        self.assertIsNone(alert.read_credentials(env={'PODCAST_ENV_FILE': str(bad_utf8)}))

        # HTTP redirect must not be followed by default opener
        redir_requests = []
        class RedirHandler(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                redir_requests.append(self.path)
                self.send_response(302)
                self.send_header('Location', 'https://attacker.invalid/steal')
                self.end_headers()
            def log_message(self, format, *args):
                pass
        redir_srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), RedirHandler)
        self.addCleanup(lambda: (redir_srv.shutdown(), redir_srv.server_close()))
        threading.Thread(target=redir_srv.serve_forever, daemon=True).start()
        sent = alert.send_message(
            {'token': FAKE_TOKEN, 'chat': FAKE_CHAT},
            'T', 'B',
            api_base=f'http://127.0.0.1:{redir_srv.server_port}',
        )
        self.assertEqual((sent['outcome'], sent['error']), ('failed', 'HTTP_302_OK_false'))
        self.assertEqual(len(redir_requests), 1)


class MirrorWeeklyCliTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name)
        self.env_file = self.base / 'portfolio-runtime.env'
        self.env_file.write_text(f'TELEGRAM_BOT_TOKEN={FAKE_TOKEN}\nTELEGRAM_CHAT_ID={FAKE_CHAT}\n', encoding='utf-8')
        os.chmod(self.env_file, 0o600)
        self.tracking = self.base / 'formal/docs/podcast/tracking-universe.md'
        self.tracking.parent.mkdir(parents=True)
        self.tracking.write_text('| 2330 | 台積電 |\n', encoding='utf-8')
        self.server = FakeTelegramServer()
        self.addCleanup(self.server.close)
        self.env = {
            'PODCAST_ENV_FILE': str(self.env_file),
            'PODCAST_TRACKING_FILE': str(self.tracking),
            'TELEGRAM_API_BASE': self.server.base_url,
        }
        self.deny_net = patch('urllib.request.urlopen', side_effect=AssertionError('UNEXPECTED_EXTERNAL_NET'))

    def _make_feed_runs(self, root, day='2026-12-08'):
        feed = root / 'feed-runs'
        content = root / 'content'
        run = feed / '2026-12-04-fri-1/20261204T073502692522Z'
        run.mkdir(parents=True)
        # Keep helper minimal by patching refresh_feed_content when running mirror CLI tests.
        return feed, content

    def test_mirror_cli_without_workspace_root_alerts_on_failures_and_never_wakes(self):
        root = self.base / 'mirror-state'
        feed, content = self._make_feed_runs(self.base)
        clock_box = {'now': dt.datetime(2026, 12, 8, 18, 10, tzinfo=mirror.TAIPEI)}

        class FakeTransport:
            def fetch(self, url, form=None):
                stamp = clock_box['now'].isoformat()
                if url == mirror.CALENDAR:
                    return b'{}', {'source_endpoint': url, 'fetched_at': stamp, 'http_status': 200, 'error': None}
                return b'[]', {'source_endpoint': url, 'fetched_at': stamp, 'http_status': 200, 'error': None}

        def fake_helper(mode, file, arg):
            if mode == 'calendar':
                return {'is_trading_day': False}
            if mode == 'tracking':
                self.assertEqual(Path(file), self.tracking)
                return [{'stock_id': '2330'}]
            return []

        def fake_uploader_done(cmd, **kwargs):
            batch = Path(cmd[5]).parent
            manifest = mirror.load_state(batch / 'manifest.json')
            rows = [{**r, 'mime_type': r['mime'], 'readback_sha256': r['sha256'], 'file_id': 'f', 'parent_id': 'p'}
                    for r in manifest['files']]
            mirror.save(batch / 'upload-receipt.json', {'status': 'DONE', 'files': rows})
            return subprocess.CompletedProcess(cmd, 0)

        class FixedClock(dt.datetime):
            @classmethod
            def now(cls, tz=None):
                cur = clock_box['now']
                return cur.astimezone(tz) if tz else cur.replace(tzinfo=None)

        argv = [
            'blocked-data-mirror.py', '--root', str(root),
            '--content-root', str(content), '--feed-runs-root', str(feed), '--upload',
        ]
        # 1) Normal success without PODCAST_WORKSPACE_ROOT: 0 alerts, no session-coordination.md
        with patch.dict(os.environ, self.env, clear=True), \
                patch.object(mirror, 'workspace_paths', side_effect=AssertionError('NO_WORKSPACE_ROOT')), \
                patch.object(mirror, 'require_development_host'), \
                patch.object(mirror, 'require_upload_cutover'), \
                patch.object(mirror, 'refresh_feed_content', side_effect=ValueError('LATEST_FEED_SNAPSHOT_MISSING')), \
                patch.object(mirror, 'helper', side_effect=fake_helper), \
                patch.object(mirror.market, 'Transport', FakeTransport), \
                patch.object(mirror.dt, 'datetime', FixedClock), \
                patch('subprocess.run', side_effect=fake_uploader_done), \
                patch('sys.argv', argv), patch('sys.stdout', new=io.StringIO()):
            mirror.main()
        self.assertEqual(len(self.server.requests), 0)
        self.assertFalse((root / 'logs/session-coordination.md').exists())

        # 2) Upload RETRYABLE (TOKEN_REFRESH_REJECTED): sends 1 alert, 2nd slot dedupes
        def fake_uploader_retryable(cmd, **kwargs):
            batch = Path(cmd[5]).parent
            mirror.save(batch / 'upload-receipt.json', {
                'status': 'STOPPED', 'write_state': 'NOT_WRITTEN',
                'error': 'TOKEN_REFRESH_REJECTED', 'files': [], 'created': [], 'unknown_write': None,
            })
            return subprocess.CompletedProcess(cmd, mirror.UPLOADER_EXIT_NOT_WRITTEN)

        mirror.record(root / 'data-cache', 'twse/T86-20261208.json', b'{"t86":1}',
                      {'source_endpoint': 'fixture', 'data_date': '2026-12-08', 'fetched_at': '2026-12-08T18:10:00+08:00'})
        for idx in range(2):
            clock_box['now'] = clock_box['now'] + dt.timedelta(minutes=5 * (idx + 1))
            with patch.dict(os.environ, self.env, clear=True), \
                    patch.object(mirror, 'workspace_paths', side_effect=AssertionError('NO_WORKSPACE_ROOT')), \
                    patch.object(mirror, 'require_development_host'), \
                    patch.object(mirror, 'require_upload_cutover'), \
                    patch.object(mirror, 'refresh_feed_content', side_effect=ValueError('LATEST_FEED_SNAPSHOT_MISSING')), \
                    patch.object(mirror, 'helper', side_effect=fake_helper), \
                    patch.object(mirror.market, 'Transport', FakeTransport), \
                    patch.object(mirror.dt, 'datetime', FixedClock), \
                    patch('subprocess.run', side_effect=fake_uploader_retryable), \
                    patch('sys.argv', argv), patch('sys.stdout', new=io.StringIO()), patch('sys.stderr', new=io.StringIO()):
                mirror.main()
        self.assertEqual(len(self.server.requests), 1)
        self.assertIn('TOKEN_REFRESH_REJECTED', self.server.requests[0]['payload']['text'])

        # 3) Fatal error (UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED) alerts and raises
        batch = sorted((root / 'batches').iterdir())[-1]
        mirror.save(batch / 'upload-intent.json', {'status': 'UNKNOWN_REVIEW_REQUIRED', 'manifest_sha256': '0' * 64})
        clock_box['now'] = clock_box['now'] + dt.timedelta(minutes=5)
        with patch.dict(os.environ, self.env, clear=True), \
                patch.object(mirror, 'require_development_host'), \
                patch.object(mirror, 'require_upload_cutover'), \
                patch.object(mirror.dt, 'datetime', FixedClock), \
                patch('sys.argv', argv):
            with self.assertRaisesRegex(ValueError, 'UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED'):
                mirror.main()
        self.assertEqual(len(self.server.requests), 2)
        self.assertIn('UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED', self.server.requests[1]['payload']['text'])

    def test_mirror_cli_final_failure_gap_triggers_alert(self):
        root = self.base / 'mirror-final-gap'
        feed, content = self._make_feed_runs(self.base)
        now = dt.datetime(2026, 12, 8, 20, 40, tzinfo=mirror.TAIPEI)

        class FixedClock(dt.datetime):
            @classmethod
            def now(cls, tz=None):
                return now.astimezone(tz) if tz else now.replace(tzinfo=None)

        def fake_collect(*args, **kwargs):
            return {
                'data_date': '2026-12-08', 'records': [],
                'gaps': [{'source': 'T86', 'error': 'HTTP_503', 'status': 'final_failure'}],
                'margin': {'records': [], 'gaps': []},
            }

        argv = ['blocked-data-mirror.py', '--root', str(root), '--content-root', str(content), '--feed-runs-root', str(feed)]
        with patch.dict(os.environ, self.env, clear=True), \
                patch.object(mirror, 'workspace_paths', side_effect=AssertionError('NO_WORKSPACE_ROOT')), \
                patch.object(mirror, 'require_development_host'), \
                patch.object(mirror, 'refresh_feed_content', side_effect=ValueError('LATEST_FEED_SNAPSHOT_MISSING')), \
                patch.object(mirror, 'collect', side_effect=fake_collect), \
                patch.object(mirror.dt, 'datetime', FixedClock), \
                patch('sys.argv', argv), patch('sys.stdout', new=io.StringIO()):
            mirror.main()
        self.assertEqual(len(self.server.requests), 1)
        self.assertIn('FINAL_FAILURE', self.server.requests[0]['payload']['text'])

    def test_mirror_t86_and_mops_pdf_final_failures_and_pre_cutover_safety(self):
        # 1) Real collect() T86 cutoff final_failure & MOPS_PDF expired final_failure trigger alerts via main()
        root = self.base / 'mirror-real-final'
        feed, content = self._make_feed_runs(self.base)
        now = dt.datetime(2026, 12, 8, 20, 40, tzinfo=mirror.TAIPEI)
        event = {
            'event_id': 'evt-1', 'stock_id': '2330', 'end_date': '2026-12-06',
            'time': '14:00', 'presentation_files_zh': ['233020261206M001.pdf'], 'presentation_files_en': [],
        }

        class FailFetchTransport:
            def fetch(self, url, form=None):
                stamp = now.isoformat()
                if url == mirror.CALENDAR:
                    return b'{}', {'source_endpoint': url, 'fetched_at': stamp, 'http_status': 200, 'error': None}
                if url == mirror.MOPS_LIST:
                    return b'<html></html>', {'source_endpoint': url, 'fetched_at': stamp, 'http_status': 200, 'error': None}
                return b'err', {'source_endpoint': url, 'fetched_at': stamp, 'http_status': 503, 'error': 'HTTP 503'}

        def fake_helper(mode, file, arg):
            if mode == 'calendar':
                return {'is_trading_day': True}
            if mode == 'tracking':
                return [{'stock_id': '2330'}]
            if mode == 'conferences':
                return [event] if arg == 'sii' else []
            return []

        class FixedClock(dt.datetime):
            @classmethod
            def now(cls, tz=None):
                return now.astimezone(tz) if tz else now.replace(tzinfo=None)

        # Pre-seed a pending T86 from yesterday so prior-day closure is exercised too
        (root / 'state').mkdir(parents=True)
        mirror.save(root / 'state/T86-2026-12-07-pending.json', {'status': 'pending', 'attempts': 1, 'error': 'PRIOR_T86_ERR'})
        mirror.save(root / 'state/failures/twse/T86-20261207.json.meta.json', {'source_endpoint': 'fixture', 'data_date': '2026-12-07'})

        argv = ['blocked-data-mirror.py', '--root', str(root), '--content-root', str(content), '--feed-runs-root', str(feed)]
        with patch.dict(os.environ, self.env, clear=True), \
                patch.object(mirror, 'workspace_paths', side_effect=AssertionError('NO_WORKSPACE_ROOT')), \
                patch.object(mirror, 'require_development_host'), \
                patch.object(mirror, 'refresh_feed_content', side_effect=ValueError('LATEST_FEED_SNAPSHOT_MISSING')), \
                patch.object(mirror, 'helper', side_effect=fake_helper), \
                patch.object(mirror.market, 'Transport', FailFetchTransport), \
                patch.object(mirror.dt, 'datetime', FixedClock), \
                patch('sys.argv', argv), patch('sys.stdout', new=io.StringIO()):
            mirror.main()
        self.assertEqual(len(self.server.requests), 1)
        alert_text = self.server.requests[0]['payload']['text']
        self.assertIn('FINAL_FAILURE', alert_text)
        self.assertIn('T86:', alert_text)
        self.assertIn('MOPS_PDF:', alert_text)

        # 2) Pre-cutover root (cutover.json missing) must not mutate state/ when cutover check fails
        pre_cutover = self.base / 'pre-cutover-root'
        (pre_cutover / 'state').mkdir(parents=True)
        (pre_cutover / 'batches').mkdir()
        (pre_cutover / 'data-cache').mkdir()
        with patch.dict(os.environ, self.env, clear=True), \
                patch.object(mirror, 'require_development_host'), \
                patch.object(mirror.platform, 'system', return_value='Darwin'), \
                patch('sys.argv', [*argv, '--upload', '--root', str(pre_cutover)]), \
                patch('sys.stderr', new=io.StringIO()):
            with self.assertRaisesRegex(ValueError, 'CUTOVER_FILE_MISSING_OR_UNSAFE'):
                mirror.main()
        self.assertFalse((pre_cutover / 'state/ops-alert').exists())
        self.assertEqual(len(self.server.requests), 1)

    def test_weekly_cli_holiday_no_trading_days_does_not_alert(self):
        root = self.base / 'weekly-holiday'
        holiday_day = '2026-10-26'  # Monday holiday (non-trading day)
        clock = dt.datetime.fromisoformat('2026-10-26T20:50:00+08:00')

        class FixedHoliday(dt.datetime):
            @classmethod
            def now(cls, tz=None):
                return clock.astimezone(tz) if tz else clock.replace(tzinfo=None)

        class DenyTransport:
            def fetch(self, *args, **kwargs):
                raise AssertionError('NO_NETWORK_ON_HOLIDAY')

        with patch.dict(os.environ, self.env, clear=True), \
                patch.object(weekly.mirror, 'workspace_paths', side_effect=AssertionError('NO_WORKSPACE_ROOT')), \
                patch.object(weekly.mirror, 'require_development_host'), \
                patch.object(weekly.market, 'Transport', DenyTransport), \
                patch.object(weekly.dt, 'datetime', FixedHoliday), \
                patch('sys.argv', ['weekly-market-materials.py', '--root', str(root), '--date', holiday_day]), \
                patch('sys.stdout', new=io.StringIO()):
            rc = weekly.main()
        self.assertEqual(rc, 2)
        self.assertEqual(len(self.server.requests), 0)

    def test_weekly_cli_without_workspace_root_and_cutoff_alert_rules(self):
        root = self.base / 'weekly-state'
        day = '2026-11-02'

        class FailTransport:
            def fetch(self, url, form=None):
                return b'Access Denied', {'source_endpoint': url, 'fetched_at': weekly.market.timestamp(), 'error': 'Access Denied'}

        def run_weekly(now_iso):
            clock = dt.datetime.fromisoformat(now_iso)
            class FixedClock(dt.datetime):
                @classmethod
                def now(cls, tz=None):
                    return clock.astimezone(tz) if tz else clock.replace(tzinfo=None)
            with patch.dict(os.environ, self.env, clear=True), \
                    patch.object(weekly.mirror, 'workspace_paths', side_effect=AssertionError('NO_WORKSPACE_ROOT')), \
                    patch.object(weekly.mirror, 'require_development_host'), \
                    patch.object(weekly.market, 'Transport', FailTransport), \
                    patch.object(weekly.dt, 'datetime', FixedClock), \
                    patch('sys.argv', ['weekly-market-materials.py', '--root', str(root), '--date', day]), \
                    patch('sys.stdout', new=io.StringIO()):
                return weekly.main()

        # Pre-cutoff 18:20 incomplete trading day -> exit 2, no alert yet
        self.assertEqual(run_weekly('2026-11-02T18:20:00+08:00'), 2)
        self.assertEqual(len(self.server.requests), 0)

        # At cutoff 20:50 incomplete trading day -> exit 2 and sends 1 alert
        self.assertEqual(run_weekly('2026-11-02T20:50:00+08:00'), 2)
        self.assertEqual(len(self.server.requests), 1)
        self.assertIn('weekly-market', self.server.requests[0]['payload']['text'])
        self.assertIn('INCOMPLETE_TRADING_DAYS', self.server.requests[0]['payload']['text'])

        # Success without PODCAST_WORKSPACE_ROOT -> exit 0, no new alert
        good = weekly_tests.FixtureTransport({day: weekly_tests.pair(day, [('2330', '10', '100', '-100')])})
        root_ok = self.base / 'weekly-ok'
        clock = dt.datetime.fromisoformat('2026-11-02T18:20:00+08:00')
        class FixedOk(dt.datetime):
            @classmethod
            def now(cls, tz=None):
                return clock.astimezone(tz) if tz else clock.replace(tzinfo=None)
        with patch.dict(os.environ, self.env, clear=True), \
                patch.object(weekly.mirror, 'workspace_paths', side_effect=AssertionError('NO_WORKSPACE_ROOT')), \
                patch.object(weekly.mirror, 'require_development_host'), \
                patch.object(weekly.market, 'Transport', lambda: good), \
                patch.object(weekly.dt, 'datetime', FixedOk), \
                patch('sys.argv', ['weekly-market-materials.py', '--root', str(root_ok), '--date', day]), \
                patch('sys.stdout', new=io.StringIO()):
            self.assertEqual(weekly.main(), 0)
        self.assertEqual(len(self.server.requests), 1)

        # Upload RETRYABLE + SHARED_GATE_BLOCKED alert on weekly-market
        clock_upload = dt.datetime.fromisoformat('2026-11-02T18:25:00+08:00')
        class FixedUpload(dt.datetime):
            @classmethod
            def now(cls, tz=None):
                return clock_upload.astimezone(tz) if tz else clock_upload.replace(tzinfo=None)

        def fake_weekly_retryable(cmd, **kwargs):
            batch = Path(cmd[5]).parent
            weekly.mirror.save(batch / 'upload-receipt.json', {
                'status': 'STOPPED', 'write_state': 'NOT_WRITTEN',
                'error': 'TOKEN_REFRESH_REJECTED', 'files': [], 'created': [], 'unknown_write': None,
            })
            return subprocess.CompletedProcess(cmd, weekly.mirror.UPLOADER_EXIT_NOT_WRITTEN)

        with patch.dict(os.environ, self.env, clear=True), \
                patch.object(weekly.mirror, 'workspace_paths', side_effect=AssertionError('NO_WORKSPACE_ROOT')), \
                patch.object(weekly.mirror, 'require_development_host'), \
                patch.object(weekly.mirror, 'require_upload_cutover'), \
                patch.object(weekly.market, 'Transport', lambda: good), \
                patch.object(weekly.dt, 'datetime', FixedUpload), \
                patch('subprocess.run', side_effect=fake_weekly_retryable), \
                patch('sys.argv', ['weekly-market-materials.py', '--root', str(root_ok), '--date', day, '--upload']), \
                patch('sys.stdout', new=io.StringIO()), patch('sys.stderr', new=io.StringIO()):
            self.assertEqual(weekly.main(), 0)
        self.assertEqual(len(self.server.requests), 2)
        self.assertIn('TOKEN_REFRESH_REJECTED', self.server.requests[1]['payload']['text'])

        with patch.dict(os.environ, self.env, clear=True), \
                patch.object(weekly.mirror, 'require_development_host'), \
                patch.object(weekly.mirror, 'require_upload_cutover'), \
                patch.object(weekly.mirror, 'check_prior_batches', side_effect=ValueError('SHARED_GATE_BLOCKED')), \
                patch.object(weekly.dt, 'datetime', FixedUpload), \
                patch('sys.argv', ['weekly-market-materials.py', '--root', str(root_ok), '--date', day, '--upload']):
            with self.assertRaisesRegex(ValueError, 'SHARED_GATE_BLOCKED'):
                weekly.main()
        self.assertEqual(len(self.server.requests), 3)
        self.assertIn('SHARED_GATE_BLOCKED', self.server.requests[2]['payload']['text'])


class MacDeployDryRunTests(unittest.TestCase):
    def test_macos_prepare_dry_run_for_both_jobs_and_dev_app_guards(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve()
            repo = base / 'repo'
            for rel in dict.fromkeys((*prepare_mirror.FILES, *prepare_weekly.FILES, *mac_deploy.MAC_FILES)):
                dst = repo / rel
                dst.parent.mkdir(parents=True, exist_ok=True)
                dst.write_bytes((REPO / rel).read_bytes())

            def git(*args):
                return subprocess.check_output(['git', '-C', str(repo), *args], stderr=subprocess.DEVNULL)

            git('init', '-q')
            git('add', '.')
            git('-c', 'user.name=fixture', '-c', 'user.email=fixture@invalid', 'commit', '-qm', 'fixture')
            sha = git('rev-parse', 'HEAD').decode().strip()

            fake_home = base / 'machome'
            fake_home.mkdir()
            env_iso = {
                'PATH': os.environ['PATH'],
                'HOME': str(fake_home),
            }

            mirror_out = subprocess.run(
                [sys.executable, '-B', str(REPO / 'deploy/prepare-blocked-data-mirror.py'),
                 '--platform', 'macos', '--dry-run', '--repository', str(repo), '--commit', sha],
                env=env_iso, capture_output=True, text=True, check=True,
            )
            mirror_plist = plistlib.loads(mirror_out.stdout.encode('utf-8'))
            mirror_env = mirror_plist['EnvironmentVariables']
            self.assertNotIn('PODCAST_WORKSPACE_ROOT', mirror_env)
            self.assertEqual(mirror_env['PODCAST_TRACKING_FILE'], str(mac_deploy.DEFAULT_MAC_TRACKING_FILE))
            self.assertEqual(mirror_env['PODCAST_ENV_FILE'], str(fake_home / mac_deploy.DEFAULT_MAC_ENV_REL))
            self.assertTrue(mirror_env['PATH'].startswith(str(mac_deploy.DEFAULT_MAC_NODE_BIN) + ':'))
            self.assertNotIn('app/test', mirror_out.stdout)
            self.assertNotIn('.nvm', mirror_out.stdout)
            self.assertNotIn('session-coordination', mirror_out.stdout)

            weekly_out = subprocess.run(
                [sys.executable, '-B', str(REPO / 'deploy/prepare-weekly-market.py'),
                 '--platform', 'macos', '--dry-run', '--repository', str(repo), '--commit', sha],
                env=env_iso, capture_output=True, text=True, check=True,
            )
            weekly_plist = plistlib.loads(weekly_out.stdout.encode('utf-8'))
            weekly_env = weekly_plist['EnvironmentVariables']
            self.assertNotIn('PODCAST_WORKSPACE_ROOT', weekly_env)
            self.assertNotIn('PODCAST_TRACKING_FILE', weekly_env)
            self.assertEqual(weekly_env['PODCAST_ENV_FILE'], str(fake_home / mac_deploy.DEFAULT_MAC_ENV_REL))
            self.assertTrue(weekly_env['PATH'].startswith(str(mac_deploy.DEFAULT_MAC_NODE_BIN) + ':'))
            self.assertNotIn('app/test', weekly_out.stdout)
            self.assertNotIn('.nvm', weekly_out.stdout)
            self.assertNotIn('session-coordination', weekly_out.stdout)

            # Guard rejects ~/app/test and symlinks pointing into ~/app/
            with self.assertRaisesRegex(ValueError, 'MAC_PATH_MUST_BE_OUTSIDE_DEV_APP_TREE'):
                mac_deploy.check_outside_dev_app(fake_home / 'app/test/.env.local', fake_home)
            with self.assertRaisesRegex(ValueError, 'MAC_PATH_MUST_BE_OUTSIDE_DEV_APP_TREE'):
                mac_deploy.check_outside_dev_app(Path('/Volumes/JCV-Projects/app/portfolio-dashboard/docs/podcast/tracking-universe.md'), fake_home)
            (fake_home / 'app/test').mkdir(parents=True)
            (fake_home / 'app/test/tracking-universe.md').write_text('dev')
            symlink = base / 'tricky-link.md'
            symlink.symlink_to(fake_home / 'app/test/tracking-universe.md')
            with self.assertRaisesRegex(ValueError, 'MAC_PATH_MUST_BE_OUTSIDE_DEV_APP_TREE'):
                mac_deploy.check_outside_dev_app(symlink, fake_home)


class MacDeployCutoverPrepareTests(unittest.TestCase):
    def _build_fixture(self, base, *, legacy_mode='symlink', with_marker=True):
        """Create an isolated repo, fake Mac home, and optional cutover marker."""
        cutover_mod = load_module('mirror_cutover_fixture', REPO / 'podcast/tools/lib/mirror_cutover.py')
        if legacy_mode == 'symlink':
            archive_legacy = base / 'archive/jcv-code-dev/local/state/jcv-podcast/blocked-data-mirror'
            archive_legacy.mkdir(parents=True)
            volumes_sim = base / 'volumes'
            volumes_sim.mkdir()
            (volumes_sim / 'jcv-code-dev').symlink_to(base / 'archive/jcv-code-dev')
            legacy_root = volumes_sim / 'jcv-code-dev/local/state/jcv-podcast/blocked-data-mirror'
        elif legacy_mode == 'missing':
            legacy_root = base / 'nonexistent-legacy/jcv-code-dev/local/state/jcv-podcast/blocked-data-mirror'
        else:
            legacy_root = base / 'real-legacy/local/state/jcv-podcast/blocked-data-mirror'
            legacy_root.mkdir(parents=True)

        repo = base / 'repo'
        for rel in dict.fromkeys((*prepare_mirror.FILES, *prepare_weekly.FILES, *mac_deploy.MAC_FILES)):
            dst = repo / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_bytes((REPO / rel).read_bytes())

        cutover_file = repo / 'podcast/tools/lib/mirror_cutover.py'
        old_line = "LEGACY_ROOT = Path('/Volumes/JCV-Projects/jcv-code-dev/local/state/jcv-podcast/blocked-data-mirror')"
        new_line = f"LEGACY_ROOT = Path({str(legacy_root)!r})"
        text = cutover_file.read_text(encoding='utf-8')
        self.assertIn(old_line, text)
        cutover_file.write_text(text.replace(old_line, new_line, 1), encoding='utf-8')

        def git(*args):
            return subprocess.check_output(['/usr/bin/git', '-C', str(repo), *args], stderr=subprocess.DEVNULL)

        git('init', '-q')
        git('add', '.')
        git('-c', 'user.name=fixture', '-c', 'user.email=fixture@invalid', 'commit', '-qm', 'fixture')
        sha = git('rev-parse', 'HEAD').decode().strip()

        fake_home = base / 'machome'
        state = fake_home / '.local/state/jcv-podcast/blocked-data-mirror'
        batch_dir = state / 'batches' / cutover_mod.BATCH
        batch_dir.mkdir(parents=True)
        (state / 'state').mkdir(parents=True)
        (state / 'logs').mkdir(parents=True)
        (state / 'data-cache').mkdir(parents=True)
        sample = b'{"fixture":"cutover"}\n'
        (state / 'data-cache/a.json').write_bytes(sample)
        manifest = {
            'files': [{
                'relative_path': 'a.json',
                'bytes': len(sample),
                'sha256': hashlib.sha256(sample).hexdigest(),
            }]
        }
        (batch_dir / 'manifest.json').write_text(json.dumps(manifest), encoding='utf-8')
        manifest_sha = cutover_mod.sha(batch_dir / 'manifest.json')
        (batch_dir / 'upload-intent.json').write_text(
            json.dumps({'manifest_sha256': manifest_sha}), encoding='utf-8'
        )
        (state / 'state/ledger.json').write_text('{"ok":true}\n', encoding='utf-8')

        if with_marker:
            ev = cutover_mod.evidence(state)
            (state / 'cutover.json').write_text(
                json.dumps({
                    'schema': cutover_mod.SCHEMA,
                    'source': str(legacy_root),
                    'old_state_copied': True,
                    'time_utc': dt.datetime.now(dt.timezone.utc).isoformat(),
                    'release_sha': sha,
                    'legacy_evidence': ev,
                }),
                encoding='utf-8',
            )

        env_file = base / 'portfolio-runtime.env'
        env_file.write_text('TELEGRAM_BOT_TOKEN=fixture\nTELEGRAM_CHAT_ID=fixture\n', encoding='utf-8')
        os.chmod(env_file, 0o600)
        tracking = base / 'tracking-universe.md'
        tracking.write_text('| 2330 | 台積電 |\n', encoding='utf-8')
        feed_runs = fake_home / '.local/state/jcv-podcast/drive-feed/runs'
        content = state / 'content'
        feed_runs.mkdir(parents=True)
        content.mkdir(parents=True)

        return types.SimpleNamespace(
            cutover=cutover_mod,
            legacy_root=legacy_root,
            repo=repo,
            sha=sha,
            home=fake_home,
            state=state,
            env_file=env_file,
            tracking=tracking,
            feed_runs=feed_runs,
            content=content,
        )

    def _prepare_args(self, fx, job, base, tag):
        return types.SimpleNamespace(
            repository=fx.repo,
            commit=fx.sha,
            releases_root=base / 'releases' / tag / job,
            unit_output=base / 'units' / tag / job,
            python=Path('/opt/homebrew/bin/python3'),
            runtime_path='/usr/bin:/bin',
            env_file=fx.env_file,
            tracking_file=fx.tracking if job == 'blocked-data-mirror' else None,
            feed_runs_root=fx.feed_runs,
            content_root=fx.content,
            dry_run=False,
        )

    def test_prepare_succeeds_with_marker_when_legacy_root_has_symlink_or_is_missing(self):
        for legacy_mode in ('symlink', 'missing'):
            with self.subTest(legacy_mode=legacy_mode), tempfile.TemporaryDirectory() as tmp:
                base = Path(tmp).resolve()
                fx = self._build_fixture(base, legacy_mode=legacy_mode, with_marker=True)
                for job, files in (('blocked-data-mirror', prepare_mirror.FILES), ('weekly-market', prepare_weekly.FILES)):
                    args = self._prepare_args(fx, job, base, legacy_mode)
                    with patch.object(mac_deploy.sys, 'platform', 'darwin'):
                        res = mac_deploy.prepare(job, files, args, home=fx.home)
                    self.assertEqual(res['status'], 'PREPARED_ONLY')
                    self.assertFalse(res['activated'])
                    release_dir = args.releases_root / fx.sha
                    self.assertTrue((release_dir / 'SHA256SUMS').is_file())
                    plist_path = args.unit_output / f'jcv-podcast-{job}.plist'
                    self.assertTrue(plist_path.is_file())
                    plist = plistlib.loads(plist_path.read_bytes())
                    self.assertEqual(plist['Label'], f'jcv-podcast-{job}')
                    if job == 'weekly-market':
                        sums = (release_dir / 'SHA256SUMS').read_bytes()
                        self.assertEqual(plist['ProgramArguments'][5:7],
                                         [str(release_dir), hashlib.sha256(sums).hexdigest()])
                        packaged = load_module('packaged_weekly', release_dir / 'podcast/tools/weekly-market-materials.py')
                        self.assertEqual(packaged.market.VERSION, '1.1.2')
                        self.assertEqual(set(packaged.market.CALENDAR_FILES), {2026, 2027})
                        reader = Path(packaged.market.__file__)
                        for path in [reader, *(reader.with_name(name) for name in packaged.market.CALENDAR_FILES.values())]:
                            rel = path.relative_to(release_dir)
                            self.assertEqual(path.read_bytes(), (REPO / rel).read_bytes())
                            self.assertIn(f'{hashlib.sha256(path.read_bytes()).hexdigest()}  {rel}', sums.decode().splitlines())

    def test_prepare_rejects_symlinked_legacy_root_when_marker_missing(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve()
            fx = self._build_fixture(base, legacy_mode='symlink', with_marker=False)
            for job, files in (('blocked-data-mirror', prepare_mirror.FILES), ('weekly-market', prepare_weekly.FILES)):
                args = self._prepare_args(fx, job, base, 'no-marker')
                with patch.object(mac_deploy.sys, 'platform', 'darwin'):
                    with self.assertRaisesRegex(ValueError, 'UNSAFE_MAC_PATH'):
                        mac_deploy.prepare(job, files, args, home=fx.home)
                self.assertFalse((fx.state / 'cutover.json').exists())
                self.assertFalse((args.unit_output / f'jcv-podcast-{job}.plist').exists())

    def test_prepare_state_preserves_pre_cutover_strict_checks(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve()
            fx = self._build_fixture(base, legacy_mode='symlink', with_marker=False)
            with self.assertRaisesRegex(ValueError, 'UNSAFE_MAC_PATH'):
                mac_deploy.prepare_state(fx.state, fx.legacy_root, fx.sha, fx.cutover)

            with self.assertRaisesRegex(ValueError, 'CUTOVER_REQUIRES_SEPARATE_MAC_COPY'):
                mac_deploy.prepare_state(fx.state, fx.state, fx.sha, fx.cutover)

            real_old = base / 'real-old'
            shutil.copytree(fx.state, real_old)
            (real_old / 'state/ledger.json').write_text('{"different":true}\n', encoding='utf-8')
            with self.assertRaisesRegex(ValueError, 'MAC_CUTOVER_COPY_MISMATCH'):
                mac_deploy.prepare_state(fx.state, real_old, fx.sha, fx.cutover)
            self.assertFalse((fx.state / 'cutover.json').exists())

            # Once marker exists, symlinked or missing legacy source is neither checked nor read
            ev = fx.cutover.evidence(fx.state)
            (fx.state / 'cutover.json').write_text(
                json.dumps({'schema': fx.cutover.SCHEMA, 'legacy_evidence': ev}), encoding='utf-8'
            )
            mac_deploy.prepare_state(fx.state, fx.legacy_root, fx.sha, fx.cutover)
            mac_deploy.prepare_state(fx.state, base / 'does-not-exist', fx.sha, fx.cutover)

    @unittest.skipUnless(sys.platform == 'darwin', 'macOS non-dry-run CLI check')
    def test_prepare_cli_non_dry_run_both_jobs_with_symlinked_legacy_root(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve()
            fx = self._build_fixture(base, legacy_mode='symlink', with_marker=True)
            env_iso = {'PATH': os.environ['PATH'], 'HOME': str(fx.home)}

            mirror_out = subprocess.run(
                [
                    sys.executable, '-B', str(REPO / 'deploy/prepare-blocked-data-mirror.py'),
                    '--platform', 'macos',
                    '--repository', str(fx.repo), '--commit', fx.sha,
                    '--releases-root', str(base / 'cli-rel/mirror'),
                    '--unit-output', str(base / 'cli-unit/mirror'),
                    '--tracking-file', str(fx.tracking),
                    '--env-file', str(fx.env_file),
                    '--feed-runs-root', str(fx.feed_runs),
                    '--content-root', str(fx.content),
                ],
                env=env_iso, capture_output=True, text=True, check=True,
            )
            self.assertEqual(json.loads(mirror_out.stdout)['status'], 'PREPARED_ONLY')
            self.assertEqual(
                plistlib.loads((base / 'cli-unit/mirror/jcv-podcast-blocked-data-mirror.plist').read_bytes())['Label'],
                'jcv-podcast-blocked-data-mirror',
            )

            weekly_out = subprocess.run(
                [
                    sys.executable, '-B', str(REPO / 'deploy/prepare-weekly-market.py'),
                    '--platform', 'macos',
                    '--repository', str(fx.repo), '--commit', fx.sha,
                    '--releases-root', str(base / 'cli-rel/weekly'),
                    '--unit-output', str(base / 'cli-unit/weekly'),
                    '--env-file', str(fx.env_file),
                ],
                env=env_iso, capture_output=True, text=True, check=True,
            )
            self.assertEqual(json.loads(weekly_out.stdout)['status'], 'PREPARED_ONLY')
            self.assertEqual(
                plistlib.loads((base / 'cli-unit/weekly/jcv-podcast-weekly-market.plist').read_bytes())['Label'],
                'jcv-podcast-weekly-market',
            )

            # Removing cutover.json must still fail with UNSAFE_MAC_PATH for both CLIs
            (fx.state / 'cutover.json').unlink()
            for cmd in (
                [
                    sys.executable, '-B', str(REPO / 'deploy/prepare-blocked-data-mirror.py'),
                    '--platform', 'macos',
                    '--repository', str(fx.repo), '--commit', fx.sha,
                    '--releases-root', str(base / 'cli-rel2/mirror'),
                    '--unit-output', str(base / 'cli-unit2/mirror'),
                    '--tracking-file', str(fx.tracking),
                    '--env-file', str(fx.env_file),
                    '--feed-runs-root', str(fx.feed_runs),
                    '--content-root', str(fx.content),
                ],
                [
                    sys.executable, '-B', str(REPO / 'deploy/prepare-weekly-market.py'),
                    '--platform', 'macos',
                    '--repository', str(fx.repo), '--commit', fx.sha,
                    '--releases-root', str(base / 'cli-rel2/weekly'),
                    '--unit-output', str(base / 'cli-unit2/weekly'),
                    '--env-file', str(fx.env_file),
                ],
            ):
                failed = subprocess.run(cmd, env=env_iso, capture_output=True, text=True)
                self.assertNotEqual(failed.returncode, 0)
                self.assertIn('UNSAFE_MAC_PATH', failed.stderr)


if __name__ == '__main__':
    unittest.main()
