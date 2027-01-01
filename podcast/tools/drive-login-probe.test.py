#!/usr/bin/env python3
"""Offline tests for the daily Drive login probe in run-drive-receive-tick.py."""
import sys
sys.dont_write_bytecode = True
import contextlib, datetime as dt, importlib.util, io, json, os, socket, stat, tempfile, time, unittest, urllib.error, urllib.parse, urllib.request
from pathlib import Path
from unittest.mock import patch

TOOLS = Path(__file__).resolve().parent
REPO = TOOLS.parents[1]
DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive'
SECRET_MARK = 'DO-NOT-PRINT'
_CONNECT, _CREATE = socket.socket.connect, socket.create_connection

def _block_outbound(address):
    host = address[0] if isinstance(address, tuple) else address
    if host not in ('127.0.0.1', 'localhost', '::1'):
        raise OSError('test blocked outbound connection')

socket.socket.connect = lambda self, addr: (_block_outbound(addr), _CONNECT(self, addr))[1]
socket.create_connection = lambda addr, *a, **kw: (_block_outbound(addr), _CREATE(addr, *a, **kw))[1]

def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); return mod

tick = load('probe_tick', TOOLS / 'run-drive-receive-tick.py')
discover_mod = load('probe_discover', TOOLS / 'discover-drive-deliveries.py')

class _Resp:
    def __init__(self, status, body):
        self.status, self.headers, self._body = status, {}, json.dumps(body).encode('utf-8')
    def read(self): return self._body
    def __enter__(self): return self
    def __exit__(self, *args): return False

class StubOpener:
    def __init__(self, handler):
        self.calls, self.timeouts, self.handler = [], [], handler
    def open(self, request, timeout=None):
        path = urllib.parse.urlsplit(request.full_url).path
        label = 'token' if path == '/token' else ('outbox' if path == '/drive/v3/files/' + discover_mod.OUTBOX_ID else 'other')
        self.calls.append((request.get_method(), label))
        self.timeouts.append(timeout)
        return self.handler(request, timeout)

class DriveLoginProbeTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.home = self.root / 'home'
        cred_dir = self.home / '.config/jcv/podcast-drive'
        cred_dir.mkdir(parents=True, mode=0o700); os.chmod(cred_dir, 0o700)
        cred = cred_dir / 'oauth.json'
        cred.write_text(json.dumps({
            'client_id': 'fake-client-id', 'client_secret': 'fake-secret-' + SECRET_MARK,
            'refresh_token': 'fake-refresh-' + SECRET_MARK, 'token_uri': 'http://127.0.0.1:9/token',
            'scope': DRIVE_SCOPE,
        }))
        os.chmod(cred, 0o600)
        self.probe = self.home / '.local/state/jcv-podcast/drive-login-probe.json'
        self.podcast = self.root / 'podcast'; self.podcast.mkdir()
        (self.podcast / 'episode-registry.json').write_text(json.dumps({'active_episode': 'ep67'}))
        self.contract = json.loads((REPO / 'deploy/drive-candidate-runtime.production.json').read_text())
        self.contract.update(podcast_dir=str(self.podcast), candidate_root=str(self.root / 'cand'),
                             received_root=str(self.root / 'recv'), state_root=str(self.root / 'state'),
                             lock_path=str(self.root / 'receive.lock'), node_binary='node')
        (self.root / 'state').mkdir()
        self.selection = {'episode': 'ep67', 'selection_reason': 'LATEST_COMPLETE', 'selected_revision': 2,
                          'latest_seen_revision': 2, 'latest_complete_revision': 2, 'ready_receipts': [],
                          'revisions': [{'revision': 2, 'receipt': str(self.root / 'recv/ep67/r2/receipt.json'), 'complete': True}]}

    def _run_with(self, iso, opener, *, probe_path=None, timeout=None, drive_factory=None, via_main=False):
        env = {'HOME': str(self.home), 'DRIVE_API_BASE': 'http://127.0.0.1:9'}
        at = dt.datetime.fromisoformat(iso)
        with patch.dict(os.environ, env, clear=False), \
             patch.object(urllib.request, 'build_opener', return_value=opener), \
             patch.object(tick.subprocess, 'run') as sub_run:
            if via_main:
                out = io.StringIO()
                orig_run_tick = tick.run_tick
                def fake_tick(c, p, trace):
                    return orig_run_tick(c, p, now=at, drive_factory=drive_factory, discover=lambda *a: self.selection,
                                         deliver=lambda a: {'status': 'DELIVERED'}, probe_path=probe_path, probe_timeout=timeout)
                with patch.object(tick, 'verify_release', return_value=self.contract), \
                     patch.object(tick, 'run_tick', fake_tick), contextlib.redirect_stdout(out):
                    rc = tick.main(['--runtime-contract', str(self.root / 'c.json')])
                sub_run.assert_not_called()
                return rc, json.loads(out.getvalue())
            res = tick.run_tick(self.contract, self.root / 'c.json', now=at, drive_factory=drive_factory,
                                discover=lambda *a: self.selection, deliver=lambda a: {'status': 'DELIVERED'},
                                probe_path=probe_path, probe_timeout=timeout)
            sub_run.assert_not_called()
            return 0, res

    def _ok_handler(self, request, timeout):
        if request.full_url.endswith('/token'):
            return _Resp(200, {'access_token': 'tok-' + SECRET_MARK, 'expires_in': 3599, 'scope': DRIVE_SCOPE})
        return _Resp(200, {'id': discover_mod.OUTBOX_ID, 'name': 'outbox',
                           'mimeType': 'application/vnd.google-apps.folder', 'parents': []})

    def _assert_probe(self, path, ok, reason):
        self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o600)
        raw = path.read_text(encoding='utf-8')
        data = json.loads(raw)
        self.assertEqual(set(data), {'schema', 'checked_at_utc', 'ok', 'reason'})
        self.assertEqual((data['schema'], data['ok'], data['reason']), ('jcv.drive-login-probe/v1', ok, reason))
        for bad in (SECRET_MARK, discover_mod.OUTBOX_ID, 'http://', 'https://', '@', 'oauth.json', str(self.home)):
            self.assertNotIn(bad, raw)
        self.assertEqual(list(path.parent.glob('*.tmp')), [])
        return data

    def test_constants_and_remaining_http_timeout(self):
        self.assertEqual(tick.PROBE_START_TIME, dt.time(7, 0))
        self.assertEqual(tick.PROBE_RETRY_SECONDS, 3600)
        self.assertEqual(tick.PROBE_TIMEOUT_SECONDS, 20.0)
        self.assertEqual(tick.PROBE_CONNECT_SECONDS, 15.0)
        opener = StubOpener(self._ok_handler)
        self.assertEqual(self._run_with('2027-01-05T07:05:00+08:00', opener, timeout=4.0)[1]['status'], 'OUTSIDE_WINDOW')
        self._assert_probe(self.probe, True, '')
        self.assertTrue(opener.timeouts)
        self.assertTrue(all(isinstance(t, (int, float)) and 0 < t <= 3.0 for t in opener.timeouts), opener.timeouts)

    def test_success_skip_same_day_and_cross_day(self):
        opener = StubOpener(self._ok_handler)
        # Before 07:00 Taipei: skipped
        self.assertEqual(self._run_with('2027-01-05T06:59:00+08:00', opener)[1]['status'], 'OUTSIDE_WINDOW')
        self.assertFalse(self.probe.exists()); self.assertEqual(opener.calls, [])
        # Outside window after 07:00 (Tuesday): probes and succeeds
        self.assertEqual(self._run_with('2027-01-05T07:05:00+08:00', opener)[1]['status'], 'OUTSIDE_WINDOW')
        first = self._assert_probe(self.probe, True, '')
        self.assertEqual(opener.calls, [('POST', 'token'), ('GET', 'outbox')])
        # Same day already ok: true -> skips (outside and inside window)
        self.assertEqual(self._run_with('2027-01-05T07:10:00+08:00', opener)[1]['status'], 'OUTSIDE_WINDOW')
        self.assertEqual(self._run_with('2027-01-06T14:00:00+08:00', opener, probe_path=self.root / 'unused.json')[1]['status'], 'DELIVERED')
        self.assertEqual(self._run_with('2027-01-05T14:00:00+08:00', opener, probe_path=self.probe,
                                        drive_factory=lambda: self.fail('must skip'))[1]['status'], 'OUTSIDE_WINDOW')
        self.assertEqual(opener.calls, [('POST', 'token'), ('GET', 'outbox'), ('POST', 'token'), ('GET', 'outbox')])
        # Cross-day: before 07:00 skips, at 07:00 reconnects
        opener2 = StubOpener(self._ok_handler)
        self.assertEqual(self._run_with('2027-01-06T06:59:00+08:00', opener2)[1]['status'], 'OUTSIDE_WINDOW')
        self.assertEqual(opener2.calls, [])
        self.assertEqual(self._run_with('2027-01-06T07:00:00+08:00', opener2)[1]['status'], 'OUTSIDE_WINDOW')
        second = self._assert_probe(self.probe, True, '')
        self.assertNotEqual(first['checked_at_utc'], second['checked_at_utc'])

    def test_future_timestamp_reconnects_for_ok_and_failure(self):
        self.probe.parent.mkdir(parents=True, exist_ok=True)
        for prev_ok in (True, False):
            self.probe.write_text(json.dumps({
                'schema': 'jcv.drive-login-probe/v1',
                'checked_at_utc': '2027-01-06T08:00:00+00:00',
                'ok': prev_ok,
                'reason': '' if prev_ok else 'TOKEN_REFRESH_TRANSPORT',
            }))
            opener = StubOpener(self._ok_handler)
            rc, res = self._run_with('2027-01-06T14:00:00+08:00', opener, probe_path=self.probe, via_main=True)
            self.assertEqual((rc, res['status']), (0, 'DELIVERED'))
            self.assertEqual(opener.calls, [('POST', 'token'), ('GET', 'outbox')])
            data = self._assert_probe(self.probe, True, '')
            self.assertEqual(data['checked_at_utc'], '2027-01-06T06:00:00+00:00')

    def test_invalid_grant_network_urlerror_timeout_and_retry_throttle(self):
        # invalid_grant vs network down must use distinct codes; receive still succeeds via main()
        def grant_err(req, timeout):
            return _Resp(400, {'error': 'invalid_grant'})
        rc, res = self._run_with('2027-01-06T14:00:00+08:00', StubOpener(grant_err),
                                 probe_path=self.probe, via_main=True)
        self.assertEqual((rc, res['status']), (0, 'DELIVERED'))
        grant_data = self._assert_probe(self.probe, False, 'TOKEN_INVALID_GRANT')
        # Within 1 hour: no retry
        opener_skip = StubOpener(self._ok_handler)
        self.assertEqual(self._run_with('2027-01-06T14:59:00+08:00', opener_skip, probe_path=self.probe)[1]['status'], 'DELIVERED')
        self.assertEqual(opener_skip.calls, [])
        # At 1 hour: retries and succeeds
        opener_ok = StubOpener(self._ok_handler)
        self.assertEqual(self._run_with('2027-01-06T15:00:00+08:00', opener_ok, probe_path=self.probe)[1]['status'], 'DELIVERED')
        self._assert_probe(self.probe, True, '')
        self.assertEqual(opener_ok.calls, [('POST', 'token'), ('GET', 'outbox')])
        # Network down (distinct from invalid_grant)
        self.probe.unlink()
        def net_err(req, timeout): raise urllib.error.URLError('network down')
        rc, res = self._run_with('2027-01-06T16:00:00+08:00', StubOpener(net_err), probe_path=self.probe, via_main=True)
        self.assertEqual((rc, res['status']), (0, 'DELIVERED'))
        net_data = self._assert_probe(self.probe, False, 'TOKEN_REFRESH_TRANSPORT')
        self.assertNotEqual(grant_data['reason'], net_data['reason'])
        # URLError wrapping TimeoutError before deadline -> DRIVE_PROBE_TIMEOUT
        self.probe.unlink()
        def url_timeout(req, timeout): raise urllib.error.URLError(TimeoutError('timed out'))
        rc, res = self._run_with('2027-01-06T16:30:00+08:00', StubOpener(url_timeout),
                                 probe_path=self.probe, timeout=5.0, via_main=True)
        self.assertEqual((rc, res['status']), (0, 'DELIVERED'))
        self._assert_probe(self.probe, False, 'DRIVE_PROBE_TIMEOUT')
        # Slow connect bounded by connect budget and still writes timeout before total deadline
        self.probe.unlink()
        release = __import__('threading').Event()
        self.addCleanup(release.set)
        def slow(req, timeout): release.wait(2.0); return self._ok_handler(req, timeout)
        t0 = time.monotonic()
        rc, res = self._run_with('2027-01-06T17:00:00+08:00', StubOpener(slow),
                                 probe_path=self.probe, timeout=0.6, via_main=True)
        self.assertLess(time.monotonic() - t0, 1.0)
        self.assertEqual((rc, res['status']), (0, 'DELIVERED'))
        self._assert_probe(self.probe, False, 'DRIVE_PROBE_TIMEOUT')

    def test_shared_budget_caps_slow_read_and_slow_write(self):
        with patch.object(tick, '_write_probe_result', side_effect=lambda *a: time.sleep(0.8)):
            t0 = time.monotonic()
            rc, res = self._run_with('2027-01-06T14:00:00+08:00', StubOpener(self._ok_handler),
                                     probe_path=self.probe, timeout=0.1, via_main=True)
            self.assertLess(time.monotonic() - t0, 0.45)
            self.assertEqual((rc, res['status']), (0, 'DELIVERED'))
        with patch.object(tick, '_probe_needed', side_effect=lambda *a: time.sleep(0.8)):
            t0 = time.monotonic()
            rc, res = self._run_with('2027-01-06T14:05:00+08:00', StubOpener(self._ok_handler),
                                     probe_path=self.probe, timeout=0.1, via_main=True)
            self.assertLess(time.monotonic() - t0, 0.45)
            self.assertEqual((rc, res['status']), (0, 'DELIVERED'))

    def test_worker_base_exception_isolated_and_main_propagates(self):
        class _OkDrive:
            def close(self): pass
        for exc_cls in (KeyboardInterrupt, SystemExit):
            with self.subTest(exc=exc_cls.__name__):
                if self.probe.exists(): self.probe.unlink()
                calls = []
                def boom_once(exc_cls=exc_cls, calls=calls):
                    calls.append(1)
                    if len(calls) == 1: raise exc_cls('worker-' + SECRET_MARK)
                    return _OkDrive()
                err = io.StringIO()
                with contextlib.redirect_stderr(err):
                    rc, res = self._run_with('2027-01-06T14:00:00+08:00', StubOpener(self._ok_handler),
                                             probe_path=self.probe, drive_factory=boom_once, via_main=True)
                self.assertEqual((rc, res['status']), (0, 'DELIVERED'))
                self.assertEqual(len(calls), 2)
                self.assertNotIn(SECRET_MARK, err.getvalue())
                self.assertNotIn('Traceback', err.getvalue())
                self._assert_probe(self.probe, False, 'RUNTIME_INPUT_OR_TRANSPORT_ERROR')
        # Main-thread KeyboardInterrupt must propagate
        with patch.object(tick.threading.Thread, 'join', side_effect=KeyboardInterrupt('main-interrupt')):
            with self.assertRaises(KeyboardInterrupt):
                tick.probe_drive_login(self.contract, dt.datetime.fromisoformat('2027-01-06T14:00:00+08:00'),
                                       probe_path=self.probe, drive_factory=lambda: _OkDrive(), timeout=1.0)

    def test_corrupt_file_unwritable_path_and_unknown_error(self):
        # Corrupt / half-written file triggers re-probe and atomic replacement
        self.probe.parent.mkdir(parents=True, exist_ok=True)
        self.probe.write_bytes(b'{truncated')
        rc, res = self._run_with('2027-01-06T14:00:00+08:00', StubOpener(self._ok_handler),
                                 probe_path=self.probe, via_main=True)
        self.assertEqual((rc, res['status']), (0, 'DELIVERED'))
        self._assert_probe(self.probe, True, '')
        # Unwritable path never blocks receive
        blocker = self.root / 'not-a-dir'; blocker.write_text('x')
        rc, res = self._run_with('2027-01-06T14:05:00+08:00', StubOpener(self._ok_handler),
                                 probe_path=blocker / 'drive-login-probe.json', via_main=True)
        self.assertEqual((rc, res['status']), (0, 'DELIVERED'))
        # Unknown error falls back to RUNTIME_INPUT_OR_TRANSPORT_ERROR with no leak; receive still runs
        self.probe.unlink()
        calls = []
        class _OkDrive:
            def close(self): pass
        def leaky_once():
            calls.append(1)
            if len(calls) == 1: raise RuntimeError('private-marker /Users/x token=' + SECRET_MARK)
            return _OkDrive()
        rc, res = self._run_with('2027-01-06T14:10:00+08:00', StubOpener(self._ok_handler),
                                 probe_path=self.probe, drive_factory=leaky_once, via_main=True)
        self.assertEqual((rc, res['status']), (0, 'DELIVERED'))
        self.assertEqual(len(calls), 2)
        self._assert_probe(self.probe, False, 'RUNTIME_INPUT_OR_TRANSPORT_ERROR')

if __name__ == '__main__':
    unittest.main()
